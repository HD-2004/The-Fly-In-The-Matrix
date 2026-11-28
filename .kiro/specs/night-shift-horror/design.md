# Tài liệu Thiết kế: Ca Trực Đêm Kinh Hoàng (night-shift-horror)

## Overview

Thiết kế này mở rộng codebase hiện có tại `ai-game/game` (Vite 8 + Three.js 0.187, JavaScript ES module thuần). Kiến trúc hiện tại được giữ nguyên, chỉ bổ sung vào đúng file đang chịu trách nhiệm:

| File | Vai trò hiện tại | Thay đổi |
|---|---|---|
| `src/game.js` | Luật chơi thuần, `Game` nhận `rng`, phát sự kiện qua `emit` | Thời lượng từng đêm, `gameClockSecs()`, Free_Camera, dữ liệu biến thể Anomaly, luật Đêm 3 (CAM 5/CAM 3/CAM 4), bộ lập lịch Roaming_Scare, Approach_Phase và Lunge, Lost_Brain (mất Fly_Brain khi phá CAM 4 và khi Night kết thúc) |
| `src/main.js` | Luồng màn hình, input, vòng lặp, nối `game.emit` | Content_Warning_Screen, Settings_Menu, Pause_Menu, báo camera đang xem cho Game_Logic, cảnh Painting_Woman ở Rear_View, Bad_Ending_3, chữ thời lượng đêm, Reduced_Flash_Mode |
| `src/world3d.js` | Cảnh 3D Room, CAM 1–5, `createMannequin`, `makeCctv` | Dựng lại CAM 1 (sân trước bảo tàng, 8 bụi cây), CAM 2 và CAM 3, biến thể tượng sáp, mặt Wax_Face_Style, CAM 4 đổi chỗ/dịch chuyển/quay đầu, Roaming_Scare, tranh Painting_Woman trong Room |
| `src/endings.js` | Vẽ canvas be1/be2/good | Thêm `be3` (9 giây), giảm chớp khi Reduced_Flash_Mode |
| `src/audio.js` | `Sfx` WebAudio | `setVolume(0..100)`, `suspend()/resume()` khi tạm dừng |
| `tests/game.test.mjs` | `node:test` | Thêm test ví dụ và property test bằng `fast-check` |

Không đổi: tạo hình Room, mô hình tượng CAM 4 và tượng cao ở CAM 5. Bản 2.5D `?2d` chỉ cần không bị vỡ; tính năng hình ảnh mới chỉ làm cho bản 3D.

### Tình trạng triển khai

Task 1–14 của bản thiết kế trước đã xong. Các mục dưới đây mô tả thiết kế hiện hành; phần thay đổi sau chơi thử được tóm tắt ở mục kế tiếp.

### Thay đổi sau chơi thử

1. **Approach_Phase và Lunge thay cho Lunge_Delay** (Req 7.6, 15.11–15.15, 15.25–15.27, 20.1, 22.3): bỏ `LUNGE_DELAY = 1`. Khi người chơi xem liên tục camera có Roaming_Scare 2 giây (`ROAM_APPROACH`), tượng tiến lại qua 4 Approach_Step (đèn tắt rồi sáng, tượng gần hơn), rồi Lunge 1,0 giây (`LUNGE_HIT = 0.2` lao vào, `LUNGE_HOLD = 0.8` giữ mặt phủ khung). Lần xuất hiện không bị cắt bởi 5 giây khi Approach_Phase hoặc Lunge đang chạy. `RoamActive.lunge` đổi tên thành `approach`.
2. **CAM 1 dựng lại** (Req 9.1): sân trước bảo tàng tân cổ điển theo ảnh tham chiếu CCTV, nhãn "CAM 01 - OUTDOOR", 8 bụi cây cố định `CAM1_BUSH_SPOTS`.
3. **CAM 3 rõ nét hơn** (Req 11.6–11.8): canvas chân dung 512×640 có emissive, mắt to tương phản cao cho loại `eyes`, ma-nơ-canh 3D thật nhô khỏi khung cho loại `body`. `CAM3_LAYOUT`, 12 bức và cơ chế `swap` giữ nguyên.

### Quyết định chính

1. **Mọi luật có tính giờ nằm trong `Game.update(dt)`**, kể cả Approach_Phase, Lunge (Lunge_Hit + Lunge_Hold), sự kiện Painting_Woman và cảnh phá CAM 4. Tạm dừng chỉ cần không gọi `update`, nên mọi bộ đếm cùng dừng; tất cả test được trong Node. Không dùng `setTimeout` cho luật.
2. **main.js báo camera đang xem trong Monitor_View** qua `game.setWatching(cam | null)` mỗi khi đổi mode hoặc đổi Active_Camera. Game_Logic không biết DOM nhưng cần thông tin này cho Approach_Phase (Req 15.12–15.14).
3. **Biến thể Anomaly được chọn trong Game_Logic** bằng `rng` tiêm vào và lưu trong `a.variant`. Renderer chỉ đọc. Lý do: phân phối đều và "giữ nguyên đến khi xóa" test được; renderer không giữ trạng thái ngẫu nhiên riêng.
4. **Sự kiện có hoạt cảnh dùng pha (phase) với thời lượng cố định trong Game_Logic.** main.js/world3d.js vẽ theo pha và thời gian trong pha.

## Architecture

```mermaid
flowchart LR
  Input[Chuột / phím / visibilitychange] --> Main
  Main[main.js: mode, UI, vòng lặp rAF] -->|update dt khi không paused| Game
  Main -->|setWatching, report, toggleBrain, viewCam| Game
  Game[game.js: Game_Logic thuần] -->|emit type, data| Main
  Main -->|đọc state: anomalies, roam, cam4, painting| World[world3d.js: CAM 1..5, Room]
  Main --> Endings[endings.js: be1, be2, be3, good]
  Main --> Sfx[audio.js]
  World --> GL[WebGLRenderer + hậu kỳ CRT]
  Tests[tests: node:test + fast-check] --> Game
```

### Luồng màn hình

```mermaid
stateDiagram-v2
  [*] --> warning: tải trang
  warning --> title: Xác nhận
  title --> settings: Cài đặt
  settings --> title: Đóng
  title --> intro: BẮT ĐẦU
  intro --> playing: VÀO CA TRỰC
  playing --> paused: P hoặc ẩn tab
  paused --> playing: Tiếp tục hoặc P
  paused --> settings2: Cài đặt
  settings2 --> paused: Đóng
  paused --> title: Về màn hình chính
  playing --> result: thắng đêm 1, 2
  result --> intro: SANG ĐÊM N+1
  playing --> ending: thắng đêm 3 hoặc thua
  ending --> intro: THỬ LẠI ĐÊM N
  ending --> title: VỀ MÀN HÌNH CHÍNH
```

`playing` gồm các mode hiện có `room | rear | monitor`. Thêm mode `warning` và cờ `paused` riêng (không phải mode) để khi tiếp tục thì quay về đúng mode cũ.

### Một khung hình

1. `dt = min(0.1, Δt)` (Req 21.2, đã có).
2. Nếu `game.status === 'playing'`, mode thuộc `room/rear/monitor` và `!paused`: gọi `game.update(dt)`; bộ đếm sét cũng chỉ chạy khi không dừng.
3. Vẽ feed: `cams3d[cam].render(v, t, active, state)` nhận thêm `state = game.feedState(cam)`.
4. Room: `room3d.update(t, { alerts, tall, painting })`.
5. Khi `paused`: vẫn render để Pause_Menu nằm trên cảnh, nhưng `elapsed` dùng cho animation không tăng.

## Components and Interfaces

### 1. Game_Logic (`src/game.js`)

#### Hằng số

```js
export const NIGHTS = [
  { need: 2, interval: 30, duration: 300, cams: [1, 2, 3, 4] },
  { need: 4, interval: 22, duration: 180, cams: [1, 2, 3, 4] },
  { need: 6, interval: 17, duration: 150, cams: [1, 2, 3
, 4, 5] },
];
export const NIGHT_TIME = 300;     // giữ để code cũ không vỡ; code mới dùng cfg.duration
export const CLOCK_SPAN = 21600;   // 6 giờ trong game
export const CAM5_DEADLINE = 10;   // Req 13.4
export const CAM3_DEADLINE = 20;   // Req 14.1
export const CAM4_DEADLINE = 15;   // Req 15.1
export const PAINTING_PENALTY = 15;
export const PAINTING_EVENT = 3.0; // thời lượng jumpscare Painting_Woman (Req 14.2), Night_Timer vẫn chạy
export const CAM4_TURN = 1.5;      // tổng thời lượng cảnh quay đầu + phá CAM 4 (Req 15.2), Night_Timer vẫn chạy
export const CAM4_OUTAGE = 60;
export const ROAM_MIN = 10, ROAM_MAX = 20, ROAM_DURATION = 5, ROAM_RETRY = 3;
export const ROAM_APPROACH = 2;   // Approach_Phase (Req 15.12)
export const LUNGE_HIT = 0.2, LUNGE_HOLD = 0.8;   // Lunge tổng 1,0 giây (Req 15.13)
export const ROAM_CAMS = [1, 2, 3, 5];
export function gameClockSecs(duration, timeLeft) {
  const el = Math.min(duration, Math.max(0, duration - timeLeft));
  return el * (CLOCK_SPAN / duration);
}
```

`main.js` thay `secs = gameElapsed * 72` bằng `gameClockSecs(game.cfg.duration, game.timeLeft)` (Req 5.7).

#### Trạng thái mới của `Game`

| Trường | Kiểu | Ý nghĩa |
|---|---|---|
| `anomalies` | `Map<cam, {age, caught, seenAt, variant, stage}>` | Có sẵn; thêm `variant` (biến thể hình) và `stage` (`null`/`'painting'`/`'cam4turn'`) |
| `watching` | `number \| null` | Camera là Active_Camera trong Monitor_View (do main.js báo) |
| `brainLostCam4` | `number` | Số Fly_Brain mất do CAM4_Destroyed trong cả game (Req 8.12; reset trong `newGame`) |
| `brainLostNight` | `number` | Số Fly_Brain đang gắn chưa bắt được gì bị mất khi Night kết thúc, thử lại hoặc rời về Start_Screen (Req 8.13; reset trong `newGame`) |
| `brainCaught` | `number` | Số Anomaly Fly_Brain bắt trong cả game (reset trong `newGame`) |
| `cam4` | `{destroyed, outage}` | CAM4_Destroyed và bộ đếm khôi phục |
| `painting` | `null \| {t, cam3Index}` | Sự kiện Painting_Woman đang phát |
| `roam` | xem dưới | Bộ lập lịch Roaming_Scare |
| `endReason` | `null \| 'painting'` | Lý do thua đặc biệt để chọn Bad_Ending_3 |

`roam` (chỉ có nghĩa khi `cam4.destroyed`):

