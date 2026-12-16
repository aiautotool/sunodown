# BRD – API GET ACCOUNT LIST

**BUSINESS REQUIREMENTS DOCUMENT**

| Thông tin | Nội dung |
|---|---|
| Mã tài liệu | BRD-ACC-001 |
| Tên nghiệp vụ | Truy vấn danh sách tài khoản khách hàng |
| Hệ thống | Digital Banking Simulator |
| Phiên bản | 1.0.0 |
| Ngày tạo | 14/12/2026 |
| Môi trường | Mock / SIT / UAT |
| Đối tượng | BA, Developer, QC, Tester |
| Trạng thái | Tài liệu nghiệp vụ giả lập |

## 1. Mục đích nghiệp vụ

API cung cấp danh sách tài khoản ngân hàng thuộc quyền quản lý của khách hàng, phục vụ chức năng quản lý tài khoản trên Mobile Banking, Internet Banking và hệ thống chăm sóc khách hàng.

Hệ thống phải hỗ trợ truy vấn, lọc, tìm kiếm, sắp xếp và phân trang danh sách tài khoản.

Thông tin tài khoản trả về phải phù hợp với trạng thái tài khoản, quyền truy cập của người dùng và các quy định nghiệp vụ tương ứng.

## 2. Phạm vi chức năng

### 2.1. Trong phạm vi

- Lấy danh sách tài khoản theo mã khách hàng CIF.
- Lọc theo loại tài khoản.
- Lọc theo trạng thái tài khoản.
- Lọc theo loại tiền tệ.
- Tìm kiếm theo số tài khoản hoặc tên tài khoản.
- Lọc theo khoảng số dư.
- Lọc theo ngày mở tài khoản.
- Sắp xếp kết quả.
- Phân trang dữ liệu.
- Kiểm tra quyền truy cập.
- Che số tài khoản.
- Tính toán số dư khả dụng.
- Xử lý tài khoản đồng sở hữu.
- Xử lý lỗi từ hệ thống Core Banking.

### 2.2. Ngoài phạm vi

- Mở tài khoản mới.
- Đóng tài khoản.
- Chuyển tiền.
- Cập nhật thông tin tài khoản.
- Thay đổi trạng thái tài khoản.
- Truy vấn lịch sử giao dịch.

## 3. Đối tượng sử dụng

| Vai trò | Mã quyền | Phạm vi truy cập |
|---|---|---|
| Khách hàng | CUSTOMER | Tài khoản của chính mình và tài khoản đồng sở hữu được cấp quyền |
| Giao dịch viên | TELLER | Khách hàng thuộc chi nhánh quản lý |
| Quản trị viên | ADMIN | Toàn bộ khách hàng |
| Kiểm toán viên | AUDITOR | Toàn bộ khách hàng, dữ liệu được che |

Tất cả vai trò phải có quyền `ACCOUNT_READ` để sử dụng API.

## 4. Thông tin API

| Thuộc tính | Giá trị |
|---|---|
| API Name | Get Account List |
| API ID | API-ACC-001 |
| HTTP Method | POST |
| Endpoint | /api/v1/accounts/list |
| Content-Type | application/json |
| Accept | application/json |
| Authentication | Bearer Token |
| Encoding | UTF-8 |
| Timeout | 10 giây |
| Idempotent | Yes |
| API Version | v1 |

API sử dụng POST để hỗ trợ nhiều điều kiện lọc trong request body. API chỉ đọc dữ liệu, không làm thay đổi trạng thái tài khoản.

## 5. Request Header

| STT | Field | Kiểu | Bắt buộc | Mô tả |
|---|---|---|---|---|
| 1 | Authorization | String | Yes | Bearer access token |
| 2 | Content-Type | String | Yes | application/json |
| 3 | X-Request-ID | UUID | Yes | Mã định danh request |
| 4 | X-Channel | String | Yes | Kênh thực hiện |
| 5 | X-Language | String | No | Ngôn ngữ thông báo |
| 6 | X-Device-ID | String | Điều kiện | Mã thiết bị |

### 5.1. Giá trị hợp lệ

X-Channel:

- MOBILE
- WEB
- BRANCH
- INTERNAL

X-Language:

- vi
- en

Mặc định X-Language = vi nếu không truyền.

X-Device-ID bắt buộc khi X-Channel = MOBILE, độ dài từ 8 đến 128 ký tự ASCII chữ, số, dấu gạch ngang hoặc gạch dưới.

