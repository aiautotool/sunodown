import AVFoundation
import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private var player: AVAudioPlayer?
  private var screenWanted = true
  private let movieQueue = DispatchQueue(label: "com.aiautotool.rubic.movie")
  private var movie: RubicMovieWriter?
  private var observers: [NSObjectProtocol] = []

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    application.isIdleTimerDisabled = true
    let center = NotificationCenter.default
    observers.append(center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
      UIApplication.shared.isIdleTimerDisabled = self?.screenWanted ?? false
    })
    observers.append(center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
      UIApplication.shared.isIdleTimerDisabled = false
      self?.player?.stop()
    })
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    let channel = FlutterMethodChannel(name: "com.aiautotool.rubic/platform",
      binaryMessenger: engineBridge.applicationRegistrar.messenger())
    channel.setMethodCallHandler { [weak self] call, result in
      guard let self = self else { result(FlutterError(code: "inactive", message: nil, details: nil)); return }
      switch call.method {
      case "screen":
        self.screenWanted = call.arguments as? Bool ?? true
        UIApplication.shared.isIdleTimerDisabled = self.screenWanted && UIApplication.shared.applicationState == .active
        result(nil)
      case "getLanguage":
        result(UserDefaults.standard.string(forKey: "rubic.language"))
      case "setLanguage":
        if let language = call.arguments as? String, ["en", "vi"].contains(language) {
          UserDefaults.standard.set(language, forKey: "rubic.language")
        }
        result(nil)
      case "silence":
        self.player?.stop()
        self.player = nil
        result(nil)
      case "videoStart", "videoFrame", "videoFinish", "videoCancel":
        self.movieQueue.async {
          do {
            var output: Any?
            switch call.method {
            case "videoStart":
              guard let args = call.arguments as? [String: Any] else { throw MovieError("Thiếu định dạng video.") }
              self.movie?.cancel(); self.movie=nil
              self.movie = try RubicMovieWriter(args)
            case "videoFrame":
              guard let data = call.arguments as? FlutterStandardTypedData, let writer = self.movie else { throw MovieError("Chưa mở video.") }
              try writer.append(data.data)
            case "videoFinish":
              guard let writer=self.movie else { throw MovieError("Chưa mở video.") }
              do { output=try writer.finish(); self.movie=nil }
              catch { writer.cancel(); self.movie=nil; throw error }
            default:
              self.movie?.cancel(); self.movie=nil
            }
            let reply = output
            DispatchQueue.main.async { result(reply) }
          } catch {
            DispatchQueue.main.async { result(FlutterError(code:"mp4", message:error.localizedDescription, details:nil)) }
          }
        }
      case "videoShare":
        guard let path=call.arguments as? String,
              let scene=UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first(where: { $0.activationState == .foregroundActive }),
              let presenter=scene.windows.first(where: { $0.isKeyWindow })?.rootViewController,
              let cache=FileManager.default.urls(for: .cachesDirectory,in: .userDomainMask).first
        else { result(FlutterError(code:"share",message:"Không mở được tệp MP4.",details:nil)); return }
        let url=URL(fileURLWithPath:path).standardizedFileURL
        guard url.pathExtension=="mp4", url.deletingLastPathComponent().standardizedFileURL.path==cache.appendingPathComponent("rubic_exports").standardizedFileURL.path,
              FileManager.default.fileExists(atPath:url.path) else { result(FlutterError(code:"share",message:"Không tìm thấy MP4.",details:nil)); return }
        var top=presenter
        while let current=top.presentedViewController { top=current }
        let sheet=UIActivityViewController(activityItems:[url],applicationActivities:nil)
        sheet.popoverPresentationController?.sourceView=top.view
        sheet.popoverPresentationController?.sourceRect=CGRect(x:top.view.bounds.midX,y:top.view.bounds.midY,width:1,height:1)
        top.present(sheet,animated:true) { result(nil) }
      case "voice":
        guard let name = call.arguments as? String,
          name.range(of: #"^[A-Za-z0-9-]+\.mp3$"#, options: .regularExpression) != nil,
          let path = Bundle.main.path(forResource: FlutterDartProject.lookupKey(forAsset: "assets/voice/\(name)"), ofType: nil)
          else { result(FlutterError(code: "asset", message: "Voice unavailable", details: nil)); return }
        do {
          self.player?.stop()
          try AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
          let audio = try AVAudioPlayer(contentsOf: URL(fileURLWithPath: path))
          self.player = audio
          audio.play()
          result(Int(audio.duration * 1000))
        } catch { result(FlutterError(code: "voice", message: "Voice unavailable", details: nil)) }
      default:
        result(FlutterMethodNotImplemented)
      }
    }
  }

  deinit { for observer in observers { NotificationCenter.default.removeObserver(observer) } }
}
private struct MovieError: LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { return message }
}

