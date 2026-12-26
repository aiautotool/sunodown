# KCT Phone Cluster

A phone-only cluster experiment. This folder is intentionally isolated from SunoDown.

## Current milestone: Phase 0 — Android survival prototype

This first slice is a native Android app that:
- starts an explicitly user-requested foreground service;
- exposes a tiny HTTP health endpoint on port `8787` over the device's local network;
- reports process uptime, battery level and battery temperature;
- records service lifecycle events in Logcat.

It is **not** a Kubernetes implementation, production server, or proof of 24/7 Android uptime. It is the first measurable survival test from Architecture v0.2.1.

## Build

Open `android/` in Android Studio (JDK 17; Android SDK 35), or build with an installed Gradle 8.9+:

```bash
cd android
gradle assembleDebug
```

Install the resulting APK on an Android 10+ device. Launch the app and tap **Start node service**. Android will show a persistent foreground-service notification.

## Test from another device on the same Wi-Fi

Find the phone's LAN IP, then:

```bash
curl http://PHONE_LAN_IP:8787/health
```

Expected JSON includes `status: "ok"`, `uptimeSeconds`, `batteryPercent` and `batteryTemperatureC`.

Stop the service from the app or notification controls. The endpoint should stop responding.

## Phase 0 acceptance checklist

- [ ] Three different Android phones enrolled manually.
- [ ] Service survives screen-off operation.
- [ ] External monitor can reach /health over Wi-Fi.
- [ ] One phone powered off; remaining test endpoint remains reachable (manual routing for now).
- [ ] Reboot and manual restart behavior documented.
- [ ] Wi-Fi loss/recovery documented.
- [ ] Thermal and battery behavior logged.
- [ ] Seven-day run completed with uptime measured, not assumed.

## Known limitations

- No automatic boot start: this keeps the first experiment explicit and easy to observe.
- No cloudflared binary yet; validate its Android ARM64 execution separately before integrating.
- No peer discovery, consensus, scheduler, Kubernetes API server, workload runtime, storage replication, or remote ingress.
- A foreground service does not guarantee indefinite execution. OEM battery management, user force-stop, thermal controls and Android policy can still stop work.
- The HTTP endpoint is unauthenticated and must only be used on a trusted test LAN. Do not expose port 8787 to the public internet.

## Architecture guardrails

See [architecture notes](docs/ARCHITECTURE.md). The design distinguishes Kubernetes API compatibility, control plane, and node runtime; it does not claim full Kubernetes compatibility.