CUSTOMER chỉ được sử dụng MOBILE hoặc WEB. TELLER chỉ được sử dụng BRANCH. ADMIN và AUDITOR sử dụng INTERNAL.

## 6. Request Body

| STT | Field | Data type | Bắt buộc | Ràng buộc / mặc định |
|---|---|---|---|---|
| 1 | customerId | String | Yes | 10 chữ số ASCII |
| 2 | accountTypes | Array of String | No | Tối đa 5 phần tử |
| 3 | statuses | Array of String | No | Tối đa 6 phần tử |
| 4 | currencies | Array of String | No | Tối đa 5 phần tử |
| 5 | keyword | String | No | 2–50 ký tự sau trim |
| 6 | minBalance | Decimal | No | 0 đến 999999999999.99 |
| 7 | maxBalance | Decimal | No | 0 đến 999999999999.99 |
| 8 | openedFrom | Date String | No | yyyy-MM-dd |
| 9 | openedTo | Date String | No | yyyy-MM-dd |
| 10 | includeClosed | Boolean | No | false |
| 11 | includeJoint | Boolean | No | true |
| 12 | includeBalance | Boolean | No | true |
| 13 | maskAccountNumber | Boolean | No | true |
| 14 | page | Integer | No | 1–10000, mặc định 1 |
| 15 | pageSize | Integer | No | 1–100, mặc định 20 |
| 16 | sortBy | String | No | openedDate |
| 17 | sortDirection | String | No | DESC |

### 6.1. Request mẫu

```json
{
  "customerId": "0000000001",
  "accountTypes": ["CURRENT", "SAVINGS"],
  "statuses": ["ACTIVE", "DORMANT"],
  "currencies": ["VND"],
  "keyword": "THANH TOAN",
  "minBalance": 100000,
  "maxBalance": 50000000,
  "openedFrom": "2020-01-01",
  "openedTo": "2026-12-14",
  "includeClosed": false,
  "includeJoint": true,
  "includeBalance": true,
  "maskAccountNumber": true,
  "page": 1,
  "pageSize": 20,
  "sortBy": "balance",
  "sortDirection": "DESC"
}
```

## 7. Danh mục giá trị nghiệp vụ

### 7.1. Loại tài khoản

| Code | Tên tài khoản |
|---|---|
| CURRENT | Tài khoản thanh toán |
| SAVINGS | Tài khoản tiết kiệm |
| TERM_DEPOSIT | Tiền gửi có kỳ hạn |
| CREDIT | Tài khoản tín dụng |
| LOAN | Tài khoản khoản vay |

### 7.2. Trạng thái tài khoản

| Code | Mô tả |
|---|---|
| ACTIVE | Đang hoạt động |
| INACTIVE | Chưa kích hoạt |
| DORMANT | Không hoạt động trong thời gian dài |
| BLOCKED | Bị khóa giao dịch |
| FROZEN | Bị phong tỏa |
| CLOSED | Đã đóng |

### 7.3. Loại tiền tệ

| Code | Số chữ số thập phân |
|---|---:|
| VND | 0 |
| USD | 2 |
| EUR | 2 |
| JPY | 0 |
| GBP | 2 |

### 7.4. Trường sắp xếp

| Giá trị | Mô tả |
|---|---|
| openedDate | Ngày mở tài khoản |
| balance | Số dư hiện tại |
| availableBalance | Số dư khả dụng |
| accountNumber | Số tài khoản |
| accountName | Tên tài khoản |

sortDirection chỉ chấp nhận ASC hoặc DESC.

## 8. Luồng xử lý nghiệp vụ

1. Client gửi request đến API Gateway.
2. Hệ thống xác thực access token.
3. Kiểm tra quyền ACCOUNT_READ.
4. Kiểm tra header bắt buộc.
5. Kiểm tra cấu trúc JSON và kiểu dữ liệu.
6. Kiểm tra các trường bắt buộc.
7. Kiểm tra điều kiện nghiệp vụ liên trường.
8. Kiểm tra phạm vi truy cập khách hàng.
9. Kiểm tra khách hàng tồn tại.
10. Truy vấn danh sách tài khoản từ Core Banking.
11. Loại bỏ tài khoản không thuộc quyền quản lý.
12. Áp dụng điều kiện lọc.
13. Tính toán số dư khả dụng.
14. Sắp xếp dữ liệu.
15. Tính tổng số bản ghi.
16. Phân trang.
17. Che thông tin theo quyền.
18. Ghi audit log.
19. Trả response cho client.

