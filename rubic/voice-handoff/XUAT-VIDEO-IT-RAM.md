# Xuất bài dài: trộn âm theo từng giây

## Thay đổi
- Trước đây trình xuất WebCodecs giữ một bản PCM mono 48 kHz cho toàn bộ bài, rồi mới chia đi mã hóa. Bài 99,13 giây cần khoảng 18,15 MiB chỉ cho bản trộn này.
- Giờ trình xuất trộn một giây mỗi lần, dùng cùng mốc mẫu tuyệt đối cho lời đọc, nhạc lặp và thời gian khung hình. Một khoảng làm nóng 256 mẫu giúp bộ đổi tần số ổn định trước khi lấy đoạn cần xuất.
- Lần render một giây cần nhiều nhất 48.256 mẫu (khoảng 189 KiB). Có thêm một bản cắt 48.000 mẫu ở các giây sau; không còn bố trí bộ đệm PCM theo độ dài video. Không tuyên bố RAM toàn trình duyệt giảm theo cùng tỉ lệ: bộ đệm video, dữ liệu đã mã hóa, các đoạn giọng nguồn và nhạc nguồn vẫn tồn tại.
- Giữ nguyên 720×1280, 24fps, âm lượng, lập lại nhạc và đường dự phòng MediaRecorder cho trình duyệt thiếu WebCodecs. Không đổi bài giải, giọng đọc hay thời lượng cảnh.

## Kiểm tra
- Bộ kiểm thử Chromium so với bản trộn một lần cho các luồng 22,05/44,1/48 kHz, có cả tiếng và nhạc vòng lặp. Nó bắt các lỗi âm thanh lệch mốc hoặc thay đổi đáng kể ở điểm nối.
- Luồng xuất thật theo dõi kích thước OfflineAudioContext và đọc giới hạn cuối của hai luồng từ file video tải về. QA giữ nguyên bước giải thật 3×3, tua Cá vàng và lời đọc phát qua miền đã triển khai.
- Chưa có phép đo RAM hệ thống hoặc kiểm thử Safari/điện thoại vật lý. Bộ đệm đầu ra video vẫn tăng theo độ dài bài.
