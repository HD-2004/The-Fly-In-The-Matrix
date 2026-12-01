# Character Deformation QA

Nguồn số liệu: `asset-src/rig/<id>/report.json`, bảng đầy đủ ở `CHARACTER_RIGGING_AUDIT.csv`.
Chỉ số stretch = cạnh dài nhất sau pose / ban đầu (tư thế cực đoan). Đây là giá trị lớn nhất của một cạnh, không phải trung bình.

| id | lớp | weight | lr_leak | legs_cross | head | vai | khuỷu | hông | gối |
|---|---|---|---|---|---|---|---|---|---|
| c00 | A | geodesic | 0.0015 | 0.0047 | 1.03 | 18.1 | 10.2 | 4.7 | 3.5 |
| c01 | A | geodesic | 0.0033 | 0.0137 | 1.91 | 25.1 | 13.9 | 10.6 | 8.6 |
| c02 | D | geodesic | 0.0028 | 0.0105 | 2.18 | 32.0 | 30.8 | 21.2 | 11.3 |
| c03 | D | geodesic | 0.0020 | 0.0087 | 2.34 | 20.4 | 39.6 | 14.8 | 11.9 |
| c04 | A | auto | 0.0429 | 0.0548 | 1.20 | 8.8 | 9.1 | 3.6 | 3.7 |
| c05 | D | auto | 0.0470 | 0.0696 | 1.28 | 5.3 | 10.0 | 3.5 | 3.5 |
| c06 | A | auto | 0.0361 | 0.0720 | 1.23 | 11.0 | 7.7 | 5.9 | 8.2 |
| c07 | D | geodesic | 0.0009 | 0.0043 | 1.32 | 24.1 | 38.3 | 8.7 | 9.0 |
| c08 | A | auto | 0.0402 | 0.0550 | 1.25 | 9.3 | 8.9 | 4.2 | 2.3 |
| c09 | D | auto | 0.0281 | 0.0875 | 1.27 | 7.5 | 9.4 | 5.3 | 3.4 |
| c10 | A | auto | 0.0190 | 0.0572 | 1.17 | 8.5 | 8.8 | 4.7 | 2.4 |
| c11 | A | auto | 0.0290 | 0.0531 | 1.26 | 11.9 | 12.3 | 6.9 | 4.0 |
| creepy_mannequin | C | rigid | 0.0001 | 0.0001 | 1.00 | 1.0 | 1.9 | 4.1 | 5.2 |

## Kết quả
- GLB: 13/13 qua `check_glb.mjs` (skin, 19 xương, weight sum = 1, clone độc lập, 5 clip).
- Game: test 55/55, build OK.
- Ảnh trong game: mannequin be2 đi/với tay không vỡ skin, không trượt chân (chụp bằng Playwright, 8 khung). CAM 4 hiển thị tượng rig; đầu quay chưa thấy rõ qua ảnh tĩnh nên cần chơi thử.

## Vấn đề đã biết
- Head hầu hết ổn (<=2.3). Vai, khuỷu, hông của lớp D (váy: c02, c03, c07) có stretch cao (20-40). Nguyên nhân: mesh gốc nhiều mảnh rời và cạnh non-manifold (2500-4400 cạnh/mesh), nên cạnh nối giữa các mảnh bị kéo khi pose cực đoan. Walk dùng biên độ nhỏ hơn nhiều nên ít lộ. Chưa sửa.
- c04, c05, c06, c08, c09, c10, c11 dùng weight auto và đạt ngưỡng, nhưng legs_cross 0.05-0.09 cao hơn các nhân vật geodesic.
- c00, c01, c06 cầm gậy: chưa chỉnh riêng.
- Chưa đo chi phí perf.
