package online.picai.kctphonecluster

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import android.util.Log
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONObject

class NodeForegroundService : Service() {
    private val running = AtomicBoolean(false)
    private val clients = Executors.newCachedThreadPool()
    @Volatile private var server: ServerSocket? = null
    private var startedAtElapsedMs: Long = 0L

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        Log.i(TAG, "Node service created")
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(NOTIFICATION_ID, buildNotification())
        startHttpServer()
        return START_STICKY
    }

    private fun startHttpServer() {
        if (!running.compareAndSet(false, true)) return
        startedAtElapsedMs = SystemClock.elapsedRealtime()
        Thread({
            try {
                ServerSocket(PORT).use { socketServer ->
                    server = socketServer
                    Log.i(TAG, "Health endpoint listening on 0.0.0.0:$PORT")
                    while (running.get()) {
                        val client = socketServer.accept()
                        clients.execute { handleClient(client) }
                    }
                }
            } catch (error: Exception) {
                if (running.get()) Log.e(TAG, "HTTP server stopped unexpectedly", error)
            } finally {
                running.set(false)
                Log.i(TAG, "HTTP server loop ended")
            }
        }, "kct-http-server").start()
    }

    private fun handleClient(socket: Socket) {
        socket.use { client ->
            client.soTimeout = 3000
            val reader = BufferedReader(InputStreamReader(client.getInputStream()))
            val requestLine = reader.readLine().orEmpty()
            while (reader.readLine()?.isNotEmpty() == true) {
                // Consume request headers.
            }
            val path = requestLine.split(" ").getOrNull(1).orEmpty()
            val body = if (path == "/health" || path == "/") {
                healthPayload().toString()
            } else {
                JSONObject().put("error", "not_found").toString()
            }
            val status = if (path == "/health" || path == "/") "200 OK" else "404 Not Found"
            val bytes = body.toByteArray(Charsets.UTF_8)
            val headers = "HTTP/1.1 $status\r\n" +
                "Content-Type: application/json; charset=utf-8\r\n" +
                "Content-Length: ${bytes.size}\r\n" +
                "Connection: close\r\n\r\n"
            client.getOutputStream().apply {
                write(headers.toByteArray(Charsets.UTF_8))
                write(bytes)
                flush()
            }
        }
    }

    private fun healthPayload(): JSONObject {
        val battery = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
        val temperatureTenths = battery?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, -1) ?: -1
        val percent = if (level >= 0 && scale > 0) (level * 100) / scale else -1
        val temperatureC = if (temperatureTenths >= 0) temperatureTenths / 10.0 else JSONObject.NULL

        return JSONObject()
            .put("status", "ok")
            .put("nodeName", Build.MODEL)
            .put("androidRelease", Build.VERSION.RELEASE)
            .put("uptimeSeconds", (SystemClock.elapsedRealtime() - startedAtElapsedMs) / 1000)
            .put("batteryPercent", percent)
            .put("batteryTemperatureC", temperatureC)
            .put("timestampEpochMs", System.currentTimeMillis())
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "KCT node service",
                NotificationManager.IMPORTANCE_LOW
            )
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification {
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        return builder
            .setContentTitle("KCT Phone Cluster node active")
            .setContentText("Local health endpoint · port $PORT")
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        running.set(false)
        try {
            server?.close()
        } catch (_: Exception) {
        }
        clients.shutdownNow()
        Log.i(TAG, "Node service destroyed")
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val TAG = "KCTNode"
        private const val PORT = 8787
        private const val CHANNEL_ID = "kct_node_service"
        private const val NOTIFICATION_ID = 8787
    }
}
