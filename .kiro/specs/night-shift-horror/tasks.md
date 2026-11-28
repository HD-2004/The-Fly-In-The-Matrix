# Implementation Plan: Ca Trực Đêm Kinh Hoàng (night-shift-horror)

## Overview

Mở rộng codebase hiện có tại `ai-game/game` (Vite + Three.js, JavaScript ES module). Thứ tự: làm Game_Logic thuần trong `src/game.js` cùng test (`node:test` + `fast-check`) trước, sau đó nối vào `src/main.js`, rồi `src/audio.js`, phần hình ảnh trong `src/world3d.js`, `src/endings.js` (be3) và cuối cùng là Bug_Log. Mọi luật có tính giờ nằm trong `Game.update(dt)` để test được trong Node và để tạm dừng chỉ cần không gọi `update`.

Giữ nguyên tạo hình Room và mô hình tượng CAM 4 (chỉ đổi vị trí/tư thế), tượng cao ở CAM 5. Bản `?2d` chỉ cần không bị vỡ.

Task 15–18 thực hiện phần "Thay đổi sau chơi thử" của design: Approach_Phase và Lunge mới, dựng lại CAM 1, CAM 3 rõ nét hơn.

Task 19–23 thực hiện phần "Thay đổi sau chơi thử – đợt 2" của design: CAM 3 có năm loại Anomaly (thêm `pose`, `intrude`), xoay và zoom camera ở Monitor_View, Main_Feed nét hơn (1280×720, MSAA, CRT nhẹ hơn, fog và CCTV_Filter mới), và 12 bức tranh CAM 3 dùng ảnh PNG tạo bằng `tools/gen-image.mjs`. Game_Logic chỉ đổi phần chọn biến thể CAM 3; phần còn lại nằm ở `main.js` và `world3d.js`.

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

  - [ ]* 19.2 Cập nhật property test biến thể và test ví dụ `pickVariant(3)`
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

  - [ ]* 21.3 Viết unit test cho `zoomFov` và `clampPan`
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

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Mỗi task tham chiếu yêu cầu cụ thể để truy vết
- Property test kiểm các tính chất tổng quát của Game_Logic; unit test kiểm các ví dụ và biên cụ thể
- Phần UI và hình ảnh (Content_Warning_Screen, Settings_Menu, Pause_Menu, CAM 2/CAM 3 mới, Painting_Woman, be3) không có property test; kiểm bằng debug hash của task 11.8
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
    { "id": 29, "tasks": ["22.4"] }
  ]
}
```
