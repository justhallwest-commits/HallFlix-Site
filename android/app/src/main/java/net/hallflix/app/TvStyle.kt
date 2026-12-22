package net.hallflix.app

import android.app.Activity
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.StateListDrawable
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject

// ── HallFlix Modes on the native TV screens ──
// The server describes the mode that is on (server/src/tvstyle.js, sent as tvStyle by /api/boot) and these screens draw
// what it says: corner shapes, frames, slanted buttons, lettering, words. Nothing here knows a mode by name, so a new
// mode needs no new app. Anything a description leaves out keeps the standard look.
//
// Kept light for Fire TV sticks: plain filled shapes, no blur, no shadows, nothing that moves on its own. Paths and
// gradients are worked out once per size, and artwork is cut to shape by the shape it is painted into, not by a clip.

/** One group of the description ("card", "button"…), read once. */
class StyleBlock(private val o: JSONObject, private val under: StyleBlock? = null) {
    private val colours = HashMap<String, IntArray?>()
    fun str(k: String, def: String = ""): String = o.optString(k).ifEmpty { null } ?: under?.str(k, def) ?: def
    fun num(k: String, def: Float): Float = if (o.has(k)) o.optDouble(k, def.toDouble()).toFloat() else under?.num(k, def) ?: def
    fun flag(k: String): Boolean = if (o.has(k)) o.optBoolean(k) else under?.flag(k) ?: false
    fun obj(k: String): JSONObject? = o.optJSONObject(k)
    fun list(k: String): JSONArray? = o.optJSONArray(k)
    /** One colour, or null when it isn't given (or isn't a colour). */
    fun color(k: String): Int? = colors(k)?.firstOrNull()
    fun colors(k: String): IntArray? = colours.getOrPut(k) { parse(o.opt(k)) } ?: under?.colors(k)

    companion object {
        fun parse(v: Any?): IntArray? {
            val names = when (v) { is JSONArray -> (0 until v.length()).map { v.optString(it) }; is String -> listOf(v); else -> return null }
            return names.mapNotNull { try { Color.parseColor(it) } catch (e: Exception) { null } }.toIntArray().takeIf { it.isNotEmpty() }
        }
    }
}

object TvStyle {
    var heading: StyleBlock? = null; private set
    var card: StyleBlock? = null; private set
    var button: StyleBlock? = null; private set
    var menu: StyleBlock? = null; private set
    var page: StyleBlock? = null; private set
    var player: StyleBlock? = null; private set
    private var words = JSONObject()

    fun apply(o: JSONObject?) {
        fun block(k: String) = o?.optJSONObject(k)?.let { StyleBlock(it) }
        heading = block("heading"); card = block("card"); button = block("button"); menu = block("menu"); page = block("page"); player = block("player")
        words = o?.optJSONObject("words") ?: JSONObject()
    }

    /** The mode's word for something ("My List" → "Roster"), or the usual one. */
    fun word(key: String, usual: String): String = words.optString(key).ifEmpty { usual }
    fun has(key: String): Boolean = words.optString(key).isNotEmpty()

    /** A home row's title in the mode's words: by its id, or by how it starts. */
    fun rowTitle(id: String, title: String): String {
        words.optJSONObject("rows")?.optString(id)?.ifEmpty { null }?.let { return it }
        val starts = words.optJSONArray("starts") ?: return title
        for (i in 0 until starts.length()) {
            val p = starts.optJSONArray(i) ?: continue
            if (p.optString(0).isNotEmpty() && title.startsWith(p.optString(0))) return p.optString(1) + title.removePrefix(p.optString(0))
        }
        return title
    }
}

// ── Shapes ──

