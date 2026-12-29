package com.debtcompanion

import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate

class MainActivity : ReactActivity() {
    @Volatile var unlocked = false
        private set

    // A restored Activity must not remount the ledger without a fresh grant.
    override fun createReactActivityDelegate() = ReactActivityDelegate(this, null)

    override fun onCreate(savedInstanceState: Bundle?) {
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        if (Build.VERSION.SDK_INT >= 31) window.setHideOverlayWindows(true)
        super.onCreate(null)
        if (!UnlockActivity.consumeGrant()) {
            finish()
            return
        }
        unlocked = true
        loadApp("DebtCompanion")
        fitLedgerWindow()
    }

    override fun onStop() {
        unlocked = false
        finishAndRemoveTask()
        super.onStop()
    }
}
