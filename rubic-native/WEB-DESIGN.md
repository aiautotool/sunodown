# Rubic mobile: chuẩn giao diện từ Rubic web

Baseline: https://rubic.aiautotool.com/ tại release 78adf47487fc459117e57a43c0fc34b53100acaf. Tái tạo bằng Flutter; không WebView, HTML, JavaScript hay tải giao diện từ mạng. Android và iOS cùng lớp widget, tôn trọng vùng an toàn hệ điều hành.

- Trang chủ dùng nền xanh đen, nút xanh ngọc, bố cục thương hiệu, khối minh họa vẽ native và "Học giải theo video" trước bộ chọn 2×2–5×5.
- Cùng thứ tự 5 mục: Trang chủ, Hành trình, Luyện tập, Rubik thật, Thành tích. Các mục dẫn vào luồng native, gồm camera, nhập màu và luyện thật. Thành tích mốc này chỉ tính lượt đã xem đủ nước trong phiên hiện hành; không hiển thị XP giả.
- Thư viện chia đúng bốn nhóm của web, có 9 bài cổ điển và 3 bài luyện lỗi. Ô mẫu lấy màu từ trạng thái thật của từng bài. Thử gọi tên Sune/Anti-Sune bằng hai mẫu thực; trả lời đúng mở đúng bài.
- Màn xem giữ khối 3D và luồng lời đọc, có thanh đến nước, nhãn nước nổi bật, luyện bước và xuất MP4 native. Không thay encoder trong nhánh thiết kế.
- Cần đối chiếu tiếp: từng cảnh video dọc, chủ đề nền, hiệu ứng nhận diện và giao diện chi tiết camera; điểm XP lưu dài hạn và toàn bộ chế độ học của web không phải phạm vi bản này.

Kiểm tra: flutter analyze, flutter test; Android CI bắt ảnh Trang chủ, Thư viện và Video hướng dẫn bằng APK chạy ở 390 dp. Bản iOS build không ký không phải bản phát hành hay phép thử iPhone thật.

### Quét Rubik và kiểm tra màu

Theo bố cục chế độ Từng mặt trên web: thanh tiến độ số mặt/số ô đã xác nhận,
sáu dấu màu, khung camera 3×3 và nút thao tác ở cuối màn hình. Không nhận là
có Auto, quét ba mặt hoặc quét hai góc; các chế độ đó chưa có tại native.
Màn kiểm tra dùng màu thực, xoay 90° từng mặt, giữ viên tâm và xoay cả cờ
ô chưa chắc theo đúng ô, không suy diễn rằng khối đã hợp lệ chỉ từ tiến độ.
