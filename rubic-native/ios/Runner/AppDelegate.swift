import AVFoundation
import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private var player: AVAudioPlayer?
  private var screenWanted = true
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
      case "silence":
        self.player?.stop()
        self.player = nil
        result(nil)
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
