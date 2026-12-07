# Implementation Plan: Ca Trực Đêm Kinh Hoàng (night-shift-horror)

## Overview

Mở rộng codebase hiện có tại `ai-game/game` (Vite + Three.js, JavaScript ES module). Thứ tự: làm Game_Logic thuần trong `src/game.js` cùng test (`node:test` + `fast-check`) trước, sau đó nối vào `src/main.js`, rồi `src/audio.js`, phần hình ảnh trong `src/world3d.js`, `src/endings.js` (be3) và cuối cùng là Bug_Log. Mọi luật có tính giờ nằm trong `Game.update(dt)` để test được trong Node và để tạm dừng chỉ cần không gọi `update`.

Giữ nguyên tạo hình Room và mô hình tượng CAM 4 (chỉ đổi vị trí/tư thế), tượng cao ở CAM 5. Bản `?2d` chỉ cần không bị vỡ.

Task 15–18 thực hiện phần "Thay đổi sau chơi thử" của design: Approach_Phase và Lunge mới, dựng lại CAM 1, CAM 3 rõ nét hơn.

Task 19–23 thực hiện phần "Thay đổi sau chơi thử – đợt 2" của design: CAM 3 có năm loại Anomaly (thêm `pose`, `intrude`), xoay và zoom camera ở Monitor_View, Main_Feed nét hơn (1280×720, MSAA, CRT nhẹ hơn, fog và CCTV_Filter mới), và 12 bức tranh CAM 3 dùng ảnh PNG tạo bằng `tools/gen-image.mjs`. Game_Logic chỉ đổi phần chọn biến thể CAM 3; phần còn lại nằm ở `main.js` và `world3d.js`.

Task 24–25 thực hiện phần "Thay đổi sau chơi thử – đợt 3" của design: thay 2 tượng trên bệ ở CAM 2 bằng 2 Knight_Statue (một cầm thương, một cầm rìu) kèm đèn riêng cho mỗi bệ; chỉ sửa `createCam2` trong `world3d.js`, không đổi Game_Logic, `main.js`, test hay `CAM2_POSITIONS`.

Task 26–27 thực hiện phần "Thay đổi sau chơi thử – đợt 4" của design: Notebook 8 trang đọc được ngay từ Đêm 1, không có trạng thái mở khóa (module dữ liệu mới `src/notebook.js` chỉ export `NOTEBOOK_PAGES`, nối vào `main.js`), kể về Dự án MẮT KÉP; mỗi trang mở đầu bằng tiêu đề "Đêm N – HH:MM" theo 3 đêm trực của Tuấn (Req 3.2, 3.3, 3.8–3.24); không sửa `game.js` và độc lập với task 24–25.

Task 28–29 thực hiện phần "Thay đổi sau chơi thử – đợt 5: Não ruồi không tắt được" của design: `toggleBrain` trả `'locked'` khi bấm lại camera đang gắn Fly_Brain và không hoàn lượt, `main.js` hiện Toast "Không thể tắt não ruồi" và Bảng tin thêm dòng "Đã bật thì không thể tắt.", cập nhật test ví dụ và Property 7 (Req 3.5, 8.3, 8.10, 8.14, 22.2).

Task 30–33 thực hiện phần "Thay đổi sau chơi thử – đợt 6: Tượng CAM 4 giống người thật" của design: `CAM4_FIXED`/`CAM4_MOVABLE` và `pickVariant(4)` trong `game.js` (Property 4), bộ dựng `createSculptedFigure`, phòng và camera CAM 4 lớn hơn, 5 loại tượng có bệ (ngựa dời lùi 0,8 m trong group theo phương án A), GLB chỉ cho chỉ số 4 và 7, debug hash `v4` bỏ qua `CAM4_FIXED` (Req 12.1–12.21, 15.1, 15.6, 16.3).

Task 34–35 thực hiện mục 12 của design (đợt 6c): ngựa quay ngang với bệ xoay theo, `cam4turn` chỉ quay đầu (thân, tay, vật cầm, bệ đứng yên), Glowing_Eyes trên mặt sáp và mắt ngựa, khôi phục khi CAM 4 trở lại. Chỉ sửa `src/world3d.js` (Req 12.10, 12.13, 15.1, 15.6, 16.4–16.9).

Mỗi property test nằm trong một file riêng `tests/prop-NN-*.test.mjs` để các task test chạy song song không ghi đè lên nhau (thay cho file chung `tests/game.props.test.mjs` trong design). Mỗi property test là một test duy nhất, `numRuns ≥ 100`, có comment `// Feature: night-shift-horror, Property N: <tiêu đề>`.

## Tasks

- [x] 1. Chuẩn bị công cụ test
  - [x] 1.1 Thêm script test, fast-check và helper test
    - `package.json`: thêm `"test": "node --test"` (mẫu mặc định của Node tìm `tests/*.test.mjs`, kiểm tra lệnh chạy được cả `tests/game.test.mjs` hiện có) và `npm i -D fast-check`
    - Tạo `tests/helpers.mjs`: `mulberry32(seed)`, `seq(vals)`, `run(g, secs, step)`, `collectEvents(g)` (gắn `g.emit` ghi lại danh sách sự kiện), và generator fast-check cho chuỗi thao tác `{op:'tick', dt∈(0,0.1]} | {op:'report', cam} | {op:'brain', cam} | {op:'view', cam} | {op:'watch', cam|null}` cùng hàm `applyOp(g, op)`
    - Chuyển `seq`/`run` trong `tests/game.test.mjs` sang import từ `helpers.mjs`
    - _Requirements: 22.1_

- [x] 2. Game_Logic: thời lượng đêm, Free_Camera, biến thể Anomaly, Lost_Brain
  - [x] 2.1 Thời lượng từng đêm và Game_Clock
    - `src/game.js`: thêm `duration` vào `NIGHTS` (300/180/150), giữ `NIGHT_TIME` để code cũ không vỡ; xuất `CLOCK_SPAN = 21600` và `gameClockSecs(duration, timeLeft)`; xuất các hằng mới của design (`CAM5_DEADLINE`, `CAM3_DEADLINE`, `CAM4_DEADLINE`, `PAINTING_PENALTY`, `PAINTING_EVENT`, `CAM4_TURN`, `CAM4_OUTAGE`, `ROAM_MIN`, `ROAM_MAX`, `ROAM_DURATION`, `ROAM_RETRY`, `LUNGE_DELAY`, `LUNGE_HIT`, `ROAM_CAMS`)
    - `startNight(n)` đặt `timeLeft = cfg.duration`
    - Sửa test cũ "hết 5 phút mà chưa đủ" trong `tests/game.test.mjs` thành theo `cfg.duration` của từng đêm
    - _Requirements: 5.1, 5.2, 5.4, 5.7, 5.9_

  - [x]* 2.2 Viết property test cho thời lượng, Quota và đồng hồ
    - File `tests/prop-01-night-clock.test.mjs`
    - **Property 1: Thời lượng, Quota và đồng hồ theo từng đêm**
    - **Validates: Requirements 5.1, 5.2, 5.7**

  - [x]* 2.3 Viết property test cho công thức Visibility
    - File `tests/prop-02-visibility.test.mjs`
    - **Property 2: Công thức Visibility**
    - **Validates: Requirements 6.5**

  - [x] 2.4 Free_Camera và sinh Anomaly có hoãn
    - Thêm `pickIndex(n) = Math.min(n-1, Math.floor(rng()*n))`, trạng thái `cam4 = {destroyed:false, outage:0}`, `roam = null`, `watching = null`
    - `isActive(cam)` loại CAM 4 khi `cam4.destroyed`; thêm `isFree(cam)` (hoạt động, không Anomaly, không Roaming_Scare)
    - Sinh Anomaly chọn đều trong `cfg.cams.filter(isFree)`; danh sách rỗng mà `size < MAX_CONCURRENT` thì `spawnTimer = 3`
    - _Requirements: 4.8, 6.2, 6.3, 6.4, 6.8, 6.9, 15.4, 15.18_

  - [x] 2.5 Chọn biến thể Anomaly lúc sinh
    - Xuất `CAM2_POSITIONS` (6–8 điểm `[x,z]`), `CAM3_PORTRAITS = 12`, `CAM4_SPOTS` (các điểm trống trong khung hình CAM 4)
    - `pickVariant(cam)` theo bảng của design (CAM 1 `bush`, CAM 2 `age/sex/form/pos`, CAM 3 `type/a/b`, CAM 4 `type/a/b/spot` với `b ≠ a`, CAM 5 `{}`); lưu `a.variant`, thêm `a.stage = null`; emit `spawn` kèm `variant`
    - _Requirements: 9.2, 9.4, 10.3, 10.4, 11.3, 11.4, 12.2_

  - [x]* 2.6 Viết property test cho biến thể
    - File `tests/prop-04-variants.test.mjs`
    - **Property 4: Biến thể hợp lệ và ổn định**
    - **Validates: Requirements 9.2, 9.4, 10.3, 10.4, 11.3, 11.4, 12.2**

  - [x] 2.7 Bộ đếm Lost_Brain và vòng đời Night
    - Thêm `brainCaught`, `brainLostCam4`, `brainLostNight`; tăng `brainCaught` khi Fly_Brain bắt Anomaly
    - `loseArmedBrains()` (idempotent, không hoàn `brainLeft`); gọi trong `win()`, `lose()`, đầu `startNight(n)`; thêm `abandonNight()` (gọi `loseArmedBrains()`, `status='idle'`, reset trạng thái đêm); `newGame()` reset cả ba bộ đếm
    - `startNight` reset `cam4`, `roam`, `painting`, `endReason`, `watching`
    - _Requirements: 5.2, 8.1, 8.10, 8.13, 15.20_

  - [x]* 2.8 Viết unit test cho Fly_Brain mất khi Night kết thúc
    - `tests/game.test.mjs`: gắn 2 Fly_Brain rồi thắng Đêm 1 → `armed.size = 0`, `brainLostNight = 2`, `brainLeft = 3`; tương tự khi thua, khi thử lại cùng đêm, khi `abandonNight()`; `startNight` sau `win` không tính trùng
    - _Requirements: 8.10, 8.13, 22.2_

- [x] 3. Game_Logic: luật Đêm 3 (CAM 5, CAM 3, CAM 4)
  - [x] 3.1 Luật 10 giây CAM 5
    - Trong `update`, ở Đêm 3, Anomaly CAM 5 `!caught && stage == null` đạt `age ≥ 10` → `lose()`; Anomaly đã bị Fly_Brain bắt không bị áp luật; Đêm 1–2 không áp dụng
    - Thứ tự xử lý cam 5 → 3 → 4 trong cùng khung
    - _Requirements: 13.4, 13.5_

  - [x] 3.2 Sự kiện Painting_Woman ở CAM 3
    - Đêm 3, Anomaly CAM 3 đạt `age ≥ 20` → `stage='painting'`, `painting = {t:0, idx: variant.a}`, emit `painting_start`
    - `painting.t += dt`, Night_Timer vẫn chạy; khi `t ≥ PAINTING_EVENT` gọi `finishPainting()`: Paralysis 5, xóa Anomaly CAM 3, trừ 15 giây; nếu `before > 0 && timeLeft <= 0 && reported < need` → `timeLeft = 0`, `endReason='painting'`, `lose()`; emit `painting_end`
    - `lost` emit `{night, reason: endReason}`; `lose()` hủy `painting` đang phát; `report` trả `{ok:false, reason:'busy'}` trong lúc sự kiện phát
    - Anomaly có `stage` không bị xóa vì Lifetime
    - _Requirements: 6.7, 14.1, 14.2, 14.4, 14.6, 14.7, 14.8, 17.7_

  - [x] 3.3 Quay đầu và phá CAM 4, tự khôi phục sau 60 giây
    - Đêm 3, Anomaly CAM 4 đạt `age ≥ 15` → `stage='cam4turn'`, `turnT = 0`, emit `cam4_turn`; khi `turnT ≥ CAM4_TURN` gọi `destroyCam4()`
    - `destroyCam4()`: xóa Anomaly CAM 4, `alerts.delete(4)`, Fly_Brain đang gắn trên CAM 4 → `brainLostCam4++` và emit `brain_lost {cam:4}`, `cam4 = {destroyed:true, outage:60}`, khởi tạo `roam` (`nextAt = uniform(10,20)`, `deferred:0`, `retry:null`, `active:null`, `pending:null`), emit `cam4_destroyed`
    - Trong `update`: khi `cam4.destroyed`, `outage -= dt`, ≤ 0 → `restoreCam4()` (emit `roam_end {reason:'restore'}` nếu có, `roam = null`, emit `cam4_restored`); luật 15 giây áp dụng lại cho Anomaly CAM 4 mới
    - _Requirements: 8.12, 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.21, 15.22_

  - [x]* 3.4 Viết property test cho luật hạn chót Đêm 3
    - File `tests/prop-09-night3-deadlines.test.mjs`
    - **Property 9: Luật hạn chót Đêm 3**
    - **Validates: Requirements 13.4, 14.1, 14.8, 15.1, 15.22**

  - [x]* 3.5 Viết property test cho khoản trừ Painting_Woman
    - File `tests/prop-10-painting.test.mjs`
    - **Property 10: Khoản trừ Painting_Woman và Bad_Ending_3**
    - **Validates: Requirements 14.4, 14.6, 14.7, 17.7**

  - [x]* 3.6 Viết property test cho vòng đời CAM4_Destroyed
    - File `tests/prop-11-cam4-outage.test.mjs`
    - **Property 11: Vòng đời CAM4_Destroyed**
    - **Validates: Requirements 15.2, 15.3, 15.5, 15.6, 15.7**

  - [x]* 3.7 Viết unit test ví dụ cho luật Đêm 3
    - `tests/game.test.mjs`: Fly_Brain trên CAM 5 bắt trước 10 giây → không thua; Painting với `timeLeft = 15` → `reason 'painting'`, `15.01` → tiếp tục, hết giờ thường ở Đêm 3 → `reason` null; Painting kết thúc đúng sau 3 giây và CAM 4 bị phá đúng 1,5 giây sau khi quay đầu (`timeLeft` giảm tương ứng); phá CAM 4 khi gắn Fly_Brain → `brain_lost`, `brainLeft` không tăng; khôi phục sau 60 giây, dừng 30 giây giữa chừng (không gọi `update`) vẫn còn đúng 60 giây chơi; CAM 4 bị phá lần nữa sau khôi phục
    - _Requirements: 13.5, 14.2, 14.6, 14.7, 15.2, 15.6, 15.7, 22.2, 22.3_

- [x] 4. Checkpoint - Chạy `npm test`
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Game_Logic: Roaming_Scare và Lunge_Delay
  - [x] 5.1 Bộ lập lịch Roaming_Scare
    - `tickRoam(dt)` theo pseudocode của design: `nextAt` đếm liên tục, không dời (`deferred++` mỗi lượt); lần xuất hiện đang hiển thị tăng `t`, hết 5 giây chưa lao → `endActive('timeout')` không tạo Extra; Pending_Extra thử lại mỗi 3 giây; lượt hoãn chỉ đặt khi `!active && !pending`, không có Free_Camera trong `ROAM_CAMS` → `retry = 3`
    - `show(cam, kind)` emit `roam_show`; `endActive(reason)` emit `roam_end`; `tryPlaceExtra()` chọn đều trong `ROAM_CAMS` trừ `excluded`
    - Gọi `tickRoam` ở bước 9 của `update` khi `cam4.destroyed`
    - _Requirements: 6.8, 6.10, 15.8, 15.9, 15.10, 15.15, 15.18, 15.23, 15.24_

  - [x] 5.2 Báo cáo Roaming_Scare, `setWatching` và Lunge_Delay
    - `setWatching(cam|null)`: lưu `watching`; rời camera có Roaming_Scare trước khi lao thì `lunge = null`
    - Trong `tickRoam`: `watching === active.cam` → `lunge += dt`, đạt 1 giây → `lunging = 0`, emit `roam_lunge`; `lunging ≥ LUNGE_HIT` → `endActive('lunge')`
    - `report(cam)`: đang lao → `busy`; `roam.active.cam === cam` → False_Report (Paralysis 5, emit `false_report {cam, roam:true}`), lần chính → `endActive('reported')`, `pending = {excluded: cam, retry: 0}`, `tryPlaceExtra()` ngay; lần Extra → kết thúc, không tạo thêm; `reported` không đổi
    - Fly_Brain trên camera có Roaming_Scare vẫn gắn, không tạo báo cáo
    - _Requirements: 7.6, 8.7, 15.12, 15.13, 15.14, 15.16, 15.17, 15.19_

  - [x]* 5.3 Viết property test cho lịch Roaming_Scare
    - File `tests/prop-12-roam-schedule.test.mjs`
    - **Property 12: Lịch Roaming_Scare**
    - **Validates: Requirements 15.8, 15.9, 15.10, 15.15, 15.16, 15.17, 15.23, 15.24**

  - [x]* 5.4 Viết property test cho Lunge_Delay
    - File `tests/prop-13-lunge.test.mjs`
    - **Property 13: Lunge_Delay**
    - **Validates: Requirements 15.12, 15.13, 15.14**

  - [x]* 5.5 Viết property test cho bất biến chiếm dụng camera
    - File `tests/prop-03-occupancy.test.mjs`, model-based với chuỗi thao tác từ `helpers.mjs`
    - **Property 3: Bất biến chiếm dụng camera**
    - **Validates: Requirements 6.2, 6.4, 6.8, 6.9, 6.10, 15.4, 15.10, 15.18**

  - [x]* 5.6 Viết property test cho báo cáo và tê liệt
    - File `tests/prop-05-report.test.mjs`
    - **Property 5: Báo cáo và tê liệt**
    - **Validates: Requirements 7.1, 7.2, 7.3, 7.6**

  - [x]* 5.7 Viết property test cho Reported_Count
    - File `tests/prop-06-reported-count.test.mjs`
    - **Property 6: Reported_Count khớp nguồn báo cáo**
    - **Validates: Requirements 7.5, 15.19, 15.21**

  - [x]* 5.8 Viết property test cho bất biến Brain_Charges
    - File `tests/prop-07-brain-invariant.test.mjs`, chuỗi thao tác qua nhiều Night gồm thắng, thua, thử lại, `abandonNight`, CAM4_Destroyed
    - **Property 7: Bất biến Brain_Charges**
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.10, 8.12, 8.13**

  - [x]* 5.9 Viết property test cho Fly_Brain bỏ qua Roaming_Scare
    - File `tests/prop-08-brain-ignores-roam.test.mjs`
    - **Property 8: Fly_Brain bỏ qua Roaming_Scare**
    - **Validates: Requirements 8.7**

  - [x]* 5.10 Viết unit test ví dụ cho Roaming_Scare
    - `tests/game.test.mjs`: báo cáo lần chính → đúng một Extra ở camera khác; báo cáo Extra → không còn lần nào; Extra chuyển Pending khi CAM 1, 2, 3, 5 trừ camera bị báo cáo đều có Anomaly, thử lại mỗi 3 giây, 5 giây tính từ lúc thực sự xuất hiện; Pending bị hủy khi khôi phục; lượt theo lịch hoãn 3 giây khi cả 4 camera có Anomaly; Lunge: xem 0,9 giây, rời, xem lại 0,9 giây → chưa lao; xem 1 giây liên tục → lao
    - _Requirements: 15.9, 15.14, 15.16, 15.17, 15.23, 22.3_

- [x] 6. Game_Logic: tạm dừng và `feedState`
  - [x] 6.1 Cờ `paused` và `feedState(cam)`
    - `game.paused`: `report` và `toggleBrain` trả `{ok:false, reason:'paused'}` khi đang dừng
    - `feedState(cam)` trả `{v, variant, stage, stageT, roam, paintingGone}` như design; Anomaly có `stage` để renderer dùng Visibility 1
    - _Requirements: 20.1, 20.2, 20.3, 6.6_

  - [x]* 6.2 Viết property test cho tạm dừng
    - File `tests/prop-14-pause.test.mjs`
    - **Property 14: Tạm dừng giữ nguyên trạng thái**
    - **Validates: Requirements 15.5, 20.1, 20.2, 20.3**

- [x] 7. Checkpoint - Chạy `npm test`
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Nối Game_Logic vào `main.js`
  - [x] 8.1 Sự kiện, `setWatching`, đồng hồ và Night_Intro_Screen
    - Gọi `game.setWatching(mode==='monitor' ? activeCam : null)` sau `setMode`, `selectCam`, `enterMonitor`
    - Thay `gameElapsed * 72` bằng `gameClockSecs(game.cfg.duration, game.timeLeft)`; Night_Intro_Screen dùng `fmtDur(cfg.duration)` ("5 phút", "3 phút", "2 phút 30 giây")
    - Truyền `game.feedState(cam)` làm tham số thứ tư cho `cams3d[cam].render(v, t, active, state)`
    - Xử lý `emit`: `brain_lost` → Toast "Mất não ruồi ở CAM 4"; `cam4_destroyed` → Static_Effect; `cam4_restored` → Toast; `roam_lunge` → `sfx.jumpscare()`, `fx.noise = 1`; `false_report` có `roam` → như False_Report thường
    - _Requirements: 4.8, 5.3, 5.7, 7.6, 8.12, 15.2, 15.12, 15.13_

  - [x] 8.2 Chọn kết thúc gồm be3
    - `lost`: `reason==='painting'` → `be3`, Đêm 3 khác → `be2`, Đêm 1–2 → `be1`; `finishEnding` coi `be3` là bad ending với nút "THỬ LẠI ĐÊM 3" và tiêu đề "BAD ENDING 3"
    - _Requirements: 14.6, 14.7, 17.2, 17.4, 17.5, 17.7, 17.8_

  - [x] 8.3 Content_Warning_Screen và Reduced_Flash_Mode
    - Mode `warning` hiển thị trước Start_Screen, liệt kê nội dung bằng tiếng Việt, checkbox Reduced_Flash_Mode (mặc định tắt), nút xác nhận; không gọi `sfx.init()`, không chạy sét; `debugBoot` bỏ qua màn này
    - Biến phiên `settings = {volume:70, reducedFlash:false}`; `flashScale` 0,5 nhân vào `fx.flash`, `fx.red`; nhấp nháy dùng `Math.floor(t*3)` khi bật; truyền `assets.reducedFlash` cho endings
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 18.6_

  - [x] 8.4 Settings_Menu
    - Modal DOM (sửa `main.js`, `index.html`/`style.css` nếu cần) với slider âm lượng 0–100 mặc định 70 (sự kiện `input`) và checkbox Reduced_Flash_Mode; mở từ nút "Cài đặt" của Start_Screen
    - _Requirements: 1.6, 18.6, 19.4_

  - [x] 8.5 Pause_Menu bằng phím P và `visibilitychange`
    - `pause()` khi `game.status==='playing'`, mode thuộc room/rear/monitor và `!jumpscareActive()`; đặt `paused`, `game.paused`, ngừng gọi `update` và đứng `elapsed` animation; Pause_Menu có "Tiếp tục", "Cài đặt", "Về màn hình chính"
    - Trong lúc dừng chỉ xử lý phím P (và Esc đóng Settings), bỏ qua click trên `#gl`; tiếp tục đặt `last = performance.now()`; "Về màn hình chính" gọi `game.abandonNight()` rồi `showMainMenu()`; `document.hidden` gọi cùng `pause()`
    - _Requirements: 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.7_

- [x] 9. Checkpoint - Chạy `npm test` và `npm run build`
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Âm thanh
  - [x] 10.1 Âm lượng, suspend/resume và tiếng vỡ camera trong `audio.js`
    - `setVolume(v)` (lưu giá trị khi chưa có ctx, `setTargetAtTime` khi có), `init()` dùng `this.volume ?? 70` và bọc `try/catch`, `suspend()`/`resume()`, `smash()` bằng `noise` + `tone`
    - Nối vào `main.js`: slider gọi `sfx.setVolume`, `pause`/tiếp tục gọi `sfx.suspend`/`sfx.resume`, `cam4_destroyed` gọi `sfx.smash()`
    - _Requirements: 1.8, 19.4, 19.5, 20.1, 15.2_

