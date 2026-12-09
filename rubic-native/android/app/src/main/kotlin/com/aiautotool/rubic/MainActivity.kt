package com.aiautotool.rubic

import android.media.MediaPlayer
import android.os.Bundle
import android.view.WindowManager
import io.flutter.FlutterInjector
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private var keep = true
    private var player: MediaPlayer? = null
    private var preparing: MethodChannel.Result? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        applyScreen()
    }

    private fun applyScreen() {
        if (keep) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "com.aiautotool.rubic/platform")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "screen" -> { keep = call.arguments as? Boolean ?: true; applyScreen(); result.success(null) }
                    "silence" -> { releaseVoice(); result.success(null) }
                    "voice" -> playVoice(call.arguments as? String, result)
                    else -> result.notImplemented()
                }
            }
    }

    private fun playVoice(name: String?, result: MethodChannel.Result) {
        if (name == null || !Regex("[A-Za-z0-9-]+\\.mp3").matches(name)) {
            result.error("asset", "Invalid sound name", null); return
        }
        releaseVoice()
        try {
            val key = FlutterInjector.instance().flutterLoader().getLookupKeyForAsset("assets/voice/$name")
            val media = MediaPlayer()
            player = media
            preparing = result
            assets.openFd(key).use { media.setDataSource(it.fileDescriptor, it.startOffset, it.length) }
            media.setOnPreparedListener {
                if (player === it) {
                    val reply = preparing
                    preparing = null
                    try { it.start(); reply?.success(it.duration) } catch (_: Exception) {
                        releaseVoice()
                        reply?.error("voice", "Voice could not start", null)
                    }
                }
            }
            media.setOnErrorListener { failed, _, _ ->
                if (player === failed) {
                    val reply = preparing
                    preparing = null
                    releaseVoice()
                    reply?.error("voice", "Voice failed", null)
                }
                true
            }
            media.prepareAsync()
        } catch (_: Exception) {
            preparing = null; releaseVoice(); result.error("voice", "Voice unavailable", null)
        }
    }

    private fun releaseVoice() {
        val old = player
        player = null
        val reply = preparing
        preparing = null
        try { old?.release() } finally { reply?.success(0) }
    }
    override fun onPause() { releaseVoice(); super.onPause() }
    override fun onDestroy() { releaseVoice(); super.onDestroy() }
}
