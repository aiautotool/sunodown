# API SPEC — SUBMIT TRANSFER TRANSACTION
## 1. Thông tin API
- Method: POST
- Endpoint: `/api/v1/transfer/submit`
## 2. Request Header
| Field | Type | Required | Description |
|---|---|---|---|
| Authorization | String | Yes | Bearer access token hợp lệ |
| X-Request-ID | String | Yes | UUID v4, định danh request |
| Content-Type | String | Yes | application/json |
| X-Channel | String | Yes | MOBILE, WEB hoặc ATM |
| X-Device-ID | String | No | Định danh thiết bị |
| Accept-Language | String | No | Ngôn ngữ phản hồi |
## 3. Request Body
| Field | Type | Required | Description |
|---|---|---|---|
| sourceAccount | String | Yes | Số tài khoản nguồn, từ 10 đến 16 chữ số |
| destinationAccount | String | Yes | Số tài khoản nhận, từ 10 đến 16 chữ số |
| bankCode | String | Yes | Mã ngân hàng gồm đúng 6 chữ số |
| amount | Integer | Yes | Số tiền từ 10.000 đến 500.000.000 VND, bao gồm hai giá trị biên |
| currency | String | Yes | Chỉ chấp nhận VND |
| transferType | String | Yes | INTERNAL hoặc INTERBANK |
| description | String | No | Nội dung chuyển tiền, tối đa 140 ký tự |
| beneficiaryName | String | No | Tên người thụ hưởng |
| saveBeneficiary | Boolean | No | Lưu người thụ hưởng |
Tất cả trường Required trong request body không được null.
## 4. Response Header
| Field | Type | Required | Description |
|---|---|---|---|
| Content-Type | String | Yes | application/json |
| X-Request-ID | String | Yes | Trùng với X-Request-ID của request |
| X-Trace-ID | String | Yes | UUID v4 dùng để truy vết |
| X-Processing-Time | Integer | No | Thời gian xử lý |
## 5. Success Response Body
HTTP Status: 201 Created.
| Field | Type | Required | Description |
|---|---|---|---|
| code | String | Yes | Giá trị SUCCESS |
| message | String | Yes | Thông báo thành công, không rỗng |
| transactionId | String | Yes | UUID v4 do hệ thống tự sinh |
| status | String | Yes | Giá trị PENDING |
| amount | Integer | Yes | Bằng số tiền trong request |
| fee | Integer | Yes | Từ 0 đến 50.000 VND |
| totalAmount | Integer | Yes | Bằng amount + fee |
| currency | String | Yes | VND |
| createdAt | String | Yes | Thời gian tạo giao dịch theo ISO 8601 UTC |
| expiredAt | String | Yes | Bằng createdAt + 300 giây |
| transactionReference | String | No | Mã tham chiếu giao dịch |
Tất cả trường Required trong success response không được null.
## 6. Business Rules
BR01. Tài khoản nguồn phải tồn tại, thuộc sở hữu của người dùng đang đăng nhập và có trạng thái ACTIVE.
BR02. Tài khoản nhận phải tồn tại và có trạng thái ACTIVE.
BR03. Tài khoản nguồn và tài khoản nhận không được giống nhau.
BR04. Số tiền chuyển phải là số nguyên, tối thiểu 10.000 VND và tối đa 500.000.000 VND.
BR05. Nếu transferType = INTERNAL thì phí chuyển tiền bằng 0 VND.
BR06. Nếu transferType = INTERBANK và amount dưới 500.000 VND thì phí bằng 3.000 VND.
BR07. Nếu transferType = INTERBANK và amount từ 500.000 VND trở lên thì phí bằng 5.000 VND.
BR08. Số dư khả dụng của tài khoản nguồn phải lớn hơn hoặc bằng amount + fee.
BR09. Hạn mức chuyển tiền trong ngày là 1.000.000.000 VND. Tổng số tiền giao dịch thành công trong ngày cộng với amount không được vượt quá hạn mức.
BR10. Khi tất cả điều kiện hợp lệ, hệ thống tự sinh transactionId theo chuẩn UUID v4.
BR11. transactionId phải duy nhất trong database, có 36 ký tự, đúng định dạng UUID v4 và không được trùng giữa các giao dịch khác nhau.
BR12. Nếu gửi lại cùng X-Request-ID, cùng người dùng và cùng request body, hệ thống trả lại transactionId và response của giao dịch đã tạo, với HTTP 201. Không tạo thêm giao dịch.
BR13. Nếu gửi lại cùng X-Request-ID và cùng người dùng nhưng request body khác nhau, hệ thống từ chối request với HTTP 409.
BR14. Nếu nhiều request giống nhau có cùng X-Request-ID được gửi đồng thời, hệ thống chỉ được tạo một bản ghi giao dịch.
BR15. Giao dịch được lưu với trạng thái PENDING.
BR16. Submit thành công không làm thay đổi số dư tài khoản nguồn hoặc tài khoản nhận.
BR17. Giao dịch hết hạn sau 300 giây kể từ thời điểm tạo. Khi đến thời điểm expiredAt, giao dịch không còn được phép xác nhận và chuyển sang EXPIRED.
BR18. Nếu lưu giao dịch thất bại, hệ thống phải rollback, không để lại bản ghi giao dịch không hoàn chỉnh.
BR19. Chỉ trả về HTTP 201 sau khi giao dịch đã được lưu thành công.
## 7. Error Response
| HTTP Status | Error Code | Condition |
|---|---|---|
| 400 | INVALID_REQUEST | Thiếu trường bắt buộc, sai kiểu hoặc sai định dạng dữ liệu |
| 400 | INVALID_AMOUNT | Số tiền ngoài giới hạn |
| 401 | UNAUTHORIZED | Token thiếu, sai hoặc hết hạn |
| 409 | DUPLICATE_REQUEST | Trùng X-Request-ID nhưng khác request body |
Error response phải chứa code và message có kiểu String, không null, không rỗng.
