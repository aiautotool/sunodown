# WebM tải ngay có thanh tua · 09/12/2026

Nhánh: `rubic/opt-20261209-1018-webm-tua-ngay`. Nền: `921f59b0b072f7ba0c6542a0b0f4188584896564`. Bản thử riêng trước đó ở nhánh `rubic/opt-20261209-0918-webm-co-thoi-luong`.

- Trước đó, Chromium ghi được WebM tải ngay nhưng file không có trường thời lượng, và trình phát có thể khó tua. Bây giờ khi hoàn tất lượt xem, đóng gói lại gói ảnh/tiếng đã mã hóa để ghi thời lượng và vị trí tua. Không dựng thêm khung ảnh, không giải mã rồi mã hóa lại.
- Đợi ghi xong mới tải thư viện đi kèm để không làm giật lượt xem; chỉ áp dụng cho WebM không quá 24 MiB và thời gian xử lý tối đa 1,45 giây. Nếu vượt giới hạn hoặc không tương thích, vẫn hiện file gốc như trước; không bỏ file. MP4 đi theo đường cũ.
- Thử bằng WebM 3×3 đã ghi trên Chromium: từ không có duration sang 33,003 giây. Sao chép 656 gói VP9 và 550 gói Opus, SHA-256 từng luồng bằng nhau. Thử xong trong 125 ms ở Node với file khoảng 4,14 MB, đây không phải cam kết thời gian trên điện thoại.
- Kiểm tra giao diện Chromium: tắt loa vẫn thu lời, kết thúc tự có file, file đồng bộ, giữ nền đã chọn, có thời lượng và truy cập được một cụm khung hình sau đầu file. Chưa thử iPhone/Safari.

- Nhánh ổn định `rubic/opt-20261209-1026-webm-index-sau-khi-ghi`: dời import sang sau khi ghi xong. Trên máy thử, tải thư viện lúc đang phát làm khung bị gián đoạn; sau bản sửa không có tác vụ thêm trong lượt xem.
