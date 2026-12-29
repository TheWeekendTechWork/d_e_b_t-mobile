package com.debtcompanion

import android.content.Intent
import android.view.View
import com.facebook.react.bridge.Promise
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

    private var pending:Promise?=null
    private var export:String?=null
    private var chosen:android.net.Uri?=null
    var statement:android.net.Uri?=null
        private set

    // Android's document picker backgrounds the activity. Keep the React
    // tree hidden and deny bridge access until a fresh device credential.
    fun pick(csv:String?, promise:Promise) {
        if(pending!=null || !unlocked){promise.reject("BUSY","Picker unavailable");return}
        val intent=if(csv==null) Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*")
            else Intent(Intent.ACTION_CREATE_DOCUMENT).setType("text/csv").putExtra(Intent.EXTRA_TITLE,"review.csv")
        intent.addCategory(Intent.CATEGORY_OPENABLE)
        pending=promise
        export=csv
        chosen=null
        unlocked=false
        window.decorView.findViewById<View>(android.R.id.content).visibility=View.INVISIBLE
        try { startActivityForResult(intent,701) }
        catch(_:Exception){pending=null;promise.reject("PICKER","Picker unavailable");finishAndRemoveTask()}
    }

    @Deprecated("Legacy Android document result")
    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?) {
        val promise=pending
        if(promise==null || requestCode !in 701..702){super.onActivityResult(requestCode,resultCode,data);return}
        if(requestCode==701){
            chosen=if(resultCode==RESULT_OK) data?.data?.takeIf { it.scheme=="content" } else null
            startActivityForResult(Intent(this,UnlockActivity::class.java),702)
            return
        }
        if(resultCode!=RESULT_OK || !UnlockActivity.consumeGrant()){finishAndRemoveTask();return}
        unlocked=true
        window.decorView.findViewById<View>(android.R.id.content).visibility=View.VISIBLE
        val uri=chosen
        val csv=export
        pending=null
        export=null
        chosen=null
        if(uri==null){promise.resolve(false);return}
        if(csv==null) statement=uri
        window.decorView.post {
            if(!unlocked){promise.reject("LOCKED","Unlock first");return@post}
            if(csv==null) promise.resolve(true)
            else kotlin.concurrent.thread {
                try {
                    requireNotNull(contentResolver.openOutputStream(uri,"wt")).use { it.write(csv.toByteArray()) }
                    promise.resolve(true)
                } catch(_:Exception){promise.reject("EXPORT","Cannot export file")}
            }
        }
    }

    override fun onStop() {
        unlocked = false
        if(pending==null) finishAndRemoveTask()
        super.onStop()
    }
}
