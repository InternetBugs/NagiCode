package expo.modules.t3nativecontrols

import android.content.Context
import android.graphics.SurfaceTexture
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Surface
import android.view.TextureView
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import androidx.media3.common.AudioAttributes
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

@UnstableApi
class T3PackedPortraitModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3PackedPortrait")
    View(T3PackedPortraitView::class) {
      Events("onReadyChange")
      Prop("source") { view: T3PackedPortraitView, uri: String -> view.source = uri }
      Prop("active") { view: T3PackedPortraitView, active: Boolean -> view.active = active }
      OnViewDidUpdateProps { view: T3PackedPortraitView -> view.updatePlayback() }
    }
  }
}

@UnstableApi
class T3PackedPortraitView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext), TextureView.SurfaceTextureListener {
  override val shouldUseAndroidLayout = true
  private val onReadyChange by EventDispatcher()
  private val main = Handler(Looper.getMainLooper())
  private val texture = TextureView(context).apply {
    isOpaque = false
    surfaceTextureListener = this@T3PackedPortraitView
  }
  private var renderer: PackedAlphaRenderer? = null
  private var input: Surface? = null
  private var player: ExoPlayer? = null
  private var playingSource: String? = null
  private var ready = false
  var active = false
  var source = ""

  init {
    addView(texture, LayoutParams(MATCH_PARENT, MATCH_PARENT))
  }

  private fun createPlayer(surface: Surface): ExoPlayer {
    val renderers = object : DefaultRenderersFactory(context) {
      override fun buildAudioSink(
        context: Context,
        enableFloatOutput: Boolean,
        enableAudioOutputPlaybackParams: Boolean
      ): AudioSink? = null
    }
    renderers.setMediaCodecSelector { mime, secure, tunnel ->
      MediaCodecSelector.DEFAULT.getDecoderInfos(mime, secure, tunnel).sortedByDescending {
        it.hardwareAccelerated && !it.softwareOnly
      }
    }
    renderers.setEnableDecoderFallback(true)
    val builder = ExoPlayer.Builder(context, renderers)
      .setAudioAttributes(AudioAttributes.DEFAULT, /* handleAudioFocus= */ false)
    return builder.build().apply {
      repeatMode = Player.REPEAT_MODE_ONE
      setVideoSurface(surface)
      addListener(object : Player.Listener {
        override fun onPlayerError(error: PlaybackException) {
          if (player === this@apply) {
            Log.w("PackedPortrait", "Playback failed: " + error.errorCodeName)
            showPoster(failedSource = playingSource)
          }
        }
      })
    }
  }

  fun updatePlayback() {
    val surface = input ?: return
    if (!active || !hasWindowFocus() || !isShown) {
      player?.pause()
      if (player == null) playingSource = null
      return
    }
    if (source.isEmpty()) return
    if (source != playingSource) {
      texture.alpha = 1f
      playingSource = source
      val current = player ?: createPlayer(surface).also { player = it }
      current.setMediaItem(MediaItem.fromUri(Uri.parse(source)))
      current.prepare()
    }
    player?.play()
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    updatePlayback()
  }

  override fun onVisibilityAggregated(isVisible: Boolean) {
    super.onVisibilityAggregated(isVisible)
    if (isVisible) updatePlayback() else player?.pause()
  }

  override fun onSurfaceTextureAvailable(output: SurfaceTexture, width: Int, height: Int) {
    renderer = PackedAlphaRenderer(output, onReady = { target ->
      main.post {
        if (texture.surfaceTexture === output) {
          input = target
          updatePlayback()
        }
      }
    }, onFailure = {
      main.post {
        if (texture.surfaceTexture === output) {
          input = null
          showPoster()
        }
      }
    }).also { it.start(width, height) }
  }

  override fun onSurfaceTextureSizeChanged(output: SurfaceTexture, width: Int, height: Int) {
    renderer?.resize(width, height)
  }

  override fun onSurfaceTextureUpdated(output: SurfaceTexture) {
    if (!ready && player != null) {
      ready = true
      onReadyChange(mapOf("ready" to true))
    }
  }

  private fun showPoster(failedSource: String? = null) {
    texture.alpha = 0f
    player?.release()
    player = null
    if (ready || failedSource != null) {
      ready = false
      onReadyChange(buildMap {
        put("ready", false)
        if (failedSource != null) put("failedSource", failedSource)
      })
    }
  }

  override fun onSurfaceTextureDestroyed(output: SurfaceTexture): Boolean {
    showPoster()
    playingSource = null
    input = null
    renderer?.release()
    renderer = null
    // The GL thread owns the output until it has detached its EGL surface.
    return false
  }
}