## 9. Business Rules

### 9.1. Quy tắc kiểm tra dữ liệu

| Rule ID | Quy tắc nghiệp vụ |
|---|---|
| BR-001 | customerId bắt buộc và không được null hoặc rỗng. |
| BR-002 | customerId phải chứa đúng 10 chữ số ASCII. |
| BR-003 | customerId là string, phải giữ nguyên số 0 ở đầu. |
| BR-004 | Field optional không truyền sẽ sử dụng mặc định hoặc không áp dụng bộ lọc. |
| BR-005 | Field được truyền với giá trị null không hợp lệ. |
| BR-006 | Array rỗng không áp dụng điều kiện lọc. |
| BR-007 | Array không được chứa phần tử trùng lặp. |
| BR-008 | Giá trị enum phân biệt chữ hoa, chữ thường. |
| BR-009 | Không chấp nhận field ngoài danh sách được định nghĩa. |
| BR-010 | Không tự động chuyển string thành number hoặc boolean. |
| BR-011 | Số thập phân chỉ được có tối đa hai chữ số sau dấu chấm. |
| BR-012 | JSON có key trùng lặp không hợp lệ. |

### 9.2. Quy tắc lọc tài khoản

| Rule ID | Quy tắc nghiệp vụ |
|---|---|
| BR-013 | Mặc định không trả về tài khoản CLOSED. |
| BR-014 | Chỉ trả tài khoản CLOSED khi includeClosed = true. |
| BR-015 | Nếu statuses chứa CLOSED nhưng includeClosed = false, trả lỗi nghiệp vụ. |
| BR-016 | Nếu includeJoint = false, loại bỏ tài khoản đồng sở hữu. |
| BR-017 | Nếu includeJoint = true, chỉ trả tài khoản đồng sở hữu mà khách hàng có quyền truy cập. |
| BR-018 | Các phần tử trong cùng một bộ lọc được kết hợp theo OR. |
| BR-019 | Các bộ lọc khác nhau được kết hợp theo AND. |
| BR-020 | keyword tìm kiếm theo số tài khoản đầy đủ hoặc tên tài khoản. |
| BR-021 | Tìm kiếm tên không phân biệt hoa thường và dấu tiếng Việt; chuẩn hóa đ thành d. |
| BR-022 | keyword phải được trim trước khi kiểm tra độ dài. |
| BR-023 | Không tìm thấy tài khoản phù hợp phải trả HTTP 200 với accounts rỗng. |
| BR-024 | Không được trả trùng tài khoản theo accountId. |

Ví dụ:

accountTypes = CURRENT, SAVINGS và statuses = ACTIVE nghĩa là lấy tài khoản thanh toán hoặc tiết kiệm, đồng thời phải có trạng thái ACTIVE.

### 9.3. Quy tắc số dư

| Rule ID | Quy tắc nghiệp vụ |
|---|---|
| BR-025 | minBalance không được lớn hơn maxBalance. |
| BR-026 | Khoảng số dư bao gồm cả hai giá trị biên. |
| BR-027 | Nếu chỉ truyền minBalance thì không giới hạn số dư tối đa. |
| BR-028 | Nếu chỉ truyền maxBalance thì không giới hạn số dư tối thiểu. |
| BR-029 | Nếu lọc theo số dư, currencies phải chứa đúng một loại tiền. |
| BR-030 | Với VND hoặc JPY, giá trị lọc số dư phải là số nguyên. |
| BR-031 | includeBalance = false thì không được lọc hoặc sắp xếp theo số dư. |
| BR-032 | Không quy đổi số dư giữa các loại tiền tệ. |
| BR-033 | Sắp xếp theo balance hoặc availableBalance yêu cầu đúng một currency. |

Công thức số dư khả dụng đối với tài khoản CURRENT, SAVINGS và TERM_DEPOSIT:

availableBalance = MAX(0, balance - holdAmount - minimumBalance)

Đối với CREDIT:

availableBalance = MAX(0, creditLimit - balance - holdAmount)

Đối với LOAN:

availableBalance = 0

Nếu trạng thái khác ACTIVE, availableBalance luôn bằng 0.

balance là số dư sổ sách đối với tài khoản tiền gửi, dư nợ hiện tại đối với CREDIT và LOAN.

### 9.4. Quy tắc ngày tháng

