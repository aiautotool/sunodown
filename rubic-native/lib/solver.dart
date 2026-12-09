import 'language.dart';

import 'package:cuber/cuber.dart' as solver;

import 'cube.dart';

/// Run with compute(), so a heavy search never blocks dragging or the camera.
List<String> solveThree(String facelets) {
  if (facelets.length != 54 ||
      faces
          .split('')
          .any((f) => facelets.split('').where((s) => s == f).length != 9)) {
    throw FormatException(
      tx('Mỗi màu cần đúng 9 ô.', 'Each color needs exactly nine stickers.'),
    );
  }
  if (List.generate(6, (i) => facelets[i * 9 + 4]).join() != faces) {
    throw FormatException(
      tx(
        'Màu tâm không đúng vị trí chuẩn.',
        'Center colors are not in their standard positions.',
      ),
    );
  }
  final cube = solver.Cube.from(facelets);
  if (!cube.isOk)
    throw FormatException(
      tx(
        'Các viên cạnh/góc hoặc hướng xoay không hợp lệ. Kiểm tra lại sáu mặt.',
        'An edge, corner, or sticker orientation is invalid. Check all six faces.',
      ),
    );
  if (facelets == RubikCube.solved(3).stickers) return [];
  final answer = cube.solve(timeout: const Duration(seconds: 12));
  if (answer == null)
    throw StateError(
      tx(
        'Chưa tìm được lời giải trong thời gian cho phép.',
        'No solution was found in time.',
      ),
    );
  final moves = RubikCube.parse(answer.toString());
  if (!RubikCube(3, facelets).apply(moves).isSolved)
    throw StateError(
      tx('Lời giải không qua xác minh.', 'The solution could not be verified.'),
    );
  return moves.map((m) => m.ascii).toList();
}

List<String> solveLocalized((String, String) input) {
  RubicLanguage.current = RubicLanguage.normalize(input.$2);
  return solveThree(input.$1);
}
