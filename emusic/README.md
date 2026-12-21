# eMusic — học tiếng Trung qua bài hát

Flutter shared source cho Web, iOS, Android. Dự án độc lập trong SunoDown, Worker **emusic-learning**, domain được chọn **emusic.aiautotool.com**. Phiên bản 0.1.1 (MVP thử nghiệm, không phải toàn bộ BRD).

## Chạy
Cài Flutter 3.35.7, Node 22; vào emusic rồi chạy:
```sh
bash scripts/bootstrap.sh
flutter analyze --no-fatal-warnings --no-fatal-infos
flutter test
node --test backend/worker.test.mjs
flutter build web --release
```
Bootstrap tải font Noto Sans và Noto Sans SC (SIL OFL, kèm giấy phép) từ Google Fonts chính thức để đảm bảo chữ Hán/Pinyin trên cả ba nền tảng. Bootstrap tạo các target android/ios/web trên cùng source, không clone app riêng. Test điện thoại thật cần SDK Android/Xcode. Android QA: flutter build apk --debug. iOS QA với Mac: flutter build ios --simulator --debug. AAB/IPA phát hành cần ký và tài khoản store; không tự phát hành.

Worker isolated config: backend/wrangler.jsonc. CI emusic.yml chỉ chạy trên feature/emusic-v1 khi code emusic/workflow thay đổi. Token Cloudflare lấy từ GitHub secrets sẵn có, cần quyền Workers Scripts, D1 và custom domain zone. Script provision chỉ tạo/tái sử dụng emusic-learning-db, không đụng DB các ứng dụng khác. Nếu thiếu D1 thì AI bị tắt an toàn; demo vẫn học được. Không commit secrets, không tự tải media YouTube.

## Demo video có sẵn
- Bài **春晓 — Xuân hiểu**: https://emusic.aiautotool.com/?demo=spring-dawn
- Video chính thức của TingTing Sing: https://www.youtube.com/watch?v=PNUYlC6MuxI
- Lời thơ của Mạnh Hạo Nhiên (đời Đường), bản dịch và bài giải thích tiếng Việt do eMusic soạn; không sao chép bản ghi âm. YouTube nhúng trực tiếp. Chưa có timestamp đo thực tế, điều hướng từng câu thủ công.
- Mở trực tiếp trên trang chủ hoặc dùng nút điền sẵn link, tên và lời ở trang nhập để thử tạo bài mới bằng AI. Bản học có sẵn không tốn lượt AI.

## Hiện có
- Bài mẫu Mandarin tự soạn, nhập URL và lời được phép (TXT/LRC/SRT/VTT dạng dán text), phân tích AI theo lô nhỏ; nguồn/timing không được AI sửa.
- YouTube IFrame player, điều hướng theo câu/timestamp, Pinyin, nghĩa, từ vựng, ngữ pháp, câu ví dụ, hỏi AI theo câu.
- TTS Mandarin trên thiết bị hỗ trợ, flashcard, quiz và lịch ôn theo kết quả tự đánh giá.
- Tiến độ và bài riêng lưu cục bộ SharedPreferences (không phải vault mã hóa/đồng bộ tài khoản). Xóa dữ liệu qua Settings.
- Worker AI có giới hạn input, xác nhận quyền, xác thực cấu trúc, quota D1/IP/global, xóa quota cũ.

## Chưa có / cần nghiệm thu
Chưa có OAuth, tài khoản/cloud sync, queue bền vững, thu mic và chấm nói, kho lời có giấy phép, HSK chuẩn hóa, chuyển giản/phồn, upload tệp, editor timing, thanh toán, quản trị, bản app store. AI phân tích có thể sai; cần bộ đánh giá Mandarin. Chưa nghiệm thu tính năng YouTube trên thiết bị thật (lưu ý Referer/153). Không tải âm thanh/video/phụ đề YouTube bất kỳ. Người dùng chỉ cung cấp lời được phép; quyền người dùng phải bao gồm phân tích AI và lưu riêng. Không lưu lời ở backend D1; AI request gửi Cloudflare để xử lý, không công khai. Local storage không lưu bí mật. Worker mới riêng và không thay đổi deployment SunoDown.
