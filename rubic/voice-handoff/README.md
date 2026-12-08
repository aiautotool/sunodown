# Bàn giao thu giọng Rubic V4.1
Nguồn: aiautotool/sunodown, rubic-v4.1, fca79fd0e30180950c14b7eee857affeaa3b9e0b. Bank: vi-rubi-001. Gói này không có giọng thu.

1. Sao chép `thu-thu-8-cau.txt` vào phiên ChatGPT có nút Đọc to. Chọn một giọng duy nhất. Kiểm tra câu trả lời giữ nguyên chữ, rồi dùng Đọc to và lưu bản thu nếu thiết bị cho phép lưu âm thanh. Không cần thu đủ 229 câu để thử giọng.
2. Có bản thu thì đưa lại cho Dot để cắt; không bắt buộc tự điền mốc. Nếu kỹ thuật viên cắt, điền start_s/end_s theo giây vào `moc-cat-8-cau.tsv`. Dùng Python 3, FFmpeg và ffprobe: `python3 tach_giong.py audio.mp4 moc-cat-8-cau.tsv pilot-drafts`. Có mẫu 229 ID để làm tiếp theo lô.
3. Từng MP3 mang đúng ID cho V4.1. Nghe đối chiếu nguyên văn, nhất là “theo”, “ngược”, “nửa vòng”. Đừng phê duyệt manifest hoặc thay âm thanh production nếu chưa soát đủ. Hãy giữ các cụm câu nguyên vẹn, không cắt theo từ.
