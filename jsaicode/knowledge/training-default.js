globalThis.QA5_TRAINING_DEFAULT={
  "schemaVersion": 1,
  "version": "3.1",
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
            "Generate test cases"
          ],
          "negativeUtterances": [
            "Không sinh testcase",
            "Testcase là gì"
          ],
          "reviewStatus": "reference",
          "version": 1,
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
            "Generate request body"
          ],
          "negativeUtterances": [
            "Payload là gì"
          ],
          "reviewStatus": "reference",
          "version": 1,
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
            "Draw flowchart"
          ],
          "negativeUtterances": [
            "Sơ đồ là gì"
          ],
          "reviewStatus": "reference",
          "version": 1,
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
            "Continue generating"
          ],
          "negativeUtterances": [
            "Sinh lại từ đầu"
          ],
          "reviewStatus": "reference",
          "version": 1,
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
            "What is the endpoint"
          ],
          "negativeUtterances": [],
          "reviewStatus": "reference",
          "version": 1,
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
            "Review test cases"
          ],
          "negativeUtterances": [
            "Không đánh giá"
          ],
          "reviewStatus": "reference",
          "version": 1,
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
            "Analyze specification"
          ],
          "negativeUtterances": [
            "Không phân tích"
          ],
          "reviewStatus": "reference",
          "version": 1,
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
            "API dependencies"
          ],
          "negativeUtterances": [
            "Không phân tích chuỗi API"
          ],
          "reviewStatus": "reference",
          "version": 1,
          "preconditions": [
            "active_spec_exists"
          ]
        }
      ]
    }
  ]
};
