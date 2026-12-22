package net.hallflix.app

import android.app.Activity
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.recyclerview.widget.RecyclerView
import org.json.JSONObject

/**
 * A movie's or show's page: big backdrop, logo, details, Play / Resume, From the beginning, My List, seasons and
 * episodes, and More like this. "More" opens the web app's page for the rest (cast, ratings, trailer, extras).
 */
class TvDetailsActivity : TvScreen() {
    private var itemId = 0L
    private var focusEp = 0L
    private var data: JSONObject? = null
    private var refreshOnReturn = false
    private var season = 0

    // The mode's title page (TvStyle): its own colours, lettering, buttons and scene, where it gives them.
    private val page get() = TvStyle.page
    private val pageColors by lazy { page?.obj("colors")?.let { StyleBlock(it) } }
    private val bg by lazy { pageColors?.color("bg") ?: TvLook.bg }
    private val ink by lazy { pageColors?.color("text") ?: TvLook.text }
    private val muted by lazy { pageColors?.color("muted") ?: TvLook.muted }
    private val titles by lazy { page?.obj("title")?.let { StyleBlock(it) } ?: TvStyle.heading }
    private val buttonStyle by lazy { page?.obj("button")?.let { StyleBlock(it) } ?: TvStyle.button }
    private var scene: FrameLayout? = null
    private var art: FrameLayout? = null