```js
roam = {
  nextAt: number,        // giây còn lại tới lượt lên lịch kế tiếp (đếm liên tục, không bị dời)
  deferred: number,      // số lượt theo lịch đang hoãn (0 hoặc 1 trong thực tế; dùng đếm để an toàn)
  retry: number|null,    // bộ đếm thử lại 3 giây cho lượt hoãn vì không có Free_Camera
  active: null | { cam, kind: 'main'|'extra', t, approach: number|null, lunging: number|null },
  pending: null | { excluded, retry },   // Pending_Extra
}
```

#### Free_Camera

```js
isFree(cam) {
  return this.isActive(cam) && !this.anomalies.has(cam) && this.roam?.active?.cam !== cam;
}
isActive(cam) { return !!this.cfg && this.cfg.cams.includes(cam) && !(cam === 4 && this.cam4.destroyed); }
```

Sinh Anomaly dùng `cfg.cams.filter(isFree)`. Danh sách rỗng mà `size < MAX_CONCURRENT` thì `spawnTimer = 3` (Req 6.9).

#### Chọn biến thể (`pickVariant(cam)`, gọi lúc sinh)

| Cam | `variant` | Nguồn |
|---|---|---|
| 1 | `{ bush: 0..7 }` | Req 9.2 |
| 2 | `{ age: 'child'\|'adult'\|'old', sex: 'm'\|'f', form: 'full'\|'half'\|'head'\|'parts', pos: 0..N_POS-1 }` | Req 10.3; `pos` là chỉ số vào bảng vị trí sàn nhìn thấy được trong world3d (đảm bảo Req 10.5) |
| 3 | `{ type: 'eyes'\|'body'\|'swap', a: idx, b: idx }` (`b ≠ a`, chỉ dùng khi `swap`) | Req 11.3–11.4; `idx` trong `0..CAM3_PORTRAITS-1` |
| 4 | `{ type: 'axe'\|'swap'\|'move', a, b, spot }` | Req 12.2; `a,b` trong `1..7` (tượng không cầm rìu, b ≠ a), `spot` chỉ số vào bảng vị trí trống trong khung hình |
| 5 | `{}` | |

Chọn đều: `Math.floor(rng() * n)`, kẹp về `n-1` phòng `rng()` trả 1. Hằng `CAM2_POSITIONS`, `CAM3_PORTRAITS`, `CAM4_SPOTS` xuất từ `game.js` để renderer và test cùng dùng.

#### `update(dt)` mở rộng (thứ tự)

1. `if (status !== 'playing') return;`
2. Nếu `painting` đang phát: `painting.t += dt`; Paralysis/timer vẫn chạy bình thường; khi `t ≥ PAINTING_EVENT` gọi `finishPainting()` (bước 9 dưới). Trong lúc phát, bỏ qua `report` (Jumpscare đang phát).
3. `timeLeft -= dt`, giảm `paralysis`.
4. Tăng tuổi Anomaly; với Đêm 3 và Anomaly `!caught && stage == null`:
   - CAM 5, `age ≥ 10`: `lose()` (thua, Bad_Ending_2).
   - CAM 3, `age ≥ 20`: `stage='painting'`, `painting = {t:0, idx: variant.a}`, emit `painting_start`.
   - CAM 4, `age ≥ 15`: `stage='cam4turn'`, `turnT = 0`, emit `cam4_turn`.
   Anomaly có `stage` không bị xóa vì Lifetime (Req 6.7 "trừ khi luật Đêm 3 xử lý trước"). Vì 10/15/20 < 30, luật Đêm 3 luôn đến trước.
5. CAM 4 `stage==='cam4turn'`: `turnT += dt`; khi `≥ CAM4_TURN` → `destroyCam4()`.
6. Xóa Anomaly hết hạn/đã xem (logic cũ).
7. Sinh Anomaly (logic cũ + Free_Camera + biến thể).
8. Fly_Brain bắt (logic cũ; thêm `brainCaught++`; camera có Roaming_Scare không có Anomaly nên tự bỏ qua).
9. Nếu `cam4.destroyed`: `cam4.outage -= dt`; ≤ 0 → `restoreCam4()`; ngược lại `tickRoam(dt)`.
10. `checkEnd()`.

`finishPainting()`: `paralysis = 5`; xóa Anomaly CAM 3; `const before = timeLeft; timeLeft -= 15;` nếu `before > 0 && timeLeft <= 0 && reported < need` → `timeLeft = 0; endReason='painting'; lose()`; emit `painting_end`. `lost` emit kèm `{ night, reason: endReason }`.

`destroyCam4()`: xóa Anomaly CAM 4; `alerts.delete(4)`; nếu `armed.has(4)` → `armed.delete(4); brainLostCam4++; emit('brain_lost', {cam:4})`; `cam4 = {destroyed:true, outage:60}`; `roam = {nextAt: uniform(10,20), deferred:0, retry:null, active:null, pending:null}`; emit `cam4_destroyed`.

`restoreCam4()`: `cam4.destroyed=false`; nếu `roam.active` emit `roam_end {reason:'restore'}`; `roam = null`; emit `cam4_restored`. Luật 15 giây áp dụng lại cho Anomaly CAM 4 mới (Req 15.7) vì không có cờ "đã phá".

#### `tickRoam(dt)`

```
// 1. Lượt theo lịch: luôn đếm, không dời (Req 15.10)
nextAt -= dt
while nextAt <= 0: deferred++; nextAt += uniform(10,20)

// 2. Lần xuất hiện đang hiển thị
if active:
  if lunging != null:                                   // Lunge (Req 15.13)
     lunging += dt
     if lunging >= LUNGE_HIT + LUNGE_HOLD: endActive('lunge')   // 1,0 giây, không tạo extra
  else if watching === active.cam:                      // Approach_Phase (Req 15.12)
     approach = (approach ?? 0) + dt
     if approach >= ROAM_APPROACH: lunging = 0; approach = null; emit('roam_lunge', {cam})
  else approach = null                                  // Req 15.14: rời camera thì hủy, về điểm xa
  active.t += dt
  if active còn và lunging == null và approach == null và t >= ROAM_DURATION:
     endActive('timeout')                               // Req 15.15, 15.25; không tạo extra

// 3. Pending_Extra
if !active && pending: pending.retry -= dt; if <= 0: tryPlaceExtra()

// 4. Lượt theo lịch bị hoãn
if !active && !pending && deferred > 0:
   if retry == null || (retry -= dt) <= 0:
     cam = pickFree(ROAM_CAMS)
     if cam: deferred--; retry=null; show(cam,'main')
     else retry = 3
```

Hệ quả của thứ tự trên: khi đang Approach_Phase hoặc Lunge, lần xuất hiện không bị cắt bởi mốc 5 giây (Req 15.25). Nếu người chơi rời camera khi `t ≥ 5`, nhánh `else` đặt `approach = null` và điều kiện timeout đúng ngay trong cùng lần `update` (Req 15.25 vế sau). Thời lượng tối đa của một lần xuất hiện vì vậy nhỏ hơn 5 + 2 + 1 = 8 giây.

`show(cam, kind)`: `active = {cam, kind, t:0, approach: null, lunging: null}`; nếu `watching === cam` thì Approach_Phase bắt đầu đếm ngay từ lần `update` tiếp theo (Req 15.12). Emit `roam_show`.

`setWatching(cam)`: lưu `watching`; nếu `active && cam !== active.cam && lunging == null` → `approach = null` (rời camera trước khi lao thì hủy Approach_Phase, Req 15.14). Lunge đã bắt đầu thì chạy tiếp đến hết. Gọi từ main.js trong `enterMonitor`, `selectCam`, `setMode` (rời monitor → `null`).

`report(cam)` mở rộng: nếu `painting` hoặc `roam.active?.lunging != null` → `{ok:false, reason:'busy'}`, không đổi Paralysis, Reported_Count hay trạng thái Lunge (Req 15.26). Nếu `roam.active?.cam === cam` và chưa lao (kể cả đang Approach_Phase, Req 7.6): False_Report (Paralysis 5); nếu `kind==='main'` → `endActive('reported')` rồi `pending = {excluded: cam, retry: 0}` và `tryPlaceExtra()` ngay; nếu `kind==='extra'` → `endActive('reported')`, không tạo thêm. Reported_Count không đổi (Req 15.19).

`tryPlaceExtra()`: `cam = pickFree(ROAM_CAMS minus excluded)`; có → `pending=null; show(cam,'extra')`; không → `pending.retry = 3`.

Không bao giờ có hai `active` (Req 15.10) vì chỉ có một slot; lượt theo lịch chỉ được đặt khi `!active && !pending`.

#### Pause và vòng đời

- `paused` là cờ của main.js; Game_Logic chỉ cần "không được gọi `update`". Thêm `game.paused` (bool) để `report/toggleBrain` trả `{ok:false, reason:'paused'}` (Req 20.2).
- `loseArmedBrains()` (Req 8.13): `brainLostNight += armed.size; armed.clear(); alerts.clear()`. Không hoàn lại `brainLeft`. Hàm idempotent: gọi lần hai khi `armed` đã rỗng không đổi gì.
- `win()` / `lose()`: gọi `loseArmedBrains()` ngay khi đặt `status` thành `'won'`/`'lost'` (Night kết thúc thắng hoặc thua, kể cả thua do Painting_Woman hoặc CAM 5).
- `startNight(n)`: gọi `loseArmedBrains()` trước khi reset (an toàn cho thử lại và các đường gọi khác; sau `win/lose` thì `armed` đã rỗng nên không tính trùng), rồi reset mọi trường mới (`cam4`, `roam=null`, `painting=null`, `endReason=null`, `watching=null`), `timeLeft = cfg.duration`. `brainLostCam4`, `brainLostNight`, `brainCaught` giữ (thuộc cả game).
- `abandonNight()`: `loseArmedBrains()`, `status='idle'` và reset như trên (Req 8.13, 15.20, 20.5).
- `newGame()`: `brainLeft=5, brainLostCam4=0, brainLostNight=0, brainCaught=0, armed.clear()`. Không gọi `loseArmedBrains()` vì bộ đếm đều về 0.

Bất biến Brain (Req 8.10): `brainLeft + armed.size + brainCaught + brainLostCam4 + brainLostNight === 5`.

Code hiện tại đã xóa `armed` trong `startNight` mà không hoàn lượt; hành vi "mất lượt" này được giữ, chỉ thêm bộ đếm `brainLostNight` để bất biến đúng. Thắng/thua gọi `loseArmedBrains()` ngay lúc kết thúc (thay vì đợi `startNight`) để Night_Result_Screen và Night_Intro_Screen hiển thị Brain_Charges khớp với số lượt thực còn lại, và để bất biến đúng cả khi người chơi rời từ Ending_Screen về Start_Screen.

#### Sự kiện `emit` mới

