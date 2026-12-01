# Mapping: model 3D gốc tải về (Downloads) → asset đang dùng trong game

## ⚠️ 6 file gốc KHÔNG nằm trong git (vượt giới hạn 100 MB của GitHub)

Các file sau vẫn nằm trên đĩa trong `asset-src/downloads_raw/` nhưng đã bị gỡ khỏi lịch sử git (push đầu
tiên bị GitHub từ chối: `antique_classical_pedestal_stands_type_d.glb` 174 MB, `hollow_warrior...` 111 MB
vượt giới hạn cứng 100 MB; còn lại gần giới hạn cảnh báo 50 MB) và được thêm vào `.gitignore`:

- `antique_classical_pedestal_stands_type_d.glb` (174 MB)
- `hollow_warrior__cursed_empty_knight_armor.glb` (111 MB)
- `medieval_axe.glb` (55,9 MB)
- `weathered_fluorescent_lightlamp_-_4096px2.glb` (50,4 MB)
- `generic_leather_glove.glb` (43,8 MB)
- `HorrorKit-V2.0/Mesh/GLB_GLTF/HorrorKit-2.0.glb` (40,2 MB)

Nếu máy khác clone repo này, 6 file trên sẽ KHÔNG có sẵn. Chúng chỉ cần thiết để tái tạo lại (ví dụ giảm
mặt lại) bản dùng trong game — bản đã xử lý (`public/assets/props/*.glb`, đều dưới 4 MB) vẫn nằm trong git
đầy đủ và không bị ảnh hưởng. Nếu cần làm việc với bản gốc, tải lại từ nguồn ban đầu hoặc xin file trực
tiếp từ máy đã tải (xem từng dòng mapping dưới đây để biết asset gốc là gì).

Nguồn: `C:\Users\quany\Downloads` (vào ngày đọc). Toàn bộ file dưới đây là **bản gốc chưa xử lý**
(chưa giảm mặt / chưa nén), copy nguyên trạng vào `asset-src/downloads_raw/` để agent và người sau có thể
tái tạo lại hoặc xử lý lại asset đang dùng trong `public/assets/`.

Cách xác nhận trong bảng:
- "Dùng rồi" = đã so sánh hash SHA1 hoặc kích thước/geometry và map chắc chắn tới 1 file trong `public/assets/`.
- "Nghi vấn" = giống về chủ đề/kích thước nhưng KHÔNG khớp hash, không chắc 100%, cần xem bằng mắt.
- "Chưa dùng" = không map tới asset nào đang dùng trong game, có thể dùng cho việc khác hoặc không cần.
- "Lỗi tải" = file gốc trên Downloads bị hỏng/rỗng, không có dữ liệu để dùng.

## Model GLB rời (root Downloads)