    private lateinit var backdrop: FocalImageView
    private lateinit var body: LinearLayout
    private lateinit var scroll: ScrollView
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (TvNav.lost(this)) return
        TvNav.open += this
        itemId = intent.getLongExtra("id", 0)
        focusEp = intent.getLongExtra("focus", 0)
        build()
        load(first = true)
    }

    override fun onDestroy() { TvNav.open -= this; super.onDestroy() }

    override fun onResume() {
        super.onResume()
        // Back from the player: the Resume button and the episodes' progress bars move on.
        if (refreshOnReturn) { refreshOnReturn = false; load(first = false) }
    }

    private fun build() {
        val root = FrameLayout(this).apply { setBackgroundColor(bg) }
        val w = resources.displayMetrics.widthPixels
        val h = resources.displayMetrics.heightPixels
        backdrop = FocalImageView(this).apply {
            fx = TvLook.num("details", "focusX", 50) / 100f; fy = TvLook.num("details", "focusY", 25) / 100f
            brightness(TvLook.num("details", "brightness", 100))
        }
        page?.obj("scene")?.let { scene = makeScene(StyleBlock(it), w, h) }
        if (!TvLook.flag("details", "backdrop", true)) backdrop.visibility = View.GONE
        root.addView(backdrop, FrameLayout.LayoutParams((w * 0.75).toInt(), (h * 0.8).toInt(), Gravity.END or Gravity.TOP))
        val fade = TvLook.num("details", "fade", 60) / 100f
        if (fade > 0) root.addView(View(this).apply {
            background = GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(bg, (bg and 0x00FFFFFF) or 0xB3000000.toInt(), bg and 0x00FFFFFF))
        }, FrameLayout.LayoutParams((w * 0.75 * maxOf(0.25f, fade) / 0.6f).toInt().coerceAtMost((w * 0.75).toInt()), (h * 0.8).toInt(), Gravity.START or Gravity.TOP).apply { marginStart = (w * 0.25).toInt() })
        root.addView(View(this).apply {
            background = GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, intArrayOf(bg, bg and 0x00FFFFFF))
        }, FrameLayout.LayoutParams(-1, (h * 0.4).toInt(), Gravity.TOP).apply { topMargin = (h * 0.4).toInt() })
        root.addView(View(this).apply { setBackgroundColor(bg) }, FrameLayout.LayoutParams(-1, (h * 0.2).toInt(), Gravity.BOTTOM))

        scene?.let { root.addView(it, FrameLayout.LayoutParams(-1, -1)) }
        scroll = ScrollView(this).apply { isVerticalScrollBarEnabled = false; isFillViewport = true; isSmoothScrollingEnabled = true }
        body = column().apply { setPadding(0, dp(56), 0, dp(48)); clipChildren = false }
        scroll.addView(body)
        root.addView(scroll, FrameLayout.LayoutParams(-1, -1))
        page?.list("legend")?.let { root.addView(legend(it, ink), FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.END).apply { setMargins(0, 0, dp(20), dp(14)) }) }
        status = label(16f, muted, lines = 3).apply { gravity = Gravity.CENTER }
        root.addView(status, FrameLayout.LayoutParams(-1, -2, Gravity.CENTER))
        setContentView(root)
    }

    /**
     * The mode's painted scene behind the page: one still picture, chosen by the clock or by name, with shading on the
     * left for the text. Split keeps the title's own backdrop on the right. Loaded at screen size without transparency
     * (half the memory of an ordinary picture).
     */
    private fun makeScene(s: StyleBlock, w: Int, h: Int): FrameLayout? {
        val list = s.list("list")?.objects().orEmpty()
        val hour = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
        val one = list.firstOrNull { it.optString("id") == s.str("pick") } ?: list.firstOrNull {
            val from = it.optInt("from"); val to = it.optInt("to")
            if (from < to) hour in from until to else hour >= from || hour < to
        } ?: return null
        val split = s.num("split", 0f) / 100f
        val pw = if (split > 0) (w * minOf(1f, split + 0.06f)).toInt() else w
        val box = FrameLayout(this).apply { visibility = View.GONE; if (split <= 0) setBackgroundColor(bg) }
        val pic = ImageView(this).apply { scaleType = ImageView.ScaleType.CENTER_CROP; alpha = s.num("opacity", 100f) / 100f }
        if (split > 0) box.addView(View(this).apply { setBackgroundColor(bg) }, FrameLayout.LayoutParams(pw, -1))
        box.addView(pic, FrameLayout.LayoutParams(pw, -1))
        val low = (getSystemService(ACTIVITY_SERVICE) as android.app.ActivityManager).isLowRamDevice
        com.bumptech.glide.Glide.with(this).load(TvSession.abs(one.optString(if (w <= 1280 || low) "small" else "url")))
            .format(com.bumptech.glide.load.DecodeFormat.PREFER_RGB_565).override(minOf(w, 1672), minOf(h, 941)).into(pic)
        val clear = bg and 0x00FFFFFF
        // Where the scene meets the backdrop: a soft band over the seam.
        if (split > 0) box.addView(View(this).apply { background = GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(clear, bg, clear)) },
            FrameLayout.LayoutParams((w * 0.24f).toInt(), -1).apply { marginStart = pw - (w * 0.12f).toInt() })
        val dark = s.num("shade", 100f) / 100f
        fun at(a: Float) = clear or ((a * dark * 255).toInt().coerceIn(0, 255) shl 24)
        box.addView(View(this).apply { background = GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(at(0.94f), at(0.74f), at(0.40f), clear)) }, FrameLayout.LayoutParams((w * 0.72f).toInt(), -1))
        box.addView(View(this).apply { background = GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, intArrayOf(bg, clear)) }, FrameLayout.LayoutParams(-1, (h * 0.4f).toInt(), Gravity.BOTTOM))
        return box
    }

    /** How strong, how far along and how long, as meters: the mode's stat bars (or raised plates). */
    private fun stats(d: JSONObject): View? {
        val list = page?.list("stats")?.objects().orEmpty()
        if (list.isEmpty()) return null
        val show = d.optString("kind") == "show"
        val seasons = d.optJSONArray("seasons")?.objects().orEmpty()
        val eps = seasons.filter { it.optInt("number") > 0 || seasons.size == 1 }.flatMap { it.optJSONArray("episodes")?.objects().orEmpty() }
        val seen = eps.count { it.optJSONObject("progress")?.optBoolean("watched") == true }
        val run = when {
            show -> if (eps.isEmpty()) 0f else seen / eps.size.toFloat()
            d.optJSONObject("progress")?.optBoolean("watched") == true -> 1f
            else -> progressOf(d).coerceAtLeast(0f)
        }
        val timed = eps.map { it.optDouble("runtime", 0.0) }.filter { it > 0 }
        val mins = ((if (show) (if (timed.isEmpty()) 0.0 else timed.average()) else d.optDouble("runtime", 0.0).takeIf { !it.isNaN() } ?: 0.0) / 60).toInt()
        val hf = d.optJSONObject("hf")
        val score = hf?.optDouble("score", 0.0)?.takeIf { it > 0 } ?: d.optDouble("score", 0.0).takeIf { it > 0 } ?: 0.0
        val plates = page?.colors("plates")
        val box = if (plates != null) row() else column()
        val slant = TvStyle.button?.str("shape") == "slant"
        for (o in list) {
            val s = StyleBlock(o)
            val (share, value) = when (s.str("of")) {
                "score" -> { if (score <= 0) continue; (score / 10).toFloat() to "%.1f".format(score) }
                "run" -> run to if (show) "$seen/${eps.size}" else "${(run * 100).toInt()}%"
                "length" -> { if (mins <= 0) continue; minOf(1f, mins / (if (show) 70f else 180f)) to "${mins}m" }
                else -> continue
            }
            val colors = s.colors("colors") ?: intArrayOf(TvLook.accent)
            val rank = hf?.optString("tier").orEmpty().takeIf { s.str("of") == "score" && it.isNotEmpty() && it != "null" }
            val tier = rank?.let { t -> page?.obj("tiers")?.let { StyleBlock(it).colors(t) } }?.takeIf { it.size > 1 }?.let { c ->
                label(12f, c[1], bold = true).styled(TvStyle.heading).apply { setShadowLayer(0f, 0f, 0f, 0); text = rank; setPadding(dp(7), dp(2), dp(5), dp(2)); background = Plate("slant", dp(4).toFloat(), intArrayOf(c[0])) }
            }
            val name = label(12f, if (plates != null) ink else muted, bold = true).styled(titles).apply { plain(if (plates != null) ink else muted); text = s.str("name") }
            val figure = label(if (plates != null) 17f else 14f, if (plates != null) colors[0] else ink, bold = true).apply { paint.textSkewX = -0.2f; text = value }
            val meter = View(this).apply { background = Meter(share, colors, (ink and 0x00FFFFFF) or 0x2E000000, slant) }
            if (plates != null) {
                val cell = column().apply { background = Plate(if (slant) "slant" else "round", dp(8).toFloat(), plates, down = true); setPadding(dp(16), dp(8), dp(14), dp(10)) }
                val top = row()
                top.addView(name, LinearLayout.LayoutParams(0, -2, 1f))
                tier?.let { top.addView(it, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = dp(6) }) }
                top.addView(figure)
                cell.addView(top, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(6) })
                cell.addView(meter, LinearLayout.LayoutParams(-1, dp(6)))
                box.addView(cell, LinearLayout.LayoutParams(dp(142), -2).apply { marginEnd = dp(10) })
            } else {
                val line = row()
                line.addView(name, LinearLayout.LayoutParams(dp(82), -2))
                line.addView(meter, LinearLayout.LayoutParams(dp(210), dp(10)).apply { marginEnd = dp(12) })
                tier?.let { line.addView(it, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = dp(6) }) }
                line.addView(figure)
                box.addView(line, LinearLayout.LayoutParams(-2, -2).apply { bottomMargin = dp(6) })
            }
        }
        return box.takeIf { it.childCount > 0 }
    }

    /** The title's poster in the mode's frame, turned a little, and the profile's fighter beside it. Kept between redraws. */
    private fun makeArt(d: JSONObject): FrameLayout? {
        val p = page ?: return null
        val fighter = p.obj("fighter")
        val poster = p.str("art") == "poster"
        if (!poster && fighter == null) return null
        val h = resources.displayMetrics.heightPixels
        val ph = (h * 0.50f).toInt(); val pw = ph * 2 / 3
        val box = FrameLayout(this).apply { clipChildren = false; clipToPadding = false }
        if (fighter != null) {
            val f = ImageView(this).apply { scaleType = ImageView.ScaleType.FIT_END; adjustViewBounds = true; if (fighter.optBoolean("flip")) scaleX = -1f }
            loadImage(f, fighter.optString("url")) // the original: the TV-sized copies are JPEGs, which lose the see-through background
            box.addView(f, FrameLayout.LayoutParams((ph * 0.9f).toInt(), (ph * 1.16f).toInt(), Gravity.BOTTOM or Gravity.END).apply { if (poster) marginEnd = (pw * 0.72f).toInt() })
        }
        if (poster) {
            val edge = dp(6)
            val board = FrameLayout(this).apply {
                background = rounded(p.color("frame") ?: TvLook.surface, dp(4).toFloat(), dp(2), p.color("rim") ?: TvLook.accent)
                setPadding(edge, edge, edge, edge)
                val turn = p.num("angle", 0f)
                if (turn != 0f) { cameraDistance = 9000f * resources.displayMetrics.density; rotationY = turn }
            }
            board.addView(label(18f, 0xFFFFF1DA.toInt(), bold = true, lines = 4).styled(TvStyle.heading).apply { text = d.optString("title"); gravity = Gravity.CENTER; setPadding(dp(10), 0, dp(10), 0) }, FrameLayout.LayoutParams(-1, -1))
            val pic = ImageView(this).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
            loadImage(pic, d.optString("poster").takeIf { it.isNotEmpty() && it != "null" })
            board.addView(pic, FrameLayout.LayoutParams(-1, -1))
            box.addView(board, FrameLayout.LayoutParams(pw, ph, Gravity.BOTTOM or Gravity.END))
        }
        return box
    }

    private fun load(first: Boolean) {
        if (first) status.text = "Loading…"
        TvApi.get(this, "/api/items/$itemId", { d ->
            status.text = ""
            val kind = d.optString("kind")
            if (kind != "movie" && kind != "show") { TvNav.toWeb(this, "location.hash = '#/title/$itemId'"); return@get }
            data = d
            draw(d, first)
        }, { msg -> if (first) status.text = msg })
    }

    private fun draw(d: JSONObject, first: Boolean) {
        val keepY = scroll.scrollY
        val w = resources.displayMetrics.widthPixels
        body.removeAllViews()
        // A backdrop picked in Artwork Studio always wins over the mode's scene.
        val inScene = scene != null && !d.optBoolean("backdropChosen")
        scene?.visibility = if (inScene) View.VISIBLE else View.GONE
        if (inScene && page?.obj("scene")?.optDouble("split", 0.0) == 0.0) backdrop.visibility = View.GONE // covered: not loaded at all
        else loadImage(backdrop, d.optString("backdrop").ifEmpty { d.optString("poster") }.takeIf { it.isNotEmpty() && it != "null" }, TvLook.num("details", "blur", 0))
        val side = dp(56)
        // The text and buttons; the mode's poster (if any) stands to the right of them.
        val info = column().apply { clipChildren = false }
        val stage = FrameLayout(this).apply { clipChildren = false }
        stage.addView(info, FrameLayout.LayoutParams(-1, -2))
        if (art == null) art = makeArt(d)
        art?.let { a -> (a.parent as? ViewGroup)?.removeView(a); stage.addView(a, FrameLayout.LayoutParams((w * 0.42f).toInt(), -2, Gravity.END or Gravity.TOP).apply { marginEnd = (w * 0.07f).toInt(); topMargin = dp(8) }) }
        body.addView(stage, LinearLayout.LayoutParams(-1, -2))
        page?.str("caption")?.ifEmpty { null }?.let { c ->
            info.addView(label(12f, TvStyle.card?.color("badgeColor") ?: TvLook.accent, bold = true).styled(TvStyle.heading, marks = true).apply { text = c }, LinearLayout.LayoutParams(-2, -2).apply { marginStart = side; bottomMargin = dp(10) })
        }

        val logo = d.optString("logo").takeIf { it.isNotEmpty() && it != "null" }
        if (logo != null) {
            val iv = ImageView(this).apply { adjustViewBounds = true; scaleType = ImageView.ScaleType.FIT_START }
            loadImage(iv, logo)
            info.addView(iv, LinearLayout.LayoutParams(dp(340), dp(100)).apply { marginStart = side; bottomMargin = dp(14) })
        } else {
            info.addView(label(38f, ink, bold = true, lines = 2).styled(titles).apply { text = d.optString("title") }, LinearLayout.LayoutParams((w * 0.5).toInt(), -2).apply { marginStart = side; bottomMargin = dp(10) })
        }
        val extra = mutableListOf<String>()
        d.optJSONObject("media")?.let { m -> m.optString("quality").takeIf { it.isNotEmpty() && it != "null" }?.let { extra += it }; if (m.optBoolean("hdr")) extra += "HDR" }
        if (d.optString("kind") == "show") d.optJSONArray("seasons")?.length()?.takeIf { it > 0 }?.let { extra += if (it == 1) "1 season" else "$it seasons" }
        info.addView(label(15f, muted, bold = true).apply { text = (listOf(metaLine(d)) + extra).filter { it.isNotEmpty() }.joinToString("  ·  ") },
            LinearLayout.LayoutParams(-2, -2).apply { marginStart = side; bottomMargin = dp(8) })
        val genres = d.optJSONArray("genres")?.let { g -> (0 until g.length()).map { g.optString(it) } }.orEmpty()
        if (genres.isNotEmpty()) info.addView(label(14f, muted).apply { text = genres.take(4).joinToString(" • ") },
            LinearLayout.LayoutParams(-2, -2).apply { marginStart = side; bottomMargin = dp(12) })
        d.optString("tagline").takeIf { it.isNotEmpty() && it != "null" }?.let { t ->
            info.addView(label(16f, ink, bold = true, lines = 2).apply { text = t; alpha = 0.9f }, LinearLayout.LayoutParams((w * 0.48).toInt(), -2).apply { marginStart = side; bottomMargin = dp(6) })
        }
        stats(d)?.let { info.addView(it, LinearLayout.LayoutParams(-2, -2).apply { marginStart = side; topMargin = dp(8); bottomMargin = dp(12) }) }
        val lines = TvLook.num("details", "overview", 4)
        if (lines > 0) info.addView(label(16f, ink, lines = lines).apply { text = d.optString("overview").takeIf { it != "null" }.orEmpty(); setLineSpacing(0f, 1.18f); alpha = 0.92f },
            LinearLayout.LayoutParams((w * 0.48).toInt(), -2).apply { marginStart = side; bottomMargin = dp(20) })

        // Buttons.
        val buttons = row().apply { clipChildren = false }
        val playId = d.optLong("playId")
        val isShow = d.optString("kind") == "show"
        val prog = if (isShow) d.optJSONObject("playProgress") else d.optJSONObject("progress")
        val started = prog != null && !prog.optBoolean("watched") && prog.optDouble("position", 0.0) > 30
        val epLabel = d.optString("playLabel").takeIf { isShow && it.isNotEmpty() }
        val playText = when {
            started && epLabel != null -> "${TvStyle.word("resume", "Resume")} $epLabel"
            started -> TvStyle.word("resume", "Resume")
            epLabel != null -> "${TvStyle.word("play", "Play")} $epLabel"
            else -> TvStyle.word("play", "Play")
        }
        val play = tvButton(playText, primary = true, style = buttonStyle) { refreshOnReturn = true; TvNav.play(this, playId, null) }
        if (playId > 0) buttons.addView(play, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = dp(12) })
        if (started) buttons.addView(tvButton("From the beginning", style = buttonStyle) { refreshOnReturn = true; TvNav.play(this, playId, 0.0) }, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = dp(12) })
        var inList = d.optBoolean("inList")
        lateinit var listBtn: TextView
        listBtn = tvButton(if (inList) "✓  My List" else "+  My List", style = buttonStyle) {
            inList = !inList
            listBtn.text = if (inList) "✓  My List" else "+  My List"
            TvApi.post(this, "/api/mylist", JSONObject().put("itemId", d.optLong("id")).put("on", inList),
                fail = { m -> inList = !inList; listBtn.text = if (inList) "✓  My List" else "+  My List"; Toast.makeText(this, m, Toast.LENGTH_SHORT).show() })
        }
        buttons.addView(listBtn, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = dp(12) })
        buttons.addView(tvButton("More", style = buttonStyle) { TvNav.toWeb(this, "location.hash = '#/title/${d.optLong("id")}'") })
        if (started && prog != null) {
            val left = (prog.optDouble("duration", 0.0) - prog.optDouble("position", 0.0)).coerceAtLeast(0.0)
            if (left > 60) buttons.addView(label(14f, muted).apply { text = "${runtimeText(left)} left" }, LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(8) })
        }
        info.addView(buttons, LinearLayout.LayoutParams(-2, -2).apply { marginStart = side; bottomMargin = dp(30) })

        // Seasons and episodes.
        val seasons = d.optJSONArray("seasons")?.objects().orEmpty()
        var epRow: RowRecycler? = null
        if (isShow && seasons.isNotEmpty()) {
            if (first) {
                // Open on the season of the episode asked for, or of the one Play would play.
                val want = if (focusEp > 0) focusEp else playId
                season = seasons.indexOfFirst { s -> s.optJSONArray("episodes")?.objects()?.any { it.optLong("id") == want } == true }.coerceAtLeast(0)
            }
            val chips = row().apply { setPadding(side, dp(6), side, dp(6)); clipChildren = false }
            val chipScroll = HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false; clipChildren = false; addView(chips) }
            val rv = RowRecycler(this).apply {
                layoutManager = LeadLayoutManager(this@TvDetailsActivity, RecyclerView.HORIZONTAL, side)
                setPadding(side, dp(10), side, dp(10)); clipToPadding = false; clipChildren = false; itemAnimator = null
            }
            epRow = rv
            val asList = TvLook.str("details", "episodes", "stills") == "list"
            if (asList) rv.layoutManager = androidx.recyclerview.widget.LinearLayoutManager(this@TvDetailsActivity, RecyclerView.VERTICAL, false)
            fun showSeason(i: Int) {
                season = i
                val eps = seasons[i].optJSONArray("episodes")?.objects().orEmpty()
                rv.adapter = if (asList) EpisodeListAdapter(eps) else EpisodeAdapter(eps)
                for (c in 0 until chips.childCount) (chips.getChildAt(c) as TextView).let { t ->
                    t.isSelected = c == i
                    if (!t.isFocused) (t.tag as? Pair<*, *>)?.let { two -> t.setTextColor((if (c == i) two.first else two.second) as Int) }
                }
            }
            seasons.forEachIndexed { i, s ->
                val t = label(15f, ink, bold = true).apply {
                    text = s.optString("title").ifEmpty { "Season ${s.optInt("number")}" }
                    setPadding(dp(16), dp(8), dp(16), dp(8))
                    isFocusable = true; isClickable = true
                    val r = dp(18).toFloat()
                    background = StateListDrawable().apply {
                        addState(intArrayOf(android.R.attr.state_focused), rounded(android.graphics.Color.WHITE, r))
                        addState(intArrayOf(android.R.attr.state_selected), rounded(0x40FFFFFF, r))
                        addState(intArrayOf(), rounded(0x14FFFFFF, r))
                    }
                    val two = buttonStyle?.let { styleButton(this, it, primary = false, selectable = true) }
                    val chosen = buttonStyle?.let { it.color("mainText") ?: contrast((it.color("main") ?: TvLook.accent)) } ?: ink
                    two?.let { setTextColor(it.first); tag = chosen to it.first } // the text on the chosen season, and on the others
                    zoomOnFocus(1.05f) { has -> setTextColor(if (has) two?.second ?: 0xFF0A0814.toInt() else if (isSelected) chosen else two?.first ?: ink) }
                    setOnClickListener { showSeason(i) }
                }
                chips.addView(t, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = dp(10) })
            }
            if (seasons.size > 1) body.addView(chipScroll, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(4) })
            else body.addView(label(18f, ink, bold = true).styled(TvStyle.heading, marks = true).apply { plain(ink); text = TvStyle.word("episodes", "Episodes") }, LinearLayout.LayoutParams(-2, -2).apply { marginStart = side })
            body.addView(rv, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(22) })
            showSeason(season.coerceIn(0, seasons.size - 1))
            if (first && focusEp > 0) {
                val eps = seasons[season].optJSONArray("episodes")?.objects().orEmpty()
                val at = eps.indexOfFirst { it.optLong("id") == focusEp }
                if (at > 0) rv.scrollToPosition(at)
            }
        }

        // More like this.
        val similar = if (TvLook.flag("details", "similar", true)) d.optJSONArray("similar")?.objects().orEmpty() else emptyList()
        if (similar.isNotEmpty()) {
            body.addView(label(18f, ink, bold = true).styled(TvStyle.heading, marks = true).apply { plain(ink); text = "More like this" }, LinearLayout.LayoutParams(-2, -2).apply { marginStart = side; bottomMargin = dp(4) })
            val rv = RowRecycler(this).apply {
                layoutManager = LeadLayoutManager(this@TvDetailsActivity, RecyclerView.HORIZONTAL, side)
                setPadding(side, dp(10), side, dp(10)); clipToPadding = false; clipChildren = false; itemAnimator = null
                adapter = CardAdapter(this@TvDetailsActivity, similar, Shape.POSTER, captions = false, onFocus = {}, onPick = { TvNav.openItem(this@TvDetailsActivity, it) })
            }
            body.addView(rv, LinearLayout.LayoutParams(-1, -2))
        }

        if (first) {
            if (focusEp > 0 && epRow != null) epRow.post { epRow.findViewHolderForAdapterPosition(
                seasons[season].optJSONArray("episodes")?.objects().orEmpty().indexOfFirst { it.optLong("id") == focusEp }.coerceAtLeast(0))?.itemView?.requestFocus() ?: play.requestFocus() }
            else body.post { (if (playId > 0) play else listBtn).requestFocus() }
        } else scroll.post { scroll.scrollTo(0, keepY); if (playId > 0) play.requestFocus() }
    }

    /** An episode: still, number and name, length, progress; OK plays it (from where it was left). */
    private inner class EpisodeAdapter(val eps: List<JSONObject>) : RecyclerView.Adapter<EpHolder>() {
        override fun getItemCount() = eps.size
        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): EpHolder {
            val card = makeCard(Shape.WIDE, withCaption = false, names = false)
            val col = column().apply { layoutParams = RecyclerView.LayoutParams(-2, -2).apply { marginEnd = dp(16) }; clipChildren = false }
            (card.root.layoutParams as ViewGroup.MarginLayoutParams).marginEnd = 0
            col.addView(card.root)
            val t = label(14f, ink, bold = true).apply { setPadding(0, dp(8), 0, dp(2)) }
            val m = label(12f, muted)
            col.addView(t, LinearLayout.LayoutParams(cardSize(Shape.WIDE).first, -2))
            col.addView(m, LinearLayout.LayoutParams(cardSize(Shape.WIDE).first, -2))
            return EpHolder(col, card, t, m)
        }
        override fun onBindViewHolder(h: EpHolder, position: Int) {
            val e = eps[position]
            bindCard(h.card, e, Shape.WIDE)
            h.card.name.text = "${e.optInt("number")}"
            h.title.text = "${e.optInt("number")}. ${e.optString("title")}"
            val bits = mutableListOf<String>()
            if (e.optDouble("runtime", 0.0) > 0) bits += runtimeText(e.optDouble("runtime"))
            if (e.optJSONObject("progress")?.optBoolean("watched") == true) bits += "✓ Watched"
            h.meta.text = bits.joinToString("  ·  ")
            h.card.root.zoomOnFocus(cardScale()) {}
            h.card.root.setOnClickListener { refreshOnReturn = true; TvNav.play(this@TvDetailsActivity, e.optLong("id"), null) }
        }
    }
    /** Episodes as a list (Studio → Fire TV app → Title page → Episodes: List): number, name, length, progress. */
    private inner class EpisodeListAdapter(val eps: List<JSONObject>) : RecyclerView.Adapter<RecyclerView.ViewHolder>() {
        override fun getItemCount() = eps.size
        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
            val r = dp(8).toFloat()
            val line = row().apply {
                layoutParams = RecyclerView.LayoutParams((resources.displayMetrics.widthPixels * 0.6f).toInt(), -2).apply { bottomMargin = dp(6) }
                setPadding(dp(16), dp(12), dp(16), dp(12))
                isFocusable = true; isClickable = true
                background = StateListDrawable().apply {
                    addState(intArrayOf(android.R.attr.state_focused), rounded((ink and 0x00FFFFFF) or 0x33000000, r, if (TvLook.showFocus) dp(TvLook.num("cards", "ring", 3)) else 0, TvLook.focus))
                    addState(intArrayOf(), rounded((ink and 0x00FFFFFF) or 0x12000000, r))
                }
            }
            line.addView(label(16f, ink, bold = true), LinearLayout.LayoutParams(0, -2, 1f))
            line.addView(label(14f, muted), LinearLayout.LayoutParams(-2, -2))
            return object : RecyclerView.ViewHolder(line) {}
        }
        override fun onBindViewHolder(h: RecyclerView.ViewHolder, position: Int) {
            val e = eps[position]
            val line = h.itemView as LinearLayout
            val p = progressOf(e)
            (line.getChildAt(0) as TextView).text = "${e.optInt("number")}.  ${e.optString("title")}"
            (line.getChildAt(1) as TextView).text = listOfNotNull(
                if (e.optDouble("runtime", 0.0) > 0) runtimeText(e.optDouble("runtime")) else null,
                if (p >= 0) "${(p * 100).toInt()}% watched" else null,
                if (e.optJSONObject("progress")?.optBoolean("watched") == true) "Watched" else null,
            ).joinToString("  ·  ")
            line.setOnClickListener { refreshOnReturn = true; TvNav.play(this@TvDetailsActivity, e.optLong("id"), null) }
        }
    }

    private class EpHolder(root: LinearLayout, val card: CardHolder, val title: TextView, val meta: TextView) : RecyclerView.ViewHolder(root)
}
