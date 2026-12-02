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
| `public/assets/chars/`, `public/assets/props/` (mới) | Tượng Victoria 8 tượng dùng trong CAM 4 → 3.8k mặt/tượng, dùng chung material; `knight.glb` (model Tripo khối liền, không xương/không tách vũ khí) = 31.601 tam giác thật, không giảm mặt thêm | Phase 5, 6, 7 | Khôi phục bản gốc bằng `git checkout cf62be5 -- ai-game/game/public/assets/victorian_model.glb` nếu cần |
| `public/assets/victorian_model.glb` (xoá) | Thay bằng model Tripo đã tối ưu riêng (`chars/`) | Không còn cần bản gộp chung | Vẫn còn trong lịch sử git ở commit `cf62be5` |
| `tools/asset-audit.cjs`, `tools/glbinfo.cjs` (mới) | Script đo tam giác/texture/material cho mọi GLB, xuất `docs/perf/ASSET_AUDIT.csv` | Phase 5 — kiểm kê tài sản tái lập được | Xoá file, không ảnh hưởng runtime |
| `docs/perf/ASSET_AUDIT.csv` (mới) | Kết quả kiểm kê asset (top theo tam giác/texture) | Phase 5, deliverable #2 | — |

## Cờ tính năng / cách bật

- `?perf=1` — hiện overlay hiệu năng (dev only, mặc định tắt, không tốn gì khi tắt).
- `?q=low|med|high` — ép cố định 1 mức chất lượng, tắt tự động thích ứng (dùng để so sánh benchmark).
- `?iso=nothumbs,nomain,nopost` — cô lập từng phần render để tìm nghẽn cổ chai (chỉ chẩn đoán, không phải bản sửa).

## Kết quả đo được

- 55/55 unit + property test qua (`npm test`), xác nhận ổn định qua nhiều lần chạy lại.
- `npm run build` qua, không lỗi (chunk JS 839 kB / gzip 230 kB — cảnh báo kích thước, không phải lỗi).
- Tam giác `knight.glb`: 31.601 (bản Tripo gốc, backup tại `asset-src/other/knight_31k_pre_simplify.glb`) →
  **12.624** sau khi giảm mặt bằng `gltf-transform simplify --ratio 0.4 --error 0.01` (sai số hình học < 1%
  kích thước model, verify bằng `gltf-transform inspect`: bounding box lệch < 0,01, giữ nguyên material/texture).
  Số "237k→14k" ghi trước đây trong changelog này SAI (không phải số đo của asset này), đã sửa theo số đo thật.
- Tam giác tượng Victoria: 3.798–3.800 mặt/tượng (8 tượng dùng trong CAM 4, dùng chung vật liệu).
- Cỏ/cây: nhiều mesh riêng → 1 draw call (`InstancedMesh`).

## Sửa sau đánh giá độc lập (xem GAME_REVIEW_DOC_LAP.md trên Desktop)

- **CAM 5, lỗi nghiêm trọng đã sửa**: camera CAM 5 (lần sửa trước) đặt Minh và điểm chộp của ma-nơ-canh ra NGOÀI
  khung hình (NDC y ≈ -2,1, trong khi khung hợp lệ là |NDC| < 1). Cảnh kết thúc be2 chỉ còn thấy bàn trống.
  Đã đổi camera sang `(2.7, 2.65, 2.55)` nhắm `(-0.4, 0.85, 0.75)`; đã verify bằng chiếu NDC cho 9 điểm mốc
  (ghế/thân/đầu Minh, MQ_A/B/C, bàn, cột CRT, góc hóa sáp) đều |NDC| < 0,95 trước khi chốt.
- Bỏ `Retro_Tv` thừa trên bàn CAM 5 (không có trong `createRoom` thật ở vị trí đó); dịch sách về đúng tọa độ
  `createRoom` (-0.55, 0.82, -1.1).
- Sửa comment sai ở `knight.glb` (dòng ~1948): code thực tế vẫn ưu tiên dùng GLB khi nạp được, không "quay lại
  bản code" như comment cũ nói.
- `CAM4_SPOTS[0]` trước đây trùng chính xác `WAX_SPOT` (nơi Minh hóa sáp ở CAM 4 sau be2) — đổi sang
  `(-3.0, 0.9)`, cách WAX_SPOT 3,72 m và cách tượng gần nhất 1,79 m.
- Xóa cột `yaw` chết (giá trị `0.5` không bao giờ dùng) trong `defs` của 8 tượng CAM 4.

## 2026-12-02 — Nhạc nền thích ứng (adaptive horror soundtrack)

| File | Việc | Rollback |
|---|---|---|
| `src/music.js` (mới) | AudioDirector: nhạc theo đêm, lớp theo camera (lọc CCTV), trạng thái CALM→CRITICAL/PRE_SCARE/IMPACT/AFTERMATH, im lặng động, nhạc kết thúc, bảng debug `?audiodbg=1` | Xoá file + các lời gọi `music.*` trong `main.js` |
| `src/audio.js` | Master + 8 bus; định tuyến âm tổng hợp sẵn có vào bus; tiếng phòng đặt trong không gian (PannerNode); thêm waxStep, jointClick, waxCrack, canvasStretch | `git revert` |
| `src/audio_tracks.js` (sinh tự động) | Bảng track: đường dẫn ogg/m4a, LUFS đo được | Sinh lại bằng `tools/audio/process.py` |
| `src/main.js`, `index.html` | Gắn vòng đời âm thanh; thanh Nhạc nền / Hiệu ứng, "Giảm tiếng hù"; nút GHI CÔNG | `git revert` |
| `public/assets/audio/` (mới) | 14 track, 9,0 MB OGG + 14 MB M4A dự phòng | Xoá thư mục: game về âm tổng hợp |
| `tools/audio/` (mới) | Tải itch.io, đo, mã hoá, test nối vòng lặp, manifest | — |
| `docs/audio/`, `asset-src/audio/{manifests,licenses}/` | Báo cáo chọn nhạc, mapping, triển khai, QA, giấy phép | — |

## 2026-12-02 — Soundscape kinh dị phi nhạc tính (thay nhạc nền)

| File | Việc | Rollback |
|---|---|---|
| `src/music.js` | Bỏ nhạc trong lúc chơi/kết thúc; drone theo đêm, room tone + hum phòng bảo vệ, 2 lớp CCTV, `MicroDirector` (22 sự kiện, không gian, chống lặp, hoãn khi hù) | `git revert` |
| `src/audio.js` | Thêm bus `spatial`; PannerNode đi vào bus này | `git revert` |
| `src/main.js`, `index.html` | Foley theo bước chân thật (tượng CAM 4, Roaming, ma-nơ-canh), khớp sáp khi quay đầu, tranh sau lưng thở/thì thầm; thanh "Âm nền"; ghi công mới; bỏ nhạc thắng ở good ending | `git revert` |
| `public/assets/audio/{roomtone,drone,microevents,entities,electronics,environment}/` | 32 file mới (3,1 MB OGG) | Xoá thư mục |
| `public/assets/audio/{music,ambient,tension,cinematic}` (13 track nhạc) | Gỡ khỏi runtime (bản gốc vẫn trên đĩa) | `python tools/audio/process.py` |
| `tools/audio/process_soundscape.py`, `prune_tracks.py` | Mã hoá + biến đổi, gỡ track không dùng | — |
| `docs/audio/HORROR_AUDIO_LIBRARY.md`, `SOUNDSCAPE_MAPPING.json`, `HORROR_SOUNDSCAPE_IMPLEMENTATION.md`, QA bổ sung | Tài liệu | — |
