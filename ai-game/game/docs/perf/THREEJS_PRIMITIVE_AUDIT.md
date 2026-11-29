# Rà soát vật thể còn dựng bằng Three.js primitive — ứng viên thay bằng model 3D

Quét toàn bộ `new THREE.(Box|Cylinder|Sphere|Cone|Torus|Lathe|Extrude|Shape)Geometry` trong `src/world3d.js`
(~159 lần gọi). Phân loại theo việc có nên thay bằng GLB hay không.

## Đã thay

| Vật thể | Vị trí | Việc đã làm |
|---|---|---|
| Cột đèn đường CAM 1 (2 vị trí, sân sau bảo tàng) | `createCam1`, quanh dòng 1700 | Thêm fallback `Gas_Street_Lamp.glb` (asset đã có sẵn, dùng ở nơi khác) qua `loadProp`/`placeProp`, ẩn code khi model nạp được, giữ `PointLight` thật riêng. |
| Bàn gỗ dài phòng bảo vệ (`desk`) | `createRoom` dòng ~1064, `createCam5` dòng ~2684 | Model mới tải (`medieval_table_free.glb`) xử lý thành `Desk.glb` (294 KB, 1966 tam giác), thay mặt bàn chính. Xem MAPPING.md lượt 3. |
| Bệ trưng bày tượng bán thân (CAM 2 hành lang) | `createCam2` dòng ~1996 | Model mới tải (`antique_classical_pedestal_stands_type_d.glb`, tách 1/4 biến thể) xử lý thành `BustPedestal.glb` (158 KB, 3034 tam giác). Xem MAPPING.md lượt 3. |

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

## Còn lại — có thể thay bằng asset đã có, chưa làm vì cần quyết định

| Vật thể | Vị trí | Vì sao chưa thay |
|---|---|---|
| Cột màn hình CRT 3×2 (`stack`, khung ngoài khi `Retro_Tv.glb` chưa nạp hoặc cho CAM 5) | `createRoom` dòng 1074-1078, `createCam5` dòng 2690-2696 | Phòng chính (`createRoom`) ĐÃ có fallback `Retro_Tv.glb` đúng chuẩn. Riêng CAM 5 (góc trần) vẫn dùng hộp code đơn giản — có thể dùng lại `Retro_Tv.glb` ở đây luôn (cùng asset, chỉ cần thêm `placeProp` giống `createRoom`), không cần tải thêm. |

## Đã có fallback đúng chuẩn, không cần sửa

| Vật thể | Ghi chú |
|---|---|
| Chùm chìa khóa dựng code dự phòng (phòng bảo vệ, dòng 1123-1125) | Đã CÓ fallback đúng chuẩn (`Keys.glb`, từ `stylized_low_poly_key_bunch.glb`) — chỉ là code hiện tạm trước khi model nạp. |

## Tổng kết

- 3 ứng viên thật đã xử lý: cột đèn CAM 1 (asset có sẵn), bàn gỗ dài phòng bảo vệ, bệ trưng bày tượng bán thân (2 model mới tải về, đã giảm mặt/nén và đưa vào `public/assets/`).
- 1 ứng viên còn lại có thể thay ngay bằng asset đã có (cột CRT CAM 5 dùng `Retro_Tv.glb`), chưa làm vì rủi ro thấp nhưng đang hoạt động ổn, để người yêu cầu xác nhận trước.
- Phần lớn các lần gọi primitive còn lại (nhân vật có khớp, kiến trúc phòng, chi tiết thủ tục như cửa khép hờ) không nên thay — thay sẽ làm mất animation hoặc tăng chi phí không cần thiết.