| Rule ID | Quy tắc nghiệp vụ |
|---|---|
| BR-034 | Ngày phải đúng định dạng yyyy-MM-dd. |
| BR-035 | Ngày phải tồn tại trên lịch thực tế. |
| BR-036 | openedFrom không lớn hơn openedTo. |
| BR-037 | Ngày lọc không được lớn hơn ngày hệ thống. |
| BR-038 | openedFrom và openedTo được tính bao gồm cả ngày biên. |
| BR-039 | Chỉ truyền một đầu khoảng ngày vẫn được chấp nhận. |
| BR-040 | Sử dụng múi giờ Asia/Ho_Chi_Minh. |

### 9.5. Quy tắc phân quyền

| Rule ID | Quy tắc nghiệp vụ |
|---|---|
| BR-041 | Token hết hạn trả HTTP 401. |
| BR-042 | CUSTOMER không được truy vấn CIF của người khác. |
| BR-043 | TELLER chỉ được truy vấn khách hàng thuộc chi nhánh được cấp quyền. |
| BR-044 | ADMIN được truy vấn toàn bộ khách hàng. |
| BR-045 | AUDITOR luôn nhận dữ liệu đã che. |
| BR-046 | maskAccountNumber = false yêu cầu quyền ACCOUNT_UNMASK, trừ AUDITOR vẫn luôn bị che. |
| BR-047 | Kiểm tra phạm vi truy cập trước khi thông báo khách hàng không tồn tại. |
| BR-048 | Dữ liệu tài khoản không được ghi đầy đủ vào application log. |
| BR-049 | Không được trả token, thông tin định danh cá nhân hoặc dữ liệu ngoài phạm vi. |

### 9.6. Quy tắc phân trang và sắp xếp

| Rule ID | Quy tắc nghiệp vụ |
|---|---|
| BR-050 | page bắt đầu từ 1. |
| BR-051 | pageSize tối đa 100. |
| BR-052 | Tổng bản ghi được tính sau khi phân quyền và lọc, trước khi phân trang. |
| BR-053 | Nếu page vượt tổng số trang, trả danh sách rỗng và HTTP 200. |
| BR-054 | Sắp xếp trước khi phân trang. |
| BR-055 | Nếu giá trị sortBy bằng nhau, sắp xếp phụ theo accountId ASC. |
| BR-056 | Mặc định sắp xếp openedDate DESC. |
| BR-057 | Sắp xếp accountNumber theo số tài khoản gốc, không theo giá trị đã che. |
| BR-058 | accountName được chuẩn hóa giống quy tắc tìm kiếm trước khi sắp xếp. |

## 10. Response Body

### 10.1. Response tổng thể

| Field | Kiểu | Bắt buộc | Mô tả |
|---|---|---|---|
| requestId | String | Yes | Mã request |
| code | String | Yes | Mã kết quả |
| message | String | Yes | Thông báo |
| timestamp | DateTime | Yes | Thời điểm phản hồi |
| data | Object | Yes | Dữ liệu kết quả thành công |
| data.customerId | String | Yes | CIF khách hàng |
| data.accounts | Array | Yes | Danh sách tài khoản |
| data.pagination | Object | Yes | Thông tin phân trang |

### 10.2. Cấu trúc Account Object

| Field | Kiểu | Mô tả |
|---|---|---|
| accountId | String | Mã tài khoản nội bộ duy nhất |
| accountNumber | String | Số tài khoản, 12 chữ số hoặc đã che |
| accountName | String | Tên tài khoản |
| accountType | String | Loại tài khoản |
| status | String | Trạng thái |
| currency | String | Loại tiền |
| balance | Decimal | Số dư hiện tại |
| availableBalance | Decimal | Số dư khả dụng |
| holdAmount | Decimal | Số tiền phong tỏa |
| minimumBalance | Decimal | Số dư tối thiểu |
| creditLimit | Decimal | Hạn mức tín dụng |
| openedDate | Date | Ngày mở tài khoản |
| closedDate | Date/null | Ngày đóng tài khoản |
| maturityDate | Date/null | Ngày đáo hạn |
| interestRate | Decimal/null | Lãi suất %/năm |
| branchCode | String | Mã chi nhánh |
| isJointAccount | Boolean | Tài khoản đồng sở hữu |
| canDebit | Boolean | Được phép ghi nợ |
| canCredit | Boolean | Được phép ghi có |