| Sự kiện | Dữ liệu | main.js xử lý |
|---|---|---|
| `spawn` (có sẵn) | `{cam, variant}` | renderer đọc variant |
| `painting_start` | `{idx}` | tranh biến mất ở CAM 3, xuất hiện sau lưng trong Room; ép quay Rear_View, phát jumpscare |
| `painting_end` | `{lost}` | trả tranh, đóng jumpscare, Toast "-15 giây" |
| `cam4_turn` | `{}` | CAM 4 mọi tượng quay đầu nhìn camera |
| `cam4_destroyed` | `{}` | Static_Effect, tiếng vỡ, No_Signal CAM 4 |
| `brain_lost` | `{cam:4}` | Toast "Mất não ruồi ở CAM 4" |
| `cam4_restored` | `{}` | CAM 4 reset tư thế, Toast |
| `roam_show` | `{cam, kind}` | hiện bóng tượng |
| `roam_lunge` | `{cam}` | Lunge bắt đầu: `sfx.scream?.()` hoặc `sfx.jumpscare()`, `fx.noise = 1` và giữ nhiễu cao suốt 1 giây Lunge |
| `roam_end` | `{cam, reason}` | ẩn tượng |
| `lost` (có sẵn) | `{night, reason}` | `reason==='painting'` → `be3`, đêm 3 khác → `be2`, đêm 1–2 → `be1` |

#### `feedState(cam)` cho renderer

```js
feedState(cam) {
  const a = this.anomalies.get(cam);
  const r = this.roam?.active;
  return {
    v: a ? anomalyVisibility(a.age) : 0,
    variant: a?.variant ?? null,
    stage: a?.stage ?? null, stageT: cam === 4 ? this.turnT : this.painting?.t,
    roam: r && r.cam === cam ? { kind: r.kind, t: r.t, approach: r.approach, lunging: r.lunging } : null,
    paintingGone: cam === 3 && this.painting ? this.painting.idx : null,
  };
}
```

Anomaly có `stage` giữ Visibility 1 (renderer dùng `stage ? 1 : v`) để không chập chờn trong hoạt cảnh.

### 2. main.js

- **Content_Warning_Screen** (Req 1.1–1.5): dùng `showScreen` với thêm một `<label><input type=checkbox id=chkFlash>` trong `#screenText`. Hiển thị trước `showMainMenu()`; không gọi `sfx.init()`, không render sét (mode `warning` không trong danh sách playing). Xác nhận → `settings.reducedFlash = chk.checked; showMainMenu()`. Nếu có `debugBoot` hash thì bỏ qua (giữ chế độ thử nhanh).
- **Settings_Menu** (Req 19.4, 18.6): modal DOM có `<input type=range min=0 max=100 value=70>` gọi `sfx.setVolume(v)` trong sự kiện `input` (tức thì, < 100 ms) và checkbox Reduced_Flash_Mode. Lưu trong biến `settings` của phiên (không lưu localStorage theo phạm vi).
- **Pause_Menu** (Req 20): phím `p` khi `game.status==='playing'`, mode thuộc room/rear/monitor, `!jumpscareActive()` (`game.painting || game.roam?.active?.lunging != null || endAnim`). Approach_Phase không tính là Jumpscare nên được tạm dừng; bộ đếm `approach` và `lunging` nằm trong `update` nên dừng theo (Req 20.1). `paused=true; game.paused=true; sfx.suspend()`; hiện 3 nút. Trong lúc paused, keydown chỉ xử lý `p` (và Esc để đóng Settings); click trên `#gl` bị bỏ qua. Tiếp tục: `paused=false; last=performance.now()` (tránh dt lớn), `sfx.resume()`. "Về màn hình chính": `game.abandonNight(); showMainMenu()`. `document.addEventListener('visibilitychange', ...)` gọi cùng hàm pause khi `document.hidden`.
- **Night_Intro_Screen** (Req 5.3): `fmtDur(cfg.duration)` → "5 phút", "3 phút", "2 phút 30 giây".
- **Watching**: `game.setWatching(mode==='monitor' ? activeCam : null)` sau mỗi `setMode`, `selectCam`, `enterMonitor`.
- **Painting_Woman**: khi `painting_start`, đóng modal, `setMode('rear')`, `room3d.showPainting(true)`; trong `PAINTING_EVENT` giây vẽ người phụ nữ (plane canvas xám) bước ra từ khung và phóng to về camera; `sfx.jumpscare()`. `painting_end`: `room3d.showPainting(false)`; trả về mode trước đó.
- **Reduced_Flash_Mode** (Req 18.6): hàm `flashScale = settings.reducedFlash ? 0.5 : 1` nhân vào `fx.flash`, `fx.red` và chớp trắng be2 (truyền qua `assets.reducedFlash`). Giới hạn ≤ 3 lần/giây: trong mode giảm, nhấp nháy Brain_Alert/đèn tuýp/chớp dùng tần số `Math.floor(t*3)` thay vì `t*6`, và sét có khoảng cách tối thiểu ≥ 0,34 giây (đã thỏa vì 14–40 s).
- **Report khi Roaming**: `false_report` emit kèm `{cam, roam: true}` để Toast giống False_Report thường.

### 3. Rendering (`src/world3d.js`)

Chữ ký mới: `render(v, t, active, state)`; `state` có thể thiếu (bản 2D / debug) → hành vi cũ.

- **Wax_Face_Style** `waxFaceCanvas(seed, kind)` với `kind ∈ {'cracked','ghost','inverted'}`: canvas 256×320 vẽ da trắng bệch, vết nứt (đường gấp khúc ngẫu nhiên theo `rng(seed)`), vết ố, hốc mắt thâm (radial gradient đen), tròng trắng dã, miệng há có răng, tóc đen dài; `inverted` xoay 180°. Vẽ sẵn ở thang xám (CCTV_Filter đằng nào cũng chuyển xám). Cache theo `(seed, kind)`. Dùng làm `map` của một plane hoặc của mặt trước đầu (`SphereGeometry` với `MeshBasicMaterial`) gắn vào `createMannequin().head`.
- **`createWaxFigure({age, sex, form})`**: dựng từ `createMannequin` với `tall` theo tuổi (trẻ em 0,6, người lớn 1, người già 0,95 + gù `torso.rotation.x`), `kind` theo giới (`lady`/`gent` của `dressVictorian`), mặt Wax_Face_Style. `form`: `half` ẩn chân và hạ `group.position.y` để nửa thân nhô sau bệ/băng ghế; `head` chỉ giữ đầu đặt trên sàn; `parts` tách tay/chân/đầu thành mesh rời đặt rải rác quanh `pos`.
- **CAM 1 – sân trước bảo tàng** (Req 9): dựng lại `createCam1` (giữ chữ ký và `render(v, t, active, state)`) theo ảnh tham chiếu CCTV đen trắng:
  - Camera góc cao đặt ở góc sân, nhìn chéo về mặt tiền bảo tàng tân cổ điển: khối nhà chính, 6–8 cột trụ, trán tường tam giác, 2 băng rôn dọc "NATIONAL MUSEUM" vẽ bằng canvas.
  - Bậc thang lên lối vào ở nửa phải khung hình.
  - Sàn đá ướt: `MeshStandardMaterial` roughness thấp (~0,15), metalness nhẹ (~0,2), texture gạch đá từ canvas, phản chiếu đèn.
  - Một cây lớn bên trái (thân trụ + tán gồm nhiều khối cầu), 1–2 cột đèn đường có `PointLight`, hàng rào cây thấp, bồn cây vuông, hàng rào sắt ở nửa trái khung hình.
  - Mưa: `LineSegments` rơi, cập nhật vị trí theo `t` và quay vòng khi chạm sàn.
  - 8 bụi cây/đoạn hàng rào cây (`CAM1_BUSHES = 8`) đặt tại vị trí cố định `CAM1_BUSH_SPOTS` khai báo trong world3d, đung đưa nhẹ theo `sin(t)`; vị trí được chọn để không vật thể nào che hoàn toàn bụi nào.
  - Cánh tay ma-nơ-canh gắn vào bụi `variant.bush` như cũ: `arm.position` = vị trí bụi + offset hướng về lối đi; tính một lần khi `variant` đổi.
  - Nhãn overlay Camera_Feed là "CAM 01 - OUTDOOR".
  - `roamFigure` của CAM 1 đứng giữa sân; đường tiến lại của Approach_Step hướng thẳng về camera.
- **CAM 2 – gallery** (Req 10): viết lại `createCam2` (giữ chữ ký): camera ngang tầm mắt (y 1,6) nhìn dọc hành lang dài 20 m; tường gạch đá (canvas `stoneCanvas`), trần vòm (`CylinderGeometry` nửa, mặt trong), 4 spotlight có chóp, 3–4 cửa gỗ hai bên (2 cửa khép hờ xoay 25° lộ hốc đen), tranh treo (dùng lại `faceCanvas`/khung), 2 tượng trên bệ, tủ gỗ, băng ghế, bồn đá (`CylinderGeometry` + `TorusGeometry`), bệ trưng bày ở giữa, sàn gạch xám, `fog` đậm dần theo khoảng cách. `CAM2_POSITIONS` (6–8 điểm `[x,z]` trên sàn, đã kiểm tra nằm trong frustum và không sau bệ). Một Wax_Figure dựng lại khi `variant` thay đổi (so sánh key), opacity/scale theo `v`.
- **CAM 3 – phòng tranh** (Req 11): viết lại `createCam3`: góc phòng nhìn chéo từ trần, `CAM3_PORTRAITS = 12` chân dung kích cỡ khác nhau trên hai tường (khung vàng: `MeshStandardMaterial` màu 0xb8902a + canvas hoa văn), ray đèn trên trần với 4 spotlight, băng ghế giữa phòng, sàn gạch hoa văn `roughness 0.2, metalness 0.3` để phản chiếu đèn, 2 tủ kính (box `transparent, opacity 0.25`) chứa búp bê nhỏ (mannequin `tall 0.3`). Mỗi chân dung là canvas riêng `portraitFigure(seed)` (người Victoria). Không thay đổi `CAM3_LAYOUT`, số 12 bức và cơ chế `swap`.
  - Độ rõ (Req 11.6): canvas chân dung 512×640 (thay cho canvas nhỏ trước đây); texture đặt `anisotropy = renderer.capabilities.getMaxAnisotropy()`, `minFilter = THREE.LinearMipmapLinearFilter`, `generateMipmaps = true`. Material chân dung dùng `emissive` trắng với `emissiveMap` = chính canvas đó, `emissiveIntensity ≈ 0.35`, để khuôn mặt, hai mắt và trang phục vẫn sáng rõ sau CCTV_Filter. Tăng cường độ spotlight chiếu tranh và tăng tương phản khung vàng (màu sáng hơn, hoa văn đậm hơn) để đường viền khung nổi trên tường.

  Anomaly:
  - `eyes` (Req 11.8): vẽ lại canvas chân dung `a` với mắt to, tròng trắng sáng và đồng tử đen (tương phản cao); đồng tử dịch theo `sin(t)` với biên độ ±30% độ rộng mắt, nhân với `v` để khi `v = 0` mắt ở vị trí đứng yên giống các bức khác; có thể chớp mắt định kỳ.
  - `body` (Req 11.7): ma-nơ-canh 3D thật (`createMannequin`, trọc đầu, da nhợt, không áo) nhô thân trên ra khỏi khung tranh `a` theo `ease(v)` (z dương). Cánh tay khớp nối vươn xuống dưới; tay, khuỷu và đầu chuyển động theo `sin(t)` với biên độ ≥ 0,3 rad để nhìn thấy được. Ẩn hoàn toàn khi `v = 0`. Trong lúc đó tranh `a` hiển thị nền trống phía sau (canvas nền không có nhân vật).
  - `swap`: đổi `position` của mesh `a` và `b`; trả về vị trí gốc khi `variant` thành null (Req 11.5).
  - `paintingGone`: ẩn chân dung đó (Req 14.1). Painting_Woman là chân dung nữ index cố định khi là `a` (tranh bị ảnh hưởng luôn hiển thị người phụ nữ khi sự kiện nổ ra: renderer dùng canvas người phụ nữ cho tranh `a` trong lúc `stage==='painting'`).
