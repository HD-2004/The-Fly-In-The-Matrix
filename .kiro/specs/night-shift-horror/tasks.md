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
    { "id": 40, "tasks": ["34.3"] }
  ]
}
```
