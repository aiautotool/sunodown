import 'package:cuber/cuber.dart' as solver;
import 'cube.dart';

/// Run with compute(), so a heavy search never blocks dragging or the camera.
List<String> solveThree(String facelets) {
  if (facelets.length != 54 ||
      faces
          .split('')
          .any((f) => facelets.split('').where((s) => s == f).length != 9)) {
    throw const FormatException('Mỗi màu cần đúng 9 ô.');
  }
  if (List.generate(6, (i) => facelets[i * 9 + 4]).join() != faces) {
    throw const FormatException('Màu tâm không đúng vị trí chuẩn.');
  }
  final cube = solver.Cube.from(facelets);
  if (!cube.isOk)
    throw const FormatException(
      'Các viên cạnh/góc hoặc hướng xoay không hợp lệ. Kiểm tra lại sáu mặt.',
    );
  if (facelets == RubikCube.solved(3).stickers) return [];
  final answer = cube.solve(timeout: const Duration(seconds: 12));
  if (answer == null)
    throw StateError('Chưa tìm được lời giải trong thời gian cho phép.');
  final moves = RubikCube.parse(answer.toString());
  if (!RubikCube(3, facelets).apply(moves).isSolved)
    throw StateError('Lời giải không qua xác minh.');
  return moves.map((m) => m.ascii).toList();
}
