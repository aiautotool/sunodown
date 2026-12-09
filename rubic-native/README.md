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
