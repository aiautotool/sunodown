package com.aiautotool.rubic

import android.content.ClipData
import android.content.Intent
import android.media.MediaPlayer
import androidx.core.content.FileProvider
import java.io.File
import java.util.concurrent.Executors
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
    private var movie: MovieEncoder? = null
    private val movies = Executors.newSingleThreadExecutor()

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
                    "getLanguage" -> result.success(getSharedPreferences("rubic", MODE_PRIVATE).getString("language", null))
                    "setLanguage" -> {
                        val language = call.arguments as? String
                        if (language == "en" || language == "vi") {
                            getSharedPreferences("rubic", MODE_PRIVATE).edit().putString("language", language).apply()
                        }
                        result.success(null)
                    }
                    "silence" -> { releaseVoice(); result.success(null) }
                    "voice" -> playVoice(call.arguments as? String, result)
                    "videoStart" -> movieTask(result) {
                        movie?.cancel(); movie = null
                        val args = call.arguments as Map<*, *>
                        @Suppress("UNCHECKED_CAST")
                        movie = MovieEncoder(applicationContext, args["width"] as Int, args["height"] as Int,
                            args["fps"] as Int, (args["durationUs"] as Number).toLong(),
                            args["cues"] as List<Map<String, Any>>)
                        null
                    }
                    "videoFrame" -> movieTask(result) {
                        (movie ?: error("Chưa mở bộ mã hóa.")).frame(call.arguments as ByteArray)
                        null
                    }
                    "videoFinish" -> movieTask(result) {
                        val current = movie ?: error("Chưa mở bộ mã hóa.")
                        try { current.finish() } finally { movie = null }
                    }
                    "videoCancel" -> movieTask(result) { movie?.cancel(); movie = null; null }
                    "videoShare" -> shareMovie(call.arguments as? String, result)
                    else -> result.notImplemented()
                }
            }
    }

    private fun movieTask(result: MethodChannel.Result, action: () -> Any?) {
        movies.execute {
            try {
                val value = action()
                runOnUiThread { result.success(value) }
            } catch (e: Exception) {
                runOnUiThread { result.error("mp4", e.message ?: "Không xuất được video.", null) }
            }
        }
    }

    private fun shareMovie(path: String?, result: MethodChannel.Result) {
        try {
            val file = File(path ?: "").canonicalFile
            require(file.isFile && file.extension == "mp4" && file.parentFile == File(cacheDir, "rubic_exports").canonicalFile)
            val uri = FileProvider.getUriForFile(this, "$packageName.rubic.files", file)
            val share = Intent(Intent.ACTION_SEND).apply {
                type = "video/mp4"; putExtra(Intent.EXTRA_STREAM, uri)
                clipData = ClipData.newUri(contentResolver, file.name, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(share, "Chia sẻ video Rubic")); result.success(null)
        } catch (e: Exception) { result.error("share", "Không mở được tệp MP4.", null) }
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
    override fun onDestroy() {
        releaseVoice()
        movies.execute { movie?.cancel(); movie = null }
        movies.shutdown()
        super.onDestroy()
    }
}
