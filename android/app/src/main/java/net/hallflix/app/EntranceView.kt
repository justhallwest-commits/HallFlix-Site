package net.hallflix.app

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.graphics.Typeface
import android.os.SystemClock
import android.view.View
import kotlin.math.min
import kotlin.math.pow

/**
 * The name and tagline flashed across the last three seconds of a profile's intro video ("MEGAN HAS ENTERED!").
 * The same shape and timing as the website's (web/js/entrance.js and web/entrance.css): change them together.
 * Sizes are in u, 1% of the picture's width.
 */
class EntranceView(ctx: Context, private val title: String, private val tagline: String) : View(ctx) {
    private var began = 0L
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val name = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = font("fonts/barlow-black-italic.ttf") ?: Typeface.create("sans-serif-condensed", Typeface.BOLD_ITALIC) }
    private val tag = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = font("fonts/outfit-bold.ttf") ?: Typeface.DEFAULT_BOLD; textSkewX = -0.2f }

    init { visibility = INVISIBLE; importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }

    private fun font(file: String): Typeface? = try { Typeface.createFromAsset(context.assets, file) } catch (e: Exception) { null }

    /** Start the title (once). */
    fun play() {
        if (began != 0L) return
        began = SystemClock.uptimeMillis()
        visibility = VISIBLE
        invalidate()
    }

    /** 0 to 1 between two moments (ms), easing out. */
    private fun part(ms: Long, from: Int, length: Int): Float = 1f - (1f - ((ms - from) / length.toFloat()).coerceIn(0f, 1f)).pow(3)
    private fun alpha(c: Int, a: Float) = Color.argb((Color.alpha(c) * a.coerceIn(0f, 1f)).toInt(), Color.red(c), Color.green(c), Color.blue(c))

    override fun onDraw(c: Canvas) {
        if (began == 0L || width == 0) return
        val ms = SystemClock.uptimeMillis() - began
        val w = width.toFloat(); val h = height.toFloat(); val u = w / 100f
        val solo = tagline.isEmpty()
        val tall = (if (solo) 10.6f else 13f) * u
        val top = h - 4.6f * u - tall; val mid = top + tall / 2

        val flash = 0.55f * (1f - part(ms, 0, 400))
        if (flash > 0.01f) c.drawColor(alpha(0xFFDFF6FF.toInt(), flash))

        c.save()
        c.rotate(-2.6f, w / 2, mid)
        // The band, wiped in from the left.
        val reach = -4 * u + part(ms, 0, 380) * 108 * u
        c.save()
        c.clipRect(-4 * u, top - 4 * u, reach, top + tall + 4 * u)
        fill.shader = LinearGradient(0f, 0f, w, 0f, intArrayOf(0xE6090416.toInt(), 0xF01E0A36.toInt(), 0xEB0C051C.toInt()), floatArrayOf(0f, 0.45f, 1f), Shader.TileMode.CLAMP)
        c.drawRect(-4 * u, top, w + 4 * u, top + tall, fill)
        glow(c, top, u, 0xFF22D3FF.toInt(), 0xFF8DEAFF.toInt())
        glow(c, top + tall, u, 0xFFC64BFF.toInt(), 0xFFE59BFF.toInt())
        c.restore()

        for (s in SHARDS) {
            val a = part(ms, 250 + (s[4] * 200).toInt(), 700); if (a <= 0f) continue
            val x = s[0] * u; val y = top + s[1] * u + (1 - a) * 2.4f * u
            c.save(); c.translate(x + s[2] * u / 2, y + s[2] * 0.31f * u); c.rotate(s[3]); c.skew(-0.32f, 0f)
            val rw = s[2] * u / 2; val rh = s[2] * 0.31f * u
            fill.shader = null; fill.color = alpha(0x472296FF, a); c.drawRect(-rw, -rh, rw, rh, fill)
            line.color = alpha(0x4D1FA8FF, a); line.strokeWidth = 0.7f * u; c.drawRect(-rw, -rh, rw, rh, line)
            line.color = alpha(0xFF7FE6FF.toInt(), a); line.strokeWidth = 0.14f * u; c.drawRect(-rw, -rh, rw, rh, line)
            c.restore()
        }
        fill.shader = null
        EMBERS.forEachIndexed { i, (ex, ey) ->
            val t = ms - 300 - (i * 310) % 1200
            if (t > 0) {
                val k = (t % 1500) / 1500f; val a = if (k < 0.3f) k / 0.3f else 1f - (k - 0.3f) / 0.7f
                val x = (ex + 0.8f * k) * u; val y = top + (ey + 1.2f - 4.2f * k) * u
                fill.color = alpha(0x55FF7A1F, a); c.drawCircle(x, y, 0.42f * u, fill)
                fill.color = alpha(0xFFFFB36B.toInt(), a); c.drawCircle(x, y, 0.18f * u, fill)
            }
        }

        // The name lands, then the tagline slides in under it. Long words shrink to one line.
        name.textSize = 8.7f * u
        val nw = name.measureText(title); if (nw > 76 * u) name.textSize *= 76 * u / nw
        tag.textSize = 2.75f * u
        val tw = tag.measureText(tagline); if (tw > 76 * u) tag.textSize *= 76 * u / tw
        val cap = name.textSize * 0.7f
        val left = 14.5f * u
        val base = if (solo) mid + cap / 2 else mid + cap / 2 - 1.55f * u
        val land = part(ms, 220, 320)
        if (land > 0f) {
            c.save(); c.translate(-9 * u * (1 - land), 0f); val s = 1 + 0.4f * (1 - land); c.scale(s, s, left + 16 * u, base)
            name.shader = null; name.color = alpha(0xFFFFFAF2.toInt(), land); name.setShadowLayer(0.5f * u, 0f, 0.25f * u, alpha(0xBF000000.toInt(), land))
            c.drawText(title, left, base, name)
            val g = ((ms - 1050) / 750f)
            if (g in 0f..1f) { // a glint runs over the name
                val full = name.measureText(title); val x = left - 12 * u + g * (full + 24 * u)
                name.clearShadowLayer(); name.color = Color.WHITE
                name.shader = LinearGradient(x - 6 * u, 0f, x + 6 * u, 3 * u, intArrayOf(0x0035DCFF, 0xFF35DCFF.toInt(), Color.WHITE, 0x0035DCFF), null, Shader.TileMode.CLAMP)
                c.drawText(title, left, base, name); name.shader = null
            }
            c.restore()
        }
        val slide = part(ms, 480, 340)
        if (!solo && slide > 0f) {
            tag.color = alpha(0xFF2BE3F5.toInt(), slide); tag.setShadowLayer(0.6f * u, 0f, 0f, alpha(0x8C22D3FF.toInt(), slide))
            c.drawText(tagline, left - 0.7f * u + 7 * u * (1 - slide), base + 3.3f * u, tag)
        }

        // The streak of light that brings it all in.
        val sweep = min(1f, ms / 500f)
        if (sweep < 1f) {
            val x = -30 * u + sweep * 138 * u
            c.save(); c.translate(x, mid); c.skew(-0.45f, 0f)
            fill.shader = LinearGradient(0f, 0f, 26 * u, 0f, intArrayOf(0x0022D3FF, 0x8C22D3FF.toInt(), Color.WHITE, 0x00FFFFFF), floatArrayOf(0f, 0.45f, 0.82f, 1f), Shader.TileMode.CLAMP)
            c.drawRect(0f, -tall * 6.5f, 26 * u, tall * 6.5f, fill)
            c.restore(); fill.shader = null
        }
        c.restore()
        postInvalidateOnAnimation()
    }

    /** A neon edge: soft wide strokes under a bright thin one (blur isn't drawn by the hardware canvas on older Fire TVs). */
    private fun glow(c: Canvas, y: Float, u: Float, soft: Int, core: Int) {
        for ((size, a) in GLOW) { line.color = alpha(soft, a); line.strokeWidth = size * u; c.drawLine(-4 * u, y, width + 4 * u, y, line) }
        line.color = core; line.strokeWidth = 0.26f * u; c.drawLine(-4 * u, y, width + 4 * u, y, line)
    }

    private companion object {
        val GLOW = listOf(2.6f to 0.10f, 1.7f to 0.16f, 0.9f to 0.3f)
        // Across, down (from the band's top edge), size, tilt, delay: as on the website.
        val SHARDS = listOf(floatArrayOf(7.5f, 5.6f, 3.4f, 12f, 0f), floatArrayOf(93.5f, -1.2f, 3.2f, -16f, 0.5f), floatArrayOf(96f, 7.2f, 2.8f, 20f, 1.1f), floatArrayOf(3.4f, 10.4f, 1.7f, -24f, 0.8f))
        val EMBERS = listOf(6f to 3f, 11.4f to 7.6f, 4.6f to 8f, 89.5f to 4f, 91.6f to 9.2f, 98f to 3.6f, 12.6f to 2.4f)
    }
}
