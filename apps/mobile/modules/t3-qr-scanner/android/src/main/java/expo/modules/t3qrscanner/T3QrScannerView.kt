package expo.modules.t3qrscanner

import android.Manifest
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.util.Size
import android.view.ViewGroup
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.UseCaseGroup
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.google.zxing.BinaryBitmap
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.util.concurrent.Executors

class T3QrScannerView(context: android.content.Context, appContext: AppContext) :
  ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true

  private val onScan by EventDispatcher()

  private val previewView = PreviewView(context).apply {
    scaleType = PreviewView.ScaleType.FILL_CENTER
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
  }
  private val mainHandler = Handler(Looper.getMainLooper())
  private val analysisExecutor = Executors.newSingleThreadExecutor()
  private val qrReader = QRCodeReader()

  private var wantActive = false
  private var bound = false
  private var starting = false
  private var cameraProvider: ProcessCameraProvider? = null
  private var previewUseCase: Preview? = null
  private var analysisUseCase: ImageAnalysis? = null
  private var destroyed = false
  private var lastScan: String? = null
  private var lastScanAt = 0L

  init {
    addView(
      previewView,
      LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
    )
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    measureChild(previewView, widthMeasureSpec, heightMeasureSpec)
    setMeasuredDimension(
      ViewGroup.resolveSize(previewView.measuredWidth, widthMeasureSpec),
      ViewGroup.resolveSize(previewView.measuredHeight, heightMeasureSpec),
    )
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    previewView.layout(0, 0, right - left, bottom - top)
  }

  fun setActive(value: Boolean) {
    wantActive = value
  }

  fun applyPendingProps() {
    syncCamera()
  }

  fun destroy() {
    destroyed = true
    stopCamera()
    analysisExecutor.shutdownNow()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (!destroyed) syncCamera()
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    if (!destroyed) syncCamera()
  }

  private fun canRun(): Boolean {
    if (destroyed || !wantActive || !isAttachedToWindow) return false
    return ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
      PackageManager.PERMISSION_GRANTED
  }

  private fun syncCamera() {
    if (canRun()) {
      if (!bound && !starting) startCamera()
    } else {
      stopCamera()
    }
  }

  private fun startCamera() {
    val lifecycleOwner = appContext.currentActivity as? LifecycleOwner
    if (lifecycleOwner == null) {
      Log.w(TAG, "Cannot start QR scanner camera: currentActivity is not a LifecycleOwner")
      return
    }
    starting = true
    val future = ProcessCameraProvider.getInstance(context)
    future.addListener(
      {
        if (!starting || bound || !canRun()) {
          starting = false
          return@addListener
        }
        val provider = try {
          future.get()
        } catch (error: Throwable) {
          Log.w(TAG, "Failed to obtain CameraX provider", error)
          starting = false
          return@addListener
        }
        val preview = Preview.Builder().build().also {
          it.surfaceProvider = previewView.surfaceProvider
        }
        val analysis = ImageAnalysis.Builder()
          .setResolutionSelector(
            ResolutionSelector.Builder()
              .setResolutionStrategy(
                ResolutionStrategy(
                  Size(1280, 720),
                  ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER,
                ),
              )
              .build(),
          )
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
          .build()
        analysis.setAnalyzer(analysisExecutor) { image -> analyze(image) }
        val selector = when {
          provider.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA) -> CameraSelector.DEFAULT_BACK_CAMERA
          provider.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA) -> CameraSelector.DEFAULT_FRONT_CAMERA
          else -> null
        }
        if (selector == null) {
          Log.w(TAG, "No back or front camera available for QR scanner")
          analysis.clearAnalyzer()
          starting = false
          return@addListener
        }
        try {
          provider.unbindAll()
          provider.bindToLifecycle(
            lifecycleOwner,
            selector,
            UseCaseGroup.Builder().addUseCase(preview).addUseCase(analysis).build(),
          )
          cameraProvider = provider
          previewUseCase = preview
          analysisUseCase = analysis
          bound = true
          if (width > 0 && height > 0) {
            previewView.post {
              if (!destroyed && isAttachedToWindow) measureAndLayout()
            }
          }
        } catch (error: Throwable) {
          Log.w(TAG, "Failed to bind QR scanner camera use cases", error)
          analysis.clearAnalyzer()
        } finally {
          starting = false
        }
      },
      ContextCompat.getMainExecutor(context),
    )
  }

  private fun stopCamera() {
    starting = false
    val preview = previewUseCase
    previewUseCase = null
    val analysis = analysisUseCase
    analysisUseCase = null
    if (analysis != null) {
      try {
        analysis.clearAnalyzer()
      } catch (_: Throwable) {
      }
    }
    val provider = cameraProvider
    cameraProvider = null
    if (provider != null) {
      try {
        val useCases = listOfNotNull(preview, analysis)
        if (useCases.isNotEmpty()) {
          provider.unbind(*useCases.toTypedArray())
        }
      } catch (_: Throwable) {
      }
    }
    bound = false
  }

  private fun analyze(image: ImageProxy) {
    try {
      val raw = decode(image) ?: return
      val now = System.currentTimeMillis()
      mainHandler.post {
        if (destroyed) return@post
        if (raw == lastScan && now - lastScanAt < DEDUPE_MS) return@post
        lastScan = raw
        lastScanAt = now
        onScan(mapOf("data" to raw))
      }
    } finally {
      image.close()
    }
  }

  private fun decode(image: ImageProxy): String? {
    val width = image.width
    val height = image.height
    if (width <= 0 || height <= 0) return null
    val plane = image.planes[0]
    val buffer = plane.buffer
    val rowStride = plane.rowStride
    val luma = ByteArray(width * height)
    if (rowStride == width) {
      buffer.rewind()
      buffer.get(luma, 0, luma.size)
    } else {
      for (row in 0 until height) {
        buffer.position(row * rowStride)
        buffer.get(luma, row * width, width)
      }
    }
    val rotation = image.imageInfo.rotationDegrees
    val (rotated, targetWidth, targetHeight) = rotate(luma, width, height, rotation)
    val source = PlanarYUVLuminanceSource(
      rotated,
      targetWidth,
      targetHeight,
      0,
      0,
      targetWidth,
      targetHeight,
      false,
    )
    return try {
      qrReader.decode(BinaryBitmap(HybridBinarizer(source)))?.text
    } catch (_: Throwable) {
      null
    } finally {
      qrReader.reset()
    }
  }

  private fun rotate(luma: ByteArray, width: Int, height: Int, degrees: Int): Triple<ByteArray, Int, Int> {
    return when (degrees) {
      90 -> {
        val out = ByteArray(luma.size)
        for (y in 0 until height) {
          for (x in 0 until width) {
            out[x * height + (height - 1 - y)] = luma[y * width + x]
          }
        }
        Triple(out, height, width)
      }
      180 -> {
        val out = ByteArray(luma.size)
        for (y in 0 until height) {
          for (x in 0 until width) {
            out[(height - 1 - y) * width + (width - 1 - x)] = luma[y * width + x]
          }
        }
        Triple(out, width, height)
      }
      270 -> {
        val out = ByteArray(luma.size)
        for (y in 0 until height) {
          for (x in 0 until width) {
            out[(width - 1 - x) * height + y] = luma[y * width + x]
          }
        }
        Triple(out, height, width)
      }
      else -> Triple(luma, width, height)
    }
  }

  private companion object {
    const val TAG = "T3QrScannerView"
    const val DEDUPE_MS = 1500L
  }
}