/** An outline by name: notch (two corners cut), slant (leaning ends), square, or round. */
fun shapePath(into: Path, shape: String, l: Float, t: Float, r: Float, b: Float, cut: Float): Path = into.apply {
    rewind()
    val c = minOf(cut, (r - l) / 2, if (shape == "notch") (b - t) / 2 else Float.MAX_VALUE).coerceAtLeast(0f)
    when (shape) {
        "notch" -> { moveTo(l, t); lineTo(r - c, t); lineTo(r, t + c); lineTo(r, b); lineTo(l + c, b); lineTo(l, b - c); close() }
        "slant" -> { moveTo(l + c, t); lineTo(r, t); lineTo(r - c, b); lineTo(l, b); close() }
        "square" -> addRect(l, t, r, b, Path.Direction.CW)
        else -> addRoundRect(l, t, r, b, c, c, Path.Direction.CW)
    }
}

/** Colours across a shape: one is flat, more run from one side to the other (or top to bottom). */
fun Paint.fill(colors: IntArray, l: Float, t: Float, r: Float, b: Float, down: Boolean = false) {
    if (colors.size < 2) { shader = null; color = colors.firstOrNull() ?: 0 }
    else { color = Color.BLACK; shader = LinearGradient(l, t, if (down) l else r, if (down) b else t, colors, null, Shader.TileMode.CLAMP) }
}

/** A drawable made of plain shapes: worked out when its size changes, then only painted. */
abstract class ShapeDrawing : Drawable() {
    override fun setAlpha(alpha: Int) {}
    override fun setColorFilter(f: ColorFilter?) {}
    @Deprecated("Deprecated in Java") override fun getOpacity() = PixelFormat.TRANSLUCENT
}

/** A filled plate, with an optional line along the bottom. */
class Plate(private val shape: String, private val cut: Float, private val colors: IntArray, private val line: Int? = null, private val lineH: Float = 0f, private val down: Boolean = false) : ShapeDrawing() {
    private val p = Paint(Paint.ANTI_ALIAS_FLAG); private val lp = Paint(Paint.ANTI_ALIAS_FLAG)
    private val path = Path(); private val edge = Path()
    override fun onBoundsChange(b: Rect) {
        val l = b.left.toFloat(); val t = b.top.toFloat(); val r = b.right.toFloat(); val bt = b.bottom.toFloat()
        shapePath(path, shape, l, t, r, bt, cut)
        p.fill(colors, l, t, r, bt, down)
        if (line != null && lineH > 0 && bt > t) {
            lp.color = line
            edge.rewind()
            if (shape == "slant") { val k = minOf(cut, (r - l) / 2) * lineH / (bt - t); edge.moveTo(l + k, bt - lineH); edge.lineTo(r - minOf(cut, (r - l) / 2) + k, bt - lineH); edge.lineTo(r - minOf(cut, (r - l) / 2), bt); edge.lineTo(l, bt); edge.close() }
            else { val s = if (shape == "round" || shape == "notch") cut else 0f; edge.addRect(l + s, bt - lineH, r - (if (shape == "round") s else 0f), bt, Path.Direction.CW) }
        }
    }
    override fun draw(c: Canvas) { c.drawPath(path, p); if (line != null) c.drawPath(edge, lp) }
}

/** A meter: a leaning track, filled so far. */
class Meter(private val share: Float, private val colors: IntArray, private val track: Int, private val slant: Boolean) : ShapeDrawing() {
    private val p = Paint(Paint.ANTI_ALIAS_FLAG); private val tp = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = track }
    private val full = Path(); private val done = Path()
    override fun onBoundsChange(b: Rect) {
        val l = b.left.toFloat(); val t = b.top.toFloat(); val r = b.right.toFloat(); val bt = b.bottom.toFloat()
        val shape = if (slant) "slant" else "round"; val cut = (bt - t) * if (slant) 0.7f else 0.5f
        shapePath(full, shape, l, t, r, bt, cut)
        val to = l + (r - l) * share.coerceIn(0f, 1f)
        if (share > 0) shapePath(done, shape, l, t, maxOf(to, l + cut * 2), bt, cut) else done.rewind()
        p.fill(colors, l, t, r, t)
    }
    override fun draw(c: Canvas) { c.drawPath(full, tp); c.drawPath(done, p) }
}

/**
 * The frame over a card: thin and quiet, bright and thicker on the card in focus, with the mode's small badge ("P1") on
 * that card and its stamp ("K.O.") on what has been watched.
 */