- [x] 11. Hình ảnh trong `world3d.js`
  - [x] 11.1 Mặt Wax_Face_Style và `createWaxFigure`
    - `waxFaceCanvas(seed, kind)` với `kind ∈ {'cracked','ghost','inverted'}`, canvas 256×320 thang xám, cache theo `(seed, kind)`
    - `createWaxFigure({age, sex, form})` dựng từ `createMannequin` + `dressVictorian`, hỗ trợ `full`, `half`, `head`, `parts`
    - _Requirements: 16.1, 16.2, 16.3_

  - [x] 11.2 Nhận `state` trong `render` và cánh tay CAM 1 theo bụi cây
    - Mọi `render(v, t, active, state)` chấp nhận `state` thiếu (giữ hành vi cũ cho bản 2D/debug)
    - CAM 1: đặt cánh tay ma-nơ-canh tại bụi `variant.bush` (tính lại khi `variant` đổi); không đổi phần còn lại của cảnh
    - _Requirements: 9.1, 9.2, 9.3, 9.4_

  - [x] 11.3 Dựng lại CAM 2 thành gallery và hiển thị biến thể
    - Viết lại `createCam2` (giữ chữ ký): hành lang 20 m ngang tầm mắt, tường đá, trần vòm, spotlight, cửa gỗ (2 cửa khép hờ), tranh, tượng trên bệ, tủ, băng ghế, bồn đá, bệ giữa, sàn gạch xám, fog đậm dần
    - Wax_Figure dựng lại khi key `variant` đổi, đặt tại `CAM2_POSITIONS[pos]`, opacity/scale theo `v`
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 16.1_

  - [x] 11.4 Dựng lại CAM 3 thành phòng tranh chân dung
    - Viết lại `createCam3`: 12 chân dung khung vàng nhiều cỡ trên hai tường, ray đèn 4 spotlight, băng ghế, sàn gạch phản chiếu, 2 tủ kính có búp bê
    - Anomaly `eyes` (đồng tử dịch theo `sin(t)`), `body` (plane nhô khỏi khung theo `ease(v)`), `swap` (đổi vị trí, trả về khi `variant` null); `paintingGone` ẩn tranh; tranh `a` dùng canvas Painting_Woman khi `stage==='painting'`
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 14.1, 14.3, 14.5_

  - [x] 11.5 CAM 4 đổi chỗ, dịch chuyển, quay đầu
    - Code hiện tại chưa có phần này: `createCam4` trong `world3d.js` chỉ có `poseAxe`
    - Lưu `home` vị trí/hướng/đầu của mọi tượng; mỗi render reset về home rồi áp variant: `axe` (cũ), `swap` khi `v > 0.5`, `move` tới `CAM4_SPOTS[spot]`; `stage==='cam4turn'` mọi tượng nhìn camera, cuối pha rung và nhiễu; không đổi model
    - Các tượng GLB thay thế có children bị thay khi model tải xong, nên di chuyển và xoay qua `m.group.position` / `m.group.rotation.y`, không qua mesh con
    - Import `CAM4_SPOTS` từ `game.js` (không định nghĩa lại trong `world3d.js`)
    - `stage==='cam4turn'`: xoay `group` (hoặc head nếu tượng có head tách được) để nhìn về vị trí camera
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 15.1, 15.6_

  - [x] 11.6 Bóng Roaming_Scare và cú lao trên CAM 1/2/3/5
    - Mỗi cảnh CAM 1, 2, 3, 5 có `roamFigure` (người lớn, `full`, mặt `ghost`) ẩn sẵn tại điểm nhìn chằm chằm; hiện khi `state.roam`; `lunging != null` → nội suy tới cách ống kính 0,15 m trong 0,2 giây, mặt phủ khung
    - _Requirements: 15.11, 15.13, 16.1_

  - [x] 11.7 Painting_Woman trong Room và jumpscare
    - `room3d.showPainting(on, t)`: khung tranh + plane người phụ nữ Victoria xám trên tường sau lưng, hoạt cảnh 3 pha trong 3 giây; không sửa vật thể Room hiện có
    - `main.js`: `painting_start` → đóng modal, `setMode('rear')`, `showPainting(true)`, `sfx.jumpscare()`; `painting_end` → `showPainting(false)`, Toast "-15 giây", trả về mode trước; `lost` trong lúc phát thì dừng hoạt cảnh
    - _Requirements: 14.2, 14.3, 14.5_

  - [x] 11.8 Mở rộng debug hash
    - `main.js` `debugBoot`: hỗ trợ `v2=age,sex,form,pos`, `cam4=destroyed&roam=N`, `painting=1`, `end=be3`; Anomaly debug lấy `variant` qua `pickVariant`
    - _Requirements: 10.3, 15.11, 14.2, 17.7_

- [x] 12. Kết thúc Bad_Ending_3
  - [x] 12.1 Thêm `be3` vào `endings.js`
    - `ENDINGS.be3 = { duration: 9, glitch: true, title: 'BAD ENDING 3', text: 'Một gương mặt mới cho bộ sưu tập.' }` và `drawBe3(ctx, t, assets)` theo bảng thời gian của design (khung tranh, bị kéo vào, chớp trắng, khung CCTV CAM 3 với chân dung Minh mắt trắng dã)
    - Chớp trắng của be2 và be3 nhân 0,5 khi `assets.reducedFlash`
    - _Requirements: 17.7, 17.8, 18.6_

