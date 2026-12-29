package com.debtcompanion

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import com.tom_roush.pdfbox.text.TextPosition
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.zip.ZipInputStream

private const val limit = 8 * 1024 * 1024
internal fun document(context: Context, uri: Uri, password: String): String {
    require(uri.scheme == "content")
    val resolver = context.contentResolver
    val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME),null,null,null)?.use {
        if (it.moveToFirst()) it.getString(0) else null
    } ?: error("No filename")
    val format = name.substringAfterLast('.').lowercase()
    require(format in listOf("csv","xls","xlsx","pdf"))
    val bytes = requireNotNull(resolver.openInputStream(uri)).use { input ->
        val out=ByteArrayOutputStream()
        val buffer=ByteArray(8192)
        while(true){
            val count=input.read(buffer)
            if(count<0) break
            require(out.size()+count<=limit)
            out.write(buffer,0,count)
        }
        out.toByteArray()
    }
    val result=JSONObject().put("format",format)
    when(format){
        "csv" -> result.put("content",String(bytes,Charsets.UTF_8).removePrefix("\uFEFF"))
        "pdf" -> {
            PDFBoxResourceLoader.init(context.applicationContext)
            PDDocument.load(bytes,password).use { pdf ->
                require(pdf.numberOfPages in 1..100)
                val pages=JSONArray()
                val stripper=object:PDFTextStripper(){
                    var count=0
                    override fun writeString(text:String, positions:MutableList<TextPosition>){
                        if(positions.isEmpty()||text.isBlank()) return
                        require(++count<=60000)
                        val first=positions.first()
                        pages.getJSONArray(currentPageNo-1).put(JSONObject()
                            .put("x",first.xDirAdj.toDouble()).put("y",-first.yDirAdj.toDouble()).put("text",text.trim()))
                    }
                }
                repeat(pdf.numberOfPages){pages.put(JSONArray())}
                stripper.sortByPosition=true
                stripper.writeText(pdf,java.io.StringWriter())
                result.put("pages",pages)
            }
        }
        else -> {
            if (bytes.take(2)==listOf(80.toByte(),75.toByte())){
                ZipInputStream(bytes.inputStream()).use { zip ->
                    val buf=ByteArray(8192)
                    var size=0
                    var entries=0
                    while(zip.nextEntry!=null){
                        require(++entries<=2000)
                        while(true){
                            val n=zip.read(buf)
                            if(n<0) break
                            size+=n
                            require(size<=limit*4)
                        }
                    }
                }
            }
            result.put("content",Base64.encodeToString(bytes,Base64.NO_WRAP))
        }
    }
    return result.toString()
}