class CardFrame(ctx: Context, private val s: StyleBlock) : ShapeDrawing() {
    var stamped = false
        set(v) { if (field != v) { field = v; invalidateSelf() } }
    private var focused = false
    private val shape = s.str("corner", "round")
    private val cut = if (shape == "round") ctx.cardRadius() else ctx.dp(s.num("cut", 12f)).toFloat()
    private val thin = ctx.dp(1.5f).toFloat().coerceAtLeast(1f)
    private val setRing = TvLook.num("cards", "ring", 3)
    private val thick = ctx.dp(if (setRing == 3) s.num("ring", 3f) else setRing.toFloat()).toFloat()
    private val rest = (s.num("rest", 0.4f) * 255).toInt().coerceIn(0, 255)
    // The Studio's own focus colour (Fire TV app → Focus) wins over the mode's frame.
    private val frame = s.colors("frame") ?: intArrayOf(TvLook.focus)
    private val onFocus = if (TvLook.str("cards", "focus", "theme") == "theme") frame else intArrayOf(TvLook.focus)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val bright = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val a = Path(); private val b = Path(); private val tag = Path()
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val ink = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = ctx.dp(11).toFloat(); textSkewX = -0.2f
        typeface = TvFonts.get(ctx, TvLook.displayFont, true) ?: Typeface.DEFAULT_BOLD
    }
    private val pad = ctx.dp(7).toFloat(); private val tagH = ctx.dp(18).toFloat(); private val gap = ctx.dp(8).toFloat()
    private val badge = s.str("badge"); private val stamp = s.str("stamp")

    override fun isStateful() = true
    override fun onStateChange(state: IntArray): Boolean {
        val f = state.contains(android.R.attr.state_focused)
        if (f == focused) return false
        focused = f; invalidateSelf(); return true
    }
    override fun onBoundsChange(r: Rect) {
        fun set(into: Path, p: Paint, w: Float, colors: IntArray) {
            val h = w / 2
            shapePath(into, shape, r.left + h, r.top + h, r.right - h, r.bottom - h, if (shape == "notch") cut - h * 0.6f else cut)
            p.strokeWidth = w
            if (colors.size < 2) p.color = colors[0]
            else p.shader = LinearGradient(r.left.toFloat(), r.top.toFloat(), r.right.toFloat(), r.bottom.toFloat(), colors, null, Shader.TileMode.CLAMP)
        }
        set(a, line, thin, frame); line.alpha = rest
        set(b, bright, thick, onFocus)
    }
    override fun draw(c: Canvas) {
        if (focused && TvLook.showFocus && setRing > 0) c.drawPath(b, bright) else c.drawPath(a, line)
        val text = if (stamped) stamp else if (focused) badge else ""
        if (text.isEmpty()) return
        val w = ink.measureText(text) + pad * 2
        val r = bounds.right - gap - cut * 0.4f; val t = bounds.top + gap
        shapePath(tag, "slant", r - w, t, r, t + tagH, tagH * 0.22f)
        fill.color = s.color(if (stamped) "stampColor" else "badgeColor") ?: TvLook.accent
        c.drawPath(tag, fill)
        ink.color = s.color(if (stamped) "stampText" else "badgeText") ?: contrast(fill.color)
        c.drawText(text, r - w + pad, t + tagH / 2 - (ink.ascent() + ink.descent()) / 2, ink)
    }
}

/** Three leaning slashes before a heading. */
class Slashes(private val color: Int, private val w: Int, private val h: Int) : ShapeDrawing() {
    private val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = this@Slashes.color }
    private val path = Path()
    override fun getIntrinsicWidth() = w
    override fun getIntrinsicHeight() = h
    override fun onBoundsChange(b: Rect) {
        path.rewind()
        val lean = b.height() * 0.45f; val step = (b.width() - lean) / 3f; val th = step * 0.6f
        for (i in 0..2) { val x = b.left + i * step; path.moveTo(x + lean, b.top.toFloat()); path.lineTo(x + lean + th, b.top.toFloat()); path.lineTo(x + th, b.bottom.toFloat()); path.lineTo(x, b.bottom.toFloat()); path.close() }
    }
    override fun draw(c: Canvas) = c.drawPath(path, p)
}

