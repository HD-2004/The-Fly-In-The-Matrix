# HORROR_AUDIT — theo New GAME Fix.md (Night Shift of Horror overhaul)

Phạm vi file gốc: 19 phase, ước tính nhiều tuần công việc sáng tạo (lighting, audio, animation,
cinematic, accessibility, QA). Đây là audit Stage 1 + phần đã triển khai thật trong lượt này
(Stage 2-3, phần hẹp và an toàn nhất: Phase 7.2 Layered Ambience, Phase 7.3 Dynamic Silence).
KHÔNG claim đã hoàn tất toàn bộ plan — xem mục 4 cho danh sách chưa làm.

## 1. Trạng thái thực tế trước khi sửa (Stage 1 — audit)

Đọc trực tiếp `src/audio.js`, `src/main.js` tại commit `cce6cb4` (trước khi sửa lượt này):

- `audio.js`: toàn bộ âm thanh tổng hợp bằng WebAudio (`tone`, `noise`), KHÔNG có lớp ambience phân theo
  camera. `_ambient()` chỉ chạy 1 lần khi `init()`, dùng chung cho mọi màn hình — không phân biệt CAM 1
  (sân mưa) với CAM 3 (phòng tranh yên tĩnh) hay CAM 5 (góc trần phòng bảo vệ).
- `main.js`: `selectCam`/`enterMonitor` chỉ gọi `sfx.switchCam()` (hiệu ứng chuyển kênh ngắn), không có
  âm nền liên tục theo camera đang xem.
- 2 file MP3 trong `sound/` (`SoundDay1AndDay2.MP3`, `SoundDay3.mp3`) không được `audio.js` hay `main.js`
  tham chiếu ở đâu — xác nhận lại phát hiện của đợt review trước.
- Không có "dynamic silence": `painting_start`, `cam4_destroyed`, `roam_lunge` chạy `sfx.jumpscare()`/
  `sfx.smash()`/`sfx.scream()` ngay lập tức, không có khoảng lặng trước hoặc sau.

## 2. Đã triển khai trong lượt này (Phase 7.2 + 7.3, giới hạn)

### Phase 7.2 — Layered ambience theo camera

Thêm `Sfx.setCameraAmbience(cam, { silence })` trong `audio.js`: mỗi camera (1-5, hoặc `null` cho phòng
bảo vệ thật) có 1 hồ sơ âm nền riêng, tổng hợp bằng oscillator/noise có sẵn, không cần asset mới:

| Camera | Hồ sơ âm |
|---|---|
| CAM 1 (sân ngoài) | noise bandpass 3200Hz (mưa) + sine 38Hz (nền trầm xa) |
| CAM 2 (hành lang tượng sáp) | sine 44Hz (vọng âm trầm) + noise lowpass 180Hz rất nhỏ |
| CAM 3 (tranh) | chỉ 1 sine 60Hz cực nhỏ (gain 0,018) — gần như im lặng tuyệt đối |
| CAM 4 (phòng tượng sáp lớn) | sine 33Hz (cộng hưởng phòng lớn) + noise bandpass 900Hz nhỏ |
| CAM 5 (góc trần phòng bảo vệ) | cùng "chữ ký âm" với phòng bảo vệ thật (noise lowpass 220Hz + sawtooth rè CRT 7800Hz) |
| `null` (phòng bảo vệ thật) | dùng nền `_ambient()` đã có từ trước, không thêm lớp riêng |

Gọi từ `main.js` tại 3 điểm camera đổi: `selectCam()`, `enterMonitor()`, và trong `setMode()` khi rời
`monitor` (trả về `null`). Chuyển lớp có fade-out/fade-in (`setTargetAtTime`, ~0,5-0,6s), không cắt đột ngột.

### Phase 7.3 — Dynamic silence (aftermath)

Thêm `Sfx.duckAmbience(amount, recoverMs)`: dìm ambience hiện tại gần về 0 ngay lập tức, tự phục hồi dần
trong `recoverMs`. Gọi tại 3 sự kiện lớn đã có trong `game.emit` (`main.js`):
- `painting_start` → duck 2400ms (ngay trước `sfx.jumpscare()`).
- `cam4_destroyed` → duck 2000ms.
- `roam_lunge` → duck 2200ms.

Đây chỉ là presentation: không sửa `game.js`, không đổi thời điểm/điều kiện các sự kiện này xảy ra, không
thêm gameplay RNG mới. Không vi phạm nguyên tắc Phase 16 ("rendering không tự tạo luật chơi").

