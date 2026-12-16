# TestcaseAI V5.0 · Knowledge Pack 2.0

Mở `index.html` bằng Chrome hoặc Edge. Giữ nguyên cấu trúc thư mục khi sao chép ứng dụng. Trình duyệt đọc script local trực tiếp qua `file://`. Không cần cài Node.js, backend, tài khoản, API key hoặc GPU để vận hành.

## Sử dụng

1. Dán hoặc import spec. **Phân tích spec** hiển thị field, Required/Optional, ràng buộc, quy tắc, mã lỗi và vị trí nguồn. **Sinh testcase** tạo bảng **STT | Mô tả cách làm | Mong muốn | Yes/No**.
2. Sửa nội dung trực tiếp trong bảng. Cột Yes/No dành cho kết quả thực thi và mặc định trống. Dùng **Mở phản hồi** để ghi nhận đánh giá chất lượng riêng. Mẫu được lưu vào hàng chờ và chỉ hoạt động sau khi duyệt trong **Tri thức**.
3. Import nhiều JSON hoặc chọn thư mục. Chọn **Duyệt** sau khi đối chiếu mẫu. Khi duyệt, ứng dụng chạy lại bộ benchmark tích hợp và phục hồi trạng thái trước đó nếu các chỉ số theo dõi giảm.
4. Dùng **Export checkpoint** để sao lưu cả dataset, phản hồi và bộ đếm của mô hình. **Khôi phục checkpoint** thay lại trạng thái đã lưu. **Rollback** dùng tối đa năm checkpoint local gần nhất. Ứng dụng lưu pack, lịch sử học, phản hồi và bảng testcase hiện tại trong IndexedDB. Khi IndexedDB bị hạn chế, trang thử lưu dự phòng bằng localStorage. Nên giữ bản export cho dữ liệu quan trọng.
5. **Agent** hiển thị các lượt phân tích, sinh contract, suy luận nghiệp vụ, kiểm tra và đo coverage. **Hỏi về spec** trả lời theo nguồn hiện tại, bao gồm câu hỏi theo STT, field bắt buộc, giá trị biên, công thức và khoảng trống coverage.

## Hỏi theo nội dung spec

Hỏi ngay sau khi dán spec. Ví dụ **“Phí tính thế nào?”**, **“Giao dịch hết hạn sau bao lâu?”**, **“Vì sao trả HTTP 409?”** hoặc **“Trường description có bắt buộc không?”**. Chat đưa dòng hoặc vị trí nguồn và hỗ trợ câu nối tiếp về field vừa hỏi. Bổ sung cách diễn đạt trong `knowledge/chat/intents.json` rồi đóng gói lại bằng `python3 tools/pack-knowledge.py`.

## Nhập nhiều spec vào kho

Vào **Tri thức → Nhập spec vào kho**, chọn tối đa 50 tệp Markdown, TXT, TSV, OpenAPI/Swagger hoặc contract JSON. Mỗi tệp tối đa 5 MiB. Trang trích field, quy tắc, mã lỗi, vai trò và testcase nghiệm thu có kết quả được viết rõ trong spec. Mỗi mục giữ tên tài liệu, dòng hoặc JSON Pointer, và operation khi xác định được.

Duyệt các mục phù hợp trong bộ lọc **Chờ duyệt**. Mục chỉ có nội dung trích dẫn sẽ hỗ trợ tra cứu sau duyệt. Testcase nhập từ spec được ràng buộc với operation và phiên bản nội dung của tài liệu. Dùng **Export checkpoint** để sao lưu. Lỗi ở một tệp được báo cùng tên tệp để các spec còn lại vẫn được nhập.

## Tri thức và huấn luyện

Nguồn tri thức chính là `knowledge/packs/qa-knowledge-v2.json` (knowledgeVersion 2.0.0). Engine đọc 11 section nghiệp vụ của pack và lập chỉ mục các quy tắc, kỹ thuật, alias, HTTP, domain, chính sách, agent và ví dụ. `training/` giữ các cặp spec/testcase cũ phục vụ truy xuất và đối chiếu. BM25 truy xuất theo posting list, kết hợp exact match, alias và ưu tiên domain.

