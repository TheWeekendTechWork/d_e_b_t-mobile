package com.debtcompanion

import android.app.KeyguardManager
import android.content.Intent
import android.hardware.biometrics.BiometricManager.Authenticators
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.provider.Settings
import android.view.WindowManager
import android.app.AlertDialog
import android.app.Activity
import java.util.concurrent.atomic.AtomicBoolean

class UnlockActivity : Activity() {
    companion object {
        private val grant = AtomicBoolean(false)
        fun consumeGrant() = grant.getAndSet(false)
    }
    private var pending = false
    private val cancellation = CancellationSignal()

    override fun onCreate(savedInstanceState: Bundle?) {
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        if (Build.VERSION.SDK_INT >= 31) window.setHideOverlayWindows(true)
        super.onCreate(null)
    }

    @Suppress("DEPRECATION")
    override fun onResume() {
        super.onResume()
        if (pending || isFinishing) return
        pending = true
        val lock = getSystemService(KeyguardManager::class.java)
        if (!lock.isDeviceSecure) {
            AlertDialog.Builder(this)
                .setTitle("Set a screen lock")
                .setMessage("Set an Android PIN, pattern or password, then reopen D.E.B.T.")
                .setPositiveButton("Security settings") { _, _ ->
                    startActivity(Intent(Settings.ACTION_SECURITY_SETTINGS))
                    finish()
                }
                .setNegativeButton("Close") { _, _ -> finish() }
                .setOnCancelListener { finish() }.show()
        } else if (Build.VERSION.SDK_INT >= 30) {
            BiometricPrompt.Builder(this)
                .setTitle("Unlock D.E.B.T.")
                .setAllowedAuthenticators(Authenticators.BIOMETRIC_STRONG or Authenticators.DEVICE_CREDENTIAL)
                .build().authenticate(cancellation, mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = unlock()
                    override fun onAuthenticationError(code: Int, message: CharSequence) = finish()
                })
        } else {
            val prompt = lock.createConfirmDeviceCredentialIntent("Unlock D.E.B.T.", null)
            if (prompt == null) finish() else startActivityForResult(prompt, 901)
        }
    }

    @Deprecated("Legacy Android credential confirmation")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != 901) return super.onActivityResult(requestCode, resultCode, data)
        if (resultCode == RESULT_OK) unlock() else finish()
    }

    private fun unlock() {
        if (isFinishing || isDestroyed || !pending) return
        pending = false
        grant.set(true)
        if(callingActivity==android.content.ComponentName(this, MainActivity::class.java)) setResult(RESULT_OK)
        else startActivity(Intent(this, MainActivity::class.java))
        finish()
    }

    override fun onDestroy() {
        cancellation.cancel()
        super.onDestroy()
    }
}