### Phase 3.3 — Rear-facing fear (khi ngồi quay lưng, mode 'room')

Thêm `Sfx.maybeRearSound()`: dùng RNG riêng (`_rearRng`, LCG độc lập hoàn toàn khỏi RNG gameplay của
`game.js`), gọi định kỳ 8-16 giây một lần khi `mode === 'room'` (ngồi quay lưng về ghế, chưa bấm quay đầu).
70% số lần KHÔNG phát âm gì (im lặng, đúng yêu cầu "some events must reveal nothing"). 30% còn lại phát 1
trong 4 âm rất nhỏ: tiếng ghế kêu xa, vải sột soạt, 1 tiếng gõ sàn gỗ cô lập, hoặc tiếng gần giống hơi thở.
Không có hậu quả gameplay nào — không trừ điểm, không spawn Anomaly, không đổi `game.js`.

### Phase 9.2 — Fly_Brain presentation

`Sfx.brainOn()` và `brainAlert()` giờ phát 2 lớp chồng: lớp "relay điện tử" (giữ nguyên tone cũ) + lớp
"mô sinh học" (noise lowpass tần số thấp, hơi bất thường) — đúng yêu cầu "unsettling biological component
integrated into an old surveillance system", không phải power-up thông thường. KHÔNG đổi behavior game
(`BRAIN_TOTAL`, độ chính xác 100%, điều kiện khóa) — chỉ đổi âm thanh phát ra.

### Phase 11 — Jumpscare direction (hệ thống hoá, không thay nội dung)

Thêm `Sfx.horrorLevel(0-5)`: điểm gọi tập trung ánh xạ "mức độ sợ" sang 1 combo âm thanh cụ thể, dùng lại
100% các hàm sfx đã có (không tạo âm thanh mới). Đây là hạ tầng để code sau dễ gọi nhất quán — CHƯA thay
các lệnh gọi `sfx.xxx()` rời rạc hiện có trong `main.js` (rủi ro thấp nhất: không đổi hành vi người chơi
đã quen). `horrorLevel()` hiện chưa được gọi ở đâu trong `main.js` — sẵn sàng dùng khi làm Phase 12
(ending cinematic) hoặc Phase 2 (Horror Director) ở lượt sau.

### Phase 15 — Accessibility: sửa lỗi toán học thật trong Reduced Flash

Audit toàn bộ `fx.flash`/`fx.red` trong `main.js`: cả 4 điểm gán đều đã dùng `flashScale()` đúng (không có
lỗi). `fx.noise` (static CRT) là nhiễu ngẫu nhiên liên tục, không phải nhấp nháy định kỳ >3Hz, nên không
thuộc nhóm hazardous flashing — không cần giảm.

Audit `style.css`: `body.reduced-flash .slot.alert { animation-duration: 0.5s; }` dùng `steps(2)`, tức
2 lần đổi trạng thái/chu kỳ → số lần nhấp nháy/giây = 2/duration. Với `duration = 0.5s`, tần số thật là
**4 Hz**, VẪN VƯỢT ngưỡng an toàn 3 Hz mà comment ngay phía trên khai báo là mục tiêu (`/* ... ≤ 3 lần/giây
*/`). Đây là lỗi toán học thật (0.25s gốc = 8Hz, "giảm" xuống 0.5s chỉ còn 4Hz, vẫn vượt), không phải ước
lượng. Đã sửa `duration` thành `0.7s` (2/0.7 ≈ 2,86 Hz, dưới ngưỡng). 2 animation khác (`#screenTitle.glitch`
0.7s, `#paralysis` 0.8s) đã đúng từ trước, không cần sửa.

## 3. Xác minh

- `npm test`: 55/55 pass (không có test nào chạm `audio.js`/`main.js` nên đây chỉ xác nhận KHÔNG làm vỡ
  `game.js`, không xác nhận hiệu ứng âm thanh đúng — cần nghe trực tiếp để xác nhận).
- `npm run build`: thành công, không lỗi.
- KHÔNG tự claim "nghe hay hơn" — đó là đánh giá chủ quan cần người chơi thật xác nhận (xem mục 4,
  PLAYTEST_REPORT chưa làm).

## 4. CHƯA làm — phần lớn của plan (19 phase)