Tất cả field phải xuất hiện trong response, ngoại trừ sáu trường số dư và hạn mức được loại bỏ khi includeBalance = false.

### 10.3. Quy tắc response

| Rule ID | Mô tả |
|---|---|
| BR-059 | Che tám chữ số đầu của accountNumber, giữ bốn số cuối. |
| BR-060 | closedDate khác null khi status = CLOSED, các trạng thái khác trả null. |
| BR-061 | maturityDate bắt buộc khác null với TERM_DEPOSIT, loại khác trả null. |
| BR-062 | interestRate nằm trong khoảng 0–100 với SAVINGS và TERM_DEPOSIT, loại khác trả null. |
| BR-063 | creditLimit lớn hơn 0 với CREDIT, loại khác bằng 0. |
| BR-064 | Tài khoản CLOSED có balance, holdAmount và availableBalance bằng 0. |
| BR-065 | Tài khoản LOAN và TERM_DEPOSIT không cho ghi nợ hoặc ghi có qua kênh thanh toán. |
| BR-066 | includeBalance = false phải loại bỏ balance, availableBalance, holdAmount, minimumBalance và creditLimit. |
| BR-067 | Không trả giá trị âm cho các trường số dư và hạn mức. |
| BR-068 | Timestamp sử dụng ISO 8601 kèm timezone. |

Lưu ý: BR-066 là quy tắc chính thức cho năm trường tài chính cần loại bỏ. Không loại bỏ interestRate.

### 10.4. Ma trận quyền giao dịch

Áp dụng cho tài khoản CURRENT và SAVINGS:

| Trạng thái | canDebit | canCredit |
|---|---|---|
| ACTIVE | true | true |
| INACTIVE | false | false |
| DORMANT | false | true |
| BLOCKED | false | true |
| FROZEN | false | false |
| CLOSED | false | false |

Đối với CREDIT, LOAN và TERM_DEPOSIT, cả hai giá trị luôn bằng false trong phạm vi API giả lập này.

### 10.5. Pagination Object

| Field | Kiểu | Công thức |
|---|---|---|
| page | Integer | Trang yêu cầu |
| pageSize | Integer | Kích thước trang |
| totalRecords | Integer | Tổng bản ghi sau lọc |
| totalPages | Integer | CEIL(totalRecords / pageSize) |
| hasNext | Boolean | page nhỏ hơn totalPages |
| hasPrevious | Boolean | page lớn hơn 1 và totalPages lớn hơn 0 |

Khi totalRecords = 0, totalPages = 0, hasNext = false và hasPrevious = false.

## 11. Response thành công mẫu

HTTP Status: 200 OK

```json
{
  "requestId": "e81ac302-824b-4c49-87b1-6b81aa982001",
  "code": "00",
  "message": "Thành công",
  "timestamp": "2026-12-14T10:30:00+07:00",
  "data": {
    "customerId": "0000000001",
    "accounts": [
      {
        "accountId": "ACC001",
        "accountNumber": "********1001",
        "accountName": "TAI KHOAN THANH TOAN",
        "accountType": "CURRENT",
        "status": "ACTIVE",
        "currency": "VND",
        "balance": 15000000,
        "availableBalance": 13950000,
        "holdAmount": 1000000,
        "minimumBalance": 50000,
        "creditLimit": 0,
        "openedDate": "2022-05-20",
        "closedDate": null,
        "maturityDate": null,
        "interestRate": null,
        "branchCode": "HCM001",
        "isJointAccount": false,
        "canDebit": true,
        "canCredit": true
      }
    ],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "totalRecords": 1,
      "totalPages": 1,
      "hasNext": false,
      "hasPrevious": false
    }
  }
}
```

## 12. Danh mục mã lỗi

