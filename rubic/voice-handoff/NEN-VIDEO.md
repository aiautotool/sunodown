# Bộ nền video · 09/12/2026

Nhánh: `rubic/opt-20261209-0919-nen-video`. Nền: `2b8d19abb0b496a0b7725811370b494ab88003ec`.

- Trong màn video có mục **Nền video** với tám lựa chọn: Studio xanh, Cực quang, Lưới neon, Hoàng hôn, Hình học, Quỹ đạo, Mực tím và Đại dương. Bảy kiểu có họa tiết vector riêng, không tải ảnh ngoài. Giữ nền tối phía sau tiêu đề và khu vực nhận diện để không che màu của khối.
- Đổi nền giữ nguyên video, lời dẫn, góc và vị trí đang xem; lưu lựa chọn cho lần mở sau trên cùng trình duyệt. Màu của khối, lời thoại và công thức không đổi. Tệp được xuất với nền đang chọn.
- Nếu đổi nền sau khi đã bắt đầu xem, bỏ lượt ghi cũ để tệp không bị lẫn hai nền. Có nút **Phát từ đầu để lưu nền này** hoặc xuất trực tiếp như cũ.
- Dùng một canvas nền tái sử dụng, không dựng lại họa tiết mỗi khung. Kiểm thử Chromium: tám nền cho các pixel khác nhau, giữ vị trí; tệp xuất thủ công và tải sau khi xem đều giữ nền Hoàng hôn. Chưa thử Safari/iPhone thật.
