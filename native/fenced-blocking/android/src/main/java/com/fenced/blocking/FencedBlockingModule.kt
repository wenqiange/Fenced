package com.fenced.blocking

import android.app.AppOpsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class FencedBlockingModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  private fun prefs() =
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  private fun hasUsageAccess(): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      appOps.unsafeCheckOpNoThrow(
        AppOpsManager.OPSTR_GET_USAGE_STATS,
        Process.myUid(),
        context.packageName
      )
    } else {
      @Suppress("DEPRECATION")
      appOps.checkOpNoThrow(
        AppOpsManager.OPSTR_GET_USAGE_STATS,
        Process.myUid(),
        context.packageName
      )
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  private fun hasOverlayPermission(): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context)

  override fun definition() = ModuleDefinition {
    Name("FencedBlocking")
    Events("onShieldHit")

    AsyncFunction("getAuthorizationStatus") {
      if (hasUsageAccess() && hasOverlayPermission()) "approved" else "notDetermined"
    }

    AsyncFunction("requestAuthorization") {
      if (!hasUsageAccess()) {
        val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        return@AsyncFunction "notDetermined"
      }
      if (!hasOverlayPermission() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val intent = Intent(
          Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          Uri.parse("package:${context.packageName}")
        ).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        return@AsyncFunction "notDetermined"
      }
      "approved"
    }

    AsyncFunction("openUsageAccessSettings") {
      val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
    }

    AsyncFunction("setCustomShieldMessage") { message: String ->
      prefs().edit().putString(KEY_SHIELD_MESSAGE, message.take(140)).apply()
    }

    AsyncFunction("presentAppPicker") { preselectedCategories: List<String> ->
      // Uses launcher-intent filtering instead of restricted QUERY_ALL_PACKAGES.
      val launcherIntent = Intent(Intent.ACTION_MAIN, null).apply {
        addCategory(Intent.CATEGORY_LAUNCHER)
      }
      val pm = context.packageManager
      val apps = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        pm.queryIntentActivities(launcherIntent, PackageManager.ResolveInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        pm.queryIntentActivities(launcherIntent, 0)
      }
      val packages = apps
        .mapNotNull { it.activityInfo?.packageName }
        .filter { it != context.packageName }
        .distinct()
      mapOf(
        "appTokens" to packages,
        "categoryTokens" to preselectedCategories
      )
    }

    AsyncFunction("applyShield") { selection: Map<String, List<String>> ->
      val packages = selection["appTokens"].orEmpty().toSet()
      prefs().edit()
        .putStringSet(KEY_BLOCKED_PACKAGES, packages)
        .putBoolean(KEY_ACTIVE, true)
        .putLong(KEY_PAUSED_UNTIL, 0L)
        .apply()

      val intent = Intent(context, FenceMonitorService::class.java).apply {
        action = FenceMonitorService.ACTION_START
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
      mapOf("applied" to (hasUsageAccess() && hasOverlayPermission()))
    }

    AsyncFunction("clearShield") {
      prefs().edit()
        .putBoolean(KEY_ACTIVE, false)
        .putLong(KEY_PAUSED_UNTIL, 0L)
        .apply()
      context.stopService(Intent(context, FenceMonitorService::class.java))
    }

    AsyncFunction("pauseShield") { seconds: Int ->
      val untilMs = System.currentTimeMillis() + (seconds.coerceAtLeast(1) * 1000L)
      prefs().edit().putLong(KEY_PAUSED_UNTIL, untilMs).apply()
    }
  }

  companion object {
    const val PREFS_NAME = "fenced_blocking_prefs"
    const val KEY_BLOCKED_PACKAGES = "blocked_packages"
    const val KEY_ACTIVE = "shield_active"
    const val KEY_PAUSED_UNTIL = "paused_until_ms"
    const val KEY_SHIELD_MESSAGE = "shield_message"
  }
}