| Error Code | HTTP Status | Mô tả |
|---|---:|---|
| 00 | 200 | Thành công |
| ACC001 | 400 | Thiếu trường bắt buộc |
| ACC002 | 400 | Sai kiểu dữ liệu |
| ACC003 | 400 | customerId không hợp lệ |
| ACC004 | 400 | Giá trị enum không hợp lệ |
| ACC005 | 400 | Giá trị vượt giới hạn |
| ACC006 | 400 | Sai định dạng ngày hoặc ngày không tồn tại |
| ACC007 | 400 | Phần tử array trùng lặp |
| ACC008 | 400 | Field không được hỗ trợ |
| ACC009 | 400 | Header không hợp lệ |
| ACC010 | 400 | JSON không hợp lệ hoặc trùng key |
| ACC011 | 422 | minBalance lớn hơn maxBalance |
| ACC012 | 422 | openedFrom lớn hơn openedTo |
| ACC013 | 422 | Xung đột trạng thái CLOSED |
| ACC014 | 422 | Lọc hoặc sắp xếp số dư không hợp lệ |
| ACC015 | 422 | Ngày lớn hơn ngày hệ thống |
| ACC016 | 422 | Độ chính xác số dư không phù hợp tiền tệ |
| AUTH001 | 401 | Thiếu access token |
| AUTH002 | 401 | Access token không hợp lệ |
| AUTH003 | 401 | Access token hết hạn |
| AUTH004 | 403 | Không có quyền truy vấn CIF hoặc kênh |
| AUTH005 | 403 | Không có quyền xem số tài khoản đầy đủ |
| AUTH006 | 403 | Không có quyền ACCOUNT_READ |
| CUS001 | 404 | Khách hàng không tồn tại |
| SYS001 | 500 | Lỗi hệ thống |
| SYS002 | 504 | Core Banking timeout |
| SYS003 | 503 | Core Banking không khả dụng |
| SYS004 | 429 | Vượt giới hạn số lượng request |
| SYS005 | 415 | Content-Type không được hỗ trợ |

### 12.1. Response lỗi mẫu

HTTP Status: 422 Unprocessable Entity

```json
{
  "requestId": "e81ac302-824b-4c49-87b1-6b81aa982002",
  "code": "ACC011",
  "message": "Khoảng số dư không hợp lệ",
  "timestamp": "2026-12-14T10:31:00+07:00",
  "errors": [
    {
      "field": "minBalance",
      "reason": "minBalance must not exceed maxBalance"
    }
  ],
  "data": null
}
```

Response lỗi không được chứa danh sách tài khoản, token hoặc stack trace.

Nếu X-Request-ID không hợp lệ hoặc không tồn tại, hệ thống tự tạo UUID để phục vụ truy vết lỗi.

## 13. Thứ tự ưu tiên xử lý lỗi

Nếu request đồng thời vi phạm nhiều điều kiện, hệ thống xử lý theo thứ tự:

1. Xác thực token.
2. Quyền ACCOUNT_READ.
3. Giới hạn số lượng request.
4. Content-Type.
5. Header.
6. Cấu trúc JSON.
7. Field bắt buộc.
8. Kiểu dữ liệu.
9. Định dạng, enum và giới hạn giá trị.
10. Quy tắc liên trường.
11. Phạm vi truy cập và quyền bỏ che dữ liệu.
12. Kiểm tra khách hàng tồn tại.
13. Truy vấn Core Banking.

Trong cùng một nhóm lỗi, API trả lỗi đầu tiên theo thứ tự field trong đặc tả request.

## 14. Dữ liệu kiểm thử giả lập

### 14.1. Danh sách khách hàng

| CIF | Tên giả lập | Chi nhánh |
|---|---|---|
| 0000000001 | Nguyễn Test A | HCM001 |
| 0000000002 | Trần Test B | HCM001 |
| 0000000003 | Lê Test C | HN001 |
| 0000000004 | Phạm Test D | DN001 |
| 0000000005 | Hoàng Test E | HCM001 |

Khách hàng 0000000004 không có tài khoản.

Khách hàng 0000000005 có 205 tài khoản thanh toán ACTIVE, tiền tệ VND, phục vụ kiểm thử phân trang.

CIF 9999999999 không tồn tại.

### 14.2. Danh sách tài khoản

| ID | CIF chủ sở hữu (4 số cuối) | Loại | Trạng thái | Tiền tệ | Balance |
|---|---|---|---|---|---:|
| ACC001 | 0001 | CURRENT | ACTIVE | VND | 15000000 |
| ACC002 | 0001 | SAVINGS | ACTIVE | VND | 50000000 |
| ACC003 | 0001 | CURRENT | BLOCKED | VND | 3000000 |
| ACC004 | 0001 | TERM_DEPOSIT | ACTIVE | VND | 100000000 |
| ACC005 | 0001 | CURRENT | CLOSED | VND | 0 |
| ACC006 | 0001 | CURRENT | ACTIVE | USD | 1500.50 |
| ACC007 | 0001 | SAVINGS | DORMANT | VND | 500000 |
| ACC008 | 0001 | CURRENT | FROZEN | VND | 10000000 |
| ACC009 | 0002 | CURRENT | ACTIVE | VND | 25000000 |
| ACC010 | 0002 | CREDIT | ACTIVE | VND | 5000000 |
| ACC011 | 0003 | LOAN | ACTIVE | VND | 200000000 |
| ACC012 | 0003 | CURRENT | INACTIVE | VND | 0 |
| ACC013 | 0002 | CURRENT | ACTIVE | VND | 100000 |

