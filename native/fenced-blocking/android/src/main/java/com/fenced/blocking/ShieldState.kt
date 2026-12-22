package com.fenced.blocking

import android.content.Context
import android.content.SharedPreferences

/** The running session or schedule as the monitor service needs it, readable without JS. */
class ShieldState(
  val active: Boolean,
  val packages: Set<String>,
  /** Flat [start, end, start, end…] epoch milliseconds, one pair per focus block. */
  private val windows: List<Long>,
  private val pausedUntil: Long,
) {
  val endsAt: Long get() = windows.lastOrNull() ?: 0L

  fun isBlockingAt(now: Long): Boolean = now >= pausedUntil && inWindow(now)

  fun inWindow(now: Long): Boolean =
    windows.chunked(2).any { it.size == 2 && now >= it[0] && now < it[1] }

  /** When the next block begins, or null when none is left. */
  fun nextStart(now: Long): Long? =
    windows.filterIndexed { index, at -> index % 2 == 0 && at > now }.minOrNull()

  companion object {
    private const val ACTIVE = "shield_active"
    private const val PACKAGES = "blocked_packages"
    private const val WINDOWS = "windows"
    private const val PAUSED_UNTIL = "paused_until_ms"
    private const val MESSAGE = "shield_message"

    private fun prefs(context: Context): SharedPreferences =
      context.getSharedPreferences("fenced_blocking_prefs", Context.MODE_PRIVATE)

    fun read(context: Context): ShieldState = prefs(context).let { p ->
      ShieldState(
        active = p.getBoolean(ACTIVE, false),
        packages = p.getStringSet(PACKAGES, null).orEmpty(),
        windows = p.getString(WINDOWS, null).orEmpty().split(",").mapNotNull { it.toLongOrNull() },
        pausedUntil = p.getLong(PAUSED_UNTIL, 0L),
      )
    }

    fun start(context: Context, packages: Set<String>, windows: List<Long>) {
      prefs(context).edit()
        .putBoolean(ACTIVE, true)
        .putStringSet(PACKAGES, packages)
        .putString(WINDOWS, windows.joinToString(","))
        .putLong(PAUSED_UNTIL, 0L)
        .apply()
    }

    fun clear(context: Context) {
      prefs(context).edit().putBoolean(ACTIVE, false).putLong(PAUSED_UNTIL, 0L).apply()
    }

    fun pauseUntil(context: Context, untilMs: Long) {
      prefs(context).edit().putLong(PAUSED_UNTIL, untilMs).apply()
    }

    fun message(context: Context): String = prefs(context).getString(MESSAGE, null).orEmpty().trim()

    fun setMessage(context: Context, message: String) {
      prefs(context).edit().putString(MESSAGE, message.take(140)).apply()
    }
  }
}