- **CAM 4** (Req 12, 15.1): giữ `createCam4`, lưu `home = statues.map(m => m.group.position.clone())` và `homeYaw`, `homeHead`. Mỗi render: reset tất cả về home rồi áp variant: `axe` → `poseAxe(ease(v))` (cũ); `swap` → đổi position hai tượng `a,b` khi `v > 0.5`; `move` → tượng `a` đặt tại `CAM4_SPOTS[spot]` (các điểm trống trong khung hình). `stage==='cam4turn'`: mọi tượng `head.lookAt(camera.position)` (với GLB đã thay thế: xoay `group.rotation.y` hướng camera); cuối pha thêm rung và nhiễu trắng (`stageT/CAM4_TURN`). Không đổi model.
- **Roaming_Scare** (Req 15.11–15.14, 15.27): `makeRoamFigure` tạo cho mỗi CAM 1/2/3/5 một `roamFigure` (Wax_Figure người lớn `form:'full'`, mặt `ghost`) ẩn sẵn, đặt ở điểm đứng xa định trước trong từng cảnh, quay mặt về camera. Khi `state.roam`:
  - `approach == null && lunging == null`: tượng đứng yên ở điểm xa.
  - `approach != null` (Approach_Phase): 4 Approach_Step tại `approach ∈ {0.35, 0.8, 1.25, 1.7}` giây. Mỗi bước, đèn cảnh tắt khoảng 0,12 giây (giảm `intensity` của đèn cảnh, hoặc phủ overlay đen trong `makeCctv`), rồi sáng lại với tượng ở điểm gần hơn. Vị trí là nội suy rời rạc từ điểm xa tới điểm cách ống kính ~1,2 m: sau bước k (k = 1..4) tượng ở tỉ lệ k/4 của đường đó. Bước cuối hoàn tất ở 1,82 giây, trước mốc 2 giây. Khi `approach` về `null` mà chưa lao, tượng về lại điểm xa (Req 15.14).
  - `lunging ∈ [0, 0.2]` (Lunge_Hit): nội suy từ điểm của bước cuối tới cách ống kính 0,15 m (`lerp` theo `lunging/0.2`).
  - `lunging ∈ [0.2, 1.0]` (Lunge_Hold): mặt Wax_Face_Style phủ 100% khung hình, rung nhẹ.
  - Reduced_Flash_Mode (Req 15.27): biên độ tắt đèn nhân 0,5 (đèn giảm còn một nửa thay vì tắt hẳn). 4 bước cách nhau 0,45 giây nên trong mọi khoảng 1 giây có tối đa 3 lần tắt/sáng, thỏa giới hạn ≤ 3 lần/giây.
- **Room** (Req 14.2): `room3d.showPainting(on, t)`: khung tranh + plane Painting_Woman (canvas xám, váy Victoria) treo trên tường sau lưng (z ≈ 2,7, cạnh cửa). Hoạt cảnh: `t∈[0,0.8]` tranh hiện, `[0.8,2.2]` người phụ nữ tách khỏi khung tiến về camera (scale tăng), `[2.2,3.0]` mặt phủ toàn màn hình. Material dùng `color` xám để khớp tông camera. Không sửa vật thể Room hiện có.

### 4. `src/endings.js`

Thêm `ENDINGS.be3 = { duration: 9, glitch: true, title: 'BAD ENDING 3', text: 'Một gương mặt mới cho bộ sưu tập.' }` và `drawBe3(ctx, t, assets)`:

| Thời gian | Nội dung |
|---|---|
| 0–3 s | Khung tranh vàng ở giữa, bàn tay xám vươn ra, góc nhìn rung, tối dần |
| 3–5 s | Khung tranh phóng to lấp màn hình (Minh bị kéo vào), nhiễu tăng |
| 5–5,6 s | Chớp trắng (×0,5 khi Reduced_Flash_Mode) |
| 5,6–9 s | Khung CCTV CAM 3 xám (dùng `overlay()` của feeds.js), bức chân dung mới vẽ Minh mặc đồ Victoria, mắt trắng dã; dòng chữ "Một gương mặt mới cho bộ sưu tập." |

`finishEnding` coi `be3` như bad ending với `retry = 3` (Req 17.8).

### 5. `src/audio.js`

```js
setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime((v/100), this.ctx.currentTime, 0.02); }
suspend() { this.ctx?.suspend(); }  resume() { this.ctx?.resume(); }
```

`init()` dùng `this.volume ?? 70` cho gain ban đầu; bọc trong `try/catch` (Req 1.8). Thêm `smash()` (tiếng vỡ camera) dùng `noise` + `tone`.

## Data Models

