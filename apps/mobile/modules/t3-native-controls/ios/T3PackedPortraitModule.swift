import AVFoundation
import ExpoModulesCore
import MetalKit
import VideoToolbox

public final class T3PackedPortraitModule: Module {
  public func definition() -> ModuleDefinition {
    Name("T3PackedPortrait")
    View(T3PackedPortraitView.self) {
      Events("onReadyChange")
      Prop("source") { (view: T3PackedPortraitView, uri: String) in view.source = uri }
      Prop("active") { (view: T3PackedPortraitView, active: Bool) in view.active = active }
      OnViewDidUpdateProps { (view: T3PackedPortraitView) in view.updatePlayback() }
    }
  }
}

final class T3PackedPortraitView: ExpoView, MTKViewDelegate {
  let onReadyChange = EventDispatcher()
  var source = ""
  var active = false
  private var playingSource: String?
  private var ready = false
  private let player = AVQueuePlayer()
  private var disconnectingAudio = false
  private var looper: AVPlayerLooper?
  private var output: AVPlayerItemVideoOutput?
  private weak var observedItem: AVPlayerItem?
  private var canvas: MTKView?
  private static let renderer = PortraitRenderer()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    guard let renderer = Self.renderer else { return }
    let view = MTKView(frame: bounds, device: renderer.device)
    view.isOpaque = false
    view.backgroundColor = .clear
    view.isPaused = true
    view.preferredFramesPerSecond = 24
    view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    view.delegate = self
    addSubview(view)
    canvas = view
    player.isMuted = true
    player.preventsDisplaySleepDuringVideoPlayback = false
    #if compiler(>=6.4)
    if #available(iOS 27.0, *) {
      disconnectingAudio = true
      player.setDisconnectedFromSystemAudio(true) { [weak self] in
        DispatchQueue.main.async { [weak self] in
          self?.disconnectingAudio = false
          self?.updatePlayback()
        }
      }
      return
    }
    #endif
    // Older players share the app session. Only change its exclusive default.
    let session = AVAudioSession.sharedInstance()
    if session.category == .soloAmbient {
      try? session.setCategory(.ambient)
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    updatePlayback()
  }

  func updatePlayback() {
    guard let canvas, !disconnectingAudio else { return }
    guard active, window != nil, let url = URL(string: source), url.isFileURL else {
      canvas.isPaused = true
      player.pause()
      return
    }
    if playingSource != source {
      looper?.disableLooping()
      player.removeAllItems()
      canvas.isHidden = false
      playingSource = source
      looper = AVPlayerLooper(player: player, templateItem: AVPlayerItem(url: url))
    }
    canvas.isPaused = false
    player.play()
  }

  func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

  func draw(in view: MTKView) {
    if looper?.status == .failed || player.status == .failed || player.currentItem?.status == .failed {
      showPoster()
      return
    }
    guard let item = player.currentItem else { return }
    // AVPlayerLooper replaces the item each loop and does not copy its video outputs.
    if item !== observedItem {
      if let output { observedItem?.remove(output) }
      let next = AVPlayerItemVideoOutput(pixelBufferAttributes: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
        kCVPixelBufferMetalCompatibilityKey as String: true,
      ])
      next.suppressesPlayerRendering = true
      item.add(next)
      output = next
      observedItem = item
    }
    guard let output else { return }
    let time = output.itemTime(forHostTime: CACurrentMediaTime())
    guard output.hasNewPixelBuffer(forItemTime: time),
          let pixels = output.copyPixelBuffer(forItemTime: time, itemTimeForDisplay: nil),
          let drawable = view.currentDrawable else { return }
    guard Self.renderer?.draw(pixels, to: drawable) == true else {
      showPoster()
      return
    }
    if !ready {
      ready = true
      onReadyChange(["ready": true])
    }
  }

  private func showPoster() {
    canvas?.isPaused = true
    canvas?.isHidden = true
    player.pause()
    ready = false
    onReadyChange(["ready": false, "failedSource": source])
  }
}

private final class PortraitRenderer {
  let device: MTLDevice
  private let pipeline: MTLRenderPipelineState
  private let queue: MTLCommandQueue
  private let cache: CVMetalTextureCache

