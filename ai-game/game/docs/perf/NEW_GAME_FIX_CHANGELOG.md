# CHANGELOG — New GAME Fix.md (Night Shift of Horror overhaul)

Tổng kết các commit đã làm từ `New GAME Fix.md` (19 phase gốc, phạm vi rất lớn — nhiều tuần công việc
sáng tạo). Đây là bản tổng kết điều hướng; chi tiết từng quyết định kỹ thuật và nguồn tham khảo nằm trong
`HORROR_AUDIT.md` (nhật ký theo thứ tự thời gian, không sửa lại) ở cùng thư mục.

**Quy tắc đã tuân thủ suốt quá trình:** không sửa `game.js` (luật chơi authoritative), không đổi
`BRAIN_TOTAL`/quota/deadline/điều kiện thắng-thua, mọi thay đổi là presentation (âm thanh, ánh sáng,
animation trình diễn, cinematic ending) — đúng yêu cầu Phase 16 của plan gốc.

## 1. Việc đã làm (có bằng chứng, đã chạy test/build)

| Phase gốc | Việc | Commit |
|---|---|---|
| 7.2 | Âm thanh nền riêng cho mỗi camera (CAM1-5 + phòng bảo vệ thật), chuyển mượt khi đổi camera | `2c34349` |
| 7.3 | "Dynamic silence": dìm âm nền trước/trong 3 sự kiện lớn (Painting_Woman, CAM4 bị phá, Lunge), tự phục hồi dần | `2c34349` |
| 3.3 | Âm thanh ngẫu nhiên rất nhỏ phía sau khi ngồi quay lưng (70% im lặng, RNG tách biệt khỏi gameplay) | `04c915b` |
| 9.2 | Fly_Brain: 2 lớp âm (relay điện tử + mô sinh học), không còn giống power-up thường | `3c3b26e` |
| 11 | Hạ tầng `horrorLevel(0-5)` điều phối âm thanh theo mức độ sợ (sẵn sàng dùng, chưa gọi ở đâu) | `3c3b26e` |
| 15 | **Sửa lỗi thật**: Reduced Flash Mode tự nhận "≤3Hz" nhưng thực tế 4Hz — đã sửa đúng công thức | `90f7657` |
| 10 | Audit: logic Roaming_Scare/Lunge đã đúng chuẩn kỹ thuật, không cần sửa | `f9e61c7` |
| 7 (chung) | "Dissonant room tone" (quãng tritone rất nhỏ, trôi tần số chậm) + hạ mức ambience để tăng tương phản với jumpscare | `1cbb032` |
| 6.2 | Màn hình CRT là nguồn sáng chính của phòng bảo vệ; giảm đèn đỏ lấn át | `e9febc5` |
| 12.1 | Ending be1: cấu trúc "look-delay-reveal" thay cho "mặt lớn trôi nổi ngay từ đầu" | `8502213` |
| 12 (audit) | Xác nhận be2 (3D) và be3 đã đúng nguyên tắc "helplessness"/trì hoãn từ trước, không cần sửa thêm | `6b4eedd` |

Ngoài phạm vi `New GAME Fix.md` nhưng làm cùng lượt (từ yêu cầu trước đó, liên quan tài sản game):

| Việc | Commit |
|---|---|
| Sửa lỗi nghiêm trọng: camera CAM5 làm Minh/ma-nơ-canh ra ngoài khung hình ở ending be2 | `befa745`, `cd01137` |
| Đưa 209 file model 3D gốc từ Downloads vào repo, kèm mapping đầy đủ nguồn gốc | `30d43c9` |
| Thay cột đèn CAM1, bàn gỗ, bệ trưng bày bằng model 3D thật thay primitive code | `97576d1`, `1b42b5c` |
| Gỡ 6 file >100MB khỏi lịch sử git (bị GitHub từ chối push), giữ trên đĩa + .gitignore | `cce6cb4` |

## 2. Việc đã THỬ nhưng từ chối áp dụng (có lý do kỹ thuật, không phải bỏ qua)

- **Off-center camera framing cho CAM5** (Phase 6.3): tính toán cho thấy mọi phương án đủ lệch tâm để có
  ý nghĩa thẩm mỹ đều làm 2 điểm mốc quan trọng (đường đi ma-nơ-canh) rơi ra ngoài khung hình. Giữ nguyên
  camera đã xác minh đúng từ lượt sửa lỗi trước đó.

## 3. CHƯA làm — đa số phạm vi gốc (cần người chơi thật góp ý, không thể tự quyết)

- Phase 2: Horror Director/tension state machine có kiến trúc riêng (hiện chỉ gọi hàm rời rạc).
- Phase 3.1/3.2/3.4/3.5: vật liệu cũ, ánh sáng chi tiết hơn, ảnh cựu bảo vệ, CRT thứ 6.
- Phase 4: thiết kế chi tiết riêng cho animation/composition từng camera.
- Phase 5: sửa vật liệu sáp, rig nhân vật — cần Blender, không có trong máy này.
- Phase 8: phân loại hiệu ứng CCTV analog theo loại sự kiện.
- Phase 12.2-12.4: storyboard chi tiết thêm cho be2/be3/good (ngoài phần đã xác nhận đạt chuẩn ở mục audit).
- Phase 13: thử nghiệm cân bằng gameplay — **chủ động không làm**, cần quyết định thiết kế của người chơi.
- Phase 17.3-17.5: QA bằng ảnh chụp, playtest người thật.
- Phase 18 Stage 4-11.

## 4. Trạng thái kiểm thử

- `npm test`: 55/55 PASS ở mọi commit trong danh sách trên (chạy lại sau mỗi thay đổi).
- `npm run build`: thành công, không lỗi, ở mọi commit.
- **Chưa xác nhận bằng cách nghe/xem trực tiếp** — tất cả thay đổi âm thanh/ánh sáng/cinematic ở trên
  mới chỉ đúng về mặt kỹ thuật (test/build qua, không vi phạm nguyên tắc), CHƯA có xác nhận "nghe hay
  hơn"/"đáng sợ hơn" từ người chơi thật. Đây là giới hạn thật của việc không có công cụ render ảnh/âm
  thanh để tự nghe trong môi trường này.

## 5. Khuyến nghị bước tiếp theo

Phần lớn giá trị còn lại của plan là cảm nhận chủ quan. Đề xuất: tự chơi 1 đêm đầy đủ, nghe ambience mới
ở từng camera, xem ending be1 mới, góp ý cụ thể (âm lượng, tần số, màu sắc) — từ đó mới nên tiếp tục làm
mù các phase còn lại, tránh đoán sai hướng thẩm mỹ nhiều lần.