Pipeline chạy bảy agent theo thứ tự trong `agents.pipeline`. Coverage tách khoảng trống theo yêu cầu, giá trị biên, testcase âm, rule và chuyển trạng thái. Catalog chỉ dùng quy tắc khớp căn cứ. Kỳ vọng thiếu căn cứ được đánh dấu TBD và không tính vào coverage xác nhận. Giá trị kỳ vọng và HTTP theo từng operation chỉ dựa trên spec.

Trong **Tri thức**, tìm theo từ khóa, lọc domain, xem số lượt dùng và tạo phiên bản sửa. Quy tắc sinh testcase được sửa dưới dạng JSON. Phiên bản chờ duyệt giữ nguyên quy tắc đang chạy và chỉ thay thế sau khi QC duyệt. Import schema 1 hỗ trợ pack gốc, examples cũ và các file chỉ có `chat`; với một lượt có nhiều pack đầy đủ, pack cuối được chọn làm cơ sở chính. Export checkpoint chứa pack đầy đủ và kho dữ liệu đã học. `knowledge/manifest.json` ghi tên shard và SHA-256. `knowledge/default.js` là bản đóng gói để trang đọc qua `file://`. Chạy `python3 tools/pack-knowledge.py` khi thay đổi kho mặc định. Người dùng cuối có thể import JSON trực tiếp mà không cần Python.

Các mẫu cũ có trạng thái `reference` và dùng để truy xuất, phân loại. Các mẫu do dự án bổ sung ghi nguồn `authored-qa5`. Trạng thái `approved` của mẫu chiến lược mặc định chỉ biểu thị tình trạng dùng trong bộ phát triển; mẫu nhập qua giao diện luôn bắt đầu ở `pending`. Không đưa dữ liệu QA hoặc dữ liệu công khai chưa rõ giấy phép vào bản phân phối.

JSON mẫu:

```json
{
  "schemaVersion": 1,
  "entries": [
    {
      "id": "QA-LOCAL-01",
      "source": "qa-team-reviewed",
      "spec": "Phiếu phải có chữ ký trước khi phát hành.",
      "testcases": [
        {
          "type": "workflow",
          "title": "Phát hành phiếu chưa ký",
          "steps": ["Tạo phiếu hợp lệ và để chữ ký trống.", "Thử phát hành phiếu."],
          "expected": "Từ chối phát hành vì thiếu chữ ký."
        }
      ]
    }
  ]
}
```

Kiểm tra ID ổn định, điều kiện khớp nguồn, bước có thể thực hiện và expected kiểm chứng được. Tạo ví dụ phản chứng cho ràng buộc dễ nhầm. Tách tài liệu đánh giá khỏi tài liệu dùng để học. Ví dụ `knowledge/testing/uniqueness.json` minh hoạ ánh xạ thực thể vào testcase template. Placeholder lấy giá trị từ quy tắc mới. Biểu thức JSON dùng danh sách toán tử được phép.

Phân loại hiện dùng Multinomial Naive Bayes trên đặc trưng từ và n-gram, có cập nhật bộ đếm khi duyệt mẫu mới. Mô hình cung cấp nhãn tham khảo trong dữ liệu phân tích. Truy xuất dùng BM25 kết hợp cosine trên đặc trưng subword. Testcase dựa trên ràng buộc trong spec, mẫu tái sử dụng hoặc testcase đã duyệt khớp quy tắc. Checkpoint kiểm tra bộ đếm so với dataset khi khôi phục.

## Tích hợp JavaScript

Các script theo thứ tự `src/document.js`, `src/knowledge.js`, `src/reasoning.js`, `knowledge/default.js`, `src/chat.js`, `src/catalog.js`, `src/business-logic.js`, `src/query.js`, `src/engine.js`. `TestcaseAI` có thể dùng độc lập với giao diện.

