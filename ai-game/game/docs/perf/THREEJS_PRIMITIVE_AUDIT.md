# Rà soát vật thể còn dựng bằng Three.js primitive — ứng viên thay bằng model 3D

Quét toàn bộ `new THREE.(Box|Cylinder|Sphere|Cone|Torus|Lathe|Extrude|Shape)Geometry` trong `src/world3d.js`
(~159 lần gọi). Phân loại theo việc có nên thay bằng GLB hay không.

## Đã thay trong lượt này

| Vật thể | Vị trí | Việc đã làm |
|---|---|---|
| Cột đèn đường CAM 1 (2 vị trí, sân sau bảo tàng) | `createCam1`, quanh dòng 1700 | Thêm fallback `Gas_Street_Lamp.glb` (asset đã có sẵn, dùng ở nơi khác) qua `loadProp`/`placeProp`, ẩn code khi model nạp được, giữ `PointLight` thật riêng. |

## KHÔNG nên thay — có khớp nối/animation, đổi sẽ vỡ logic

| Vật thể | Vị trí | Vì sao giữ code |
|---|---|---|
| Ma-nơ-canh (`createMannequin`, mọi tượng Victoria, Minh) | dòng 256-345 | Có cấu trúc xương khớp (`arms.sh/el/hand`, `neck`, `head` là `THREE.Group` lồng nhau) để `poseMannequin` xoay khớp theo animation. Model GLB liền khối (như `knight.glb`) không tách được khớp này. |
| Hiệp sĩ (`createKnightStatue`, dòng ~550-640) | tay cầm vũ khí tách rời theo `k.hand`/`weaponGroup`, cần đặt vũ khí theo hướng tay. Model Tripo (`knight.glb`) là khối liền, không có khớp — đã dùng làm fallback khi đủ (tượng tĩnh, không cử động), còn code giữ lại cho trường hợp cần phân biệt vũ khí/animate. |
| Minh (nhân viên bảo vệ) phần torso/shoulders/head dựng tay | CAM 5, dòng ~2715-2721 | Đây chỉ là bản tạm hiện ngay lập tức trước khi `security_male.glb` (có skeleton, 80+ khớp) nạp xong và thay bằng xương thật — đã có fallback đúng chuẩn, không cần sửa. |
| Cánh tay ma-nơ-canh thò từ bụi (CAM 1 Anomaly) | dòng ~1714-1737 | Animation theo khớp vai/khuỷu/tay cho hiệu ứng rùng rợn cụ thể, kích thước nhỏ có chủ đích (xem đánh giá độc lập trước). Không có asset "cánh tay rời" tương ứng. |

## KHÔNG nên thay — kiến trúc phòng/kết cấu lớn

| Vật thể | Vị trí | Vì sao giữ code |
|---|---|---|
| Tường, sàn, trần, trần vòm, gờ tường (phòng bảo vệ, hành lang CAM 2, CAM 1 mặt tiền) | nhiều nơi | Kết cấu kiến trúc cỡ lớn, cần khớp chính xác với kích thước phòng (đã đồng bộ giữa `createRoom`/`createCam5` ở lượt trước). Thay bằng 1 GLB khối kiến trúc sẽ mất khả năng chỉnh kích thước linh hoạt và tăng draw call không cần thiết so với vài mặt phẳng. |
| Cửa gỗ khép hờ (CAM 2 hành lang, dòng ~1886-1900) | Có logic `hole`/`hinge` xoay theo góc `ajar` để lộ hốc tối phía sau — cấu trúc thủ tục (procedural), không phải 1 model tĩnh. |

## Ứng viên thật — CÓ THỂ thay, hiện CHƯA có asset khớp sẵn trong repo

| Vật thể | Vị trí | Kích thước code | Vì sao chưa thay |
|---|---|---|---|
| Bàn gỗ dài phòng bảo vệ (`desk`: mặt bàn + diềm + 2 chân) | `createRoom` dòng 1064-1066, `createCam5` dòng 2684-2685 | 4,6 × 0,74 × 1,3 m | `Table.glb` hiện có là bàn trưng bày nhỏ (tủ kính kim cương), không phải bàn làm việc dài kiểu văn phòng bảo vệ. Cần tải thêm 1 model "old wooden desk/office table" nếu muốn thay. |
| Cột màn hình CRT 3×2 (`stack`, khung ngoài khi `Retro_Tv.glb` chưa nạp hoặc cho CAM 5) | `createRoom` dòng 1074-1078, `createCam5` dòng 2690-2696 | 0,58×0,48×0,3 m/khối | Phòng chính (`createRoom`) ĐÃ có fallback `Retro_Tv.glb` đúng chuẩn. Riêng CAM 5 (góc trần) vẫn dùng hộp code đơn giản — có thể dùng lại `Retro_Tv.glb` ở đây luôn (cùng asset, chỉ cần thêm `placeProp` giống `createRoom`), không cần tải thêm. |
| Bệ trưng bày tượng bán thân nhỏ, hộp kính (CAM 2 hành lang, dòng 1996-2003) | — | Bệ 0,7×1,05×0,7 m + hộp kính 0,6³ m + tượng bán thân (`SphereGeometry` scale méo) | Chưa có model "bục trưng bày tượng bán thân trong hộp kính" nào khớp. `Vitrine.glb`/`GlassBox.glb` có hình dạng khác (tủ đứng, không phải bục thấp có nắp kính). Cần tải thêm nếu muốn thay. |
| Chùm chìa khóa dựng code dự phòng (phòng bảo vệ, dòng 1123-1125) | — | Vòng + 3 răng chìa khóa nhỏ | Đã CÓ fallback đúng chuẩn (`Keys.glb`, từ `stylized_low_poly_key_bunch.glb`) — mục này chỉ là code hiện tạm trước khi model nạp, không cần sửa thêm. Ghi vào đây để không nhầm là "chưa xử lý". |

## Tổng kết

- 1 ứng viên thật đã xử lý ngay (cột đèn CAM 1).
- 2 ứng viên thật cần tải thêm model mới nếu muốn thay (bàn gỗ dài, bệ trưng bày tượng bán thân).
- 1 ứng viên có thể thay ngay bằng asset đã có, nhưng chưa làm vì cần quyết định có đáng đổi đồng bộ với `createRoom` không (cột CRT ở CAM 5) — việc nhỏ, rủi ro thấp, để người yêu cầu xác nhận trước khi đổi vì đang hoạt động ổn.
- Phần lớn các lần gọi primitive còn lại (nhân vật có khớp, kiến trúc phòng, chi tiết thủ tục như cửa khép hờ) không nên thay — thay sẽ làm mất animation hoặc tăng chi phí không cần thiết.
