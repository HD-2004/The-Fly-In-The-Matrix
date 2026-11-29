# REMAINING_ISSUES — phần chưa làm của MASTER_PLAN_FIX_GAME.md

Dùng trạng thái: PASS / FAIL / PARTIAL / BLOCKED / NOT_TESTED.

## Đã làm, đã xác minh (PASS)

- Phase 2.1 overlay hiệu năng (`?perf=1`) — PASS, có trong `src/perf.js`.
- Phase 4 độ phân giải thích ứng (`quality.js`, auto hạ/nâng theo FPS) — PASS.
- Phase 5 kiểm kê asset (`ASSET_AUDIT.csv`) — PASS, 1 lượt, chưa chạy lại sau mọi đợt giảm mặt gần nhất.
- Phase 6/7 giảm mặt hiệp sĩ và tượng Victoria, dùng vật liệu chung — PASS (số liệu trong CHANGELOG.md).
- Phase 9.2/9.4 InstancedMesh cho cỏ, merge mesh tĩnh — PASS.
- Phase 3.3 giảm chấn chuyển động/camera theo thời gian thực — PASS (công thức `1 - exp(-lambda*dt)`).
- Phase 15.2 raycast chỉ quét `hotspots`, không quét toàn scene — PASS (đã vậy từ trước, xác nhận lại).

## Chưa làm — không có lợi ích đo được rõ, hoặc rủi ro cao hơn lợi ích hiện tại

- **Phase 10 room-based visibility (portal culling theo phòng)**: game hiện chỉ có vài cảnh/camera cố định
  (phòng bảo vệ, CAM 2–5), không phải một bảo tàng mở nhiều phòng cùng lúc, nên chi phí xây hệ thống portal
  cao hơn lợi ích đo được. **NOT_TESTED / không áp dụng cho kiến trúc hiện tại.**
- **Phase 11.2 baked lighting bằng Blender**: không có Blender MCP/Blender trong môi trường này.
  **BLOCKED** — thiếu công cụ.
- **Phase 13 Draco/KTX2/texture compression pipeline**: chưa làm. Bundle JS hiện 839 kB (gzip 230 kB), cảnh báo
  khi build nhưng không chặn. Rủi ro thấp ở quy mô game hiện tại (vài model, không phải bảo tàng lớn).
  **NOT_TESTED**, nên làm nếu thêm nhiều asset mới.
- **Phase 16 LOD đa cấp cho model tĩnh/nhân vật**: chưa làm riêng LOD0/1/2/3. Đã giảm mặt một lần (không phải
  theo khoảng cách động). Lợi ích thêm LOD động chưa được đo trên build hiện tại. **NOT_TESTED.**
- **Phase 11.3 shadow caching (autoUpdate/needsUpdate theo sự kiện)**: chưa audit riêng, vì overlay perf chưa cho
  thấy shadow là điểm nghẽn chính sau khi giảm mặt. **NOT_TESTED.**
- **Phase 20 QA ảnh trước/sau, animation recording**: chưa chụp ảnh so sánh có hệ thống; chỉ xác nhận bằng test
  thuộc tính (property test) + chạy thử cảnh cuối. **PARTIAL.**
- **Phase 17 test trên thiết bị mobile thật**: chưa có thiết bị thật trong môi trường này. **NOT_TESTED**,
  đề xuất người dùng tự đo FPS trên điện thoại/laptop yếu và báo lại.
- **Phase 2.3 benchmark B01–B09 đầy đủ, có ghi lại số liệu trước/sau theo từng scenario riêng**: mới đo tổng
  quát qua overlay, chưa tách riêng theo từng benchmark kịch bản. **PARTIAL.**

## Khuyến nghị nếu tiếp tục

1. Chạy lại `tools/asset-audit.cjs` sau các lần giảm mặt gần nhất để cập nhật `ASSET_AUDIT.csv`.
2. Nếu thêm nhiều model mới, làm Phase 13 (nén GLB/texture) trước khi bundle vượt 1–1.5 MB gzip.
3. LOD theo khoảng cách chỉ nên làm nếu overlay `?perf=1` cho thấy GPU/tam giác vẫn là nút cổ chai sau khi đã
   giảm mặt và gộp draw call.
