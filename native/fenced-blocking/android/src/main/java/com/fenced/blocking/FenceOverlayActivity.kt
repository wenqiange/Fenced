package com.fenced.blocking

import android.app.Activity
import android.content.Context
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

    val prefs = getSharedPreferences(FencedBlockingModule.PREFS_NAME, Context.MODE_PRIVATE)
    val customMessage = prefs.getString(FencedBlockingModule.KEY_SHIELD_MESSAGE, "")?.trim().orEmpty()

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#1F3D30"))
      setPadding(64, 64, 64, 64)
    }

    val title = TextView(this).apply {
      text = "Fenced"
      textSize = 28f
      setTextColor(Color.parseColor("#FAF7F2"))
      gravity = Gravity.CENTER
    }

    val subtitle = TextView(this).apply {
      text = if (customMessage.isNotEmpty()) {
        "“$customMessage”"
      } else {
        "This app is paused during your focus session."
      }
      textSize = 16f
      setTextColor(Color.parseColor("#D9E3DD"))
      gravity = Gravity.CENTER
      setPadding(0, 24, 0, 48)
    }

    val returnBtn = Button(this).apply {
      text = "Return to focus"
      setBackgroundColor(Color.parseColor("#FAF7F2"))
      setTextColor(Color.parseColor("#1F3D30"))
      setOnClickListener {
        val home = Intent(Intent.ACTION_MAIN).apply {
          addCategory(Intent.CATEGORY_HOME)
          flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        startActivity(home)
        finish()
      }
    }

    root.addView(title)
    root.addView(subtitle)
    root.addView(returnBtn)
    setContentView(root)
  }

  companion object {
    const val EXTRA_BLOCKED_PACKAGE = "blocked_package"
  }
}
