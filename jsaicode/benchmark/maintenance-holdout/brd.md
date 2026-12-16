# BRD — Danh sách phiếu bảo trì
## 1. Ma trận phân quyền
| Vai trò | Mã quyền | Phạm vi truy cập |
|---|---|---|
| Kỹ thuật viên | TECHNICIAN | Chỉ xem phiếu của xưởng được phân công |
| Điều phối viên | DISPATCHER | Xem phiếu của mọi xưởng |

Mọi vai trò cần quyền WORK_ORDER_READ. Kỹ thuật viên chỉ dùng kênh MOBILE; điều phối viên dùng WEB.

## 2. Thông tin API
| Thuộc tính | Giá trị |
|---|---|
| HTTP Method | POST |
| Endpoint | /api/v2/work-orders/search |

## 3. Request Body
| Field | Type | Required | Description |
|---|---|---|---|
| workshopId | String | Yes | Mã xưởng có đúng 4 ký tự |
| priorities | Array of String | No | Các mức ưu tiên HIGH hoặc MEDIUM |
| states | Array of String | No | OPEN, IN_PROGRESS hoặc DONE |
| assetTypes | Array of String | No | HVAC hoặc PUMP |
| maxHours | Integer | No | Từ 1 đến 72 |

### 3.1. Request mẫu
```json
{"workshopId":"WS01","priorities":["HIGH","MEDIUM"],"states":["OPEN"],"assetTypes":["HVAC"]}
```

## 4. Business Rules
| Rule ID | Quy tắc nghiệp vụ |
|---|---|
| BR-001 | TECHNICIAN chỉ được truy vấn xưởng được phân công. |
| BR-002 | DISPATCHER được truy vấn tất cả xưởng. |
| BR-003 | Các giá trị trong cùng một bộ lọc kết hợp theo OR. |
| BR-004 | Các bộ lọc khác nhau kết hợp theo AND. |
| BR-005 | Mặc định loại phiếu DONE khỏi danh sách. |
| BR-006 | Nếu maxHours = 24 thì chỉ trả phiếu có thời lượng không quá 24 giờ. |
| BR-007 | Phiếu phải thuộc xưởng được yêu cầu. |

## 5. Response Body
| Field | Type | Required | Description |
|---|---|---|---|
| data.items | Array | Yes | Danh sách phiếu bảo trì |
| data.totalRecords | Integer | Yes | Tổng số phiếu sau lọc |

HTTP Status: 200 OK

## 6. Error Responses
| HTTP Status | Error Code | Condition |
|---|---|---|
| 400 | WORKSHOP_REQUIRED | Thiếu trường bắt buộc |
| 403 | WORKSHOP_SCOPE | TECHNICIAN truy vấn ngoài xưởng được phân công |
| 403 | WORKSHOP_CHANNEL | Vai trò dùng sai kênh |

## 7. Dữ liệu mẫu trong snapshot cố định
| Workshop | Tên |
|---|---|
| WS01 | Xưởng Bắc |
| WS02 | Xưởng Nam |

| Work order | Workshop | Priority | State | Asset type | Hours |
|---|---|---|---|---|---:|
| WO-101 | WS01 | HIGH | OPEN | HVAC | 12 |
| WO-102 | WS01 | MEDIUM | OPEN | HVAC | 30 |
| WO-103 | WS01 | HIGH | IN_PROGRESS | HVAC | 9 |
| WO-104 | WS01 | MEDIUM | OPEN | PUMP | 8 |
| WO-105 | WS01 | MEDIUM | DONE | HVAC | 23 |
| WO-106 | WS01 | MEDIUM | OPEN | HVAC | 24 |
| WO-201 | WS02 | HIGH | OPEN | HVAC | 10 |
| WO-202 | WS02 | HIGH | DONE | PUMP | 12 |

## 8. Acceptance Criteria
| ID | Điều kiện | Kết quả mong đợi |
|---|---|---|
| AC-001 | TECHNICIAN của WS01 dùng MOBILE truy vấn WS01, không lọc | HTTP 200. Có WO-101, WO-102, WO-103, WO-104 và WO-106. totalRecords = 5. |
| AC-002 | TECHNICIAN của WS01 dùng MOBILE truy vấn WS02 | HTTP 403, WORKSHOP_SCOPE. |
| AC-003 | TECHNICIAN của WS01 dùng WEB truy vấn WS01 | HTTP 403, WORKSHOP_CHANNEL. |
| AC-004 | DISPATCHER dùng WEB truy vấn WS02, không lọc | HTTP 200. Chỉ có WO-201. totalRecords = 1. |
| AC-005 | priorities = HIGH | HTTP 200. Chỉ trả phiếu có priority HIGH trong phạm vi xưởng yêu cầu. |
| AC-006 | workshopId = WS01 AND maxHours = 24 | HTTP 200. Có WO-101, WO-103, WO-104 và WO-106. totalRecords = 4. |
| AC-007 | TECHNICIAN của WS01 dùng MOBILE, workshopId = WS01, priorities = HIGH hoặc MEDIUM | HTTP 200. Có WO-101, WO-102, WO-103, WO-104 và WO-106. totalRecords = 5. |
| AC-008 | TECHNICIAN của WS01 dùng MOBILE, workshopId = WS01, priorities = HIGH hoặc MEDIUM, states = OPEN, assetTypes = HVAC | HTTP 200. Chỉ có WO-101, WO-102 và WO-106. totalRecords = 3. |
