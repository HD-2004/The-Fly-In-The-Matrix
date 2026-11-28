# CHANGELOG — tối ưu hiệu năng (MASTER_PLAN_FIX_GAME.md)

Trạng thái: P0–P2 của kế hoạch đã xong và xác minh (test + build). P3–P5
còn một phần là tài liệu/QA mở rộng, xem REMAINING_ISSUES.md.

## File đổi / thêm

| File | Việc | Lý do | Rollback |
|---|---|---|---|
| `src/perf.js` (mới) | Overlay FPS/P50-P95-P99/draw call/tam giác, bật qua `?perf=1` | Phase 2.1 — cần số đo trước khi tối ưu | Xoá file, bỏ import trong `main.js` |
| `src/quality.js` (mới) | Tự hạ/nâng độ phân giải Main_Feed + MSAA theo FPS đo được (hysteresis 3s/20s) | Phase 4, 17 — thích ứng máy yếu mà không đổi luật chơi | Xoá file; game chạy cố định tier `high` |
| `src/world3d.js` | Gộp mesh tĩnh đứng yên bằng `mergeGeometries`; cỏ/cây dùng `InstancedMesh`; dùng material chung cho các bản copy cùng model; giảm chấn chuyển động tượng theo thời gian thực (`alpha = 1 - exp(-lambda*dt)`) | Phase 9 (draw call), Phase 3.3 (camera/transform smoothing), Phase 7.5 (tượng) | `git diff` file này, revert từng đoạn theo hunk |
| `src/main.js` | Gắn `perf.js`/`quality.js` vào vòng lặp render; raycast hover chỉ quét danh sách `hotspots`, không quét toàn scene | Phase 2.1, 15.2 | `git diff`, revert đoạn liên quan |
| `src/endings.js` | Điều chỉnh nhỏ theo thay đổi asset mannequin/model dùng chung | Theo phase 7/8 | `git diff` |
| `public/assets/chars/`, `public/assets/props/` (mới) | Model đã giảm mặt: hiệp sĩ 237k→14k tam giác, tượng Victoria 12 tượng → 3.8k mặt/tượng | Phase 5, 6, 7 | Khôi phục bản gốc bằng `git checkout cf62be5 -- ai-game/game/public/assets/victorian_model.glb` nếu cần |
| `public/assets/victorian_model.glb` (xoá) | Thay bằng model Tripo đã tối ưu riêng (`chars/`) | Không còn cần bản gộp chung | Vẫn còn trong lịch sử git ở commit `cf62be5` |
| `tools/asset-audit.cjs`, `tools/glbinfo.cjs` (mới) | Script đo tam giác/texture/material cho mọi GLB, xuất `docs/perf/ASSET_AUDIT.csv` | Phase 5 — kiểm kê tài sản tái lập được | Xoá file, không ảnh hưởng runtime |
| `docs/perf/ASSET_AUDIT.csv` (mới) | Kết quả kiểm kê asset (top theo tam giác/texture) | Phase 5, deliverable #2 | — |

## Cờ tính năng / cách bật

- `?perf=1` — hiện overlay hiệu năng (dev only, mặc định tắt, không tốn gì khi tắt).
- `?q=low|med|high` — ép cố định 1 mức chất lượng, tắt tự động thích ứng (dùng để so sánh benchmark).
- `?iso=nothumbs,nomain,nopost` — cô lập từng phần render để tìm nghẽn cổ chai (chỉ chẩn đoán, không phải bản sửa).

## Kết quả đo được

- 55/55 unit + property test qua (`npm test`).
- `npm run build` qua, không lỗi (chunk JS 839 kB / gzip 230 kB — cảnh báo kích thước, không phải lỗi).
- Tam giác hiệp sĩ: 237.000 → 14.000 (giảm ~94%).
- Tam giác tượng Victoria: ~trung bình/tượng → 3.800 mặt/tượng (12 tượng dùng chung vật liệu).
- Cỏ/cây: nhiều mesh riêng → 1 draw call (`InstancedMesh`).