// ── Pieces ──

/** Text that leaves room for a slanted last letter (Android cuts it off at the text's own width). */
class LeanText(ctx: Context) : TextView(ctx) {
    var gradient: IntArray? = null
        set(v) { field = v; requestLayout() }
    /** Behind gradient lettering: Android would paint an ordinary text shadow in the gradient's own colours. */
    var backing = 0
    var backingBy = 0f
    override fun onDraw(c: Canvas) {
        val l = layout
        if (gradient != null && backing != 0 && l != null) {
            val g = paint.shader
            paint.shader = null; paint.color = backing
            val at = c.save(); c.translate(totalPaddingLeft + backingBy, totalPaddingTop + backingBy * 1.15f); l.draw(c); c.restoreToCount(at)
            paint.shader = g
        }
        super.onDraw(c)
    }
    override fun onMeasure(widthSpec: Int, heightSpec: Int) {
        super.onMeasure(widthSpec, heightSpec)
        if (paint.textSkewX != 0f && View.MeasureSpec.getMode(widthSpec) != View.MeasureSpec.EXACTLY) {
            val want = measuredWidth + (textSize * 0.24f).toInt()
            setMeasuredDimension(if (View.MeasureSpec.getMode(widthSpec) == View.MeasureSpec.AT_MOST) minOf(want, View.MeasureSpec.getSize(widthSpec)) else want, measuredHeight)
        }
    }
    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        super.onLayout(changed, l, t, r, b)
        val g = gradient ?: return
        // Every line of the title gets the whole gradient.
        paint.shader = if (g.size < 2) null else LinearGradient(0f, 0f, 0f, lineHeight.toFloat(), g, null, Shader.TileMode.REPEAT)
    }
}

/** A card's box: shows its name plate only while in focus, and can cut everything inside it to the card's shape. */
class CardBox(ctx: Context) : FrameLayout(ctx) {
    var whenFocused: View? = null
        set(v) { field = v; v?.visibility = if (isFocused) View.VISIBLE else View.INVISIBLE }
    /** For library tiles, whose shade and video fill the whole card. Costs more than cutting the picture alone. */
    var cutAll = 0f
    var cutShape = "notch"
    private val path = Path()
    override fun drawableStateChanged() { super.drawableStateChanged(); whenFocused?.visibility = if (isFocused) View.VISIBLE else View.INVISIBLE }
    override fun onSizeChanged(w: Int, h: Int, ow: Int, oh: Int) { super.onSizeChanged(w, h, ow, oh); shapePath(path, cutShape, 0f, 0f, w.toFloat(), h.toFloat(), cutAll) }
    override fun dispatchDraw(c: Canvas) {
        if (cutAll <= 0f) return super.dispatchDraw(c)
        val at = c.save(); c.clipPath(path); super.dispatchDraw(c); c.restoreToCount(at)
    }
}

/** Letter this text as the mode's headings are; does nothing in the standard look. marks: with the slashes in front. */
fun <T : TextView> T.styled(h: StyleBlock?, marks: Boolean = false): T {
    if (h == null) return this
    if (h.flag("italic")) paint.textSkewX = -0.2f
    if (h.flag("caps")) isAllCaps = true
    h.color("shadow")?.let { val d = (textSize * 0.075f).coerceAtLeast(1.5f); setShadowLayer(0.01f, d, d * 1.15f, it) }
    h.color("color")?.let { setTextColor(it) }
    h.colors("gradient")?.takeIf { it.size > 1 }?.let { g -> (this as? LeanText)?.let { t ->
        t.gradient = g
        h.color("shadow")?.let { t.setShadowLayer(0f, 0f, 0f, 0); t.backing = it; t.backingBy = (textSize * 0.075f).coerceAtLeast(1.5f) }
    } }
    val m = if (marks) h.color("marks") else null
    if (m != null) {
        val s = (textSize * 0.62f).toInt()
        setCompoundDrawablesWithIntrinsicBounds(Slashes(m, (s * 1.7f).toInt(), s), null, null, null)
        compoundDrawablePadding = (textSize * 0.4f).toInt()
    }
    return this
}

