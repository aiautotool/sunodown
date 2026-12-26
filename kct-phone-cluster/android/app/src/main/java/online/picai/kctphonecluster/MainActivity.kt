package online.picai.kctphonecluster

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val title = TextView(this).apply {
            text = "KCT Phone Cluster"
            textSize = 24f
        }
        val description = TextView(this).apply {
            text = "Phase 0 · Android node survival test\n\nStart the local health endpoint on port 8787. Keep this phone on a trusted Wi-Fi network."
            textSize = 16f
        }
        val start = Button(this).apply {
            text = "Start node service"
            setOnClickListener {
                val intent = Intent(this@MainActivity, NodeForegroundService::class.java)
                startForegroundService(intent)
            }
        }
        val stop = Button(this).apply {
            text = "Stop node service"
            setOnClickListener {
                stopService(Intent(this@MainActivity, NodeForegroundService::class.java))
            }
        }

        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(32, 32, 32, 32)
            addView(title)
            addView(description)
            addView(start)
            addView(stop)
        })
    }
}
