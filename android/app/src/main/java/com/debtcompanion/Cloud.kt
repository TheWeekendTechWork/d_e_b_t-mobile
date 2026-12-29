package com.debtcompanion

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import com.facebook.react.*
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.net.URL
import java.security.KeyStore
import java.text.SimpleDateFormat
import java.util.*
import java.util.concurrent.Executors
import javax.crypto.*
import javax.crypto.spec.GCMParameterSpec
import javax.net.ssl.HttpsURLConnection
import org.json.*

object Cloud {
    private const val alias = "debt.mobile"
    private fun prefs(c: Context) = c.getSharedPreferences("cloud", Context.MODE_PRIVATE)
    fun configured(c: Context) = prefs(c).contains("access")
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        return store.getKey(alias, null) as? SecretKey ?: KeyGenerator.getInstance("AES", "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build())
            generateKey()
        }
    }
    private fun seal(value: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        return android.util.Base64.encodeToString(cipher.iv + cipher.doFinal(value.toByteArray()), 2)
    }
    private fun read(c: Context, name: String): JSONObject? {
        val raw = prefs(c).getString(name, null) ?: return null
        val bytes = android.util.Base64.decode(raw, 2)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, 12))
        return JSONObject(String(cipher.doFinal(bytes, 12, bytes.size - 12)))
    }
    @Synchronized fun setup(c: Context, json: JSONObject) {
        require(json.getString("host").matches(Regex("[a-z0-9-]+([.][a-z0-9-]+)?[.]turso[.]io")))
        require(json.getString("token").isNotBlank())
        json.put("issued",System.currentTimeMillis())
        val result = fetch(c, json)
        val editor = prefs(c).edit()
        if (read(c, "access")?.optString("host") != json.getString("host")) editor.clear()
        check(editor.putString("access",seal(json.toString()))
            .putString("snapshot",seal(result.toString())).commit())
    }
    // Read only the expiry for reminders. Turso still validates the bearer token.
    fun expiry(c: Context): Double? {
        val access = read(c,"access") ?: return null
        val expiry = runCatching {
            val payload = access.getString("token").split('.')[1]
            JSONObject(String(android.util.Base64.decode(payload, android.util.Base64.URL_SAFE)))
                .getLong("exp") * 1000L
        }.getOrNull()
        val issued = access.optLong("issued", 0)
        return (expiry ?: if (issued > 0) issued + 90L * 86400000 else 0L).toDouble()
    }
    @Synchronized fun limits(c: Context, scope: String, changes: String?): String {
        require(scope.matches(Regex("(all|[0-9]+)-[0-9]{4}-(0[1-9]|1[0-2])")))
        val key = "limits." + scope
        if (changes != null) {
            require(changes.length <= 65536)
            val limits = JSONObject(changes)
            for (id in limits.keys()) {
                require(id.matches(Regex("[0-9]+")) && limits.getLong(id) in 1..999999999999L)
            }
            check(prefs(c).edit().putString(key, seal(limits.toString())).commit())
        }
        return read(c,key)?.toString() ?: "{}"
    }
    private fun today() = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    private fun fetch(c: Context, access: JSONObject): JSONObject {
        val day = today()
        val sql = c.assets.open("snapshot.sql").bufferedReader().use { it.readText() }
        val arg = JSONObject().put("type","text").put("value",day)
        val stmt = JSONObject().put("sql",sql).put("args",JSONArray().put(arg))
        // Older ledgers have no event table until their first import or check.
        val audit = JSONObject().put("sql", """
            SELECT json_object('account',account_id,'id',id,'kind',kind,
              'created',created_at,'details',json(details)) FROM account_events ORDER BY id DESC
        """.trimIndent())
        val requests = JSONArray().put(JSONObject().put("type","execute").put("stmt",stmt))
            .put(JSONObject().put("type","execute").put("stmt",audit))
            .put(JSONObject().put("type","close"))
        val url = URL("https://" + access.getString("host") + "/v2/pipeline")
        val conn = url.openConnection() as HttpsURLConnection
        try {
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 10000
            conn.readTimeout = 20000
            conn.useCaches = false
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.setRequestProperty("Authorization","Bearer " + access.getString("token"))
            conn.setRequestProperty("Content-Type","application/json")
            conn.outputStream.use { it.write(JSONObject().put("requests",requests).toString().toByteArray()) }
            check(conn.responseCode == 200)
            val results = JSONObject(conn.inputStream.bufferedReader().use { it.readText() }).getJSONArray("results")
            fun unpack(index: Int): JSONArray {
                val rows = results.getJSONObject(index).getJSONObject("response")
                    .getJSONObject("result").getJSONArray("rows")
                return JSONArray().apply {
                    for (i in 0 until rows.length()) {
                        put(JSONObject(rows.getJSONArray(i).getJSONObject(0).getString("value")))
                    }
                }
            }
            val snapshot = JSONObject().put("today",day).put("accounts",unpack(0))
                .put("updated",System.currentTimeMillis())
            val auditResult = results.optJSONObject(1)
            if (auditResult?.optString("type") == "ok") snapshot.put("events",unpack(1))
            else if (auditResult?.optJSONObject("error")?.optString("message")
                    ?.contains("no such table: account_events") == true) snapshot.put("events",JSONArray())
            return snapshot
        } finally { conn.disconnect() }
    }
    @Synchronized fun load(c: Context, force: Boolean): JSONObject {
        val cache = read(c,"snapshot")
        val age = System.currentTimeMillis() - (cache?.getLong("updated") ?: 0L)
        if (!force && cache != null && age in 0L until 21600000L && cache.getString("today")==today()) return cache
        try {
            val result = fetch(c,requireNotNull(read(c,"access")))
            check(prefs(c).edit().putString("snapshot",seal(result.toString())).commit())
            return result
        } catch (e: Exception) {
            if (cache != null) return cache.put("stale",true)
            throw e
        }
    }
}

class CloudModule(private val c: ReactApplicationContext): ReactContextBaseJavaModule(c) {
    private val executor = Executors.newSingleThreadExecutor()
    override fun getName() = "DebtCloud"
    @ReactMethod fun limits(scope: String, changes: String?, promise: Promise) {
        executor.execute {
            try {
                check((c.currentActivity as? MainActivity)?.unlocked == true)
                check(c.lifecycleState == com.facebook.react.common.LifecycleState.RESUMED)
                promise.resolve(Cloud.limits(c,scope,changes))
            } catch (_: Exception) { promise.reject("LIMITS","Budget storage unavailable") }
        }
    }
    @ReactMethod fun expiry(promise: Promise) {
        executor.execute {
            try { promise.resolve(Cloud.expiry(c)) }
            catch (_: Exception) { promise.reject("ACCESS","Cannot read expiry") }
        }
    }
    @ReactMethod fun snapshot(force: Boolean, promise: Promise) {
        executor.execute {
            try {
                check((c.currentActivity as? MainActivity)?.unlocked == true)
                check(c.lifecycleState == com.facebook.react.common.LifecycleState.RESUMED)
                promise.resolve(if (Cloud.configured(c)) Cloud.load(c,force).toString() else null)
            } catch (_: Exception) { promise.reject("SYNC","Cannot refresh ledger") }
        }
    }
}
class CloudPackage: ReactPackage {
    override fun createNativeModules(c: ReactApplicationContext) = listOf<NativeModule>(CloudModule(c))
    override fun createViewManagers(c: ReactApplicationContext) = listOf<ViewManager<*,*>>(FlowChartManager())
}
