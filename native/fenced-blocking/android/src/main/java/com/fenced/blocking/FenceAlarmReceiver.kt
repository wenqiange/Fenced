package com.fenced.blocking

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.WindowManager

/**
 * Starts the monitor when a scheduled block begins, and restores the alarm
 * after a reboot or an update, which both drop it.
 */
class FenceAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val pending = goAsync()
    arm(context.applicationContext) { pending.finish() }
  }

  companion object {
    private const val RETRY_MS = 5 * 60 * 1000L
    private const val PROBE_TIMEOUT_MS = 5_000L

    /** Starts the monitor now if a block is running, or sets an alarm for the next one. */
    fun arm(context: Context, done: () -> Unit = {}) {
      val state = ShieldState.read(context)
      val now = System.currentTimeMillis()
      if (state.active && state.inWindow(now)) {
        startMonitor(context, done)
        return
      }
      if (state.active) state.nextStart(now)?.let { setAlarm(context, it) }
      done()
    }

    // Inexact, so it needs no extra permission: a block can start a few minutes
    // late on an idle phone, when nobody is using it anyway.
    private fun setAlarm(context: Context, at: Long) {
      val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      val intent = PendingIntent.getBroadcast(
        context,
        0,
        Intent(context, FenceAlarmReceiver::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
    }

    private fun tryStart(context: Context): Boolean {
      val service = Intent(context, FenceMonitorService::class.java)
      return try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(service)
        } else {
          context.startService(service)
        }
        true
      } catch (e: IllegalStateException) {
        // Android 12+ refuses foreground services started from the background.
        false
      }
    }

    /**
     * An app with the overlay permission may start one from the background, but
     * since Android 15 only while an overlay is on screen: one invisible pixel.
     */
    private fun startMonitor(context: Context, done: () -> Unit) {
      if (tryStart(context)) return done()
      val main = Handler(Looper.getMainLooper())
      main.post {
        val windows = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        var finished = false
        var probe: View? = null
        fun finish() {
          if (finished) return
          finished = true
          if (!tryStart(context)) setAlarm(context, System.currentTimeMillis() + RETRY_MS)
          probe?.let { runCatching { windows.removeView(it) } }
          done()
        }
        val view = object : View(context) {
          override fun onWindowVisibilityChanged(visibility: Int) {
            super.onWindowVisibilityChanged(visibility)
            if (visibility == VISIBLE) main.post { finish() }
          }
        }
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
          @Suppress("DEPRECATION")
          WindowManager.LayoutParams.TYPE_PHONE
        }
        val flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        val added = runCatching {
          windows.addView(view, WindowManager.LayoutParams(1, 1, type, flags, PixelFormat.TRANSLUCENT))
        }.isSuccess
        if (added) {
          probe = view
          main.postDelayed({ finish() }, PROBE_TIMEOUT_MS)
        } else {
          finish()
        }
      }
    }
  }
}
