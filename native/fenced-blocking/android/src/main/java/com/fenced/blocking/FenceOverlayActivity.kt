package com.fenced.blocking

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Full-screen, opaque interception screen launched when a fenced app is opened.
 * Calm pine aesthetic, optional custom shield message, and direct return home.
 */
class FenceOverlayActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val message = ShieldState.message(this)

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#1F3D30"))
      setPadding(64, 64, 64, 64)
    }

    root.addView(TextView(this).apply {
      text = "Fenced"
      textSize = 28f
      setTextColor(Color.parseColor("#FAF7F2"))
      gravity = Gravity.CENTER
    })

    root.addView(TextView(this).apply {
      text = if (message.isNotEmpty()) "“$message”" else getString(R.string.fenced_paused)
      textSize = 16f
      setTextColor(Color.parseColor("#D9E3DD"))
      gravity = Gravity.CENTER
      setPadding(0, 24, 0, 48)
    })

    root.addView(Button(this).apply {
      setText(R.string.fenced_return)
      setBackgroundColor(Color.parseColor("#FAF7F2"))
      setTextColor(Color.parseColor("#1F3D30"))
      setOnClickListener { goHome() }
    })

    setContentView(root)
  }

  // Back would reveal the blocked app for a moment before the next intercept.
  @Deprecated("Activity still dispatches back here; this screen has no fragments")
  override fun onBackPressed() = goHome()

  private fun goHome() {
    startActivity(
      Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    )
    finish()
  }
}
