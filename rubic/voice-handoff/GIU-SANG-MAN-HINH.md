# Giữ màn hình sáng trong Rubic

Mặc định bật cho toàn Rubic khi trang hiển thị, kể cả lúc video đang tạm dừng, chờ xoay khối thật, đang quét hoặc luyện. Tắt trong **Thành tích → Màn hình → Giữ màn hình sáng**. Rubic nhớ lựa chọn trên thiết bị. Khi rời trang hoặc sang ứng dụng/tab khác, trả lại quyền cho hệ điều hành; khi quay về sẽ xin lại.

Dùng Screen Wake Lock API của trình duyệt. Không phát video ẩn, không đổi khóa màn hình toàn hệ thống, không chạy ngầm. Nếu trình duyệt không hỗ trợ, hệ thống từ chối hoặc hủy vì pin, mục Màn hình hiển thị trạng thái thay vì hứa giữ sáng; thao tác tiếp theo hoặc quay lại trang sẽ thử lại (không lặp liên tục). Tham chiếu: https://webkit.org/blog/16574/webkit-features-in-safari-18-4/ và https://developer.chrome.com/docs/capabilities/web-apis/wake-lock.

Kiểm thử trạng thái: mặc định bật, chỉ một khóa, trả khi ẩn, xin lại khi trở lại, tắt và lưu lựa chọn, hủy cả yêu cầu đang chờ sau khi người dùng tắt, trình duyệt không hỗ trợ hoặc từ chối. Chromium chạy các đường chính từ Trang chủ. Không thay thế kiểm thử iPhone thật.