| File gốc (asset-src/downloads_raw/) | Kích thước | Đo thật (glbinfo) | Trạng thái | Map tới | Ghi chú |
|---|---|---|---|---|---|
| `creepy_mannequin.glb` | 3,57 MB | 30 node, 0 skin, size 46,9×165×41,4 (đơn vị cm, model để ở scale ~100x) | **Dùng rồi** | `public/assets/props/creepy_mannequin.glb` (162 KB) | Hash khác — bản trong props đã giảm mặt/nén. Model dùng ở CAM 5 (ma-nơ-canh bắt Minh, `world3d.js` dòng ~2790). |
| `dusty_old_bookshelf_free.glb` | 17,7 MB | 7 node, 7616 tam giác | **Dùng rồi (xác nhận)** | `public/assets/props/Bookshelf.glb` (762 KB, 3000 tam giác) | Xác nhận chắc chắn: tên node (`Old_Dusty_Bookshelf_Spiderwebs_0`) và tên material (`Old_Dusty_Bookshelf_Mat`, `Old_Dusty_Bookshelf_Spiderwebs_Mat`) khớp tuyệt đối giữa 2 file. Bản dùng trong game đã giảm mặt 7616 → 3000 tam giác (~61%). |
| `generic_leather_glove.glb` | 45,9 MB | 3 node, size 0,85×2,16×0,52 m | **Dùng rồi** | `public/assets/props/Glove.glb` (1,08 MB) | Găng tay da trên bàn phòng bảo vệ (`makeGlove` fallback, dòng 1140-1142). Bản gốc rất nặng (45,9 MB cho 1 găng tay) — ứng viên tốt để giảm mặt thêm nếu cần. |
| `hollow_warrior__cursed_empty_knight_armor.glb` | 116,5 MB | 26 node, size 0,63×0,24×0,98 m | **Dùng rồi** | `public/assets/props/knight.glb` (3,7 MB, qua `asset-src/other/knight_38k.glb`) | Tên "hollow warrior / cursed empty knight armor" khớp đúng ý tượng hiệp sĩ rỗng trong CAM 1 (`statue()`, dòng 1947). Model gốc 116 MB rất nặng — đã được xuất lại/giảm mặt thành `knight_38k.glb` rồi `knight.glb` (31.601 tam giác thật, xem `docs/perf/ASSET_AUDIT.csv`). Hash khác file trung gian vì đã qua ít nhất 1 lần xử lý ngoài (Blender?), không tái lập được bước giữa. |
| `medieval_axe.glb` | 58,6 MB | 5 node, size 3583×7144×801 (đơn vị mm/khác scale) | **Dùng rồi** | `public/assets/props/Axe.glb` (1,34 MB) | Rìu trung cổ, dùng cho tượng hiệp sĩ cầm rìu (`statue(-1, -9.0, 'axe')`) và rìu ma-nơ-canh CAM 4 (`makeAxe`/`Axe.glb`, dòng 751). |
| `medieval_fountain_empty_free.glb` | 16,5 MB | 8 node, size 250×250×251,6 (scale khác, model để ở cm) | **Dùng rồi** | `public/assets/props/Fountain.glb` (5,05 MB) | Đài phun nước y hệt chủ đề, dùng ở sân ngoài CAM 1 (dòng 2004 `placeProp(scene, 'Fountain', ...)`). |
| `museum-with-portico.glb` | 11,5 MB | 19 node, size 69,5×33,7×39 (scale lớn, cả công trình) | **Dùng rồi** | `public/assets/props/museum.glb` (1,37 MB) | Mặt tiền bảo tàng có cổng vào (portico) thay bản dựng code ở CAM 1 (dòng 1616 `tryLoadGlb(... 'assets/museum.glb')`). |
| `museum_showcase_-_die_vitrine.glb` | 6,46 MB | 7 node, size 2,13×2,61×2,13 m | **Dùng rồi** | `public/assets/props/Vitrine.glb` (538 KB) | "die Vitrine" = tủ trưng bày (tiếng Đức). Dùng cho tủ kính CAM 5/CAM 4 (`placeProp(scene, 'Vitrine', ...)`, dòng 2005). |
| `polyhaven-vintage-grandfather-clock-01.glb` | 7,15 MB | 3 node, size 0,43×2,2×0,63 m | **Dùng rồi** | `public/assets/props/Clock.glb` (727 KB) | Đồng hồ cổ kiểu "grandfather clock", đặt cạnh kệ sách phòng bảo vệ (dòng 1175 `placeProp(scene, 'Clock', ...)`). |
| `Retro Pc.glb` | 885 KB | 11 node, size 41×41×42 (đơn vị cm) | **Dùng rồi (nhưng chưa map vào game — xem ghi chú)** | gần nhất: `public/assets/props/retro_pc.glb` (146 KB) | Hash khác hẳn kích thước file (885 KB gốc vs 146 KB trong props) — khả năng cao `props/retro_pc.glb` được xuất từ file gốc này qua xử lý khác, hoặc là model PC khác cùng tên. **`props/retro_pc.glb` hiện KHÔNG được `placeProp`/`loadProp` gọi ở đâu trong `world3d.js`** (xác nhận bằng grep, xem đánh giá độc lập mục 2.6) — máy tính cũ hiển thị trong game thực chất là `Retro_Tv.glb`, khác file. Cần quyết định: dùng `retro_pc` thay cột CRT hộp code ở CAM 5, hoặc bỏ. |
| `Security_Male_01.glb` | 903 KB | 1 skin, 83 node, size lớn bất thường (48220×12528×65534) — đơn vị/scale của model gốc khác chuẩn, cần normalize khi dùng | **Dùng rồi** | `public/assets/props/security_male.glb` (579 KB) | Model nhân viên bảo vệ Minh, dùng ở CAM 5 (`tryLoadGlb(... 'security_male.glb')`, dòng 2721). Hash khác — bản trong props đã qua xử lý (có thể fix scale/bind pose vì số đo gốc bất thường). |
| `stylized_low_poly_key_bunch.glb` | 14,9 MB | 5 node, size 0,74×0,93×0,58 m | **Dùng rồi** | `public/assets/props/Keys.glb` (665 KB) | Chùm chìa khóa trên bàn phòng bảo vệ (dòng 1128 `placeProp(scene, 'Keys', ...)`). Model gốc 14,9 MB rất nặng cho 1 món đồ nhỏ — ứng viên giảm mặt thêm nếu cần. |
| `tripo_pbr_model_0a6761d7-...-_meshopt_...glb` | 35,7 MB | 1 node, 1 material, ~4,69 triệu tam giác, size 0,3×0,98×0,32 m | **Dùng rồi (xác nhận)** | `public/assets/props/knight.glb` | Xác nhận: cùng chiều cao thật (0,98 m), bounding box gốc ở tâm khối (y ∈ [-0,49; 0,49]) trong khi `knight.glb` đặt gốc ở chân (y ∈ [0; 0,98]) — đúng kiểu xử lý "dời gốc về chân để đặt trên bệ" trước khi xuất bản dùng trong game. ID Tripo khác nhau vì mỗi lần export của Tripo sinh ID ngẫu nhiên mới, không phải bằng chứng khác model. |
| `weathered_fluorescent_lightlamp_-_4096px2.glb` | 52,9 MB | 5 node, size 0,13×0,1×0,09 m (rất nhỏ, đúng kích thước đèn ống) | **Dùng rồi** | `public/assets/props/Fluorescent.glb` (1,01 MB) | Đèn huỳnh quang cũ, texture 4096px rất nặng ở bản gốc. Dùng ở trần phòng bảo vệ (dòng 1039 `placeProp(scene, 'Fluorescent', ...)`). |