/** Small lettering in one flat colour: the heading's slant and capitals without its shadow or gradient. */
fun TextView.plain(color: Int) {
    (this as? LeanText)?.gradient = null
    paint.shader = null
    setShadowLayer(0f, 0f, 0f, 0)
    setTextColor(color)
}

/** A button's background and text colours from a style block. Returns the text colours: at rest, in focus. */
fun Context.styleButton(v: TextView, s: StyleBlock, primary: Boolean, selectable: Boolean = false): Pair<Int, Int> {
    val shape = s.str("shape", "round")
    val cut = dp(if (shape == "slant") 10 else 8).toFloat()
    val h = dp(2.5f).toFloat()
    val fill = s.colors("fill") ?: intArrayOf(0x33FFFFFF)
    val main = s.colors("main") ?: intArrayOf(TvLook.accent)
    val focus = s.colors("focus") ?: intArrayOf(Color.WHITE)
    v.background = StateListDrawable().apply {
        addState(intArrayOf(android.R.attr.state_focused), Plate(shape, cut, focus))
        if (selectable) addState(intArrayOf(android.R.attr.state_selected), Plate(shape, cut, main, s.color("mainLine"), h))
        addState(intArrayOf(), if (primary) Plate(shape, cut, main, s.color("mainLine"), h) else Plate(shape, cut, fill, s.color("line"), h))
    }
    if (s.flag("italic")) v.paint.textSkewX = -0.2f
    if (s.flag("caps")) v.isAllCaps = true
    return ((if (primary) s.color("mainText") else s.color("text")) ?: (if (primary) contrast(main[0]) else TvLook.text)) to (s.color("focusText") ?: contrast(focus[0]))
}

/** The button prompts along the bottom of a page ("OK Select · ◀ Back"): still, and never in focus. */
fun Activity.legend(list: JSONArray, ink: Int = TvLook.text): View = row().apply {
    for (i in 0 until list.length()) {
        val e = list.optJSONArray(i) ?: continue
        val c = StyleBlock.parse(e.optString(2))?.firstOrNull() ?: TvLook.accent
        addView(label(10f, contrast(c), bold = true).apply { text = e.optString(0); setPadding(dp(7), dp(4), dp(7), dp(4)); background = rounded(c, dp(10).toFloat()) })
        addView(label(12f, ink, bold = true).styled(TvStyle.heading).apply { plain(ink); text = e.optString(1); setPadding(dp(6), 0, dp(18), 0) })
    }
}

/** Artwork cut to a shape by painting it into that shape (much cheaper on a Fire TV than clipping every card). */
class ArtCutter(private val shape: String, private val cut: Float) {
    private val path = Path(); private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG); private val m = Matrix()
    private var of: android.graphics.Bitmap? = null
    private var shader: android.graphics.BitmapShader? = null
    fun size(w: Int, h: Int) { shapePath(path, shape, 0f, 0f, w.toFloat(), h.toFloat(), cut) }
    fun draw(c: Canvas, d: Drawable?, view: Matrix, tint: ColorFilter?, plain: () -> Unit) {
        val bmp = (d as? android.graphics.drawable.BitmapDrawable)?.bitmap
        if (bmp == null || bmp.isRecycled) { if (d != null) { val at = c.save(); c.clipPath(path); plain(); c.restoreToCount(at) }; return }
        if (of !== bmp) { of = bmp; shader = android.graphics.BitmapShader(bmp, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP); paint.shader = shader }
        m.set(view); m.preScale(d.intrinsicWidth / bmp.width.toFloat(), d.intrinsicHeight / bmp.height.toFloat())
        shader?.setLocalMatrix(m)
        paint.shader = shader // hand the moved picture over again: some Android versions only notice a new assignment
        paint.colorFilter = tint
        c.drawPath(path, paint)
    }
    fun clear() { of = null; shader = null; paint.shader = null }
}
