package com.fenced.blocking

import android.app.AlertDialog
import android.app.AppOpsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import android.telecom.TelecomManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.time.Instant

class FencedBlockingModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  private fun hasUsageAccess(): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    } else {
      @Suppress("DEPRECATION")
      appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  private fun canBlock(): Boolean = hasUsageAccess() && Settings.canDrawOverlays(context)

  private fun openSettings(intent: Intent) {
    context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }

  /** Apps with a launcher icon, minus the ones nobody must ever lose access to. */
  private fun launchableApps(): List<ApplicationInfo> {
    val pm = context.packageManager
    val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
    val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
    val never = setOfNotNull(
      context.packageName,
      "com.android.settings",
      pm.resolveActivity(home, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName,
      (context.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager)?.defaultDialerPackage,
    )
    return pm.queryIntentActivities(launcher, 0)
      .mapNotNull { it.activityInfo?.applicationInfo }
      .distinctBy { it.packageName }
      .filter { it.packageName !in never }
  }

  private fun packagesFor(selection: Map<String, List<String>>): Set<String> {
    val chosen = selection["appTokens"].orEmpty().toSet()
    // No list of games can be complete, but Android knows which apps are games.
    if ("games" !in selection["categoryTokens"].orEmpty() || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return chosen
    }
    return chosen + launchableApps().filter { it.category == ApplicationInfo.CATEGORY_GAME }.map { it.packageName }
  }

  override fun definition() = ModuleDefinition {
    Name("FencedBlocking")
    Events("onShieldHit")

    OnCreate {
      onHit = { pkg ->
        val pm = context.packageManager
        val name = runCatching { pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString() }.getOrNull()
        sendEvent(
          "onShieldHit",
          mapOf("appName" to name, "categoryId" to null, "at" to isoNow(), "simulated" to false)
        )
      }
    }

    OnDestroy { onHit = null }

    AsyncFunction("getAuthorizationStatus") {
      if (canBlock()) "approved" else "notDetermined"
    }

    // Two separate switches in Settings: each call opens the first one still off.
    AsyncFunction("requestAuthorization") {
      if (!hasUsageAccess()) {
        openSettings(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
      } else if (!Settings.canDrawOverlays(context)) {
        openSettings(
          Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}"))
        )
      }
      if (canBlock()) "approved" else "notDetermined"
    }

    AsyncFunction("openUsageAccessSettings") {
      openSettings(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
    }

    AsyncFunction("setCustomShieldMessage") { message: String ->
      ShieldState.setMessage(context, message)
    }

    AsyncFunction("presentAppPicker") { categories: List<String>, selected: List<String>, promise: Promise ->
      val result = { tokens: Collection<String> ->
        promise.resolve(mapOf("appTokens" to tokens.toList(), "categoryTokens" to categories))
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        result(selected)
      } else {
        val pm = context.packageManager
        val apps = launchableApps()
          .map { it.packageName to pm.getApplicationLabel(it).toString() }
          .sortedBy { it.second.lowercase() }
        val chosen = selected.toMutableSet()
        AlertDialog.Builder(activity)
          .setTitle(R.string.fenced_picker_title)
          .setMultiChoiceItems(
            apps.map { it.second }.toTypedArray(),
            BooleanArray(apps.size) { apps[it].first in chosen }
          ) { _, index, checked ->
            if (checked) chosen.add(apps[index].first) else chosen.remove(apps[index].first)
          }
          .setPositiveButton(android.R.string.ok) { _, _ -> result(chosen) }
          .setNegativeButton(android.R.string.cancel) { _, _ -> result(selected) }
          .setOnCancelListener { result(selected) }
          .show()
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("applyShield") { selection: Map<String, List<String>>, windows: List<Double> ->
      val packages = packagesFor(selection)
      if (!canBlock() || packages.isEmpty() || windows.isEmpty()) {
        ShieldState.clear(context)
        return@AsyncFunction mapOf("applied" to false)
      }
      ShieldState.start(context, packages, windows.map { it.toLong() })
      FenceAlarmReceiver.arm(context)
      mapOf("applied" to true)
    }

    // The service notices within one poll and stops itself; stopping it here
    // could land before its startForeground() call, which crashes the app.
    AsyncFunction("clearShield") {
      ShieldState.clear(context)
    }

    AsyncFunction("pauseShield") { seconds: Int ->
      ShieldState.pauseUntil(context, System.currentTimeMillis() + seconds.coerceAtLeast(1) * 1000L)
    }
  }

  private fun isoNow(): String =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Instant.now().toString()
    else java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US)
      .apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }
      .format(java.util.Date())

  companion object {
    /** Set while JS is alive to hear about blocked apps; the service works without it. */
    @Volatile
    var onHit: ((String) -> Unit)? = null
  }
}
