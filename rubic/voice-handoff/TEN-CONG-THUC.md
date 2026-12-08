# MC đọc tên công thức
Danh sách phát hành thử: 265 clip, 12 mẫu có tên, mỗi mẫu 3 lời giới thiệu và 1 câu ôn. Chỉ nhận dạng chuỗi ký hiệu khớp chính xác; không khẳng định người dùng đang ở một giai đoạn OLL/F2L chỉ từ chuỗi con. Tên tiếng Việt như “Tay phải bốn nhịp” là tên gợi nhớ của Rubi. Tên Sune và Anti-Sune đồng nhất với bài tập Rubic. Mỗi video thêm tối đa một đoạn nhắc ký hiệu và một câu ôn, không thêm bước xoay.

- Tay phải bốn nhịp: `R U R' U'`
- Tay trái bốn nhịp: `L' U' L U`
- Tay phải bốn nhịp đảo: `U R U' R'`
- Tay trái bốn nhịp đảo: `U' L' U L`
- Mở trước, tay phải, đóng: `F R U R' U' F'`
- Phải, nửa vòng, trả: `R U2 R'`
- Trái, nửa vòng, trả: `L' U2 L`
- Mở trước, tay phải đảo, đóng: `F U R U' R' F'`
- Cá vàng (Sune): `R U R' U R U2 R'`
- Cá vàng đối xứng (Anti-Sune): `R U2 R' U' R U' R'`
- Búa tạ: `R' F R F'`
- Trước, phải ngược, trả: `F R' F' R`

Giọng: Hải Đăng, VieNeu-TTS v3 Turbo. Khớp ID, lời và hash audio qua manifest; không dùng API. Để xuất danh sách từ chính mã đang dùng, chạy `node rubic/voice-catalog.mjs`.