private final class RubicMovieWriter {
  let width: Int
  let height: Int
  let fps: Int
  let duration: Int64
  let cues: [[String: Any]]
  let directory: URL
  let layer: URL
  let target: URL
  let writer: AVAssetWriter
  let input: AVAssetWriterInput
  let adaptor: AVAssetWriterInputPixelBufferAdaptor
  var index: Int64 = 0
  private var ended = false

  init(_ args: [String: Any]) throws {
    guard let w = args["width"] as? Int, let h = args["height"] as? Int,
          let rate = args["fps"] as? Int, let time = args["durationUs"] as? NSNumber,
          let list = args["cues"] as? [[String: Any]],
          w >= 16, h >= 16, w <= 720, h <= 1280, 8...30 ~= rate,
          time.int64Value > 0, time.int64Value <= 150_000_000 else {
      throw MovieError("Định dạng video không hợp lệ.")
    }
    width=w; height=h; fps=rate; duration=time.int64Value; cues=list
    let cache = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    let folder=cache.appendingPathComponent("rubic_exports", isDirectory: true)
    directory=folder
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let uuid=UUID().uuidString
    let videoPath=folder.appendingPathComponent("layer-" + uuid + ".mp4")
    layer=videoPath
    target=folder.appendingPathComponent("Rubic-" + uuid + ".mp4")
    writer=try AVAssetWriter(outputURL: videoPath, fileType: .mp4)
    let videoInput=AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: w, AVVideoHeightKey: h,
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 1_350_000, AVVideoMaxKeyFrameIntervalKey: rate * 2]
    ])
    videoInput.expectsMediaDataInRealTime=false
    input=videoInput
    adaptor=AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: videoInput, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey as String: w, kCVPixelBufferHeightKey as String: h
    ])
    guard writer.canAdd(input) else { throw MovieError("Không mở được mã hóa H.264.") }
    writer.add(input)
    guard writer.startWriting() else { throw writer.error ?? MovieError("Không mở được video.") }
    writer.startSession(atSourceTime: .zero)
  }

  func append(_ bytes: Data) throws {
    guard !ended, bytes.count == width*height*4 else { throw MovieError("Khung hình không hợp lệ.") }
    var tries=0
    while !input.isReadyForMoreMediaData {
      guard writer.status == .writing && tries < 300 else { throw writer.error ?? MovieError("Bộ mã hóa hình không phản hồi.") }
      Thread.sleep(forTimeInterval: 0.008); tries += 1
    }
    guard let pool=adaptor.pixelBufferPool else { throw MovieError("Thiếu bộ đệm hình.") }
    var pixel: CVPixelBuffer?
    guard CVPixelBufferPoolCreatePixelBuffer(nil,pool,&pixel) == kCVReturnSuccess, let px=pixel else {
      throw MovieError("Không cấp phát được khung hình.")
    }
    CVPixelBufferLockBaseAddress(px, [])
    if let dest=CVPixelBufferGetBaseAddress(px) {
      let rowBytes=CVPixelBufferGetBytesPerRow(px)
      bytes.withUnsafeBytes { raw in
        guard let source=raw.baseAddress?.assumingMemoryBound(to: UInt8.self) else { return }
        for y in 0..<height {
          let line=dest.advanced(by: y*rowBytes).assumingMemoryBound(to: UInt8.self)
          for x in 0..<width {
            let si=(y*width+x)*4, di=x*4
            line[di]=source[si+2]; line[di+1]=source[si+1]; line[di+2]=source[si]; line[di+3]=255
          }
        }
      }
    }
    CVPixelBufferUnlockBaseAddress(px, [])
    guard adaptor.append(px, withPresentationTime: CMTime(value: index, timescale: Int32(fps))) else {
      throw writer.error ?? MovieError("Không ghi được khung hình.")
    }
    index += 1
  }

  func finish() throws -> String {
    guard !ended && index>0 else { throw MovieError("Không có khung hình.") }
    let stop=CMTime(value: duration,timescale: 1_000_000)
    writer.endSession(atSourceTime: stop)
    input.markAsFinished()
    let signal=DispatchSemaphore(value: 0)
    writer.finishWriting { signal.signal() }
    guard signal.wait(timeout: .now()+25) == .success, writer.status == .completed else {
      throw writer.error ?? MovieError("Không hoàn thành được video.")
    }
    let asset=AVURLAsset(url: layer)
    let composition=AVMutableComposition()
    guard let source=asset.tracks(withMediaType: .video).first,
          let video=composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid),
          let voice=composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else {
      throw MovieError("Thiếu đường hình hoặc tiếng.")
    }
    try video.insertTimeRange(CMTimeRange(start: .zero,duration: asset.duration),of: source,at: .zero)
    // AVAssetExportSession can collapse empty composition edits in the AAC
    // track. Write a continuous PCM bed so silence consumes the real time.
    let pcm=layer.deletingPathExtension().appendingPathExtension("caf")
    defer { try? FileManager.default.removeItem(at: pcm) }
    try writeVoiceBed(to: pcm)
    let bed=AVURLAsset(url: pcm)
    guard let bedTrack=bed.tracks(withMediaType: .audio).first else {
      throw MovieError("Không mở được đường tiếng video.")
    }
    try voice.insertTimeRange(bedTrack.timeRange, of: bedTrack, at: .zero)
    guard let exporter=AVAssetExportSession(asset: composition,presetName: AVAssetExportPresetHighestQuality) else { throw MovieError("Không mở được trình ghép MP4.") }
    exporter.outputURL=target
    exporter.outputFileType = .mp4
    exporter.shouldOptimizeForNetworkUse=true
    let exported=DispatchSemaphore(value: 0)
    exporter.exportAsynchronously { exported.signal() }
    guard exported.wait(timeout: .now()+60) == .success, exporter.status == .completed else {
      exporter.cancelExport()
      throw exporter.error ?? MovieError("Không lưu được MP4.")
    }
    ended=true
    try? FileManager.default.removeItem(at: layer)
    return target.path
  }

  private func writeVoiceBed(to url: URL) throws {
    let rate: Int64 = 24_000
    let frames=(duration*rate+500_000)/1_000_000
    let chunk: AVAudioFrameCount = 4096
    guard let format=AVAudioFormat(commonFormat: .pcmFormatFloat32,
                                  sampleRate: Double(rate), channels: 1, interleaved: false),
          let silence=AVAudioPCMBuffer(pcmFormat: format, frameCapacity: chunk),
          let quiet=silence.floatChannelData?[0] else {
      throw MovieError("Không mở được bộ đệm tiếng.")
    }
    quiet.initialize(repeating: 0, count: Int(chunk))
    let out=try AVAudioFile(forWriting: url, settings: format.settings,
                            commonFormat: .pcmFormatFloat32, interleaved: false)
    var cursor: AVAudioFramePosition = 0
    func fill(to end: AVAudioFramePosition) throws {
      while cursor < end {
        silence.frameLength=AVAudioFrameCount(min(Int64(chunk),end-cursor))
        try out.write(from: silence)
        cursor += Int64(silence.frameLength)
      }
    }
    for cue in cues {
      guard let name=cue["file"] as? String, let offset=cue["startUs"] as? NSNumber,
            name.range(of: #"^[A-Za-z0-9-]+\.m4a$"#,options: .regularExpression) != nil,
            let path=Bundle.main.path(forResource: FlutterDartProject.lookupKey(forAsset: "assets/export_voice/\(name)"), ofType: nil),
            offset.int64Value >= 0, offset.int64Value < duration else {
        throw MovieError("Thiếu lời đọc video.")
      }
      let start=(offset.int64Value*rate+500_000)/1_000_000
      guard start >= cursor else { throw MovieError("Hai lời đọc chồng nhau.") }
      try fill(to: start)
      let input=try AVAudioFile(forReading: URL(fileURLWithPath: path),
                                commonFormat: .pcmFormatFloat32, interleaved: false)
      let source=input.processingFormat
      guard source.sampleRate==Double(rate), source.channelCount==1,
            let buffer=AVAudioPCMBuffer(pcmFormat: source, frameCapacity: chunk) else {
        throw MovieError("Lời đọc không hợp lệ.")
      }
      var remaining=min(input.length,frames-start)
      while remaining > 0 {
        try input.read(into: buffer, frameCount: AVAudioFrameCount(min(Int64(chunk),remaining)))
        let count=Int64(buffer.frameLength)
        if count == 0 { break }
        try out.write(from: buffer)
        remaining -= count
        cursor += count
      }
    }
    try fill(to: frames)
  }

  func cancel() {
    if writer.status == .writing { writer.cancelWriting() }
    ended=true
    try? FileManager.default.removeItem(at: layer)
    try? FileManager.default.removeItem(at: target)
  }
}
