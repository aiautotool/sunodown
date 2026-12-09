# Rubic Mobile · Flutter/Dart

Rubic Mobile is a separate Android/iOS executable, not a WebView or a wrapper. Dart holds the cube state, drives a native Flutter canvas painter, and verifies the solution with the engine before presenting it. The web build lives separately in rubic/; this branch must not deploy to the web domain.

## Native milestone
- 2×2 through 5×5 free-turn cube, orbit view, scramble, and reverse last move.
- 12 offline 3×3 lessons sourced from verified Rubic shapes and solver sequences; Vietnamese voice cues are bundled. Practice waits at each step and highlights the layer. Before/after views use the same camera.
- Manual 3×3 input with center and physical cube validation and a verified local solver. Cuber by Tiago Melo carries an MIT license (notice retained via package metadata).
- Native foreground screen-on and platform playback. iOS and Android shell code uses native APIs. No browser engine, HTML, JavaScript, or remote solver in the app.

## What remains before store submission
Add camera color recognition and live confirmation; full beginner solver for arbitrary inputs, other-size arbitrary solvers; compose and export a real mobile MP4 video; bring over recall drills, themes and achievements; persistence, accessibility, device/permission testing, signing and store assets. This build is not full web parity. Produce Android .aab with the release key; run device checks through the Play internal track. Xcode and Apple team signing are required to produce an App Store/TestFlight archive. No public upload is performed by CI.

See docs at https://docs.flutter.dev/deployment/android and https://docs.flutter.dev/deployment/ios. Run flutter pub get, flutter analyze, and flutter test from rubic-native. CI keeps Android development binaries and compiles iOS without signing.

### Camera increment (v0.2)
The Camera tab uses the Flutter native CameraX/AVFoundation plugins. It reads nine median patch colors per explicitly captured face, decodes with EXIF orientation, deletes temporary photos, and assigns balanced colors against the six actual center samples. Review uncertain stickers, rotate capture if needed, then validate all physical cubie constraints before solving. It does not retain or upload photos. The camera module still needs real-device testing under several light conditions before release.

### Native MP4 increment (v0.3)
From a lesson, choose **Xuất MP4** in the app toolbar. Dart renders the verified timed cube and Vietnamese captions; the platform encodes H.264 and combines bundled AAC clips at their measured cue times. Export uses MediaCodec/MediaMuxer on Android and AVAssetWriter plus AVMutableComposition on iOS, not a browser. The system share sheet is available after completion. No network or photos access is required to export. Do not leave the app while exporting. The draft uses 432×768 at 15 fps and is bounded to 2,100 frames. An action may fail on a device with unavailable hardware H.264 encoding or low free space. Device smoke testing should open an actual generated file and verify two tracks, playable audio, and final sticker frame before any store shipment; compilations and pure Dart timing tests are not physical-device evidence.