```js
// Anomaly
{ age: number, caught: boolean, seenAt: number|null,
  variant: Cam1Variant|Cam2Variant|Cam3Variant|Cam4Variant|{},
  stage: null|'painting'|'cam4turn' }

Cam1Variant = { bush: 0..7 }
Cam2Variant = { age: 'child'|'adult'|'old', sex: 'm'|'f', form: 'full'|'half'|'head'|'parts', pos: 0..CAM2_POSITIONS.length-1 }
Cam3Variant = { type: 'eyes'|'body'|'swap', a: 0..11, b: 0..11 }   // b ≠ a
Cam4Variant = { type: 'axe'|'swap'|'move', a: 1..7, b: 1..7, spot: 0..CAM4_SPOTS.length-1 } // b ≠ a

// Roaming
RoamActive  = { cam: 1|2|3|5, kind: 'main'|'extra', t: number, approach: number|null, lunging: number|null }
// approach: giây đã xem liên tục trong Approach_Phase (null khi không chạy); lunging: giây kể từ khi Lunge bắt đầu (null khi chưa lao)
RoamPending = { excluded: 1|2|3|5, retry: number }

// Cài đặt phiên (main.js)
settings = { volume: 0..100 (70), reducedFlash: boolean (false) }
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Các property dưới đây áp dụng cho Game_Logic (`game.js`), là phần thuần và rẻ để chạy hàng trăm lần. Generator chung: `fc.integer` cho seed của rng giả (`mulberry32`), Night `1..3`, và chuỗi thao tác ngẫu nhiên `[{op:'tick', dt∈(0,0.1]}, {op:'report', cam}, {op:'brain', cam}, {op:'view', cam}, {op:'watch', cam|null}]` (model-based).

### Property 1: Thời lượng, Quota và đồng hồ theo từng đêm

*For any* Night n ∈ {1,2,3} và mọi thời điểm `timeL
eft ∈ [0, duration]`, `startNight(n)` đặt `timeLeft = [300,180,150][n-1]` và `cfg.need = [2,4,6][n-1]`; `gameClockSecs(duration, timeLeft)` nằm trong `[0, 21600]`, không giảm khi `timeLeft` giảm, bằng 0 lúc bắt đầu và bằng 21600 khi `timeLeft = 0`.

**Validates: Requirements 5.1, 5.2, 5.7**

### Property 2: Công thức Visibility

*For any* `age ≥ 0`, `anomalyVisibility(age)` bằng hàm mảnh của Req 6.5 tính trên `c = age mod 6` và luôn nằm trong `[0, 1]`.

**Validates: Requirements 6.5**

### Property 3: Bất biến chiếm dụng camera

*For any* seed, Night và chuỗi thao tác, sau mỗi bước: số Anomaly ≤ 2; mọi Anomaly nằm trên camera thuộc `cfg.cams`; không Anomaly nào trên CAM 4 khi `cam4.destroyed`; camera có Roaming_Scare đang hiển thị không có Anomaly; có tối đa 1 Roaming_Scare hiển thị.

**Validates: Requirements 6.2, 6.4, 6.8, 6.9, 6.10, 15.4, 15.10, 15.18**

### Property 4: Biến thể hợp lệ và ổn định

*For any* seed và chuỗi thao tác, mỗi Anomaly mới có `variant` nằm trong miền của camera đó (bush 0..7; tuổi/giới/dạng/vị trí CAM 2 hợp lệ; loại CAM 3/CAM 4 hợp lệ với `b ≠ a`), và `variant` của một Anomaly không đổi từ lúc sinh tới lúc bị xóa.

**Validates: Requirements 9.2, 9.4, 10.3, 10.4, 11.3, 11.4, 12.2**

### Property 5: Báo cáo và tê liệt

*For any* trạng thái đang chơi không có Paralysis và camera đang hoạt động `cam`: `report(cam)` thành công (Reported_Count +1, Anomaly bị xóa) khi và chỉ khi `cam` có Anomaly chưa bị bắt với Visibility ≥ 0,5; ngược lại (kể cả khi `cam` có Roaming_Scare) Reported_Count giữ nguyên và Paralysis = 5. Khi Paralysis > 0, mọi `report` không đổi trạng thái.

**Validates: Requirements 7.1, 7.2, 7.3, 7.6**

### Property 6: Reported_Count khớp nguồn báo cáo

*For any* seed và chuỗi thao tác trong một Night, `reported` bằng số lần `report` trả `ok:true` cộng số sự kiện `brain` đã phát; Roaming_Scare (xuất hiện, kết thúc, bị báo cáo, lao vào) không làm đổi `reported` và không làm Night thua.

**Validates: Requirements 7.5, 15.19, 15.21**

### Property 7: Bất biến Brain_Charges

*For any* seed và chuỗi thao tác qua nhiều Night (gồm gắn/gỡ Fly_Brain, CAM4_Destroyed, thắng, thua, thử lại đêm và `abandonNight`), sau mỗi bước `brainLeft + armed.size + brainCaught + brainLostCam4 + brainLostNight === 5` và `0 ≤ brainLeft ≤ 5`; mỗi khi Night kết thúc (thắng/thua), bị thử lại hoặc bị bỏ, `armed.size === 0`, `brainLostNight` tăng đúng bằng số Fly_Brain đang gắn ngay trước đó và `brainLeft` không tăng.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.10, 8.12, 8.13**

### Property 8: Fly_Brain bỏ qua Roaming_Scare

*For any* trạng thái có Roaming_Scare trên camera `c` đang gắn Fly_Brain, sau bất kỳ số bước `update` nào trong lúc Roaming_Scare còn hiển thị và `c` không có Anomaly, `armed` vẫn chứa `c` và không có sự kiện `brain` cho `c`.

**Validates: Requirements 8.7**

### Property 9: Luật hạn chót Đêm 3

*For any* seed ở Đêm 3, nếu một Anomaly CAM 5 (hoặc CAM 3, CAM 4) không bị báo cáo và không bị bắt, thì đúng khi tuổi đạt 10 giây Night thua (CAM 5), đạt 20 giây sự kiện Painting_Woman bắt đầu (CAM 3), đạt 15 giây CAM 4 bắt đầu quay đầu (CAM 4); không luật nào kích hoạt trước các mốc đó. *For any* seed ở Đêm 1 hoặc 2, không luật nào tr
ong ba luật này kích hoạt (Anomaly hết hạn theo Lifetime 30 giây như cũ).

**Validates: Requirements 13.4, 14.1, 14.8, 15.1, 15.22**

### Property 10: Khoản trừ Painting_Woman và Bad_Ending_3

*For any* `timeLeft` trước khoản trừ `T > 0` và `reported < need`: sau khi sự kiện kết thúc, Paralysis = 5, Anomaly CAM 3 bị xóa, `reported` không đổi; nếu `T ≤ 15` thì `status='lost'`, `timeLeft=0`, `endReason='painting'`; nếu `T > 15` thì Night tiếp tục với `timeLeft = T − 15`, và lần thua do hết giờ sau đó có `endReason = null`.

**Validates: Requirements 14.4, 14.6, 14.7, 17.7**

### Property 11: Vòng đời CAM4_Destroyed

*For any* chuỗi bước `update` có tổng thời gian `s` sau khi CAM 4 bị phá (không có pause): nếu `s < 60` thì CAM 4 không hoạt động và `outage = 60 − s` (sai số dấu phẩy động); khi `s ≥ 60`, CAM 4 hoạt động lại, `roam === null` (không còn Roaming_Scare, Pending_Extra, lượt hoãn), và một Anomaly CAM 4 mới bị bỏ sót 15 giây lại phá CAM 4.

**Validates: Requirements 15.2, 15.3, 15.5, 15.6, 15.7**

### Property 12: Lịch Roaming_Scare

*For any* seed trong lúc CAM4_Destroyed: khoảng cách giữa hai lượt lên lịch liên tiếp nằm trong `[10, 20]`; mỗi lần xuất hiện nằm trên một camera thuộc {1,2,3,5} đang là Free_Camera tại lúc xuất hiện; lần xuất hiện không có Approach_Phase hay Lunge nào kết thúc khi `t` đạt 5 giây (trong sai số một bước `dt`), và mọi lần xuất hiện kéo dài dưới 5 + 2 + 1 = 8 giây (kéo dài quá 5 giây chỉ khi Approach_Phase hoặc Lunge đang chạy, xem Property 13); mỗi Roaming_Scare theo lịch có tối đa 2 lần xuất hiện; lần Extra chỉ tồn tại khi lần chính bị báo cáo và luôn ở camera khác Extra_Excluded_Camera; không có lần xuất hiện nào sau khi Extra bị báo cáo.

**Validates: Requirements 15.8, 15.9, 15.10, 15.15, 15.16, 15.17, 15.23, 15.24**

### Property 13: Approach_Phase và Lunge

*For any* chuỗi `setWatching`, `report` và `update` trong lúc một Roaming_Scare hiển thị trên camera `c`, với mô hình tham chiếu đếm thời gian liên tục `watching === c` (tính từ lần gần nhất `watching` chuyển sang `c`, hoặc từ lúc xuất hiện nếu đang xem `c`; về 0 khi `watching` rời `c`):
- `roam_lunge` phát đúng một lần khi và chỉ khi bộ đếm mô hình đạt 2 giây; rời camera trước 2 giây thì không lao và `approach === null`;
- sau `roam_lunge`, lần xuất hiện kết thúc với lý do `'lunge'` đúng 1,0 giây sau đó (trong sai số một bước `dt`), không tạo Extra, và mọi `report` trong 1,0 giây đó trả `busy` mà không đổi Paralysis, `reported` hay trạng thái Lunge;
- lần xuất hiện không bị kết thúc vì `t ≥ 5` khi Approach_Phase hoặc Lunge đang chạy;
- nếu `watching` rời `c` khi `t ≥ 5` và chưa lao, lần xuất hiện kết thúc ngay trong cùng `update` với lý do `'timeout'`.

**Validates: Requirements 15.12, 15.13, 15.14, 15.15, 15.25, 15.26**

### Property 14: Tạm dừng giữ nguyên trạng thái

*For any* trạng thái đang chơi, đặt `paused = true` và không gọi `update` trong khoảng bất kỳ, rồi tiếp tục: ảnh chụp trạng thái (`timeLeft`, tuổi Anomaly, Paralysis, `spawnTimer`, `cam4.outage`, `roam`, `painting`) bằng đúng ảnh chụp lúc dừng; trong lúc dừng `report` và `toggleBrain` không đổi trạng thái.

**Validates: Requirements 15.5, 20.1, 20.2, 20.3**

## Error Handling

| Tình huống | Xử lý |
|---|---|
| Không tạo được WebGL | Giữ nguyên thông báo tiếng Việt hiện có (Req 21.3) |
| `AudioContext` không có / bị chặn | `Sfx.init()` bọc `try/catch`; mọi hàm phát đã kiểm `if (!this.ctx) return` (Req 1.8, 19.5); `setVolume` chỉ lưu giá trị khi chưa có ctx |
| GLB/PNG thay thế lỗi | Giữ `tryLoadGlb`/`loadOverride` fallback hiện có (Req 21.4) |
| `rng()` trả đúng 1 | `pickIndex(n) = Math.min(n-1, Math.floor(rng()*n))` |
| Không có Free_Camera khi sinh / lên lịch / Extra | Hoãn 3 giây (Req 6.9, 15.9, 15.23), không ném lỗi |
| Pause trong Jumpscare | Phím P và `visibilitychange` bị bỏ qua khi `jumpscareActive()`; khi tab ẩn trong Jumpscare, `dt` vẫn bị kẹp 0,1 giây nên không nhảy giờ |
| Tab trở lại sau thời gian dài | `last = performance.now()` khi tiếp tục; `dt` kẹp 0,1 giây |
| Sự kiện chồng nhau (Painting_Woman đang phát khi CAM 5 tới 10 giây) | Thứ tự trong `update`: kiểm thua CAM 5 trước; `lost` hủy sự kiện đang phát (`painting = null`), main.js dừng hoạt cảnh tranh và vào ending |
| `report` trong Jumpscare (Painting_Woman hoặc đang lao) | Trả `{ok:false, reason:'busy'}`, không phạt |
| Hai luật Đêm 3 cùng khung | Mỗi Anomaly chỉ có một `stage`; xử lý theo thứ tự cam 5 → 3 → 4 |
| Debug hash `#night=...` | `debugBoot` bỏ qua Content_Warning_Screen; Anomaly debug được thêm `variant` qua `pickVariant` |

## Testing Strategy

### Công cụ

- Runner: `node --test tests/` (đã dùng `node:test` + `node:assert/strict`). Thêm vào `package.json`: `"test": "node --test tests/"`.
- PBT: **fast-check** (`npm i -D fast-check`), chạy trong `node:test` không cần cấu hình thêm. Mỗi property test dùng `fc.assert(fc.property(...), { numRuns: 100 })` (tối thiểu 100).
- Rng giả lập xác định: `mulberry32(seed)` trong `tests/helpers.mjs`, seed sinh bởi `fc.integer()`. Helper `run(g, secs, step)` có sẵn.
- Mỗi property test là **một** test, có comment tag:
  `// Feature: night-shift-horror, Property N: <tiêu đề property>`

### Property test (file `tests/game.props.test.mjs`)

Property 1–14 ở trên, mỗi property một test. Property 3, 6, 7 dùng model-based: sinh chuỗi thao tác `fc.array(fc.oneof(tick, report, brain, view, watch), {maxLength: 400})`, áp lên `Game` và kiểm bất biến sau mỗi bước. Property 11–13 ép trạng thái đầu bằng cách đặt sẵn Anomaly CAM 4 tuổi 15 ở Đêm 3 rồi chạy `update`.

### Test ví dụ (giữ `tests/game.test.mjs`, cập nhật)

- Test cũ "hết 5 phút mà chưa đủ" đổi sang `cfg.duration` từng đêm.
- CAM 5: Fly_Brain gắn trên CAM 5 bắt Anomaly trước 10 giây → không thua (Req 13.5).
- Painting: `timeLeft = 15` đúng biên → Bad_Ending_3; `timeLeft = 15.01` → tiếp tục; hết giờ thường ở Đêm 3 → `reason` null (Req 22.3).
- Fly_Brain mất khi Night kết thúc (Req 8.13): gắn 2 Fly_Brain rồi thắng Đêm 1 → `armed.size = 0`, `brainLostNight = 2`, `brainLeft = 3`; tương tự khi thua, khi `startNight` thử lại cùng đêm và khi `abandonNight()`; gọi `startNight` sau `win` không tính trùng.
- Thời lượng hoạt cảnh (Req 14.2, 15.2): Painting_Woman kết thúc đúng sau 3 giây và CAM 4 bị phá đúng 1,5 giây sau khi quay đầu; `timeLeft` giảm đúng 3 (và 1,5) giây trong lúc đó.
- CAM 4: phá với Fly_Brain gắn → `brain_lost`, `brainLostCam4 = 1`, `brainLeft` không tăng; 60 giây → khôi phục; pause 30 giây giữa chừng (không gọi `update`) → vẫn còn đúng 60 giây chơi.
- Roaming: báo cáo lần chính → đúng một Extra ở camera khác; báo cáo Extra → không còn lần nào; Extra chuyển Pending khi CAM 1, 2, 3, 5 trừ camera bị báo cáo đều có Anomaly, thử lại mỗi 3 giây; Pending bị hủy khi khôi phục; Roaming theo lịch hoãn 3 giây khi cả 4 camera có Anomaly.
- Approach_Phase và Lunge (Req 22.3): xem 1,9 giây, rời, xem lại 1,9 giây → chưa lao, `approach` về `null` khi rời; xem 2 giây liên tục → `roam_lunge`; lần xuất hiện kết thúc với lý do `'lunge'` sau đúng 1,0 giây; `report` trong lúc đó trả `busy`; xuất hiện xong xem từ `t = 4` → không bị cắt ở 5 giây, lao ở `t ≈ 6`; xem từ `t = 4` rồi rời ở `t = 5,5` → kết thúc `'timeout'` trong cùng `update`; tạm dừng giữa Approach_Phase không đổi `approach`.

### Kiểm thử thủ công / smoke (không PBT)

Các phần UI và hình ảnh không hợp với PBT: Content_Warning_Screen, Settings_Menu (âm lượng, Reduced_Flash_Mode), Pause_Menu, cảnh CAM 2/CAM 3 mới, mặt Wax_Face_Style, Painting_Woman trong Room, Bad_
Ending_3, FPS ≥ 30 (Req 21.1). Kiểm bằng debug hash có sẵn, mở rộng thêm tham số:

