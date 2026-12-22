package expo.modules.t3nativecontrols

import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.GLES20
import android.os.Handler
import android.os.HandlerThread
import android.util.Log
import android.view.Surface
import androidx.media3.common.C
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.UnstableApi

// MediaCodec writes directly to the external texture. Only a decoded frame wakes this thread.
@UnstableApi
internal class PackedAlphaRenderer(
  private val output: SurfaceTexture,
  private val onReady: (Surface) -> Unit,
  private val onFailure: () -> Unit
) {
  private val thread = HandlerThread("PortraitGL").apply { start() }
  private val handler = Handler(thread.looper)
  private var display = EGL14.EGL_NO_DISPLAY
  private var context = EGL14.EGL_NO_CONTEXT
  private var window = EGL14.EGL_NO_SURFACE
  private var program: GlProgram? = null
  private var input: SurfaceTexture? = null
  private var surface: Surface? = null
  private val matrix = FloatArray(16)
  private var failed = false

  fun start(width: Int, height: Int) {
    handler.post {
      renderSafely {
        display = GlUtil.getDefaultEglDisplay()
        context = GlUtil.createEglContext(display)
        window = GlUtil.createEglSurface(display, output, C.COLOR_TRANSFER_SDR, false)
        GlUtil.focusEglSurface(display, context, window, width, height)
        val texture = GlUtil.createExternalTexture()
        val shader = GlProgram(VERTEX, FRAGMENT)
        program = shader
        shader.setBufferAttribute("position", floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f), 2)
        shader.setSamplerTexIdUniform("video", texture, 0)
        val frames = SurfaceTexture(texture)
        input = frames
        frames.setOnFrameAvailableListener({ frame ->
          renderSafely {
            frame.updateTexImage()
            frame.getTransformMatrix(matrix)
            shader.use()
            shader.setFloatsUniform("transform", matrix)
            shader.bindAttributesAndUniforms()
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
            check(EGL14.eglSwapBuffers(display, window))
          }
        }, handler)
        val target = Surface(frames)
        surface = target
        onReady(target)
      }
    }
  }

  fun resize(width: Int, height: Int) {
    handler.post { renderSafely { GLES20.glViewport(0, 0, width, height) } }
  }

  private inline fun renderSafely(draw: () -> Unit) {
    if (failed) return
    try {
      draw()
    } catch (error: Exception) {
      failed = true
      Log.w("PackedPortrait", "GPU composition failed", error)
      onFailure()
    }
  }

  fun release() {
    handler.post {
      failed = true
      input?.setOnFrameAvailableListener(null)
      surface?.release()
      input?.release()
      runCatching { program?.delete() }
      if (window != EGL14.EGL_NO_SURFACE) runCatching { GlUtil.destroyEglSurface(display, window) }
      if (context != EGL14.EGL_NO_CONTEXT) runCatching { GlUtil.destroyEglContext(display, context) }
      if (display != EGL14.EGL_NO_DISPLAY) runCatching { GlUtil.terminate(display) }
      output.release()
      thread.quit()
    }
  }

  private companion object {
    const val VERTEX = """
      attribute vec2 position;
      varying vec2 uv;
      void main() {
        gl_Position = vec4(position, 0.0, 1.0);
        uv = position * 0.5 + 0.5;
      }
    """
    const val FRAGMENT = """
      #extension GL_OES_EGL_image_external : require
      precision highp float;
      uniform samplerExternalOES video;
      uniform mat4 transform;
      varying vec2 uv;
      vec3 sampleAt(float x) {
        return texture2D(video, (transform * vec4(x, uv.y, 0.0, 1.0)).xy).rgb;
      }
      void main() {
        float x = clamp(uv.x * 0.5, 0.5 / 720.0, 0.5 - 0.5 / 720.0);
        float a = clamp((sampleAt(x + 0.5).r - 0.02) / 0.96, 0.0, 1.0);
        gl_FragColor = vec4(min(sampleAt(x), vec3(a)), a);
      }
    """
  }
}
