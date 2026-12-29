package com.debtcompanion

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.view.View
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

class FlowChartManager : SimpleViewManager<FlowChart>() {
    override fun getName() = "DebtFlowChart"
    override fun createViewInstance(context: ThemedReactContext) = FlowChart(context)

    @ReactProp(name = "values")
    fun values(view: FlowChart, data: ReadableArray?) {
        view.values = data?.let { array -> List(array.size()) { array.getDouble(it).toFloat() } } ?: emptyList()
        view.invalidate()
    }

    @ReactProp(name = "ribbons")
    fun ribbons(view: FlowChart, data: ReadableArray?) {
        view.ribbons = data?.let { array -> List(array.size()) { i ->
            val row = requireNotNull(array.getMap(i))
            Ribbon(row.getBoolean("left"),row.getDouble("edge").toFloat(),row.getDouble("center").toFloat(),
                row.getDouble("height").toFloat(),Color.parseColor(row.getString("color")))
        }} ?: emptyList()
        view.invalidate()
    }
}

data class Ribbon(val left: Boolean, val edge: Float, val center: Float, val size: Float, val color: Int)

class FlowChart(context: Context) : View(context) {
    var values = emptyList<Float>()
    var ribbons = emptyList<Ribbon>()
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG)
    private val path = Path()

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        val gap = resources.displayMetrics.density * 2f
        if (ribbons.isNotEmpty()) {
            val scale = h / 380f
            pen.style = Paint.Style.FILL
            for (r in ribbons) {
                val x = if (r.left) gap*2 else w-gap*2
                val y = r.edge * scale
                val mid = w / 2
                val handle = (x+mid)/2
                val inner = r.center * scale
                val size = r.size * scale
                path.reset()
                path.moveTo(x,y)
                path.cubicTo(handle,y,handle,inner,mid,inner)
                path.lineTo(mid,inner+size)
                path.cubicTo(handle,inner+size,handle,y+size,x,y+size)
                path.close()
                pen.color = r.color
                pen.alpha = 120
                canvas.drawPath(path,pen)
                pen.color = r.color
                canvas.drawRect(x-gap,y,x+gap,y+size,pen)
            }
            pen.color = Color.rgb(36,70,51)
            canvas.drawRect(w/2-gap,100*scale,w/2+gap,280*scale,pen)
        } else if (values.isNotEmpty()) {
            val low = minOf(0f,values.min())
            val high = maxOf(0f,values.max())
            fun y(value: Float) = if (high == low) h/2 else gap+(h-2*gap)*(high-value)/(high-low)
            path.reset()
            path.moveTo(0f,y(0f))
            values.forEachIndexed { i, value -> path.lineTo((i+0.5f)*w/values.size,y(value)) }
            path.lineTo(w,y(values.last()))
            pen.style = Paint.Style.STROKE
            pen.color = Color.rgb(20,107,50)
            pen.strokeWidth = gap*1.25f
            canvas.drawPath(path,pen)
            path.lineTo(w,y(0f))
            path.close()
            pen.style = Paint.Style.FILL
            pen.alpha = 32
            canvas.drawPath(path,pen)
            pen.color = Color.rgb(140,158,146)
            pen.strokeWidth = gap/2
            canvas.drawLine(0f,y(0f),w,y(0f),pen)
        }
    }
}
