globalThis.QA5_TRAINING_DEFAULT={
  "schemaVersion": 1,
  "version": "3.3",
  "modules": [
    {
      "id": "generation",
      "records": [
        {
          "id": "QA-GEN-001",
          "schemaVersion": 1,
          "domain": "software-testing",
          "category": "generation",
          "intent": "generate_testcases",
          "action": "generate",
          "agent": "qa-designer",
          "utterances": [
            "Sinh testcase",
            "Tạo testcast",
            "Viết ca kiểm thử",
            "Generate test cases",
            "Lập bộ test",
            "Thiết kế ca test",
            "Soạn bộ kiểm thử",
            "Create a QA test suite"
          ],
          "negativeUtterances": [
            "Không sinh testcase",
            "Testcase là gì"
          ],
          "reviewStatus": "reference",
          "version": 2,
          "preconditions": [
            "active_spec_exists"
          ]
        },
        {
          "id": "QA-PAY-001",
          "schemaVersion": 1,
          "domain": "software-testing",
          "category": "generation",
          "intent": "generate_payload",
          "action": "payload",
          "agent": "payload-planner",
          "utterances": [
            "Tạo request payload",
            "Sinh payload",
            "Generate request body",
            "Dựng dữ liệu đầu vào API",
            "Prepare a request body",
            "Lập mẫu JSON request"
          ],
          "negativeUtterances": [
            "Payload là gì"
          ],
          "reviewStatus": "reference",
          "version": 2,
          "preconditions": [
            "active_spec_exists"
          ]
        },
        {
          "id": "QA-DIA-001",
          "schemaVersion": 1,
          "domain": "software-testing",
          "category": "generation",
          "intent": "draw_diagram",
          "action": "diagram",
          "agent": "spec-analyst",
          "utterances": [
            "Vẽ sơ đồ logic",
            "Vẽ luồng API",
            "Draw flowchart",
            "Dựng lưu đồ nghiệp vụ",
            "Create a process diagram",
            "Minh họa luồng xử lý"
          ],
          "negativeUtterances": [
            "Sơ đồ là gì"
          ],
          "reviewStatus": "reference",
          "version": 2,
          "preconditions": [
            "active_spec_exists"
          ]
        }
      ]
    },
    {
      "id": "conversation",
      "records": [
        {
          "id": "QA-APP-001",
          "schemaVersion": 1,
          "domain": "software-testing",
          "category": "conversation",
          "intent": "append_testcases",
          "action": "append",
          "agent": "qa-designer",
          "utterances": [
            "Sinh tiếp",
            "Bổ sung testcase",
            "Tạo thêm ca kiểm thử",
            "Continue generating",
            "Thêm ca test vào bảng",
            "Bổ sung bộ test hiện tại",
            "Extend the test suite"
          ],
          "negativeUtterances": [
            "Sinh lại từ đầu"
          ],
          "reviewStatus": "reference",
          "version": 2,
          "preconditions": [
            "active_spec_exists"
          ]
        },
        {
          "id": "QA-ASK-001",
          "schemaVersion": 1,
          "domain": "software-testing",
          "category": "conversation",
          "intent": "answer_question",
          "action": "answer",
          "agent": "assistant",
          "utterances": [
            "Field nào bắt buộc",
            "Testcase là gì",
            "Có bao nhiêu testcase",
            "What is the endpoint",
            "Required khác nullable thế nào",
            "Null khác empty không",
            "What does authorization mean"
          ],
          "negativeUtterances": [],
          "reviewStatus": "reference",
          "version": 2,
          "preconditions": []
        }
      ]
    },
    {
      "id": "analysis",
      "records": [
        {
          "id": "QA-REV-001",
          "schemaVersion": 1,
          "domain": "software-testing",
          "category": "analysis",
          "intent": "review_testcases",
          "action": "review",
          "agent": "quality-reviewer",
          "utterances": [
            "Đánh giá coverage",
            "Kiểm tra testcase trùng",
            "Review test cases",
            "Rà soát bộ kiểm thử",
            "Audit the QA suite",
            "Tìm ca kiểm thử bị lặp"
          ],
          "negativeUtterances": [
            "Không đánh giá"
          ],
          "reviewStatus": "reference",
          "version": 2,
          "preconditions": [
            "active_spec_exists"
          ]
        },
        {
          "id": "QA-ANA-001",
          "schemaVersion": 1,
          "domain": "software-testing",
          "category": "analysis",
          "intent": "analyze_spec",
          "action": "analyze",
          "agent": "spec-analyst",
          "utterances": [
            "Phân tích đặc tả",
            "Đọc spec",
            "Analyze specification",
            "Bóc tách yêu cầu",
            "Đọc tài liệu nghiệp vụ",
            "Inspect the requirements"
          ],
          "negativeUtterances": [
            "Không phân tích"
          ],
          "reviewStatus": "reference",
          "version": 2,
          "preconditions": [
            "active_spec_exists"
          ]
        }
      ]
    },
    {
      "id": "reasoning",
      "records": [
        {
          "id": "QA-DEP-001",
          "schemaVersion": 1,
          "domain": "software-testing",
          "category": "reasoning",
          "intent": "api_dependency",
          "action": "dependency",
          "agent": "payload-planner",
          "utterances": [
            "Phân tích chuỗi API",
            "API phụ thuộc",
            "API dependencies",
            "Đối chiếu phụ thuộc API",
            "Trace API dependencies",
            "Tìm liên kết đầu vào đầu ra"
          ],
          "negativeUtterances": [
            "Không phân tích chuỗi API"
          ],
          "reviewStatus": "reference",
          "version": 2,
          "preconditions": [
            "active_spec_exists"
          ]
        }
      ]
    }
  ]
};