### 14.3. Dữ liệu bổ sung

| ID | Hold amount | Minimum balance | Credit limit | Available balance |
|---|---:|---:|---:|---:|
| ACC001 | 1000000 | 50000 | 0 | 13950000 |
| ACC002 | 0 | 0 | 0 | 50000000 |
| ACC003 | 0 | 50000 | 0 | 0 |
| ACC004 | 0 | 0 | 0 | 100000000 |
| ACC005 | 0 | 0 | 0 | 0 |
| ACC006 | 100.50 | 0 | 0 | 1400.00 |
| ACC007 | 0 | 0 | 0 | 0 |
| ACC008 | 10000000 | 0 | 0 | 0 |
| ACC009 | 0 | 50000 | 0 | 24950000 |
| ACC010 | 2000000 | 0 | 30000000 | 23000000 |
| ACC011 | 0 | 0 | 0 | 0 |
| ACC012 | 0 | 0 | 0 | 0 |
| ACC013 | 150000 | 50000 | 0 | 0 |

### 14.4. Thông tin ngày và đồng sở hữu

| ID | Opened date | Closed date | Maturity date | Đồng sở hữu |
|---|---|---|---|---|
| ACC001 | 2022-05-20 | null | null | Không |
| ACC002 | 2023-01-01 | null | null | Không |
| ACC003 | 2023-06-15 | null | null | Không |
| ACC004 | 2026-01-01 | null | 2027-01-01 | Không |
| ACC005 | 2020-01-01 | 2024-01-01 | null | Không |
| ACC006 | 2025-03-01 | null | null | Không |
| ACC007 | 2021-02-28 | null | null | Không |
| ACC008 | 2024-02-29 | null | null | Không |
| ACC009 | 2026-06-01 | null | null | CIF 0000000001 |
| ACC010 | 2026-06-01 | null | null | Không |
| ACC011 | 2025-01-01 | null | null | Không |
| ACC012 | 2026-12-14 | null | null | Không |
| ACC013 | 2026-12-14 | null | null | Không |

CIF 0000000001 có quyền truy vấn ACC009 với vai trò đồng sở hữu.

CIF 0000000003 không có quyền truy cập ACC009.

### 14.5. Quy tắc tạo dữ liệu còn lại

- Số tài khoản ACC001 đến ACC013 được tạo tuần tự từ 990000001001 đến 990000001013.
- Tên tài khoản CURRENT là TAI KHOAN THANH TOAN.
- Tên tài khoản SAVINGS là TAI KHOAN TIET KIEM.
- ACC004 có interestRate = 5.5.
- ACC002 có interestRate = 3.5.
- ACC007 có interestRate = 0.5.
- branchCode lấy theo chi nhánh của CIF chủ sở hữu.
- Tạo 205 tài khoản ACC1001 đến ACC1205 cho CIF 0000000005.
- Số tài khoản tương ứng từ 990000002001 đến 990000002205.
- Mỗi tài khoản có balance = 1000000, minimumBalance = 50000, holdAmount = 0.
- Các tài khoản này có cùng openedDate = 2026-01-01 để kiểm thử sắp xếp phụ.
- Không có tài khoản trùng accountId hoặc accountNumber.

## 15. Non-functional Requirements

| ID | Yêu cầu | Tiêu chí |
|---|---|---|
| NFR-001 | Response time | P95 không vượt 2000 ms |
| NFR-002 | Concurrent users | Tối thiểu 100 người dùng |
| NFR-003 | Rate limit | 60 request/phút/token |
| NFR-004 | Timeout | Tối đa 10 giây |
| NFR-005 | Availability | Mục tiêu 99.9% |
| NFR-006 | Security | HTTPS và xác thực token |
| NFR-007 | Logging | Có requestId, mã lỗi, thời gian xử lý |
| NFR-008 | Privacy | Không ghi token hoặc số tài khoản đầy đủ vào log |
| NFR-009 | Consistency | Không trả trùng bản ghi trong cùng response |
| NFR-010 | Localization | Hỗ trợ tiếng Việt và tiếng Anh |
| NFR-011 | Data integrity | API không thay đổi dữ liệu tài khoản |
| NFR-012 | Recovery | Request tiếp theo hoạt động bình thường sau khi Core Banking phục hồi |

