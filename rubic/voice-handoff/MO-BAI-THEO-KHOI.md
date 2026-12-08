# Mở bài theo đúng trạng thái khối · 09/12/2026 06:18 ICT

Nhánh: `rubic/opt-20261209-0618-mo-bai-theo-khoi`. Nền: `f399ba9a85c4190ba4fd876f8c1a08a2c42662fb`.

- Ở **Khám phá hình**, mở ngay tại mốc đầu tiên đang cần làm trên khối đã kiểm tra, bỏ câu chào chung chung. Mười lời dẫn: dấu cộng trắng, góc trắng, cạnh tầng giữa, chấm/chữ L/vạch vàng, chuẩn bị cá vàng, Sune, Anti-Sune, và đổi chỗ tầng cuối. Ở vạch vàng, video mở đúng mặt vàng và khoanh hai cạnh đối diện ở giây 0, thay vì mở theo góc mặt trắng.
- **Luyện cùng Rubi** và **Thử thách 3 giây** giữ mục tiêu riêng; không đọc đáp án ở câu mở của chế độ thử thách. Đổi cách kể không thay đường giải. Các mốc tiếp theo vẫn đọc tên công thức.
- Thêm 10 MP3 Hải Đăng VieNeu-TTS cục bộ; ngân hàng lên 300. Không dùng dịch vụ giọng bên ngoài, không thay giọng cũ. Dùng `vieneu/render_offline.py` với model đã cache để chặn socket ở mức hệ điều hành và kiểm tra trước khi tải model. Không thay trạng thái phê duyệt của manifest.
- Kiểm tra: 258 khối 3×3 hợp lệ; đối chiếu mốc bắt đầu, mặt được đưa ra ở khung đầu và không đổi trạng thái ở cảnh mở. Kiểm thử người dùng vào từ bảng màu, nghe đúng MP3 vạch vàng, đổi đủ ba cách kể, không cần gọi giải nhanh. Chưa thử Safari/iPhone thật.