- `#night=3&scene=monitor&cam=2&anom=2&v2=old,f,parts,3` (ép biến thể CAM 2)
- `#night=3&cam4=destroyed&roam=1` (ép Roaming_Scare trên CAM 1; xem 2 giây để kiểm 4 Approach_Step, Lunge và Reduced_Flash_Mode)
- `#night=1&scene=monitor&cam=1` (kiểm cảnh CAM 1 mới, 8 bụi cây, nhãn "CAM 01 - OUTDOOR"); `#night=1&scene=monitor&cam=3&anom=3` (kiểm độ rõ chân dung, mắt và ma-nơ-canh)
- `#night=3&painting=1` (ép sự kiện Painting_Woman)
- `#end=be3&t=6`

Req 23 (Bug_Log) thuộc quy trình phát triển, không thuộc code game; được thực hiện bằng hook Kiro riêng ở pha tasks.


## Thay đổi sau chơi thử – đợt 2

Mục này bổ sung và thay thế các chỗ tương ứng ở trên cho Req 2.3, 4.11–4.19, 11.1–11.16, 18.1, 21.6–21.9. Khi có mâu thuẫn, mục này là bản hiện hành. Game_Logic chỉ đổi ở phần chọn biến thể CAM 3 (mục 3.7); xoay, zoom, độ nét và ảnh PNG đều nằm ở main.js và world3d.js.

### 1. Xoay và zoom camera (Req 2.3, 4.11–4.18)

#### Trạng thái trong main.js

```js
const PAN_STEP = 5, PAN_MAX = 25;          // độ
const view = { zoom: 1, pan: 0, panTarget: 0 };   // pan, panTarget tính bằng độ; dương = xoay sang phải
function resetView() { view.zoom = 1; view.pan = 0; view.panTarget = 0; }
```

Mỗi khung (trước khi vẽ feed): `view.pan += (view.panTarget - view.pan) * Math.min(1, dt * 12)`; khi `|panTarget - pan| < 0.05` thì gán bằng. Nội suy dùng `dt` thật nên dừng theo pause (khi paused không gọi bước này).

#### Phím ở Monitor_View (thay đoạn xử lý phím `mode === 'monitor'`, ~dòng 740–747)

| Phím | Điều kiện | Hành động |
|---|---|---|
| `a`, `arrowleft` | `activeCam === 3 && game.isActive(3)` | `panTarget = max(-25, panTarget - 5)` |
| `d`, `arrowright` | như trên | `panTarget = min(25, panTarget + 5)` |
| `a`, `d`, mũi tên | `activeCam !== 3` | bỏ qua, `pan` giữ 0 (Req 4.12) |
| `w` | `game.isActive(activeCam)` | `view.zoom = 2` |
| `s` | luôn | `view.zoom = 1` |

Ở Room_View/Rear_View giữ nguyên `camXTarget ±60` và `s` = quay đầu (Req 2.3). Ở Monitor_View phím `s` không còn gọi `btnTurn`. Zoom đổi tức thì (Req 4.13 "đặt bằng 2 lần"); kèm `fx.noise = max(fx.noise, 0.3)` để có cảm giác ống kính chỉnh.

#### Đưa về Default_View (Req 4.15)

`resetView()` được gọi ở:
- `selectCam(cam)` sau dòng `if (cam === activeCam && mode === 'monitor') return;` (chỉ khi thực sự đổi camera);
- `setMode(m)` khi mode cũ là `monitor` và `m !== 'monitor'` (gồm nút "Quay lại", Esc, ép Rear_View do Painting_Woman);
- handler "VÀO CA TRỰC" / `startNight` và `abandonNight`.

#### Áp zoom và pan lên camera 3D

Mỗi cảnh camera trong world3d (`createCam1/2/3/5`, `createCam4`) expose thêm:

```js
cam.camera               // THREE.PerspectiveCamera của cảnh
setView(zoom, panDeg)    // đặt fov và hướng; gọi updateProjectionMatrix()
resetView()              // về fov0, homeQuat; gọi updateProjectionMatrix()
```

Bên trong: lưu một lần lúc tạo `fov0 = camera.fov` và `homeQuat = camera.quaternion.clone()` (sau `lookAt`).
- `fov = zoom === 2 ? 2 * atan(tan(fov0/2) / 2) : fov0` (đổi độ↔radian). Với CAM 3 `fov0 = 60°` thì zoom 2 có `fov ≈ 32,2°`, chiều rộng vùng nhìn đúng bằng một nửa (Req glossary Camera_Zoom).
- Pan: `camera.quaternion = qYaw(-panDeg·π/180) * homeQuat`, với `qYaw` là quaternion quay quanh trục Y thế giới (nhân bên trái để xoay ngang, không làm nghiêng chân trời). Dấu âm vì `rotation.y` dương trong Three.js quay sang trái.

Game_Logic không đổi; `report`, Visibility, Approach_Phase, Lunge chỉ phụ thuộc `watching` (Req 4.17).

#### Lunge_Hold khi zoom/pan (Req 4.18)

`makeRoamFigure` tính kích thước plane Lunge_Hold một lần từ `camera.fov` lúc tạo (= `fov0`). Khi zoom 2 fov nhỏ hơn nên plane vẫn phủ kín, không cần tính lại. Để không lệch khi pan, plane Lunge_Hold là con của `camera` (`camera.add(plane)`, `scene.add(camera)` để con được vẽ), đặt `position = (0, 0, -d)`, nên plane xoay cùng camera ở mọi Pan_Angle. Thêm hệ số 1,05 vào kích thước để rung nhẹ không lộ mép.

#### Thứ tự vẽ trong một khung (Monitor_View)

1. Với mỗi camera `c ≠ activeCam` đến lượt cập nhật ô nhỏ: `cams3d[c].resetView()` rồi `render(...)` vào bộ CCTV nhỏ 384×216 (Default_View, Req 4.16).
2. Camera đang xem: vẽ ô nhỏ ở Default_View như bước 1, rồi `setView(view.zoom, activeCam === 3 ? view.pan : 0)`, vẽ vào bộ CCTV lớn của Main_Feed (mục 2), rồi `resetView()` ngay sau đó.
3. Màn hình CRT trong Room luôn dùng texture của bộ CCTV nhỏ (Default_View).

Mỗi lần `setView`/`resetView` đều gọi `camera.updateProjectionMatrix()` trước khi `renderer.render`. Vì camera luôn được trả về Default_View sau khi vẽ Main_Feed, mọi logic world3d dựa trên vị trí/hướng camera (ví dụ `head.lookAt(camera.position)` ở CAM 4, điểm lao của Roaming_Scare) chạy ở Default_View.

### 2. Độ nét Main_Feed (Req 4.10, 4.19, 18.1, 21.1, 21.6–21.9)

#### Hai bộ render target

- `makeCctv(renderer, scene, camera, W, H, opts)` thêm `opts.samples` (mặc định 0). Khi `renderer.capabilities.isWebGL2` thì `rtRaw = new WebGLRenderTarget(W, H, { samples })`; WebGL1 bỏ qua (Three r187 tự xử lý).
- Ô nhỏ: mỗi cảnh giữ bộ CCTV 384×216 hiện có (CAM 3 đổi từ 640×360 về 384×216 cho đồng nhất; Main_Feed không còn dùng texture này).
- Main_Feed: **một** bộ dùng chung `mainCctv` 1280×720, `samples: 4`, được tạo trong main.js bằng một hàm mới `makeMainCctv(renderer)` của world3d.js; mỗi khung gọi `mainCctv.render(cams3d[activeCam].scene, cams3d[activeCam].camera, overlayCanvas, v, darkness)`. Overlay chữ của Main_Feed vẽ ở 1280×720 (tỉ lệ font ×2,5 so với 512×288) để chữ nét.
- `mainFeedMat.map = mainCctv.texture` cố định; `selectCam`/`enterMonitor` không còn đổi `map` (chỉ đổi cảnh nguồn). No_Signal_Feed: khi camera không hoạt động, vẽ `noiseCanvas` vào overlay của `mainCctv` và bỏ qua cảnh 3D.

Chi phí mỗi khung ở Monitor_View: 1 cảnh ở 1280×720 + tối đa 1–2 ô nhỏ 384×216 (luân phiên). Ô nhỏ cập nhật luân phiên mỗi khung một camera, nên ở 60 fps mỗi ô được vẽ 12 lần/giây và ở 30 fps khoảng 6 lần/giây; để giữ ≥10 lần/giây (Req 4.10) ngay cả khi fps hạ, quy tắc là: mỗi khung vẽ `ceil(5 · 10 / fps_ước_lượng)` ô (1 ô khi ≥ 50 fps, 2 ô khi 25–50 fps), `fps_ước_lượng` là trung bình trượt 1 giây. Ở Room_View không vẽ `mainCctv`.

#### Renderer

`new THREE.WebGLRenderer({ canvas, antialias: true })` (Req 21.6). `setPixelRatio` giữ nguyên.

#### CRT_Effect giảm (Req 18.1, 21.8)

Shader hậu kỳ trong main.js thêm uniform `calm` (0 = như cũ, 1 = Monitor_View). Ở Monitor_View đặt `calm = 1`; Room_View/Rear_View `calm = 0`. Giảm khoảng 50% phần **nền**, phần tăng tạm thời theo `noise`/`shake` giữ nguyên:

| Thông số | Hiện tại | Monitor_View (`calm=1`) |
|---|---|---|
| Độ cong `curve`: `abs(uv.yx) / vec2(7.0, 5.0)` | 7, 5 | 10, 7 (độ cong ≈ 50%) |
| Lệch màu nền `ab = 0.0012 + 0.006*noise` | 0,0012 | 0,0006 (+0,006·noise giữ) |
| Nhiễu hạt nền `(n-0.5)*(0.05 + 0.5*noise)` | 0,05 | 0,025 (+0,5·noise giữ) |
| Rung dòng `* 0.012 * (shake + noise*0.8)` | không có nền | giữ nguyên (chỉ chạy khi có shake/noise) |
| Nhấp nháy độ sáng `0.97 + 0.03*sin(time*55)` | 0,03 | 0,015 |
| Scanline `0.86 + 0.14*...` | 0,14 | 0,10 (vẫn nhìn thấy) |
| Vignette | giữ | giữ |

Static_Effect khi đổi camera (`fx.noise = 1`) và khi Lunge vẫn ở cường độ tối đa (Req 21.8 vế cuối).

#### Sương mù và tương phản (Req 21.9)

- CAM 3: fog 7–17 → **10–24** (phòng sâu ~8 m nên gần như không còn sương trên tranh).
- CAM 1, CAM 2, CAM 5: tăng `near` và `far` của fog thêm 40% (CAM 2 vẫn giữ fog để đạt Req 10.2 "càng xa càng tối"; hành lang 20 m nên `far` mới vẫn < 20 m nếu cũ < 14 m).
- Shader CCTV trong `makeCctv`: `g = pow(clamp(g*1.5, 0, 1), 0.85) * (1 - dark)` đổi thành

  ```glsl
  g = clamp((g - 0.04) * 1.35, 0.0, 1.0);   // nâng điểm đen nhẹ, giảm hệ số khuếch đại 1,5 → 1,35
  g = pow(g, 0.9) * (1.0 - dark);           // gamma 0,85 → 0,9: vùng sáng ít bị bệt trắng
  // ra (g*.82, g, g*.86) như cũ
  ```

  Hệ số 1,5 cũ đẩy mọi điểm có độ sáng ≥ 0,67 thành trắng tuyệt đối, làm mất chi tiết mặt tranh dưới spotlight; 1,35 chỉ cắt từ 0,78. Giá trị cuối kiểm bằng chơi thử với debug hash `#night=1&scene=monitor&cam=3`.

