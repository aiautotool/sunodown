# Tải ngay sau lượt xem · 09/12/2026

Nhánh: `rubic/opt-20261209-0902-tai-video-sau-khi-xem`. Nền: `110aee7d3bdafff2f2f9dc627a7f71281c352f27`.

- Khi phát có giọng từ đầu ở tốc độ 1×, ghi ngay canvas đang xem và đầu ra giọng/nhạc vào file. Hết bài hiện nút lưu file đã ghi, không gọi bộ dựng offline. Tạm dừng rồi tiếp tục vẫn dùng cùng lượt ghi.
- Tắt loa chỉ ảnh hưởng việc nghe, không bỏ giọng trong file. Không gửi file hoặc dữ liệu khối ra dịch vụ. Chọn MP4 nếu bộ ghi của trình duyệt hỗ trợ, dùng WebM nếu không.
- Tua sang giữa, đổi tốc độ, thiếu bộ ghi hoặc giật khung quá lâu sẽ không đưa ra tệp thiếu cảnh. Nút Xuất video cũ vẫn có để dựng đủ bài; có thể phát lại từ giây 0 ở 1× để lưu khi xem. Hủy lượt ghi nếu bộ nhớ tệp vượt 72 MiB, không giới hạn bài xem.
- Kiểm thử thực tế: đi trọn một lượt 2×2, có tạm dừng và tắt loa; link xuất hiện không dùng bộ dựng offline, kiểm tra tệp có hình, có giọng và trọn thời lượng bằng ffprobe/ffmpeg. Safari/iPhone thật chưa xác nhận.

- Nhánh QA `rubic/opt-20261209-0908-tai-video-qa`: chọn chương và lấy khung ngay trong cùng lượt cập nhật để phép kiểm thử câu đố không phụ thuộc thời gian máy. Không cho đổi khung khi trình ghi đang chốt đoạn cuối.