  init?() {
    guard VTIsHardwareDecodeSupported(kCMVideoCodecType_H264),
          let device = MTLCreateSystemDefaultDevice(),
          let queue = device.makeCommandQueue(),
          let library = try? device.makeLibrary(source: Self.shader, options: nil) else { return nil }
    let descriptor = MTLRenderPipelineDescriptor()
    descriptor.vertexFunction = library.makeFunction(name: "portraitVertex")
    descriptor.fragmentFunction = library.makeFunction(name: "portraitFragment")
    descriptor.colorAttachments[0].pixelFormat = .bgra8Unorm
    var cache: CVMetalTextureCache?
    guard CVMetalTextureCacheCreate(nil, nil, device, nil, &cache) == kCVReturnSuccess,
          let cache,
          let pipeline = try? device.makeRenderPipelineState(descriptor: descriptor) else { return nil }
    self.device = device
    self.queue = queue
    self.cache = cache
    self.pipeline = pipeline
  }

  private func plane(_ pixelBuffer: CVPixelBuffer, _ index: Int, _ format: MTLPixelFormat) -> CVMetalTexture? {
    var result: CVMetalTexture?
    let width = CVPixelBufferGetWidthOfPlane(pixelBuffer, index)
    let height = CVPixelBufferGetHeightOfPlane(pixelBuffer, index)
    CVMetalTextureCacheCreateTextureFromImage(nil, cache, pixelBuffer, nil, format, width, height, index, &result)
    return result
  }

  func draw(_ pixels: CVPixelBuffer, to drawable: CAMetalDrawable) -> Bool {
    let pass = MTLRenderPassDescriptor()
    pass.colorAttachments[0].texture = drawable.texture
    pass.colorAttachments[0].loadAction = .dontCare
    pass.colorAttachments[0].storeAction = .store
    guard CVPixelBufferGetPlaneCount(pixels) == 2,
          let luma = plane(pixels, 0, .r8Unorm), let y = CVMetalTextureGetTexture(luma),
          let chroma = plane(pixels, 1, .rg8Unorm), let cbcr = CVMetalTextureGetTexture(chroma),
          let command = queue.makeCommandBuffer(),
          let encoder = command.makeRenderCommandEncoder(descriptor: pass) else { return false }
    encoder.setRenderPipelineState(pipeline)
    encoder.setFragmentTexture(y, index: 0)
    encoder.setFragmentTexture(cbcr, index: 1)
    encoder.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
    encoder.endEncoding()
    command.present(drawable)
    command.addCompletedHandler { _ in withExtendedLifetime((luma, chroma)) {} }
    command.commit()
    return true
  }

  // Sample the decoder's video-range BT.709 planes directly. RGB is already premultiplied.
  private static let shader = """
    #include <metal_stdlib>
    using namespace metal;
    struct Vertex { float4 position [[position]]; float2 uv; };
    vertex Vertex portraitVertex(uint id [[vertex_id]]) {
      float2 uv = float2(id & 1, id >> 1);
      return {float4(uv.x * 2 - 1, 1 - uv.y * 2, 0, 1), uv};
    }
    fragment float4 portraitFragment(Vertex in [[stage_in]],
                                     texture2d<float> luma [[texture(0)]],
                                     texture2d<float> chroma [[texture(1)]]) {
      constexpr sampler s(filter::linear, address::clamp_to_edge);
      float guardBand = 0.5 / luma.get_width();
      float2 uv = float2(clamp(in.uv.x * 0.5, guardBand, 0.5 - guardBand), in.uv.y);
      float y = (luma.sample(s, uv).r * 255 - 16) / 219;
      float2 c = (chroma.sample(s, uv).rg * 255 - 128) / 224;
      float3 rgb = y + float3(1.5748 * c.y, -0.187324 * c.x - 0.468124 * c.y, 1.8556 * c.x);
      float mask = (luma.sample(s, uv + float2(0.5, 0)).r * 255 - 16) / 219;
      float a = saturate((mask - 0.02) / 0.96);
      return float4(min(rgb, float3(a)), a);
    }
    """
}
