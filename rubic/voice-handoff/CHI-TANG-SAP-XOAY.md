# Chỉ tầng sắp xoay · 09/12/2026 05:18 ICT

Nhánh: `rubic/opt-20261209-0518-chi-tang-sap-xoay`. Nền: `1d7945919c7f77ee269cfe608546430f7dd9a2ab`.

- Trước: video chỉ ghi tên mặt và ký hiệu. Bây giờ, khi góc nhìn đứng yên và Rubi đang đọc, đường viền màu theo kịch bản chỉ đúng tầng trên khối thật. Viền biến mất ngay khi tầng chuyển động. Trong lúc máy quay đổi góc, không hiện viền; “xoay cả khối” vẫn khác “xoay tầng”.
- Áp dụng cho **Học theo hình**, ở bản xem và bản tải. Không pha màu lên mặt sticker, không ghi hình lại; chỉ vẽ thêm đường viền ở mép và khe của tầng. Các âm MP3, timeline, công thức và đường **Giải nhanh** giữ nguyên.
- `node rubic/check.mjs`: đối chiếu đủ các mặt, nấc 90°/180°, hai chiều và cả toán hình học cho nước xoay hai lớp; xác nhận điểm chuẩn bị không làm tăng số bước và không nháy viền lên lúc đổi camera. Bài mẫu: chương cá vàng, viền tầng L ở bước 6/13, tắt khi bắt đầu xoay.
- Giới hạn: đây là dấu chỉ trực quan, chưa phải bài kiểm tra hiệu quả ghi nhớ trên học sinh; chưa thử Safari/iPhone thật.