#### Texture (Req 21.7)

Canvas tranh CAM 3 và mặt Wax_Face_Style (kể cả plane Lunge_Hold) có cạnh dài 512–1024 px. `anisotropy = min(8, renderer.capabilities.getMaxAnisotropy())`, `generateMipmaps = true`, `minFilter = LinearMipmapLinearFilter`. Mặt Lunge_Hold nâng từ 256×320 lên 512×640.

### 3. CAM 3 dùng Painting_Image (Req 11.1–11.16)

#### 3.1 Phân loại 12 bức

Scene_Painting: index **3, 9** (khung ngang, vốn là `group`) và **5, 11** (khung dọc 0,72×0,9 và 0,95×1,3, chia đều mỗi tường 2 bức). Còn lại 8 Figure_Painting. Đạt Req 11.1 (≥ 3 Scene_Painting, mỗi tường ≥ 4 bức).

| idx | Tường | Kích thước (m) | Oval | Kind cũ | `CAM3_KINDS` | Nội dung Painting_Image | Size gen |
|---|---|---|---|---|---|---|---|
| 0 | L | 1,25×1,85 | | woman | figure | fashion plate, quý bà váy phồng đứng toàn thân | 1024x1536 |
| 1 | L | 0,78×0,95 | | man | figure | chân dung ảnh cũ, quý ông ngồi, nửa thân | 1024x1536 |
| 2 | L | 0,60×0,76 | ✓ | woman | figure | chân dung ảnh cũ, thiếu nữ bán thân | 1024x1024 |
| 3 | L | 1,15×1,00 | | group | scene | phòng khách Victoria: lò sưởi, ghế bành, đồng hồ | 1536x1024 |
| 4 | L | 0,66×0,84 | ✓ | man | figure | ông già râu quai nón bán thân | 1024x1024 |
| 5 | L | 0,72×0,90 | | woman | scene | hành lang có cầu thang gỗ và cửa sổ | 1024x1536 |
| 6 | B | 0,70×0,90 | ✓ | woman | figure | quý bà đội mũ, bán thân | 1024x1024 |
| 7 | B | 0,72×0,90 | | man | figure | cậu bé mặc đồ thủy thủ, đứng | 1024x1536 |
| 8 | B | 1,20×1,70 | | man | figure | fashion plate, quý ông áo đuôi tôm đứng toàn thân | 1024x1536 |
| 9 | B | 1,00×0,80 | | group | scene | phong cảnh: vườn có hồ và đình nghỉ | 1536x1024 |
| 10 | B | 0,60×0,78 | ✓ | man | figure | quý ông đeo kính một mắt, bán thân | 1024x1024 |
| 11 | B | 0,95×1,30 | | woman | scene | phòng ăn: bàn dài, nến, cửa sổ rèm | 1024x1536 |

`CAM3_LAYOUT` giữ vị trí, kích thước, oval; chỉ đổi cột `kind` của 5 và 11 thành `'scene'`, của 3 và 9 từ `'group'` thành `'scene'`. Quy tắc size: tỉ lệ khung dọc rõ (h/w ≥ 1,2) → 1024x1536; ngang → 1536x1024; oval hoặc gần vuông → 1024x1024.

#### 3.2 Tên file và nguồn intruder

- Gốc: `public/assets/cam3_p00.png` … `cam3_p11.png` (12 ảnh).
- Pose_Image cho 8 Figure_Painting: `cam3_pNN_pose.png` với NN ∈ {00, 01, 02, 04, 06, 07, 08, 10} (8 ảnh, Req 11.10).
- Intruder cho 4 Scene_Painting: `cam3_pNN_intruder.png` = edit từ `cam3_pNN` thêm nhân vật của Figure_Painting nguồn cố định (4 ảnh). Đây là phương án đơn giản và chắc chắn: không cần cắt nền nhân vật, ánh sáng và phối cảnh khớp sẵn.

| Scene đích | Figure nguồn cố định | Mô tả nhân vật thêm vào |
|---|---|---|
| 3 (phòng khách) | 0 (quý bà váy phồng) | đứng cạnh lò sưởi, nhìn thẳng ra |
| 5 (cầu thang) | 7 (cậu bé thủy thủ) | đứng giữa cầu thang |
| 9 (vườn) | 8 (quý ông áo đuôi tôm) | đứng bên hồ, nhỏ, xa |
| 11 (phòng ăn) | 6 (quý bà đội mũ) | ngồi cuối bàn ăn |

```js
// game.js (world3d.js import lại)
export const CAM3_INTRUDER_SRC = { 3: 0, 5: 7, 9: 8, 11: 6 };   // scene → figure nguồn
```

Tổng: 12 + 8 + 4 = **24 ảnh**; dự trù tạo lại khoảng 4 ảnh lỗi → ~28 lần gọi API.

#### 3.3 Prompt (thêm vào `tools/prompts.json`)

Mỗi mục theo khuôn `{prompt, size, from?}` hiện có. Câu chung (ghép vào cuối mọi prompt gốc), gọi là `STYLE`:

> "Sharp, highly detailed, in focus, no blur, no motion blur. Strong tonal contrast that stays readable in grayscale. Flat front view of the canvas only, no frame, no wall, no text, no signature, no watermark."

Mẫu theo loại:

- **Figure kiểu fashion plate** (`cam3_p00`, `cam3_p08`): "A 19th-century Victorian fashion plate illustration, hand-colored engraving style. A full-length [lady in a wide crinoline gown / gentleman in a black tailcoat and top hat] standing in a simple drawing-room setting. Clearly drawn face with distinct eyes, nose and mouth looking at the viewer, both hands and both feet visible. " + STYLE
- **Figure kiểu chân dung ảnh cũ** (`cam3_p01`, `02`, `04`, `06`, `07`, `10`): "An antique Victorian portrait photograph, albumen print look, sepia tones. [mô tả nhân vật theo bảng 3.1], facing the camera, plain studio backdrop. Clearly visible eyes, nose, mouth and hands. " + STYLE. Oval (`02`, `04`, `06`, `10`): thêm "subject centered, head and shoulders fill the middle of a square image so it can be cropped to an oval".
- **Scene nội thất / phong cảnh** (`cam3_p03`, `05`, `09`, `11`): "A Victorian-era oil painting of [mô tả cảnh theo bảng 3.1], no people. Clear large shapes for the main objects. " + STYLE.
- **Pose** (`cam3_pNN_pose`, `from: "cam3_pNN"`): "Edit this image. Same image, only change the pose of the person: [raise the right hand to the chest / turn the head to the left / lift one arm]. Keep the same person, face, clothing, background, lighting, composition and canvas size exactly the same."
- **Intruder** (`cam3_pNN_intruder`, `from: "cam3_pNN"`): "Edit this image. Add one Victorian person into the scene: [mô tả nhân vật nguồn theo bảng 3.2], [vị trí], painted in the same style and lighting, looking at the viewer. Keep everything else exactly the same."

Lệnh tạo: `node tools/gen-image.mjs cam3_p00 high` (gốc trước, rồi pose/intruder vì `from` cần ảnh gốc đã có trong `public/assets`).

#### 3.4 Pipeline nạp và vẽ (world3d.js)

1. Mỗi bức giữ canvas hiện có (cạnh ngắn 512, cạnh dài ≥ 640, theo tỉ lệ khung) và texture với anisotropy/mipmap. Canvas `portraitFigure` giữ làm fallback (Req 11.14, 21.4); kích thước 512×640 cũ chỉ còn là fallback cho bức dọc.
2. Lúc tạo cảnh, nạp bất đồng bộ `cam3_pNN.png`, `_pose`, `_intruder` bằng `new Image()` (dùng lại cách của `loadOverride`). Nạp xong: lưu `img[idx] = {base, pose?, intruder?}`, xóa cache `paint`, vẽ lại.
3. `drawCover(ctx, img, W, H)`: fit cover (scale = max(W/iw, H/ih), căn giữa, cắt phần thừa); oval cắt bằng `ctx.ellipse` + `clip()` như hiện tại.
4. `paint(p, mode, look, blink)` giữ chữ ký và cache theo key; mode `n` vẽ `base`, các mode khác như mục 3.5. Nếu `base` chưa có/lỗi thì dùng nhánh `portraitFigure` cũ.

#### 3.5 Hiển thị từng loại Anomaly

| Loại | Bức | Cách vẽ |
|---|---|---|
| (a) `eyes` | `a` (figure) | Vẽ `base`, rồi với mỗi mắt trong `CAM3_EYES[a]`: lấy mẫu màu da trung bình trong vành khuyên bán kính 1,4r–2r quanh mắt (`getImageData` một lần lúc nạp, cache), tô đè hình tròn bán kính 1,1r màu đó để xóa mắt gốc, vẽ tròng trắng (r) và đồng tử đen (0,45r) dịch ngang `0,3·r·sin(t·2)·v` như `paintCam3Eyes`. Khi `v = 0` không vẽ đè (giữ `base` y nguyên, Req 11.8). Giới hạn trong vùng mắt (Req 11.11). |
| (b) `body` | `a` (figure) | Giữ hình nhân 3D (rig ma-nơ-canh) như hiện tại; tranh `a` vẽ `base` mờ 50% trên nền tối thay cho "nền trống". |
| (c) `swap` | `a`, `b` (bất kỳ) | Như cũ: đổi vị trí mesh, reset home mỗi khung. Hai bức khác kích thước nên khác biệt dễ thấy; chấp nhận. |
| (d) `pose` | `a` (figure) | Vẽ `base`, rồi `globalAlpha = round(v·8)/8`, vẽ `pose` (Req 11.12). Lượng tử 1/8 để cache `paint` có tối đa 9 khóa/bức. Không có `pose` → loại bức khỏi (d) ở renderer: vẽ fallback canvas `portraitFigure` với tay đổi góc (Req 11.14). |
| (e) `intrude` | `a` (scene đích), `b` (figure nguồn) | Vẽ `base` của `a`, rồi `globalAlpha = round(v·8)/8` vẽ `intruder` của `a`. Tranh `b` giữ nguyên có nhân vật (Req 11.13, chọn phương án mặc định). Không có `intruder` → fallback: vẽ chồng ảnh `base` của `b` thu nhỏ 35%, cắt bằng mặt nạ elip quanh nhân vật, ở góc dưới bên phải của `a`. |