Giới hạn request sử dụng cửa sổ trượt 60 giây theo token. Request thứ 61 trong cửa sổ trả HTTP 429 và header Retry-After.

Kiểm thử hiệu năng P95 thực hiện với 100 người dùng đồng thời, mỗi người dùng có token riêng, tổng tải 50 request/giây trong 10 phút, sử dụng bộ dữ liệu cố định.

## 16. Acceptance Criteria

| ID | Điều kiện | Kết quả mong đợi |
|---|---|---|
| AC-001 | Request hợp lệ, có tài khoản | HTTP 200, danh sách đúng |
| AC-002 | Khách hàng không có tài khoản | HTTP 200, accounts rỗng |
| AC-003 | Khách hàng không tồn tại, có quyền truy vấn | HTTP 404 |
| AC-004 | Token hết hạn | HTTP 401 |
| AC-005 | Truy vấn khách hàng ngoài phạm vi | HTTP 403 |
| AC-006 | Khoảng số dư không hợp lệ | HTTP 422, ACC011 |
| AC-007 | Khoảng ngày không hợp lệ | HTTP 422, ACC012 |
| AC-008 | pageSize lớn hơn 100 | HTTP 400, ACC005 |
| AC-009 | Truy vấn CLOSED khi includeClosed = false | HTTP 422, ACC013 |
| AC-010 | Không có quyền bỏ che số tài khoản | HTTP 403, AUTH005 |
| AC-011 | Core Banking timeout | HTTP 504 |
| AC-012 | Core Banking không khả dụng | HTTP 503 |
| AC-013 | Vượt rate limit | HTTP 429 |
| AC-014 | Truy vấn tài khoản đồng sở hữu hợp lệ | Có tài khoản được cấp quyền |
| AC-015 | includeJoint = false | Không có tài khoản đồng sở hữu |
| AC-016 | includeBalance = false | Không có năm trường tài chính |
| AC-017 | AUDITOR yêu cầu bỏ che | HTTP 200, số tài khoản vẫn được che |
| AC-018 | Phân trang vượt tổng số trang | HTTP 200, accounts rỗng |
| AC-019 | Điều kiện lọc không có kết quả | HTTP 200, totalRecords = 0 |
| AC-020 | Gọi API nhiều lần | Không làm thay đổi dữ liệu |
| AC-021 | Truy vấn CIF 0000000005, pageSize = 100, page = 3 | Trả 5 tài khoản, totalPages = 3 |
| AC-022 | Lọc VND với minBalance = 0.5 | HTTP 422, ACC016 |
| AC-023 | Tìm kiếm thanh toán có dấu hoặc không dấu | Kết quả tương đương |
| AC-024 | Nhiều bản ghi có cùng openedDate | Sắp xếp phụ accountId ASC |

## 17. Điều kiện nghiệm thu

API được nghiệm thu khi:

- Toàn bộ Acceptance Criteria đạt yêu cầu.
- Các Business Rules được ánh xạ với Test Case.
- Không có lỗi Critical hoặc High chưa xử lý.
- Không có lỗ hổng truy cập chéo dữ liệu khách hàng.
- Số dư khả dụng được tính chính xác.
- Phân trang và sắp xếp hoạt động đúng trên dữ liệu cố định.
- Đạt yêu cầu hiệu năng.
- Không phát sinh thay đổi dữ liệu sau truy vấn.

## 18. Giả định và giới hạn

Đây là tài liệu giả lập, không sử dụng dữ liệu khách hàng thật hoặc đặc tả nội bộ của ngân hàng.

Endpoint, mã lỗi, công thức nghiệp vụ, mô hình phân quyền và ngưỡng hiệu năng được thiết kế riêng cho mục đích đào tạo kiểm thử.

API chưa được triển khai thành dịch vụ thực thi. Các tình huống timeout, lỗi Core Banking, hết hạn token và rate limit cần được cấu hình tại Mock Server hoặc môi trường kiểm thử.

Không giả định tính ổn định của kết quả phân trang khi dữ liệu nguồn thay đổi giữa hai request.

**END OF DOCUMENT**