Phạm vi gốc rất lớn. Những phần sau CHƯA được triển khai trong lượt này, trạng thái NOT_TESTED/BLOCKED:

- Phase 2 (Horror Director/tension state machine): chưa có kiến trúc riêng, mới làm thủ công 2 hàm.
- Phase 3.3 (rear-facing fear) đã làm phần âm thanh (xem mục 2). Phase 3.1/3.2/3.4/3.5 (vật liệu cũ, ánh
  sáng CRT, ảnh cựu bảo vệ, CRT thứ 6) CHƯA làm.
- Phase 4 (camera-specific horror design chi tiết cho cả 5 camera: composition, animation nhân vật).
- Phase 5 (wax material, facial design, Blender repair — cần Blender, không có trong máy này).
- Phase 6 (lighting & environmental art toàn diện).
- Phase 8 (CCTV/analog horror presentation: scanline, chromatic aberration theo phân loại sự kiện).
- Phase 9 (Fly_Brain narrative polish).
- Phase 10 (Roaming_Scare redirection — biến thể tư thế/âm thanh).
- Phase 11 (Jumpscare direction hệ thống hoá theo level 0-5).
- Phase 12 (Ending cinematic overhaul be1/be2/be3/good storyboard chi tiết).
- Phase 13 (Gameplay pacing experiments — CHỦ ĐỘNG CHƯA LÀM vì cần tách cấu hình riêng và quyết định
  thiết kế của người chơi, không tự đổi quota/thời lượng).
- Phase 15 (Accessibility audit toàn diện cho mọi hiệu ứng).
- Phase 17 (Testing/QA mở rộng: event scheduling test, camera QA ảnh chụp, playtest thật).
- Phase 18 Stage 4-11.

## 4.5 Phase 10 (Roaming_Scare) — audit riêng, không sửa

Đọc `makeRoamFigure()` (`world3d.js` dòng 1414-1486): logic Approach/Lunge đã dùng ease-in bậc 3
(`k = u*u*u`), quỹ đạo mắt tính theo tỉ lệ bước (`STEP_FACE`), rung Lunge_Hold giới hạn trong phần dư
2,5% mỗi mép khung hình (không lộ mép, không stretch hình học vào camera) — đã đáp ứng đúng yêu cầu
10.2 ("avoid stretching geometry", "avoid excessive camera shake"). KHÔNG tìm thấy lỗi kỹ thuật cần sửa.
Cải thiện thêm (biến thể tư thế/âm thanh mỗi lần lao, Phase 10.3) là việc thẩm mỹ, cần người chơi thật
nghe/xem để góp ý trước khi đổi — không tự làm mù.

## 4.6 Phase 17.1 — Regression test chính thức (sau toàn bộ thay đổi lượt này)

| Lệnh | Kết quả | Thời gian |
|---|---|---|
| `npm test` | 55/55 PASS, 0 FAIL | 900 ms |
| `npm run build` | Thành công, 0 lỗi | 344 ms |
| Kích thước chunk JS | 844,55 kB (gzip 231,91 kB) — tăng ~5 kB so với trước khi thêm code audio (839 kB), không đáng kể | — |

Không có test nào trong `tests/` chạm `audio.js`, `main.js` hay `style.css` — con số 55/55 xác nhận
`game.js`/`view.js` (logic authoritative) không bị ảnh hưởng, KHÔNG xác nhận các hiệu ứng âm thanh/CSS
mới hoạt động đúng như mô tả. Cần nghe/xem trực tiếp để xác nhận phần đó (ghi NOT_TESTED, không bịa).

## 4.7 Áp dụng nguyên tắc thiết kế horror chung (không chép tài sản của game khác)

