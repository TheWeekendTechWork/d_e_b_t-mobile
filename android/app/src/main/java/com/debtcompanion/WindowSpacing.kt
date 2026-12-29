package com.debtcompanion

import android.app.Activity
import android.os.Build
import android.view.View
import android.view.WindowInsets

// Android 15+ lays the activity behind the system bars. Apply their union
// with the keyboard and cutout once, even after rotation or window resizing.
fun Activity.fitLedgerWindow() {
    if (Build.VERSION.SDK_INT < 35) return
    val content = findViewById<View>(android.R.id.content)
    content.setOnApplyWindowInsetsListener { view, insets ->
        val safe = insets.getInsets(
            WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime()
        )
        view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
        insets
    }
    content.requestApplyInsets()
}