Vì intruder của mỗi scene là ảnh cố định, nhân vật xuất hiện luôn là figure nguồn cố định `CAM3_INTRUDER_SRC[a]`; `variant.b` vì vậy được Game_Logic đặt bằng `CAM3_INTRUDER_SRC[a]` thay vì chọn ngẫu nhiên (mục 3.7). Req 11.4 chỉ yêu cầu "chọn ngẫu nhiên và giữ nguyên" bức bị ảnh hưởng; ngẫu nhiên nằm ở việc chọn scene đích `a`.

**Metadata mắt** (cho loại a):

```js
// world3d.js; tọa độ chuẩn hóa 0–1 theo canvas tranh sau fit cover, r theo cạnh ngắn
export const CAM3_EYES = {
  // 0: [{x:.47,y:.17,r:.012},{x:.53,y:.17,r:.012}], ...  đo thủ công sau khi tạo ảnh
};
```

Đo bằng cách mở ảnh trong trình xem có tọa độ, quy đổi theo cùng phép fit cover. Bức chưa có mục trong `CAM3_EYES` nhưng có ảnh: không cho vào loại (a) ở renderer bằng cách vẽ fallback `portraitFigure` (có `eyes` từ code) cho riêng bức đó trong lúc Anomaly (a) tồn tại. Cách này đổi cả bức nên dễ nhận ra hơn mức Req 11.11; vì vậy đo đủ 8 bức là bắt buộc trước khi xong task, fallback chỉ để không vỡ khi thiếu ảnh.

**Painting_Woman** (Req 14.1): khi `stage === 'painting'`, tranh `variant.a` hiển thị canvas Painting_Woman (người phụ nữ xám) bất kể `a` là figure hay scene và bất kể loại Anomaly, rồi biến mất khi `paintingGone === a` như cũ. Nếu `a` là scene (loại e), Painting_Woman vẫn dùng canvas người phụ nữ; phần khác biệt này chỉ xảy ra sau 20 giây bỏ sót nên chấp nhận được.

#### 3.6 Ánh sáng CAM 3 (Req 11.15)

- Bỏ `emissive`, `emissiveMap`, `emissiveIntensity` khỏi material tranh; dùng `MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0 })`.
- `CAM3_SPOT = 85` → **55** (4 spotlight, `penumbra` 0,6 để vệt sáng mềm).
- `AmbientLight 1.7` → **1.2**.
- `gildMat.emissive 0x3a2c0e` giữ (khung, không phải tranh), giảm `emissiveIntensity` còn 0,6 nếu khung bị lóa.
- Tiêu chí kiểm: ở Default_View không có vùng `g ≥ 0.98` sau CCTV_Filter rộng hơn ~2% diện tích bất kỳ bức nào (kiểm bằng mắt qua debug hash).

#### 3.7 Thay đổi game.js

```js
export const CAM3_KINDS = ['figure','figure','figure','scene','figure','scene',
                           'figure','figure','figure','scene','figure','scene'];
export const CAM3_FIGURES = [0,1,2,4,6,7,8,10];   // suy ra từ CAM3_KINDS
export const CAM3_SCENES  = [3,5,9,11];
export const CAM3_TYPES = ['eyes','body','swap','pose','intrude'];
export const CAM3_INTRUDER_SRC = { 3: 0, 5: 7, 9: 8, 11: 6 };
```

`pickVariant(3)`:

```js
const type = pick(CAM3_TYPES);                        // đều, mỗi loại 1/5
if (type === 'swap') { const [a, b] = this.pickPair(0, CAM3_PORTRAITS); return { type, a, b }; }
if (type === 'intrude') { const a = CAM3_SCENES[this.pickIndex(4)]; return { type, a, b: CAM3_INTRUDER_SRC[a] }; }
const a = CAM3_FIGURES[this.pickIndex(8)];            // eyes | body | pose
return { type, a, b: a };                             // b không dùng; đặt bằng a để kiểu nhất quán
```

"Bức bị ảnh hưởng chính" của mọi loại là `variant.a`; `painting.idx = variant.a` không đổi. Số lần gọi `rng()` cho cam 3 vẫn là 2 với mọi loại trừ `swap` (3 lần: type + pickPair). Test hiện có dựa trên chuỗi `rng` cố định của cam 3 cần chạy lại.

### 4. Cập nhật Correctness Properties và chỗ mâu thuẫn

**Property 4 (thay bản trên): Biến thể hợp lệ và ổn định**

*For any* seed và chuỗi thao tác, mỗi Anomaly mới có `variant` nằm trong miền của camera đó: CAM 1 `bush ∈ 0..7`; CAM 2 tuổi/giới/dạng/vị trí hợp lệ; CAM 3 `type ∈ CAM3_TYPES` và
- `eyes | body | pose`: `CAM3_KINDS[a] === 'figure'`;
- `swap`: `a, b ∈ 0..11`, `a ≠ b`;
- `intrude`: `CAM3_KINDS[a] === 'scene'`, `CAM3_KINDS[b] === 'figure'`, `b === CAM3_INTRUDER_SRC[a]`;

CAM 4 loại hợp lệ, `a, b ∈ 1..7`, `b ≠ a`; và `variant` của một Anomaly không đổi từ lúc sinh tới lúc bị xóa. Thêm điều kiện thống kê: qua 2000 lần sinh CAM 3, mỗi loại trong 5 loại xuất hiện ít nhất một lần (Req 11.3 "mỗi loại có xác suất lớn hơn 0").

**Validates: Requirements 9.2, 9.4, 10.3, 10.4, 11.3, 11.4, 12.2**

Không thêm property cho xoay/zoom, độ nét hay ảnh: các phần đó là render/UI, kiểm bằng smoke test (mục 5). Hàm thuần nhỏ `zoomFov(fov0, zoom)` và `clampPan(target, delta)` có test ví dụ: `zoomFov(60, 2) ≈ 32.2`, `tan(zoomFov(f,2)/2) = tan(f/2)/2`, `clampPan` giữ trong ±25 và bước 5.

**Sửa chỗ cũ mâu thuẫn trong tài liệu này:**

| Chỗ cũ | Bản hiện hành |
|---|---|
| "Thay đổi sau chơi thử" mục 3 và Rendering CAM 3: material chân dung `emissive` trắng, `emissiveIntensity ≈ 0.35`, tăng cường độ spotlight | Bỏ emissive, spotlight 55, ambient 1,2 (mục 3.6) |
| Bảng `pickVariant` và Data Models: `Cam3Variant = { type: 'eyes'\|'body'\|'swap', a, b }` | `Cam3Variant = { type: 'eyes'\|'body'\|'swap'\|'pose'\|'intrude', a: 0..11, b: 0..11 }` với ràng buộc theo Property 4 |
| Canvas chân dung 512×640 là ảnh chính | Painting_Image là ảnh chính; canvas `portraitFigure` (512×640 cho bức dọc) chỉ là fallback |
| `CAM3_LAYOUT ... giữ nguyên` | Giữ vị trí/kích thước; cột `kind` của 3, 5, 9, 11 thành `'scene'` |
| CAM 3 render target 640×360 cho Main_Feed | Ô nhỏ 384×216; Main_Feed qua `mainCctv` 1280×720 |
| Shader CCTV `g*1.5`, gamma 0,85; fog CAM 3 7–17 | Mục 2 |

### 5. Kiểm thử bổ sung

- `tests/prop-04-variants.test.mjs`: cập nhật theo Property 4 mới (một test fast-check, `numRuns: 100`, tag `// Feature: night-shift-horror, Property 4: Biến thể hợp lệ và ổn định`).
- Test ví dụ: `zoomFov`, `clampPan`; `pickVariant(3)` với `rng` ép từng loại cho ra `a` đúng nhóm.
- Smoke thủ công: `#night=1&scene=monitor&cam=3` (độ nét 12 bức, không lóa, A/D xoay ±25°, W/S zoom, đổi cam về Default_View), thêm tham số `&anom=3&v3=pose,4` / `v3=intrude,9` / `v3=eyes,2` để ép loại; `#night=3&cam4=destroyed&roam=3` rồi zoom 2 và pan 25° để kiểm Lunge_Hold phủ kín; đo fps qua `renderer.info` + overlay fps ở Monitor_View (≥ 30 trên GPU tích hợp); đổi tên tạm một PNG để kiểm fallback.

### 6. File sẽ sửa và rủi ro

**File:
**

| File | Thay đổi |
|---|---|
| `src/game.js` | `CAM3_KINDS`, `CAM3_FIGURES`, `CAM3_SCENES`, `CAM3_TYPES` 5 loại, `CAM3_INTRUDER_SRC`, `pickVariant(3)` |
| `src/main.js` | `view`, phím A/D/W/S ở Monitor_View, `resetView` ở `selectCam`/`setMode`/`startNight`, `mainCctv` và thứ tự vẽ, `antialias: true`, uniform `calm` trong CRT shader, luân phiên ô nhỏ theo fps |
| `src/world3d.js` | `makeCctv(... opts.samples)`, `makeMainCctv`, `setView/resetView` cho mọi cảnh, shader CCTV mới, fog, CAM 3: nạp PNG + fit cover, `CAM3_EYES`, loại pose/intrude, bỏ emissive, đèn; plane Lunge_Hold gắn vào camera, mặt 512×640 |
| `tools/prompts.json` | 24 mục `cam3_pNN`, `cam3_pNN_pose`, `cam3_pNN_intruder` |
| `tests/prop-04-variants.test.mjs` | Property 4 mới |
| `public/assets/cam3_*.png` | 24 ảnh mới (12 gốc, 8 pose, 4 intruder) |

**Rủi ro:**

- **Chi phí API**: ~28 lần gọi gpt-image ở `high` (24 ảnh + làm lại). Tạo ở `medium` trước để duyệt bố cục, chỉ tạo `high` cho ảnh đã chốt.
- **Tọa độ mắt**: phải đo thủ công cho 8 figure; sai lệch vài pixel làm vết tô da lộ rõ. Giảm rủi ro: chọn r hơi lớn (1,1r) và lấy mẫu màu da từng mắt; kiểm từng bức ở zoom 2.
- **Edit lệch bố cục**: model edit có thể dịch nhân vật, đổi mặt hoặc đổi nền ở pose/intruder, khiến (d)/(e) khác biệt quá lớn (vi phạm Req 11.11) hoặc lộ ngay khi v nhỏ. Kiểm bằng cách chồng hai ảnh 50%; nếu lệch thì tạo lại với prompt nhấn "keep exactly the same", hoặc loại bức khỏi (d) theo Req 11.14.
- **Hiệu năng**: Main_Feed 1280×720 MSAA 4 trên GPU tích hợp có thể làm rơi dưới 30 fps; phương án lùi là `samples: 2` hoặc 1120×630 (vẫn ≥ 960×540 theo Req 4.19).
- **Ảnh tông màu**: ảnh màu sepia sau CCTV_Filter có thể bệt; prompt đã yêu cầu tương phản đọc được ở thang xám, kiểm lại sau khi đổi hệ số shader.

Nếu chơi thử cho thấy cần thay đổi yêu cầu (ví dụ chọn phương án "Figure_Painting nguồn thành trống người" cho loại e, hoặc bỏ MSAA), cần quay lại cập nhật requirements.md trước.
