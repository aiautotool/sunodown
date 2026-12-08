# Rubic V4.1: giọng Hải Đăng (bản nháp)

265 đoạn MP3 tổng hợp tiếng Việt từ catalog `vi-rubi-001`. Bộ cũ được giữ nguyên ở các câu không sửa; câu đổi nội dung có hash mới. Model: [VieNeu-TTS v3 Turbo](https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo), preset **Hải Đăng** (nam, miền Bắc), ONNX CPU int8. Không dùng OpenAI API, không nhân bản giọng ChatGPT hay giọng của người dùng. Nguồn model và preset do dự án gắn Apache-2.0; repo nguồn [pnnbao97/VieNeu-TTS](https://github.com/pnnbao97/VieNeu-TTS). Không đóng gói model hoặc tài sản preset thô.

MP3 mono, 24 kHz, 64 kbps, mức âm mục tiêu -18 LUFS. Manifest có hash nguồn lời dẫn, hash MP3, thời lượng và trạng thái duyệt của mỗi đoạn. Kiểm tra kỹ các từ chỉ chiều và hướng trước khi chấp thuận, nhất là “ngược”, “theo”, “bên trái”, “bên phải”, và “nửa vòng”. Kiểm tra tự động không thay thế duyệt nghe. Bộ này không tự bật thuyết minh hay triển khai production.

Để tái tạo: dùng `vieneu==3.8.7`, FFmpeg/ffprobe và CPU hỗ trợ VNNI cho int8. Chạy `python3 render.py --catalog /duong-dan/catalog.json --out drafts`. Lần đầu cần tải model công khai; quá trình đọc trên máy không gọi dịch vụ TTS.
