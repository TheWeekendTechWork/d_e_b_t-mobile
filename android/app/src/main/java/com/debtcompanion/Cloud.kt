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
        val results = pipeline(access, requests)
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
        if (auditResult?.optString("type") == "ok") snapshot.put("events",unpack(1)).put("auditTable",true)
        else if (auditResult?.optJSONObject("error")?.optString("message")
                ?.contains("no such table: account_events") == true) snapshot.put("events",JSONArray())
        return snapshot.put("manage",access.optBoolean("manage"))
    }
    private fun pipeline(access: JSONObject, requests: JSONArray): JSONArray {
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
            return JSONObject(conn.inputStream.bufferedReader().use { it.readText() }).getJSONArray("results")
        } finally { conn.disconnect() }
    }
    @Synchronized fun insert(c: Context, request: JSONObject): Int {
        val access = requireNotNull(read(c,"access"))
        check(access.optBoolean("manage"))
        val cached = requireNotNull(read(c,"snapshot"))
        require(cached.getLong("updated") == request.getLong("version"))
        val id = request.getInt("account")
        val accounts = cached.getJSONArray("accounts")
        val bank = (0 until accounts.length()).map { accounts.getJSONObject(it) }.single { it.getInt("id")==id }
        require(bank.optInt("archived")==0)
        val history = bank.getJSONArray("activity")
        val latest = (0 until history.length()).maxOfOrNull { history.getJSONArray(it).getLong(0) } ?: 0L
        val rows = request.getJSONArray("rows")
        require(rows.length() in 1..2000 && request.toString().length <= 1500000)
        val date = SimpleDateFormat("yyyy-MM-dd",Locale.US).apply { isLenient=false }
        fun valid(value:String) = value.length==10 && date.format(date.parse(value)!!)==value
        for(i in 0 until rows.length()) {
            val r=rows.getJSONObject(i)
            require(valid(r.getString("date")) && r.getString("type") in listOf("DEBIT","CREDIT"))
            require(r.getString("description").trim().length in 1..200 && r.optString("notes").length<=500)
            require(r.getLong("paise") in 1L..999999999999L && r.getLong("paise").toString()==r.get("paise").toString())
            if (!r.isNull("frequency")) {
                require(r.isNull("template") && valid(r.getString("start")))
                require(r.getString("frequency") in listOf("daily","weekly","monthly","quarterly","yearly"))
            }
        }
        fun arg(v: Any) = JSONObject().put("type",if(v is Number) "integer" else "text").put("value",v.toString())
        val args=JSONArray().put(arg(id)).put(arg(bank.getString("name"))).put(arg(bank.getString("baselineAt")))
            .put(arg(history.length())).put(arg(latest)).put(arg(rows.toString()))
        val sql=c.assets.open("insert.sql").bufferedReader().use { it.readText() }
        fun step(sqlText:String, params:JSONArray, after:Int):JSONObject {
            val step=JSONObject().put("stmt",JSONObject().put("sql",sqlText).put("args",params))
            if(after>=0) step.put("condition",JSONObject().put("type","ok").put("step",after))
            return step
        }
        val steps=JSONArray().put(step("BEGIN IMMEDIATE",JSONArray(),-1)).put(step(sql,args,0))
        if(cached.optBoolean("auditTable") && !request.isNull("audit")){
            val audit=request.getJSONObject("audit")
            require(audit.getInt("inserted")==rows.length())
            steps.put(step("INSERT INTO account_events(account_id,kind,details) VALUES(?1,'import',?2)",
                JSONArray().put(arg(id)).put(arg(audit.toString())),1))
        }
        val commit=steps.length()
        steps.put(step("COMMIT",JSONArray(),commit-1))
        // Closing the stream rolls back any transaction whose guarded commit was skipped.
        val batch=JSONObject().put("type","batch").put("batch",JSONObject().put("steps",steps))
        val result=pipeline(access,JSONArray().put(batch).put(JSONObject().put("type","close")))
            .getJSONObject(0).getJSONObject("response").getJSONObject("result").getJSONArray("step_results")
        check(!result.isNull(commit) && result.getJSONObject(1).getInt("affected_row_count")==rows.length())
        prefs(c).edit().remove("snapshot").commit()
        return rows.length()
    }
    @Synchronized fun mapping(c:Context, schema:String, value:String?):String? {
        require(schema.length<=8192)
        val hash=java.security.MessageDigest.getInstance("SHA-256").digest(schema.toByteArray())
        val key="mapping."+android.util.Base64.encodeToString(hash,2)
        if(value!=null){
            require(value.length<=512)
            val editor=prefs(c).edit()
            if(value.isEmpty()) editor.remove(key) else editor.putString(key,seal(JSONObject().put("positions",value).toString()))
            check(editor.commit())
        }
        return read(c,key)?.getString("positions")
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
    private fun manage(promise:Promise, action:()->Any?) {
        executor.execute {
            try {
                check((c.currentActivity as? MainActivity)?.unlocked==true && c.lifecycleState==com.facebook.react.common.LifecycleState.RESUMED)
                promise.resolve(action())
            } catch (_:Exception){promise.reject("MANAGE","Operation unavailable")}
        }
    }
    @ReactMethod fun chooseDocument(export:String?, promise:Promise){
        c.runOnUiQueueThread {
            val activity=c.currentActivity as? MainActivity
            if(activity?.unlocked!=true) promise.reject("LOCKED","Unlock first")
            else activity.pick(export,promise)
        }
    }
    @ReactMethod fun parseDocument(password:String,promise:Promise) = manage(promise){
        document(c,requireNotNull((c.currentActivity as MainActivity).statement),password)
    }
    @ReactMethod fun insert(payload:String,promise:Promise) = manage(promise){Cloud.insert(c,JSONObject(payload))}
    @ReactMethod fun mapping(schema:String,value:String?,promise:Promise) = manage(promise){Cloud.mapping(c,schema,value)}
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