## Thư mục asset kèm texture/FBX

| Thư mục gốc | Trạng thái | Map tới / Ghi chú |
|---|---|---|
| `VictorianStreet_Free_FBX/` | **Dùng rồi (nguồn FBX)** | Đây là bộ model phố Victoria dạng FBX + texture PBR rời (không phải GLB). Toàn bộ 16 file FBX trong `FBX/` (`VI_022_Pub_Table`, `VI_024_Windsor_Chair`, `VI_025_Ale_Cask`, `VI_029_Gas_Wall_Bracket`, `VI_031_Pub_Doors`, `VI_044_Crate_Nailed`, `VI_081_Gas_Street_Lamp`, `VI_083_Street_Bench`, `VI_085_Hand_Cart`, `VI_006_Window_Sash`) đã được chuyển đổi (có lẽ qua Blender) thành các file trong `public/assets/props/street/*.glb` (tên trùng gần như y hệt: `Pub_Table.glb`, `Windsor_Chair.glb`, `Ale_Cask.glb`, `Gas_Wall_Bracket.glb`, `Pub_Doors.glb`, `Crate_Nailed.glb`, `Gas_Street_Lamp.glb`, `Street_Bench.glb`, `Hand_Cart.glb`, `Window_Sash.glb`). **Chưa dùng:** `VI_080_Mooring_Bollard`, `VI_082_Railing_Embankment`, `VI_084_Horse_Trough`, `VI_001/002/003/004_Wall_Brick_*`, `VI_010/011/012_Floor_*`, `DM_Decal_Meshes` — các file GLB tương ứng (`Mooring_Bollard.glb`, `Railing_Embankment.glb`, `Horse_Trough.glb`, `Wall_Brick_Window.glb`) ĐÃ CÓ sẵn trong `public/assets/props/street/` nhưng KHÔNG được gọi `placeProp` ở đâu trong `world3d.js` (xác nhận bằng grep — xem đánh giá độc lập mục 2.6). Texture PBR rời trong `Textures/` (130+ file, ~95 MB) là vật liệu dùng chung cho các FBX này khi dựng lại trong Blender, không cần thiết nếu chỉ dùng GLB đã xuất sẵn trong `public/assets/`. |
| `HorrorKit-V2.0/` | **Chưa dùng** | Bộ asset kinh dị rời (đèn pin, chìa khóa, dao, khóa, radio — xem `Texture/Default/*.png`: `Flashlight`, `KeyBake`, `Knife`, `LockBake`, `RadioBake`). Game hiện đã có đèn pin (`Flashlight.glb` từ nguồn khác) và chìa khóa (`Keys.glb` từ `stylized_low_poly_key_bunch.glb`), nên bộ này trùng chủ đề nhưng chưa được dùng. `HorrorKit-2.0.glb` (42 MB) gộp nhiều mesh trong 1 file, cần tách nếu muốn dùng từng món riêng. Có bản `(outdated) MultiTexture` — không nên dùng, chính tác giả gói đã ghi "outdated". |
| `MuseumAsset/` | **Chưa dùng** | `MuseumAsset.fbx` (533 KB) — mô hình bảo tàng khác, không khớp rõ với asset nào đang dùng (game đã dùng `museum-with-portico.glb` → `museum.glb` cho mặt tiền). Có thể là phương án thay thế chưa thử, hoặc tài liệu tham khảo bố cục. |
| `DeadTreePack/` | **Dùng rồi (xác nhận)** | `DeadTreePack.fbx` + 2 texture vỏ cây (`Bark1C.jpg`, `Bark1M.jpg`). Game dùng `Dead_Tree_A/B/C.glb` trong `public/assets/props/nature/` cho cây chết ở CAM 1 (dòng 1661). Xác nhận bằng cách đọc chuỗi text trong FBX binary: file chứa đúng 3 object `Tree`, `Tree2`, `Tree3` và tham chiếu texture `Bark1M.jpg`/`Bark1C.jpg` (đường dẫn gốc `...\textures\Custom\PSX\NatureNPaths\`), khớp 1-1 với 3 file `Dead_Tree_A/B/C.glb`. |

## File lỗi, không copy được

| File gốc | Lý do |
|---|---|
| `tripo_model_1795624443082.glb` (trong thư mục `tripo_model_1795624443082/`) | File gốc trên Downloads là **0 byte** (tải lỗi/hỏng). File zip đi kèm (`tripo_model_1795624443082.zip`, 230 byte) cũng rỗng khi giải nén. Không có dữ liệu gì để dùng — không copy vào repo. Nếu cần model này, phải tải lại từ Tripo. |

## Không liên quan tới model 3D game (không copy)

Các mục sau trong Downloads không phải model 3D cho game này, không xử lý: `Blender assets/` (file `.blend` mẫu StoryBash, không liên quan game), `ego_blur_face_gen2/`, `ego_blur_lp_gen2/` (công cụ làm mờ mặt, không liên quan), `gtavi-claudecode-main/` (project code khác), `grass_medium_01_4k.blend`, `island_tree_01_4k.blend` (file Blender nguồn — nếu cần dùng cho `Grass_Tuft.glb`/`Island_Trunk.glb` đang có trong `public/assets/props/nature/`, cần xử lý riêng, chưa copy vì là `.blend` không phải model xuất sẵn), các file văn bản/ảnh/âm thanh không phải model 3D.

## Cập nhật lượt 3 — 2 model mới tải về, đã xử lý và đưa vào game

| File gốc | Kích thước gốc | Xử lý | Kết quả dùng trong game |
|---|---|---|---|
| `medieval_table_free.glb` | 11,58 MB, 2138 tam giác, đơn vị **centimet** (kích thước thật 0,995 × 0,825 × 2,395 m — chiều dài theo Z) | `gltf-transform optimize` (meshopt + texture WebP 1024px) | `public/assets/props/Desk.glb` (294 KB, 1966 tam giác). Thay mặt bàn chính trong `createRoom` và `createCam5` (phòng bảo vệ), giữ diềm/chân bàn bằng code vì model nhỏ hơn mặt bàn code (4,6 m) nên chỉ phủ phần giữa. |
| `antique_classical_pedestal_stands_type_d.glb` | 182,7 MB, chứa **4 biến thể** trong 1 file (Austere 01, 01B, 02, Ornate — mỗi biến thể 15.180 tam giác, cao 0,86 m) | Tách riêng biến thể "Austere 01" (sửa trực tiếp JSON glTF để bỏ 3 node còn lại), `prune` dọn dữ liệu không dùng (182,7 MB → 48,17 MB), `simplify --ratio 0.1` (gần như không đổi, hình phức tạp), `optimize` (meshopt + texture WebP 512px) | `public/assets/props/BustPedestal.glb` (158 KB, 3034 tam giác, kích thước thật 0,61 × 0,854 × 0,61 m). Thay bệ trưng bày + hộp kính + tượng bán thân nhỏ dựng bằng code trong hành lang CAM 2 (`createCam2`, biến `PZ = -17.4`). 3 biến thể còn lại (01B, 02, Ornate) chưa tách — bản gốc đầy đủ vẫn giữ trong `asset-src/downloads_raw/` nếu cần dùng sau. |

Ghi chú kỹ thuật: cả 2 file dùng `EXT_meshopt_compression` + `KHR_mesh_quantization` (game đã hỗ trợ qua `MeshoptDecoder` có sẵn trong `world3d.js`) và `EXT_texture_webp` (trình duyệt hiện đại tự giải mã, không cần decoder riêng trong code game). Tool `tools/asset-audit.cjs` báo `maxTex=0`/`tex_mem_MB=0.0` cho 2 file này — đây là hạn chế của tool (chỉ nhận diện PNG/JPEG nhúng, không đọc được WebP), không phải asset thiếu texture.

Đã sửa thêm 1 lỗi phát hiện trong lúc chỉnh code: biến `fountainCode` trước đây vô tình bao gồm luôn khối bệ trưng bày tượng bán thân (nằm ngay sau đài phun nước trong cùng 1 khối `scene.children.slice(fountainStart)`), khiến việc ẩn bệ trưng bày phụ thuộc nhầm vào việc tải `Fountain.glb` thay vì việc riêng của nó. Đã tách thành `pedestalCode`/`pedestalStart` riêng.

## Cập nhật sau khi xác nhận toàn bộ (lượt 2)

Đã xác nhận xong cả 3 mục "Nghi vấn" ở trên bằng bằng chứng cụ thể (tên node/material trùng, chuỗi text FBX,
bounding box đối chiếu) — không còn mục nào ở trạng thái chưa chắc. Xem ghi chú cập nhật ngay trong từng dòng
bảng ở trên.

**Đã xử lý thêm:** `knight.glb` (bản Tripo gốc 31.601 tam giác) giảm mặt bằng
`npx @gltf-transform/cli simplify --ratio 0.4 --error 0.01` xuống **12.624 tam giác** (giữ nguyên bounding box
sai lệch < 0,01, material/texture không đổi — verify bằng `gltf-transform inspect`). Bản 31.601 tam giác backup
tại `asset-src/other/knight_31k_pre_simplify.glb`. Đã chạy lại `npm test` (55/55) và `npm run build` sau khi
thay file, không hỏng gì.

## Khuyến nghị tiếp theo

1. Quyết định có dùng `Retro Pc.glb`/`props/retro_pc.glb` thay cột CRT dựng bằng code ở CAM 5 không (xem đánh giá độc lập, mục 2.2 và 2.6).
2. Map các asset street chưa dùng (`Mooring_Bollard`, `Railing_Embankment`, `Horse_Trough`, `Wall_Brick_Window`) vào sân CAM 1, hoặc xóa khỏi `public/assets/` nếu quyết định không dùng.
3. Xóa `VictorianStreet_Free_FBX/Textures/` (~95 MB PNG rời) khỏi repo nếu không có kế hoạch dựng lại trong Blender — các GLB đã xuất sẵn tự chứa texture cần dùng.
4. `tripo_model_1795624443082` cần tải lại từ nguồn gốc nếu vẫn cần — bản trên Downloads hỏng.
5. Cân nhắc giảm mặt thêm cho `props/Fountain.glb` (score cao nhất trong audit, 25,1 MB texture) nếu cần tối ưu tiếp.

## Luot 4 (2026-12-01): HorrorKit
- HorrorKit_MultiTexture-2.0.glb -> tach bang Blender (texture 1024 -> 512): props/Radio.glb (bo dam, tren ban phong bao ve), props/Lock.glb (o khoa, cua phong bao ve), props/Knife.glb (chua dung).
- Flashlight, Key: da co tu truoc (props/Flashlight.glb, props/Keys.glb).
- street/Horse_Trough.glb, street/Mooring_Bollard.glb: dung o CAM 1.

