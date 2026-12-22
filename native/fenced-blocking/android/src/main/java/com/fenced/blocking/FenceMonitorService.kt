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
 *
 * It follows the stored focus windows by itself, because the JS that started
 * the session is suspended or gone while the user is in another app.
 */
class FenceMonitorService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var lastInterceptAt = 0L
  private var lastQueryAt = 0L
  private var foregroundPkg: String? = null

  private val pollRunnable = object : Runnable {
    override fun run() {
      if (checkForegroundApp()) handler.postDelayed(this, POLL_INTERVAL_MS)
    }
  }

  override fun onCreate() {
    super.onCreate()
    ensureNotificationChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // First, always: Android kills an app whose foreground service skips this.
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

  /** Returns false once the session is over and the service has stopped. */
  private fun checkForegroundApp(): Boolean {
    val state = ShieldState.read(this)
    val now = System.currentTimeMillis()
    if (!state.active || now >= state.endsAt) {
      ShieldState.clear(this)
      stopSelf()
      return false
    }

    // Between scheduled blocks an alarm waits instead of this service.
    val next = state.nextStart(now)
    if (!state.inWindow(now) && next != null && next - now > LONGEST_BREAK_MS) {
      FenceAlarmReceiver.arm(this)
      stopSelf()
      return false
    }

    trackForeground(now)
    if (!state.isBlockingAt(now)) return true

    val pkg = foregroundPkg ?: return true
    if (pkg in state.packages && now - lastInterceptAt > INTERCEPT_COOLDOWN_MS) {
      lastInterceptAt = now
      startActivity(
        Intent(this, FenceOverlayActivity::class.java)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      )
      FencedBlockingModule.onHit?.invoke(pkg)
    }
    return true
  }

  /**
   * Usage events only report changes, so the last app seen stays the current
   * one until another opens. The first look goes back far enough to find an
   * app that was already open when the session started.
   */
  private fun trackForeground(now: Long) {
    val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return
    val from = if (lastQueryAt == 0L) now - FIRST_LOOKBACK_MS else lastQueryAt - QUERY_OVERLAP_MS
    val events = usm.queryEvents(from, now)
    lastQueryAt = now
    val event = UsageEvents.Event()
    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      // Same value as ACTIVITY_RESUMED, and available on every supported version.
      @Suppress("DEPRECATION")
      if (event.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND) foregroundPkg = event.packageName
    }
  }

  private fun ensureNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      getSystemService(NotificationManager::class.java)?.createNotificationChannel(
        NotificationChannel(
          CHANNEL_ID,
          getString(R.string.fenced_channel),
          NotificationManager.IMPORTANCE_LOW
        )
      )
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
      .setContentTitle(getString(R.string.fenced_channel))
      .setContentText(getString(R.string.fenced_notification))
      .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
      .setOngoing(true)
      .build()
  }

  companion object {
    private const val CHANNEL_ID = "fenced_monitor_channel"
    private const val NOTIFICATION_ID = 4102
    private const val POLL_INTERVAL_MS = 800L
    private const val LONGEST_BREAK_MS = 60 * 60 * 1000L
    private const val INTERCEPT_COOLDOWN_MS = 1_500L
    private const val FIRST_LOOKBACK_MS = 60 * 60 * 1000L
    /** Events can be written slightly late; re-reading a few is harmless. */
    private const val QUERY_OVERLAP_MS = 2_000L
  }
}