```js
const ai = new TestcaseAI();
const result = ai.generateTestcases(spec, { maxCases: 75 });
const graph = ai.buildKnowledgeGraph(spec);
const evidence = ai.callAgent("boundary-agent", "analyze", {
  field: { type: "integer", minimum: 2, maximum: 8 }
});

ai.registerAgent(new QA5.LocalAgent(
  "review-summary",
  "Tổng hợp khoảng trống",
  (_task, { coverage }) => ({ missing: coverage.missing.map(r => r.text) })
));
ai.callAgent("review-summary", "summarize", { coverage: result.coverage });
```

`registerAgentProvider` cho phép tích hợp Provider do bên gọi cung cấp. `callProvider` yêu cầu cờ đồng ý theo lượt gọi và dùng riêng đối tượng dữ liệu được truyền vào. Provider không nằm trong pipeline mặc định. `QA5.JsonAgentProvider` trong `src/provider.js` hỗ trợ HTTPS JSON có timeout và token bộ nhớ. API của bên cung cấp cần chấp nhận CORS từ trang local. Kết quả Provider có trạng thái chờ duyệt.

## Kiểm thử và bàn giao

Node.js chỉ dùng khi phát triển.

```sh
node --test tests/v5.test.cjs
node benchmark/run.cjs
```

- `benchmark/holdout.json` có 5 spec độc lập. `benchmark/report.json` ghi kết quả rule-only, trước và sau duyệt. Đo thời gian theo lượt chạy thực tế, có ảnh hưởng warm-up.
- Bài thử học bổ sung ở `benchmark/learning-probe.json` cố ý trùng một mẫu được duyệt để đo học theo trường hợp. Kết quả bài thử này độc lập với điểm trên spec mới.
- `models/checkpoint.json` là checkpoint nhẹ của kho mặc định. `examples/transfer-testcases.json` và CSV là đầu ra thực tế cho `transfer-regression.md`. Dùng `node benchmark/run.cjs --write` để tái tạo chúng.
- `testcase-ai.js` chứa engine cũ để tham chiếu và không nằm trong các script trang V5 nạp.

## Phạm vi còn thiếu

Kho chính có 107 quy tắc, 8 kỹ thuật và 293 mục catalog; kho tình huống bổ trợ có 65 mục; các mốc 1.000/5.000/10.000 cần thêm mẫu khác biệt và QA review. Benchmark hiện là bộ hồi quy nhỏ, chưa đo độ chính xác hội thoại tổng quát, P95, memory hoặc chất lượng trên các domain rộng.

Parser hỗ trợ Markdown, TSV, bảng phân cột, contract JSON, OpenAPI/Swagger JSON và một số cách diễn đạt Việt/Anh. Với câu phức tạp ngoài mẫu, nhánh schema tổ hợp hoặc quan hệ thiếu dữ liệu, engine đánh dấu cần làm rõ. Hỏi nối tiếp hỗ trợ ngữ cảnh field gần nhất. Pairwise cần enum và danh sách loại trừ rõ trong JSON spec, còn risk-based cần impact và likelihood đã xác nhận. Các quy tắc chỉ mô tả bằng văn bản có thể tạo đề xuất TBD khi khớp căn cứ. Chưa có hiểu hội thoại tổng quát, trình giải constraint tổng quát hoặc XLSX. Coverage đo khả năng liên kết testcase với yêu cầu đã phân tích; QA vẫn phải đối chiếu yêu cầu và điều kiện thực thi.

## Công cụ nâng cấp offline

- **Agent → Phân tích câu hỏi gần nhất** cho phép chọn intent đúng và duyệt để cập nhật Naive Bayes. Các mẫu đã duyệt nằm trong checkpoint. Điểm mô hình là tín hiệu xếp hạng, không phải độ chính xác đã hiệu chuẩn.
- Tra cứu catalog kết hợp BM25 và TF-IDF cosine bằng RRF. Lỗi gõ chỉ được mở rộng cho từ đủ dài trong nhóm tiền tố giới hạn. API truy xuất catalog hỗ trợ `projectId` cho các record mang phạm vi.
- **Agent → Đường đi trong đồ thị spec** tìm đường có hướng ngắn nhất trong tối đa ba bước và hiện bằng chứng của các cạnh.
- Spec JSON có thể khai báo `facts` và `reasoningRules`. Luật `verified` dùng điều kiện `all`, `any`, `not` và các toán tử cho phép. Kết luận dạng `{ "path": "result", "value": "accepted" }` xuất hiện trong tri thức có cấu trúc ở `inference`. Các mâu thuẫn được giữ để làm rõ.
- **Tri thức** xuất JSON theo domain hoặc riêng phản hồi. Export theo domain là báo cáo trích lọc; dùng checkpoint khi cần khôi phục toàn bộ kho.
- [Kiểm thử trong trình duyệt](tests/test-runner.html) mở trực tiếp qua file://. Phiên bản này chưa có workspace nhiều project hoàn chỉnh.

