package com.fenced.blocking

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper

/**
 * START_STICKY specialUse foreground service that polls UsageStatsManager
 * every 800ms during an active focus session (no AccessibilityService).
 */
class FenceMonitorService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var lastInterceptAt = 0L

  private val pollRunnable = object : Runnable {
    override fun run() {
      checkForegroundApp()
      handler.postDelayed(this, POLL_INTERVAL_MS)
    }
  }

  override fun onCreate() {
    super.onCreate()
    ensureNotificationChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val prefs = getSharedPreferences(FencedBlockingModule.PREFS_NAME, Context.MODE_PRIVATE)
    if (!prefs.getBoolean(FencedBlockingModule.KEY_ACTIVE, false)) {
      stopSelf()
      return START_NOT_STICKY
    }

    startForeground(NOTIFICATION_ID, buildNotification())
    handler.removeCallbacks(pollRunnable)
    handler.post(pollRunnable)
    return START_STICKY
  }

  override fun onDestroy() {
    handler.removeCallbacks(pollRunnable)
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  private fun checkForegroundApp() {
    val prefs = getSharedPreferences(FencedBlockingModule.PREFS_NAME, Context.MODE_PRIVATE)
    if (!prefs.getBoolean(FencedBlockingModule.KEY_ACTIVE, false)) {
      stopSelf()
      return
    }
    val now = System.currentTimeMillis()
    val pausedUntil = prefs.getLong(FencedBlockingModule.KEY_PAUSED_UNTIL, 0L)
    if (now < pausedUntil) return

    val blocked = prefs.getStringSet(FencedBlockingModule.KEY_BLOCKED_PACKAGES, emptySet()) ?: emptySet()
    if (blocked.isEmpty()) return

    val foregroundPkg = currentForegroundPackage(now) ?: return
    if (foregroundPkg == packageName || foregroundPkg == "com.android.settings") return

    if (blocked.contains(foregroundPkg) && now - lastInterceptAt > INTERCEPT_COOLDOWN_MS) {
      lastInterceptAt = now
      val overlay = Intent(this, FenceOverlayActivity::class.java).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        putExtra(FenceOverlayActivity.EXTRA_BLOCKED_PACKAGE, foregroundPkg)
      }
      startActivity(overlay)
    }
  }

  private fun currentForegroundPackage(now: Long): String? {
    val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return null
    val events = usm.queryEvents(now - 5_000L, now)
    val event = UsageEvents.Event()
    var lastPkg: String? = null
    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      val isResumed = event.eventType == UsageEvents.Event.ACTIVITY_RESUMED ||
        @Suppress("DEPRECATION") (event.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND)
      if (isResumed) {
        lastPkg = event.packageName
      }
    }
    return lastPkg
  }

  private fun ensureNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val mgr = getSystemService(NotificationManager::class.java)
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Active focus session",
        NotificationManager.IMPORTANCE_LOW
      )
      mgr?.createNotificationChannel(channel)
    }
  }

  private fun buildNotification(): Notification {
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    return builder
      .setContentTitle("Fenced focus active")
      .setContentText("Distracting apps are shielded during your session.")
      .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
      .setOngoing(true)
      .build()
  }

  companion object {
    const val ACTION_START = "com.fenced.blocking.START"
    private const val CHANNEL_ID = "fenced_monitor_channel"
    private const val NOTIFICATION_ID = 4102
    private const val POLL_INTERVAL_MS = 800L
    private const val INTERCEPT_COOLDOWN_MS = 1_500L
  }
}
