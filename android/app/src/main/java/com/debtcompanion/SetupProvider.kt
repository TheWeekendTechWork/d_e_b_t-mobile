package com.debtcompanion

import android.content.ContentProvider
import android.content.ContentValues
import android.net.Uri
import android.os.Binder
import android.os.ParcelFileDescriptor
import org.json.JSONObject
import kotlin.concurrent.thread

// Only the authorized ADB shell can stream setup data. No credential reads.
class SetupProvider: ContentProvider() {
    override fun onCreate() = true
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        check(Binder.getCallingUid() == 2000 && mode == "w" && uri.path == "/access")
        require(requireNotNull(context).getSystemService(android.app.KeyguardManager::class.java).isDeviceSecure)
        val pipe = ParcelFileDescriptor.createPipe()
        thread {
            try {
                val body = ParcelFileDescriptor.AutoCloseInputStream(pipe[0]).bufferedReader().use { reader ->
                    val buffer = CharArray(16385)
                    var length = 0
                    while (length < buffer.size) {
                        val count = reader.read(buffer, length, buffer.size - length)
                        if (count == -1) break
                        length += count
                    }
                    require(length < buffer.size)
                    String(buffer, 0, length)
                 }
                Cloud.setup(requireNotNull(context), JSONObject(body))
            } catch (_: Exception) { /* Keep previous configuration on failure. */ }
        }
        return pipe[1]
    }
    override fun getType(uri: Uri): String? = null
    override fun query(uri: Uri, p: Array<out String>?, s: String?, args: Array<out String>?, order: String?) = null
    override fun insert(uri: Uri, v: ContentValues?) = null
    override fun delete(uri: Uri, s: String?, args: Array<out String>?) = 0
    override fun update(uri: Uri, v: ContentValues?, s: String?, args: Array<out String>?) = 0
}