Theo yêu cầu, đã tra cứu nguyên tắc thiết kế chung của thể loại surveillance/analog horror (FNAF-style)
qua tìm kiếm web — KHÔNG chép âm thanh, hình ảnh, nhân vật hay mã nguồn cụ thể của bất kỳ game nào.
Nguồn tham khảo (nguyên tắc, không phải tài sản):
- ["Tension, Jump Scares, and Chase Sequences"](https://www.gamedeveloper.com/design/creating-horror-through-level-design-tension-jump-scares-and-chase-sequences) (Game Developer) — cấu trúc nhịp sợ.
- ["Creating Tension in Horror Slot Games"](https://horrorbuzz.com/featured-article/sound-design-techniques-creating-tension-in-horror-slot-games/) (HorrorBuzz) — kỹ thuật "room tone" lệch hài hòa nhẹ.
- ["Horror Game SFX Design: Layers, Silence, and Implementation"](https://plugg-supply.net/articles/horror-game-sfx-design-2027) (Plugg Supply) — "dynamic budget": phần lớn thời gian phải yên tĩnh để 1 tiếng động nhỏ cũng đáng chú ý.

2 thay đổi cụ thể áp dụng trong `audio.js`:
1. **Dissonant room tone**: thêm 1 oscillator ở quãng tritone (52Hz × √2 ≈ 73,5Hz — quãng bất hài hòa
   nhất trong âm nhạc) vào `_ambient()`, mức rất nhỏ (gain 0,014), tần số trôi chậm bằng LFO (~14s/chu kỳ)
   để không bị "học quen" như 1 nốt cố định. Mục đích: tạo cảm giác "có gì không ổn" dưới ngưỡng nhận biết
   rõ ràng, đúng tinh thần "museum feels conscious" của bản thiết kế gốc, không phải jumpscare.
2. **Hạ mức ambience theo camera** từ gain 0,16 xuống hằng số `AMB_LEVEL = 0,1`: tăng khoảng cách tương
   phản (contrast) giữa trạng thái "yên tĩnh" và lúc `duckAmbience`/jumpscare xảy ra.

## 4.8 Phase 6 (Lighting) — áp dụng được, Phase 6.3 (camera composition) — thử nhưng KHÔNG áp dụng

Tra cứu thêm nguyên tắc lighting/composition (nguồn: kreonit.com "How Fear Is Designed Visually",
lensviewing.com "Techniques To Build Tension In Film", filmdaft.com về negative space — chỉ nguyên tắc,
không chép tài sản).

**Đã áp dụng (lighting, `createRoom` trong `world3d.js`):**
- Nguyên tắc "CRT monitors as important source of illumination" + "avoid making every light red" khớp
  nguyên văn với cảnh báo trong `New GAME Fix.md` Phase 6.2. Audit thấy: ánh sáng phòng bảo vệ có 2 đèn
  đỏ (`redA` cường độ 3,5, `redB` cường độ 4, bán kính 5m) nhưng KHÔNG có nguồn sáng lạnh đặt đúng tại vị
  trí cột CRT thật — `tube` (nguồn sáng xanh xám duy nhất) đặt ở (0,2; 2,6; -0,6), cách cột CRT thật
  (1,15; -1,8) khá xa.
- Thêm `monitorGlow` (PointLight xanh lạnh 0x8fd8c8, cường độ 4,2, bán kính 3,2m) đặt đúng tại vị trí cột
  CRT (khớp `STACK_POS` dùng ở `createCam5`), có nhấp nháy rất nhẹ mô phỏng quét dòng CRT thật.
- Giảm cường độ/bán kính đèn đỏ (`redA` 3,5→2,2, `redB` 4→2,5; bán kính 5m→3,5m) theo đúng tỉ lệ trong
  cả giá trị khởi tạo và công thức `update()` (đã kiểm tra kỹ để không bị `update()` ghi đè ngược lại giá
  trị cũ — đây là lỗi dễ mắc khi sửa nửa chừng).

**Đã THỬ nhưng KHÔNG áp dụng (camera composition, Phase 6.3 "off-center framing"):**
- Nguyên tắc "đặt chủ thể lệch tâm, chừa negative space 1 bên" rất khớp với CAM 5 (Minh + khoảng tối nơi
  ma-nơ-canh xuất hiện). Đã thử tính lại góc camera CAM 5 bằng chiếu NDC (xem lịch sử thử nghiệm trong quá
  trình làm việc) để đưa Minh từ NDC x≈-0,02 (gần giữa tuyệt đối) ra khoảng -0,3 đến -0,4 (lệch rõ).
- KẾT QUẢ: mọi phương án đủ lệch để rõ rệt đều làm `MQ_A`/`MQ_C` (2 điểm trên đường đi ma-nơ-canh, ở độ
  cao sát sàn, xa camera) rơi ra ngoài khung (|NDC y| > 0,95). Đánh đổi giữa "composition đẹp hơn" và
  "camera duy nhất của cảnh kết thúc bị mất điểm mốc quan trọng" — chọn AN TOÀN hơn: GIỮ NGUYÊN camera đã
  verify đủ 9 điểm từ lượt sửa lỗi nghiêm trọng trước (xem mục 2.1 lịch sử trước), KHÔNG đổi thêm.
- Lý do không tiếp tục dò số: không có công cụ render ảnh thật trong môi trường này để xác nhận bằng mắt
  — chỉ tính NDC không đủ để biết composition "đẹp" hay không, và rủi ro làm hỏng framing đã xác minh cao
  hơn lợi ích chưa chắc có. Ghi NOT_TESTED, cần người chơi thật xem và góp ý nếu muốn thử tiếp.

## 4.9 Phase 12.1 — be1 ending: cấu trúc "look, delay, reveal"

Tra cứu nguyên tắc timing jumpscare (nguồn: ["Jump Scare Timing: Look, Delay and Reveal"](https://apob.ai/blog/jump-scare-timing-look-delay-reveal/) — nguyên tắc chung, không chép tài sản cụ thể): cho người
xem một lý do để nhìn, để lời giải thích bình thường có vẻ đủ, rồi mới cho thấy chi tiết chứng minh nó
không đủ. `drawBe1()` cũ (đọc trước khi sửa) glitch + mặt phình to ngay từ `t=0.3s` — đúng kiểu "mặt lớn
trôi nổi chung chung" mà `New GAME Fix.md` Phase 12.1 cảnh báo tránh ("avoid a generic large face floating
toward the screen").

Đã sửa `drawBe1()` trong `endings.js` thành 2 giai đoạn: `t < 0.5s` màn hình tối dần + nhiễu rất nhẹ (trông
như màn hình tắt bình thường), từ `t = 0.5s` nhiễu tăng và mặt xuất hiện dần (reveal). Giữ nguyên
`ENDINGS.be1.duration = 2,6s` — không đổi gameplay, chỉ đổi cách trình diễn cùng khoảng thời gian đó.

## 4.10 Rà soát toàn bộ 4 ending theo nguyên tắc "helplessness" và "look-delay-reveal"

Quan trọng: ending `be2` KHÔNG chạy `drawBe2()` trong `endings.js` khi game ở chế độ 3D (mặc định,
`use3d = true`) — xác nhận bằng code `main.js` dòng 500: `end3d = use3d && kind === 'be2' && !!cams3d[5]
?.catchUpdate`. Khi `end3d = true`, ending be2 thật sự chạy qua `catchUpdate()` trong `world3d.js`, không
phải canvas 2D. `drawBe2()` chỉ chạy khi thêm `?2d` vào URL (chế độ fallback 2D cũ).

Đã kiểm tra `catchUpdate()` (world3d.js, đoạn POV ~dòng 2905-2920): ĐÃ CÓ sẵn yếu tố "helplessness" đúng
nguyên tắc tìm được (mắt mở chậm dần, run nhẹ cố cử động mà không được, caption "Minh tỉnh dậy. Anh không
thể cử động") — code gốc đã làm đúng trước khi tôi bắt đầu, KHÔNG cần sửa thêm.

Đã đọc `drawBe3()` (chạy thật, không có nhánh 3D riêng): ĐÃ CÓ cấu trúc trì hoãn trước khi reveal (0-3s
khung tranh + tay vươn ra chậm, 3-5s mới phóng to lấp màn hình) — không mắc lỗi "mặt lớn trôi nổi ngay từ
đầu" như `be1` cũ có. KHÔNG cần sửa cấu trúc.

Kết luận: trong 4 ending, chỉ `be1` (xem mục 4.9) có lỗi cấu trúc rõ ràng cần sửa. `be2`, `be3`, `good` đã
đúng nguyên tắc từ trước — không sửa thêm để tránh thay đổi không cần thiết (YAGNI).

## 5. Khuyến nghị

Plan này cần nhiều lượt làm việc tách biệt, có xác nhận từng phần bằng cách chơi thử thật (không chỉ đọc
code), vì phần lớn giá trị là cảm nhận chủ quan (nhịp sợ, âm thanh có "đáng sợ" không). Đề xuất thứ tự
tiếp theo nếu tiếp tục: (1) tự chơi thử để nghe ambience mới, góp ý chỉnh mức âm lượng/tần số; (2) làm
Phase 3.3 (rear-facing fear) — việc nhỏ, rõ ràng, tác động lớn; (3) Phase 12 (ending cinematic) từng
ending một, có thể giao subagent độc lập mỗi ending vì chúng không phụ thuộc nhau.