- [x] 13. Bug_Log
  - [x] 13.1 Tạo `.kiro/bugfix-spec/bugfix.md` với phần tiêu đề
    - Phần tiêu đề mô tả định dạng mục lỗi: `BUG-NNN` tăng dần không tái sử dụng, ngày phát hiện YYYY-MM-DD, thành phần, mô tả, bước tái hiện, mức độ (Critical/High/Medium/Low), trạng thái (Open/Fixed/Won't Fix, mặc định Open), ngày sửa và cách sửa khi Fixed, danh sách ngày tái xuất hiện; quy tắc chỉ thêm vào cuối, không sửa/xóa mục cũ
    - _Requirements: 23.1, 23.3_

- [x] 14. Final checkpoint - Chạy `npm test` và `npm run build`
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Game_Logic: Approach_Phase và Lunge mới
  - [x] 15.1 Thay Lunge_Delay bằng Approach_Phase và Lunge 1,0 giây trong `game.js`
    - Bỏ `LUNGE_DELAY`; thêm `ROAM_APPROACH = 2`, `LUNGE_HIT = 0.2`, `LUNGE_HOLD = 0.8`; đổi `RoamActive.lunge` thành `approach`
    - `tickRoam`, `setWatching`, `report`, `feedState` theo pseudocode của design: xem liên tục 2 giây → `roam_lunge` đúng 1 lần; rời camera trước 2 giây → `approach` về 0 (hoặc `null`) và đếm lại khi quay lại; Lunge kéo dài `LUNGE_HIT + LUNGE_HOLD` rồi `endActive('lunge')`; lần xuất hiện không bị cắt bởi `ROAM_DURATION` khi Approach_Phase hoặc Lunge đang chạy, nhưng hủy Approach_Phase khi đã quá 5 giây → `endActive('timeout')` ngay
    - `report` trả `busy` trong suốt 1,0 giây của Lunge, không đổi Paralysis, Reported_Count, trạng thái lần xuất hiện; báo cáo trong Approach_Phase vẫn là False_Report như cũ
    - `feedState(cam).roam` cung cấp `approach` và thời gian Lunge cho renderer
    - Test hoặc module khác còn import `LUNGE_DELAY` hay đọc `.lunge` thì cập nhật import/trường cho khớp
    - _Requirements: 7.6, 15.11, 15.12, 15.13, 15.14, 15.15, 15.25, 15.26, 20.1_

  - [x]* 15.2 Cập nhật property test cho Approach_Phase, Lunge và lịch Roaming_Scare
    - `tests/prop-13-lunge.test.mjs`: **Property 13: Approach_Phase và Lunge**
    - `tests/prop-12-roam-schedule.test.mjs`: **Property 12** với giới hạn thời gian hiển thị một lần xuất hiện < 8 giây (5 giây + Approach_Phase + Lunge)
    - `tests/prop-14-pause.test.mjs`: cập nhật nếu tham chiếu `lunge`
    - **Validates: Requirements 15.12, 15.13, 15.14, 15.15, 15.25, 15.26**

  - [x]* 15.3 Cập nhật unit test Roaming_Scare trong `tests/game.test.mjs`
    - Xem 1,9 giây → chưa lao, xem đủ 2 giây → `roam_lunge`; Lunge kết thúc sau đúng 1,0 giây; báo cáo trong Lunge → `busy`; bắt đầu xem từ t = 4 vẫn lao dù quá 5 giây; rời camera ở t = 5,5 → kết thúc `timeout`, không lao; tạm dừng giữa Approach_Phase (không gọi `update`) giữ nguyên bộ đếm
    - _Requirements: 15.12, 15.14, 15.25, 15.26, 22.3_

- [x] 16. Checkpoint - Chạy `npm test`
  - Ensure all tests pass, ask the user if questions arise.

- [x] 17. Hình ảnh sau chơi thử
  - [x] 17.1 Hoạt cảnh Approach_Phase, Lunge_Hit, Lunge_Hold
    - `world3d.js` `makeRoamFigure`: 4 Approach_Step tại 0,35 / 0,8 / 1,25 / 1,7 giây của `approach`; mỗi bước đèn tắt khoảng 0,12 giây (overlay đen trong `makeCctv` hoặc giảm intensity đèn cảnh), tượng nhảy rời rạc gần hơn, bước cuối cách ống kính khoảng 1,2 m; rời camera → về vị trí xa ban đầu
    - Lunge_Hit 0,2 giây nội suy tới 0,15 m trước ống kính; Lunge_Hold 0,8 giây mặt Wax_Face_Style phủ 100% khung và rung
    - Reduced_Flash_Mode: chênh lệch độ sáng khi đèn tắt nhân 0,5, tối đa 3 lần tắt/sáng trong 1 giây bất kỳ
    - `main.js`: `roam_lunge` → tiếng thét (thêm `scream()` vào `audio.js` nếu cần), `fx.noise = 1` giữ trong 1 giây
    - _Requirements: 15.11, 15.12, 15.13, 15.14, 15.27, 16.1_

  - [x] 17.2 Dựng lại CAM 1 theo ảnh tham chiếu
    - Viết lại `createCam1` (giữ chữ ký và `render(v, t, active, state)`): mặt tiền tân cổ điển có cột, băng rôn "NATIONAL MUSEUM", bậc thang bên phải, sàn đá ướt phản chiếu, cây lớn, đèn đường, hàng rào cây, bồn cây vuông, hàng rào sắt bên trái, mưa
    - Xuất/dùng `CAM1_BUSH_SPOTS` 8 bụi cây cố định; cánh tay ma-nơ-canh đặt theo `variant.bush`
    - Nhãn "CAM 01 - OUTDOOR"; `roamFigure` đứng giữa sân
    - _Requirements: 9.1, 9.2, 9.3, 9.4_

  - [x] 17.3 CAM 3 rõ nét hơn
    - Canvas chân dung 512×640, bật anisotropy và mipmap, emissive khoảng 0,35, spotlight mạnh hơn, khung vàng tương phản với tường
    - Loại `eyes`: mắt to tương phản cao, đồng tử dịch ±30% độ rộng mắt
    - Loại `body`: ma-nơ-canh 3D trọc đầu nhô khỏi khung, tay có khớp vươn xuống và chuyển động biên độ ≥ 0,3 rad; tranh `a` hiện nền trống
    - Không đổi `CAM3_LAYOUT` và cơ chế `swap`
    - _Requirements: 11.6, 11.7, 11.8_

  - [x] 17.4 Cập nhật debug hash
    - `main.js` `debugBoot`: hỗ trợ `#night=1&scene=monitor&cam=1` để xem CAM 1 mới; `cam=3&anom=3&v3=body` (và `eyes`, `swap`) ép loại Anomaly CAM 3; debug Roaming_Scare dùng trường `approach` thay cho `lunge`
    - _Requirements: 9.1, 11.7, 15.12_

- [x] 18. Final checkpoint - Chạy `npm test` và `npm run build`
  - Ensure all tests pass, ask the user if questions arise.

- [x] 19. Game_Logic: CAM 3 có năm loại Anomaly
  - [x] 19.1 Hằng số CAM 3 mới và `pickVariant(3)` trong `game.js`
    - Xuất `CAM3_KINDS` (12 phần tử, `'scene'` ở index 3, 5, 9, 11, còn lại `'figure'`), `CAM3_FIGURES = [0,1,2,4,6,7,8,10]`, `CAM3_SCENES = [3,5,9,11]`, `CAM3_TYPES = ['eyes','body','swap','pose','intrude']`, `CAM3_INTRUDER_SRC = {3:0, 5:7, 9:8, 11:6}`
    - `pickVariant(3)` theo mục 3.7 của design: `swap` → `pickPair(0, CAM3_PORTRAITS)`; `intrude` → `a = CAM3_SCENES[pickIndex(4)]`, `b = CAM3_INTRUDER_SRC[a]`; `eyes | body | pose` → `a = CAM3_FIGURES[pickIndex(8)]`, `b = a`
    - Cập nhật nơi đang dùng `CAM3_TYPES` cũ: debug `v3` trong `main.js` `debugBoot` (comment liệt kê 5 loại; khi ép `type` mà `a` hiện tại không thuộc nhóm đúng thì chọn lại `a` trong `CAM3_FIGURES`/`CAM3_SCENES`, `intrude` đặt `b = CAM3_INTRUDER_SRC[a]`); chạy `npm test` và sửa test nào dựa trên chuỗi `rng` cố định của CAM 3 hoặc giả định chỉ có 3 loại
    - _Requirements: 11.1, 11.3, 11.4_

  - [x]* 19.2 Cập nhật property test biến thể và test ví dụ `pickVariant(3)`
    - `tests/prop-04-variants.test.mjs`: **Property 4: Biến thể hợp lệ và ổn định** (bản ở mục 4 của design): CAM 3 `type ∈ CAM3_TYPES`; `eyes | body | pose` → `CAM3_KINDS[a] === 'figure'`; `swap` → `a ≠ b` trong `0..11`; `intrude` → `CAM3_KINDS[a] === 'scene'` và `b === CAM3_INTRUDER_SRC[a]`; thêm điều kiện qua 2000 lần sinh CAM 3 mỗi loại xuất hiện ít nhất một lần; một test fast-check, `numRuns ≥ 100`, giữ comment tag
    - `tests/game.test.mjs`: test ví dụ `pickVariant(3)` với `rng` ép (`seq`) cho từng loại, kiểm `a` thuộc đúng nhóm và `b` đúng quy tắc
    - **Validates: Requirements 9.2, 9.4, 10.3, 10.4, 11.3, 11.4, 12.2**

- [x] 20. Checkpoint - Chạy `npm test`
  - Ensure all tests pass, ask the user if questions arise.

- [x] 21. Xoay, zoom và độ nét Main_Feed
  - [x] 21.1 Hàm thuần view và phần world3d
    - Tạo `src/view.js` (không import DOM hay Three.js để test được trong Node): `PAN_STEP = 5`, `PAN_MAX = 25`, `zoomFov(fov0, zoom)` (`zoom === 2` → `2·atan(tan(fov0/2)/2)` theo độ, ngược lại `fov0`), `clampPan(target, delta)` (cộng `delta`, kẹp trong ±`PAN_MAX`)
    - `world3d.js`: mọi cảnh `createCam1/2/3/4/5` expose `camera`, `setView(zoom, panDeg)` và `resetView()`; lưu `fov0`, `homeQuat` sau `lookAt`; pan bằng quaternion quay quanh trục Y thế giới nhân bên trái `homeQuat` (dấu âm), dùng `zoomFov`; mỗi lần đổi gọi `updateProjectionMatrix()`
    - `makeCctv(renderer, scene, camera, W, H, opts)` nhận `opts.samples` (mặc định 0, chỉ dùng khi WebGL2); xuất `makeMainCctv(renderer)` tạo bộ CCTV 1280×720 `samples: 4` với `render(scene, camera, overlayCanvas, v, darkness)`; ô nhỏ CAM 3 đổi từ 640×360 về 384×216
    - Shader CCTV: `g = clamp((g - 0.04) * 1.35, 0, 1); g = pow(g, 0.9) * (1 - dark)`; fog CAM 3 thành 10–24, CAM 1/2/5 tăng `near` và `far` thêm 40%
    - `makeRoamFigure`: plane Lunge_Hold là con của `camera` (`scene.add(camera)`, `position (0,0,-d)`), kích thước tính từ `fov0` nhân 1,05; mặt Wax_Face_Style của Lunge_Hold 512×640, anisotropy `min(8, max)`, mipmap, `LinearMipmapLinearFilter`
    - _Requirements: 4.16, 4.17, 4.18, 4.19, 21.7, 21.9_

  - [x] 21.2 Nối xoay, zoom và Main_Feed vào `main.js`
    - Trạng thái `view = {zoom, pan, panTarget}` và `resetView()`; nội suy `pan` theo `dt` mỗi khung (không chạy khi paused)
    - Phím ở Monitor_View theo bảng mục 1 của design: A/D/mũi tên chỉ xoay khi `activeCam === 3 && game.isActive(3)` (dùng `clampPan`), các camera khác bỏ qua; W → `zoom = 2` khi camera hoạt động, kèm `fx.noise = max(fx.noise, 0.3)`; S → `zoom = 1` và không gọi "Quay đầu"; Room_View/Rear_View giữ hành vi cũ
    - Gọi `resetView()` ở `selectCam` (khi thực sự đổi camera), `setMode` khi rời `monitor`, "VÀO CA TRỰC"/`startNight` và `abandonNight`
    - Tạo `mainCctv = makeMainCctv(renderer)`, `mainFeedMat.map = mainCctv.texture` cố định; thứ tự vẽ theo design (ô nhỏ ở Default_View, rồi `setView` → vẽ Main_Feed → `resetView`); overlay chữ Main_Feed ở 1280×720; No_Signal_Feed vẽ `noiseCanvas` vào overlay; Room_View không vẽ `mainCctv`
    - Ô nhỏ cập nhật luân phiên: mỗi khung vẽ `ceil(50 / fps_ước_lượng)` ô, `fps_ước_lượng` trung bình trượt 1 giây
    - `new THREE.WebGLRenderer({ canvas, antialias: true })`; shader CRT thêm uniform `calm` (1 ở Monitor_View, 0 ở Room_View/Rear_View) với các giá trị nền theo bảng mục 2, giữ nguyên phần tăng theo `noise`/`shake`
    - _Requirements: 2.3, 4.10, 4.11, 4.12, 4.13, 4.14, 4.15, 4.16, 4.17, 4.18, 4.19, 18.1, 21.6, 21.8_

  - [x]* 21.3 Viết unit test cho `zoomFov` và `clampPan`
    - File `tests/view.test.mjs`: `zoomFov(60, 2) ≈ 32.2`; `tan(zoomFov(f,2)/2) = tan(f/2)/2` với vài giá trị `f`; `zoomFov(f, 1) = f`; `clampPan` bước 5, không vượt ±25 khi nhấn liên tục, quay về từ biên
    - _Requirements: 4.11, 4.13, 4.14_

- [x] 22. CAM 3 dùng Painting_Image
  - [x] 22.1 Thêm 24 mục CAM 3 vào `tools/prompts.json`
    - 12 mục gốc `cam3_p00` … `cam3_p11` theo mẫu mục 3.3 (fashion plate cho 00, 08; ảnh cũ cho 01, 02, 04, 06, 07, 10, thêm câu căn giữa cho bức oval 02, 04, 06, 10; scene không người cho 03, 05, 09, 11), nội dung và `size` theo bảng mục 3.1, câu `STYLE` ghép cuối mỗi prompt gốc
    - 8 mục `cam3_pNN_pose` (NN ∈ 00, 01, 02, 04, 06, 07, 08, 10) và 4 mục `cam3_pNN_intruder` (NN ∈ 03, 05, 09, 11) có `from: "cam3_pNN"`, cùng `size` với ảnh gốc, nhân vật và vị trí intruder theo bảng mục 3.2
    - Không gọi API trong task này; kiểm file vẫn là JSON hợp lệ và `node tools/gen-image.mjs` liệt kê đủ tên mới
    - _Requirements: 11.9, 11.10_

  - [x] 22.2 Tạo 24 ảnh CAM 3 bằng `tools/gen-image.mjs`
    - Lưu ý: mỗi lần chạy tốn chi phí API OpenAI; `OPENAI_API_KEY` đã có sẵn
    - Chạy `node tools/gen-image.mjs <tên> medium` (cwd `ai-game/game`) cho 12 ảnh gốc trước, sau đó 8 ảnh pose và 4 ảnh intruder (các mục có `from` cần ảnh gốc đã nằm trong `public/assets`)
    - Sau mỗi ảnh kiểm file `public/assets/<tên>.png` tồn tại và kích thước PNG (đọc IHDR) khớp `size` trong `prompts.json`; ảnh lỗi thì tạo lại, tổng số lần tạo lại tối đa khoảng 4
    - _Requirements: 11.9, 11.10_

  - [x] 22.3 Nạp Painting_Image và vẽ năm loại Anomaly trong `createCam3`
    - Nạp bất đồng bộ `cam3_pNN.png`, `_pose`, `_intruder` bằng `new Image()` theo cách của `loadOverride`; nạp xong lưu `img[idx]`, xóa cache `paint`, vẽ lại; `drawCover` fit cover, giữ clip oval; thiếu hoặc lỗi ảnh gốc → nhánh `portraitFigure` cũ
    - Import `CAM3_KINDS`, `CAM3_INTRUDER_SRC` từ `game.js`; cột `kind` của `CAM3_LAYOUT` ở 3, 5, 9, 11 thành `'scene'`, giữ vị trí, kích thước, oval
    - Loại `pose`: vẽ `base` rồi `pose` với `globalAlpha = round(v·8)/8`; thiếu `pose` → fallback `portraitFigure` đổi góc tay. Loại `intrude`: vẽ `base` của `a` rồi `intruder` cùng alpha; thiếu `intruder` → fallback chồng `base` của `b` thu nhỏ 35% có mặt nạ elip ở góc dưới phải; tranh `b` giữ nguyên
    - Loại `eyes` trên ảnh: dùng `CAM3_EYES[a]` (khai báo `export const CAM3_EYES = {}` trong `world3d.js`), lấy mẫu màu da vành 1,4r–2r (cache `getImageData` lúc nạp), tô đè 1,1r, vẽ tròng trắng r và đồng tử 0,45r dịch `0,3·r·sin(2t)·v`; `v = 0` giữ nguyên `base`; bức có ảnh nhưng chưa có `CAM3_EYES` → fallback `portraitFigure` trong lúc Anomaly tồn tại. Loại `body`: giữ rig 3D, tranh `a` vẽ `base` mờ 50% trên nền tối
    - Material tranh `MeshStandardMaterial({ map, roughness: 0.85, metalness: 0 })` bỏ emissive; `CAM3_SPOT` 85 → 55, `penumbra` 0,6; `AmbientLight` 1,7 → 1,2; canvas tranh cạnh ngắn 512 theo tỉ lệ khung, anisotropy và mipmap
    - `stage === 'painting'`: tranh `variant.a` hiển thị canvas Painting_Woman với mọi loại Anomaly và cả khi `a` là scene; `paintingGone` ẩn tranh như cũ
    - _Requirements: 11.1, 11.5, 11.6, 11.7, 11.8, 11.11, 11.12, 11.13, 11.14, 11.15, 14.1_

  - [x] 22.4 Đo và điền `CAM3_EYES` cho 8 Figure_Painting
    - Với 8 ảnh `cam3_p00, 01, 02, 04, 06, 07, 08, 10` đã tạo ở 22.2: xác định tâm và bán kính hai mắt (có thể viết script tạm trong `tools/` cắt và phóng vùng mặt để đọc tọa độ, hoặc đọc ảnh trực tiếp), quy đổi sang tọa độ chuẩn hóa 0–1 theo canvas tranh sau fit cover của 22.3, `r` theo cạnh ngắn
    - Điền đủ 8 mục vào `CAM3_EYES` trong `world3d.js`; kiểm vùng tô đè 1,1r phủ hết mắt gốc mà không lấn sang lông mày, mũi
    - Phụ thuộc 22.2 và 22.3
    - _Requirements: 11.8, 11.11_

  - [x] 22.5 Mở rộng debug hash `v3` trong `main.js`
    - `debugBoot` hỗ trợ `v3=pose,N`, `v3=intrude,N`, `v3=eyes,N` (cùng `body,N`, `swap,a,b`): `N` phải thuộc `CAM3_FIGURES` với `eyes | body | pose` và thuộc `CAM3_SCENES` với `intrude` (khi đó `b = CAM3_INTRUDER_SRC[N]`); `N` sai nhóm thì bỏ qua và giữ biến thể đã chọn; cập nhật comment mô tả hash
    - _Requirements: 11.3, 11.4, 11.12, 11.13_

- [x] 23. Final checkpoint - Chạy `npm test` và build thử
  - Chạy `npm test`, rồi `npx vite build --outDir .tmpbuild23` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục `.tmpbuild23`
  - Ensure all tests pass, ask the user if questions arise.

- [x] 24. Knight_Statue CAM 2
  - [x] 24.1 `createKnightStatue` và `makeKnightWeapon` trong `world3d.js`
    - Hàm cục bộ (không export) `createKnightStatue({ weapon = 'spear', tall = 0.72 }, mats)` trả `{ group, body, weaponGroup, hand }`, gốc group tại lòng bàn chân; dựng từ `createMannequin({ tall, tone: 0xa3a19b })`, gán `knightMat` cho mọi mesh dùng `mat` của mannequin, giữ `jmat` của khớp
    - Vật liệu không màu (R ≈ G ≈ B) theo bảng mục 3 của design: `knightMat` (0xa3a19b, roughness 0,5, metalness 0,15, emissive 0x161614), `armorMat` (0x8f8d87, roughness 0,38, metalness 0,3, emissive 0x121211), `slitMat` (`MeshBasicMaterial` 0x0a0a0a); tạo một lần và truyền vào qua `mats`
    - Mảnh giáp gắn vào khớp theo bảng mục 3: mũ giáp (cylinder + nửa cầu) và tấm che mặt có khe mắt và chỏm lông trên `m.head`; giáp ngực có gờ dọc trên `group` tại y = 1,2T; giáp vai trên `m.arms.L.sh`/`m.arms.R.sh`; găng trên `m.arms.*.hand`; ống chân trên nhóm hông (nếu cần, `createMannequin` trả thêm `legs` mà không đổi hành vi cũ); tabard và khiên (chỉ tượng cầm thương, trên `m.arms.L.el`) là tùy chọn
    - `makeKnightWeapon(kind, mats)`, gốc tại chân cán, cán dọc +y: `spear` gồm cán `CylinderGeometry(0.018, 0.022, 1.75)` `knightMat` (≥ chiều cao tượng ≈ 1,38 m), mũi `ConeGeometry(0.045, 0.24, 4)` và vòng `TorusGeometry(0.03, 0.012)` `armorMat`; `axe` dạng poleaxe gồm cán `CylinderGeometry(0.02, 0.025, 1.45)`, lưỡi rìu lệch một bên cán, gai đỉnh `ConeGeometry(0.03, 0.14, 4)` và gai sau lưỡi, tất cả `armorMat`; không gọi và không sửa `makeAxe()` của CAM 4
    - Tư thế cố định (không dùng `rng(seed)`): tay cầm vai `shX ≈ -0.35`, khuỷu `≈ -1.0`, vai mở `shZ ≥ 0.12`; tay còn lại buông xuôi (thương: tay trái mang khiên hơi đưa ra trước; rìu: tay phải đặt ở hông)
    - _Requirements: 10.6, 10.7, 10.9_

  - [x] 24.2 Thay `statue()` trong `createCam2` bằng Knight_Statue và thêm đèn bệ
    - Giữ bệ `box(0.56, 1.0, 0.56)`, nắp `box(0.66, 0.06, 0.66)`, `x = s*(HW - 0.48)`, `yaw = -s*(π/2 - 0.5)`; đổi thân hàm thành `statue(s, z, kind)` và gọi `statue(1, -2.2, 'spear')` (bên phải, gần camera, cầm tay `R`) và `statue(-1, -9.0, 'axe')` (bên trái, xa, cầm tay `L`)
    - Đặt vũ khí theo mục 4 của design: sau `group.updateMatrixWorld(true)` lấy `hand.getWorldPosition(p)`, thêm vũ khí làm con trực tiếp của `scene` tại `(p.x, 1.09, p.z)`, kẹp `|x - xBệ| ≤ 0.3`, `|z - zBệ| ≤ 0.3`, cán thẳng đứng; lưỡi rìu xòe về phía tường (hướng `-s`), mặt lưỡi vuông góc trục z; không mảnh nào vượt `|x| < 1.39` về phía lối đi
    - Mỗi bệ một `SpotLight(0xe6ece2, 22, 5, 0.42, 0.6, 1.5)` tại `(s*1.0, 3.7, z + 0.9)`, target `(s*1.72, 1.9, z)`; không thêm mesh chóp đèn, không đưa vào danh sách nhấp nháy `lights`; nếu tượng z = -9,0 vẫn quá tối thì tăng `emissive` của `armorMat` lên 0x1c1c1a trước khi tăng đèn
    - Đọc bán kính rải của `createWaxFigure({ form: 'parts' })` và kiểm `|x_điểm| + bán_kính_rải < 1.39` tại `[0.9,-6.5]` và `[-0.9,-8]`; nếu không đạt thì thu bán kính rải về phía tường trong `world3d.js`, không đổi `CAM2_POSITIONS` trong `game.js`
    - Knight_Statue tĩnh: tạo một lần khi dựng cảnh, `render` không cập nhật và không đọc `state`; không sửa `game.js`, `main.js`, test hay CAM 4
    - _Requirements: 10.1, 10.5, 10.6, 10.8, 10.9, 10.10_

- [x] 25. Final checkpoint - Chạy `npm test`, build thử và kiểm hình CAM 2
  - Chạy `npm test` (các test hiện có, gồm Property 4 và Property 5, phải pass mà không sửa), rồi `npx vite build --outDir .tmpbuild24` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục bằng PowerShell `Remove-Item -Recurse -Force .tmpbuild24`
  - Nhờ người dùng kiểm bằng mắt ở bản 3D: `#night=1&scene=monitor&cam=2` (đủ 2 Knight_Statue, thương ở bệ phải gần, rìu ở bệ trái xa, thấy rõ mũ, giáp ngực, đầu vũ khí, không lóa, Report ra False_Report) và `#night=1&scene=monitor&cam=2&anom=2&v2=adult,m,full,N` với N = 0..7 (Wax_Figure không xuyên và không bị tượng hay vũ khí che)
  - _Requirements: 10.5, 10.8, 10.9, 10.10_
  - Ensure all tests pass, ask the user if questions arise.

- [x] 26. Sổ trực 8 trang
  - [x] 26.1 Tạo `src/notebook.js` (chỉ dữ liệu)
    - Module dữ liệu thuần theo mục 3 của design đợt 4: chỉ `export const NOTEBOOK_PAGES` (8 mục `{ n, s, t }`), không có trạng thái, không DOM, không import `main.js` hay `game.js`
    - Không tạo `createNotebookState`, `UNLOCK_AFTER`, `onWin`, `firstPage`, `consumeToast`, `force` hay bất kỳ trạng thái mở khóa nào: cả 8 trang đọc được ngay từ Đêm 1
    - Chép đúng nguyên văn style `s` và nội dung `t` theo bảng mục 4 của design (`<br>` trong bảng → `\n`); `NOTEBOOK_PAGES[i].n === i + 1`
    - Dòng đầu của mỗi `t` là tiêu đề riêng "Đêm N – HH:MM" (en dash `–`) thay cho "Ngày X" cũ: trang 1–3 Đêm 1 (00:40, 02:15, 04:30), trang 4–5 Đêm 2 (01:10, 03:50), trang 6–8 Đêm 3 (01:30, 03:20, 05:10)
    - Giữ các điểm nội dung của mục 4: trang 1 có Burnt_Notes cháy dở trong ngăn kéo bàn, "Viện Nghiên cứu Thần kinh", câu phỏng đoán "Có lẽ ai đi được thì đốt sổ trước khi đi.", không còn "bác bảo vệ cũ"; trang 5 chứa "CHÚNG ĐANG THEO DÕI BẠN"; trang 6 về oan hồn, oán linh, "thế chân", "đầu thai" (không nhắc "5 bản", "cuối cùng", "3 đêm", "được đi"); trang 7 có câu "Bật lên rồi thì không tắt được nữa. Dự án chưa xong." và kết bằng "Đi đâu?"
    - Phần thân trang 8 (sau dòng tiêu đề) giữ nguyên văn trang cuối của mảng `NOTEBOOK` hiện tại trong `main.js`
    - _Requirements: 3.2, 3.3, 3.8, 3.10, 3.11, 3.12, 3.13, 3.14, 3.15, 3.16, 3.17, 3.18, 3.19, 3.20, 3.21, 3.22, 3.23, 3.24_

  - [ ]* 26.2 Viết unit test ví dụ cho Notebook
    - File `tests/notebook.test.mjs` (`node:test`, không PBT) theo mục 9 của design đợt 4
    - Độ dài: `NOTEBOOK_PAGES.length === 8` và `NOTEBOOK_PAGES[i].n === i + 1` (Req 3.8)
    - Nội dung: trang 1 chứa "gấp ba", "cháy", "ngăn kéo", "Viện Nghiên cứu Thần kinh", "đốt sổ" và không chứa "bác bảo vệ cũ" (Req 3.10, 3.24); trang 2 chứa "bụi cây", "hoa mắt" (Req 3.11); trang 3 chứa "kỹ thuật viên", "nơ-ron" (Req 3.12); trang 4 chứa "DỰ ÁN MẮT KÉP", "giống người mới", "robot bằng thịt" (Req 3.13, 3.19); trang 5 chứa "CHÚNG ĐANG THEO DÕI BẠN", "đối tượng số 9", "rìu" (Req 3.3, 3.14); trang 6 chứa "thế chân", "đầu thai" (Req 3.15); trang 7 chứa "5 bản não ruồi cuối cùng", "3 đêm", "không tắt được" (Req 3.16); phần thân trang 8 (sau dòng tiêu đề) bằng nguyên văn trang cuối cũ (Req 3.17); trang 1, 2, 3 và 6 không chứa "5 bản", "cuối cùng", "3 đêm", "được đi" (Req 3.18); không trang nào trả lời câu hỏi ở trang 4 (Req 3.19)
    - Tiêu đề: dòng đầu mỗi trang (tách theo `\n`) khớp `/^Đêm [123] – \d\d:\d\d/` (Req 3.21)
    - Nhóm đêm: N bằng 1 cho trang 1–3, 2 cho trang 4–5, 3 cho trang 6–8 (Req 3.20)
    - Giờ tăng: HH:MM trong 00:00–06:00; trong cùng N, giờ đổi ra phút tăng nghiêm ngặt theo số trang; trang 8 có giờ muộn nhất của Đêm 3 (Req 3.22, 3.23)
    - Style: parse `rotate(...)` và `letter-spacing` của 8 trang (thiếu → 0), `|rotate|` và spacing không giảm theo `n`, trang 8 lớn hơn trang 1 (Req 3.2)
    - _Requirements: 3.2, 3.3, 3.8, 3.10, 3.11, 3.12, 3.13, 3.14, 3.15, 3.16, 3.17, 3.18, 3.19, 3.20, 3.21, 3.22, 3.23, 3.24_

  - [x] 26.3 Nối Notebook vào `main.js`
    - `import { NOTEBOOK_PAGES } from './notebook.js';` và xóa mảng `NOTEBOOK` cũ (~dòng 228)
    - Hotspot `notebook`: `openModal('CUỐN SỔ TRỰC', NOTEBOOK_PAGES, true)`; `openModal` hiện có đặt `modalIdx = 0` nên sổ luôn mở ở trang 1, không thêm tham số `start`
    - Giữ phép wrap modulo hiện có của `#mPrev`/`#mNext` trên mảng 8 phần tử (trang sau của 8 là 1, trang trước của 1 là 8); `#mPage` hiện `${n}/8`
    - Không đổi `startGame`, nhánh `'won'`/`'lost'`, `enterNight`, `beginNight`; không thêm Toast "Sổ trực có trang mới"; không thêm debug hash `pages=`/`pagesnew=`
    - _Requirements: 3.2, 3.8, 3.9_

  - [x] 26.4 Thêm mục "Dự án MẮT KÉP" vào `ai-game/narrative/story.md`
    - Mục ngắn mô tả Compound_Eye_Project (bản sao não ruồi từ FlyWire khoảng 140.000 nơ-ron cấy vào "người gác cổng"), Tuấn, đối tượng số 9 và việc cả 8 trang sổ đọc được ngay từ Đêm 1 (không mở dần theo đêm); giữ câu hỏi "giống người mới hay robot bằng thịt" không có câu trả lời
    - Ghi rõ các trang theo dòng thời gian 3 đêm trực của Tuấn (tiêu đề "Đêm N – HH:MM"), Burnt_Notes trong ngăn kéo, oan hồn tìm người thế chân ở CAM 3, và việc não ruồi đã bật thì không tắt được
    - Chỉ là tài liệu, không ảnh hưởng code
    - _Requirements: 3.8, 3.13, 3.14, 3.15, 3.16, 3.19, 3.20, 3.23, 3.24_

- [x] 27. Final checkpoint - Chạy `npm test`, build thử và kiểm Notebook
  - Chạy `npm test` (gồm `tests/notebook.test.mjs` nếu đã viết), rồi `npx vite build --outDir .tmpbuild26` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục bằng PowerShell `Remove-Item -Recurse -Force .tmpbuild26`
  - Nhờ người dùng kiểm bằng mắt: `#night=1` mở sổ → trang 1, `#mPage` hiện `1/8`; bấm trang sau 8 lần → về trang 1; ở trang 1 bấm trang trước → trang 8; `#night=3` mở sổ → vẫn đủ 8 trang, bắt đầu ở trang 1, mỗi trang mở đầu bằng dòng "Đêm N – HH:MM"; đặt trang 1 cạnh trang 8 để so nét chữ (trang 8 nghiêng và giãn rõ hơn)
  - _Requirements: 3.2, 3.8, 3.9, 3.21_
  - Ensure all tests pass, ask the user if questions arise.

- [x] 28. Não ruồi không tắt được
  - [x] 28.1 Sửa `toggleBrain(cam)` trong `src/game.js`
    - Giữ tên `toggleBrain`; thứ tự kiểm theo mục 2 của design đợt 5: `status !== 'playing'` → `inactive`, `paused` → `paused`, `!isActive(cam)` → `inactive`, `armed.has(cam)` → `{ok:false, reason:'locked'}`, `brainLeft <= 0` → `empty`; còn lại `brainLeft--`, `armed.add(cam)`, trả `{ok:true, armed:true}`
    - Bỏ nhánh gỡ Fly_Brain và hoàn lượt (không còn đường nào làm `brainLeft` tăng); nhánh `locked` không đổi `brainLeft`, `armed`, `alerts`
    - Sửa comment của hàm: chỉ gắn được, không gỡ được (Req 8.3, 8.14)
    - _Requirements: 8.3, 8.10, 8.14_

  - [x] 28.2 Cập nhật `onBrain` và `BOARD_TEXT` trong `src/main.js`
    - `onBrain(cam)`: khi `!r.ok` gọi `sfx.error()` và Toast `r.reason === 'locked'` → "Không thể tắt não ruồi", `'empty'` → "Hết năng lượng não ruồi", còn lại → "Camera này không hoạt động"; bỏ nhánh `sfx.click(); toast('Đã tắt não ruồi ở CAM N')`; Brain_Button đã gắn vẫn bấm được (không đặt `disabled`)
    - `BOARD_TEXT`: thêm dòng "Đã bật thì không thể tắt." ngay sau bước 1 "Bấm nút đỏ phía trên màn hình camera cần giám sát."
    - _Requirements: 3.5, 8.3_

  - [x] 28.3 Cập nhật test ví dụ não ruồi trong `tests/game.test.mjs`
    - Bắt buộc, làm ngay sau 28.1: test cũ "tắt sớm thì hoàn lại" sẽ fail khi `toggleBrain` không còn gỡ được
    - Đổi test `'não ruồi: tối đa 5 lần cho cả game, tắt sớm thì hoàn lại'` thành `'não ruồi: tối đa 5 lần cho cả game, đã bật thì không tắt được'` theo mục 5 của design đợt 5: gắn CAM 1–4, bấm lại CAM 1 → `{ok:false, reason:'locked'}`, `brainLeft` vẫn `BRAIN_TOTAL - 4`, `armed.has(1)`; CAM 5 không gắn được ở Đêm 1; `startNight(3)` không hồi lượt
    - Thêm test `locked`: `brainLeft = 0` rồi bấm lại camera đang gắn → `'locked'` (không phải `'empty'`); camera đang gắn có Brain_Alert, bấm lại → `alerts` giữ nguyên; `paused = true` rồi bấm lại → `'paused'`
    - _Requirements: 8.3, 8.14, 22.2_

  - [ ]* 28.4 Cập nhật property test cho bất biến Brain_Charges
    - File `tests/prop-07-brain-invariant.test.mjs`, vẫn là một test fast-check, `numRuns ≥ 100`
    - Op `'brain'` trên camera đang gắn (khi `status === 'playing' && !paused && isActive(cam) && armed.has(cam)`): kiểm kết quả `{ok:false, reason:'locked'}`, `brainLeft`, `[...armed]`, `[...alerts]` không đổi
    - `checkStep`: `brainLeft` không tăng giữa hai bước trong cùng game (chỉ `newGame` đặt lại 5); thêm op `{op:'rearm'}` trọng số nhỏ, gọi `toggleBrain` trên một camera ngẫu nhiên trong `armed` (nếu có)
    - Cập nhật header thành `// **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.10, 8.12, 8.13, 8.14**`
    - **Property 7: Bất biến Brain_Charges**
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.10, 8.12, 8.13, 8.14**

- [x] 29. Final checkpoint - Chạy `npm test`, build thử và kiểm não ruồi
  - Chạy `npm test`, rồi `npx vite build --outDir .tmpbuild28` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục bằng PowerShell `Remove-Item -Recurse -Force .tmpbuild28`
  - Nhờ người dùng kiểm bằng mắt: `#night=1&scene=monitor`, bấm nút đỏ CAM 1 hai lần → lần hai có tiếng lỗi và Toast "Không thể tắt não ruồi", số lượt không đổi; mở Bảng tin thấy dòng "Đã bật thì không thể tắt."
  - _Requirements: 3.5, 8.3_
  - Ensure all tests pass, ask the user if questions arise.

- [x] 30. Game_Logic: tượng cố định CAM 4
  - [x] 30.1 `CAM4_FIXED`, `CAM4_MOVABLE`, `pickVariant(4)` và `CAM4_SPOTS[4]` trong `src/game.js`
    - Xuất `CAM4_FIXED = 2` (Equestrian_Statue) và `CAM4_MOVABLE = [1, 3, 4, 5, 6, 7]` theo mục 2 của design đợt 6
    - `pickVariant(4)`: `type = pick(CAM4_TYPES)`, `[i, j] = this.pickPair(0, CAM4_MOVABLE.length)`, trả `{ type, a: CAM4_MOVABLE[i], b: CAM4_MOVABLE[j], spot: this.pickIndex(CAM4_SPOTS.length) }`; `a ≠ b`, không bao giờ là 0 hay `CAM4_FIXED`
    - Đổi phần tử 4 của `CAM4_SPOTS` từ `[-2.8, -1.9]` thành `[-3.4, -1.4]` theo mục 11.6 (đợt 6b), giữ thứ tự và 4 phần tử còn lại: `[[-0.8, -2.1], [1.5, -2.3], [-1.0, 0.6], [2.2, -1.0], [-3.4, -1.4]]`; sửa chú thích thành "cách vị trí ban đầu ≥ 1,3 m (spot 4 cách vị trí 4 khoảng 1,39 m)"
    - Số lần gọi `rng()` giữ nguyên 4 (1 type + 2 pickPair + 1 spot); `CAM4_SPOTS` vẫn 5 phần tử; không đổi `CAM4_TYPES` và luật Đêm 3 của CAM 4
    - Chạy `npm test`; test hiện có không kiểm `a, b` hay tọa độ `CAM4_SPOTS` nên phải pass mà không sửa
    - _Requirements: 12.2, 12.6, 12.15, 12.16_

  - [ ]* 30.2 Cập nhật property test biến thể cho CAM 4
    - File `tests/prop-04-variants.test.mjs`: import thêm `CAM4_MOVABLE`; nhánh `case 4` thay `isIdx(v.a, 1, 7)` / `isIdx(v.b, 1, 7)` bằng `CAM4_MOVABLE.includes(v.a)` / `CAM4_MOVABLE.includes(v.b)`, giữ `assert.notEqual(v.a, v.b)`
    - Vẫn một test fast-check, `numRuns ≥ 100`, giữ comment tag `// Feature: night-shift-horror, Property 4: Biến thể hợp lệ và ổn định`
    - **Property 4: Biến thể hợp lệ và ổn định**
    - **Validates: Requirements 12.2, 12.15**

  - [ ]* 30.3 Viết unit test ví dụ cho `pickVariant(4)`
    - `tests/game.test.mjs`: `CAM4_MOVABLE` không chứa 0 và `CAM4_FIXED`; `pickVariant(4)` với `seq` gồm giá trị biên 0 và 0,999999 ở mọi vị trí rng → `a, b ∈ CAM4_MOVABLE`, `a ≠ b`, không bằng 0 hoặc `CAM4_FIXED`
    - Qua 2000 lần với `mulberry32`, mỗi phần tử của `CAM4_MOVABLE` xuất hiện ít nhất một lần làm `a`
    - Theo mục 11.7: `CAM4_SPOTS.length === 5` và `CAM4_SPOTS[4]` deep-equal `[-3.4, -1.4]`
    - _Requirements: 12.2, 12.15, 12.16_

- [x] 31. Checkpoint - Chạy `npm test`
  - Ensure all tests pass, ask the user if questions arise.

- [x] 32. Tượng CAM 4 giống người thật trong `world3d.js`
  - [x] 32.1 Bộ dựng `createSculptedFigure`
    - Hàm cục bộ trong `src/world3d.js` `createSculptedFigure({ sex, tall = 1, build = 1, outfit, seed })` theo mục 4 của design đợt 6, chỉ dùng cho chỉ số 1, 3, 5, 6, người cưỡi ở chỉ số 2 và bản fallback của 4, 7 (chỉ số 0 dùng `createCarvedFigure` ở task 32.4); trả cùng cấu trúc `createMannequin`: `{ group, head, neck, arms: { L/R: { sh, el, hand } }, legs: { L/R: { hip, knee } }, parts }`; hông y = 0,92·T, vai ≈ 1,43·T, đỉnh đầu ≈ 1,75·T, đầu ≈ H/7,5; số đo vai/hông riêng cho nam và nữ
    - Thân `LatheGeometry` 14 điểm thiết diện elip, 24 phân đoạn (ngực nam bằng sphere chìm); tay chân lathe thon có phình cơ, 16 phân đoạn; sphere tại vai, khuỷu, hông, gối che khe khi gập
    - Bàn tay găng + 4 ngón `CapsuleGeometry` gập 20° + ngón cái; bàn chân hoặc giày; đầu lathe trán–gáy–cằm với mũi, cung mày, gò má, hàm, hốc mắt tối; tóc tạc bằng sphere cap đẩy đỉnh theo value noise từ `rng(seed)`, nữ có búi; mũ thay tóc khi `outfit` có mũ
    - Quần áo lathe dạng ống đẩy đỉnh theo sin (nếp gấp 0,006–0,012 m); một instance `MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.45, metalness: 0, emissive: 0x141412 })` cho mọi tượng code, vật liệu bệ 0xb8b4ac `roughness 0.7`
    - Gộp khối tĩnh cùng đoạn xương bằng `BufferGeometryUtils.mergeGeometries` (khoảng 12–16 draw call mỗi tượng)
    - `poseMannequin`: thêm tùy chọn `hipL, hipR, kneeL, kneeR` (mặc định 0, không đổi hành vi hiện có của các cảnh khác); joint và trục xoay trùng ma-nơ-canh cũ
    - _Requirements: 12.7, 12.19_

  - [x] 32.2 Phòng và camera mới trong `createCam4`
    - Sàn 16 × 16 tâm z = 0,5 (z ∈ [-7.5, 8.5]); tường cuối z = -7,5 cỡ 16 × 7,5; tường bên x = ±7 cao 7,5 dài 16 tâm z = 0,5; trần plane 16 × 16 ở y = 7,5 mặt quay xuống, vật liệu tường tối `roughness 1`
    - Fog 8–22 (giữ màu 0x060706); camera fov 60 tại (3.0, 6.0, 7.2) `lookAt` (-0.3, 2.4, -2.4), far 40; cập nhật `fov0`/`homeQuat` để `setView`/`resetView` dùng camera mới
    - Spotlight chính (1.8, 7.0, 2.0) nhắm (0.1, 1.5, -3.5), cường độ 140, tầm 24; spot phụ 60 tại (-2.5, 7.0, 0) nhắm Axe_Figure (target chỉnh lại ở task 32.4); bụi lơ lửng y ∈ [0, 6], z ∈ [-7, 4]
    - _Requirements: 12.4, 12.14, 12.20, 12.21_

  - [x] 32.3 Dựng 5 loại tượng và bệ
    - Theo bảng mục 5 của design đợt 6: Hermes_Statue (cánh tay phải cụt giơ lên, vải vắt tay trái, cột thân cây, vải quấn hông), Equestrian_Statue (ngựa chồm, người cưỡi ngồi, mũ ba góc, áo khoác dài, kiếm cong `ExtrudeGeometry` giơ cao), David_Statue (contrapposto bằng `hipL/kneeL`, tóc xoăn, vải quấn hông), Flower_Maiden_Statue (váy dài 10 nếp, vòng hoa trên đầu, giỏ hoa), Pickaxe_Labourer_Statue (áo vải thô xắn tay, quần ống rộng, ủng, cuốc chéo trước ngực); tư thế cố định đúng các giá trị trong bảng; không tượng nào khỏa thân
    - Bệ theo bảng mục 1 (Hermes 0,7 × 0,7 × 0,5; ngựa 1,4 × 2,8 × 0,8 có gờ; David 0,75 × 0,75 × 0,9; Flower_Maiden tròn r 0,45 cao 0,35; Pickaxe tấm đá 0,6 × 0,6 × 0,08) là con của `m.group`; thân đặt trong group con `body` ở y = chiều cao bệ; `group.position.y = 0`; lưu `m.headY0` = độ cao đầu thực (bệ + 1,6·T)
    - Equestrian: bệ và ngựa dời lùi trong group bằng offset con `z = -0.8` (phương án A, footprint x ∈ [-0.6, 0.8], z ∈ [-5.5, -2.7]); người cưỡi `createSculptedFigure({ sex: 'male' })` ngồi (hông −1,4, gối +1,6) trong group `riderTurn` có pivot ở hông trên lưng ngựa; tổng chiều cao ngựa + người cưỡi ≈ 5,25 m, đỉnh kiếm ≤ 6,35 m kể cả bệ
    - _Requirements: 12.8, 12.9, 12.10, 12.11, 12.12, 12.13, 12.16, 12.18, 12.20_

  - [x] 32.4 Gán tượng vào 8 vị trí, Axe_Figure, GLB và `cam4turn`
    - Gán theo mục 1 của design đợt 6: 0 Axe_Figure, 1 Hermes, 2 Equestrian (`CAM4_FIXED`), 3 David, 4 Victorian lady, 5 Flower_Maiden, 6 Pickaxe_Labourer, 7 Victorian gent; vị trí 1–7 giữ nguyên, chỉ `defs[0]`/`home[0]` đổi thành [-3.1, -3.4], yaw 0,5 (mục 11.6)
    - Axe_Figure theo mục 11.1: hàm mới `createCarvedFigure({ seed = 9, baseH = 0.6 })` trả `{ group, head, neck, arms, legs, parts, headY0, stump, waxFace }`; H = 1,75 m, đầu 0,36 m (mặt dài, cằm thu 0,8), gờ mày, mũi nêm to, hốc mắt tối, râu trụ 5 cạnh dài 0,34 gắn vào `head`, thân hộp vai vát, khố liền thân + vạt trước, chân khuỵu (`hip.rotation.x = −0.18`, `knee.rotation.x = +0.30`), tay cùng trục với `createMannequin`; mũi, gờ mày, hốc mắt ghi vào `parts.face`
    - Mọi khối là `BoxGeometry`/`CylinderGeometry` 5–7 cạnh qua hàm `chisel(geo, R, amp)` (dịch đỉnh gộp theo vị trí ±0,008–0,02 m bằng `rng(seed)`, rồi `computeVertexNormals()`); một vật liệu `MeshStandardMaterial({ color: 0xcfc8b6, roughness: 0.75, metalness: 0, emissive: 0x0e0d0b, flatShading: true })`; không dùng sphere hay lathe mịn
    - Tree_Stump_Base theo mục 11.2: `CylinderGeometry(0.42, 0.48, 0.6, 11, 3)` tâm y = 0,3, con của `group`, hông qua `chisel` amp 0,02, 5 gờ rễ; vật liệu mảng `[side, top, bottom]` màu 0xa89f8c `flatShading`, mặt trên có `CanvasTexture` 128 × 128 vẽ 7 vòng năm và 1 vết nứt; mọi bộ phận tượng đặt cao lên h = 0,6
    - Rìu theo mục 11.3: `makeAxe({ len = 0.95, pivot = 0.195 } = {})` (mặc định giữ đúng hình học cũ); Axe_Figure gọi `makeAxe({ len: 1.25, pivot: 0 })`; rìu là con của `group`, không phải con của `hand`
    - Tính một lần khi dựng: T0 (e = 0, gốc rìu (0,16, h, 0,32), `rotation.x = −0.10`, lưỡi xòe ra +x) và T1 (e = 1, từ ma trận `hand` phải ở góc cũ của `poseAxe(1)` nhân phép quay cũ, dịch −0,20 m dọc cán); `poseAxe(e)` dùng `position.lerpVectors(p0, p1, e)` và `quaternion.slerpQuaternions(q0, q1, e)`, giữ `ease(v)` và thời điểm cũ
    - Hàm `solveArm(arm, target)` (IK hai đoạn giải tích trong hệ group): tay phải bám điểm nắm chạy dọc cán từ 1,05 m (e = 0) tới 0,20 m (e = 1); tay trái buông dọc thân ở e = 0 (`shL [0.05, 0.12]`, `elL -0.1`, không chạm cán), từ e ≥ 0,3 trộn dần sang IK tới điểm 0,45 m dọc cán; `headY` lerp 0,3 → 0, `headX` 0 → 0,15, yaw group 0,5 → 0,2
    - Spot phụ (đã thêm ở 32.2) nhắm lại vào (-3.1, h + 1,2, -3.4)
    - GLB: callback chỉ thay children cho `[4, 7]` (`kind` 4 `'lady'`, 7 `'gent'`), `glbYaw` chỉ khác 0 cho 4 và 7; fallback khi GLB lỗi là `createSculptedFigure` mặc váy/áo đuôi tôm thời Victoria, luôn đủ 8 tượng
    - Import `CAM4_MOVABLE` (và `CAM4_FIXED` nếu cần) từ `game.js`; `applyState` đổi `valid(k)` thành `CAM4_MOVABLE.includes(k)`; `swap`/`move` vẫn đổi `group.position` nên bệ đi cùng tượng; `group.position` và `group.rotation.y` của ngựa không đổi trong mọi trạng thái
    - `stage === 'cam4turn'` theo mục 11.5: nhánh chỉ số 2 xoay `riderTurn.rotation.y` về camera, kẹp ±1,2 rad, đầu người cưỡi ngẩng/quay như tượng khác; pitch = `atan2(camera.y − (g.position.y + m.headY0), hypot(dx, dz))` kẹp theo `m.pitchMax`; mọi builder trả `headY0` (Axe_Figure `h + 1.55` = 2,15; Realistic_Human_Form `baseH + 1.6·T`; GLB 1,62; người cưỡi theo lưng ngựa) và `pitchMax` (0,35 cho Axe_Figure, 0,6 cho tượng khác); rìu và gốc cây xoay cùng group, `poseAxe` chạy trước nhánh quay; vẫn trả `p` cho rung và nhiễu cuối pha
    - `resetStatues` trả `riderTurn.rotation.y` và đầu người cưỡi về home cùng các tượng khác
    - _Requirements: 12.1, 12.3, 12.5, 12.6, 12.14, 12.15, 12.16, 12.17, 12.22, 12.23, 12.24, 12.25, 12.26, 12.27, 15.1, 15.6, 16.3_

  - [x] 32.5 Debug hash `v4` trong `src/main.js`
    - `debugBoot`: `overridePair(v, a, b, 1, 7)` giữ miền 1..7, nhưng nếu `a` hoặc `b` bằng `CAM4_FIXED` (import từ `game.js`) thì bỏ qua giá trị đó và giữ variant đã sinh, nên `v4=swap,2,5` và `v4=move,2,,0` không di chuyển ngựa
    - Sửa chú thích "tượng a,b ∈ 1..6" thành "a,b ∈ CAM4_MOVABLE"
    - _Requirements: 12.15_

  - [x] 32.6 Mặt sáp Wax_Face_Style khi quay đầu trong `createCam4`
    - Theo mục 11.4 (đợt 6b): tách phần tạo mesh mặt của `attachWaxFace` thành `waxFaceMesh(seed, kind)` (cùng `SphereGeometry(0.126, 20, 16, π/2 − 0.95, 1.9, 0.3, 2.2)` và `waxFaceTexture`); `attachWaxFace` gọi lại hàm này, không đổi hành vi CAM 2 và Roaming_Scare
    - `makeWaxMask(seed, kind, scale)`: `waxFaceMesh` với `MeshBasicMaterial` riêng (`transparent: true`, `opacity: 0`, `alphaTest: 0.02`), `renderOrder = 2`, `visible = false`; kind luân phiên `'cracked'`/`'ghost'` theo chỉ số tượng, seed = 40 + i, không dùng `'inverted'`
    - Gắn mask cho cả 8 tượng: tượng code (0, 1, 3, 5, 6, fallback 4/7) là con của `head`, mặt trước mask cách đầu mũi tạc ≥ 0,01 m, scale 1,35 cho Axe_Figure và 0,95 cho Realistic_Human_Form; người cưỡi là con của `head` người cưỡi trong `riderTurn`, scale 0,95; GLB (4, 7) dùng `faceAnchor` (Group, con của `m.group`, vị trí theo tâm bbox sau scale ở y 1,75 − 0,13, `rotation.y = glbYaw[i]`, mask ở z = +0,11) tạo sau bước xóa children trong callback GLB
    - Nhánh `stage === 'cam4turn'`: `mask.visible = true`, `opacity = k`, `scale = s0 · (0.7 + 0.3k)`; khi k ≥ 0,5 ẩn `parts.face` để mặt tạc không xuyên mask; mặt sáp giữ tới CAM4_Destroyed
    - `resetStatues()` đặt mọi mask `visible = false`, `opacity = 0` và bật lại `parts.face`, nên ngoài pha `cam4turn` và sau khôi phục mặt tạc trở lại
    - _Requirements: 16.1, 16.4, 16.5, 16.6, 15.1_

- [x] 33. Final checkpoint - Chạy `npm test`, build thử và kiểm hình CAM 4
  - Chạy `npm test`, rồi `npx vite build --outDir .tmpbuild30` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục bằng PowerShell `Remove-Item -Recurse -Force .tmpbuild30`
  - Nhờ người dùng kiểm bằng mắt ở bản 3D (zoom 1 rồi W để zoom 2) theo mục 9 của design đợt 6: `#night=1&scene=monitor&cam=4` (8 tượng đúng vị trí, ngựa và mũi kiếm không chạm mép khung, thấy trần và tường cuối, chi tiết Req 12.8–12.12 rõ sau CCTV_Filter, không tượng khỏa thân); `&anom=4&v4=axe` (rìu một tay → hai tay); `&anom=4&v4=swap,a,b` cho mọi cặp trong {1,3,4,5,6,7} (bệ đi cùng tượng, không chạm bệ ngựa, nằm trong khung); `&anom=4&v4=move,a,,spot` cho mọi `a` di động và `spot` 0..4, đặc biệt `v4=move,5,,0`; `v4=swap,2,5` và `v4=move,2,,0` (ngựa đứng yên); `#night=3&scene=monitor&cam=4&anom=4` chờ `cam4turn` (người cưỡi vặn thân, ngựa đứng yên, sau khôi phục về home); đổi tên tạm `victorian_model.glb` (4 và 7 là bản code, vẫn 8 tượng); fps ≥ 30 qua overlay fps và `renderer.info.render.triangles`
  - Kiểm thêm theo mục 11.8 (đợt 6b):
    - `#night=1&scene=monitor&cam=4`: Axe_Figure tạc thô (cạnh gãy giữa mặt đẽo thấy rõ), mặt dài, mũi to, gờ mày, râu tới ngực, khố liền thân, gối khuỵu nhẹ; chống rìu một tay trước thân, cán gần thẳng đứng, đầu dưới chạm mặt gốc cây, lưỡi ở trên tay, tay trái buông không chạm cán; gốc cây có vân vòng năm, nằm trọn trong khung
    - `&anom=4&v4=axe`: chuyển mượt từ chống rìu sang hai tay giơ bổ, tay luôn bám cán, rìu không xuyên râu, thân, đầu, không chạm mép khung
    - `&anom=4&v4=swap,3,4`: vẫn thấy mặt, râu, rìu tượng 0
    - `&anom=4&v4=move,a,,4` cho mọi `a ∈ {1, 3, 4, 5, 6, 7}`: tượng ở [-3.4, -1.4], không chạm gốc cây, vẫn thấy mặt, râu, rìu tượng 0
    - `#night=3&scene=monitor&cam=4&anom=4`: chờ `cam4turn`, cả 8 Wax_Figure (kể cả người cưỡi, Axe_Figure và 2 GLB) hiện mặt Wax_Face_Style nhìn về camera, mũi tạc không xuyên mask, râu không xuyên ngực; mặt sáp giữ tới khi màn hình bị phá; sau khôi phục mặt tạc trở lại, mask ẩn
    - Đổi tên tạm `victorian_model.glb`: mask gắn đúng lên đầu bản fallback
  - _Requirements: 12.4, 12.14, 12.15, 12.16, 12.17, 12.21, 12.22, 12.23, 12.24, 12.25, 12.26, 12.27, 15.1, 16.4, 16.5, 16.6_
  - Ensure all tests pass, ask the user if questions arise.

- [x] 34. Ngựa quay ngang, chỉ quay đầu, Glowing_Eyes trong `world3d.js`
  - [x] 34.1 `buildEquestrian` mới
    - Theo mục 12.2 của design: bỏ `BZ = -0.8` và yaw 0,25; group `pedestal` offset (−0,7; −2,1), yaw 1,840; bệ nằm trong `pedestal`; căn ngựa sao cho đuôi cách mép sau bệ 0,05 m
    - Tách `horseHead` (pivot [0, 1.86, 1.08]) gồm ống đầu, trán, mõm, tai, mắt, lỗ mũi
    - Mắt ngựa Glowing_Eyes (r 0,03 + quầng) là con của `horseHead`, ẩn mặc định
    - Trả thêm `horseHead`, `horseEyes`/`horseGlow`, `riderHead`
    - Sau khi code chạy một script Node tạm kiểm lại khoảng hở, tường, trần, ndc với mô hình thật rồi xóa script; nếu khoảng hở < 0,15 m dùng phương án dự phòng offset (0,2; −1,8)
    - _Requirements: 12.10, 12.13, 12.14, 12.16, 12.20_

  - [x] 34.2 Mắt trên mặt sáp trong `makeWaxMask`
    - Thêm 2 mắt + quầng vào group `fit` theo mục 12.5 (công thức phi/theta), vật liệu `opacity: 0`, `toneMapped: false`, `fog: false`, `depthWrite: false`, `renderOrder = 3`
    - Trả thêm `eyes`
    - _Requirements: 16.7, 16.8, 16.9_

  - [x] 34.3 Nhánh `cam4turn` chỉ quay đầu trong `createCam4`
    - Theo mục 12.3–12.5: bỏ `g.rotation.y += …` và nhánh `riderTurn` trong `applyState`
    - `turnHeads` gồm `{ node, homeQ, yawMax }`: `head` tượng code (gồm fallback 4/7), `riderHead`, `horseHead` (kẹp yaw ±2,0); GLB 4/7 dùng `faceAnchor` thêm vào trong callback GLB
    - `faceCamQuat` dùng vị trí thế giới của đầu (`getWorldPosition`), pitch kẹp ±1,2; `slerp` từ `homeQ` theo k
    - Khi k ≥ 0,5 ẩn `parts.beard`/`parts.face` (Axe_Figure) và dây cương `horseParts.reins`
    - Mắt opacity k, quầng 0,35k, không nhấp nháy
    - `homeQ` của Axe_Figure lấy sau `poseAxe` mỗi khung
    - `resetStatues`: trả mọi node về `homeQ`, bật lại râu, mặt tạc, dây cương, ẩn mắt và quầng
    - _Requirements: 15.1, 15.6, 16.4, 16.5, 16.6, 16.7, 16.9_

- [x] 35. Final checkpoint - Chạy `npm test`, build thử và kiểm mắt CAM 4
  - Chạy `npm test`, rồi `npx vite build --outDir .tmpbuild34` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục bằng PowerShell `Remove-Item -Recurse -Force .tmpbuild34`
  - Nhờ người dùng kiểm bằng mắt theo checklist mục 12.6 của design
  - _Requirements: 12.10, 12.13, 15.1, 15.6, 16.4, 16.5, 16.6, 16.7, 16.8, 16.9_
  - Ensure all tests pass, ask the user if questions arise.

- [x] 36. Tình tiết E: `src/story.js`, Staff_Photo theo đêm và Night_Reveal
  - [x] 36.1 Tạo module thuần `src/story.js`
    - Theo mục 14.1 của design: export `STAFF_PHOTOS` (`4: 'assets/textures/guards_photo_v2.jpg'`, `5: 'assets/textures/guards_photo_v3.jpg'`), `staffPhotoVersion(night)` (1 → 4, khác → 5), `resolveStaffPhoto(night, loaded)` (5 chỉ khi phiên bản là 5 và `loaded[5]`; rồi 4 khi `loaded[4]`; ngược lại `null` = chân dung vẽ bằng code; Đêm 1 không bao giờ trả 5), `NIGHT_REVEALS` và `nightReveal(night, won)`
    - Hai dòng của Đêm 1 và Đêm 2 chép nguyên văn từ Req 25.7, 25.8 (dấu "–" là U+2013, dấu ba chấm là ba ký tự `.`, giữ dấu ngoặc kép); Đêm 3 không có mục; `won = false` trả `null`
    - Không import DOM hay Three.js; các hàm chỉ nhận `night` (và `won`, `loaded`), không nhận Brain_Charges, số lần thử lại, Cam1_Mode hay CAM1_Destroyed
    - _Requirements: 25.1, 25.4, 25.5, 25.7, 25.8, 25.10, 25.11, 25.12, 25.13, 25.14_

  - [ ]* 36.2 Viết property test cho phiên bản Staff_Photo
    - File `tests/prop-22-staff-photo.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 22: Phiên bản Staff_Photo`, `numRuns ≥ 100`
    - **Property 22: Phiên bản Staff_Photo**
    - **Validates: Requirements 25.1, 25.2, 25.4, 25.5, 25.14**

  - [ ]* 36.3 Viết property test cho Night_Reveal
    - File `tests/prop-23-night-reveal.test.mjs`, so khớp từng ký tự với chuỗi trong Req 25.7, 25.8
    - **Property 23: Night_Reveal xác định**
    - **Validates: Requirements 25.7, 25.8, 25.11, 25.12, 25.13**

  - [x] 36.4 `room3d.setStaffPhoto` trong `createRoom` của `world3d.js`
    - Bỏ `TextureLoader` nạp `guards_photo.jpg` (~l.2578); giữ `CanvasTexture` chân dung vẽ bằng code hiện có làm bản dự phòng
    - Thêm vào API `room3d` (~l.2691) `setStaffPhoto(version, img)`: `version` 4 hoặc 5 → dựng `new THREE.Texture(img)` (`needsUpdate = true`, colorSpace như texture cũ, cache theo version) từ chính `Image` mà main.js dùng cho Zoom_Modal; `null` → canvas code; gán `pMat.map` rồi `pMat.needsUpdate = true`
    - Không đổi vị trí, kích thước khung ảnh hay vật thể Room khác
    - _Requirements: 25.2, 25.3, 25.4, 25.5, 21.4_

  - [x] 36.5 Nạp ảnh, chốt `nightPhoto` và Night_Reveal trong `main.js`
    - Thay `guardsPhoto` cố định (l.21) bằng `staffImgs = {4: new Image(), 5: new Image()}` nạp sớm theo `STAFF_PHOTOS`; `staffLoaded = {4:false, 5:false}` đặt `true` trong `onload`, giữ `false` khi `onerror`, không Toast và không hiện lỗi cho Player (người dùng tự cung cấp hai file ảnh; code phải chạy đúng khi file thiếu)
    - `enterNight(n)`: trước `game.startNight(n)` và trước khung hình Room đầu tiên, `nightPhoto = resolveStaffPhoto(n, staffLoaded)` rồi `room3d?.setStaffPhoto(nightPhoto, nightPhoto ? staffImgs[nightPhoto] : null)`; `nightPhoto` chỉ được gán ở đây
    - `activate('painting')` (l.292–301): vẽ `staffImgs[nightPhoto]` khi khác `null`, ngược lại `art.painting_zoom`; giữ tiêu đề "PHOTO: THE GUARDS", không thêm chú thích
    - Handler `won` (~l.604): thứ tự "Dawn breaks. Minh survived one more night.", "But tomorrow night there will be more.", khối `<div class="reveal">` (mỗi dòng một `<p>` gán bằng `textContent`, không `innerHTML`) khi `nightReveal(night, true)` khác `null`, "Fly brain charges left: X/5.", nút "GO TO NIGHT N+1" bật ngay
    - CSS `.reveal` kiểu Burnt_Notes: chữ nghiêng, màu nâu xám, nền giấy cháy (gradient), `font-size` ~0,9em, margin dọc ≤ 12 px, không animation gõ chữ; `#screenText` giữ `max-height` để màn hình 1280×720 không cuộn
    - Màn hình thua không gọi `nightReveal`; bản `?2d` không có `room3d` vẫn chạy (gọi `room3d?.`)
    - _Requirements: 2.1, 3.4, 5.10, 25.2, 25.3, 25.4, 25.5, 25.6, 25.7, 25.8, 25.9, 25.12, 25.13, 24.1, 24.5_

- [x] 37. Game_Logic: CAM 1 bị phá, Watch_Deadline và Cam1_Mode
  - [x] 37.1 Hằng số, trạng thái và vòng đời Cam1_Mode trong `game.js`
    - Export `CAM1_DEADLINE = 15`, `CAM1_SMASH = 1.5`, `WATCH_DEADLINE = 5` và `GARDEN_SPOTS = [[-1.0,0.2],[0.8,-1.8],[2.6,0.6],[4.2,-2.4],[5.6,0.0],[3.0,-4.8],[7.6,-3.6],[-0.4,-4.0]]` (renderer import từ đây, giá trị có thể được chỉnh ở task 40.1)
    - Trạng thái theo bảng mục 15.1: `cam1 = {destroyed:false, smashT:0}` đặt lại trong `resetNightState`; `cam1Mode`, `cam1ModeAtStart`, `hiddenSinceNight`, `brainLostCam1`; `newGame` đặt `cam1Mode='original'`, `hiddenSinceNight=null`, `brainLostCam1=0`
    - `startNight(n)` lưu `cam1ModeAtStart = cam1Mode` trước `resetNightState`; thêm `retryNight(n)`: `cam1Mode = cam1ModeAtStart` rồi `startNight(n)` (RETRY khôi phục snapshot đầu đêm, game mới về original)
    - `cam1Rules() = night <= 2 && cam1Mode === 'original'`
    - Mỗi Anomaly khởi tạo `watchT = 0` lúc sinh; `pickVariant(1)` giữ dạng `{ bush: 0..7 }` chọn đều cho cả hai mode (khi hidden renderer hiểu chỉ số này là Garden_Spot), để Property 4 không đổi
    - _Requirements: 26.1, 26.2, 26.12, 26.14, 26.18, 26.25, 9.2, 8.15_

  - [x] 37.2 Watch_Time, `deadlineOf` và `applyCam1Rule` trong `update(dt)`
    - Bước (3), cạnh `cam4turn`: Anomaly CAM 1 `stage === 'cam1smash'` → `cam1.smashT += dt`; `smashT >= CAM1_SMASH` → `destroyCam1()` (task 37.3)
    - Bước (4), vòng tuổi: Anomaly `!caught && stage == null` và `watching === cam` → `a.watchT += dt` khi `(cam === 1 && cam1Rules()) || (cam === 4 && night === 3)`; không xét zoom/pan; đổi camera hoặc rời Monitor_View chỉ làm `watching` khác, `watchT` giữ nguyên; không có UI cho Watch_Time
    - Thay `night3Deadline(cam)` bằng `deadlineOf(cam, a)`: hạn Đêm 3 như cũ, hoặc `CAM1_DEADLINE` khi `cam === 1 && cam1Rules() && !a.caught`; Anomaly có hạn không bị xóa theo Lifetime
    - Bước (8): `applyCam1Rule()` ngay trước `applyNight3Deadlines()`: `cam1Rules()`, Anomaly CAM 1 `!caught && stage == null` và `(a.age >= CAM1_DEADLINE || a.watchT >= WATCH_DEADLINE)` → `stage='cam1smash'`, `cam1.smashT = 0`, emit `cam1_smash {cam:1}`
    - `applyNight3Deadlines`: điều kiện CAM 4 đổi thành `a.age >= CAM4_DEADLINE || a.watchT >= WATCH_DEADLINE`
    - Fly_Brain (bước 6) giữ điều kiện `stage == null` nên không bắt Anomaly `cam1smash`
    - _Requirements: 26.2, 26.3, 26.21, 26.25, 15.35, 15.36, 6.7, 4.17, 8.16, 20.1_

  - [x] 37.3 `destroyCam1`, `isActive`, `report`, `win` và `feedState`
    - `destroyCam1()`: xóa Anomaly CAM 1 (không tăng `reported`), xóa Brain_Alert CAM 1; `armed.has(1)` → `armed.delete(1)`, `brainLostCam1++`, emit `brain_lost {cam:1}`; `cam1 = {destroyed:true, smashT:0}`; emit `cam1_destroyed`; không đặt bộ đếm khôi phục, không khởi tạo `roam`
    - `isActive(1)` trả `false` khi `cam1.destroyed` (sinh Anomaly tự loại CAM 1 qua `isFree`)
    - `report(1)`: Anomaly CAM 1 ở `cam1smash` → `{ok:false, reason:'busy'}`, không đổi Paralysis, `reported`, `smashT`; CAM 1 không hoạt động → kết quả no-signal như CAM 4 (không Paralysis)
    - `win()`: `cam1.destroyed && night < 3 && cam1Mode === 'original'` → `cam1Mode='hidden'`, `hiddenSinceNight = night + 1`; `win/lose/abandonNight` giữa Cam1_Smash không gọi `destroyCam1`, Fly_Brain trên CAM 1 đi qua `loseArmedBrains`
    - Bất biến mới: `brainLeft + armed.size + brainCaught + brainLostCam4 + brainLostCam1 + brainLostNight === 5`
    - `feedState(1)` thêm `mode: cam1Mode`, `smashT`, `destroyed`
    - _Requirements: 26.6, 26.7, 26.11, 26.13, 26.15, 26.22, 26.24, 4.8, 7.4, 8.10, 8.14, 8.15_

  - [x] 37.4 Sửa test hiện có bị ảnh hưởng bởi luật CAM 1
    - `tests/game.test.mjs`: `brainSum` (l.176) cộng thêm `brainLostCam1`; các test Đêm 1 dùng `seq([0])` chạy lâu (l.72, 118, 143, 155, 548, 562 và test hết giờ l.14): sửa theo mục đích từng test (báo cáo CAM 1, gắn Fly_Brain lên CAM 1, hoặc chọn `seq` sinh camera khác), không nới assert; `feedState` test (l.562) cập nhật kỳ vọng nếu thêm trường cho CAM 1
    - `tests/prop-07-brain-invariant.test.mjs`: thêm `brainLostCam1` vào tổng
    - `tests/prop-09-night3-deadlines.test.mjs`: thay nhánh "không luật nào kích hoạt ở Đêm 1–2" bằng: Đêm 1–2, CAM 1 original vào `cam1smash` lúc 15 giây; các camera khác ở Đêm 1–2 vẫn không vào stage
    - Task này không đánh dấu `*` vì các test trên sẽ fail sau 37.2–37.3
    - _Requirements: 22.2, 22.4, 8.10_

  - [ ]* 37.5 Mở rộng property test 3, 5, 14
    - `tests/prop-03-occupancy.test.mjs`: thêm bất biến không có Anomaly CAM 1 khi `cam1.destroyed`; Anomaly `cam1smash` tính vào Max_Concurrent
    - `tests/prop-05-report.test.mjs`: `report(1)` trong `cam1smash` trả `busy`
    - `tests/prop-14-pause.test.mjs`: snapshot thêm `cam1` và `watchT` của mọi Anomaly
    - **Validates: Requirements 6.2, 26.3, 26.7, 26.11, 20.1, 20.3**

  - [ ]* 37.6 Viết property test cho hạn chót CAM 1
    - File `tests/prop-15-cam1-deadline.test.mjs`
    - **Property 15: Hạn chót CAM 1**
    - **Validates: Requirements 26.2, 26.3, 26.21, 6.7, 22.4**

  - [ ]* 37.7 Viết property test cho tích lũy Watch_Time
    - File `tests/prop-16-watch-time.test.mjs`, mô hình tham chiếu cho chuỗi `setWatching`/`tick`/pause (pause = không gọi `update`)
    - **Property 16: Tích lũy Watch_Time**
    - **Validates: Requirements 26.25, 15.35, 4.17, 20.1**

  - [ ]* 37.8 Viết property test cho điều kiện đến trước và phá một lần
    - File `tests/prop-17-first-of-single.test.mjs`
    - **Property 17: Điều kiện nào đến trước và phá tối đa một lần**
    - **Validates: Requirements 26.3, 26.7, 15.35**

  - [ ]* 37.9 Viết property test cho hệ quả CAM1_Destroyed
    - File `tests/prop-18-cam1-destroyed.test.mjs`
    - **Property 18: Hệ quả CAM1_Destroyed**
    - **Validates: Requirements 26.6, 26.7, 26.11, 4.8, 7.4**

  - [ ]* 37.10 Viết property test cho bất biến Brain_Charges mở rộng
    - File `tests/prop-19-brain-invariant-cam1.test.mjs`, chuỗi thao tác qua nhiều Night có cả CAM1_Destroyed và CAM4_Destroyed
    - **Property 19: Bất biến Brain_Charges mở rộng**
    - **Validates: Requirements 8.10, 8.14, 8.15, 8.16**

  - [ ]* 37.11 Viết property test cho Cam1_Mode qua các Night
    - File `tests/prop-20-cam1-mode.test.mjs`, chuỗi kết quả thắng/thua/`retryNight`/`newGame`
    - **Property 20: Cam1_Mode qua các Night**
    - **Validates: Requirements 26.12, 26.13, 26.14, 26.15, 26.21**

  - [ ]* 37.12 Viết property test cho Night kết thúc giữa Cam1_Smash
    - File `tests/prop-21-end-during-smash.test.mjs`
    - **Property 21: Night kết thúc giữa Cam1_Smash**
    - **Validates: Requirements 26.1, 26.24**

  - [ ]* 37.13 Viết unit test ví dụ cho CAM 1 và Watch_Deadline
    - `tests/game.test.mjs` theo mục 17 của design: Cam1_Smash dài đúng 1,5 giây và `timeLeft` vẫn giảm; pause (không gọi `update`) không đổi `smashT`/`watchT`; Fly_Brain gắn trong lúc smash bị mất, emit `brain_lost {cam:1}`; xem CAM 1 3 giây, rời, xem tiếp 2 giây → `cam1smash`; báo cáo hoặc Fly_Brain bắt trước 5 giây → không phá; CAM 4 ở Đêm 3 với Watch_Time tương tự, Đêm 1–2 xem CAM 4 > 5 giây không vào stage; Đêm 3 và hidden: xem ô CAM 1 > 5 giây không phá; `hiddenSinceNight` chỉ đúng ở Night ngay sau, kể cả khi `retryNight`
    - _Requirements: 22.2, 22.4, 26.15, 26.25, 15.35_

- [x] 38. Checkpoint - Chạy `npm test`
  - Ensure all tests pass, ask the user if questions arise.

- [x] 39. Âm thanh, nhãn camera và nối sự kiện CAM 1
  - [x] 39.1 `audio.js`, `music.js`, `feeds.js`
    - `audio.js`: thêm `lensHit()` (tone thấp + noise ngắn, bus entity), không thêm âm nào riêng cho Watch_Deadline
    - `music.js` `setCamera`: thêm trạng thái `'dead1'` dùng lớp `static_loop` như `'dead4'`
    - `feeds.js`: `camName(cam, mode)`; CAM 1 hidden → "CAM 1.1 - HIDDEN"; No_Signal "CAM 1  NO SIGNAL" / "CAM 1.1  NO SIGNAL" (hai dấu cách); `overlay` và `drawNoSignal` nhận `mode`, mặc định giữ hành vi cũ
    - _Requirements: 4.6, 4.7, 26.8, 26.9, 15.36, 24.3_

  - [x] 39.2 Nối Game_Logic CAM 1 vào `main.js`
    - `emit`: `cam1_smash` → `sfx.lensHit()` khi `game.watching === 1`; `cam1_destroyed` → `sfx.smash()`, impact, `fx.noise = 1` giảm về thường trong ≤ 1 giây, Toast "CAM 1 destroyed" 3 giây ở mọi mode, `music.setCamera(..., 'dead1')` khi đang xem CAM 1; `brain_lost` → Toast `` `Fly brain lost on CAM ${d.cam}` `` (thay chuỗi cố định l.598)
    - Mọi chỗ gọi `music.setCamera` (l.62/369/399/601) truyền trạng thái `'dead1'` khi CAM 1 không hoạt động
    - Truyền `game.cam1Mode` cho overlay/No_Signal của ô CAM 1 (Main_Feed, màn hình nhỏ, CRT trong Room)
    - Night_Intro_Screen (`beginNight`, l.425): thêm dòng "CAM 1 was destroyed. A hidden backup camera now covers the courtyard." dưới dòng trạng thái CAM 5 khi `game.cam1Mode === 'hidden' && n === game.hiddenSinceNight`
    - `finishEnding` RETRY gọi đường thử lại dùng `game.retryNight(n)`; START và PLAY AGAIN FROM NIGHT 1 vẫn qua `newGame` (Cam1_Mode về original)
    - Không hiển thị gì cho Watch_Time
    - _Requirements: 5.3, 8.15, 26.8, 26.9, 26.12, 26.14, 26.15, 26.16, 15.36, 24.3_

- [x] 40. Hình ảnh CAM 1: Hidden_Camera, Garden_Figure và Cam1_Smash trong `world3d.js`
  - [x] 40.1 `hiddenCam`, `setMode` và Rake cho CAM 1.1
    - `createCam1` tạo camera thứ hai `hiddenCam` fov 60 tại (11, 2.6, 4) `lookAt` (1, 1.0, −4), `makeView(hiddenCam)` riêng; trả thêm `setMode(mode)`; `render(v, t, active, state)` chọn camera, view và Rake theo `state.mode` (thiếu `state` → original như cũ)
    - Rake thứ hai `makeRoamFigure(...)` bám `hiddenCam`, điểm đứng [5.0, −1.0]; Approach_Phase, Lunge, `roam_lunge` giữ nguyên thời lượng
    - Viết script Node tạm kiểm pose bằng số: toàn thân Garden_Figure cao 1,8 m tại cả 8 `GARDEN_SPOTS` và Rake tại [5.0, −1.0] có |ndc| < 0,9, không bị che hoàn toàn (raycast tới đầu, ngực, chân), đường từ Rake tới ống kính không bị chắn, và khung hình thấy một phần mặt tiền và bụi cây; sai thì chỉnh pose, `GARDEN_SPOTS` (trong `game.js`) hoặc điểm Rake rồi chạy lại; xong xóa script
    - Không đổi camera, bố cục và `CAM1_BUSH_SPOTS` của CAM 1 gốc
    - _Requirements: 26.16, 26.17, 15.34, 4.16_

  - [x] 40.2 Garden_Figure tại Garden_Spot
    - Nạp như `createCam5` (l.4464–4468): `rigged/creepy_mannequin.glb` → `props/creepy_mannequin.glb` → `createMannequin`; clone, đặt tại `GARDEN_SPOTS[variant.bush]` khi `state.mode === 'hidden'`, mặt hướng về `hiddenCam`
    - Tư thế giơ một hoặc hai tay: clip nếu có, không thì xoay xương cánh tay trên; fallback `poseMannequin` nâng `shL/shR`; mức giơ tay và độ hiện rõ (opacity/scale như `placeArm`) theo Visibility: 0 không thấy, 1 thấy rõ toàn thân và tay giơ cao nhất; ẩn khi không còn Anomaly
    - Chất liệu sáp ma-nơ-canh, thang xám sau CCTV_Filter, không khỏa thân hay lộ chi tiết cơ thể; không dùng Roaming_Monster; ở mode hidden không hiển thị cánh tay thò từ bụi cây
    - _Requirements: 26.18, 26.19, 26.20, 21.4_

  - [x] 40.3 Cảnh Cam1_Smash và No_Signal CAM 1
    - Theo `state.smashT` khi `state.stage === 'cam1smash'` (Visibility 1, giữ bụi cây `variant.bush`): 0–0,35 giây Glowing_Eyes sáng dần tới tối đa rồi giữ, đặt trong bóng bụi cây phía sau chỗ cánh tay, quay về camera (hai `CircleGeometry` + quầng, `MeshBasicMaterial toneMapped:false`, độ sáng chỉ là hàm của `smashT`, không nhấp nháy); 0,2–0,9 giây cánh tay vươn từ chính bụi đó về ống kính; 0,9–1,1 giây bàn tay phóng to ≥ 50% khung, đập lúc ≈1,0 giây; từ 1,0 giây overlay vết nứt + chớp vỡ kính nhân `flashScale`; 1,2–1,5 giây nhiễu tăng tới đầy
    - Reduced_Flash_Mode: không strobe, độ sáng tăng thêm của chớp ≤ 50% so với khi tắt; Glowing_Eyes không đổi theo Reduced_Flash_Mode
    - Cảnh hiện trên Main_Feed, màn hình nhỏ CAM 1 và CRT trong Room (cùng `render`); khi `state.destroyed` ô CAM 1 vẽ No_Signal (qua `drawNoSignal` của task 39.1) đến hết Night
    - Giữ nguyên phần Quân đã làm trên `ai-game2` (Rake, mưa, cảnh sân) và tượng sáp/quay-đầu-chỉ-đầu ở CAM 4
    - _Requirements: 26.4, 26.5, 26.7, 26.10, 9.4, 18.6, 4.7_

- [x] 41. Debug hash cho CAM 1
  - [x] 41.1 Thêm `cam1=smash`, `cam1=destroyed`, `cam1mode=hidden` vào `debugBoot` của `main.js`
    - `cam1=destroyed` (chỉ night 1–2): gọi `destroyCam1()` ngay khi Night bắt đầu; `cam1=smash` (chỉ night 1–2): đặt một Anomaly CAM 1 gốc (variant qua `pickVariant`) vào `cam1smash` với `smashT = 0`, không chờ CAM1_DEADLINE; `cam1mode=hidden`: đặt `cam1Mode = 'hidden'` (và `cam1ModeAtStart`) trước `startNight`
    - Bỏ tham số `cam1stage=N` nếu còn; không ảnh hưởng khi địa chỉ không có tham số
    - _Requirements: 26.23_

- [x] 42. Final checkpoint - Chạy `npm test`, build thử và kiểm hình CAM 1, Staff_Photo, Night_Reveal
  - Chạy `npm test`, rồi `npx vite build --outDir .tmpbuild36` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục bằng PowerShell `Remove-Item -Recurse -Force .tmpbuild36`
  - Nhờ người dùng kiểm bằng mắt theo mục 17 của design: `#night=1&scene=monitor&cam=1&cam1=smash` (Glowing_Eyes, cánh tay, đập kính, vết nứt, nhiễu; lặp lại với Reduced_Flash_Mode bật); `#night=2&cam1=destroyed` ("CAM 1  NO SIGNAL", Toast); `#night=3&cam1mode=hidden&scene=monitor&cam=1` (nhãn "CAM 1.1 - HIDDEN", 8 Garden_Spot, Garden_Figure giơ tay, Rake); Night_Result_Screen 1280×720 không cuộn ở Đêm 1, 2; ảnh tường và modal trùng nhau; đổi tên tạm `guards_photo_v3.jpg` để kiểm fallback về ảnh 4 người
  - Không commit hay push
  - _Requirements: 25.3, 25.4, 25.9, 26.4, 26.5, 26.10, 26.16, 26.17, 26.19, 26.23_
  - Ensure all tests pass, ask the user if questions arise.

- [x] 43. (cập nhật – đợt 7b) Thêm Staff_Photo_Legacy vào chuỗi dự phòng Staff_Photo
  - [x] 43.1 Sửa `src/story.js`, `src/main.js`, `src/world3d.js` cho bước `'legacy'`
    - Theo mục 14.1–14.3 của design (cập nhật – đợt 7b); chỉ sửa ba file `src/story.js`, `src/main.js`, `src/world3d.js`
    - `src/story.js`: thêm `legacy: 'assets/textures/guards_photo.jpg'` vào `STAFF_PHOTOS`; `resolveStaffPhoto(night, loaded)` trả 5 → 4 → `'legacy'` (khi `loaded.legacy`) → `null`; key thiếu trong `loaded` coi như `false`; `staffPhotoVersion` không đổi; Đêm 1 không bao giờ trả 5
    - `src/main.js`: `staffImgs` thêm `legacy: new Image()` nạp theo `STAFF_PHOTOS.legacy`; `staffLoaded` thêm `legacy: false`, cùng quy tắc `onload`/`onerror` (không Toast, không hiện lỗi); `enterNight` và `activate('painting')` giữ nguyên cách dùng `nightPhoto`, nên khi `nightPhoto === 'legacy'` modal vẽ `staffImgs.legacy`, cùng ảnh với tường
    - `src/world3d.js`: `setStaffPhoto(version, img)` nhận thêm `'legacy'`, dựng `THREE.Texture` từ `img` như phiên bản 4, 5 (cache theo `version`); `null` vẫn dùng canvas chân dung vẽ bằng code
    - Test hiện có (kể cả `tests/prop-22-staff-photo.test.mjs` sinh `loaded` chỉ có key 4, 5) phải vẫn pass mà không sửa
    - _Requirements: 25.1, 25.2, 25.3, 25.4, 25.5, 21.4_

  - [x] 43.2 Checkpoint - Chạy `npm test` và build thử
    - Chạy `npm test`, rồi `npx vite build --outDir .tmpbuild43` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục bằng PowerShell `Remove-Item -Recurse -Force .tmpbuild43`
    - Không commit hay push
    - _Requirements: 25.3, 25.4, 25.5_
    - Ensure all tests pass, ask the user if questions arise.

- [x] 44. (cập nhật – đợt 9) Nhịp sinh Anomaly Đêm 3 từ 5 đến 10 giây
  - [x] 44.1 Sửa `src/game.js` cho khoảng sinh Đêm 3
    - Theo mục 18 của design (mới – đợt 9); chỉ sửa `src/game.js` trong mã nguồn
    - `NIGHTS[2]` thêm `spawn: [5, 10]`, giữ `interval: 17`; Đêm 1, 2 không có `spawn`
    - Trong `update(dt)`, sau lần sinh thành công: gọi `rng()` đúng một lần, `spawnTimer = spawn[0] + (spawn[1] - spawn[0]) * r` khi `cfg.spawn` có, ngược lại `cfg.interval * (0.8 + 0.4 * r)`
    - Giữ nguyên `FIRST_SPAWN = 6`, `MAX_CONCURRENT = 2`, nhánh hoãn `spawnTimer = 3` và mọi hạn chót Đêm 3
    - Chạy `npm test`; nếu test hiện có bị vỡ thì sửa và ghi lại tên test, ưu tiên kiểm: `tests/game.test.mjs` "hết thời lượng đêm (300/270/300 giây)" và hai test dùng `cam5Night()`; `tests/prop-03-*`, `prop-04-*`, `prop-07-*`, `prop-14-*`
    - _Requirements: 6.2, 6.3, 5.1, 22.2_

  - [ ]* 44.2 Viết property test cho khoảng sinh Anomaly kế tiếp
    - File `tests/prop-24-spawn-interval.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 24: Khoảng sinh Anomaly kế tiếp`, `numRuns ≥ 100`
    - **Property 24: Khoảng sinh Anomaly kế tiếp**
    - **Validates: Requirements 6.2, 6.3, 22.2**

  - [x] 44.3 Checkpoint - Chạy `npm test` và build thử
    - Chạy `npm test`, rồi `npx vite build --outDir .tmpbuild44` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục bằng PowerShell `Remove-Item -Recurse -Force .tmpbuild44`
    - Không commit hay push
    - _Requirements: 6.2, 22.2_
    - Ensure all tests pass, ask the user if questions arise.

- [x] 45. (mới – đợt 10) Cánh tay CAM 1 rõ hơn, Watch_Time theo Visibility, tiếng cổng, Passing_Shadow CAM 2
  - [x] 45.1 Sửa `src/game.js`: điều kiện Visibility cho Watch_Time và Game_Logic của Passing_Shadow
    - Theo mục 19.2 và 19.4 của design (mới – đợt 10); chỉ sửa `src/game.js` trong mã nguồn
    - 19.2: thêm `VISIBLE_MIN = 0.5`; trong vòng tuổi của `update(dt)`, sau `a.age += dt`, chỉ cộng `a.watchT += dt` khi `!a.caught && a.stage == null && this.watching === cam`, luật camera đang áp dụng (`cam === 1 && this.cam1Rules()` hoặc `cam === 4 && this.night === 3`) và `this.visOf(cam, a) >= VISIBLE_MIN` (`visOf` đọc `age` đã cộng, giữ công thức hiện tại: `min(1, age)` cho CAM 4 move/swap, ngược lại `anomalyVisibility(age)`)
    - 19.4: export `PASSER_FIRST = [8, 15]`, `PASSER_EVERY = [20, 40]`, `PASSER_DURATION = 4`, `PASSER_RETRY = 3`, `PASSER_DOOR_T = 2.4`; trạng thái `this.passer = null | { next, active: null | { t, door } }`
    - `destroyCam1()` đặt `passer = { next: uniform(PASSER_FIRST), active: null }`, gọi `rng()` đúng 1 lần; `resetNightState()` đặt `passer = null`
    - Thêm `tickPasser(dt)` theo đúng code mẫu ở 19.4, gọi trong `update(dt)` sau `tickRoam`, trước `applyCam1Rule`; phát `passer_start`, `passer_door` (khi `t >= PASSER_DOOR_T`), `passer_end` (khi `t >= PASSER_DURATION`) với `{ cam: 2 }`; hoãn `PASSER_RETRY` khi `anomalies.has(2)` hoặc `roam?.active?.cam === 2`; khi bắt đầu lượt gọi `rng()` 1 lần cho `next = uniform(PASSER_EVERY)`
    - `feedState(2)` thêm `passer: passer?.active ? { t: passer.active.t } : null`; `report`, `toggleBrain` không đổi
    - Night không có CAM1_Destroyed: `passer` luôn `null`, không gọi thêm `rng()`, chuỗi `rng()` giữ nguyên như trước đợt 10
    - _Requirements: 26.25, 15.35, 22.2, 27.1, 27.2, 27.3, 27.4, 27.7, 27.8, 27.9, 27.10, 27.11, 6.8, 7.7, 8.7_

  - [x] 45.2 Sửa test hiện có bị vỡ do 45.1
    - Không đánh dấu `*` vì test hiện có sẽ fail ngay sau 45.1
    - `tests/game.test.mjs`: các ví dụ Watch_Time (xem 3 s rồi 2 s) tính lại theo 19.2: xem liên tục từ lúc sinh thì `watchT` đạt 5 lúc `age = 7,0`; đổi thời điểm bắt đầu xem hoặc kỳ vọng
    - `tests/prop-16-watch-time.test.mjs`, `tests/prop-17-first-of-single.test.mjs` (nếu đã có và tự tính `watchT`): mô hình tham chiếu thêm điều kiện `visOf(cam, a) >= 0.5`
    - `tests/prop-14-pause.test.mjs`: snapshot thêm `passer`
    - Chạy `npm test`; ghi lại tên các test đã sửa
    - _Requirements: 26.25, 15.35, 22.2, 20.1_

  - [ ]* 45.3 Viết property test cho Watch_Time theo Visibility
    - File `tests/prop-25-watch-visibility.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 25: Watch_Time chỉ tăng khi Visibility ≥ 0,5`, `numRuns ≥ 100`
    - **Property 25: Watch_Time chỉ tăng khi Visibility ≥ 0,5**
    - **Validates: Requirements 26.25, 15.35, 22.2, 22.4**

  - [ ]* 45.4 Viết property test cho lịch và tính cô lập của Passing_Shadow
    - File `tests/prop-26-passing-shadow.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 26: Lịch và tính cô lập của Passing_Shadow`, `numRuns ≥ 100`
    - **Property 26: Lịch và tính cô lập của Passing_Shadow**
    - **Validates: Requirements 27.1, 27.2, 27.3, 27.4, 27.7, 27.8, 27.9, 27.10, 27.11, 6.8, 7.7, 8.7, 22.5**

  - [ ]* 45.5 Viết unit test ví dụ trong `tests/game.test.mjs` theo mục 19.8
    - `passer_start` đầu tiên trong [8, 15] s sau `destroyCam1()`; hoãn 3 s khi CAM 2 có Anomaly; `passer_door` lúc `t` 2,4; pause giữa lượt không đổi `t`; thắng giữa lượt không phát `passer_end` và Night sau có `passer === null`; `spawn` CAM 1 phát đúng một lần mỗi lượt sinh
    - _Requirements: 27.2, 27.3, 27.4, 27.6, 27.10, 27.11, 22.4, 22.5_

  - [x] 45.6 Cánh tay CAM 1 to và rõ hơn trong `src/world3d.js` (`createCam1`, chỉ Cam1_Mode original)
    - Theo mục 19.1 của design; Cam1_Mode hidden (Garden_Figure) không đổi
    - `ARM_K = 1.6` nhân mọi kích thước và offset của cánh tay (bảng ở 19.1); `armMat` thêm `emissive: 0x3a3a36`, mỗi frame `armMat.emissiveIntensity = e`; `reachMat` trong Cam1_Smash đặt `emissiveIntensity = 1`
    - `grassTop(b)`, `shoulderY(b) = grassTop(b) + 0.12`; hướng vươn theo `camRight` (trục X camera chiếu xuống mặt đất), `sgn = b.x >= CAM1_PATH_X ? -1 : 1`, `d = camRight * sgn`; `placeArm` đặt `armBase` và `arm.rotation.y = Math.atan2(d.z, -d.x)`; trong `render` dùng `arm.position.copy(armBase).addScaledVector(d, lerp(0.2, 0.75, e) * s)`; góc khớp giữ như cũ
    - Glowing_Eyes nằm sau vai: `smEyes.position = shoulder − d·0.15s + (0, 0.1, 0)`, rồi kéo 0,15s về phía camera và `lookAt(camera)` như hiện tại
    - Kiểm bằng script Node tạm (bắt buộc): camera thật pos (−6,5; 5,2; 5,5), lookAt (2,5; 1,8; −6), fov 52; dựng `arm` cho cả 8 bụi cây ở `e = 1`, `updateMatrixWorld`, chiếu vai và đầu ngón tay; mỗi bụi cây phải đạt độ dài ≥ 12 px trên 384×216 và ≥ 40 px trên 1280×720, góc với phương ngang màn hình ≤ 30°, góc giữa trục tay và vector vai → ống kính ≥ 60°; bụi nào trượt thì chỉnh `ARM_K`, độ cao vai hoặc `rotation.x` riêng rồi chạy lại; đạt xong xóa script
    - _Requirements: 9.5, 9.6, 9.7, 26.4, 26.5_

  - [x] 45.7 Passing_Shadow trên CAM 2 trong `src/world3d.js` (`createCam2`)
    - Theo mục 19.5 của design; cần `feedState(2).passer` từ 45.1 và chạy sau 45.6 (cùng file)
    - Cửa phải `door(1, −7.5, false)` đổi sang nhóm bản lề `rightHinge` tại (2,15; 0; −6,5), cánh, panel, tay nắm là con và dịch `z −0.5`; góc mở tối đa 70°, mép tự do đi về −x (đối chiếu dấu với cửa trái đang hé 25°); mặt `voidMat` sau khung cửa (x ≈ 2,22, z −7,5..−6,5, cao 2,36) chỉ `visible` khi góc > 0
    - Nhân vật: nạp `rigged/creepy_mannequin.glb` như `createCam5` (fallback `createMannequin()`), clone, scale cao 1,8 m, thay mọi material bằng một `MeshStandardMaterial({ color: 0x0b0b0b, roughness: 1, metalness: 0, emissive: 0x000000 })`; hướng mặt theo tiếp tuyến đường đi; bước đi theo walk-by-distance của `createCam5` (`action.time = (dist / userData.walk_speed) % userData.walk_cycle`, `mixer.update(0)`)
    - Dòng thời gian theo `t = state.passer.t` (ease in-out) đúng bảng ở 19.5: ra từ khe cửa trái (−2,0; −4,1), qua waypoint (0; −5,4) tới (1,7; −6,8), vào ô cửa (2,3; −7,0) và ẩn khi x > 2,15; cửa mở dần 2,2–2,7, mở 70° tới 3,2, đóng dần 3,2–3,9; `state.passer == null` thì nhân vật ẩn, cửa đóng, void ẩn; cửa trái giữ khép hờ
    - Kiểm bằng script Node tạm (bắt buộc): camera thật pos (0; 1,6; 2,2), lookAt (0; 1,25; −18), fov 60; lấy mẫu `t` mỗi 0,05 s, chiếu đỉnh đầu và gót chân; trong tổng ≥ 2 s của lượt phải cao ≥ 35 px trên 384×216 và ≥ 115 px trên 1280×720, toàn thân trong khung (|ndc| < 0,95), không bị che hoàn toàn (raycast tới đầu, ngực, chân) bởi tượng hiệp sĩ, Rope_Barrier, tủ trưng bày hay ghế; trượt thì dời waypoint hoặc điểm cuối rồi chạy lại; đạt xong xóa script
    - _Requirements: 27.5, 27.10, 27.11_

  - [x] 45.8 Sửa `src/main.js`: tiếng cổng, `creak_b` và debug `passer=1`
    - Theo mục 19.3 và 19.6 của design; import `TRACKS` từ `./audio_tracks.js` (nơi định nghĩa `TRACKS`, `music.js` cũng import từ đây)
    - Handler `game.emit`: `spawn` với `d.cam === 1 && game.cam1Rules()` → `music.micro.play(TRACKS.gate_rattle ? 'gate_rattle' : 'creak_a', { route: 'spatial', pos: [-3, 1, -6], gain: 0.25 })`; `passer_door` → `music.micro.play('creak_b', { gain: 0.5 })` (không truyền `route`, đi `bus.entity`); `passer_start`, `passer_end` không Toast, không âm riêng
    - `debugBoot`: sau nhánh `cam1=destroyed`, nếu có `passer=1` và `night <= 2` thì `game.passer.next = 0`; thiếu `cam1=destroyed` hoặc `night=3` thì bỏ qua tham số
    - _Requirements: 26.26, 27.6, 27.12, 15.36_

- [x] 46. Checkpoint - Chạy `npm test`, build thử và kiểm hình đợt 10
  - Chạy `npm test`, rồi `npx vite build --outDir .tmpbuild46` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục bằng PowerShell `Remove-Item -Recurse -Force .tmpbuild46`
  - Nhờ người dùng kiểm bằng mắt theo mục 19.8 của design: `#night=1&scene=monitor&cam=1` (cánh tay ở bụi cây phải 3, 4, 5 và bồn cây 7 dễ thấy ở 384×216 và 1280×720; tiếng cổng khi Anomaly sinh, theo thanh Ambience); `#night=1&scene=monitor&cam=2&cam1=destroyed&passer=1` (bóng đi từ cửa trái sang cửa phải, cửa mở và đóng đúng dấu, `creak_b` theo thanh Effects; báo cáo trong lúc đi bị Paralysis); Pause giữa lượt
  - Không commit hay push
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 47. (mới – đợt 11) Logo OVERTIME có hoạt ảnh
  - [x] 47.1 Chuẩn bị hai ảnh logo trong `public/assets/textures/` (không sửa code)
    - Theo mục 20 của design (mới – đợt 11), với dữ kiện mới thay cho giả định 1024×576 của design: người dùng đã cung cấp `Logo_Game_OverTime.png` (có tay, 1344×756, RGBA 8 bit, không interlace) và `logo_overtime_nohands.png` (không tay, 1672×941, RGB 8 bit); hai ảnh cùng tỉ lệ 16:9
    - Chép (không di chuyển) `Logo_Game_OverTime.png` thành `logo_overtime.png`; file gốc giữ nguyên
    - Đổi tên `logo_overtime_nohands.png` gốc thành `logo_overtime_nohands_src.png` (bản sao lưu), rồi resize bản đó về đúng 1344×756 ghi ra `logo_overtime_nohands.png`, bằng PowerShell `System.Drawing` (`InterpolationMode = HighQualityBicubic`, `PixelOffsetMode = HighQuality`, lưu PNG); không thêm npm dependency
    - Kiểm lại kích thước hai file kết quả đều 1344×756 và ghi vào kết quả task
    - _Requirements: 28.3, 28.15_

  - [x] 47.2 Tạo module thuần `src/logo_anim.js` và test ví dụ `tests/logo.test.mjs`
    - Không đánh dấu `*` vì 47.7, 47.8 và 47.9 cần module này
    - Theo mục 20.1 và 20.8 của design, với tọa độ ảnh 1344×756: `LOGO_W = 1344`, `LOGO_H = 756`; `LOGO_GEOM` có thêm cờ `calibrated: false`, giá trị ước lượng của design nhân `1344/1024` (≈ 1,3125) cho mọi tọa độ, `iris`, `face`, `range`, `r` (eye `range` ≈ 13); `FINGER_AMP ≈ 6.6` (5 px trên ảnh 1024 nhân 1344/1024); `LOGO_T`, `LOGO_INTRO_DURATION = 5.0`, `FINGER_PERIOD = 1.2` giữ nguyên
    - Export `logoState(t, { reduced, intro })` → `{ alpha, eyeX, led, hands: [{ rise, finger }], phase }` theo bảng công thức 20.1 (`t < 0` coi như 0), `ledLevel(s, lim)` (bình thường chu kỳ 1,0 s ramp 0,04 s mức 0 ↔ 1; giới hạn chu kỳ 2,4 s ramp 0,3 s mức 0,25 ↔ 0,75; `lim = intro || reduced`) và `logoSoundSchedule(skipAt)` → `[{ id, t }]` (tick mỗi 0,7 s từ 0 tới < min(skipAt, 4,5), 7 tiếng, `logoImpact` ở 0,6, `logoBuzz` ở 1,9, bỏ mục có `t ≥ skipAt`)
    - Không import DOM, WebAudio, Three.js; không dùng `Math.random`
    - `tests/logo.test.mjs` (chỉ import `logo_anim.js`): `phase` tại t = 0; 0,7; 1,85; 2,4; 2,9; 3,1; 4,6; 5,0 (với `intro`); `logoState(-1)` bằng `logoState(0)`; `logoSoundSchedule(Infinity)` có đúng 7 tick, 1 impact, 1 buzz; `logoSoundSchedule(0.3)` không có impact và buzz
    - Các tolerance px của Requirement tính trên ảnh rộng 1024, nên mọi kiểm tra px trong test quy đổi `px · 1024 / LOGO_W`
    - Chạy `npm test`
    - _Requirements: 28.3, 28.4, 28.5, 28.6, 28.11, 28.14, 22.6_

  - [ ]* 47.3 Viết property test cho thứ tự pha và mốc Logo_Entrance
    - File `tests/prop-27-logo-entrance.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 27: Thứ tự pha và mốc Logo_Entrance`, `numRuns ≥ 100`
    - **Property 27: Thứ tự pha và mốc Logo_Entrance**
    - **Validates: Requirements 28.3, 28.6, 28.14, 22.6**

  - [ ]* 47.4 Viết property test cho con mắt, bàn tay bị chữ che và ngón tay lệch pha
    - File `tests/prop-28-logo-geometry.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 28: Con mắt trong mặt đồng hồ, bàn tay bị chữ che và ngón tay lệch pha`, `numRuns ≥ 100`
    - Đọc `LOGO_GEOM` hiện hành (đúng với cả bản ước lượng và bản đã hiệu chỉnh); biên độ ngón quy đổi về ảnh 1024: `FINGER_AMP · 1024 / LOGO_W ∈ [2; 8]`
    - **Property 28: Con mắt trong mặt đồng hồ, bàn tay bị chữ che và ngón tay lệch pha**
    - **Validates: Requirements 28.3, 28.4, 28.14, 22.6**

  - [ ]* 47.5 Viết property test cho giới hạn nhấp nháy của đèn LED
    - File `tests/prop-29-logo-led.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 29: Giới hạn nhấp nháy của đèn LED`, `numRuns ≥ 100`
    - **Property 29: Giới hạn nhấp nháy của đèn LED**
    - **Validates: Requirements 28.5, 28.3, 28.14, 22.6, 24.1, 24.4**

  - [ ]* 47.6 Viết property test cho lịch âm Logo_Intro
    - File `tests/prop-30-logo-sound-schedule.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 30: Lịch âm Logo_Intro`, `numRuns ≥ 100`
    - **Property 30: Lịch âm Logo_Intro**
    - **Validates: Requirements 28.11, 28.7, 28.14, 22.6**

  - [ ] 47.7 Hiệu chỉnh `LOGO_GEOM` bằng script Node tạm `tools/tmp_logo_calib.mjs` (bắt buộc)
    - Theo mục 20.7 của design; cần ảnh từ 47.1 và `src/logo_anim.js` từ 47.2; không thêm npm dependency
    - Decoder PNG tối thiểu (IHDR/IDAT, `zlib.inflateSync`, filter 0–4, RGB và RGBA 8 bit, không interlace); kiểm `logo_overtime.png` và `logo_overtime_nohands.png` đều 1344×756, sai thì dừng và báo
    - Diff `max |Δ| > 24` → ba vùng liên thông lớn nhất là ba bàn tay (hộp bao cộng lề 2 px, sắp theo x); `clipY`, LED, con mắt (`cx`, `cy`, `iris`, `face`) theo bước 4–6 của 20.7, mọi giá trị trong tọa độ ảnh 1344×756
    - Kiểm độ khớp: tính trung bình `|Δ|` (thang 0–255) ngoài ba hộp bàn tay; nếu vượt ngưỡng, thử dịch ±8 px và scale 0,98–1,02 trên ảnh không tay để tìm vị trí khớp nhất và in kết quả
    - Dừng và báo người dùng, không bật chế độ `layered` (giữ `LOGO_GEOM.calibrated = false`, renderer dùng chế độ `full`) khi: trung bình `|Δ|` ngoài vùng tay ở vị trí khớp nhất vẫn > 12, hoặc mặt nạ tay không phải đúng 3 khối rời rõ ràng. Nếu chỉ khớp ở offset/scale khác 0/1 thì in tham số và hỏi người dùng trước khi tạo lại `logo_overtime_nohands.png` từ `logo_overtime_nohands_src.png`
    - Khớp: chép `LOGO_GEOM` mới vào `src/logo_anim.js` (`LOGO_W = 1344`, `LOGO_H = 756`, `calibrated: true`), kiểm `iris + range ≤ face − 2`, chạy lại `npm test` (gồm Property 27–30 nếu đã viết), rồi xóa script
    - _Requirements: 28.3, 28.4_

  - [x] 47.8 Renderer `src/logo.js`, `index.html` và `style.css`
    - Theo mục 20.2 và 20.6 của design; import từ `./logo_anim.js`
    - `loadLogoImages(mode)` (cache Promise, `onerror` → `null`, `'full'` ép `nohands = null`, `'none'` ép cả hai `null`), `mountLogo(host, { kind, reduced, intro, onDone })` trả handle có `t0` và `setReduced(v)`, `unmountLogo(handle)` an toàn khi gọi nhiều lần
    - Chế độ `layered` chỉ khi có đủ hai ảnh, cùng kích thước `LOGO_W × LOGO_H` và `LOGO_GEOM.calibrated === true`; thiếu Nohands, khác kích thước (`console.warn` một lần), chưa hiệu chỉnh hoặc `getImageData` lỗi → `full`; không ảnh → `text` (`.logoText` "OVERTIME")
    - Mọi phép vẽ trong hệ tọa độ ảnh `LOGO_W × LOGO_H` (canvas ngoài màn hình 1344×756 khi cắt tay, không ghi cứng 1024); cắt tay, clip theo `clipY`, `dy`, dải ngón lệch `−finger · FINGER_AMP` chồng 3 px, con mắt trong `face − 2`, LED `'lighter'` không phủ toàn khung; DPR tối đa 2; `onDone` gọi một lần
    - `index.html`: `<title>OVERTIME</title>`, `#screenLogo` ngay trước `#screenTitle`, `#clickStart` "CLICK TO START", lớp phủ `#logoIntro`
    - `style.css`: `#screenLogo` rộng 640u, `aspect-ratio: 1344 / 756`, `:empty` ẩn; `#screen.ending #screenLogo` 512u; `#screen.menu #screenTitle { display: none }`; `#screen.overlay.ending { justify-content: space-between }`; `#clickStart` 28u với `@keyframes clickPulse` 2,4 s opacity 0,35 ↔ 1; `#logoIntro` nền đen, z-index trên `#screen` dưới `#fade`, canvas 640u căn giữa; `.logoText` cùng kiểu `#screenTitle`
    - _Requirements: 28.1, 28.3, 28.4, 28.5, 28.9, 28.10, 28.15, 1.6, 17.9, 21.4, 24.1, 24.6_

  - [x] 47.9 Âm logo trong `src/audio.js`
    - Theo mục 20.4 của design; lịch âm lấy từ `logoSoundSchedule` của 47.2
    - `logoBus` (GainNode nối vào bus `ui`), ROUTE `logoTick`, `logoImpact`, `logoBuzz`, `logoEndHit` → `'logo'`; tạo `logoBus` mới mỗi lần bắt đầu Logo_Intro hoặc Ending_Screen, ngắt cái cũ sau khi tắt dần
    - `logoTick`, `logoImpact`, `logoBuzz`, `logoEndHit` theo bảng công thức 20.4 bằng `tone`, `noise` có sẵn
    - `logoIntroStart(handle)` lên lịch bằng `setTimeout` theo từng mốc, mỗi lần kiểm handle còn hiện hành; `logoFade(sec)` tắt dần `logoBus` và hủy timeout còn lại
    - `sfx.ctx` null → mọi hàm logo là no-op; không dùng `micro.play`, không thêm file âm thanh
    - _Requirements: 28.7, 28.11, 28.12, 28.14, 1.4, 1.8, 19.4_

  - [x] 47.10 Luồng khởi động, menu, ending và debug trong `src/main.js`
    - Theo mục 20.3 và 20.5 của design; cần `src/logo.js` từ 47.8 và hàm âm từ 47.9
    - Mode `'click'`, `'intro'`; `let mode = 'click'`; `showClickToStart`, `startLogoIntro`, `endIntro` (chỉ một lần, `sfx.logoFade(skipped ? 0.3 : 1.0)`, rồi `showWarning` trong cùng tick); phím bắt đầu đang giữ hoặc `e.repeat` không tính là bỏ qua; `introPlayed`
    - `showWarning` ghi `warnArmedAt`; "I UNDERSTAND" và "Reduced flashing" bỏ qua sự kiện < 250 ms hoặc `keydown` lặp; điều kiện `unlockAudio` đổi thành `!['click', 'intro', 'warning'].includes(mode)`
    - `boot`: `loadLogoImages(debugLogoImg)` rồi `if (!debugBoot()) showClickToStart()`
    - `showMainMenu`: mount logo vào `#screenLogo` với `reduced: settings.reducedFlash`, class `menu`, bỏ tiêu đề chữ cũ; không âm logo; đổi Reduced_Flash_Mode trong Settings gọi `logoHandle.setReduced(v)`
    - `finishEnding`: class `ending`, mount logo, `sfx.logoEndHit()` cùng lúc; `showScreen`/`setMode` rời màn thì `unmountLogo` và xóa class `menu`/`ending`; rời Ending_Screen gọi `sfx.logoFade(1.0)`
    - `debugBoot`: `logo=intro` (trả `false` để đi đủ trình tự), `logo=menu`, `logo=end&kind=be1|be2|be3|good` (mặc định `be1`), `logoimg=full|none`; không tham số thì không có tác dụng
    - _Requirements: 1.1, 1.4, 1.7, 1.10, 1.11, 28.1, 28.2, 28.6, 28.7, 28.8, 28.9, 28.10, 28.12, 28.13, 28.16, 17.9, 18.6, 19.13_

- [ ] 48. Checkpoint - Chạy `npm test`, build thử và kiểm logo đợt 11
  - Chạy `npm test`, rồi `npx vite build --outDir .tmpbuild48` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục bằng PowerShell `Remove-Item -Recurse -Force .tmpbuild48`
  - Báo người dùng kết quả hiệu chỉnh của 47.7 (`calibrated` true hay false, độ lệch trung bình ngoài vùng tay)
  - Nhờ người dùng kiểm bằng mắt theo danh sách kiểm thủ công ở mục 20.9 của design (chạy `npm run dev` trong terminal riêng): đường không tham số (Click_To_Start → Logo_Intro → Content_Warning → Start), giữ Space khi bắt đầu, bỏ qua lúc t ≈ 0,3 s, `#logo=intro`, `#logo=menu` (cả Reduced flashing bật), `#logo=end&kind=be1|be2|be3|good`, `#end=be1`, `#logo=menu&logoimg=full`, `#logo=intro&logoimg=none`, và vị trí bàn tay, chỗ nối dải ngón, con ngươi tại t ≥ 3 s
  - Không commit hay push
  - Ensure all tests pass, ask the user if questions arise.

- [x] 49. (mới – đợt 12b) Game_Logic của Ghost_Visit: Ghost_Trigger, Pending_Ghost, Ghost_Cooldown, CAM3_DEADLINES
  - [x] 49.1 Sửa `src/game.js`: trạng thái, trigger, hàng chờ và chuyển pha của Ghost_Visit
    - Theo mục 21.1–21.3 của design (đợt 12, cập nhật đợt 12b); chỉ sửa `src/game.js` trong mã nguồn
    - Hằng số: export `GHOST_WARNING = 6`, `GHOST_MIN_GAP = 20`, `GHOST_TAIL = 9`, `CAM3_DEADLINES = { 1: 25, 2: 22, 3: 20 }`; giữ export `CAM3_DEADLINE = 20` để tương thích; `PAINTING_EVENT = 3`, `PAINTING_PENALTY = 15` giữ nguyên; không có `GHOST_MIN_START`, `makeVisitPlan`, Visit_Plan hay Visit_Clock
    - Trạng thái mới `ghost` (`null | { phase: 'warning'|'scare', t, sign: 'laugh'|'knock', source: 'late'|'false'|'debug', cam3 }`), `pending` (`null | { source, cam3 }`), `cooldown` (`Infinity` lúc Night bắt đầu), `facingRear`; bỏ `painting`, `finishPainting`, sự kiện `painting_start`, `painting_end`; thêm `setFacingRear(v)` (gọi được ở mọi trạng thái, không phát sự kiện)
    - Constructor nhận `opts.ghostRng` (mặc định `this.rng`); `ghostRng` chỉ được gọi 1 lần mỗi Ghost_Warning, trong `startGhost`; `startNight(n)` không gọi thêm `rng` nào cho ma nữ
    - Sửa xung đột hạn sống: `night3Deadline`/`deadlineOf` trả `CAM3_DEADLINES[night]` cho Anomaly CAM 3 chưa bắt, chưa có stage ở mọi Night, để Anomaly CAM 3 được miễn Anomaly_Lifetime 30 giây tới khi Ghost_Trigger `late` xảy ra (Req 6.7); `NIGHT3_DEADLINES`/`applyNight3Deadlines` chỉ còn xử lý CAM 5 và CAM 4
    - `update(dt)` theo đúng thứ tự 21.3: (1) trừ `timeLeft`, `paralysis`; (1b) `if (!ghost && cooldown !== Infinity) cooldown += dt`; (2) `tickGhost(dt)` trước các deadline; (3) các bước cũ, trong đó `applyCam3Rule()` (mọi Night: `!caught && stage == null && age >= CAM3_DEADLINES[night]` → `stage = 'painting'` đúng 1 lần, rồi `trigger('late')`); (4) `maybeStartPending()`; (5) `checkEnd()`
    - `blocker()` (Scare_Blocker): Anomaly có stage `cam4turn` hoặc `cam1smash`, `roam.active.approach != null` hoặc `roam.active.lunging != null`, hoặc `status !== 'playing'`; `ghost` không nằm trong `blocker()`
    - `trigger(src)` theo thứ tự (a)–(e) của 21.3: `late` khi có `ghost` → `ghost.cam3 = true` (không reset `t`, không đổi `sign`); có `pending` → gộp (`late` đặt `source = 'late'`, `cam3 = true`); được phép và `timeLeft >= 9` → `startGhost`, rồi `toScare()` nếu `facingRear`; được phép mà `timeLeft < 9` → bỏ, `late` thì `removeCam3Painting()`, không emit; còn lại → `pending = { source, cam3 }`
    - `maybeStartPending()`: chờ tới khi không `ghost`, không `blocker()`, `cooldown >= GHOST_MIN_GAP`; lúc đó `timeLeft < GHOST_TAIL` → bỏ (xóa CAM 3 painting nếu `cam3`), ngược lại `startGhost(p.source, p.cam3)` và `toScare()` nếu `facingRear`
    - `startGhost`, `toScare`, `endVisit('leave')`, `finishScare`, `removeCam3Painting` đúng bảng và pseudocode 21.3: `finishScare` gán `paralysis = 5`, trừ 15 giây (không cộng vào `cooldown`), xóa CAM 3 painting nếu `cam3`, `endReason = 'painting'` và `lose()` khi `before > 0 && timeLeft <= 0 && reported < need` ở mọi Night; `lost` phát trước `ghost_scare_end { lost: true }`; `tickGhost` chỉ gọi `finishScare` khi `timeLeft > 0` (hết giờ trước khoản trừ → `checkEnd` thua với `endReason = null`)
    - `report(cam)`: trả `{ ok: false, reason: 'busy' }` khi `ghost?.phase === 'scare'` hoặc `cam === 3 && anomalies.get(3)?.stage === 'painting'` (kể cả khi trigger còn trong Pending_Ghost), trước logic cũ, không đổi Paralysis, Reported_Count, Anomaly và không tạo Ghost_Trigger; nhánh `busy` của Lunge và `cam1smash` giữ nguyên; False_Report trên CAM 3 (trống, có Roaming_Scare, Anomaly `age < 0.5`, Anomaly đã bị bắt) gán Paralysis 5 như cũ rồi `trigger('false')`; False_Report camera khác, lần bấm bị bỏ vì Paralysis hoặc camera không hoạt động không tạo trigger
    - `feedState(3)`: `paintingGone` lấy bức bị ảnh hưởng chính theo Req 14.1 (như `painting.idx` hiện tại) khi Anomaly CAM 3 có `stage === 'painting'`, kể cả lúc đang chờ trong Pending_Ghost; `stageT` của CAM 3 lấy `ghost?.t ?? 0`; tập khóa `feedState` giữ nguyên
    - Dọn dẹp: `resetNightState()`, `lose()`, `win()`, `abandonNight()` đặt `ghost = null`, `pending = null`, `cooldown = Infinity`, `facingRear = false`, xóa Anomaly CAM 3 stage `painting`; không áp hình phạt, không phát `ghost_*`
    - `debugGhost(kind)` (nguồn `debug`): bỏ qua Pending_Ghost, Scare_Blocker, Ghost_Cooldown và ngưỡng 9 giây, không tạo Anomaly; `kind` `laugh`/`knock` ép `sign` (vẫn tốn 1 lời gọi `ghostRng`), `scare` hoặc `facingRear` → `toScare()` ngay; kết thúc vẫn đặt `cooldown = 0`
    - _Requirements: 29.1, 29.2, 29.3, 29.4, 29.5, 29.10, 29.11, 29.12, 29.13, 29.16, 29.17, 29.18, 29.19, 29.20, 14.1, 14.2, 14.4, 14.5, 14.7, 14.10, 14.11, 14.12, 14.14, 7.8, 7.9, 8.16, 6.7, 17.7_

  - [x] 49.2 Sửa test hiện có bị vỡ do 49.1
    - Không đánh dấu `*` vì test hiện có sẽ fail ngay sau 49.1; chỉ sửa các file trong `tests/` liệt kê dưới đây
    - Theo bảng 21.8 của design
    - `tests/helpers.mjs`: thêm thao tác `{ op: 'rear', v: boolean }` (gọi `setFacingRear`) vào `opArb` và `applyOp`; thêm helper tạo `Game` có `ghostRng: () => 0.5` cho test dùng chuỗi `seq()` cố định
    - Xóa `tests/prop-10-painting.test.mjs` (Property 10 lỗi thời, thay bằng Property 32 và 34 ở 49.4, 49.6)
    - `tests/prop-09-night3-deadlines.test.mjs`: CAM 3 vào stage `painting` ở 25/22/20 giây theo `CAM3_DEADLINES[night]` ở mọi Night; kiểm stage `painting` và sự kiện `ghost_warning { source: 'late' }` (hoặc `g.pending` khi chưa được phép) thay cho `painting_start` và `g.painting`; Property 9b bỏ CAM 3 khỏi tập camera hết hạn theo Lifetime 30 giây ở Đêm 1–2
    - `tests/prop-14-pause.test.mjs`: snapshot thêm `ghost`, `pending`, `cooldown`, `facingRear`, bỏ `painting`; đặt Anomaly CAM 3 sát `CAM3_DEADLINES[night]` ở mọi Night (không chỉ Đêm 3); đếm `stats` theo `g.ghost`
    - `tests/prop-05-report.test.mjs`: `fc.pre` loại `g.ghost?.phase === 'scare'` và Anomaly CAM 3 stage `painting`; False_Report `report(3)` vẫn cho Paralysis 5 và nay còn tạo Ghost_Trigger `false`
    - `tests/prop-06-reported-count.test.mjs`: sửa chú thích nhắc `Painting` (thua do hết giờ, luật CAM 5 hoặc Bad_Ending_3 của Ghost_Jumpscare)
    - `tests/game.test.mjs` khoảng L232–303: bỏ `startPainting` và ba test Painting_Woman Đêm 3 dùng `g.painting`/`painting_end`; thay bằng ví dụ tương đương dùng `ghost`, `setFacingRear(true)` và `ghost_scare_end` (timeLeft đúng 15 lúc trừ → `lost { reason: 'painting' }`; 15,01 → tiếp tục; Night_Timer vẫn chạy và `report` trả `busy` trong Ghost_Jumpscare)
    - Rà mọi test trong `tests/game.test.mjs` và `tests/prop-*.test.mjs` có Anomaly CAM 3 ở Đêm 1–2 sống quá 22–25 giây (test Lifetime 30 giây, test chạy Night 1 bằng `seq()`, test `brainSum`): CAM 3 nay được miễn Lifetime và tạo Ghost_Trigger; đổi camera kiểm Lifetime hoặc truyền `ghostRng: () => 0.5` để chuỗi `seq()` không lệch
    - Chạy `npm test`; ghi lại tên các test đã sửa
    - _Requirements: 22.7, 14.1, 6.7, 7.8, 7.9, 20.1_

  - [ ]* 49.3 Viết property test cho Ghost_Visit chỉ từ Ghost_Trigger
    - File `tests/prop-31-ghost-trigger.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 31: Ghost_Visit chỉ từ Ghost_Trigger`, `numRuns ≥ 100`
    - **Property 31: Ghost_Visit chỉ từ Ghost_Trigger**
    - **Validates: Requirements 29.1, 14.1, 7.9, 22.7**

  - [ ]* 49.4 Viết property test cho pha và hình phạt Ghost_Visit
    - File `tests/prop-32-ghost-visit.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 32: Pha và hình phạt Ghost_Visit`, `numRuns ≥ 100`
    - **Property 32: Pha và hình phạt Ghost_Visit**
    - **Validates: Requirements 29.5, 29.10, 29.11, 29.12, 29.13, 29.20, 7.8**

  - [ ]* 49.5 Viết property test cho hàng chờ, gộp, cooldown và bỏ lượt
    - File `tests/prop-33-ghost-queue.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 33: Hàng chờ, gộp, cooldown và bỏ lượt`, `numRuns ≥ 100`
    - **Property 33: Hàng chờ, gộp, cooldown và bỏ lượt**
    - **Validates: Requirements 29.2, 29.3, 29.4, 14.2, 14.14**

  - [ ]* 49.6 Viết property test cho CAM 3 qua Ghost_Visit ở mọi Night
    - File `tests/prop-34-cam3-ghost.test.mjs` (thay cho `prop-10-painting` đã xóa ở 49.2), dòng đầu `// Feature: night-shift-horror, Property 34: CAM 3 qua Ghost_Visit ở mọi Night`, `numRuns ≥ 100`
    - **Property 34: CAM 3 qua Ghost_Visit ở mọi Night**
    - **Validates: Requirements 14.1, 14.2, 14.4, 14.5, 14.10, 14.14, 8.16**

  - [ ]* 49.7 Viết property test cho tạm dừng giữ nguyên Ghost_Visit
    - File `tests/prop-35-ghost-pause.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 35: Tạm dừng giữ nguyên Ghost_Visit`, `numRuns ≥ 100`
    - **Property 35: Tạm dừng giữ nguyên Ghost_Visit**
    - **Validates: Requirements 29.16, 20.1**

  - [ ]* 49.8 Viết unit test ví dụ trong `tests/game.test.mjs` theo mục 21.8
    - Chỉ sửa `tests/game.test.mjs`; tạo `Game` với `ghostRng: () => 0.5` khi dùng `seq()`
    - 12 ví dụ của 21.8: CAM 3 đạt 25/22/20 giây → stage `painting` và `ghost_warning { source: 'late' }`, không quay → `leave` sau 6 giây, Anomaly bị xóa, Reported_Count không đổi; `report(3)` khi CAM 3 trống → Paralysis 5 và `ghost_warning { source: 'false' }`; chơi không lỗi ở CAM 3 → không `ghost_warning`; quay Rear_View → Ghost_Jumpscare 3 giây rồi Paralysis 5, −15 giây; `timeLeft = 15` lúc trừ → `lost { reason: 'painting' }` ở Đêm 1, 15,01 → tiếp tục; hết giờ trong Ghost_Jumpscare → `lost { reason: null }`, không Paralysis; hai trigger liên tiếp → lượt sau bắt đầu khi Ghost_Cooldown đạt 20 giây, trigger thứ ba lúc chờ được gộp; Scare_Blocker (`cam4turn`, Lunge) hoãn; `timeLeft < 9` → bỏ và xóa Anomaly CAM 3; `late` khi đang có Ghost_Visit → gắn vào, hình phạt 1 lần; đã ở Rear_View khi Ghost_Warning bắt đầu → Ghost_Jumpscare trong cùng `update`; thử lại Night → `ghost`, `pending` null và `cooldown = Infinity`; `debugGhost('knock'|'laugh'|'scare')`
    - _Requirements: 22.7, 29.2, 29.3, 29.4, 29.10, 29.11, 29.13, 29.17, 29.19, 29.20, 14.1, 14.14, 7.9_

- [x] 50. (mới – đợt 12b) Nối Ghost_Visit vào `src/main.js`
  - [x] 50.1 Sửa `src/main.js`: Facing_Rear, chặn điều khiển, handler `ghost_*`, debug và Bad_Ending_3
    - Theo mục 21.4 của design; chỉ sửa `src/main.js`; cần `game.ghost`, `setFacingRear`, `debugGhost` từ 49.1, `sfx.ghostSignStart/Tick/Stop` từ 51.1 và `room3d.showGhost` từ 52.1
    - `setMode(m)` gọi `game.setFacingRear(m === 'rear')` (đặt ngay khi ra lệnh quay, trước khi cú xoay xong)
    - `jumpscareActive()` = `game.ghost?.phase === 'scare' || game.roam?.active?.lunging != null || endAnim`: tạm dừng được trong Ghost_Warning, bị chặn trong Ghost_Jumpscare; nút "⟲ Back to desk", phím S và click Interactable bị bỏ qua chỉ khi `game.ghost?.phase === 'scare'` (thay cho kiểm `game.painting`)
    - Handler: `ghost_warning` → `sfx.ghostSignStart(sign)`; `ghost_warning_end` → `sfx.ghostSignStop(0.2)`; `ghost_scare_start` → `closeModal()`, `setMode('rear')` nếu chưa ở Rear_View, `sfx.duckAmbience(1.0, 2400)`, `sfx.jumpscare()`, `breath_a` spatial tại [0,2; 1,0; 2,2], `music.event('impact')`, `fx.noise = 1`, `whisperDone = false`; `ghost_scare_end` → nếu `!lost` Toast "-15 seconds" (2600 ms) và `fx.red = 0.5 * flashScale()`, giữ Player ở Rear_View; `won`, `lost` thêm `sfx.ghostSignStop(0.2)` và ẩn ma nữ; `lost` với `reason === 'painting'` → `be3` ở mọi Night (thay cho `be1` ở Đêm 1–2 trong trường hợp này)
    - Không Toast, chữ hay chỉ báo hình ảnh nào cho Ghost_Warning; `onReport` xử lý kết quả `busy` của `game.report` (Ghost_Jumpscare, CAM 3 stage `painting`) không âm lỗi, không ánh đỏ, không Toast False_Report; Toast ngắn cho `busy` (nếu có) dùng chuỗi tiếng Anh (đề xuất "CAM 3 is not responding" cho CAM 3 stage `painting`), báo lại nguyên văn cho người dùng (Req 24.3)
    - Vòng lặp khung hình: `room3d.showGhost(game.ghost?.phase === 'scare', game.ghost?.t ?? 0, flashScale())` thay cho `showPainting`; `sfx.ghostSignTick(dt)` chỉ khi `!paused`; `whisper_rev` spatial tại [0,2; 1,1; 2,2] khi `game.ghost?.phase === 'scare' && game.ghost.t >= 0.7 && !whisperDone` (không `setTimeout`); MicroDirector `suppress` thêm `|| game.ghost`
    - Bỏ dùng sự kiện Painting_Woman cũ: handler `painting_start`/`painting_end`, `paintingPrevMode`, `stopPainting`, 3 `setTimeout` gõ `knock_far`, `canvasStretch`, `setTimeout` của `whisper_rev`, mọi chỗ đọc `game.painting`
    - `debugBoot`: `ghost=laugh|knock|scare` ở mọi Night gọi `game.debugGhost(kind)` ngay sau khi Night bắt đầu (`scare` thêm `setMode('rear')` trước); `painting=1` ở mọi Night (bỏ cảnh báo "cần night=3"): `debugAnom(3)` rồi đặt `age = CAM3_DEADLINES[game.night]` để lần `update` kế tiếp đi qua `applyCam3Rule` và `trigger('late')`; cập nhật chú thích tham số debug
    - Sửa chú thích lỗi thời ở dòng 33: `let nightPhoto` nhận `4 | 'wax' | 'legacy' | null` theo khóa của `STAFF_PHOTOS` trong `src/story.js` (không còn ảnh 5)
    - _Requirements: 29.6, 29.9, 29.10, 29.12, 29.13, 29.15, 29.16, 29.17, 29.19, 7.8, 14.3, 14.9, 17.7, 19.11, 20.1, 24.3_

- [x] 51. (mới – đợt 12b) Warning_Sign trong `src/audio.js`
  - [x] 51.1 Thêm `ghostBus`, Knock_Sign và Laugh_Sign tổng hợp
    - Theo mục 21.5 của design; sửa `src/audio.js`, và `src/music.js` chỉ khi cần getter nhỏ trả buffer `knock_far` đã giải mã (hoặc `null`); `MusicDirector.buffer(id)` hiện trả Promise, nên Knock_Sign dùng buffer khi Promise đã xong và dùng tiếng gõ tổng hợp khi buffer chưa có hoặc `null`
    - `ghostBus` là `GainNode` mới mỗi lần `ghostSignStart`, nối qua `_panner` spatial tại cửa [0; 1,0; 2,5] vào bus spatial, nên theo thanh "Volume" và "Effects"; ROUTE thêm `ghostKnock`, `ghostLaugh` → `spatial`; không qua MicroDirector, không tăng bộ đếm `live`
    - `ghostSignStart(sign)`, `ghostSignTick(dt)`, `ghostSignStop(fade = 0.2)` theo bảng API 21.5; âm đầu ở 0,1 giây; `ghostSignStop` ramp về 0 trong `fade` giây rồi ngắt kết nối và xóa `state`
    - Knock_Sign: `knock_far` với `playbackRate` 0,88–0,95, hoặc dự phòng 2 cú gõ cách 0,11 giây (noise 15 ms qua bandpass 180 Hz cộng tone 90 Hz tắt dần 0,12 giây); nhịp `next = 0.5 + 0.7 · Math.random()`
    - Laugh_Sign: chuỗi đầu ở 0,1 giây, các chuỗi sau cách 2,4–3,0 giây; mỗi chuỗi 4–6 tiếng "ha" theo bảng 21.5 (2 sawtooth lệch ±12 cent, f0 380–460 Hz trượt xuống ~25%, LFO 6 Hz ±3%, noise 30 ms, 3 bandpass formant 850/1250/2900 Hz, attack 15 ms, 2 delay hồi tiếp 0,13/0,19 s feedback 0,35, lowpass 2500 Hz, wet 0,35); không thêm file âm thanh
    - Mọi hàm là no-op khi `this.ctx` null; bọc phần dựng node trong `try/catch` để lỗi WebAudio không làm hỏng vòng lặp game
    - _Requirements: 29.7, 29.8, 29.9, 19.4, 19.11, 14.9_

- [x] 52. (mới – đợt 12b) Ma nữ ở cửa trong `src/world3d.js`, bỏ khung tranh
  - [x] 52.1 Thay `makePaintingWoman`/`showPainting` bằng `makeDoorGhost`/`showGhost`
    - Theo mục 21.6 của design; chỉ sửa `src/world3d.js`, chỉ phần Painting_Woman/ma ở cửa (không đụng phần khác của Quân)
    - Đổi `makePaintingWoman` thành `makeDoorGhost`: xóa hẳn khung mạ vàng, plane nền tối (void), loader `guard_painting.jpg`, `resetArt` và 5 `clipPlanes`; Room không dựng group khung tranh nào (Back_Wall_Painting không tồn tại)
    - Mô hình `ghostly_woman.glb`, fallback plane 2D Painting_Woman vẽ bằng code chạy cùng trình tự; mọi phần của hình giữ `z ≤ 2.6` (phía trong mặt cửa `Pub_Doors` z = 2,7), `Pub_Doors` giữ nguyên tư thế
    - Xuất `showGhost(on, t, flash)` thay cho `showPainting` trong đối tượng trả về của `createRoom` (không giữ alias cũ): `!on` → ẩn group, tắt đèn cửa; `tq = floor(t * 12) / 12` (stop-motion ~12 lần/giây); bốn pha theo bảng 21.6 (0–1,0 s hiện ở ngưỡng cửa (0; y; 2,55) với đèn `PointLight` tại (0; 2,0; 2,35) bật/tắt 6 Hz; 1,0–2,0 s trôi z 2,55 → 1,6, cao tới 1,6 m; 2,0–2,35 s đứng im, đầu nghiêng 0,35 rad; 2,35–3,0 s lao giật cục tới camera (0; 1,3; 0,7), dừng cách 0,15 m, rung ±0,02 mỗi bước, đèn tắt); mọi vị trí tính từ `tq`
    - Reduced_Flash_Mode (`flash < 1`): đèn cửa bật/tắt 3 Hz và biên độ ×0,5 (tối đa 3 lần chớp mỗi giây, chênh sáng ≤ 50%)
    - CAM 3: giữ hiển thị `paintingGone` hiện có (bức bị ảnh hưởng chính ẩn khi stage `painting`, kể cả lúc chờ Pending_Ghost; bức khác đúng vị trí ban đầu); kiểm lại `createCam3` không cần sửa, chỉ sửa nếu bức không hiện lại sau khi Anomaly bị xóa; `setStaffPhoto` giữ nguyên
    - _Requirements: 29.14, 14.3, 14.5, 14.12, 14.13, 14.14, 18.6_

- [ ] 53. Checkpoint - Chạy `npm test`, build thử và kiểm Ghost_Visit đợt 12b
  - Chạy `npm test`, rồi `npx vite build --outDir .tmpbuild53` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục bằng PowerShell `Remove-Item -Recurse -Force .tmpbuild53`
  - Nhờ người dùng kiểm bằng mắt theo bảng 21.9 của design (chạy `npm run dev` trong terminal riêng): `#night=1&ghost=laugh` (ít nhất 2 chuỗi cười trong 6 giây, ngồi yên thì không có gì), `#night=1&ghost=knock` (tiếng gõ từ phía cửa, cách 0,5–1,2 giây, không chữ hay hình), `#night=2&ghost=scare` (stop-motion, không khung tranh, ma nữ không cắt xuyên cửa, Toast "-15 seconds"), `#night=1&painting=1` (bức tranh CAM 3 biến mất, Warning_Sign bắt đầu; quay lại thì jumpscare), báo cáo trên CAM 3 trống (Paralysis 5 và Warning_Sign), hai trigger liên tiếp cách ≥ 20 giây, tạm dừng trong Ghost_Warning, và lặp lại `ghost=scare` khi bật Reduced_Flash_Mode (chập chờn ≤ 3 lần/giây)
  - Không commit hay push
  - Ensure all tests pass, ask the user if questions arise.

- [x] 54. (mới – đợt 12c) Game_Logic: Ghost_Jumpscare 4 giây và ngưỡng 10 giây
  - [x] 54.1 Sửa `src/game.js`: `PAINTING_EVENT = 4` và `GHOST_TAIL = GHOST_WARNING + PAINTING_EVENT`
    - Theo mục 21.10 của design (mới – đợt 12c), phần "Hằng số"; chỉ sửa `src/game.js` trong mã nguồn
    - `export const PAINTING_EVENT = 4` (trước là 3); `export const GHOST_TAIL = GHOST_WARNING + PAINTING_EVENT` (= 10, trước là 9 viết cứng); khai báo `GHOST_TAIL` sau `GHOST_WARNING` và `PAINTING_EVENT`
    - Kiểm `tickGhost`, `trigger`, `maybeStartPending`, `finishScare`, `debugGhost` chỉ dùng hằng theo tên (không còn số `3` hay `9` viết cứng cho thời lượng scare hoặc ngưỡng); nếu còn thì thay bằng tên hằng
    - Cập nhật chú thích nhắc "3 giây" hoặc "9 giây" của Ghost_Jumpscare và ngưỡng thành 4 giây và 10 giây
    - _Requirements: 29.2, 29.3, 29.4, 29.12, 29.17, 29.19, 29.20, 14.14_

  - [x] 54.2 Sửa test hiện có bị vỡ do 54.1
    - Không đánh dấu `*` vì ví dụ Ghost_Visit trong `tests/game.test.mjs` sẽ fail ngay sau 54.1; chỉ sửa các file trong `tests/` liệt kê dưới đây
    - Theo bảng "Test cần sửa" của mục 21.10
    - `tests/game.test.mjs` khoảng L262–275: `g.timeLeft = 19` (sau 4 giây còn đúng 15), vòng `update(0.5)` chạy 8 lần thay cho 6, sửa chú thích "3 giây"
    - `tests/game.test.mjs` khoảng L276–290: `g.timeLeft = 19.01`, 8 lần `update(0.5)`
    - `tests/game.test.mjs` khoảng L300–315: đổi tên test thành "4 giây"; `update(3.5)` thay cho `update(2.5)`, kỳ vọng `timeLeft = 300 − 0.5 − 0.5 − 3.5 = 295.5`; cuối cùng kỳ vọng `300 − 0.5 − 0.5 − 4 − 15`
    - `tests/game.test.mjs` các ví dụ 21.8 mục 4–6, 8 (nếu đã có): dùng `PAINTING_EVENT` và `GHOST_TAIL` theo tên; ví dụ bỏ lượt dùng `timeLeft` trong `[9, 10)` để kiểm ngưỡng mới
    - `tests/prop-05-report.test.mjs`, `tests/prop-14-pause.test.mjs`: chỉ thay số `3`/`9` viết cứng (nếu có) bằng `PAINTING_EVENT`/`GHOST_TAIL`; `tests/prop-09-night3-deadlines.test.mjs`: rà khoảng thời gian cứng giả định scare 3 giây hoặc ngưỡng 9 giây, thay bằng hằng số
    - `tests/prop-31..35-*.test.mjs` nếu đã tồn tại (task 49.3–49.7 là tùy chọn): thay mọi số `3` (thời lượng scare) và `9` (ngưỡng) viết cứng bằng `PAINTING_EVENT`, `GHOST_TAIL`
    - Chạy `npm test`; ghi lại tên các test đã sửa
    - _Requirements: 22.7, 29.2, 29.3, 29.4, 29.12, 29.20_

- [x] 55. (mới – đợt 12c) Module `src/ghost_video.js`
  - [x] 55.1 Tạo `src/ghost_video.js`: phần thuần và `createGhostVideo`
    - Theo mục 21.10 của design, phần "Module `src/ghost_video.js`"; chỉ tạo file `src/ghost_video.js`
    - Phần thuần, không chạm `document`/`window` khi import (Node phải import được): `GHOST_VIDEO_LEN = 4`, `GHOST_VIDEO_TOL = 0.1`, `ghostVideoTime(t, len = GHOST_VIDEO_LEN)` (t không hữu hạn → 0, kẹp vào `[0, len − 1/48]`), `needsSeek(current, target, tol = GHOST_VIDEO_TOL)` (đúng khi `current` không hữu hạn hoặc `|current − target| > tol`)
    - `createGhostVideo(src, parent)` trả `{ state, start(), sync(t, running, dim), stop() }`: tạo `<video id="ghostVideo" class="hidden" muted playsinline preload="auto">`, gán `muted = true` bằng thuộc tính JS, gắn vào `parent` ngay sau `#gl` và trước `#endCanvas` (nếu có), gán `src` rồi `load()`; không fetch sang blob
    - `state`: `'loading' | 'ready' | 'failed'`; `canplaythrough` hoặc `loadeddata` → `'ready'`; `error` → `'failed'`, không quay lại trong phiên chơi
    - `start()`: `state !== 'ready'` hoặc `readyState < 3` → trả `false`; ngược lại `currentTime = 0`, bỏ class `hidden`, `play()`, trả `true`
    - `play()` chỉ gọi khi video `paused` và cờ `playing` chưa đặt; `.catch` → `state = 'failed'` và ẩn video (mỗi lượt tối đa một lời từ chối)
    - `sync(t, running, dim)`: `target = ghostVideoTime(t)`, `needsSeek(video.currentTime, target)` → gán `currentTime = target`; `running` sai → `pause()`, đúng → `play()` theo quy tắc trên; bật/tắt class `dim` theo `dim`
    - `stop()`: `pause()`, `currentTime = 0`, thêm class `hidden`, xóa cờ `playing`; gọi lặp lại vô hại
    - Lỗi giữa lượt (`error`, `stalled` lâu hơn dung sai, `play()` bị từ chối) → `state = 'failed'`
    - _Requirements: 29.21, 29.22, 29.23, 29.25, 29.26_

  - [ ]* 55.2 Viết property test cho đồng bộ Ghost_Jumpscare_Video
    - File `tests/prop-36-ghost-video.test.mjs`, dòng đầu `// Feature: night-shift-horror, Property 36: Đồng bộ Ghost_Jumpscare_Video`, `numRuns ≥ 100`; chỉ import phần thuần của `src/ghost_video.js`
    - **Property 36: Đồng bộ Ghost_Jumpscare_Video**
    - **Validates: Requirements 29.22**

- [x] 56. (mới – đợt 12c) Nối Ghost_Jumpscare_Video vào `main.js` và `style.css`
  - [x] 56.1 Sửa `src/main.js`: tạo, phát, đồng bộ, dự phòng và dừng video
    - Theo mục 21.10 của design, phần "Tích hợp `main.js`"; chỉ sửa `src/main.js`; cần `createGhostVideo` từ 55.1 và `PAINTING_EVENT` từ 54.1
    - Lúc tải trang: `import { createGhostVideo } from './ghost_video.js'`, `const ghostVid = createGhostVideo(import.meta.env.BASE_URL + 'assets/video/devilinthedoor.mp4', $('#stage'))`, `let ghostVidOn = false` (preload trước Ghost_Jumpscare đầu tiên)
    - `ghost_scare_start`: giữ các xử lý hiện có của 21.4 (âm jumpscare tổng hợp, `breath_a`, `music.event('impact')`, `fx.noise`, `whisperDone`), thêm `ghostVidOn = ghostVid.start()`
    - Vòng lặp khung hình: thêm cờ `updatedThisFrame` (đặt `true` ở khung đã gọi `game.update(dt)` với `dt > 0`, không tạm dừng); nhánh room/rear: `scare = game.status === 'playing' && game.ghost?.phase === 'scare'`; nếu `scare && ghostVidOn && ghostVid.state !== 'failed'` → `ghostVid.sync(game.ghost.t, updatedThisFrame, settings.reducedFlash)` và `room3d.showGhost(false)`; ngược lại, nếu `ghostVidOn` thì `ghostVid.stop(); ghostVidOn = false`, rồi `room3d.showGhost(scare, (game.ghost?.t ?? 0) * 3 / PAINTING_EVENT, flashScale())` (dự phòng giãn trên 4 giây, không đổi từ dự phòng sang video giữa lượt)
    - `ghost_scare_end`: `ghostVid.stop(); ghostVidOn = false` cùng với `room3d.showGhost(false)`; `stopGhost()` thêm `ghostVid.stop(); ghostVidOn = false` (đã gọi trong `won`, `lost`, rời Night); đường thử lại Night gọi `stopGhost()` ở đầu
    - `visibilitychange`: khi `document.hidden` và `game.ghost?.phase === 'scare'` với `ghostVidOn` → `ghostVid.sync(game.ghost.t, false, settings.reducedFlash)` để video dừng ngay
    - Không phát tiếng từ video; `whisper_rev` ở 0,7 giây giữ nguyên; `ghost=scare` của debug đi đúng đường video, không thêm code debug riêng
    - _Requirements: 29.12, 29.14, 29.17, 29.19, 29.21, 29.22, 29.23, 29.24, 29.25, 29.26, 14.3, 18.6_

  - [x] 56.2 Sửa `src/style.css` (và `index.html` chỉ khi cần): thứ tự chồng của `#ghostVideo`
    - Theo bảng "Thứ tự chồng trong `#stage`" của mục 21.10; chỉ sửa `src/style.css`, sửa `index.html` chỉ khi thứ tự DOM trong `#stage` không cho phép đặt video sau `#gl` và trước `#endCanvas` bằng JS
    - `#ghostVideo { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: 5; pointer-events: none }`, `#ghostVideo.hidden` ẩn theo class `hidden` hiện có (kiểm quy tắc `.hidden` chung áp được cho video)
    - `#ghostVideo.dim { filter: brightness(0.5) }` (Reduced_Flash_Mode giảm đúng 50% độ sáng)
    - `#hud { z-index: 6 }` để HUD và `#toast` ("-15 seconds") hiện trên video; `#screen`/Pause_Menu tăng lên `z-index: 10` nếu đang thấp hơn; giữ `#clickStart`, `#logoIntro` (20) và `#fade` (30)
    - Kiểm không làm hỏng thứ tự chồng của Pause_Menu, Night_Result_Screen và Ending_Screen (`#endCanvas`, `#screen`); ghi lại các giá trị z-index đã đổi
    - _Requirements: 29.21, 29.26, 18.6, 14.3_

- [ ] 57. Checkpoint - Chạy `npm test`, build thử và kiểm Ghost_Jumpscare_Video đợt 12c
  - Chạy `npm test`, rồi `npx vite build --outDir .tmpbuild57` (cwd `ai-game/game`) để không ghi đè `dist`; build xong xóa thư mục bằng PowerShell `Remove-Item -Recurse -Force .tmpbuild57`
  - Nhờ người dùng kiểm bằng mắt theo bảng "Kiểm tra thủ công" của mục 21.10 (chạy `npm run dev` trong terminal riêng): `#night=1&ghost=scare` (video phủ khung Room, phát từ đầu, 4 giây, không tiếng video, có âm jumpscare tổng hợp, Toast "-15 seconds" hiện trên video, không thấy mô hình ma ở cửa); lặp lại khi bật Reduced_Flash_Mode (video tối đi một nửa); chặn `devilinthedoor.mp4` trong DevTools rồi `ghost=scare` (hoạt cảnh `showGhost` dài 4 giây, không thông báo lỗi); chuyển tab trong lúc video phát rồi quay lại (video đứng yên khi tab ẩn, tiếp tục khớp `ghost.t`); đủ Quota hoặc hết giờ trong lúc video phát (video ẩn ngay, lượt sau phát lại từ 0); kiểm Pause_Menu, Night_Result_Screen và Ending_Screen vẫn hiện đúng lớp
  - Không commit hay push
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Mỗi task tham chiếu yêu cầu cụ thể để truy vết
- Property test kiểm các tính chất tổng quát của Game_Logic; unit test kiểm các ví dụ và biên cụ thể
- Phần UI và hình ảnh (Content_Warning_Screen, Settings_Menu, Pause_Menu, CAM 2/CAM 3 mới, Painting_Woman, be3) không có property test; kiểm bằng debug hash của task 11.8
- Task 24.x (chỉ sửa `world3d.js`) và 26.x (`notebook.js`, `main.js`, test mới, `story.md`) không ghi chung file nào nên được xếp cùng wave
- Task 28.3 không đánh dấu `*` vì test cũ "tắt sớm thì hoàn lại" sẽ fail ngay sau 28.1; 28.3 nằm ở wave liền sau 28.1. Task 26.3 và 28.2 cùng sửa `main.js` nên nằm ở hai wave khác nhau
- Task 30.2 (Property 4) và 30.3 đánh dấu `*` vì test hiện có vẫn pass sau 30.1 (không test nào kiểm `a, b` của CAM 4 với `rng` cố định). Task 32.1–32.4 và 32.6 cùng sửa `world3d.js` (cùng `createCam4`) nên chạy tuần tự ở các wave khác nhau; 32.6 chạy sau 32.1 và 32.4 vì cần `parts.face`, `headY0` và callback GLB mới; 32.5 sửa `main.js` và import `CAM4_FIXED` nên chạy sau 30.1. Phần dựng hình CAM 4 không có property test, kiểm bằng smoke thủ công ở task 33. Đổi `CAM4_SPOTS[4]` ở 30.1 không làm Property 4 thay đổi vì test chỉ dùng `CAM4_SPOTS.length`
- Task 34.1, 34.2, 34.3 cùng sửa `world3d.js` nên chạy tuần tự (34.1 → 34.2 → 34.3) ở ba wave khác nhau; 34.3 cần `horseHead`, `riderHead`, mắt ngựa từ 34.1 và `eyes` từ 34.2
- Req 23.2, 23.4–23.6 (Dev_Workflow tự ghi lỗi) cần một hook Kiro riêng, ngoài phạm vi task code này
- Task 36–42 thực hiện mục 14–17 của design (đợt 7, 8, 8b, 8c). Các lỗi đã biết ở mục 13.3 chỉ là ghi chú, không thuộc phạm vi đợt này nên không có task
- Task 37.1–37.3 cùng sửa `game.js` nên chạy tuần tự; 40.1 có thể chỉnh `GARDEN_SPOTS` trong `game.js` nên chạy sau 37.3. Task 37.4 không đánh dấu `*` vì `brainSum`, prop-07, prop-09 và các test Đêm 1 dùng `seq([0])` sẽ fail ngay sau 37.2–37.3; 37.13 cũng sửa `tests/game.test.mjs` nên ở wave sau 37.4
- Task 36.5, 39.2, 41.1 cùng sửa `main.js`; 36.4, 40.1, 40.2, 40.3 cùng sửa `world3d.js`; mỗi nhóm chạy tuần tự ở các wave khác nhau
- Hai file `guards_photo_v2.jpg`, `guards_photo_v3.jpg` do người dùng cung cấp; code phải chạy đúng khi thiếu file (fallback ảnh 5 → ảnh 4 → chân dung vẽ bằng code; (cập nhật – đợt 7b) task 43 chèn ảnh gốc `guards_photo.jpg` (Staff_Photo_Legacy) trước bước chân dung vẽ bằng code)
- Giữ nguyên phần Quân đã làm trên `ai-game2`, tượng sáp và cách quay đầu chỉ-đầu ở CAM 4; Garden_Figure và mọi tượng là sáp, không khỏa thân; mọi chớp sáng tôn trọng Reduced_Flash_Mode; chuỗi hiển thị bằng tiếng Anh đúng từng ký tự (Req 24.3); không commit hay push
- Task 45–46 thực hiện mục 19 của design (đợt 10). Task 45.2 không đánh dấu `*` vì ví dụ Watch_Time trong `game.test.mjs`, mô hình tham chiếu của prop-16, prop-17 và snapshot prop-14 sẽ fail ngay sau 45.1. Task 45.2 và 45.5 cùng sửa `tests/game.test.mjs`; 45.6 và 45.7 cùng sửa `world3d.js`; mỗi cặp nằm ở hai wave khác nhau. 45.7 cần `feedState(2).passer` từ 45.1; 45.8 cần `game.passer` từ 45.1 cho debug `passer=1`
- Task 47–48 thực hiện mục 20 của design (đợt 11) với ảnh thật 1344×756 thay cho 1024×576 (biên độ px của design nhân 1344/1024, tolerance của Requirement vẫn tính trên 1024). Property 27–30 tách thành bốn sub-task 47.3–47.6. 47.7 chỉ bật chế độ `layered` (`calibrated = true`) khi hai ảnh khớp; không khớp thì dừng, báo người dùng và logo chạy chế độ `full`
- Task 49–53 thực hiện mục 21 của design (đợt 12, cập nhật đợt 12b): Ghost_Visit chỉ từ Ghost_Trigger `late`/`false`, Pending_Ghost, Ghost_Cooldown 20 giây, CAM3_DEADLINES 25/22/20 giây ở mọi Night. Task 49.2 không đánh dấu `*` vì prop-09, prop-10, prop-14, prop-05 và ví dụ Painting_Woman trong `game.test.mjs` sẽ fail ngay sau 49.1. Property 31–35 tách thành năm sub-task 49.3–49.7, chạy sau 49.2 vì dùng thao tác `rear` của `helpers.mjs`. 49.2 và 49.8 cùng sửa `tests/game.test.mjs` nên nằm ở hai wave khác nhau
- 49.1 (`game.js`), 51.1 (`audio.js`, có thể `music.js`) và 52.1 (`world3d.js`) không ghi chung file nên cùng wave; 50.1 (`main.js`) chạy sau cả ba vì gọi `game.ghost`, `sfx.ghostSign*` và `room3d.showGhost`
- Task 54–57 thực hiện mục 21.10 của design (đợt 12c): Ghost_Jumpscare_Video `devilinthedoor.mp4` phủ DOM trên `#gl`, Ghost_Jumpscare 4 giây, ngưỡng `GHOST_TAIL` 10 giây, hoạt cảnh `showGhost` thành dự phòng giãn trên 4 giây. Task 54.2 không đánh dấu `*` vì ví dụ Ghost_Visit trong `game.test.mjs` sẽ fail ngay sau 54.1. 54.1 (`game.js`) và 55.1 (`ghost_video.js`) không ghi chung file nên cùng wave; 56.1 (`main.js`) chạy sau cả hai vì import `createGhostVideo` và `PAINTING_EVENT`; 56.2 (`style.css`) cùng wave với 56.1 vì khác file. Task 53 (checkpoint đợt 12b) vẫn mở và độc lập với đợt 12c

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "13.1"] },
    { "id": 1, "tasks": ["2.1", "2.3"] },
    { "id": 2, "tasks": ["2.2", "2.4"] },
    { "id": 3, "tasks": ["2.5"] },
    { "id": 4, "tasks": ["2.6", "2.7"] },
    { "id": 5, "tasks": ["2.8", "3.1"] },
    { "id": 6, "tasks": ["3.2"] },
    { "id": 7, "tasks": ["3.3"] },
    { "id": 8, "tasks": ["3.4", "3.5", "3.6", "3.7"] },
    { "id": 9, "tasks": ["5.1"] },
    { "id": 10, "tasks": ["5.2"] },
    { "id": 11, "tasks": ["5.3", "5.4", "5.5", "5.6", "5.7", "5.8", "5.9", "5.10"] },
    { "id": 12, "tasks": ["6.1"] },
    { "id": 13, "tasks": ["6.2", "8.1", "11.1", "12.1"] },
    { "id": 14, "tasks": ["8.2", "11.2"] },
    { "id": 15, "tasks": ["8.3", "11.3"] },
    { "id": 16, "tasks": ["8.4", "11.4"] },
    { "id": 17, "tasks": ["8.5"] },
    { "id": 18, "tasks": ["10.1", "11.6"] },
    { "id": 19, "tasks": ["11.7"] },
    { "id": 20, "tasks": ["11.8"] },
    { "id": 21, "tasks": ["11.5", "15.1"] },
    { "id": 22, "tasks": ["15.2", "15.3", "17.2"] },
    { "id": 23, "tasks": ["17.3"] },
    { "id": 24, "tasks": ["17.1"] },
    { "id": 25, "tasks": ["17.4"] },
    { "id": 26, "tasks": ["19.1", "21.1", "22.1"] },
    { "id": 27, "tasks": ["19.2", "21.2", "21.3", "22.2"] },
    { "id": 28, "tasks": ["22.3", "22.5"] },
    { "id": 29, "tasks": ["22.4"] },
    { "id": 30, "tasks": ["24.1", "26.1", "28.1"] },
    { "id": 31, "tasks": ["24.2", "26.2", "26.3", "26.4", "28.3"] },
    { "id": 32, "tasks": ["28.2", "28.4"] },
    { "id": 33, "tasks": ["30.1", "32.1"] },
    { "id": 34, "tasks": ["30.2", "30.3", "32.2", "32.5"] },
    { "id": 35, "tasks": ["32.3"] },
    { "id": 36, "tasks": ["32.4"] },
    { "id": 37, "tasks": ["32.6"] },
    { "id": 38, "tasks": ["34.1"] },
    { "id": 39, "tasks": ["34.2"] },
    { "id": 40, "tasks": ["34.3"] },
    { "id": 41, "tasks": ["36.1", "36.4", "37.1", "39.1"] },
    { "id": 42, "tasks": ["36.2", "36.3", "36.5", "37.2"] },
    { "id": 43, "tasks": ["37.3"] },
    { "id": 44, "tasks": ["37.4", "39.2", "40.1"] },
    { "id": 45, "tasks": ["37.5", "37.6", "37.7", "37.8", "37.9", "37.10", "37.11", "37.12", "37.13", "40.2", "41.1"] },
    { "id": 46, "tasks": ["40.3"] },
    { "id": 47, "tasks": ["43.1"] },
    { "id": 48, "tasks": ["44.1"] },
    { "id": 49, "tasks": ["44.2"] },
    { "id": 50, "tasks": ["45.1", "45.6"] },
    { "id": 51, "tasks": ["45.2", "45.8"] },
    { "id": 52, "tasks": ["45.3", "45.4", "45.7"] },
    { "id": 53, "tasks": ["45.5"] },
    { "id": 54, "tasks": ["47.1", "47.2"] },
    { "id": 55, "tasks": ["47.3", "47.4", "47.5", "47.6", "47.7", "47.9"] },
    { "id": 56, "tasks": ["47.8"] },
    { "id": 57, "tasks": ["47.10"] },
    { "id": 58, "tasks": ["49.1", "51.1", "52.1"] },
    { "id": 59, "tasks": ["49.2", "50.1"] },
    { "id": 60, "tasks": ["49.3", "49.4", "49.5", "49.6", "49.7", "49.8"] },
    { "id": 61, "tasks": ["54.1", "55.1"] },
    { "id": 62, "tasks": ["54.2", "55.2", "56.1", "56.2"] }
  ]
}
```
