package expo.modules.t3pdfviewer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.LoadParams
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.view.Gravity
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min

class T3PdfView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onPasswordRequired by EventDispatcher()
  private val onError by EventDispatcher()

  private val scrollView = ScrollView(context).apply { isFillViewport = true }
  private val container = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    gravity = Gravity.CENTER_HORIZONTAL
  }

  private var source: String? = null
  private var initialPage: Int = 0
  private var password: String = ""

  private var appliedSource: String? = null
  private var appliedInitialPage: Int = 0
  private var appliedPassword: String = ""

  @Volatile private var generation: Long = 0
  @Volatile private var destroyed = false
  private val mainHandler = Handler(Looper.getMainLooper())
  private val ioExecutor = Executors.newSingleThreadExecutor()

  init {
    addView(
      scrollView,
      LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
    )
    scrollView.addView(
      container,
      ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
      ),
    )
  }

  fun setSource(value: String) {
    source = value
  }

  fun setInitialPage(value: Int) {
    initialPage = value
  }

  fun setPassword(value: String) {
    password = value
  }

  fun applyPendingProps() {
    if (destroyed) return
    val nextSource = source
    if (nextSource == null || nextSource == appliedSource && password == appliedPassword) {
      return
    }
    val firstLoad = nextSource != appliedSource
    appliedSource = nextSource
    appliedPassword = password
    if (firstLoad) appliedInitialPage = initialPage
    load(nextSource, password, appliedInitialPage)
  }

  fun destroy() {
    destroyed = true
    generation++
    ioExecutor.shutdownNow()
    container.removeAllViews()
  }

  private fun load(uri: String, pwd: String, startPage: Int) {
    val gen = ++generation
    val file = fileFromUri(uri)
    if (file == null) {
      mainHandler.post { if (generation == gen) onError(mapOf("message" to "Unsupported PDF location.")) }
      return
    }
    val targetWidth = max(resources.displayMetrics.widthPixels, 720)
    ioExecutor.execute {
      var fd: ParcelFileDescriptor? = null
      var renderer: PdfRenderer? = null
      try {
        fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
        renderer = if (Build.VERSION.SDK_INT >= 35 && pwd.isNotEmpty()) {
          PdfRenderer(fd, LoadParams.Builder().setPassword(pwd).build())
        } else {
          PdfRenderer(fd)
        }
        val count = renderer.pageCount
        val limit = min(count, MAX_PAGES)
        val pages = ArrayList<Bitmap>(limit)
        for (i in 0 until limit) {
          if (generation != gen || destroyed) {
            pages.forEach { it.recycle() }
            return@execute
          }
          renderer.openPage(i).use { page ->
            val scale = targetWidth.toFloat() / max(page.width, 1).toFloat()
            val height = max((page.height * scale).toInt(), 1)
            val bitmap = Bitmap.createBitmap(targetWidth, height, Bitmap.Config.ARGB_8888)
            bitmap.eraseColor(Color.WHITE)
            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
            pages.add(bitmap)
          }
        }
        mainHandler.post {
          if (generation != gen || destroyed) {
            pages.forEach { it.recycle() }
            return@post
          }
          showPages(pages, startPage)
        }
      } catch (_: SecurityException) {
        mainHandler.post {
          if (generation == gen) {
            onPasswordRequired(mapOf("incorrect" to pwd.isNotEmpty()))
          }
        }
      } catch (error: Throwable) {
        val message = error.message ?: "The PDF could not be rendered."
        mainHandler.post {
          if (generation == gen) onError(mapOf("message" to message))
        }
      } finally {
        runCatching { renderer?.close() }
        runCatching { fd?.close() }
      }
    }
  }

  private fun showPages(pages: List<Bitmap>, startPage: Int) {
    container.removeAllViews()
    val gap = (8 * resources.displayMetrics.density).toInt()
    pages.forEachIndexed { index, bitmap ->
      val imageView = ImageView(context).apply {
        setImageBitmap(bitmap)
        adjustViewBounds = true
        scaleType = ImageView.ScaleType.FIT_CENTER
        setBackgroundColor(Color.WHITE)
        layoutParams = LinearLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.WRAP_CONTENT,
        ).apply {
          if (index > 0) topMargin = gap
        }
      }
      container.addView(imageView)
    }
    if (startPage > 0 && startPage < container.childCount) {
      scrollView.post {
        val target = container.getChildAt(startPage)
        if (target != null) scrollView.scrollTo(0, target.top)
      }
    }
  }

  private fun fileFromUri(uri: String): File? {
    if (uri.startsWith("/")) return File(uri)
    val parsed = Uri.parse(uri)
    return when (parsed.scheme) {
      null, "file" -> File(parsed.path ?: return null)
      else -> null
    }
  }

  private companion object {
    const val MAX_PAGES = 200
  }
}
