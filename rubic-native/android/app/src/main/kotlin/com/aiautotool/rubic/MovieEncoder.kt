package com.aiautotool.rubic

import android.content.Context
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import io.flutter.FlutterInjector
import java.io.File
import java.nio.ByteBuffer
import java.util.UUID

internal class MovieEncoder(
    private val context: Context,
    private val width: Int,
    private val height: Int,
    private val fps: Int,
    private val durationUs: Long,
    private val cues: List<Map<String, Any>>,
) {
    private val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
    private val file = File(File(context.cacheDir, "rubic_exports").apply { mkdirs() }, "Rubic-${UUID.randomUUID()}.mp4")
    private var mux: MediaMuxer? = null
    private var videoTrack = -1
    private var audioTrack = -1
    private var frames = 0
    private var started = false
    private var done = false
    private var terminal = false
    private val info = MediaCodec.BufferInfo()

    init {
        try {
            require(width in 16..720 && height in 16..1280 && width % 2 == 0 && height % 2 == 0 && fps in 8..30)
            require(durationUs in 1..150_000_000)
            val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height)
            format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
            format.setInteger(MediaFormat.KEY_BIT_RATE, 1_350_000)
            format.setInteger(MediaFormat.KEY_FRAME_RATE, fps)
            format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            codec.start()
            mux = MediaMuxer(file.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            val silence = openAudio("silence.m4a")
            try { audioTrack = mux!!.addTrack(silence.getTrackFormat(silence.sampleTrackIndex)) }
            finally { silence.release() }
        } catch (e: Exception) { cancel(); throw e }
    }

    fun frame(rgba: ByteArray) {
        check(!terminal && rgba.size == width * height * 4)
        val index = inputSlot()
        val yuv = codec.getInputImage(index) ?: error("Thiết bị không cấp bộ đệm hình.")
        val y = yuv.planes[0]; val u = yuv.planes[1]; val v = yuv.planes[2]
        fun sample(i: Int) = rgba[i].toInt() and 255
        fun clamp(x: Int) = x.coerceIn(16, 240).toByte()
        for (row in 0 until height) {
            for (col in 0 until width) {
                val i = (row * width + col) * 4
                val r = sample(i); val g = sample(i + 1); val b = sample(i + 2)
                y.buffer.put(row * y.rowStride + col * y.pixelStride, clamp(((66*r + 129*g + 25*b + 128) shr 8) + 16))
                if (row % 2 == 0 && col % 2 == 0) {
                    u.buffer.put(row/2*u.rowStride + col/2*u.pixelStride, clamp(((-38*r - 74*g + 112*b + 128) shr 8) + 128))
                    v.buffer.put(row/2*v.rowStride + col/2*v.pixelStride, clamp(((112*r - 94*g - 18*b + 128) shr 8) + 128))
                }
            }
        }
        codec.queueInputBuffer(index, 0, width * height * 3 / 2, frames.toLong() * 1_000_000 / fps, 0)
        frames++
        drain(false)
    }

    private fun inputSlot(): Int {
        repeat(160) {
            val i = codec.dequeueInputBuffer(5_000)
            if (i >= 0) return i
            drain(false)
        }
        error("Bộ mã hóa hình không nhận thêm dữ liệu.")
    }

    private fun drain(end: Boolean) {
        var waits = 0
        while (!done) {
            when (val i = codec.dequeueOutputBuffer(info, if (end) 25_000 else 0)) {
                MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                    check(!started)
                    videoTrack = mux!!.addTrack(codec.outputFormat)
                    mux!!.start(); started = true
                }
                MediaCodec.INFO_TRY_AGAIN_LATER -> {
                    if (!end) return
                    if (++waits > 80) error("Hết thời gian chờ bộ mã hóa hình.")
                }
                else -> if (i >= 0) {
                    val buffer = codec.getOutputBuffer(i)
                    if (info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0 && buffer != null) {
                        check(started)
                        buffer.position(info.offset); buffer.limit(info.offset + info.size)
                        mux!!.writeSampleData(videoTrack, buffer, info)
                    }
                    done = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
                    codec.releaseOutputBuffer(i, false)
                }
            }
        }
    }

    private fun openAudio(name: String): MediaExtractor {
        require(Regex("[A-Za-z0-9-]+\\.m4a").matches(name))
        val path = FlutterInjector.instance().flutterLoader().getLookupKeyForAsset("assets/export_voice/$name")
        val x = MediaExtractor()
        try {
            context.assets.openFd(path).use { x.setDataSource(it.fileDescriptor, it.startOffset, it.length) }
            val i = (0 until x.trackCount).firstOrNull {
                val f = x.getTrackFormat(it)
                f.getString(MediaFormat.KEY_MIME) == MediaFormat.MIMETYPE_AUDIO_AAC &&
                    f.getInteger(MediaFormat.KEY_SAMPLE_RATE) == 24000 && f.getInteger(MediaFormat.KEY_CHANNEL_COUNT) == 1
            } ?: error("Định dạng lời đọc không khớp.")
            x.selectTrack(i)
            return x
        } catch (e: Exception) { x.release(); throw e }
    }

    private fun audio() {
        check(started)
        val endBlock = (durationUs * 24000 + 1_023_999_999L) / 1_024_000_000L
        var frame = 0L
        val buf = ByteBuffer.allocateDirect(32768)
        val sample = MediaCodec.BufferInfo()
        val silenceSource = openAudio("silence.m4a")
        try {
            val captured = silenceSource.readSampleData(buf, 0)
            check(captured > 0)
            val silent = ByteArray(captured)
            buf.position(0); buf.get(silent)
            fun pts() = frame * 1_024_000_000L / 24_000
            fun padding(stop: Long) {
                while (frame < stop && frame < endBlock) {
                    buf.clear(); buf.put(silent); buf.flip()
                    sample.set(0, silent.size, pts(), 0)
                    mux!!.writeSampleData(audioTrack, buf, sample); frame++
                }
            }
            for (cue in cues.sortedBy { (it["startUs"] as Number).toLong() }) {
                val start = (cue["startUs"] as Number).toLong()
                val block = (start * 24_000 + 512_000_000L) / 1_024_000_000L
                padding(block)
                val source = openAudio(cue["file"] as String)
                try {
                    while (frame < endBlock) {
                        buf.clear()
                        val length = source.readSampleData(buf, 0)
                        if (length < 0) break
                        buf.position(0); buf.limit(length)
                        sample.set(0, length, pts(), 0)
                        mux!!.writeSampleData(audioTrack, buf, sample)
                        frame++
                        if (!source.advance()) break
                    }
                } finally { source.release() }
            }
            padding(endBlock)
        } finally { silenceSource.release() }
    }

    fun finish(): String {
        check(!terminal && frames > 0)
        try {
            val i = inputSlot()
            codec.queueInputBuffer(i, 0, 0, frames.toLong() * 1_000_000 / fps, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            drain(true); audio()
            check(started && videoTrack >= 0)
            mux!!.stop(); started = false
            cleanup()
            check(file.length() > 1024)
            return file.path
        } catch (e: Exception) { cancel(); throw e }
    }

    private fun cleanup() {
        if (terminal) return
        terminal = true
        try { codec.stop() } catch (_: Exception) {}
        codec.release()
        if (started) { try { mux?.stop() } catch (_: Exception) {} }
        mux?.release(); mux = null
    }

    fun cancel() { cleanup(); file.delete() }
}