## Build với Cloudflare Workers

Repo dùng Workers Static Assets. Trong Cloudflare Dashboard, chọn **Workers & Pages → Create → Import a repository** và chọn repo này. Dùng cấu hình sau:

| Mục | Giá trị |
|---|---|
| Production branch | `main` |
| Root directory | `/` |
| Build command | Để trống |
| Deploy command | `npx wrangler deploy` |

Trên máy phát triển, chạy `npx wrangler deploy --dry-run` để kiểm tra cấu hình. `.assetsignore` giới hạn các tệp được phục vụ. Dữ liệu do người dùng nhập và phản hồi QA vẫn lưu trong trình duyệt. Khi chuyển từ `file://` sang URL Workers, dùng **Export checkpoint** trên bản local rồi **Khôi phục checkpoint** ở URL mới để chuyển kho tri thức.

[Hướng dẫn Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

### Scenario Reasoning v5.1

Chat supports evidence-scoped compare, boundaries, constraints, examples, nullable/missing/empty, allowed values, defaults, risk review, failure conditions and state/relationship flows. Follow-ups reuse the current field within the same spec and project. No remote model or API token is required. Scenario outputs distinguish field-level constraint checks from full API acceptance. Run `node --test tests/v5.test.cjs`.

### Universal API testing mode

Enabled by default in the browser; programmatic API: generate(spec, {universal:true}). Adds optional-field checks, type and array constraints, operation-level status checks and review-only risk scenarios. These are not executed HTTP requests. Unknown expected results stay TBD. Legacy benchmark mode is preserved.

### Automatic pairwise

Browser default: automatic pairwise covering arrays per operation. API option `{autoPairwise:true}`. Up to 12 eligible scalar fields, 8 levels each, 120 rows per operation; explicit exclusions and parsed conditional-required guards are supported. Actual selected coverage is measured after testcase limits; missing pairs are reported. Matrix JSON contains assignments, including omitted optional fields. Expected outcomes remain QA-review proposals, not guessed HTTP statuses.

### Advanced planning

Browser default, programmatic `{advanced:true}`. Generates bounded JSON payload candidates, validates common schema constraints and composition, follows explicit OpenAPI links and reports same-name hypotheses separately, evaluates parsed rules against sample bodies, audits selected coverage and critic warnings, and reuses revision-scoped approved QA examples as review candidates. Not a full JSON Schema validator or an API execution engine; unsupported constraints are reported. Export advanced report in coverage panel.

### Notebook AI

Local notebooks with selected sources, extractive lexical retrieval, source/line citations, notes, JSON export and Studio actions for summaries, requirements, testcase generation and diagrams. Text/Markdown/JSON/TSV/CSV import and pasted text. No remote LLM, PDF parsing or audio overview. Testcase/diagram generation uses exactly one selected source to avoid mixing contracts.

### Notebook research memory

Notebook-scoped persistent topic memory, selected-source revision isolation, structured API summaries, field/rule analysis, source comparison, risk checks and testcase planning. Source references are line numbers or JSON pointers. Stores up to 12 source-selection contexts, 50 turns per context. No remote LLM; the research engine is deterministic and source-grounded.

Notebook Research v2: local concept dictionary expansion, source-evidence graph, reviewed answer memory, multi-task decomposition, SVG mind map and BA conflict/hypothesis report. No embeddings or LLM; exact reviewed query reuse and bounded deterministic analysis. Only known matching endpoints are compared in graph conflict checks. Possible dependencies are hypotheses.
