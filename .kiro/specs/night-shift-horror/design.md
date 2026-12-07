# Tài liệu Thiết kế: Ca Trực Đêm Kinh Hoàng (night-shift-horror)

## Overview

Thiết kế này mở rộng codebase hiện có tại `ai-game/game` (Vite 8 + Three.js 0.187, JavaScript ES module thuần). Kiến trúc hiện tại được giữ nguyên, chỉ bổ sung vào đúng file đang chịu trách nhiệm:

| File | Vai trò hiện tại | Thay đổi |
|---|---|---|
| `src/game.js` | Luật chơi thuần, `Game` nhận `rng`, phát sự kiện qua `emit` | Thời lượng từng đêm, `gameClockSecs()`, Free_Camera, dữ liệu biến thể Anomaly, luật Đêm 3 (CAM 5/CAM 3/CAM 4), bộ lập lịch Roaming_Scare, Approach_Phase và Lunge, Lost_Brain (mất Fly_Brain khi phá CAM 4 và khi Night kết thúc) |
| `src/main.js` | Luồng màn hình, input, vòng lặp, nối `game.emit` | Content_Warning_Screen, Settings_Menu, Pause_Menu, báo camera đang xem cho Game_Logic, cảnh Painting_Woman ở Rear_View (thay bằng §21 – đợt 12), Bad_Ending_3, chữ thời lượng đêm, Reduced_Flash_Mode |
| `src/world3d.js` | Cảnh 3D Room, CAM 1–5, `createMannequin`, `makeCctv` | Dựng lại CAM 1 (sân trước bảo tàng, 8 bụi cây), CAM 2 và CAM 3, biến thể tượng sáp, mặt Wax_Face_Style, CAM 4 đổi chỗ/dịch chuyển/quay đầu, Roaming_Scare, tranh Painting_Woman trong Room (thay bằng §21 – đợt 12) |
| `src/endings.js` | Vẽ canvas be1/be2/good | Thêm `be3` (9 giây), giảm chớp khi Reduced_Flash_Mode |
| `src/audio.js` | `Sfx` WebAudio | `setVolume(0..100)`, `suspend()/resume()` khi tạm dừng |
| `tests/game.test.mjs` | `node:test` | Thêm test ví dụ và property test bằng `fast-check` |

Không đổi: tạo hình Room và tượng cao ở CAM 5. Phòng và tượng CAM 4 làm lại theo mục "Thay đổi sau chơi thử – đợt 6". Bản 2.5D `?2d` chỉ cần không bị vỡ; tính năng hình ảnh mới chỉ làm cho bản 3D.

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

(thay bởi 13) Thời lượng đêm hiện hành trong `game.js` (dòng 3–9) là 300/270/300 giây, không phải 300/180/150 như khối trên; xem mục 13.2.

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
| `painting` | `null \| {t, cam3Index}` | Sự kiện Painting_Woman đang phát (thay bằng §21 – đợt 12) |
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
2. Nếu `painting` đang phát: `painting.t += dt`; Paralysis/timer vẫn chạy bình thường; khi `t ≥ PAINTING_EVENT` gọi `finishPainting()` (bước 9 dưới). Trong lúc phát, bỏ qua `report` (Jumpscare đang phát). (thay bằng §21 – đợt 12)
3. `timeLeft -= dt`, giảm `paralysis`.
4. Tăng tuổi Anomaly; với Đêm 3 và Anomaly `!caught && stage == null`:
   - CAM 5, `age ≥ 10`: `lose()` (thua, Bad_Ending_2).
   - CAM 3, `age ≥ 20`: `stage='painting'`, `painting = {t:0, idx: variant.a}`, emit `painting_start`. (thay bằng §21 – đợt 12)
   - CAM 4, `age ≥ 15`: `stage='cam4turn'`, `turnT = 0`, emit `cam4_turn`.
   Anomaly có `stage` không bị xóa vì Lifetime (Req 6.7 "trừ khi luật Đêm 3 xử lý trước"). Vì 10/15/20 < 30, luật Đêm 3 luôn đến trước.
5. CAM 4 `stage==='cam4turn'`: `turnT += dt`; khi `≥ CAM4_TURN` → `destroyCam4()`.
6. Xóa Anomaly hết hạn/đã xem (logic cũ).
7. Sinh Anomaly (logic cũ + Free_Camera + biến thể).
8. Fly_Brain bắt (logic cũ; thêm `brainCaught++`; camera có Roaming_Scare không có Anomaly nên tự bỏ qua).
9. Nếu `cam4.destroyed`: `cam4.outage -= dt`; ≤ 0 → `restoreCam4()`; ngược lại `tickRoam(dt)`.
10. `checkEnd()`.

`finishPainting()` (thay bằng §21 – đợt 12): `paralysis = 5`; xóa Anomaly CAM 3; `const before = timeLeft; timeLeft -= 15;` nếu `before > 0 && timeLeft <= 0 && reported < need` → `timeLeft = 0; endReason='painting'; lose()`; emit `painting_end`. `lost` emit kèm `{ night, reason: endReason }`.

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
| `painting_start` (thay bằng §21 – đợt 12) | `{idx}` | tranh biến mất ở CAM 3, xuất hiện sau lưng trong Room; ép quay Rear_View, phát jumpscare |
| `painting_end` (thay bằng §21 – đợt 12) | `{lost}` | trả tranh, đóng jumpscare, Toast "-15 giây" |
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
- **Painting_Woman** (thay bằng §21 – đợt 12): khi `painting_start`, đóng modal, `setMode('rear')`, `room3d.showPainting(true)`; trong `PAINTING_EVENT` giây vẽ người phụ nữ (plane canvas xám) bước ra từ khung và phóng to về camera; `sfx.jumpscare()`. `painting_end`: `room3d.showPainting(false)`; trả về mode trước đó.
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
- **CAM 2 – gallery** (Req 10): viết lại `createCam2` (giữ chữ ký): camera ngang tầm mắt (y 1,6) nhìn dọc hành lang dài 20 m; tường gạch đá (canvas `stoneCanvas`), trần vòm (`CylinderGeometry` nửa, mặt trong), 4 spotlight có chóp, 3–4 cửa gỗ hai bên (2 cửa khép hờ xoay 25° lộ hốc đen), tranh treo (dùng lại `faceCanvas`/khung), 2 Knight_Statue trên bệ (một cầm thương, một cầm rìu; chi tiết ở mục "Thay đổi sau chơi thử – đợt 3"), tủ gỗ, băng ghế, bồn đá (`CylinderGeometry` + `TorusGeometry`), bệ trưng bày ở giữa, sàn gạch xám, `fog` đậm dần theo khoảng cách. `CAM2_POSITIONS` (6–8 điểm `[x,z]` trên sàn, đã kiểm tra nằm trong frustum và không sau bệ). Một Wax_Figure dựng lại khi `variant` thay đổi (so sánh key), opacity/scale theo `v`.
- **CAM 3 – phòng tranh** (Req 11): viết lại `createCam3`: góc phòng nhìn chéo từ trần, `CAM3_PORTRAITS = 12` chân dung kích cỡ khác nhau trên hai tường (khung vàng: `MeshStandardMaterial` màu 0xb8902a + canvas hoa văn), ray đèn trên trần với 4 spotlight, băng ghế giữa phòng, sàn gạch hoa văn `roughness 0.2, metalness 0.3` để phản chiếu đèn, 2 tủ kính (box `transparent, opacity 0.25`) chứa búp bê nhỏ (mannequin `tall 0.3`). Mỗi chân dung là canvas riêng `portraitFigure(seed)` (người Victoria). Không thay đổi `CAM3_LAYOUT`, số 12 bức và cơ chế `swap`.
  - Độ rõ (Req 11.6): canvas chân dung 512×640 (thay cho canvas nhỏ trước đây); texture đặt `anisotropy = renderer.capabilities.getMaxAnisotropy()`, `minFilter = THREE.LinearMipmapLinearFilter`, `generateMipmaps = true`. Material chân dung dùng `emissive` trắng với `emissiveMap` = chính canvas đó, `emissiveIntensity ≈ 0.35`, để khuôn mặt, hai mắt và trang phục vẫn sáng rõ sau CCTV_Filter. Tăng cường độ spotlight chiếu tranh và tăng tương phản khung vàng (màu sáng hơn, hoa văn đậm hơn) để đường viền khung nổi trên tường.

  Anomaly:
  - `eyes` (Req 11.8): vẽ lại canvas chân dung `a` với mắt to, tròng trắng sáng và đồng tử đen (tương phản cao); đồng tử dịch theo `sin(t)` với biên độ ±30% độ rộng mắt, nhân với `v` để khi `v = 0` mắt ở vị trí đứng yên giống các bức khác; có thể chớp mắt định kỳ.
  - `body` (Req 11.7): ma-nơ-canh 3D thật (`createMannequin`, trọc đầu, da nhợt, không áo) nhô thân trên ra khỏi khung tranh `a` theo `ease(v)` (z dương). Cánh tay khớp nối vươn xuống dưới; tay, khuỷu và đầu chuyển động theo `sin(t)` với biên độ ≥ 0,3 rad để nhìn thấy được. Ẩn hoàn toàn khi `v = 0`. Trong lúc đó tranh `a` hiển thị nền trống phía sau (canvas nền không có nhân vật).
  - `swap`: đổi `position` của mesh `a` và `b`; trả về vị trí gốc khi `variant` thành null (Req 11.5).
  - `paintingGone`: ẩn chân dung đó (Req 14.1). Painting_Woman là chân dung nữ index cố định khi là `a` (tranh bị ảnh hưởng luôn hiển thị người phụ nữ khi sự kiện nổ ra: renderer dùng canvas người phụ nữ cho tranh `a` trong lúc `stage==='painting'`).
- **CAM 4** (Req 12, 15.1): giữ `createCam4`, lưu `home = statues.map(m => m.group.position.clone())` và `homeYaw`, `homeHead`. Mỗi render: reset tất cả về home rồi áp variant: `axe` → `poseAxe(ease(v))` (cũ); `swap` → đổi position hai tượng `a,b` khi `v > 0.5`; `move` → tượng `a` đặt tại `CAM4_SPOTS[spot]` (các điểm trống trong khung hình). `stage==='cam4turn'`: mọi tượng `head.lookAt(camera.position)` (với GLB đã thay thế: xoay `group.rotation.y` hướng camera); cuối pha thêm rung và nhiễu trắng (`stageT/CAM4_TURN`). Không đổi model (tạo hình tượng: xem đợt 6).
- **Roaming_Scare** (Req 15.11–15.14, 15.27): `makeRoamFigure` tạo cho mỗi CAM 1/2/3/5 một `roamFigure` (Wax_Figure người lớn `form:'full'`, mặt `ghost`) ẩn sẵn, đặt ở điểm đứng xa định trước trong từng cảnh, quay mặt về camera. Khi `state.roam`:
  - `approach == null && lunging == null`: tượng đứng yên ở điểm xa.
  - `approach != null` (Approach_Phase): 4 Approach_Step tại `approach ∈ {0.35, 0.8, 1.25, 1.7}` giây. Mỗi bước, đèn cảnh tắt khoảng 0,12 giây (giảm `intensity` của đèn cảnh, hoặc phủ overlay đen trong `makeCctv`), rồi sáng lại với tượng ở điểm gần hơn. Vị trí là nội suy rời rạc từ điểm xa tới điểm cách ống kính ~1,2 m: sau bước k (k = 1..4) tượng ở tỉ lệ k/4 của đường đó. Bước cuối hoàn tất ở 1,82 giây, trước mốc 2 giây. Khi `approach` về `null` mà chưa lao, tượng về lại điểm xa (Req 15.14).
  - `lunging ∈ [0, 0.2]` (Lunge_Hit): nội suy từ điểm của bước cuối tới cách ống kính 0,15 m (`lerp` theo `lunging/0.2`).
  - `lunging ∈ [0.2, 1.0]` (Lunge_Hold): mặt Wax_Face_Style phủ 100% khung hình, rung nhẹ.
  - Reduced_Flash_Mode (Req 15.27): biên độ tắt đèn nhân 0,5 (đèn giảm còn một nửa thay vì tắt hẳn). 4 bước cách nhau 0,45 giây nên trong mọi khoảng 1 giây có tối đa 3 lần tắt/sáng, thỏa giới hạn ≤ 3 lần/giây.
- **Room** (Req 14.2; thay bằng §21 – đợt 12): `room3d.showPainting(on, t)`: khung tranh + plane Painting_Woman (canvas xám, váy Victoria) treo trên tường sau lưng (z ≈ 2,7, cạnh cửa). Hoạt cảnh: `t∈[0,0.8]` tranh hiện, `[0.8,2.2]` người phụ nữ tách khỏi khung tiến về camera (scale tăng), `[2.2,3.0]` mặt phủ toàn màn hình. Material dùng `color` xám để khớp tông camera. Không sửa vật thể Room hiện có.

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
eft ∈ [0, duration]`, `startNight(n)` đặt `timeLeft = [300,180,150][n-1]` (thay bởi 13: `[300,270,300][n-1]`) và `cfg.need = [2,4,6][n-1]`; `gameClockSecs(duration, timeLeft)` nằm trong `[0, 21600]`, không giảm khi `timeLeft` giảm, bằng 0 lúc bắt đầu và bằng 21600 khi `timeLeft = 0`.

**Validates: Requirements 5.1, 5.2, 5.7**

### Property 2: Công thức Visibility

*For any* `age ≥ 0`, `anomalyVisibility(age)` bằng hàm mảnh của Req 6.5 tính trên `c = age mod 6` và luôn nằm trong `[0, 1]`.

**Validates: Requirements 6.5**

### Property 3: Bất biến chiếm dụng camera

*For any* seed, Night và chuỗi thao tác, sau mỗi bước: số Anomaly ≤ 2; mọi Anomaly nằm trên camera thuộc `cfg.cams`; không Anomaly nào trên CAM 4 khi `cam4.destroyed`; camera có Roaming_Scare đang hiển thị không có Anomaly; có tối đa 1 Roaming_Scare hiển thị.

**Validates: Requirements 6.2, 6.4, 6.8, 6.9, 6.10, 15.4, 15.10, 15.18**

### Property 4: Biến thể hợp lệ và ổn định

*For any* seed và chuỗi thao tác, mỗi Anomaly mới có `variant` nằm trong miền của camera đó (bush 0..7; tuổi/giới/dạng/vị trí CAM 2 hợp lệ; loại CAM 3/CAM 4 hợp lệ với `b ≠ a`; CAM 4 thêm `a, b ∉ {0, CAM4_FIXED}`), và `variant` của một Anomaly không đổi từ lúc sinh tới lúc bị xóa.

**Validates: Requirements 9.2, 9.4, 10.3, 10.4, 11.3, 11.4, 12.2**

### Property 5: Báo cáo và tê liệt

*For any* trạng thái đang chơi không có Paralysis và camera đang hoạt động `cam`: `report(cam)` thành công (Reported_Count +1, Anomaly bị xóa) khi và chỉ khi `cam` có Anomaly chưa bị bắt với Visibility ≥ 0,5; ngược lại (kể cả khi `cam` có Roaming_Scare) Reported_Count giữ nguyên và Paralysis = 5. Khi Paralysis > 0, mọi `report` không đổi trạng thái.

(thay bởi 13) Điều kiện báo cáo đúng hiện hành là `age ≥ REPORT_MIN_AGE` (0,5 giây, `isReportable` trong `game.js`), không còn là Visibility tức thời ≥ 0,5 (Req 7.1 cập nhật). Ngoài ra `report(1)` trong `cam1smash` trả `busy` (mục 15).

**Validates: Requirements 7.1, 7.2, 7.3, 7.6**

### Property 6: Reported_Count khớp nguồn báo cáo

*For any* seed và chuỗi thao tác trong một Night, `reported` bằng số lần `report` trả `ok:true` cộng số sự kiện `brain` đã phát; Roaming_Scare (xuất hiện, kết thúc, bị báo cáo, lao vào) không làm đổi `reported` và không làm Night thua.

**Validates: Requirements 7.5, 15.19, 15.21**

### Property 7: Bất biến Brain_Charges

*For any* seed và chuỗi thao tác qua nhiều Night (gồm bấm Brain_Button, kể cả bấm lại trên camera đang gắn Fly_Brain, CAM4_Destroyed, thắng, thua, thử lại đêm và `abandonNight`), sau mỗi bước `brainLeft + armed.size + brainCaught + brainLostCam4 + brainLostNight === 5` và `0 ≤ brainLeft ≤ 5`; mỗi khi Night kết thúc (thắng/thua), bị thử lại hoặc bị bỏ, `armed.size === 0`, `brainLostNight` tăng đúng bằng số Fly_Brain đang gắn ngay trước đó và `brainLeft` không tăng. Ngoài ra (đợt 5), *for any* trạng thái đang chơi, không tạm dừng, có camera đang hoạt động `cam` thuộc `armed`: `toggleBrain(cam)` trả `{ok:false, reason:'locked'}` và giữ nguyên `brainLeft`, `armed`, `alerts`; trong cả chuỗi thao tác, `brainLeft` không bao giờ tăng (không có đường hoàn lượt nào), và một camera chỉ rời `armed` khi Fly_Brain bắt Anomaly, CAM4_Destroyed hoặc Night kết thúc.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.10, 8.12, 8.13, 8.14**

### Property 8: Fly_Brain bỏ qua Roaming_Scare

*For any* trạng thái có Roaming_Scare trên camera `c` đang gắn Fly_Brain, sau bất kỳ số bước `update` nào trong lúc Roaming_Scare còn hiển thị và `c` không có Anomaly, `armed` vẫn chứa `c` và không có sự kiện `brain` cho `c`.

**Validates: Requirements 8.7**

### Property 9: Luật hạn chót Đêm 3 (mốc CAM 3 nay là bắt đầu Ghost_Visit, xem §21 – đợt 12)

*For any* seed ở Đêm 3, nếu một Anomaly CAM 5 (hoặc CAM 3, CAM 4) không bị báo cáo và không bị bắt, thì đúng khi tuổi đạt 10 giây Night thua (CAM 5), đạt 20 giây sự kiện Painting_Woman bắt đầu (CAM 3), đạt 15 giây CAM 4 bắt đầu quay đầu (CAM 4); không luật nào kích hoạt trước các mốc đó. *For any* seed ở Đêm 1 hoặc 2, không luật nào tr
ong ba luật này kích hoạt (Anomaly hết hạn theo Lifetime 30 giây như cũ).

**Validates: Requirements 13.4, 14.1, 14.8, 15.1, 15.22**

### Property 10: Khoản trừ Painting_Woman và Bad_Ending_3 (thay bằng §21 – đợt 12, Property 32 và 34)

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

### Property test (file `tests/game.props.test.mjs`) (thay bởi 13: mỗi property một file riêng `tests/prop-NN-*.test.mjs`)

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

CAM 4 loại hợp lệ, `a, b ∈ 1..7`, `a, b ∉ {0, CAM4_FIXED}` (tức `a, b ∈ CAM4_MOVABLE`, xem đợt 6), `b ≠ a`; và `variant` của một Anomaly không đổi từ lúc sinh tới lúc bị xóa. Thêm điều kiện thống kê: qua 2000 lần sinh CAM 3, mỗi loại trong 5 loại xuất hiện ít nhất một lần (Req 11.3 "mỗi loại có xác suất lớn hơn 0").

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

## Thay đổi sau chơi thử – đợt 3: Knight_Statue CAM 2

Mục này bổ sung cho Req 10.1 và 10.5–10.10 và thay thế mô tả "2 tượng trên bệ" ở mục CAM 2 phía trên. Chỉ sửa `createCam2` trong `src/world3d.js`. `src/game.js` (kể cả `CAM2_POSITIONS`), `src/main.js` và Game_Logic không đổi.

### 1. Hiện trạng

`createCam2` có hàm `statue(s, z, seed)`: bệ `box(0.56, 1.0, 0.56)` và nắp `box(0.66, 0.06, 0.66)` tại `x = s*(HW - 0.48)` (`HW = 2.2`, tức x = ±1,72), trên đó là `createMannequin({ tall: 0.72, tone: 0x9a9892 })` tạo dáng bằng `poseMannequin` (tham số lấy từ `rng(seed)`), `yaw = -s*(π/2 - 0.5)` để quay mặt ra lối đi và hơi về camera. Hai lời gọi: `statue(1, -2.2, 12)` (bên phải, gần camera) và `statue(-1, -9.0, 19)` (bên trái, xa hơn).

Ánh sáng hiện có: `AmbientLight(0x5c6660, 1.0)` và 4 spotlight ở `(0, 4.3, z)` với z ∈ {0,5; -4,5; -9,5; -14,5}, góc 0,62 rad, chiếu xuống `z - 1.2`. Góc từ trục đèn gần nhất tới vị trí mũ giáp (y ≈ 2,4 tại x = ±1,72) là khoảng 45–50° với cả hai bệ, lớn hơn nửa góc nón 35,5°, nên tượng hiện chỉ nhận ambient và ánh sáng tán xạ. Sau CCTV_Filter và fog, tượng xa (cách camera ≈ 11 m) dễ chìm. Vì vậy cần đèn riêng cho mỗi bệ (mục 4).

### 2. Quyết định

1. **Giữ nguyên bệ, vị trí và hướng.** Giữ hai khối bệ/nắp, `x = s*(HW - 0.48)`, z = -2,2 và -9,0 và `yaw = -s*(π/2 - 0.5)`. Thay phần tượng trên bệ bằng `createKnightStatue`. Bệ z = -2,2 (x = +1,72) cầm thương, bệ z = -9,0 (x = -1,72) cầm rìu (Req 10.6).
2. **Dựng từ `createMannequin` cộng khối giáp nguyên thủy** (Sphere/Cylinder/Box/Cone) thay vì nạp model ngoài. Cách này giữ đúng tỉ lệ và khớp của tượng sáp, không thêm asset, và dễ chỉnh bằng mắt.
3. **Vũ khí riêng cho CAM 2**, không dùng lại `makeAxe()` của CAM 4. `makeAxe` có cán nâu `0x4a3420` và lưỡi xanh xám, trái với Req 10.7 (toàn bộ tông xám không màu), và CAM 4 không được đổi. Hàm mới `makeKnightWeapon(kind, mats)` nằm cục bộ trong world3d.js, tham khảo tỉ lệ cán/lưỡi của `makeAxe` nhưng to hơn (rìu cán dài kiểu poleaxe).
4. **Vũ khí đặt trong hệ tọa độ thế giới (không xoay theo yaw của thân)** và dựng thẳng đứng, chân cán tựa lên nắp bệ. Tay tượng được tạo dáng để bàn tay nằm sát cán. Như vậy vị trí vũ khí không phụ thuộc vào chuỗi khớp tay, nên dễ kiểm giới hạn ở mục 5.
5. **Tĩnh hoàn toàn.** Tạo một lần khi dựng cảnh, không cập nhật trong `render`, không đọc `state`. Tư thế cố định (bỏ `rng(seed)` cho tượng) để tượng giống hệt nhau ở cả 3 Night (Req 10.9).
6. **Không đổi Game_Logic.** Knight_Statue không có trong `game.js`, không phải Anomaly hay Fake_Anomaly. Report trên CAM 2 khi không có Anomaly hợp lệ vẫn đi qua nhánh False_Report hiện có của `Game.report` (Req 7.2), nên không cần mã mới.

### 3. `
createKnightStatue` (Req 10.6, 10.7)

```js
// world3d.js, cục bộ (không export). Gốc group tại lòng bàn chân (y = 0), tự đặt vị trí.
function createKnightStatue({ weapon = 'spear', tall = 0.72 } = {})
  // → { group, body: m /* mannequin */, weaponGroup, hand: 'L'|'R' }
```

Vật liệu dùng chung (tạo một lần trong `createCam2`, truyền vào):

| Tên | Thông số | Dùng cho |
|---|---|---|
| `knightMat` | `MeshStandardMaterial({ color: 0xa3a19b, roughness: 0.5, metalness: 0.15, emissive: 0x161614 })` | Thân mannequin (`tone` 0xa3a19b), tabard, cán vũ khí |
| `armorMat` | `color: 0x8f8d87, roughness: 0.38, metalness: 0.3, emissive: 0x121211` | Mũ, giáp ngực, giáp vai, găng, ống chân, mũi thương, lưỡi rìu |
| `slitMat` | `MeshBasicMaterial({ color: 0x0a0a0a })` | Khe mắt trên tấm che mặt |

Cả ba đều không màu (R ≈ G ≈ B). `metalness` nhẹ và roughness ~0,4–0,5 tạo vệt sáng đọc được qua CCTV_Filter; `armorMat` tối hơn `knightMat` một bậc để viền giáp nổi trên thân. `emissive` rất nhỏ giữ tượng xa không chìm hẳn trong fog (Req 10.8). Sau khi tạo mannequin, gán `knightMat` cho mọi mesh dùng `mat` của nó (khớp `jmat` giữ nguyên để có đường nối tối).

Các mảnh giáp gắn vào nhóm khớp của mannequin để đi theo tư thế (`T = tall`):

| Mảnh | Hình | Gắn vào |
|---|---|---|
| Mũ giáp | `CylinderGeometry(0.128, 0.12, 0.17)` + nửa cầu `SphereGeometry(0.128, 14, 8, 0, 2π, 0, π/2)` ở đỉnh, bao quanh `skull` | `m.head` |
| Tấm che mặt + khe mắt | box mỏng phía trước mũ, khe `box(0.15, 0.016, 0.01)` `slitMat` ở ngang mắt (z ≈ +0,125) | `m.head` |
| Chỏm lông | 3–4 `SphereGeometry` kéo dài (scale y 2,5) xếp nối từ đỉnh ra sau, hoặc một `ConeGeometry` mảnh cong | `m.head` |
| Giáp ngực | `CylinderGeometry(0.205, 0.16, 0.5*T)` scale z 0,72, cộng một gờ dọc giữa (`box` mảnh) | `group`, tại y = 1,2T |
| Giáp vai | nửa cầu `SphereGeometry(0.085, …, 0, π/2)` scale (1,2; 0,8; 1,1) | `m.arms.L.sh`, `m.arms.R.sh` |
| Găng tay | `CylinderGeometry(0.05, 0.045, 0.1)` | `m.arms.*.hand` |
| Ống chân | `CylinderGeometry(0.072, 0.064, 0.4*T)` ở nửa dưới mỗi chân | nhóm `hip` (lấy qua `group.children`, hoặc trả thêm `legs` từ `createMannequin` mà không đổi hành vi cũ) |
| Tabard (tùy chọn) | `box(0.26, 0.42*T, 0.012)` trước hông, kéo xuống đùi | `group` |
| Khiên (tùy chọn, chỉ Knight_Statue cầm thương) | `CylinderGeometry(0.2, 0.2, 0.03)` hoặc box hình thoi, áp vào cẳng tay trái phía ngoài | `m.arms.L.el` |

Chiều cao Knight_Statue (gót tới đỉnh mũ, không tính chỏm lông) ≈ 1,58T + 0,24 ≈ 1,38 m với T = 0,72. Ký hiệu chiều cao này là `H_K` trong mục kế tiếp.

### 4. Vũ khí `makeKnightWeapon(kind, mats)` (Req 10.7)

Gốc group tại chân cán (y = 0), cán dọc trục +y.

- **Thương (`spear`)**: cán `CylinderGeometry(0.018, 0.022, L)` với `L = 1.75` (≥ `H_K` ≈ 1,38, Req 10.7), `knightMat`. Đầu cán là mũi nhọn `ConeGeometry(0.045, 0.24, 4)` (4 cạnh để có mặt sáng/tối rõ) `armorMat`, dưới mũi một vòng `TorusGeometry(0.03, 0.012)`. Tổng cao ≈ 2,0 m.
- **Rìu (`axe`)**, dạng rìu cán dài: cán `CylinderGeometry(0.02, 0.025, 1.45)`. Đầu cán gồm lưỡi rìu (khối `ExtrudeGeometry` từ `Shape` hình bán nguyệt, hoặc `box(0.3, 0.24, 0.03)` có cạnh cắt vát), đặt lệch một bên cán; mũi gai `ConeGeometry(0.03, 0.14, 4)` trên đỉnh và gai ngắn phía sau lưỡi, tất cả `armorMat`. Tỉ lệ cán:lưỡi tham khảo `makeAxe()` của CAM 4 nhưng không gọi hàm đó (khác màu, CAM 4 không đổi).

Đặt vũ khí:

1. Tạo tượng, gọi `poseMannequin` với tư thế cố định, đặt `group.position = (x, 1.06, z)` và `group.rotation.y = yaw`, rồi `group.updateMatrixWorld(true)`.
2. Tay cầm là tay ở phía camera sau khi xoay. Với `yaw = -s*(π/2 - 0.5)`, tay phải (`R`) của tượng bên phải (s = 1) và tay trái (`L`) của tượng bên trái (s = -1) quay về phía +z (camera). Do đó thương ở tay `R`, rìu ở tay `L`.
3. Tư thế tay cầm: vai đưa ra trước `shX ≈ -0.35`, khuỷu `≈ -1.0`, để bàn tay ở ngang ngực, hơi trước và cạnh thân. Tay còn lại buông xuôi (thương: tay trái mang khiên, hơi đưa ra trước; rìu: tay phải đặt trên chuôi kiếm/hông). Giá trị cuối chỉnh bằng mắt.
4. Lấy `hand.getWorldPosition(p)`, đặt vũ khí (con trực tiếp của `scene`, không xoay theo thân) tại `(p.x, 1.09, p.z)` rồi kẹp `x, z` vào trong mặt nắp bệ: `|x - xBệ| ≤ 0.3`, `|z - zBệ| ≤ 0.3`. Cán đứng thẳng, chân cán chạm nắp bệ.
5. Lưỡi rìu xòe theo trục x về phía tường (hướng `-s` ngược lối đi, tức x âm hơn với tượng trái), mặt phẳng lưỡi vuông góc trục z để mặt rộng quay về camera. Mũi thương không có hướng xòe.

### 5. Không lấn vào CAM2_POSITIONS và nằm trong khung hình (Req 10.5, 10.8, 10.10)

`CAM2_POSITIONS` (game.js, không đổi): `[-0.8,-3.2] [0.7,-3.8] [-0.6,-5] [0.9,-6.5] [-0.9,-8] [0.5,-9.5] [-0.4,-11.5] [0.6,-13]`. Mọi điểm có `|x| ≤ 0.9`.

- **Vùng chiếm chỗ của Knight_Statue**: bệ, tượng và vũ khí nằm trong `|x| ≥ HW - 0.48 - 0.33 = 1.39` (mép nắp bệ), riêng lưỡi rìu xòe về phía tường (`|x|` lớn hơn, vẫn `< HW = 2.2`). Không mảnh nào được vượt mặt trong của nắp bệ về phía lối đi.
- **Khoảng hở**: Wax_Figure dạng `full`/`half`/`head` có bán kính ngang ≤ ~0,35 m, nên mép xa nhất ở `|x| ≤ 1.25`, còn ≥ 0,14 m trước vùng Knight_Statue. Dạng `parts` rải bộ phận quanh điểm đặt; khi triển khai phải đọc bán kính rải trong `createWaxFigure(form:'parts')` và xác nhận `|x_điểm| + bán_kính_rải < 1.39` cho `[0.9,-6.5]` và `[-0.9,-8]` (hai điểm sát tường nhất). Nếu không đạt, thu bán kính rải ở phía tường cho hai điểm này trong world3d.js thay vì đổi `CAM2_POSITIONS` (Req 10.10).
- **Không che Wax_Figure**: camera ở `(0, 1.6, 2.2)`. Tia từ camera tới mọi điểm `CAM2_POSITIONS` cắt mặt z của từng bệ ở `|x| ≤ 0.55` (ví dụ tới `[0.7,-3.8]`: tại z = -2,2 thì x ≈ 0,51; tới `[-0.4,-11.5]`: tại z = -9,0 thì x ≈ -0,33), nằm xa vùng `|x| ≥ 1.39`. Vì vậy Knight_Statue và vũ khí không che Wax_Figure ở vị trí nào (Req 10.5). Điểm `[0.5,-9.5]` và `[-0.9,-8]` nằm gần bệ trái về z nhưng ở phía lối đi, nên chỉ có thể đứng trước tượng, không bị tượng che.
- **Trong khung hình ở Default_View**: FOV dọc 60°, tỉ lệ 16:9 → nửa góc ngang ≈ 45,7°. Bệ phải cách camera 4,4 m theo z: mép khung ngang ≈ ±4,5 m, mép trên ≈ y 3,9. Mũi thương ở y ≈ 3,05, x ≈ 1,6 nằm trong khung. Bệ trái cách 11,2 m nên còn dư nhiều. Vòm ở x = 1,6 cao ≈ 4,3 m, nên mũi thương không chạm trần.
- **Không bị vật khác che**: bệ phải (z = -2,2) nằm giữa tranh phải z = -0,6 và tủ phải z ∈ [-5,25; -3,95]; bệ trái (z = -9,0) nằm giữa băng ghế trái z ∈ [-7,8; -6,2] (cao 0,45 m, thấp hơn nắp bệ) và cửa trái z ∈ [-11,5; -10,5]. Không vật nào nằm giữa camera và mũ/giáp ngực/đầu vũ khí. Kiểm lại khi bật Roaming_Scare ở `[0.3, -4.5]`: hình đó có thể che một phần, nhưng chỉ tạm thời và không phải "vật thể cố định".

### 6. Ánh sáng (Req 10.8)

Spotlight trần hiện có không phủ hai bệ (mục 1), nên thêm cho mỗi bệ một spotlight nhỏ cố định:

```js
const kl = new THREE.SpotLight(0xe6ece2, 22, 5, 0.42, 0.6, 1.5);
kl.position.set(s * 1.0, 3.7, z + 0.9);          // dưới vòm, lệch về lối đi và về camera
kl.target.position.set(s * 1.72, 1.9, z);        // ngang giáp ngực
scene.add(kl, kl.target);
```

Đèn chiếu chéo từ trên-trước xuống, làm sáng mũ, giáp ngực và đầu vũ khí, để mặt sau tối tạo khối. Không thêm mesh chóp đèn (giữ trần gọn) và không đưa vào danh sách nhấp nháy `lights`, để tượng ổn định. Cường độ 22 là điểm bắt đầu; chỉnh sao cho sau CCTV_Filter mũ giáp không lóa (không có vùng `g ≥ 0.98` lớn) và tượng xa vẫn tách khỏi tường. Nếu fog CAM 2 vẫn làm tượng z = -9,0 quá tối, tăng `emissive` của `armorMat` lên 0x1c1c1a trước khi tăng đèn. Chi phí: thêm 2 SpotLight không bóng đổ, chấp nhận được với ngân sách fps của Req 21.1; nếu fps tụt, thay bằng `PointLight(…, 3)` đặt trước mặt tượng.

### 7. Ánh xạ yêu cầu

| Yêu cầu | Đáp ứng ở |
|---|---|
| 10.1 (2 tượng trên bệ là Knight_Statue) | mục 2.1, đoạn CAM 2 ở mục Rendering đã cập nhật |
| 10.5 (Wax_Figure không bị Knight_Statue/vũ khí che hoàn toàn) | mục 5 |
| 10.6 (đúng 2 bệ, mỗi bệ 1 tượng, một thương một rìu) | mục 2.1, 4 |
| 10.7 (mũ, giáp ngực, giáp vai; tông xám; thương ≥ chiều cao tượng, có mũi; rìu có cán và lưỡi) | mục 3, 4 |
| 10.8 (mũ, giáp ngực, đầu vũ khí trong khung, không bị che, không chìm tối) | mục 5, 6 |
| 10.9 (đồ trang trí cố định, không ảnh hưởng Game_Logic) | mục 2.5, 2.6 |
| 10.10 (giữ CAM2_POSITIONS, không xuyên) | mục 5 |

### 8. Kiểm thử

Không thêm property test. Thay đổi chỉ là hình ảnh tĩnh trong world3d.js, không có đầu vào biến thiên để định lượng "for all"; Req 10.9 được bảo đảm vì Game_Logic không đổi, và các test hiện có (`tests/*.test.mjs`, đặc biệt Property 4 và Property 5) phải tiếp tục pass không sửa (`npm test`).

Smoke thủ công bằng debug hash ở bản 3D:

- `#night=1&scene=monitor&cam=2`: CAM 2 không có Anomaly. Kiểm có đúng 2 Knight_Statue trên 2 bệ cũ, thương ở bệ phải gần camera, rìu ở bệ trái xa; thấy rõ mũ (khe mắt, chỏm lông), giáp ngực, giáp vai, mũi thương và lưỡi rìu sau CCTV_Filter; không lóa; không có vật che. Bấm Report ở đây phải ra False_Report.
- `#night=1&scene=monitor&cam=2&anom=2&v2=adult,m,full,N` với N = 0..7: Wax_Figure ở mọi vị trí không xuyên qua tượng hay vũ khí và không bị chúng che.
- Lặp với `v2=old,f,parts,3`, `v2=child,f,parts,4` (hai điểm sát tường nhất), `v2=adult,f,half,5`, `v2=adult,m,head,1` để phủ các dạng xuất hiện.
- `#night=2&scene=monitor&cam=2` và `#night=3&scene=monitor&cam=2`: tượng giống hệt Night 1 (Req 10.9).
- Đổi qua lại cam, thử zoom/xoay rồi quay về: ở Default_View tượng vẫn đúng như trên. Xem ô nhỏ CAM 2 và màn CRT trong Room để chắc tượng không phá bố cục ô nhỏ.
- Đo fps ở Monitor_View CAM 2 trước và sau thay đổi (Req 21.1).

### 9. File sẽ sửa và rủi ro

| File | Thay đổi |
|---|---|
| `src/world3d.js` | Trong `createCam2`: vật liệu `knightMat/armorMat/slitMat`, `createKnightStatue`, `makeKnightWeapon`, thay thân hàm `statue(s, z, kind)` (giữ bệ/nắp), 2 spotlight bệ; gọi `statue(1, -2.2, 'spear')` và `statue(-1, -9.0, 'axe')`. Nếu cần truy cập chân, `createMannequin` trả thêm `legs` (thêm thuộc tính, không đổi hành vi). |

Không sửa `src/game.js`, `src/main.js`, test, hay CAM 4.

Rủi ro:

- **Tay
 không chạm cán**: vũ khí đặt theo thế giới, bàn tay theo chuỗi khớp, nên có thể hở vài cm. Chỉnh tư thế tay hoặc dịch nhẹ vũ khí trong giới hạn mặt nắp bệ.
- **Giáp xuyên thân khi đổi tư thế**: các mảnh gắn vào khớp nên đi theo, nhưng giáp ngực gắn vào `group` có thể xuyên cánh tay khép sát; giữ vai mở `shZ ≥ 0.12`.
- **Lóa hoặc chìm**: `armorMat` có metalness dễ lóa dưới đèn bệ gần camera, còn tượng xa dễ chìm trong fog. Chỉnh riêng cường độ từng đèn bệ (gần thấp hơn, xa cao hơn).

Nếu chơi thử cho thấy cần đổi vị trí bệ hoặc cho phép vũ khí lấn vào lối đi, cần quay lại cập nhật requirements.md (Req 10.6, 10.10) trước.

## Thay đổi sau chơi thử – đợt 4: Sổ trực 8 trang và Dự án MẮT KÉP

Mục này bổ sung cho Req 3.2, 3.3 và 3.8–3.24, thay mảng `NOTEBOOK` 5 trang cố định trong `src/main.js` (~dòng 228). Khi có mâu thuẫn, mục này là bản hiện hành. `src/game.js` không đổi.

### 1. Quyết định

1. **Cả 8 trang đọc được ngay từ Đêm 1, không có cơ chế mở khóa** (Req 3.8). Lý do từ chơi thử: Đêm 2 và Đêm 3 quá ngắn để đọc, nên nếu trang 4–8 chỉ mở sau khi thắng thì người chơi gần như không đọc được. Bản thiết kế trước của mục này (trạng thái mở khóa `createNotebookState`, `UNLOCK_AFTER`, `onWin`, `firstPage`, `consumeToast`, `force`, Toast "Sổ trực có trang mới", debug `pages=`/`pagesnew=` và Property 15) bị bỏ hoàn toàn, kể cả các mục quyết định và sơ đồ mermaid liên quan.
2. **`src/notebook.js` là module dữ liệu thuần**, chỉ export hằng `NOTEBOOK_PAGES` (8 mục `{ n, s, t }`). Không có trạng thái, không đụng DOM, không import main.js. Tách khỏi main.js để `tests/notebook.test.mjs` import được trong Node mà không kéo theo Three.js và DOM.
3. **Nhịp chơi**: Đêm 1 dài 300 giây và Quota chỉ 2, nên người chơi có thời gian đọc sổ. Room và Monitor vẫn chạy trong lúc đọc (Req 3.7): Night_Timer chạy, Anomaly vẫn sinh và lớn dần. Đây là căng thẳng có chủ ý: đọc càng lâu càng dễ bỏ sót.
4. **Không có trạng thái sống qua nhiều Night.** `startGame`, nhánh `'won'`/`'lost'`, `enterNight`, "THỬ LẠI ĐÊM N", "SANG ĐÊM N+1" và Pause_Menu không gọi gì của notebook, nên tập trang luôn giống nhau ở mọi Night (Req 3.8).

### 2. Kiến trúc

```mermaid
flowchart LR
  NB["src/notebook.js<br/>NOTEBOOK_PAGES (8 trang)"]
  M["src/main.js"]
  UI["Zoom_Modal"]
  T["tests/notebook.test.mjs"]
  NB -- "import" --> M
  NB -- "import" --> T
  M -- "openModal('CUỐN SỔ TRỰC', NOTEBOOK_PAGES, true)" --> UI
```

### 3. `src/notebook.js`

```js
// Dữ liệu thuần: 8 trang sổ trực của Tuấn. Không có trạng thái (Req 3.8).
export const NOTEBOOK_PAGES = [ /* 8 mục { n, s, t }, xem mục 4 */ ];
```

`n` là số trang 1..8 theo thứ tự mảng (`NOTEBOOK_PAGES[i].n === i + 1`), `s` là chuỗi cssText, `t` là nội dung có `\n`.

### 4. Nội dung 8 trang (Req 3.2, 3.3, 3.10–3.24)

Giọng viết tay của Tuấn, ngôi thứ nhất. Các trang theo dòng thời gian 3 đêm trực của Tuấn (Req 3.20): trang 1–3 viết trong Đêm 1, trang 4–5 trong Đêm 2, trang 6–8 trong Đêm 3. Mỗi trang bắt đầu bằng dòng tiêu đề riêng "Đêm N – HH:MM" thay cho "Ngày X" cũ (Req 3.21). Trang 8 là trang cuối Tuấn viết, trước khi mất tích ở đêm cuối (Req 3.23). Nét chữ nghiêng và giãn dần: `|rotate|` và `letter-spacing` không giảm theo số trang (Req 3.2). Trang 1–3 giữ style của trang 1–3 cũ, trang 8 giữ style của trang cuối cũ. Trong bảng, `<br>` biểu thị dấu xuống dòng `\n` trong chuỗi `t`.

| n | Style `s` | Nội dung `t` |
|---|---|---|
| 1 | `font-size:1em` | Đêm 1 – 00:40<br>Lương ca đêm gấp ba lần ca ngày. Bảo tàng vắng tanh, tôi thích thế.<br>Trong ngăn kéo bàn có mấy mẩu giấy cháy dở, nhật ký của những người bảo vệ trước tôi. Đọc được vài dòng: tòa nhà này trước kia là Viện Nghiên cứu Thần kinh.<br>Sao lại đốt? Có lẽ ai đi được thì đốt sổ trước khi đi.<br>Sếp dặn: thấy gì lạ thì báo cáo ngay qua hệ thống. |
| 2 | `font-size:1em;transform:rotate(-0.6deg)` | Đêm 1 – 02:15<br>Có một cánh tay trắng thò ra từ bụi cây ngoài cổng. Đèn ở cổng cứ nhấp nháy.<br>Tôi báo cáo. Họ bảo tôi hoa mắt. |
| 3 | `font-size:1.05em;transform:rotate(1.2deg);letter-spacing:1px` | Đêm 1 – 04:30<br>Anh kỹ thuật viên nói não ruồi trong hệ thống là não ruồi thật.<br>Người ta chép lại từng nơ-ron, khoảng 140.000 cái, rồi cho máy tính chạy.<br>Anh ấy cười. Tôi thì không. |
| 4 | `font-size:1.08em;transform:rotate(-1.5deg);letter-spacing:1.5px` | Đêm 2 – 01:10<br>Dưới tầng hầm có tủ hồ sơ khóa hỏng. Bìa ghi: DỰ ÁN MẮT KÉP.<br>Họ cấy bản sao não ruồi vào người để làm "người gác cổng": không ngủ, không sợ, không bỏ sót một chuyển động nào.<br>Họ muốn tạo ra cái gì? Một giống người mới? Hay robot bằng thịt? |
| 5 | `font-size:1.15em;transform:rotate(-2deg);letter-spacing:2px` | Đêm 2 – 03:50<br>Hồ sơ đối tượng số 9. Da cứng lại, bóng như sáp.<br>Ảnh kẹp kèm là pho tượng cầm rìu ở phòng tượng sáp. Là người đó. Vẫn là người đó.<br>Hãy quan sát thật kỹ. CHÚNG ĐANG THEO DÕI BẠN. |
| 6 | `font-size:1.2em;transform:rotate(2.3deg);letter-spacing:2.3px` | Đêm 3 – 01:30<br>Người trong tranh ở phòng tranh đang cố nói. Môi họ mấp máy, không ra tiếng.<br>Tôi nghĩ tôi hiểu rồi. Họ là oan hồn, chết trong uất ức, nghẹn ngào, nên cứ muốn nói mà không nói được.<br>Các cụ bảo người chết oan phải tìm người thế chân thì mới được đầu thai.<br>Nhưng họ là oán linh, không bao giờ rời được bảo tàng này. Ai bị kéo vào cũng chỉ thành thêm một bức tranh. |
| 7 | `font-size:1.25em;transform:rotate(-2.6deg);letter-spacing:2.6px` | Đêm 3 – 03:20<br>5 lượt não ruồi là 5 bản não ruồi cuối cùng của dự án.<br>Mỗi lần bấm nút đỏ, một bản thức dậy và học cách tôi nhìn.<br>Bật lên rồi thì không tắt được nữa. Dự án chưa xong.<br>Viện không thuê bảo vệ. Viện tuyển đối tượng. Ai trực đủ 3 đêm thì được trả tiền rồi đi.<br>Đi đâu? |
| 8 | `font-size:1.3em;transform:rotate(3deg);letter-spacing:3px;font-weight:bold` | Đêm 3 – 05:10<br>đừng báo cáo bậy. hệ thống sẽ tê liệt.<br>và chúng biết lúc mày không nhìn được.<br>đêm thứ ba, còn có camera thứ năm.<br>phía sau mày |

Kiểm nội dung theo tiêu chí:
- Dòng đầu của mọi trang là tiêu đề "Đêm N – HH:MM" (dấu gạch giữa là en dash `–`), khớp `/^Đêm [123] – \d\d:\d\d/` (Req 3.21). Trang 1–3 thuộc Đêm 1, trang 4–5 thuộc Đêm 2, trang 6–8 thuộc Đêm 3 (Req 3.20). Giờ nằm trong 00:00–06:00 và tăng nghiêm ngặt trong cùng một đêm: 00:40 < 02:15 < 04:30; 01:10 < 03:50; 01:30 < 03:20 < 05:10 (Req 3.22). Bảng chỉ có 8 trang, trang 8 là trang có giờ muộn nhất của Đêm 3 (Req 3.23).
- Tiêu đề là một dòng riêng đứng trước phần thân. Phần thân trang 8 (mọi thứ sau `<br>` đầu tiên) giữ nguyên văn trang cuối cũ, không đổi chữ hoa, dấu chấm hay xuống dòng (Req 3.17).
- Trang 1 chứa "gấp ba", "cháy", "ngăn kéo" và "Viện Nghiên cứu Thần kinh" (Burnt_Notes trong ngăn kéo, Req 3.10), không còn "bác bảo vệ cũ". Câu "Có lẽ ai đi được thì đốt sổ trước khi đi." chỉ là phỏng đoán ("Có lẽ"); không trang nào xác nhận điều này (Req 3.24).
- Trang 2 kể cánh tay ở bụi cây ngoài cổng và "hoa mắt" (Req 3.11); trang 3 kể kỹ thuật viên và não ruồi thật chép từng nơ-ron (Req 3.12); trang 4 có "DỰ ÁN MẮT KÉP" (Req 3.13); trang 5 có hồ sơ đối tượng số 9, da sáp và tượng cầm rìu (Req 3.14).
- Trang 6 nói về oan hồn, oán linh, "thế chân" và "đầu thai" (Req 3.15) nhưng không nhắc "5 bản", "cuối cùng", "3 đêm" hay "được đi" (Req 3.18). Trang 6 không tiết lộ nội dung trang 7.
- Trang 7 có "5 bản não ruồi cuối cùng", "3 đêm" và câu "Bật lên rồi thì không tắt được nữa. Dự án chưa xong." (Req 3.16), khớp luật mới ở mục "đợt 5".
- Câu "CHÚNG ĐANG THEO DÕI BẠN" chuyển từ trang 4 cũ sang trang 5 (Req 3.3).
- Trang 1–3 không nhắc "5 bản", "cuối cùng", "3 đêm" hay "được đi" (Req 3.18).
- Câu hỏi về bản chất đối tượng ("giống người mới", "robot bằng thịt") chỉ có ở trang 4 và không có câu trả lời ở trang nào (Req 3.19). Trang 7 kết bằng câu hỏi "Đi đâu?" để không trả lời thay.
- `|rotate|`: 0; 0,6; 1,2; 1,5; 2; 2,3; 2,6; 3 (độ). `letter-spacing`: 0; 0; 1; 1,5; 2; 2,3; 2,6; 3 (px). Cả hai dãy không giảm, và trang 8 nghiêng gấp 5 lần trang 2, giãn 3 px so với 0 px của trang 1 (Req 3.2). Dấu xoay đổi chiều giữa các trang chỉ để chữ trông lệch, phép so sánh dùng giá trị tuyệt đối.

### 5. Nối vào `src/main.js`

| Chỗ | Thay đổi |
|---|---|
| import | `import { NOTEBOOK_PAGES } from './notebook.js';` Xóa mảng `NOTEBOOK`. |
| hotspot `notebook` | `openModal('CUỐN SỔ TRỰC', NOTEBOOK_PAGES, true)`. `openModal` hiện có đặt `modalIdx = 0`, nên sổ luôn mở ở trang 1 (Req 3.2). Không cần thêm tham số `start`. |
| `#mPrev` / `#mNext` | giữ phép wrap modulo hiện có trên mảng 8 phần tử: trang sau của trang 8 là trang 1, trang trước của trang 1 là trang 8 (Req 3.9). `#mPage` hiện `${n}/8`. |
| `startGame`, nhánh `'won'`/`'lost'`, `enterNight`, `beginNight` | không đổi (Req 3.8). |

Zoom_Modal không tạm dừng Game_Logic (Req 3.7); hành vi này đã có và giữ nguyên.

### 6. Data model

```js
// NotebookPage
{ n: 1..8, s: string /* cssText */, t: string /* có \n */ }
```

### 7. Correctness Properties

Không có property mới cho phần này. `NOTEBOOK_PAGES` là dữ liệu hằng, không có trạng thái hay đầu vào biến thiên để sinh ngẫu nhiên, nên test ví dụ trên chính dữ liệu đó là đủ. Điều hướng 8↔1 dùng phép modulo có sẵn trong main.js và được kiểm bằng smoke test.

### 8. Error Handling

| Tình huống | Xử lý |
|---|---|
| Notebook đang mở khi Painting_Woman bắt đầu | `closeModal()` hiện có; lần mở sau lại bắt đầu ở trang 1 |
| Anomaly lớn dần trong lúc đọc sổ | Chủ ý (Req 3.7); không cảnh báo thêm |

### 9. Testing

`tests/notebook.test.mjs` (test ví dụ, `node:test`, không PBT):
- Độ dài: `NOTEBOOK_PAGES.length === 8` và `NOTEBOOK_PAGES[i].n === i + 1`.
- Nội dung: trang 1 chứa "gấp ba", "cháy", "ngăn kéo", "Viện Nghiên cứu Thần kinh" và "đốt sổ", không chứa "bác bảo vệ cũ" (Req 3.10, 3.24); trang 2 chứa "bụi cây" và "hoa mắt" (Req 3.11); trang 3 chứa "kỹ thuật viên" và "nơ-ron" (Req 3.12); trang 4 chứa "DỰ ÁN MẮT KÉP", "giống người mới" và "robot bằng thịt" (Req 3.13, 3.19); trang 5 chứa "CHÚNG ĐANG THEO DÕI BẠN", "đối tượng số 9" và "rìu" (Req 3.3, 3.14); trang 6 chứa "thế chân" và "đầu thai" (Req 3.15); trang 7 chứa "5 bản não ruồi cuối cùng", "3 đêm" và "không tắt được" (Req 3.16); phần thân trang 8 (sau dòng tiêu đề) bằng nguyên văn trang cuối cũ (Req 3.17); trang 1, 2, 3 và 6 không chứa "5 bản", "cuối cùng", "3 đêm", "được đi" (Req 3.18); không trang nào trả lời câu hỏi ở trang 4 (Req 3.19).
- Tiêu đề (Req 3.20–3.23): dòng đầu mỗi trang (tách theo `\n`) khớp `/^Đêm [123] – \d\d:\d\d/`; N bằng 1 cho trang 1–3, 2 cho trang 4–5, 3 cho trang 6–8; HH:MM trong 00:00–06:00; trong cùng N, giờ (đổi ra phút) tăng nghiêm ngặt theo số trang; trang 8 có giờ muộn nhất của Đêm 3.
- Style (Req 3.2): parse `rotate(...)` và `letter-spacing` của 8 trang (thiếu thì là 0), `|rotate|` và spacing không giảm, trang 8 lớn hơn trang 1.

Smoke thủ công: `#night=1` mở sổ → trang 1, `1/8`; bấm trang sau 8 lần → về trang 1; ở trang 1 bấm trang trước → trang 8; `#night=3` mở sổ → vẫn đủ 8 trang, bắt đầu ở trang 1; đặt trang 1 cạnh trang 8 để so nét chữ.

Tài liệu: thêm mục ngắn "Dự án MẮT KÉP" vào `ai-game/narrative/story.md` (chỉ là tài liệu, không ảnh hưởng code).

### 10. Ánh xạ yêu cầu

| Yêu cầu | Đáp ứng ở |
|---|---|
| 3.2 | mục 4 (style), mục 5 (`openModal` mở ở chỉ số 0); test style, smoke |
| 3.3, 3.10–3.17 | mục 4; test nội dung |
| 3.7 | mục 1.3, mục 5 (hành vi có sẵn) |
| 3.8 | mục 1.1, 1.4, 3, 5; test độ dài, smoke |
| 3.9 | mục 5 điều hướng modulo; smoke |
| 3.18, 3.19, 3.24 | mục 4; test nội dung |
| 3.20, 3.21, 3.22, 3.23 | mục 4 (tiêu đề "Đêm N – HH:MM", 8 trang); test tiêu đề |

### 11. File sẽ sửa

| File | Thay đổi |
|---|---|
| `src/notebook.js` (mới) | `NOTEBOOK_PAGES` |
| `src/main.js` | import `NOTEBOOK_PAGES`, xóa `NOTEBOOK`, hotspot gọi `openModal('CUỐN SỔ TRỰC', NOTEBOOK_PAGES, true)` |
| `tests/notebook.test.mjs` (mới) | mục 9 |
| `ai-game/narrative/story.md` | mục Dự án MẮT KÉP |

Không sửa `src/game.js`. Nếu chơi thử cho thấy cần quay lại cơ chế mở trang theo đêm, cần cập nhật requirements.md (Req 3.8) trước.

## Thay đổi sau chơi thử – đợt 5: Não ruồi không tắt được

Mục này bổ sung cho Req 3.5, 8.3, 8.10, 8.14 và 22.2. Khi có mâu thuẫn, mục này là bản hiện hành: mọi chỗ ở trên mô tả việc "gắn/gỡ" Fly_Brain bằng Brain_Button hoặc "tắt sớm thì hoàn lại" (sơ đồ Architecture `toggleBrain`, mục Pause và vòng đời, test ví dụ cũ) đều được thay bằng luật dưới đây. Property 7 trong phần Correctness Properties đã được cập nhật theo mục này.

### 1. Luật mới

Bấm Brain_Button trên camera đang gắn Fly_Brain không làm gì với trạng thái: Fly_Brain vẫn gắn, Brain_Charges giữ nguyên, Game phát âm thanh lỗi và hiện Toast "Không thể tắt não ruồi" (Req 8.3). Fly_Brain chỉ rời camera trong ba trường hợp của Req 8.14: bắt được Anomaly (Req 8.6), CAM4_Destroyed (Req 8.12), Night kết thúc / thử lại / về Start_Screen (Req 8.13). Không còn đường nào làm `brainLeft` tăng.

Hệ quả về lối chơi: khó hơn. Gắn nhầm camera là mất lượt cho tới khi Fly_Brain bắt được gì đó hoặc Night kết thúc, nên Brain_Charges quý hơn và người chơi phải chọn camera cẩn thận. Bảng tin và trang 7 của Notebook (đợt 4, mục 4) báo trước luật này.

### 2. `src/game.js`: `toggleBrain(cam)`

Giữ tên `toggleBrain` để không phải sửa main.js, `tests/helpers.mjs` (`applyOp` op `'brain'`) và các test đang gọi nó. Có thể đổi tên thành `armBrain` cho đúng nghĩa, nhưng lợi ích chỉ là tên gọi trong khi phải sửa khoảng 8 file; khuyến nghị giữ tên và sửa comment.

```js
// Bấm Brain_Button. Chỉ gắn được, không gỡ được (Req 8.3, 8.14):
// camera đang gắn Fly_Brain → 'locked', không đổi trạng thái.
toggleBrain(cam) {
  if (this.status !== 'playing') return { ok: false, reason: 'inactive' };
  if (this.paused) return { ok: false, reason: 'paused' };          // Req 20.2
  if (!this.isActive(cam)) return { ok: false, reason: 'inactive' };
  if (this.armed.has(cam)) return { ok: false, reason: 'locked' };   // Req 8.3
  if (this.brainLeft <= 0) return { ok: false, reason: 'empty' };
  this.brainLeft--;
  this.armed.add(cam);
  return { ok: true, armed: true };
}
```

Thứ tự kiểm giữ nguyên: `status`, `paused`, `isActive` đứng trước `locked`. Vì vậy khi tạm dừng vẫn trả `'paused'` (Property 14 không đổi), và camera không hoạt động vẫn trả `'inactive'`. Trường hợp camera vừa bị phá (CAM 4) không gặp `locked` vì CAM4_Destroyed đã xóa CAM 4 khỏi `armed`. `locked` kiểm trước `empty` để khi `brainLeft = 0` mà bấm lại camera đang gắn, Toast là "Không thể tắt não ruồi" chứ không phải "Hết năng lượng" (Req 8.3 so với 8.4: 8.4 chỉ áp dụng cho camera chưa gắn).

### 3. `src/main.js`

`onBrain(cam)`:

```js
function onBrain(cam) {
  if (game.status !== 'playing') return;
  const r = game.toggleBrain(cam);
  if (!r.ok) {
    sfx.error();
    toast(r.reason === 'locked' ? 'Không thể tắt não ruồi'
        : r.reason === 'empty' ? 'Hết năng lượng não ruồi'
        : 'Camera này không hoạt động');
    return;
  }
  sfx.brainOn(); toast(`Não ruồi đang giám sát CAM ${cam}`);
}
```

Bỏ nhánh `sfx.click(); toast('Đã tắt não ruồi ở CAM N')`. Trường hợp `'paused'` không tới được đây vì Brain_Button bị chặn khi Pause_Menu mở; nếu tới thì rơi vào Toast mặc định, chấp nhận. Brain_Button đã hiển thị trạng thái đã gắn (Req 8.11), không cần đổi CSS; nút vẫn bấm được để phát lỗi và Toast theo Req 8.3 (không đặt `disabled` cho trạng thái đã gắn).

`BOARD_TEXT` (Req 3.5) thêm một dòng vào phần hướng dẫn:

```
1. Bấm nút đỏ phía trên màn hình camera cần giám sát.
   Đã bật thì không thể tắt.
2. Hệ thống tự quan sát thay bạn. ...
```

### 4. Correctness Properties

Không thêm property mới. Mệnh đề "bấm lại → `locked`, giữ nguyên `brainLeft`, `armed`, `alerts`" được thêm vào Property 7 (xem bản đã sửa ở phần Correctness Properties), vì nó cùng nói về bất biến Brain_Charges và dùng chung generator model-based. Bất biến tổng `brainLeft + armed.size + brainCaught + brainLostCam4 + brainLostNight === 5` vẫn đúng; op `'brain'` trên camera đang gắn giờ là no-op.

Cách cài trong `tests/prop-07-brain-invariant.test.mjs` (vẫn là một test):
- Trong nhánh `default` của `applyStep`, khi `op.op === 'brain'` và trước bước `g.status === 'playing' && !g.paused && g.isActive(op.cam) && g.armed.has(op.cam)`: kiểm kết quả `{ok:false, reason:'locked'}`, `brainLeft`, `[...armed]` và `[...alerts]` không đổi.
- Thêm vào `checkStep`: `g.brainLeft <= before.brainLeft` ở mọi bước trong cùng game (chỉ `newGame` đặt lại 5).
- Thêm một op `{op:'rearm'}` với trọng số nhỏ: chọn ngẫu nhiên một camera trong `armed` (nếu có) rồi gọi `toggleBrain`, để chắc chắn generator chạm nhánh `locked` thường xuyên.

Cập nhật header `// **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.10, 8.12, 8.13, 8.14**`.

Các property test khác không dựa vào việc hoàn lượt:
- `prop-05-report`, `prop-14-pause`: gọi `toggleBrain` qua `applyOp`; Property 5 chỉ kiểm `report`, Property 14 kiểm trạng thái không đổi khi tạm dừng (vẫn trả `'paused'` trước `locked`). Không cần sửa.
- `prop-08-brain-ignores-roam`: gọi `toggleBrain(c)` một lần trên camera chưa gắn và kiểm `ok: true`. Không cần sửa.
- `prop-06-reported-count`, `prop-03`: op `'brain'` chỉ còn đường gắn; không cần sửa.

### 5. Test ví dụ (`tests/game.test.mjs`)

Đổi test `'não ruồi: tối đa 5 lần cho cả game, tắt sớm thì hoàn lại'` thành `'não ruồi: tối đa 5 lần cho cả game, đã bật thì không tắt được'`:

```js
const g = new Game();
g.startNight(1);
for (let c = 1; c <= 4; c++) assert.equal(g.toggleBrain(c).ok, true);
assert.equal(g.brainLeft, BRAIN_TOTAL - 4);
assert.deepEqual(g.toggleBrain(1), { ok: false, reason: 'locked' }); // Req 8.3
assert.equal(g.brainLeft, BRAIN_TOTAL - 4);                          // không hoàn lượt
assert.ok(g.armed.has(1));
assert.equal(g.toggleBrain(5).ok, false);                            // CAM 5 chưa hoạt động đêm 1
g.startNight(3);
assert.equal(g.brainLeft, BRAIN_TOTAL - 4);                          // 4 Fly_Brain mất khi bỏ Night, không hồi
```

Thêm test ví dụ (Req 22.2): `brainLeft = 0`, bấm lại camera đang gắn → `'locked'` (không phải `'empty'`); camera đang gắn có Brain_Alert, bấm lại → `alerts` giữ nguyên; tạm dừng rồi bấm lại → `'paused'`.

Các test khác trong file có gọi `toggleBrain` (CAM 5 bắt Anomaly, CAM 4 mất Fly_Brain, mất Fly_Brain khi Night kết thúc, paused) chỉ gắn mỗi camera một lần nên không đổi. Smoke thủ công: `#night=1&scene=monitor`, bấm nút đỏ CAM 1 hai lần → lần hai có tiếng lỗi và Toast "Không thể tắt não ruồi", số lượt không đổi; mở Bảng tin thấy dòng "Đã bật thì không thể tắt."

### 6. Ánh xạ yêu cầu và file sẽ sửa

| Yêu cầu | Đáp ứng ở |
|---|---|
| 3.5 | mục 3 `BOARD_TEXT` |
| 8.3 | mục 2 `toggleBrain` → `locked`; mục 3 `onBrain`; Property 7; test ví dụ |
| 8.10 | Property 7 (op `'brain'` và `'rearm'` trên camera đang gắn) |
| 8.14 | mục 1; Property 7 (`brainLeft` không tăng, chỉ ba đường rời `armed`) |
| 22.2 | mục 4, 5 |

| File | Thay đổi |
|---|---|
| `src/game.js` | `toggleBrain`: nhánh `locked`, bỏ hoàn lượt, sửa comment |
| `src/main.js` | `onBrain`: Toast `locked`, bỏ nhánh "Đã tắt"; `BOARD_TEXT` thêm dòng |
| `tests/game.test.mjs` | đổi test "tắt sớm thì hoàn lại", thêm test `locked` |
| `tests/prop-07-brain-invariant.test.mjs` | mệnh đề `locked`, `brainLeft` không tăng, op `rearm`, header Validates |

## Thay đổi sau chơi thử – đợt 6: Tượng CAM 4 giống người thật

Mục này bổ sung cho Req 12.1–12.21, 15.1, 15.6 và 16.3, thay mô tả "giữ nguyên 8 ma-nơ-canh" ở các mục trên. Khi có mâu thuẫn, mục này là bản hiện hành. Game_Logic chỉ đổi ở `pickVariant(4)` (mục 2). Phần còn lại nằm trong `createCam4` của `src/world3d.js` và debug hash trong `src/main.js`.

### 1. Gán tượng vào 8 vị trí

8 vị trí `[x, z]` giữ nguyên như hiện có (Req 12.1, 12.16).

| Chỉ số | Vị trí | Tượng | Bệ (kích thước, chiều cao) | Lý do |
|---|---|---|---|---|
| 0 | **(sửa 6b)** [-3.1, -3.4], yaw 0.5 (cũ [-3.6, -3.1], dịch (+0,5, −0,3) = 0,58 m ≤ 0,6 m) | Axe_Figure (Rough_Carved_Style, mục 11) | **(sửa 6b)** Tree_Stump_Base trụ 10–11 cạnh, r 0,42 trên / 0,48 dưới, cao h = 0,6 | Req 12.6 ngoại lệ (i): dịch và nâng để mặt, râu, rìu không bị tượng ở vị trí 4 hoặc CAM4_SPOTS che (Req 12.22) |
| 1 | [-1.7, -3.7] | Hermes_Statue | vuông 0,7 × 0,7, cao 0,5 | Đứng sau bên trái; cánh tay cụt giơ lên nổi trên nền tường |
| 2 | [0.1, -3.3] | Equestrian_Statue (`CAM4_FIXED`) | chữ nhật 1,4 (x) × 2,8 (z), cao 0,8 (thay bởi 12: bệ xoay 1,840, tâm thế giới (−0,6; −5,4)) | Vị trí giữa và sâu nhất trong khung hình, hợp với "phía cuối phòng" (Req 12.13) |
| 3 | [2.0, -3.7] | David_Statue | vuông 0,75 × 0,75, cao 0,9 ("bệ vuông cao") | Sau bên phải, bệ cao giúp không bị tượng phía trước che |
| 4 | [-2.2, -0.7] | Victorian_Wax_Figure (lady) | không bệ | Vị trí cũ của tượng thời Victoria, gần camera, hợp với GLB |
| 5 | [0.9, -0.9] | Flower_Maiden_Statue | tròn r 0,45, cao 0,35 | Gi
ữa phòng, gần camera; váy và vòng hoa dễ thấy |
| 6 | [3.3, -2.0] | Pickaxe_Labourer_Statue | không bệ (đứng trên tấm đá 0,6 × 0,6, cao 0,08) | Mép phải, cuốc chéo ngang thân không che tượng khác |
| 7 | [3.0, 0.1] | Victorian_Wax_Figure (gent) | không bệ | Vị trí gần camera nhất, hợp với GLB |

Hai Victorian_Wax_Figure ở chỉ số 4 và 7 vì cả hai đều là vị trí gần camera: mô hình GLB có chi tiết quần áo nên đặt gần thì có lợi nhất. Tượng cổ điển (1, 3) ở phía sau, hai bên con ngựa, tạo cảm giác phòng trưng bày.

**Kiểm tra bệ ngựa với tượng bên cạnh** (bệ 1,4 × 2,8 đặt giữa tại [0.1, -3.3], tức x ∈ [-0.6, 0.8], z ∈ [-4.7, -1.9]):

- Hermes (chỉ số 1) bệ x ∈ [-2.05, -1.35]: cách mép trái bệ ngựa 0,75 m. Không giao.
- David (chỉ số 3) bệ x ∈ [1.625, 2.375]: cách mép phải bệ ngựa 0,825 m. Không giao.
- Khi đổi chỗ (loại b), tượng di động chỉ đến các vị trí 1, 3–7, không bao giờ đến vị trí 2, nên chỉ cần kiểm bệ lớn nhất (Flower_Maiden r 0,45) tại vị trí 1 và 3: mép gần nhất cách bệ ngựa 1,1−0,45 = 0,65 m (vị trí 1) và 1,2−0,45 = 0,75 m (vị trí 3). Không giao.

**Kiểm tra CAM4_SPOTS với bệ ngựa** (bán kính chiếm chỗ lớn nhất của tượng di động là 0,45 m, bệ Flower_Maiden):

| Spot | [x, z] | Khoảng cách tới hình chữ nhật bệ ngựa (bệ giữa) | Kết quả |
|---|---|---|---|
| 0 | [-0.8, -2.1] | 0,20 m (z nằm trong [-4.7, -1.9], cách mép trái 0,2) | **Giao** (0,20 < 0,45) |
| 1 | [1.5, -2.3] | 0,70 m | OK |
| 2 | [-1.0, 0.6] | 2,53 m | OK |
| 3 | [2.2, -1.0] | 1,67 m | OK |
| 4 | **(sửa 6b)** [-3.4, -1.4] (cũ [-2.8, -1.9]) | 2,85 m (tới x = -0.6, z trong dải) | OK |

**Đã chốt (người dùng chọn phương án A) (thay bởi 12):** Spot 0 giao với bệ ngựa nếu bệ đặt giữa vị trí [0.1, -3.3] (vi phạm Req 12.16). Phương án đã chọn: giữ `group.position` của ngựa đúng tại [0.1, -3.3] (8 vị trí không đổi), nhưng dời bệ và ngựa lùi về sau trong group thêm 0,8 m theo trục z (offset con `z = -0.8`), tức footprint x ∈ [-0.6, 0.8], z ∈ [-5.5, -2.7]. Khi đó spot 0 (tượng chiếm z ∈ [-2.55, -1.65]) cách mép trước bệ 0,15 m và không giao; Hermes, David và spot 1 vẫn không giao. Phương án khác: thu bệ còn 0,9 m bề ngang (không đủ chỗ cho ngựa chồm nhìn chéo) hoặc bỏ spot 0 (vi phạm Req 12.16, cần sửa requirements). Mục 3 dưới đây tính khung hình theo phương án dời bệ lùi 0,8 m.

### 2. Game_Logic: tượng cố định

Trong `src/game.js`:

```js
export const CAM4_FIXED = 2;                     // Equestrian_Statue (Req 12.15)
export const CAM4_MOVABLE = [1, 3, 4, 5, 6, 7];  // chỉ số dùng cho loại swap/move (Req 12.2)

case 4: {
  const type = pick(CAM4_TYPES);
  const [i, j] = this.pickPair(0, CAM4_MOVABLE.length);  // i ≠ j trong 0..5
  return { type, a: CAM4_MOVABLE[i], b: CAM4_MOVABLE[j], spot: this.pickIndex(CAM4_SPOTS.length) };
}
```

- `pickPair(0, 6)` trả `[i, j]` khác nhau, nên `a ≠ b`, cả hai thuộc `CAM4_MOVABLE`, không bao giờ là 0 hoặc `CAM4_FIXED`.
- Số lần gọi `rng()` không đổi: 1 (type) + 2 (pickPair) + 1 (spot) = 4, như bản cũ. Chỉ miền giá trị đổi (6 thay cho 7). Test nào ép `seq([...])` cho CAM 4 sẽ ra `a, b` khác bản cũ, nhưng `tests/game.test.mjs` hiện chỉ kiểm `stage`, `cam4.*` và `brainLostCam4`, không kiểm `a, b`, nên không phải sửa.
- `spot` giữ nguyên miền `0..CAM4_SPOTS.length-1`. **(sửa 6b)** `CAM4_SPOTS` vẫn 5 phần tử nhưng phần tử 4 đổi (mục 11.6): `[[-0.8,-2.1],[1.5,-2.3],[-1.0,0.6],[2.2,-1.0],[-3.4,-1.4]]`.
- `createCam4.applyState`: `valid(k)` đổi thành `CAM4_MOVABLE.includes(k)` để debug hash cũng không thể di chuyển ngựa.
- `src/main.js` `debugBoot`: `overridePair(v, a, b, 1, 7)` vẫn chấp nhận 1..7; thêm lọc: nếu `a` hoặc `b` là `CAM4_FIXED` thì bỏ qua giá trị đó (giữ variant đã sinh). Sửa chú thích "tượng a,b ∈ 1..6" thành "a,b ∈ CAM4_MOVABLE".

**Property 4** (đã sửa ở trên): CAM 4 `a, b ∉ {0, CAM4_FIXED}`, `b ≠ a`. Trong `tests/prop-04-variants.test.mjs`, nhánh `case 4` thay `isIdx(v.a, 1, 7)` / `isIdx(v.b, 1, 7)` bằng `CAM4_MOVABLE.includes(v.a)` / `CAM4_MOVABLE.includes(v.b)`, giữ `assert.notEqual(v.a, v.b)`; import thêm `CAM4_MOVABLE`. Một test fast-check, tag giữ nguyên.

### 3. Phòng CAM 4 và camera

| Thông số | Cũ | Mới |
|---|---|---|
| Sàn | 14 × 12, tâm z = -1 | 16 × 16, tâm z = 0,5 (z ∈ [-7.5, 8.5]) |
| Tường cuối | z = -5, 14 × 4,5 | z = -7,5, 16 × 7,5 |
| Tường bên | x = ±6, cao 4,5 | x = ±7, 16 × 7,5 |
| Trần | không có | plane 16 × 16 tại y = 7,5, mặt quay xuống, vật liệu tường tối (`roughness 1`) |
| Fog | 6–
16 | 8–22 (cùng màu 0x060706) |
| Camera | fov 56, (2.6, 4.7, 3.8) nhìn (-0.2, 0.7, -1.7), far 40 | fov 60, (3.0, 6.0, 7.2) nhìn (-0.3, 2.4, -2.4), far 40 |
| Spotlight | (1.5, 5, 1.5), cường độ 90, tầm 18 | (1.8, 7.0, 2.0) nhắm (0.1, 1.5, -3.5), cường độ 140, tầm 24; thêm spot phụ 60 tại (-2.5, 7.0, 0) nhắm Axe_Figure |

Sàn kéo tới z = 8,5 để camera ở z = 7,2 vẫn đứng trên sàn; tường bên dài 16 m, tâm z = 0,5. Bụi lơ lửng: y ∈ [0, 6], z ∈ [-7, 4].

**Chiều cao ngựa (Req 12.13):** Victorian_Wax_Figure cao 1,75 m, nên ngựa cùng người cưỡi phải cao 4,375–6,125 m. Chọn 5,25 m (3,0 lần): ngựa chồm cao ~3,6 m tới tai, người cưỡi ngồi trên lưng ở y ≈ 2,9 m trong group, đỉnh mũ ≈ 5,25 m. Cộng bệ 0,8 m: đỉnh mũ 6,05 m, mũi kiếm giơ cao nhất 6,35 m. Trần 7,5 m: còn 1,15 m. Mép sau bệ z = -5,5, tường cuối z = -7,5: còn 2,0 m (vó sau và đuôi ngựa nằm trên bệ). Tường bên x = ±7, bệ x ∈ [-0.6, 0.8]: còn hơn 6 m. Không phần nào giao trần hay tường (Req 12.20).

**Kiểm khung hình (Req 12.4, 12.21):** Chiếu bằng ma trận nhìn của camera mới (fov dọc 60°, tỉ lệ 384/216, nửa góc ngang = atan(tan 30° × 1,778) ≈ 45,8°). Dùng hộp bao bảo thủ cho mọi tượng tại mọi vị trí 0–7 và mọi spot 0–4 (cạnh 0,8–1,2 m, cao 1,85–2,75 m kể cả bệ), và hộp bệ ngựa x ∈ [-0.6, 0.8], z ∈ [-5.5, -2.7], y ∈ [0, 6.35]. Kết quả bằng một script Node tạm (đã xóa): mọi góc hộp nằm trong khung, biên nhỏ nhất còn 16,6 % nửa chiều cao khung, tại chân hộp lớn nhất đặt ở vị trí 7 [3.0, 0.1] (tọa độ chuẩn hóa x = 0,34, y = -0,83). Đỉnh kiếm ngựa nằm ở nửa trên khung, không chạm mép trên. Camera cũ (fov 56, y 4,7) cắt đỉnh ngựa ở y ≈ 4,2, nên bắt buộc đổi camera.

**Spot và khoảng hở:** Với bệ ngựa dời lùi 0,8 m (mục 1), cả 5 spot không giao bệ ngựa (khoảng cách nhỏ nhất 0,15 m ở spot 0, sau khi đã trừ bán kính 0,45 m của tượng lớn nhất). Khoảng cách giữa spot 0–3 và các vị trí tượng khác giữ như bản cũ (≥ 1,3 m theo chú thích `CAM4_SPOTS`). **(sửa 6b)** Spot 4 mới và vị trí 0 mới được kiểm ở mục 11.6. Bệ ngựa không che hoàn toàn tượng nào (Req 12.14): từ camera (3.0, 6.0, 7.2) nhìn xuống 26°, các tượng ở vị trí 1 và 3 nằm ngang hàng hai bên bệ ngựa, không nằm sau bệ; Axe_Figure ở [-3.1, -3.4] (sửa 6b) nằm hẳn bên trái bệ (cách mép trái 2,5 m).

### 4. Bộ dựng `createSculptedFigure`

Hàm mới trong `src/world3d.js` thay `createMannequin` cho chỉ số 1, 3, 5, 6 (**sửa 6b:** chỉ số 0 dùng `createCarvedFigure`, mục 11), người cưỡi ở chỉ số 2, và bản fallback của 4, 7 (Req 12.17, 12.19).

```js
createSculptedFigure({ sex: 'male' | 'female', tall = 1, build = 1, outfit, seed })
// trả về cùng cấu trúc với createMannequin:
// { group, head, neck, arms: { L: { sh, el, hand }, R: { sh, el, hand } }, legs: { L: { hip, knee }, R: { hip, knee } }, parts }
```

Kích thước (với `tall = 1`, chiều cao đứng H = 1,75 m): hông y = 0,92·T (giữ như ma-nơ-canh để `poseMannequin` và `poseAxe` dùng chung), vai y ≈ 1,43·T, đỉnh đầu ≈ 1,75·T. Chiều cao đầu H/7,5 ≈ 0,233 m (nằm trong khoảng 1/8–1/7 của Req 12.19). Nam: vai rộng 0,44 m, hông 0,34 m; nữ: vai 0,38 m, hông 0,37 m.

Kỹ thuật dựng (không có khớp hộp/trụ lộ ra):

- **Thân:** `LatheGeometry` từ profile 14 điểm (đáy chậu → eo → ngực → vai), scale x/z khác nhau để có thiết diện elip (dẹt trước–sau); 24 phân đoạn quanh trục. Ngực/cơ ngực nam: 2 sphere scale (0,13, 0,09, 0,07) chìm một nửa vào thân.
- **Tay chân:** mỗi đoạn (cánh tay trên, cẳng tay, đùi, cẳng chân) là `LatheGeometry` profile thon dần có phình cơ (bắp tay, bắp chân), 16 phân đoạn. Tại vai, khuỷu, hông, gối đặt một sphere cùng bán kính đầu đoạn để bề mặt liền khi gập (khớp cầu che khe).
- **Bàn tay:** khối găng (sphere scale 0,045 × 0,09 × 0,025) + 4 ngón là `CapsuleGeometry` r 0,009, dài 0,05, gập 20° + ngón cái tách riêng. Bàn chân: sphere kéo dài hoặc giày.
- **Đầu:** sọ là `LatheGeometry` profile trán–gáy–cằm; thêm sphere nhỏ cho mũi (0,018 × 0,03 × 0,025), cung mày (dải capsule ngang), xương gò má, hàm (sphere scale, nam rộng hơn); hốc mắt bằng sphere tối màu chìm nhẹ để CCTV thấy bóng mắt.
- **Tóc tạc:** sphere cap (nửa trên + gáy) đẩy đỉnh theo nhiễu giá trị (value noise 3D từ `rng(seed)`, biên độ 0,008–0,015) để có lọn; nữ thêm búi. Mũ (tricorn, mũ phớt) thay tóc khi có.
- **Quần áo và vải:** `LatheGeometry` dạng ống quanh thân/chi, bán kính lớn hơn 0,01–0,03 m, đẩy đỉnh theo sin dọc trục (nếp gấp) với biên độ 0,006–0,012 m (Req 12.19 "nếp gấp").
- **Vật liệu chung** (Req 12.7): `MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.45, metalness: 0, emissive: 0x141412 })`, một instance dùng cho mọi tượng code. Bệ: cùng màu, `roughness 0.7`, tông tối hơn 0xb8b4ac.
- **Gộp mesh:** các khối tĩnh cùng một đoạn xương (ví dụ thân + vải hông + ngực) gộp bằng `BufferGeometryUtils.mergeGeometries` thành 1 mesh gắn vào joint của đoạn đó. Mỗi tượng còn khoảng 12–16 draw call.
- **Tương thích:** `poseMannequin(m, { shL, shR, elL, elR, headX, headY, yaw })` dùng nguyên vì joint và trục xoay trùng ma-nơ-canh cũ. Thêm tùy chọn `hipL, hipR, kneeL, kneeR` (mặc định 0) cho tư thế contrapposto và người cưỡi.

### 5. Thành phần và tư thế cố định từng tượng

Mọi bệ là con của `m.group`, nên khi `swap`/`move` đổi `group.position` thì bệ đi cùng; các vị trí khác vẫn có tượng đứng trên bệ của chính nó. `group.position.y = 0`; thân tượng đặt trong group ở y = chiều cao bệ (dùng group con `body`), nên `cam4turn` vẫn xoay `group.rotation.y` quanh tâm bệ (thay bởi 12: chỉ quay đầu). Pitch đầu trong `cam4turn` dùng độ cao đầu thực: `g.position.y + baseH + 1.6·T` (lưu `m.headY0` thay cho hằng 1,6).

| Tượng | Thành phần (mỗi chi tiết là mesh riêng) | Tư thế cố định |
|---|---|---|
| Hermes (1) | Nam, `build 1.05`, bệ vuông; cánh tay phải cụt ở giữa cẳng tay (cắt lathe, nắp tròn sần), giơ lên; vải vắt qua cánh tay trái (tấm `PlaneGeometry` 0,35 × 0,9 uốn bằng đẩy đỉnh, đôi mặt) rủ xuống; cột đỡ thân cây (trụ 0,08) cạnh chân trái; vải quấn hông (lathe có nếp) | `shR [-2.6, -0.15]`, `elR -0.3`, `shL [-0.2, 0.25]`, `elL -1.4`, `headY 0.35`, yaw 0.3 |
| Equestrian (2) | Bệ lớn 1,4 × 2,8 × 0,8 có gờ; ngựa chồm (thân lathe nằm ngang, cổ, đầu, bờm tạc, 4 chân nhiều đốt: 2 chân sau chống bệ, 2 chân trước co lên, đuôi); người cưỡi `createSculptedFigure({ sex:'male' })` ngồi (hông −1,4, gối +1,6) gắn vào lưng ngựa; mũ ba góc (3 tấm cong quanh vành); áo khoác dài có vạt và nếp; kiếm lưỡi cong (`ExtrudeGeometry` từ đường cong, chuôi, chắn tay) trong tay phải giơ cao | Ngựa nghiêng thân 32° lên; người cưỡi `shR [-2.7, -0.2]`, `elR -0.4`, tay trái cầm cương ngang ngực; toàn tượng xoay yaw 0,25 về camera (thay bởi 12: yaw 1,840, quay ngang) |
| David (3) | Nam, bệ vuông cao 0,9; vải quấn hông; tóc xoăn tạc (nhiễu biên độ 0,015) | Contrapposto: `hipR 0`, `kneeR 0` (chân trụ), `hipL 0.18`, `kneeL 0.32` (chân thả, hai chân khác góc gập), thân nghiêng 4°; tay trái đặt ở vai trái (`shL [-1.9, 0.6]`, `elL -2.3`), tay phải buông; `headY -0.5` |
| Flower_Maiden (5) | Nữ, bệ tròn r 0,45; váy dài rủ (lathe loe tới chân, 10 nếp dọc); tay phải giơ giữ vòng hoa (`TorusGeometry` r 0,13 + 10 sphere hoa) trên đầu; giỏ hoa (lathe có đan sọc + sphere hoa) dưới chân trái trên bệ | `shR [-2.9, -0.3]`, `elR -1.2`, `shL [0.1, 0.15]`, `elL -0.5`, `headX -0.1`, yaw -0.2 |
| Pickaxe_Labourer (6) | Nam, `build 1.1`, tấm đá thấp; áo vải thô (lathe có nếp ngang ở khuỷu và nếp dọc ở thân, xắn tay áo), quần ống rộng, ủng; cuốc: cán trụ 0,022 × 0,9 m, lưỡi cuốc hai đầu nhọn (`ExtrudeGeometry` cong) | Hai tay nắm cán chéo trước ngực: `shR [-0.9, -0.2]`, `elR -1.3`, `shL [-1.1, 0.35]`, `elL -1.0`; cán gắn vào `arms.R.hand`, tay trái ôm cán; yaw -0,6 |

**Người cưỡi và `cam4turn`** (Req 15.1) (thay bởi 12): ngựa không xoay. Người cưỡi gắn trong group `riderTurn` (pivot ở hông trên lưng ngựa). Khi `stage==='cam4turn'`, nhánh chỉ số 2 xoay `riderTurn.rotation.y` về camera, giới hạn ±1,2 rad (vặn thân), và đầu người cưỡi ngẩng/quay theo pitch như tượng khác. `resetStatues` trả `riderTurn.rotation.y` và đầu người cưỡi về giá trị home. `group.rotation.y` của ngựa giữ nguyên trong mọi trạng thái (Req 12.15).

### 6. Axe_Figure

**(Đã thay bởi mục 11, sửa 6b.)** Bản cũ: `statues[0] = createSculptedFigure({ sex: 'male', tall: 1.02, outfit: 'gent' })`, đặt tại [-3.6, -3.1], yaw 0,5 như cũ, không bệ. `const axe = makeAxe(); axeMan.arms.R.hand.add(axe);` giữ nguyên. `poseAxe(e)` giữ nguyên công thức và chỉ gọi `poseMannequin(axeMan, …)` với `shR, elR, shL, elL, headY, headX, yaw` — các joint `arms.{L,R}.{sh,el,hand}` và `head` có cùng tên, cùng trục và cùng điểm gốc ở `createSculptedFigure`, nên tư thế một tay → hai tay bổ xuống giữ đúng (Req 12.6). Kiểm bằng mắt tay trái chạm cán ở `e = 1`; nếu lệch, chỉ chỉnh độ dài cẳng tay trong builder, không đổi `poseAxe`.

### 7. GLB

Vòng `statues.forEach` trong callback GLB đổi điều kiện thành `if (![4, 7].includes(i)) return;` với `kind` của 4 là `'lady'` và 7 là `'gent'`. `glbYaw[i]` chỉ có giá trị khác 0 cho 4 và 7; nhánh `cam4turn` giữ dùng `glbYaw`. Các chỉ số 0, 1, 2, 3, 5, 6 không bao giờ bị thay children. Fallback khi GLB không tải được: 4 và 7 là `createSculptedFigure` mặc váy/áo đuôi tôm thời Victoria (Req 12.17), nên CAM 4 luôn có 8 tượng.

### 8. Ngân sách hiệu năng

| Tượng | Tam giác ước tính | Draw call |
|---|---|---|
| **(sửa 6b)** Axe_Figure (`createCarvedFigure`) + Tree_Stump_Base + rìu + mặt sáp ẩn | ~2 000–3 000 | ~20 (chưa gộp) |
| Hermes, David, Flower_Maiden, Pickaxe, 2 fallback Victorian | ~12 000 mỗi tượng (lathe 24×14 thân, 16×10 mỗi đoạn chi, đầu ~2 500, tóc ~1 500) | 12–16 mỗi tượng |
| Equestrian (ngựa + người cưỡi + bệ + kiếm) | ~30 000 | ~25 |
| Phòng (sàn, 3 tường, trần) + bụi | < 100 + 260 điểm | 6 |
| **Tổng** (không GLB) | ~105 000 (sửa 6b: Axe_Figure nhẹ hơn ~9 000) | ~135 |

Cảnh render ở 384 × 216 nên chi phí pixel thấp; với ~115k tam giác và ~130 draw call, CAM 4 vẫn giữ ≥ 30 fps trên GPU tích hợp (Req 4.10). Kiểm bằng `renderer.info.render.triangles` và overlay fps. Nếu < 30 fps: giảm phân đoạn lathe còn 16/10 và gộp thêm mesh theo tượng cho các tượng không có cử động (Hermes, David, Flower_Maiden, Pickaxe chỉ cần xoay `group` và `head`).

### 9. Kiểm thử

PBT chỉ áp dụng cho phần Game_Logic (`pickVariant(4)`). Phần dựng hình 3D là rendering nên kiểm bằng smoke thủ công.

- **Property 4** (bản đã sửa ở mục "Cập nhật Correctness Properties"): `tests/prop-04-variants.test.mjs` nhánh CAM 4 dùng `CAM4_MOVABLE.includes(v.a)`, `CAM4_MOVABLE.includes(v.b)`, `v.a !== v.b`. Một test fast-check, ≥ 100 lần chạy, giữ tag `// Feature: night-shift-horror, Property 4: Biến thể hợp lệ và ổn định`.
- **Test ví dụ** (`tests/game.test.mjs`): `pickVariant(4)` với `seq` gồm giá trị biên 0 và 0,999999 cho mọi vị trí rng: `a, b ∈ CAM4_MOVABLE`, `a ≠ b`, không bao giờ bằng `CAM4_FIXED` hoặc 0; qua 2000 lần với `mulberry32`, mỗi phần tử của `CAM4_MOVABLE` xuất hiện làm `a`; `CAM4_MOVABLE` không chứa 0 và `CAM4_FIXED`.
- **Smoke thủ công** (bản 3D, zoom 1 rồi W để zoom 2, so với Default_View):
  - `#night=1&scene=monitor&cam=4`: 8 tượng đúng vị trí, ngựa và mũi kiếm không chạm mép khung, trần và tường cuối thấy được, mỗi chi tiết của Req 12.8–12.12 nhìn thấy sau CCTV_Filter, không tượng nào khỏa thân (Req 12.18).
  - `#night=1&scene=monitor&cam=4&anom=4&v4=axe`: rìu một tay → hai tay.
  - **(thêm 6b)** Kiểm mắt Axe_Figure theo mục 11.8 (dáng tạc thô, chống rìu chạm gốc cây, `v4=swap,3,4`, `v4=move,a,,4`, mặt sáp khi `cam4turn`).
  - `&anom=4&v4=swap,a,b` cho mọi cặp `a, b ∈ {1,3,4,5,6,7}`: bệ đi cùng tượng, không chạm bệ ngựa, không ra ngoài khung.
  - `&anom=4&v4=move,a,,spot` cho mọi `a ∈ {1,3,4,5,6,7}` và `spot ∈ 0..4`: không giao bệ ngựa, nằm trong khung.
  - `&anom=4&v4=swap,2,5` và `v4=move,2,,0`: ngựa không di chuyển (debug hash bỏ qua `CAM4_FIXED`).
  - `#night=3&scene=monitor&cam=4&anom=4`: chờ pha `cam4turn`, mọi tượng quay về camera, người cưỡi vặn thân còn ngựa đứng yên; sau khôi phục, tư thế về home.
  - Đổi tên tạm `victorian_model.glb`: 4 và 7 là bản code thời Victoria, vẫn 8 tượng.
- `npm test` phải pass toàn bộ.

### 10. Ánh xạ yêu cầu, file cần sửa, rủi ro

| Yêu cầu | Mục |
|---|---|
| 12.1, 12.16 | 1 (8 vị trí giữ nguyên, bảng gán, kiểm bệ) |
| 12.2, 12.15 | 2 (`CAM4_FIXED`, `CAM4_MOVABLE`, `pickVariant`) |
| 12.3, 12.5, 15.6 | `resetStatues` giữ nguyên + trả `riderTurn` về home (5) |
| 12.4, 12.20, 12.21 | 3 (phòng, camera, kiểm khung hình) |
| 12.6 | 6 |
| 12.7, 12.19 | 4 |
| 12.8–12.13, 12.18 | 5 |
| 12.14 | 3 (bệ ngựa không che tượng khác) |
| 12.17 | 7 |
| 15.1 | 5 (`riderTurn`, pitch theo `headY0`) |
| 16.3 | Không đổi luật phá CAM 4; `applyState` vẫn trả `p` cho rung camera |

| File | Thay đổi |
|---|---|
| `src/game.js` | `CAM4_FIXED`, `CAM4_MOVABLE`, `pickVariant(4)` |
| `src/world3d.js` | `createSculptedFigure`, các hàm dựng 5 tượng + bệ, phòng và camera mới trong `createCam4`, `valid(k)` theo `CAM4_MOVABLE`, GLB chỉ cho 4 và 7, `riderTurn` |
| `src/main.js` | `debugBoot` bỏ qua `CAM4_FIXED` trong `v4`, sửa chú thích |
| `tests/prop-04-variants.test.mjs` | Nhánh CAM 4 theo Property 4 mới |
| `tests/game.test.mjs` | Test ví dụ `pickVariant(4)` |

Rủi ro:

- **Spot 0 sát bệ ngựa:** khoảng hở chỉ 0,15 m sau khi dời bệ lùi 0,8 m (phương án A đã chốt); kiểm bằng smoke `v4=move,5,,0` (Flower_Maiden, bệ lớn nhất).
- **Tay trái Axe_Figure lệch cán rìu** do tỉ lệ chi mới: chỉnh độ dài cẳng tay trong builder (mục 6).
- **Hiệu năng** nếu số tam giác vượt ước tính: giảm phân đoạn (mục 8).
- **Độ rõ chi tiết sau CCTV_Filter ở 384 × 216:** chi tiết nhỏ (ngón tay, mũi, nếp áo) có thể mờ; ưu tiên khối lớn (vòng hoa, mũ ba góc, cuốc, kiếm) đủ dày ≥ 0,03 m và chỉnh spotlight khi chơi thử.
- **Camera mới đổi bố cục quen thuộc của CAM 4:** người chơi đã quen bố cục cũ; đây là thay đổi có chủ đích theo Req 12.20–12.21.

Nếu chơi thử cho thấy cần đổi vị trí tượng, bỏ spot hoặc đổi tỉ lệ ngựa, cần quay lại cập nhật requirements.md (Req 12.13, 12.16) trước.

### 11. (MỚI – đợt 6b) Axe_Figure tạc thô, Tree_Stump_Base, CAM4_SPOTS[4], mặt sáp khi quay đầu

Mục này thực hiện Req 12.1, 12.2, 12.6 (ngoại lệ i, ii), 12.16, 12.22–12.27, 16.3–16.6 và glossary Axe_Figure, Rough_Carved_Style, Tree_Stump_Base. Mục này thay mục 6 và các chỗ đánh dấu "(sửa 6b)" ở mục 1, 2, 3, 4, 8, 9. Khi có mâu thuẫn, mục 11 là bản hiện hành.

#### 11.1 `createCarvedFigure()` (Req 12.22–12.25)

Hàm mới trong `src/world3d.js`, chỉ dùng cho `statues[0]`:

```js
createCarvedFigure({ seed = 9, baseH = 0.6 })
// trả về { group, head, neck, arms: { L: { sh, el, hand }, R: { sh, el, hand } },
//          legs: { L: { hip, knee }, R: { hip, knee } }, parts, headY0, stump, waxFace }
```

- **Kích thước:** H = 1,75 m (1,0 × Victorian_Wax_Figure 1,75 m; Req 12.23 cho 0,9–1,1). Đầu (đỉnh tới cằm, không tính râu) 0,36 m → tỉ lệ 1/4,86, trong khoảng 1/5,5–1/4,5 (0,318–0,389 m). Mọi bộ phận đặt cao lên `baseH` (h = 0,6): lòng bàn chân y = h, hông y ≈ h + 0,86, vai y ≈ h + 1,30, cằm y = h + 1,39, đỉnh đầu y = h + 1,75. Cổ rất ngắn (đầu to ăn xuống vai, đúng dáng tượng tạc).
- **Kỹ thuật tạc thô (Req 12.24):** mọi khối là `BoxGeometry` hoặc `CylinderGeometry` 5–7 cạnh, `flatShading: true`. Sau khi tạo, mỗi geometry đi qua `chisel(geo, R, amp)`: dịch mỗi đỉnh (gộp theo vị trí để không rách mặt) ngẫu nhiên ±`amp` (0,008–0,02 m) theo `rng(seed)`, rồi `computeVertexNormals()`. Với flatShading, mỗi mặt có pháp tuyến riêng nên cạnh gãy giữa các mặt đẽo hiện rõ dưới spot phụ. Không dùng sphere hay lathe mịn.
- **Đầu (con của `head`, pivot ở cằm-cổ y = h + 1,39):** khối hộp 0,24 (x) × 0,36 (y) × 0,26 (z), thu hẹp cằm (scale đỉnh dưới 0,8) để thành **mặt dài**; **gờ mày** là hộp 0,25 × 0,05 × 0,07 nhô 0,04 m ra trước ở y +0,25; **mũi to** là nêm (Cylinder 3 cạnh, dài 0,12, đáy 0,07) nhô 0,07 m ở y +0,15; hốc mắt là 2 hộp tối (0x2a2824) chìm dưới gờ mày; tai là 2 hộp mỏng. Các mesh mũi, gờ mày, hốc mắt ghi vào `parts.face` để ẩn khi hiện mặt sáp (mục 11.4).
- **Râu (con của `head`):** Cylinder 5 cạnh, đáy trên r 0,10, đáy dưới r 0,06, dài 0,34, từ cằm (y +0,02) xuống tới ngực (y thế giới ≈ h + 1,07), nghiêng 8° ra trước, `chisel` amp 0,02; thêm 3–4 rãnh dọc bằng hộp mảnh tối hơn để thấy lọn râu tạc. Gắn vào `head` nên râu đi theo đầu khi quay.
- **Thân:** hộp 0,42 (vai) × 0,46 × 0,24 từ y h + 0,88 tới h + 1,34, đỉnh vai vát (scale đỉnh trên 0,85); cổ là trụ 6 cạnh r 0,07, cao 0,06.
- **Khố (Req 12.22, 12.18):** hộp bao hông 0,36 × 0,18 × 0,26 tại y h + 0,86 chồng 0,03 m lên thân, cùng vật liệu, cộng vạt trước 0,26 × 0,30 × 0,05 rủ tới y h + 0,62. Hai khối chồng lên thân nên đọc là "liền khối", che kín vùng hông.
- **Chân (Req 12.22):** `legs.{L,R}.hip` tại y h + 0,90, x ±0,10; đùi hộp 0,15 × 0,43 × 0,16, `hip.rotation.x = −0,18`; `knee` gắn cuối đùi, ống chân hộp 0,12 × 0,43 × 0,13, `knee.rotation.x = +0,30`; bàn chân là khối 0,12 × 0,05 × 0,24. Hông đặt sao cho lòng bàn chân nằm ở y = h: 0,43·cos 0,18 + 0,43·cos 0,12 + 0,05 ≈ 0,90. Góc gối 0,30 rad (17°) nhìn thấy được là **khuỵu nhẹ**.
- **Tay:** `arms.{L,R}.sh` tại (±0,24, h + 1,30, 0), cánh tay trên hộp 0,11 × 0,30 × 0,11, `el` tại −0,30, cẳng tay 0,10 × 0,27 × 0,10, `hand` tại −0,27 là khối 0,09 × 0,11 × 0,06. Trục xoay giống `createMannequin`, nên `poseMannequin` dùng được.
- **Vật liệu (Req 12.25):** một `MeshStandardMaterial({ color: 0xcfc8b6, roughness: 0.75, metalness: 0, emissive: 0x0e0d0b, flatShading: true })` cho cả tượng (sáp ngà xám). Spot phụ đã có (60, tại (-2.5, 7.0, 0)) nhắm lại vào (-3.1, h + 1,2, -3.4). Ánh sáng xiên từ trên bên phải làm các mặt đẽo, gờ mày, râu và vạt khố đổ bóng khác nhau sau CCTV_Filter.
- `headY0 = h + 1.55` (giữa mặt), dùng cho pitch `cam4turn` (mục 11.5).

#### 11.2 Tree_Stump_Base (Req 12.27)

- `CylinderGeometry(0.42, 0.48, 0.6, 11, 3)` đặt tâm y = 0,3, là con của `group` (đi cùng và xoay cùng tượng). Đỉnh bên hông đi qua `chisel` amp 0,02 để mép hơi méo, thêm 5 gờ rễ (hộp 0,08 × 0,12 × 0,2, nghiêng ra ngoài) quanh chân.
- Vật liệu dạng mảng `[side, top, bottom]`: side và bottom dùng sáp tối hơn 0xa89f8c, `flatShading`; top dùng cùng màu cộng `map` là `CanvasTexture` 128 × 128 vẽ 7 vòng tròn đồng tâm hơi méo (vân vòng năm) và 1 vết nứt xuyên tâm. Không thêm mesh vòng năm riêng.
- Đáy gốc cây ở y = 0, mặt trên phẳng ở y = h = 0,6. Mọi bộ phận tượng và đầu dưới cán rìu đặt trên mặt này.
- Hộp chiếm chỗ của chỉ số 0 là trụ r 0,48 (lớn hơn bóng tượng đứng, x ±0,30).

#### 11.3 Rìu và `poseAxe` (Req 12.6 ngoại lệ ii, 12.26)

- `makeAxe({ len = 0.95, pivot = 0.195 } = {})`: cán `CylinderGeometry(0.02, 0.025, len, 8)` đặt từ y = −pivot tới y = len − pivot; lưỡi `BoxGeometry(0.24, 0.17, 0.03)` giữ nguyên kích thước và vật liệu, tâm tại (0,12, len − pivot − 0,095, 0). Mặc định (0,95; 0,195) cho đúng hình học cũ (cán tâm 0,28, lưỡi 0,66). Axe_Figure gọi `makeAxe({ len: 1.25, pivot: 0 })`: gốc group ở đầu dưới cán. 1,25 m ≤ 1,4 × 0,95 = 1,33 m.
- **Rìu là con của `group`, không phải con của `hand`.** Trong group (đã gồm gốc cây):
  - **T0 (chống, e = 0):** gốc rìu tại (0,16, h, 0,32), cán nghiêng 6° về phía thân (`rotation.x = −0.10`), `rotation.y` để lưỡi xòe ra phía +x (ra ngoài, xa râu). Đầu dưới cán chạm mặt gốc cây (y = h, |x|, |z| < 0,42 nên nằm trên mặt). Đỉnh cán ở y ≈ h + 1,24, lưỡi ở y h + 1,08…h + 1,25.
  - **T1 (bổ, e = 1):** tính một lần khi dựng: đặt tạm tay theo góc cũ của `poseAxe(1)` (`shR [-2.55, -0.12]`, `elR -0.45`, `shL [-2.3, -0.3]`, `elL -0.6`), lấy ma trận `hand` phải trong hệ group, nhân với phép quay cũ `axe.rotation.x = -(shRx + elRx) - 0.55` và dịch −0,20 m dọc cán (tay nắm cách đầu dưới 0,20 m, như cũ 0,195). Lưu thành vị trí + quaternion.
  - `poseAxe(e)`: `axe.position.lerpVectors(p0, p1, e)`, `axe.quaternion.slerpQuaternions(q0, q1, e)`.
- **Tay bám cán:** điểm nắm của tay phải chạy dọc cán từ 1,05 m (e = 0, cách đỉnh 0,2 m, lưỡi ở trên tay) tới 0,20 m (e = 1). Mỗi khung, `solveArm(arm, target)` (IK hai đoạn giải tích, khoảng 20 dòng, hệ group) đặt `sh.rotation` và `el.rotation` để `hand` tới điểm nắm. Ở e = 0: vai (0,24, h + 1,30, 0) tới tay (0,16, h + 1,05, 0,32) dài 0,41 m < 0,57 m (tổng hai đoạn), nên khuỷu gập nhẹ và luôn có nghiệm. Tay trái: e = 0 buông dọc thân (`shL [0.05, 0.12]`, `elL -0.1`, bàn tay ở x ≈ −0,30, cách cán ≥ 0,45 m, không chạm cán); e ≥ 0,3 trộn dần sang IK tới điểm 0,45 m dọc cán; e = 1 hai tay giơ bổ như cũ. Đầu: `headY` lerp 0,3 → 0, `headX` 0 → 0,15; `yaw` group lerp 0,5 → 0,2 như cũ.
- **Không xuyên:** ở e = 0 cán cách mặt trước râu (z ≤ 0,22) ít nhất 0,07 m và cách ngực (z ≤ 0,12) 0,17 m; lưỡi xòe ra +x nên cách mép râu (x ≤ 0,10) ≥ 0,18 m. Ở e = 1 rìu ở trên và sau đầu như bản cũ. Kiểm mắt ở e = 0; 0,5; 1 (mục 11.8).
- Đường chuyển một tay → hai tay bổ xuống (Anomaly loại a) giữ nguyên ý nghĩa và thời điểm (`ease(v)`).

#### 11.4 Mặt Wax_Face_Style khi quay đầu (Req 16.3–16.6)

- Tách phần tạo mesh mặt của `attachWaxFace` thành `waxFaceMesh(seed, kind)` (cùng `SphereGeometry(0.126, 20, 16, π/2 − 0.95, 1.9, 0.3, 2.2)` và `waxFaceTexture`). `attachWaxFace` gọi lại hàm này nên CAM 2, Roaming_Scare không đổi.
- `makeWaxMask(seed, kind, scale)`: `waxFaceMesh` với `MeshBasicMaterial` riêng (`transparent: true`, `opacity: 0`, `alphaTest: 0.02`), `renderOrder = 2`, `visible = false`. Kind chỉ là `'cracked'` hoặc `'ghost'` (luân phiên theo chỉ số tượng, seed = 40 + i), không dùng `'inverted'` để mặt "nhìn thẳng vào ống kính".
- **Gắn mặt:**
  - Tượng code (0, 1, 3, 5, 6, fallback 4/7): con của `head`, đặt trước mặt tạc sao cho mặt trước của mask cách đầu mũi tạc ≥ 0,01 m. Scale: Axe_Figure 1,35 (đầu 0,36 m), Realistic_Human_Form 0,95 (đầu 0,233 m).
  - Người cưỡi (chỉ số 2): con của `head` người cưỡi trong `riderTurn`, scale 0,95 (thừa hưởng scale 3,0 của group ngựa).
  - GLB (4, 7): sau khi callback GLB xóa children và thêm `g`, tạo `faceAnchor` (Group) là con của `m.group`: vị trí (tâm x/z của bbox sau scale, 1,75 − 0,13, tâm z), `rotation.y = glbYaw[i]`, mask đặt ở z = +0,11 trong anchor. Vì `cam4turn` xoay `group.rotation.y` về `target − glbYaw`, anchor quay đúng về camera (thay bởi 12: faceAnchor tự quay về camera, group đứng yên). Phải tạo anchor sau bước xóa children, nếu không mask bị xóa theo.
- **Hiện/ẩn:** `resetStatues()` (gọi đầu mỗi `applyState`) đặt mọi mask `visible = false`, `opacity = 0` và bật lại `parts.face` của tượng code. Trong nhánh `stage === 'cam4turn'`: `mask.visible = true`, `opacity = k`, `scale = s0 · (0.7 + 0.3k)`; khi k ≥ 0,5 ẩn `parts.face` (mũi, gờ mày, hốc mắt) để mặt tạc không xuyên qua mask. Pha `cam4turn` giữ tới khi CAM4_Destroyed, nên mặt sáp giữ đến hết cảnh quay đầu và phá hủy (Req 16.4). Khi khôi phục (Req 15.6) stage không còn `cam4turn`, `resetStatues` trả mặt tạc (Req 16.5). Ngoài pha này mask luôn ẩn (Req 16.6).
- Ngân sách: 8 mask × ~640 tam giác, 8 draw call (ẩn thì không vẽ).

#### 11.5 `cam4turn` theo `headY0` (Req 15.1) (thay bởi 12)

- Mọi builder trả `headY0` (độ cao đầu trong group): Axe_Figure `h + 1.55` = 2,15; Realistic_Human_Form `baseH + 1.6·T`; GLB 1,62; người cưỡi theo vị trí trên lưng ngựa. Pitch = `atan2(camera.y − (g.position.y + m.headY0), hypot(dx, dz))`.
- Giới hạn pitch theo tượng: `m.pitchMax` = 0,35 rad cho Axe_Figure (râu gắn đầu, giới hạn để râu không tách khỏi ngực hay xuyên thân khi đầu xoay), 0,6 cho tượng khác như cũ. Với vị trí 0 mới: dx = 6,1, dz = 10,6, khoảng ngang 12,23 m, chênh cao 6,0 − 2,15 = 3,85 → pitch 0,305 rad < 0,35, không bị cắt.
- Rìu và gốc cây là con của group nên xoay cùng tượng; `poseAxe` vẫn chạy trước nhánh quay.

#### 11.6 Vị trí chỉ số 0 mới, CAM4_SPOTS[4] mới và số liệu kiểm (Req 12.1, 12.4, 12.6 i, 12.16, 12.22)

- **Vị trí 0:** [-3.1, -3.4], yaw 0,5 (cũ [-3.6, -3.1]). Độ dịch √(0,5² + 0,3²) = 0,583 m ≤ 0,6 m. Cố định cả 3 Night, là `defs[0]` và `home[0]`.
- **`CAM4_SPOTS` trong `src/game.js`:** `[[-0.8, -2.1], [1.5, -2.3], [-1.0, 0.6], [2.2, -1.0], [-3.4, -1.4]]`. Giữ thứ tự, chỉ đổi phần tử 4 (cũ [-2.8, -1.9]). Sửa chú thích: "cách vị trí ban đầu ≥ 1,3 m (spot 4 cách vị trí 4 khoảng 1,39 m)".
- **Khoảng cách kiểm tay (tâm tới tâm):**

| Cặp | Δx, Δz | Khoảng cách | Khoảng hở sau khi trừ bán kính | Kết quả |
|---|---|---|---|---|
| Spot 4 mới – vị trí 0 mới | 0,3; 2,0 | 2,02 m | 2,02 − 0,48 (gốc cây) − 0,45 (tượng lớn nhất) = 1,09 m | Không giao Tree_Stump_Base |
| Spot 4 mới – vị trí 4 [-2.2, -0.7] | 1,2; 0,7 | 1,39 m | 1,39 − 0,45 − 0,30 = 0,64 m | Không giao |
| Spot 4 mới – vị trí 1 [-1.7, -3.7] | 1,7; 2,3 | 2,86 m | 2,86 − 0,45 − 0,49 (nửa chéo bệ Hermes) = 1,92 m | Không giao |
| Spot 4 mới – bệ ngựa (x ≥ -0,6) | 2,8 | 2,80 m | 2,35 m | Không giao |
| Spot 4 mới – tường x = -7 | 3,6 | 3,6 m | 3,15 m | OK |
| Vị trí 0 mới – vị trí 1 | 1,4; 0,3 | 1,43 m | 1,43 − 0,48 − 0,49 = 0,46 m | Không giao |
| Vị trí 0 mới – vị trí 4 | 0,9; 2,7 | 2,85 m | > 2 m | OK |
| Vị trí 0 mới – spot 0 [-0.8, -2.1] | 2,3; 1,3 | 2,64 m | > 1,7 m | OK |
| Vị trí 0 mới – bệ ngựa (x ≥ -0,6) | 2,5 | 2,5 m | 2,02 m | OK |

  Spot 4 mới không trùng vị trí ban đầu nào; vị trí 0 mới không trùng spot nào. Tường trái x = -7 cách gốc cây 3,4 m.
- **Biên che khuất và khung** (chiếu hộp bao bảo thủ, camera fov 60, (3.0, 6.0, 7.2) → (-0.3, 2.4, -2.4), tỉ lệ 384/216; số px tính trên ảnh 384 × 216):
  - Trạng thái thường và loại (a): phần nhìn thấy nhỏ nhất của MẶT ≥ 23 px, RÂU ≥ 19 px, RÌU ≥ 15 px, khố ≥ 13 px, gối ≥ 7,1 px. Cả 7 chi tiết thấy được (Req 12.22).
  - Loại (b)/(c): nhỏ nhất 3,1 px (RÂU và RÌU, khi David bị đổi vào vị trí 4, `v4=swap,3,4`); mặt, râu, rìu không bị che hoàn toàn. Hộp bao bảo thủ hơn mô hình thật nên biên thật rộng hơn. Spot 4 mới cho biên ≈ 12 px với tượng 0; tượng khác bị tượng tại spot 4 mới che gần nhất là Hermes, còn > 35 px.
  - Khung: mọi cấu hình (vị trí 0–7, spot 0–4, rìu giơ cao ở e = 1) cách mép khung ≥ 77 px; Tree_Stump_Base nằm trọn trong khung (Req 12.4, 12.27).

#### 11.7 Game_Logic và test

- Game_Logic chỉ đổi giá trị phần tử 4 của `CAM4_SPOTS`; số phần tử (5), `pickVariant(4)` và số lần gọi `rng()` không đổi.
- **Property 4 không đổi.** `tests/prop-04-variants.test.mjs` chỉ dùng `CAM4_SPOTS.length`; không test nào (`tests/*.mjs`) kiểm tọa độ cụ thể của `CAM4_SPOTS`, nên không phải sửa test.
- Tùy chọn (test ví dụ trong `tests/game.test.mjs`): `CAM4_SPOTS.length === 5`, `CAM4_SPOTS[4]` deep-equal `[-3.4, -1.4]`, và mọi spot cách 8 vị trí ban đầu ≥ 1,3 m (cần export mảng vị trí ban đầu; nếu không export thì bỏ phần này).
- Phần dựng hình (11.1–11.5) là rendering, kiểm bằng smoke thủ công, không PBT.

#### 11.8 Checklist kiểm mắt (thêm vào mục 9)

- `#night=1&scene=monitor&cam=4`: Axe_Figure tạc thô (cạnh gãy giữa mặt đẽo thấy rõ, không bo tròn), mặt dài, mũi to, gờ mày, râu tới ngực, khố liền thân, gối khuỵu nhẹ; chống rìu một tay trước thân, cán gần thẳng đứng, đầu dưới chạm mặt gốc cây, lưỡi ở trên tay, tay trái buông không chạm cán; gốc cây có vân vòng năm, nằm trọn trong khung.
- `&anom=4&v4=axe`: chuyển mượt từ chống rìu sang hai tay giơ bổ; tay luôn bám cán; rìu không xuyên râu, thân, đầu; rìu giơ cao không chạm mép khung.
- `&anom=4&v4=swap,3,4` (David vào vị trí 4): vẫn thấy mặt, râu, rìu tượng 0.
- `&anom=4&v4=move,a,,4` cho mọi `a ∈ {1, 3, 4, 5, 6, 7}`: tượng nằm ở [-3.4, -1.4], không chạm gốc cây; vẫn thấy mặt, râu, rìu tượng 0.
- `#night=3&scene=monitor&cam=4&anom=4`: chờ `cam4turn`, cả 8 Wax_Figure (kể cả người cưỡi, Axe_Figure và 2 GLB) hiện mặt Wax_Face_Style nhìn về camera, mũi tạc không xuyên mask, râu Axe_Figure không xuyên ngực; mặt sáp giữ tới khi màn hình bị phá; sau khôi phục, mặt tạc trở lại và mask ẩn.
- Đổi tên tạm `victorian_model.glb`: mask gắn đúng lên đầu bản fallback.

#### 11.9 Notebook và story (Req 3.14): không đổi

`src/notebook.js` trang 5 viết "Hồ sơ đối tượng số 9. Da cứng lại, bóng như sáp. Ảnh kẹp kèm là pho tượng cầm rìu ở phòng tượng sáp." và `narrative/story.md` viết "da cứng lại, bóng như sáp. Đối tượng số 9 chính là pho tượng cầm rìu". Cả hai khớp nghĩa "da hóa sáp" của glossary Axe_Figure và Req 3.14. Không sửa `notebook.js`, `story.md` hay test notebook.

#### 11.10 File cần sửa và rủi ro

| File | Thay đổi |
|---|---|
| `src/game.js` | `CAM4_SPOTS[4]` = [-3.4, -1.4], sửa chú thích |
| `src/world3d.js` | `createCarvedFigure`, `chisel`, Tree_Stump_Base, `makeAxe({ len, pivot })`, `poseAxe` mới + `solveArm`, `waxFaceMesh`/`makeWaxMask`, mask trong `resetStatues`/`cam4turn`, `faceAnchor` GLB, `headY0`/`pitchMax`, `defs[0]` = [-3.1, -3.4], spot phụ nhắm lại |
| `src/main.js` | Không đổi logic; chú thích `v4` ghi spot 4 mới nếu cần |
| tests | Không bắt buộc (mục 11.7) |

Rủi ro:

- **Biên 3,1 px ở loại (b)** (`v4=swap,3,4`) là số bảo thủ; nếu chơi thử thấy râu/rìu khó nhận ra, xoay yaw tượng 0 thêm 0,1–0,2 hoặc dịch thêm trong giới hạn 0,6 m (còn 0,017 m) theo hướng khác; vượt giới hạn thì phải sửa Req 12.6.
- **Mask đè mặt tạc:** nếu mũi/gờ mày GLB xuyên mask (không ẩn được `parts.face` ở GLB), tăng z của mask trong `faceAnchor`.
- **IK tay ở e trung gian** có thể vặn khuỷu lạ; nếu vậy giới hạn góc `el` ≤ 0 và chấp nhận tay hở cán ≤ 2 cm.


### 12. (MỚI – đợt 6c) Ngựa quay ngang, chỉ quay đầu, Glowing_Eyes

Mục này thực hiện Req 12.10, 12.13 (ngựa quay ngang, bệ xoay theo), 15.1, 15.6 (chỉ phần đầu quay, khôi phục), 16.4–16.9 và glossary Glowing_Eyes. Mục này thay các chỗ đánh dấu "(thay bởi 12)" ở mục 1, 5, 11.4, 11.5. Khi có mâu thuẫn, mục 12 là bản hiện hành. Chỉ sửa `src/world3d.js`.

#### 12.1 Số liệu đã tính (mô hình thật chạy trong Node)

| Đại lượng | Giá trị |
|---|---|
| Scale `k` của `equine` | 2,068 |
| Cụm ngựa ở yaw 0 (không bệ) | dài 3,92 m theo trục thân, rộng 1,71 m, cao 5,25 m |
| Đỉnh kiếm kể cả bệ | 6,27 m (< trần 7,5 m) |
| Hướng từ [0.1, -3.3] tới camera (chiếu sàn) | 0,269 rad |
| Yaw thế giới của `equine` = yaw bệ | 1,840 rad (= 0,269 + π/2): trục thân vuông góc hướng nhìn, đầu ngựa sang PHẢI màn hình (+x), ngược phía Axe_Figure |
| Phương án bị loại | −1,301 rad (đầu sang trái): đầu ngựa và kiếm lấn Hermes (chỉ số 1) và gốc cây Axe_Figure |
| Bệ | giữ 1,4 × 2,8 × 0,8, xoay 1,840 quanh tâm bệ, cạnh dài gần dọc trục x |
| Tâm bệ trong group | offset (−0,7; −2,1) trong hệ group không xoay (`group.position` = [0.1, -3.3], `group.rotation.y` = 0) → tâm thế giới (−0,6; −5,4) |
| Đặt ngựa trên bệ | equine căn giữa bệ theo trục thân; đuôi cách mép sau bệ ~0,05 m |
| Khoảng hở nhỏ nhất | 0,30 m (đã trừ bán kính chiếm chỗ 0,45 m và vật cản) với mọi vị trí 0, 1, 3–7 và mọi `CAM4_SPOTS` |
| Tường gần nhất (z = −7,5) | cách 1,05 m |
| Khung hình | \|ndc\| lớn nhất ≈ 0,67 < 0,95 |
| Phương án dự phòng | offset (0,2; −1,8), hở nhỏ nhất 0,12 m (tại `CAM4_SPOTS[1]`, do đầu ngựa ở trên cao) |

Offset (−0,7; −2,1) được chọn từ lưới quét. Khi code xong phải chạy lại script kiểm (hở, tường, trần, ndc) với mô hình thật; nếu hở < 0,15 m thì dùng phương án dự phòng.

Vì tâm bệ lệch xa `group.position`, mọi phép tính hướng camera cho đầu phải dùng vị trí THẾ GIỚI của đầu (`head.getWorldPosition`), không dùng `g.position`.

#### 12.2 `buildEquestrian` mới (Req 12.10, 12.13)

- Bỏ `BZ = -0.8` và yaw 0,25. Hằng mới: `BASE_OFF = [-0.7, -2.1]`, `YAW = 1.840`. Giữ `HEIGHT = 5.25`, `SWORD_MAX = 6.3`, `baseH = 0.8`.
- Group `pedestal` (con của `group`) đặt tại (−0,7; 0; −2,1), `rotation.y = YAW`. Bốn khối bệ hiện có đặt trong `pedestal` với tâm (0, y, 0) thay cho (0, y, BZ). `body` là con của `pedestal`, `body.position = (0, baseH, 0)`.
- `equine.rotation.y = 0` trong `body` (yaw đã nằm ở `pedestal`). Sau khi scale `k`, tính `Box3` của `equine` trong hệ `body`: căn giữa theo bề ngang bệ (`position.x -= tâm x`, trục thân nằm trên đường giữa bệ), và theo trục thân (z cục bộ): `position.z += (-1.4 + 0.05) - box.min.z` (đuôi cách mép sau bệ 0,05 m). Cụm dài 3,92 m > 2,8 m nên đầu và hai chân trước chồm vươn ra ngoài mép trước bệ ở trên cao; chân sau và đuôi nằm trên mặt bệ. Script kiểm ở 12.1 dùng đúng thứ tự này. Đặt yaw ở `pedestal` cho kết quả thế giới giống hệt `equine.rotation.y = 1.840` với bệ xoay 1,840 quanh tâm bệ, nhưng gọn hơn vì bệ và ngựa chung một hệ.
- Vòng tìm góc kiếm giữ nguyên (đỉnh kiếm ≤ `SWORD_MAX`).
- Trả thêm: `horseHead` (group pivot đầu ngựa), `horseEyes` (mảng 2 vị trí mắt trong hệ `horseHead`), `riderHead` (= `rider.head`), `heads` (danh sách đầu xoay được, mục 12.3). Giữ `riderTurn` nhưng `cam4turn` không xoay nó nữa.

**Tách đầu ngựa.** Pivot `[0; 1,86; 1,08]` trong hệ `horse` (trước scale, là đầu cổ). Tạo `horseHead = new THREE.Group()` tại pivot, con của `horse`. Chuyển khỏi `hl` (body) sang mảng `hh` dựng mesh riêng con của `horseHead` (tọa độ trừ pivot):

- ống đầu `[0,1.9,1.1]→[0,1.5,1.42]`, sphere trán `[0,1.8,1.13]`, sphere mõm `[0,1.5,1.42]`, 2 tai cone `[±0.055, 2.0, 1.06]`;
- mắt `[±0.072, 1.82, 1.2]` và lỗ mũi `[±0.035, 1.5, 1.48]` (mảng `dark`) chuyển thành `horseParts.headEyes` con của `horseHead`.
- Cổ và bờm ở lại `horseParts.body`.

**Dây cương (đã chọn):** giữ dây cương cố định trong `equine` (không tách). Khi `cam4turn` có k ≥ 0,5 thì ẩn `horseParts.reins`; `resetStatues` bật lại. Lý do: đầu ngựa quay tới ±2,0 rad thì dây cương nối hàm cũ sẽ lơ lửng; dây mảnh 0,008 × k, ẩn đi gần như không thấy trên 384 × 216, còn tách đoạn dây gần hàm vẫn bị gãy góc ở tay người cưỡi.

#### 12.3 Chỉ quay đầu trong `cam4turn` (Req 15.1, 15.6)

Bỏ hoàn toàn `g.rotation.y += …` và nhánh `riderTurn` trong `applyState`. Thân, chân, tay, vật cầm (rìu, cuốc, kiếm, vòng hoa), bệ, gốc cây và `group` giữ đúng trạng thái sau `resetStatues` + biến thể Anomaly (`poseAxe`, swap/move), tức "như ngay trước cảnh quay đầu".

**Danh sách đầu xoay được** `turnHeads` (dựng một lần trong `createCam4`, cập nhật trong callback GLB):

| Tượng | Node quay | Ghi chú |
|---|---|---|
| 0, 1, 3, 5, 6 và fallback 4/7 | `m.head` | mask là con của head nên tự theo |
| 2 – người cưỡi | `m.riderHead` | |
| 2 – ngựa | `m.horseHead` | kẹp yaw ±2,0 rad |
| GLB 4/7 | `faceAnchor` | thay cho `m.head` khi GLB nạp xong |

Mỗi phần tử `{ node, homeQ, yawMax }`, `homeQ = node.quaternion.clone()` lấy sau `poseAxe(0)`. Với Axe_Figure, `poseAxe` đặt `head.rotation` mỗi khung, nên home của đầu 0 lấy từ quaternion ngay sau `poseAxe` của khung đó (lưu vào `homeQ` trước khi quay).

**Quaternion mục tiêu** (trục +z cục bộ của đầu trỏ tới camera), tính trong hệ cha:

```js
// dùng chung: _m, _p, _c, _qT
function faceCamQuat(node, out) {
  node.parent.updateWorldMatrix(true, false);
  _m.copy(node.parent.matrixWorld).invert();
  _c.copy(camera.position).applyMatrix4(_m);        // camera trong hệ cha
  _p.copy(node.position);                           // pivot đầu trong hệ cha
  // Matrix4.lookAt(eye, target, up) dựng trục +z = eye − target; muốn +z trỏ về camera nên eye = camera
  _M.lookAt(_c, _p, _up.set(0, 1, 0).applyMatrix4(_mRot)); // _mRot = phần quay của _m
  return out.setFromRotationMatrix(_M);
}
```

`Object3D.lookAt` không dùng trực tiếp: với object thường nó cho +z trỏ tới target, nhưng làm việc theo hệ thế giới và đòi parent đã cập nhật; công thức thủ công trên tránh nhập nhằng (camera dùng −z, object dùng +z). Cách tương đương: một dummy `Object3D` cùng cha, cùng `position`, gọi `dummy.lookAt(camera.position)` (vector thế giới), rồi lấy `dummy.quaternion`. Chọn một trong hai khi code, ghi chú trong code. Vector `up` là trục y thế giới đổi sang hệ cha để đầu không bị lăn ngang.

**Trộn:** `node.quaternion.slerpQuaternions(homeQ, target, k)`, `k = ease(min(1, p / 0.35))` như cũ.

- **Không kẹp yaw** cho người và GLB: đầu vặn kiểu ma, kể cả > 90° so với thân (Req 15.1). Slerp đi đường ngắn nhất nên không vặn quá 180°.
- **Pitch:** kẹp lỏng ±1,2 rad (đổi target sang Euler `YXZ`, kẹp `x`, dựng lại). Bỏ `headY0`/`pitchMax` cũ khỏi phép tính hướng (giữ trường cho tương thích); Axe_Figure không còn giới hạn 0,35 vì râu sẽ ẩn (dưới đây).
- **Ngựa:** target của `horseHead` đổi sang Euler `YXZ` trong hệ cha, kẹp `y` về ±2,0 rad và `x` về ±1,2 rad, để đầu không gập ngược hẳn vào cổ.
- **Axe_Figure:** râu là con của head nên quay theo; khi k ≥ 0,5 ẩn `parts.beard` cùng `parts.face` (mũi, gờ mày, hốc mắt) vì mặt sáp thay thế. Chấp nhận: đầu tạc thô quay với mặt sáp phủ trước, cạnh hộp đầu có thể ló sau mép mask khi nhìn chéo.
- **Hướng tính bằng vị trí thế giới** của node (qua `parent.matrixWorld`), nên đúng cả với ngựa (tâm bệ lệch xa `group.position`) và với tượng đã swap/move.

**`resetStatues`:** sau khi trả vị trí/yaw như cũ, mọi `turnHeads[j].node.quaternion.copy(homeQ)`; `riderTurn.rotation.y = home.riderYaw` (không bao giờ đổi trong `cam4turn`); `horseParts.reins.visible = true`; `parts.beard` và `parts.face` bật lại; mask và mắt ẩn (mục 12.5). Khi CAM 4 khôi phục (Req 15.6, 16.5) stage không còn `cam4turn` nên mọi đầu về hướng ban đầu, mặt tạc hiện lại, Glowing_Eyes tắt.

#### 12.4 Mặt sáp (Req 16.4)

Giữ như mục 11.4: mask con của head (tượng code, người cưỡi) nên tự quay theo đầu đã xoay. GLB 4/7: `faceAnchor` là node quay trong `turnHeads`, cùng công thức 12.3; `group` của GLB đứng yên. Con ngựa không có mask (Req 16.4), chỉ có Glowing_Eyes.

#### 12.5 Glowing_Eyes (Req 16.7–16.9)

**Mắt trên mặt sáp.** Trong `makeWaxMask` thêm 2 mesh mắt vào group `fit` (cùng biến dạng elip với mặt):

- `CircleGeometry(0.016, 16)` (bán kính theo hệ mask trước `scale`), `MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false })`, `renderOrder = 3`.
- Vị trí theo mắt canvas: `u = (128 ± 28) / 256` (0,391 và 0,609), `v = 136 / 320 = 0,425`. Với `SphereGeometry(r = 0.126, …, phiStart = π/2 − 0.95, phiLength = 1.9, thetaStart = 0.3, thetaLength = 2.2)`, UV của three.js là `u = (phi − phiStart)/phiLength`, `v_tex = 1 − (theta − thetaStart)/thetaLength`, và canvas y tính từ trên xuống nên `v` canvas = `(theta − thetaStart)/thetaLength`:
  - `phi = phiStart + u · 1.9` → 1,363 và 1,779 rad;
  - `theta = 0.3 + 0.425 · 2.2` = 1,235 rad;
  - đỉnh cầu: `x = −r cos(phi) sin(theta)`, `y = r cos(theta)`, `z = r sin(phi) sin(theta)`, rồi dời ra ngoài theo pháp tuyến thêm 0,003 (dùng `r' = r + 0.003`). Kết quả ≈ (∓0,025; 0,042; 0,118); kiểm trên ảnh rằng mắt trắng nằm đúng tâm hốc mắt, lệch thì chỉnh `u` của mắt trái/phải (texture lật x tùy hướng nhìn).
  - Xoay đĩa cho pháp tuyến trùng hướng xuyên tâm: `eye.lookAt` theo điểm cách tâm gấp đôi (trong hệ `fit`) hoặc đặt quaternion từ `(0,0,1)` tới vector đỉnh chuẩn hóa.
- Quầng sáng: thêm `Circle` r = 0,016 × 2,2, cùng material kiểu trên nhưng opacity = 0,35·k, `renderOrder = 3`, lùi 0,001 sau mắt.
- `makeWaxMask` trả thêm `eyes: [mat mắt, mat quầng]`.

**Mắt ngựa.** 2 mesh `CircleGeometry(0.03, 16)` (trước scale `k`) cùng material kiểu mắt, con của `horseHead`, tại vị trí mắt ngựa `[±0.072, 1.82, 1.2]` trừ pivot, dời ra ngoài thêm 0,01 theo hướng ±x; đĩa quay ra hai bên (pháp tuyến ≈ (±1, 0, 0,3) chuẩn hóa). Camera thấy trọn một bên ngựa nên thấy ít nhất một mắt; khi đầu quay về camera thấy được cả hai ở góc chéo. Thêm quầng r gấp 2,2 như trên. Lưu vào `m.horseGlow`.

**Độ sáng.** Trong `cam4turn`: `opacity mắt = k`, quầng `0,35·k`, `visible = true`; k đạt 1 sau ~35% pha và giữ 1 tới hết cảnh quay đầu và phá hủy (Req 16.7). Không có thành phần `sin(t)` hay ngẫu nhiên, nên không nhấp nháy, kể cả khi Reduced_Flash_Mode bật (Req 16.9); không đọc `settings.reducedFlash` vì hành vi đã ổn định. Rung camera cuối pha (`turnP > 0.7`) không đổi độ sáng mắt. Ngoài `cam4turn` mắt `visible = false`, opacity 0 (Req 16.6).

**Sáng nhất sau CCTV_Filter (Req 16.8).** Mắt dùng `MeshBasicMaterial` trắng, `toneMapped: false`, `fog: false`, nên màu 1,0 vào shader CCTV; với `g = (1 − 0,04) · 1,35` rồi kẹp 1, mắt ra trắng tuyệt đối. Mặt sáp dùng `color 0xd8` (0,847) nhân texture ≤ 1, nên mọi điểm của mặt < 0,85 trước hậu kỳ và tối hơn mắt sau cùng phép biến đổi đơn điệu. Đầu ngựa dùng `MeshStandardMaterial` có ánh sáng, cũng tối hơn 1,0 ở vùng quanh mắt. Kiểm bằng mắt (mục 12.6).

**Ngân sách:** thêm 8 × 4 + 4 = 36 mesh nhỏ (~16 tam giác mỗi đĩa), ẩn ngoài `cam4turn`.

#### 12.6 Checklist kiểm mắt (thay phần `cam4turn` ở mục 9 và 11.8)

- `#night=1&scene=monitor&cam=4`: ngựa quay ngang, thấy trọn một bên thân từ đầu tới đuôi (đầu, thân, 2 chân trước chồm, 2 chân sau, đuôi); đầu ngựa ở bên phải màn hình; bệ xoay theo, không đụng tượng nào ở vị trí 0, 1, 3–7; ngựa, kiếm và bệ không chạm mép khung; không lấn Hermes, gốc cây.
- `&anom=4&v4=move,a,,s` với `a ∈ {1,3,4,5,6,7}`, `s ∈ 0..4` (đặc biệt `s = 0, 1`): tượng di động không đụng bệ ngựa mới.
- `#night=3&scene=monitor&cam=4&anom=4`, chờ pha quay đầu:
  - thân, tay, chân, vật cầm, bệ của mọi tượng đứng yên, chỉ đầu quay; có đầu vặn > 90° so với thân;
  - mặt sáp hiện, 2 mắt trắng chói là điểm sáng nhất trên mặt;
  - đầu người cưỡi và đầu ngựa quay về camera, thân người cưỡi và ngựa không xoay; mắt ngựa sáng; dây cương ẩn;
  - Axe_Figure: râu và mặt tạc ẩn khi mặt sáp hiện; GLB 4/7: mặt sáp và mắt nhìn thẳng ống kính.
  - Sau 60 s khôi phục: mọi đầu về hướng cũ, mặt tạc, râu, dây cương hiện lại, mắt tắt.
- Lặp lại với `&anom=4&v4=axe` (rìu đang giơ giữ nguyên khi quay đầu) và `v4=swap,3,4`.
- Bật Reduced_Flash_Mode: mắt sáng dần đều rồi đứng yên, không nhấp nháy.
- Đổi tên tạm `victorian_model.glb`: fallback 4/7 quay đầu bằng `m.head`, mắt đúng vị trí.

#### 12.7 File và rủi ro

| File | Thay đổi |
|---|---|
| `src/world3d.js` | `buildEquestrian` (pedestal xoay 1,840, offset (−0,7; −2,1), tách `horseHead`, mắt ngựa, trả `horseHead`/`horseEyes`/`riderHead`); `makeWaxMask` thêm mắt + quầng; `createCam4`: `turnHeads`, `faceCamQuat`, nhánh `cam4turn` chỉ quay đầu, ẩn râu/dây cương, `resetStatues` trả `homeQ`; callback GLB đưa `faceAnchor` vào `turnHeads` |
| `src/game.js`, `src/main.js`, tests | Không đổi (Game_Logic, `CAM4_FIXED`, `CAM4_SPOTS` giữ nguyên; `npm test` phải pass) |

Không thêm property test: thay đổi là rendering trong world3d.js.

Rủi ro:

- **Pivot đầu GLB:** GLB không tách được đầu nên chỉ `faceAnchor` (mask + mắt) quay, đầu mô hình đứng yên phía sau (Req 15.1 cho phép tối thiểu này). Nếu mask lệch khỏi đầu GLB khi quay > 90°, tăng z mask hoặc thu `faceAnchor` vào tâm bbox đầu.
- **Dây cương:** ẩn khi k ≥ 0,5 có thể thấy "biến mất"; nếu chơi thử thấy rõ, mờ dần theo k thay vì ẩn bước.
- **Mask xuyên khi vặn cổ:** đầu quay > 90° thì mask có thể chạm vai/cổ áo hoặc mũ; mask vẽ `renderOrder 2`, mắt `depthWrite false` nên không mất mắt, nhưng có thể thấy thân xuyên mặt. Chấp nhận nếu chỉ thoáng qua; nếu không, nhích mask ra +z 0,01–0,02.
- **Số liệu bệ:** offset (−0,7; −2,1) chọn từ lưới quét; phải kiểm lại bằng script với mô hình thật sau khi code, dùng phương án dự phòng (0,2; −1,8) nếu cần.
- **Công thức lookAt:** nhầm dấu trục làm đầu quay lưng về camera; kiểm ngay ở tượng 5 (gần camera) trước khi chỉnh tượng khác.

### 13. (MỚI – đợt 7/8) Đồng bộ với nhánh ai-game2

Mục này ghi lại trạng thái code thật trên nhánh `ai-game2` mà các mục 14–17 dựa vào, và thay các chỗ đánh dấu "(thay bởi 13)" ở phần đầu tài liệu. Khi có mâu thuẫn, mục 13–17 là bản hiện hành. Mục 13 chỉ mô tả, không yêu cầu sửa code.

#### 13.1 Các chỗ cũ bị thay

| Chỗ cũ | Giá trị cũ | Hiện hành |
|---|---|---|
| Khối hằng số `NIGHTS` (mục 1) | `duration` 300/180/150 | 300/270/300 (`game.js` dòng 3–9; Req 5.1, 22.2)
 |
| Property 1 | `timeLeft = [300,180,150][n-1]` | `[300,270,300][n-1]`; `cfg.need` giữ `[2,4,6]` |
| Property 5 | báo cáo đúng khi Visibility ≥ 0,5 | báo cáo đúng khi `age ≥ REPORT_MIN_AGE = 0.5` (`game.js` l.75, `isReportable` l.507), không phụ thuộc Visibility tức thời (Req 7.1) |
| Testing Strategy | một file `tests/game.props.test.mjs` | mỗi property một file `tests/prop-NN-<tên>.test.mjs` (đã có prop-01..prop-14), dòng đầu `// Feature: night-shift-horror, Property N: <tiêu đề>`; property mới đánh số từ 15 |

#### 13.2 Điểm neo trong code (dùng cho mục 14–15)

**`src/game.js`**

| Hàm / hằng | Dòng | Ghi chú |
|---|---|---|
| `NIGHTS` | 3–9 | 300/270/300 |
| `REPORT_MIN_AGE` | 75 | 0,5 |
| `newGame` | 84 | đặt lại toàn game |
| `startNight` | 127 | gọi `resetNightState` (l.134) |
| `isActive(cam)` | 183 | hiện chỉ xử lý riêng CAM 4 |
| `update(dt)` | 192–266 | thứ tự dưới đây |
| `night3Deadline(cam)` | 268 | dùng trong vòng tuổi để miễn Lifetime |
| `applyNight3Deadlines` | 274 | thứ tự 5 → 3 → 4 |
| `destroyCam4` / `restoreCam4` | 300 / 318 | |
| `report` | 446 | trả `busy` khi `painting` hoặc Lunge |
| `toggleBrain` | 479 | |
| `setWatching` | 491 | ghi `this.watching` |
| `isReportable` / `visOf` | 507 / 518 | |
| `feedState(cam)` | 525 | có `stageT` |

Thứ tự hiện tại trong `update(dt)`: (1) timer, Paralysis → (2) `painting` → (3) `cam4turn` tăng `turnT` → (4) vòng tuổi Anomaly, xóa theo Lifetime trừ khi `night3Deadline` trả hạn → (5) sinh Anomaly → (6) Fly_Brain bắt (chỉ khi `stage == null`) → (7) CAM 4 outage và `tickRoam` → (8) `applyNight3Deadlines` → (9) `checkEnd`.

**`src/main.js`**: `guardsPhoto` (Image cố định `guards_photo.jpg`, l.21); `activate('painting')` l.292–301 vẽ ảnh vào canvas
, fallback `art.painting_zoom`; `music.setCamera(cam, destroyed4)` ở l.62/369/399/601; `startGame` l.411 → `game.newGame`; `beginNight(n)` l.425 hiện Night_Intro_Screen; `enterNight(n)` l.438 gọi `game.startNight`; `finishEnding` l.559 cho RETRY → `beginNight(retry)`; bảng `emit` l.576–630, Toast `brain_lost` cố định chuỗi CAM 4 ở l.598; handler `won` ~l.604 dựng chữ END OF NIGHT; overlay feed và `drawNoSignal` ~l.760–800; `debugBoot` l.1020–1110.

**`src/feeds.js`**: `NAMES` tĩnh; `camName`, `overlay`, `drawNoSignal` đọc thẳng `NAMES`.

**`src/music.js`**: `setCamera` l.150–160 có trạng thái `'dead4'` (lớp `static_loop`).

**`src/audio.js`**: `smash()` l.221 (Audio_Bus entity).

**`src/world3d.js`**: `makeView(camera)` l.2784 chụp `fov0` lúc tạo; `CAM1_BUSH_SPOTS` l.3093; `createCam1` l.3100–3345 (camera fov 52 tại (−6.5; 5.2; 5.5) nhìn (2.5; 1.8; −6); nền 44×40 tâm (2; −4); mặt tiền x −5..13, z −9..−16; hàng rào x = −3.2, z 1..−9.6; cây (−5.5; −3.5); 2 đèn (−1.4; −6.3), (7.2; −0.2); hộp mưa x −8..12, z −10..5; `placeArm`; Rake `makeRoamFigure(scene, camera, [3.2, -3.4], 11, renderer, 'rake')` l.3317 tính `rest/near/hit` từ camera lúc dựng; `render(v, t, active, state)` ~l.3320–3343). `createRoom` l.2436: plane Staff_Photo `pMat` tại (−1.0; 1.55; −2.098), `TextureLoader` nạp `guards_photo.jpg` l.2578; API `room3d` trả ở l.2691 chưa có `setStaffPhoto`. Mẫu nạp Garden_Figure: `createCam5` l.4464–4468 (`rigged/creepy_mannequin.glb` → `props/creepy_mannequin.glb`).

#### 13.3 Lỗi đã biết (chỉ ghi chú, không thuộc phạm vi đợt này)

- `glitchAt = -1e9` (l.1954) được đọc ở l.2172: biểu thức dùng nó cần kiểm lại khi đụng tới CAM 4.
- Regex `/dbgcam4=/` chạy mỗi lần render CAM 4 (l.2157): nên đọc một lần lúc dựng.
- Kiếm (sabre) bị ẩn cùng `c01` khi `loadRider` (~l.1885) lỗi.
- Rake và Mandela không có fallback dựng bằng code khi GLB lỗi (lệch Req 21.4).
- `src/_tmpw3d.js` là file tạm còn bị git theo dõi; nên xóa ở một commit riêng.

### 14. (MỚI – đợt 7; cập nhật – đợt 7b) Tình tiết E: Staff_Photo theo đêm và Night_Reveal

Thực hiện Req 25.1–25.14. Phần thuần nằm trong file mới `src/story.js` để test được trong Node mà không kéo Three.js; `game.js` không đổi vì Staff_Photo và Night_Reveal không ảnh hưởng luật chơi.

#### 14.1 `src/story.js`

```js
export const STAFF_PHOTOS = {
  4: 'assets/textures/guards_photo_v2.jpg', // Staff_Photo_4 (placeholder, ảnh do nhóm tạo sau)
  5: 'assets/textures/guards_photo_v3.jpg', // Staff_Photo_5 (placeholder)
  legacy: 'assets/textures/guards_photo.jpg', // (cập nhật – đợt 7b) Staff_Photo_Legacy, ảnh gốc có từ trước
};
// Req 25.1: chỉ theo số thứ tự Night
export function staffPhotoVersion(night) { return night === 1 ? 4 : 5; }
// Req 25.4, 25.5 (cập nhật – đợt 7b): loaded = { 4: bool, 5: bool, legacy: bool } (ảnh đã tải xong, không lỗi)
// Trả 5 | 4 | 'legacy' | null; key thiếu trong loaded coi như false
export function resolveStaffPhoto(night, loaded) {
  const v = staffPhotoVersion(night);
  if (v === 5 && loaded[5]) return 5;
  if (loaded[4]) return 4;          // Đêm 1 bắt đầu từ đây, không bao giờ trả 5
  if (loaded.legacy) return 'legacy';
  return null;                      // null = chân dung vẽ bằng code
}
export const NIGHT_REVEALS = {
  1: ['In the desk drawer, a half-burnt scrap from an earlier guard:',
      '"...three nights... don\'t press the red button unless... they learn from you... count the guards in the pho..."'],
  2: ['Clipped to the shift roster, a pay slip:',
      'SUBJECT – MINH – NIGHT 2/3 – PAYMENT PENDING'],
};
export function nightReveal(night, won) { return won ? (NIGHT_REVEALS[night] ?? null) : null; }
```

- `staffPhotoVersion` và `nightReveal` chỉ nhận `night` (và `won`), không nhận Brain_Charges, số lần thử lại, Cam1_Mode hay CAM1_Destroyed, nên Req 25.1, 25.11 và 25.14 đúng theo chữ ký hàm.
- Đêm 3 không có mục trong `NIGHT_REVEALS` (Req 25.12); `won = false` luôn trả `null` (Req 25.13).
- Dấu "–" ở dòng Đêm 2 là U+2013; dấu ba chấm là ba ký tự `.` như văn bản yêu cầu. Test so khớp từng ký tự.
- (cập nhật – đợt 7b) Chuỗi dự phòng là 5 → 4 → `'legacy'` → `null`. Dùng key chuỗi `'legacy'` thay vì số để không nhầm với số người trong ảnh; `staffPhotoVersion` không đổi vì Staff_Photo_Legacy không phải một Staff_Photo_Version (Req 25.1). Lý do: khi `guards_photo_v2.jpg`, `guards_photo_v3.jpg` chưa được cung cấp, chuỗi cũ rơi thẳng về chân dung vẽ bằng code và tường mất ảnh thật.

#### 14.2 Nạp ảnh (main.js, world3d.js)

(cập nhật – đợt 7b) Bản hiện hành: main.js nạp ba `Image` thay vì hai: `staffImgs = {4: new Image(), 5: new Image(), legacy: new Image()}` với `src = STAFF_PHOTOS[k]`; `staffLoaded = {4:false, 5:false, legacy:false}`, cùng quy tắc `onload`/`onerror` như dưới. world3d.js `setStaffPhoto(version, img)` nhận `version ∈ {5, 4, 'legacy', null}`: ba giá trị khác `null` đều dựng `new THREE.Texture(img)` (`needsUpdate = true`, colorSpace như texture cũ, cache theo `version`); `null` dùng canvas code. Gạch đầu dòng dưới đây là mô tả đợt 7, phần nào mâu thuẫn thì theo đoạn này.

- main.js: thay `guardsPhoto` cố định bằng hai `Image` nạp sớm lúc khởi động: `staffImgs = {4: new Image(), 5: new Image()}` với `src = STAFF_PHOTOS[v]`; `staffLoaded = {4:false, 5:false}` đặt `true` trong `onload`, giữ `false` khi `onerror` (không Toast, không log lỗi ra màn hình; Req 25.4–25.5).
- world3d.js `createRoom`: thay `TextureLoader` nạp `guards_photo.jpg` (l.2578) bằng việc nạp hai texture theo `STAFF_PHOTOS`, cộng một `CanvasTexture` chân dung vẽ bằng code hiện có làm bản dự phòng. Trả thêm trong API `room3d` (l.2691): `setStaffPhoto(versionOrNull)` gán `pMat.map` = texture 4, 5 hoặc canvas code, rồi `pMat.needsUpdate = true`.
- Trạng thái "đã tải" dùng một nguồn: main.js truyền `staffLoaded` vào `resolveStaffPhoto`. Texture của Three.js dùng chung URL nên trình duyệt lấy từ cache; nếu texture chưa xong mà `Image` đã xong thì texture vẫn lên sau vài khung, chấp nhận được vì Room chưa hiện trong Night_Intro_Screen. Phương án chặt hơn (tùy chọn): tạo texture từ chính `staffImgs[v]` (`new THREE.Texture(img); needsUpdate = true`) để hai nơi chắc chắn cùng ảnh.

#### 14.3 Chốt ảnh mỗi Night (Req 25.2, 25.3)

Trong `enterNight(n)` (l.438), trước `game.startNight(n)` và trước khung hình Room đầu tiên:

```js
nightPhoto = resolveStaffPhoto(n, staffLoaded);   // chốt cho cả Night
room3d?.setStaffPhoto(nightPhoto, nightPhoto ? staffImgs[nightPhoto] : null);   // (cập nhật – đợt 7b) nightPhoto ∈ {5, 4, 'legacy', null}
```

`activate('painting')` (
l.292–301, Zoom_Modal "PHOTO: THE GUARDS") vẽ `staffImgs[nightPhoto]` nếu `nightPhoto` khác `null` (kể cả `'legacy'`, nên modal hiện Staff_Photo_Legacy khi tường hiện ảnh đó; cập nhật – đợt 7b), ngược lại vẽ `art.painting_zoom`. Vì `nightPhoto` chỉ được gán trong `enterNight`, ảnh tường và ảnh modal luôn giống nhau và không đổi giữa Night kể cả khi ảnh 5 tải xong muộn (Req 25.3). Mọi đường vào Night (START, PLAY AGAIN FROM NIGHT 1, GO TO NIGHT N+1, RETRY NIGHT N) đều đi qua `beginNight → enterNight`, nên không cần xử lý riêng. Zoom_Modal giữ tiêu đề "PHOTO: THE GUARDS", không thêm chú thích (Req 25.6). Yêu cầu bảng tên không đọc được là việc của ảnh, kiểm bằng mắt.

Bản 2.5D `?2d` không có `room3d`: chỉ modal dùng `nightPhoto`; gọi `room3d?.setStaffPhoto` an toàn.

#### 14.4 Night_Result_Screen (Req 25.7–25.9)

Handler `won` (~l.604) dựng nội dung theo thứ tự:

1. "Dawn breaks. Minh survived one more night."
2. "But tomorrow night there will be more."
3. Khối Night_Reveal (nếu `nightReveal(night, true)` khác `null`): một `<div class="reveal">` chứa mỗi dòng trong một `<p>` riêng, chèn bằng `textContent` (không dùng `innerHTML` để giữ nguyên dấu ngoặc kép). Kiểu chữ Burnt_Notes: chữ nghiêng, màu nâu xám, nền giấy cháy (gradient), không animation gõ chữ để hiện ngay cùng màn hình.
4. "Fly brain charges left: X/5."
5. Nút "GO TO NIGHT N+1", bật ngay (không `disabled`, không trễ).

Đêm 3 thắng đi thẳng Good_Ending như hiện có nên không chạm handler này với `night = 3` (Req 25.12). Màn hình thua không gọi `nightReveal` (Req 25.13).

**Bố cục 1280×720:** `#screenText` giữ `max-height` không đổi; khối `.reveal` có `font-size` nhỏ hơn đoạn văn chính (~0,9em), `margin` dọc ≤ 12 px. Kiểm thủ công: cửa sổ 1280×720 (DevTools device mode), `document.scrollingElement.scrollHeight <= innerHeight` và nút nằm trọn trong viewport ở Đêm 1 và Đêm 2.

#### 14.5 File

| File | Thay đổi |
|---|---|
| `src/story.js` (mới) | `STAFF_PHOTOS`, `staffPhotoVersion`, `resolveStaffPhoto`, `NIGHT_REVEALS`, `nightReveal` |
| `src/main.js` | nạp 3 ảnh (4, 5, `legacy`; cập nhật – đợt 7b), `nightPhoto` chốt trong `enterNight`, `activate('painting')` dùng `nightPhoto`, handler `won` chèn Night_Reveal |
| `src/world3d.js` | `createRoom` dựng texture từ `Image` của main.js + canvas dự phòng, API `setStaffPhoto(version, img)` nhận 5, 4, `'legacy'`, `null` (cập nhật – đợt 7b) |
| `assets/textures/guards_photo_v2.jpg`, `guards_photo_v3.jpg` | ảnh placeholder (có thể chép `guards_photo.jpg` tạm thời) |
| CSS `.reveal` | kiểu Burnt_Notes |

### 15. (MỚI – đợt 8/8b/8c) CAM 1 bị phá, Watch_Deadline và Hidden_Camera CAM 1.1

Thực hiện Req 26, 15.34–15.36, 4.6–4.8, 4.17, 6.7, 8.14–8.16, 9.4, 20.1, 22.4, 24.3. Mọi luật có tính giờ nằm trong `Game.update(dt)` như quyết định chính số 1, nên Pause dừng cả Cam1_Smash và Watch_Time mà không cần code riêng (Req 20.1).

#### 15.1 Hằng số và trạng thái mới (`game.js`)

```js
export const CAM1_DEADLINE = 15;   // Req 26.3
export const CAM1_SMASH = 1.5;     // Req 26.5, 26.6
export const WATCH_DEADLINE = 5;   // Req 26.25, 15.35
```

| Trường | Kiểu | Đặt lại | Ý nghĩa |
|---|---|---|---|
| `cam1` | `{destroyed: bool, smashT: number}` | `resetNightState` | CAM1_Destroyed; `smashT` là bộ đếm Cam1_Smash của Anomaly đang ở `cam1smash` |
| `cam1Mode` | `'original' \| 'hidden'` | `newGame` → `'original'` | Cam1_Mode |
| `cam1ModeAtStart` | như trên | lưu trong `startNight` | snapshot cho RETRY (Req 26.14) |
| `hiddenSinceNight` | `number \| null` | `newGame` → `null` | Night đầu tiên dùng hidden; dòng intro hiện khi `night === hiddenSinceNight` (Req 26.15) |
| `brainLostCam1` | `number` | `newGame` → 0 | Fly_Brain mất do CAM1_Destroyed (Req 8.15) |
| `a.watchT` | `number` (mỗi Anoma
ly) | khởi tạo 0 trong `spawn` | Watch_Time (Req 26.25, 15.35) |

`startNight(n)`: `cam1ModeAtStart = cam1Mode` trước `resetNightState`. RETRY gọi `startNight(n)` sau khi đặt `cam1Mode = cam1ModeAtStart` (main.js gọi `game.retryNight(n)` hoặc `startNight(n, {retry:true})`; chọn một khi code). `newGame`: `cam1Mode='original'`, `hiddenSinceNight=null`, `brainLostCam1=0`.

Luật CAM 1 gốc áp dụng khi `cam1Rules() = night <= 2 && cam1Mode === 'original'` (Req 26.2, 26.21).

#### 15.2 Chèn vào `update(dt)`

1. Bước (3), cạnh `cam4turn`: nếu Anomaly CAM 1 có `stage === 'cam1smash'` thì `cam1.smashT += dt`; khi `smashT >= CAM1_SMASH` gọi `destroyCam1()`.
2. (thay bởi 19.2: thêm điều kiện Visibility ≥ 0,5) Bước (4), vòng tuổi: với Anomaly `!caught && stage == null` và `watching === cam`, cộng `a.watchT += dt` khi `(cam === 1 && cam1Rules()) || (cam === 4 && night === 3)`. Không xét zoom/pan (Req 4.17). Đổi camera hoặc rời Monitor_View chỉ làm `watching` khác, `watchT` giữ nguyên.
3. Miễn Lifetime: thay `night3Deadline(cam)` bằng `deadlineOf(cam, a)`: trả hạn của luật Đêm 3 như cũ, hoặc `CAM1_DEADLINE` khi `cam === 1 && cam1Rules() && !a.caught`. Anomaly có hạn không bị xóa theo Lifetime (Req 6.7).
4. Bước (8): thêm `applyCam1Rule()` ngay trước `applyNight3Deadlines()`: nếu `cam1Rules()`, Anomaly CAM 1 `!caught && stage == null` và `(a.age >= CAM1_DEADLINE || a.watchT >= WATCH_DEADLINE)` → `stage='cam1smash'`, `cam1.smashT = 0`, emit `cam1_smash {cam:1}`. Vì `stage` khác `null` sau lần đầu, Anomaly vào stage tối đa một lần.
5. Trong `applyNight3Deadlines`, điều kiện CAM 4 đổi thành `a.age >= CAM4_DEADLINE || a.watchT >= WATCH_DEADLINE` (Req 15.35).
6. Fly_Brain (bước 6) đã chỉ bắt khi `stage == null`, nên không bắt Anomaly `cam1smash` (Req 8.16).

`destroyCam1()`: xóa Anomaly CAM 1 (không tăng `reported`), xóa Brain_Alert CAM 1; nếu `armed.has(1)` thì `armed.delete(1)`, `brainLostCam1++`, emit `brain_lost {cam:1}`; `cam1.destroyed = true`, `cam1.smashT = 0`; emit `cam1_destroyed`.

`isActive(cam)`: thêm `cam === 1 && cam1.destroyed → false`. Sinh Anomaly đã dùng `isFree`/`isActive` nên tự loại CAM 1. `tickRoam` không lên lịch Roaming_Scare cho CAM1_Destroyed (chỉ CAM4_Destroyed khởi động roam). `report(1)` khi không hoạt động trả no-signal như CAM 4 (không Paralysis); khi Anomaly CAM 1 ở `cam1smash` trả `{ok:false, reason:'busy'}`.

**Night kết thúc giữa Cam1_Smash (Req 26.24, 26.1):** `checkEnd` → `win/lose` không gọi `destroyCam1`; `loseArmedBrains` xử lý Fly_Brain theo Req 8.13; `resetNightState` ở Night sau xóa `cam1` và stage. `win()` đọc `cam1.destroyed` thật: nếu `true && night < 3 && cam1Mode === 'original'` thì `cam1Mode='hidden'`, `hiddenSinceNight = night + 1`.

`feedState(1)` thêm `mode: cam1Mode`, `smashT`, `destroyed`.

#### 15.3 Rendering CAM 1 (`world3d.js`)

- `createCam1` trả thêm `setMode(mode)`. Tạo camera thứ hai `hiddenCam` (đề xuất ban đầu: fov 60, pos (11; 2.6; 4), lookAt (1; 1.0; −4)) với `makeView(hiddenCam)` riêng. Pose này PHẢI được kiểm bằng script tạm trong Node: toàn thân Garden_Figure (cao 1,8 m) ở cả 8 Garden_Spot có |ndc| < 0,9, không bị che hoàn toàn (raycast tới đầu/ngực/chân), và thấy một phần mặt tiền và bụi cây; sai thì chỉnh pose.
- `GARDEN_SPOTS` (xuất từ `game.js`, đề xuất): `[[-1.0,0.2],[0.8,-1.8],[2.6,0.6],[4.2,-2.4],[5.6,0.0],[3.0,-4.8],[7.6,-3.6],[-0.4,-4.0]]`, nằm trong nền và hộp mưa, cách hàng rào, cây, đèn ≥ 0,8 m. `pickVariant(1)` khi hidden chọn đều 0..7 (Req 26.18).
- Garden_Figure: nạp như `createCam5` (rigged → props → `createMannequin`), clone, tư thế giơ tay (clip nếu có, không thì xoay xương cánh tay trên; fallback `poseMannequin` nâng `shL/shR`). Hiện theo Visibility bằng opacity/scale như `placeArm`.
- Cam1_Smash theo `smashT`: 0–0,35 s Glowing_Eyes sáng dần tới tối đa; 0,2–0,9 s cánh tay vươn về ống kính; 0,9–1,1 s bàn tay phóng to ≥ 50% khung, đập lúc ~1,0 s; từ 1,0 s overlay vết nứt + chớp nhân `flashScale` (≤ 0,5 khi Reduced_Flash_Mode); 1,2–1,5 s nhiễu tăng tới đầy. Glowing_Eyes: hai đĩa `CircleGeometry` + quầng, `MeshBasicMaterial toneMapped:false` (mục 12.5), đặt trong bóng bụi cây đã chọn quay về camera, độ sáng chỉ là hàm của `smashT`.
- Rake ở hidden: `makeRoamFigure` thứ hai bám `hiddenCam`, điểm đứng đề xuất [5.0, −1.0] (kiểm lại cùng script). `render` chọn camera, view và Rake theo `state.mode`.

#### 15.4 main.js, feeds.js, music.js, audio.js

- `emit`: `cam1_smash` → `sfx.lensHit()` nếu `watching === 1`; `cam1_destroyed` → `sfx.smash()`, impact, `fx.noise = 1` giảm về thường trong ≤ 1 s, Toast "CAM 1 destroyed" 3 s, `music.setCamera` với `'dead1'` nếu đang xem CAM 1; `brain_lost` → Toast `` `Fly brain lost on CAM ${d.cam}` `` (thay chuỗi cố định l.598).
- Night_Intro_Screen: thêm dòng "CAM 1 was destroyed. A hidden backup camera now covers the courtyard." khi `game.cam1Mode === 'hidden' && n === game.hiddenSinceNight`.
- `feeds.js`: `camName(cam, mode)`; CAM 1 hidden → "CAM 1.1 - HIDDEN"; No_Signal "CAM 1  NO SIGNAL" / "CAM 1.1  NO SIGNAL".
- `music.js setCamera`: thêm `'dead1'` dùng `static_loop`. `audio.js`: thêm `lensHit()` (tone thấp + noise ngắn, bus entity).
- `debugBoot`: `cam1=destroyed`, `cam1=smash`, `cam1mode=hidden`.
- Watch_Time không có UI nào (Req 15.36).

### 16. (MỚI – đợt 7/8) Correctness Properties bổ sung

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

#### Property 15: Hạn chót CAM 1 (file `tests/prop-15-cam1-deadline.test.mjs`)

*For any* seed ở Đêm 1–2 với Cam1_Mode original, một Anomaly CAM 1 không bị báo cáo, không bị bắt và không bị xem vào `cam1smash` đúng khi `age` đạt 15 (sai số một `dt`), không sớm hơn, và không bị xóa theo Lifetime; *for any* seed ở Đêm 3 hoặc Cam1_Mode hidden, Anomaly CAM 1 bị xóa theo Lifetime và không bao giờ vào `cam1smash`.

**Validates: Requirements 26.2, 26.3, 26.21, 6.7, 22.4**

#### Property 16: Tích lũy Watch_Time (file `tests/prop-16-watch-time.test.mjs`)

*For any* chuỗi `setWatching`/`tick`/pause, `watchT` của Anomaly khớp mô hình tham chiếu: chỉ tăng khi `watching === cam`, đang chơi, không tạm dừng, `stage == null`, `!caught`; giữ nguyên (không đặt lại) khi rời camera; Anomaly vào stage khi `watchT` đạt 5 trước `age` 15; zoom/pan không ảnh hưởng.

**Validates: Requirements 26.25, 15.35, 4.17, 20.1**

#### Property 17: Điều kiện nào đến trước và phá tối đa một lần (file `tests/prop-17-first-of-single.test.mjs`)

*For any* seed và chuỗi thao tác, mỗi Anomaly vào stage phá hủy tối đa một lần, có tối đa một `cam1_destroyed` mỗi Night, và luật Watch_Deadline của CAM 4 chỉ kích hoạt ở Đêm 3.

**Validates: Requirements 26.3, 26.7, 15.35**

#### Property 18: Hệ quả CAM1_Destroyed (file `tests/prop-18-cam1-destroyed.test.mjs`)

*For any* trạng thái sau `cam1_destroyed`, đến hết Night: `isActive(1) === false`, không Anomaly nào sinh trên CAM 1, không Roaming_Scare do CAM 1, `report(1)` trả no-signal và không đặt Paralysis; trong `cam1smash`, `report(1)` trả `busy` và không đổi Paralysis, `reported`, `smashT`.

**Validates: Requirements 26.6, 26.7, 26.11, 4.8, 7.4**

#### Property 19: Bất biến Brain_Charges mở rộng (file `tests/prop-19-brain-invariant-cam1.test.mjs`)

*For any* seed và chu
ỗi thao tác qua nhiều Night có CAM1_Destroyed và CAM4_Destroyed, sau mỗi bước `brainLeft + armed.size + brainCaught + brainLostCam4 + brainLostCam1 + brainLostNight === 5`; Fly_Brain không bao giờ bắt Anomaly ở `cam1smash`; `brain_lost` mang `{cam}` đúng camera.

**Validates: Requirements 8.10, 8.14, 8.15, 8.16**

#### Property 20: Cam1_Mode qua các Night (file `tests/prop-20-cam1-mode.test.mjs`)

*For any* chuỗi kết quả Night (thắng/thua/retry/newGame) và thời điểm phá: thắng Đêm 1–2 có CAM1_Destroyed → `cam1Mode='hidden'` cho mọi Night sau và `hiddenSinceNight = night + 1`; RETRY khôi phục `cam1ModeAtStart`; `newGame` đặt `'original'`; khi hidden không bao giờ có `cam1smash` hay CAM1_Destroyed.

**Validates: Requirements 26.12, 26.13, 26.14, 26.15, 26.21**

#### Property 21: Night kết thúc giữa Cam1_Smash (file `tests/prop-21-end-during-smash.test.mjs`)

*For any* trạng thái có Anomaly ở `cam1smash` mà Night thắng, thua hoặc bị bỏ trước khi `smashT` đạt 1,5: không có `cam1_destroyed`, `cam1.destroyed === false`, Cam1_Mode không đổi, Fly_Brain trên CAM 1 tính vào `brainLostNight`.

**Validates: Requirements 26.1, 26.24**

#### Property 22: Phiên bản Staff_Photo (file `tests/prop-22-staff-photo.test.mjs`)

*For any* `night ∈ {1,2,3}` và mọi `loaded = {4, 5, legacy} ∈ {true,false}³` (cập nhật – đợt 7b): `staffPhotoVersion(night)` là 4 khi `night=1`, 5 khi khác; `resolveStaffPhoto` trả 5 chỉ khi `night ≥ 2 && loaded[5]`, trả 4 khi (không trả 5) và `loaded[4]`, trả `'legacy'` khi (không trả 5 hay 4) và `loaded.legacy`, ngược lại `null`; với `night=1` không bao giờ trả 5; thiếu key `legacy` trong `loaded` cho cùng kết quả như `legacy = false`.

**Validates: Requirements 25.1, 25.2, 25.4, 25.5, 25.14**

#### Property 23: Night_Reveal xác định (file `tests/prop-23-night-reveal.test.mjs`)

*For any* `night` và `won`, `nightReveal` trả đúng hai dòng nguyên văn của Req 25.7 (Đêm 1) hoặc 25.8 (Đêm 2) khi thắng, `null` cho Đêm 3 hoặc khi thua; gọi lặp lại cho cùng đầu vào trả cùng kết quả.

**Validates: Requirements 25.7, 25.8, 25.11, 25.12, 25.13**

### 17. (MỚI – đợt 7/8) Kế hoạch kiểm thử

Property 15–23 mỗi cái một file như mục 16, fast-check `numRuns: 100`, dòng đầu `// Feature: night-shift-horror, Property N: <tiêu đề>`.

Test hiện có phải sửa:

| File | Thay đổi |
|---|---|
| `tests/prop-03-*` | thêm bất biến: không Anomaly CAM 1 khi `cam1.destroyed` |
| `tests/prop-05-*` | `report(1)` trong `cam1smash` trả `busy` |
| `tests/prop-07-*` | thêm `brainLostCam1` vào tổng |
| `tests/game.test.mjs` `brainSum` (l.176) | thêm `brainLostCam1` |
| `tests/prop-09-*` | thêm nhánh: Đêm 1–2 CAM 1 vào `cam1smash` lúc 15 s (thay cho "không luật nào kích hoạt ở Đêm 1–2") |
| `tests/prop-14-*` | snapshot thêm `cam1` và `watchT` |
| `tests/game.test.mjs` các test Đêm 1 dùng `seq([0])` chạy 200 s (~l.143) | Anomaly CAM 1 nay sẽ bị phá sau 15 s; sửa bằng cách báo cáo CAM 1, gắn Fly_Brain, hoặc chọn `seq` sinh camera khác, tùy mục đích từng test |

Test ví dụ mới (`game.test.mjs`): Cam1_Smash dài đúng 1,5 s, `timeLeft` vẫn giảm; pause không đổi `smashT`/`watchT`; Fly_Brain gắn trong lúc smash bị mất, Toast "Fly brain lost on CAM 1"; dòng intro chỉ ở `hiddenSinceNight`, có khi RETRY.

Kiểm thủ công: `#night=1&scene=monitor&cam=1&cam1=smash` (pha hoạt cảnh, Reduced_Flash_Mode); `#night=2&cam1=destroyed`; `#night=3&cam1mode=hidden&scene=monitor&cam=1` (8 Garden_Spot, Rake); Night_Result_Screen 1280×720 không cuộn ở Đêm 1, 2; ảnh tường và modal trùng nhau, đổi tên tạm `guards_photo_v3.jpg` để kiểm fallback.

### 18. (mới – đợt 9) Nhịp sinh Anomaly Đêm 3

Thực hiện Req 6.2 (cập nhật – đợt 9), Req 5.1 và Req 22.2. Chỉ sửa `src/game.js`.

#### Cấu hình

Thêm trường tùy chọn `spawn: [min, max]` cho Đêm 3; giữ `interval` để code cũ không vỡ:

```js
{ need: 6, interval: 17, spawn: [5, 10], duration: 300, cams: [1, 2, 3, 4, 5] },
```

Đêm 1 và Đêm 2 không có `spawn`.

#### Công thức trong `update(dt)`

Sau một lần sinh thành công:

```js
const r = this.rng();
this.spawnTimer = this.cfg.spawn
  ? this.cfg.spawn[0] + (this.cfg.spawn[1] - this.cfg.spawn[0]) * r
  : this.cfg.interval * (0.8 + 0.4 * r);
```

Mỗi lần sinh thành công vẫn gọi `rng()` đúng một lần cho khoảng chờ, nên số lần gọi `rng()` không đổi và các test dùng `seq(...)` vẫn đọc cùng giá trị cho chọn camera và `pickVariant`.

#### Không đổi

- `FIRST_SPAWN = 6`, `MAX_CONCURRENT = 2`.
- Nhánh hoãn `spawnTimer = 3` khi đủ Max_Concurrent hoặc không có Free_Camera (Req 6.3, 6.9).
- Hạn chót Đêm 3: CAM 5 10 giây, CAM 3 20 giây, CAM 4 15 giây và Watch_Deadline 5 giây.
- Đêm 1 và Đêm 2: `0.8–1.2 × 30` và `0.8–1.2 × 22` giây.

#### Test có thể bị ảnh hưởng

Các test Đêm 3 đặt `spawnTimer = 1e9` (`prop-08`–`prop-13`, helper `night3()`/`roamNight()` trong `game.test.mjs`) không phụ thuộc nhịp sinh. Các test Đêm 3 để Game tự sinh sau lượt đầu cần chạy lại và sửa nếu vỡ:

| File | Lý do |
|---|---|
| `tests/game.test.mjs` "hết thời lượng đêm (300/270/300 giây)" (Đêm 3, `seq([0])`, chạy 300 s) | lượt sinh dày hơn (5 s thay cho 13,6 s); `seq([0])` vẫn chọn Free_Camera đầu tiên nên không sinh ở CAM 5, nhưng cần xác nhận vẫn hết giờ đúng lúc |
| `tests/game.test.mjs` `cam5Night()` (`seq([0.99])`) | lượt sinh thứ hai rơi vào khoảng 15,95 s (trước đây ≈ 26,3 s), nằm trong cửa sổ test "Fly_Brain gắn trên CAM 5" (`update(10)` tới 17 s) |
| `tests/prop-03-*`, `prop-04-*`, `prop-07-*`, `prop-14-*` | chuỗi thao tác ngẫu nhiên có Đêm 3; bất biến không đổi, chỉ cần chạy lại |

#### Property 24: Khoảng sinh Anomaly kế tiếp (file `tests/prop-24-spawn-interval.test.mjs`)

*For any* `night ∈ {1,2,3}`, mọi seed của `mulberry32` và mọi chuỗi `tick(dt)` ngắn (dt ≤ 0,1), ngay sau mỗi sự kiện `spawn` (lượt sinh thành công) trong khung đó, `spawnTimer` nằm trong `[5, 10]` khi `night = 3` và trong `[0,8 × interval, 1,2 × interval]` khi `night ∈ {1,2}` (`interval` 30 hoặc 22). Khi lượt sinh bị hoãn (không có sự kiện `spawn` trong khung mà `spawnTimer` vừa ≤ 0), `spawnTimer = 3`.

**Validates: Requirements 6.2, 6.3, 22.2**

### 19. (mới – đợt 10) Cánh tay CAM 1 rõ hơn, Watch_Time theo Visibility, tiếng cổng, Passing_Shadow CAM 2

Thực hiện Req 9.5–9.7, 15.35, 15.36, 19.11, 20.1, 22.2, 22.4, 22.5, 26.2, 26.7, 26.25, 26.26, Req 27, Req 6.8, 6.10, 7.7, 8.7. Khi mâu thuẫn với mục 15, mục này là bản hiện hành. File sửa: `src/game.js` (19.2, 19.4), `src/world3d.js` (19.1, 19.5), `src/main.js` (19.3, 19.6), `src/music.js` không đổi.

#### 19.1 Cánh tay CAM 1 to và rõ hơn (`world3d.js`, chỉ Cam1_Mode original)

Đo đạc ở đợt nghiên cứu: với bụi cây phải 3, 4, 5 và bồn cây 7, cánh tay hiện tại chỉ dài 4–6 px trên khung 384×216 vì nó chĩa gần như thẳng vào ống kính. Sửa ba điểm: kích thước, độ sáng và hướng vươn.

**Kích thước.** Thêm `const ARM_K = 1.6` trong `createCam1`, nhân mọi kích thước và offset của cánh tay:

| Phần | Hiện tại | Mới (×1,6) |
|---|---|---|
| Cánh tay trên | `limbGeo(0.55, 0.05)` | `limbGeo(0.88, 0.08)` |
| Cẳng tay | `limbGeo(0.5, 0.043)` tại y −0,55 | `limbGeo(0.8, 0.069)` tại y −0,88 |
| Bàn tay | cầu r 0,06 tại y −0,5 | cầu r 0,096 tại y −0,8 |
| 4 ngón | `limbGeo(0.1, 0.014)` | `limbGeo(0.16, 0.022)`, offset ×1,6 |

**Độ sáng.** `armMat` giữ màu `0xd8d6cf`, roughness 0,5, thêm `emissive: 0x3a3a36` và mỗi frame đặt `armMat.emissiveIntensity = e` (`e` là Visibility đã ease như hiện tại). Khi V = 0 tay vẫn vô hình vì `arm.visible = false` ở `v <= 0.01`. Trong Cam1_Smash, `reachMat`
(clone của `armMat`) đặt `emissiveIntensity = 1`.

**Độ cao vai theo bụi cây.** Vai đặt ngay trên đỉnh tán để cánh tay không chìm trong cỏ:

```js
const grassTop = (b) => b.y > 0
  ? b.y + 0.95 * b.s      // bồn cây: đáy 0,6, s 0,8 → đỉnh ≈ 1,36
  : 1.07 * b.s;           // bụi rào: đáy 0, cao ≈ 1,07 m × s
const shoulderY = (b) => grassTop(b) + 0.12;
```

**Hướng vươn theo không gian màn hình.** Bỏ cách chọn hướng theo trục X thế giới. Một lần sau khi tạo camera:

```js
const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
camRight.y = 0; camRight.normalize();           // trục X camera chiếu xuống mặt đất
```

Với mỗi bụi cây: `sgn = b.x >= CAM1_PATH_X ? -1 : 1` (vươn về phía lối đi), `d = camRight.clone().multiplyScalar(sgn)`. `placeArm` đặt `armBase = (b.x + d.x·0.2s, shoulderY(b), b.z + d.z·0.2s)` và `arm.rotation.y = Math.atan2(d.z, -d.x)` để trục −x cục bộ của `arm` (trục vươn hiện tại) trùng `d`. Trong `render`, thay dòng `arm.position.x = armBase.x + dir*lerp(...)` bằng `arm.position.copy(armBase).addScaledVector(d, lerp(0.2, 0.75, e) * s)`. Các góc khớp giữ như cũ: `upper.rotation.z` −0,1 → −1,55, `fore` 0 → −0,35, `hand` 0 → 0,4. `updateSmash` vẫn đọc vị trí thế giới của vai từ `arm` và bàn tay từ `hand`, nên Cam1_Smash không cần sửa.

**Glowing_Eyes.** Vẫn gắn với bụi cây đang chọn nhưng phải nằm sau vai: `smEyes.position = shoulder − d·0.15s + (0, 0.1, 0)`, sau đó kéo 0,15s về phía camera và `lookAt(camera)` như hiện tại.

**Kiểm bằng script Node tạm (bắt buộc).** Dựng camera thật (pos (−6,5; 5,2; 5,5), lookAt (2,5; 1,8; −6), fov 52), dựng `arm` cho cả 8 bụi cây ở `e = 1`, `updateMatrixWorld`, chiếu vai và đầu ngón tay ra màn hình. Yêu cầu với từng bụi cây:

| Tiêu chí | Ngưỡng |
|---|---|
| Độ dài vai → đầu ngón, khung 384×216 | ≥ 12 px |
| Như trên, khung 1280×720 | ≥ 40 px |
| Góc giữa đoạn chiếu và phương ngang màn hình | ≤ 30° |
| Góc giữa trục tay và vector vai → ống kính | ≥ 60° |

Bụi cây nào trượt thì chỉnh `ARM_K`, độ cao vai hoặc thêm độ nghiêng `rotation.x` riêng cho bụi đó rồi chạy lại. Đạt xong xóa script. Cam1_Mode hidden (Garden_Figure) không đổi.

#### 19.2 Watch_Time chỉ tính khi Anomaly đủ rõ (`game.js`)

Trong vòng tuổi của `update(dt)`, sau `a.age += dt`, thêm điều kiện Visibility vào nhánh cộng `watchT`:

```js
a.age += dt;
if (!a.caught && a.stage == null && this.watching === cam
    && ((cam === 1 && this.cam1Rules()) || (cam === 4 && this.night === 3))
    && this.visOf(cam, a) >= VISIBLE_MIN) {
  a.watchT += dt;
}
```

`visOf(cam, a)` dùng sẵn công thức hiện tại (`min(1, age)` cho CAM 4 move/swap, ngược lại `anomalyVisibility(age)`), `VISIBLE_MIN = 0.5`. Vì `visOf` đọc `age` đã cộng, khung đầu tiên vượt ngưỡng được tính.

Ngưỡng chính xác của `anomalyVisibility` (`c` là `age` trong chu kỳ): `c < 1` → `v = c`, nên `v ≥ 0,5` khi `c ≥ 0,5`; `4,5 ≤ c < 5,5` → `v = 5,5 − c`, nên `v ≥ 0,5` khi `c ≤ 5,0`; giữa hai đoạn `v = 1`.

Ví dụ: người chơi xem liên tục từ lúc sinh. Watch_Time cộng từ `age` 0,5 tới 5,0 (4,5 s), bỏ qua 5,0–6,5 (Visibility < 0,5), cộng tiếp 6,5–7,0. `watchT` đạt 5 lúc `age = 7,0` thay cho 5,0 như trước.

Test bị ảnh hưởng: các ví dụ Watch_Time trong `game.test.mjs` (xem 3 s rồi 2 s) phải tính lại mốc thời gian, và mô hình tham chiếu trong `prop-16`, `prop-17` phải thêm cùng điều kiện Visibility.

#### 19.3 Tiếng cổng khi Anomaly CAM 1 xuất hiện (`main.js`)

Game_Logic không đổi: sự kiện `spawn {cam, variant}` hiện có đã phát đúng một lần mỗi lượt sinh, đáp ứng Req 22.4. Trong handler `game.emit` (~l.613):

```js
if (ev === 'spawn' && d.cam === 1 && game.cam1Rules()) {
  music.micro.play(TRACKS.gate_rattle ? 'gate_rattle' : 'creak_a',
    { route: 'spatial', pos: [-3, 1, -6], gain: 0.25 });
}
```

`music.micro.play` không có danh sách fallback và im lặng khi `!TRACKS[id]`, nên chọn id ngay trong `main.js`. Route `'spatial'` đi qua panner vào `bus.spatial`, theo thanh Ambience. Không phát ở Cam1_Mode hidden và ở Đêm 3 (`cam1Rules()` false), cũng không phát sau CAM1_Destroyed (CAM 1 không hoạt động nên không có `spawn`). Khi Pause hoặc tab ẩn, `micro.play` tự bỏ qua.

#### 19.4 Passing_Shadow: Game_Logic (`game.js`)

Hằng số:

```js
export const PASSER_FIRST = [8, 15];     // Req 27.2
export const PASSER_EVERY = [20, 40];    // Req 27.3
export const PASSER_DURATION = 4;        // Req 27.4
export const PASSER_RETRY = 3;           // Req 27.7
export const PASSER_DOOR_T = 2.4;        // lúc cửa phải mở hẳn
```

Trạng thái `this.passer = null | { next: number, active: null | { t: number, door: boolean } }`.

| Chỗ | Thay đổi |
|---|---|
| `destroyCam1()` | `passer = { next: uniform(PASSER_FIRST), active: null }`, gọi `rng()` đúng 1 lần |
| `resetNightState()` | `passer = null` |
| `update(dt)` | gọi `tickPasser(dt)` sau `tickRoam`, trước `applyCam1Rule` |
| `feedState(2)` | thêm `passer: passer?.active ? { t: passer.active.t } : null` |
| `report`, `toggleBrain` | không đổi |

`uniform([a, b]) = a + (b − a) * this.rng()`.

```js
tickPasser(dt) {
  const p = this.passer;
  if (!p) return;
  if (p.active) {
    p.active.t += dt;
    if (!p.active.door && p.active.t >= PASSER_DOOR_T) {
      p.active.door = true; this.emit('passer_door', { cam: 2 });
    }
    if (p.active.t >= PASSER_DURATION) {
      p.active = null; this.emit('passer_end', { cam: 2 });
    }
    return;
  }
  p.next -= dt;
  if (p.next > 0) return;
  if (this.anomalies.has(2) || this.roam?.active?.cam === 2) {
    p.next = PASSER_RETRY;                      // Req 27.7
    return;
  }
  p.active = { t: 0, door: false };
  p.next = uniform(PASSER_EVERY);               // 1 lần rng()
  this.emit('passer_start', { cam: 2 });
}
```

Hệ quả:

- Passing_Shadow không phải Anomaly: không nằm trong `anomalies`, không chiếm Free_Camera, không tính Max_Concurrent, không có Visibility, Watch_Time hay Lifetime.
- `report(2)` không có nhánh cho Passing_Shadow. Báo cáo CAM 2 trong lúc đi qua mà không có Anomaly báo được thì rơi vào nhánh sẵn có: `false_report`, Paralysis 5 s, `reported` không đổi (Req 27.9).
- Fly_Brain đã gắn ở CAM 2 vẫn gắn, không phát `brain` vì không có Anomaly để bắt (Req 27.10).
- `checkEnd` chuyển sang win/lose làm `update` dừng, nên một lượt đang chạy không phát `passer_end`; `startNight` gọi `resetNightState` xóa `passer`.
- Pause: `update` return sớm, `t` và `next` đứng yên (Req 20.1).
- Night không có CAM1_Destroyed: `passer` luôn `null`, không gọi thêm `rng()`, nên chuỗi `rng()` và mọi test `seq(...)` hiện có giữ nguyên.

Debug: `#…&cam1=destroyed&passer=1` (chỉ Đêm 1–2): `debugBoot` gọi `destroyCam1()` rồi đặt `game.passer.next = 0`, lượt đầu chạy ở frame kế.

#### 19.5 Passing_Shadow: rendering CAM 2 (`world3d.js`, `createCam2`)

**Cửa phải mở được.** Hiện `door(1, −7.5, false)` là tấm cánh tĩnh `box(0.05, 2.36, 0.96)` tại `(wx − 0.03, 1.2, z0 + 0.5)` kèm 2 panel và tay nắm. Đổi sang cấu trúc bản lề như cửa trái `door(−1, −4.6, true)`:

- Nhóm `rightHinge` tại `(HW − 0.05, 0, z0 + 1) = (2.15, 0, −6.5)`; cánh, panel và tay nắm thành con của nhóm, dịch `z −0.5` (cánh trải từ z −6,5 tới −7,5).
- Góc mở tối đa 70°, cánh quay vào phía hành lang (−x) để camera thấy rõ khe cửa. Với bản lề ở đầu z −6,5 và cánh nằm ở −z cục bộ, `rotation.y = +θ` đưa mép tự do về −x; khi code, đối chiếu dấu với cửa trái đang hé 25° và chọn dấu cho mép tự do đi về −x.
- Mặt phẳng `voidMat` phía sau khung cửa (x ≈ 2,22, z −7,5..−6,5, cao 2,36) chỉ `visible` khi góc > 0.

**Dòng thời gian theo `t = state.passer.t`** (mọi đoạn ease in-out):

| `t` (s) | Nhân vật | Cửa phải |
|---|---|---|
| 0–0,4 | hiện ở khe cửa trái hé (x −2,0; z −4,1), bước ra | đóng |
| 0,4–2,6 | đi qua waypoint (0; −5,4) tới (1,7; −6,8) | đóng tới 2,2, mở dần 2,2–2,7 |
| 2,6–3,2 | đi vào ô cửa (2,3; −7,0); `visible = false` khi x > 2,15 | mở 70° |
| 3,2–3,9 | ẩn | đóng dần |
| ≥ 3,9 | ẩn | đóng |

`PASSER_DOOR_T = 2.4` rơi giữa pha mở cửa, nên tiếng `creak_b` (19.6) khớp với lúc cánh đang chuyển động.

**Nhân vật.** Nạp `rigged/creepy_mannequin.glb` như `createCam5` (fallback `createMannequin()`), clone, scale cho cao 1,8 m. Thay mọi material bằng một `MeshStandardMaterial({ color: 0x0b0b0b, roughness: 1, metalness: 0, emissive: 0x000000 })` để thành bóng đen. Hướng mặt theo tiếp tuyến đường đi. Bước đi dùng mẫu walk-by-distance của `createCam5`: `action.time = (dist / userData.walk_speed) % userData.walk_cycle`, rồi `mixer.update(0)`. Khi `state.passer == null`: nhân vật ẩn, cửa đóng, void ẩn.

**Kiểm bằng script Node tạm (bắt buộc).** Camera thật (pos (0; 1,6; 2,2), lookAt (0; 1,25; −18), fov 60). Lấy mẫu `t` mỗi 0,05 s, chiếu đỉnh đầu và gót chân. Yêu cầu: trong tổng ≥ 2 s của lượt đi, chiều cao hình chiếu ≥ 35 px trên 384×216 và ≥ 115 px trên 1280×720, toàn thân trong khung (|ndc| < 0,95), và không bị che hoàn toàn (raycast tới đầu, ngực, chân) bởi tượng hiệp sĩ (x 1,72; z −2,2), Rope_Barrier (1,7; −12,0), (−1,7; −5,8), tủ trưng bày (x ≈ 1,92; z −5,25..−3,95) hay ghế (−1; −7,0). Sương mù 4,2–32,2 không ảnh hưởng ở khoảng cách này. Trượt thì dời waypoint hoặc điểm cuối, chạy lại, đạt xong xóa script. Lưu ý Mandela_L roam ở [0,3; −4,5]: Passing_Shadow không chạy khi Roaming_Scare ở CAM 2 (19.4), nên không chồng hình.

#### 19.6 `main.js`

- Handler `game.emit`: `passer_door` → `music.micro.play('creak_b', { gain: 0.5 })` (không truyền `route`, nên đi `bus.entity` theo thanh Effects). `passer_start` và `passer_end` không có Toast, không âm thanh riêng.
- `debugBoot` (~l.1173): sau nhánh `cam1=destroyed`, nếu `passer=1` và `night <= 2` thì `game.passer.next = 0`. Thiếu `cam1=destroyed` thì bỏ qua tham số.
- Pause, tab ẩn: Game_Logic dừng và `micro.play` tự bỏ qua, không cần code riêng.

#### 19.7 Correctness Properties bổ sung

#### Property 25: Watch_Time chỉ tăng khi Visibility ≥ 0,5 (file `tests/prop-25-watch-visibility.test.mjs`)

*For any* seed, Night và chuỗi `setWatching`/`tick(dt)`/pause, mỗi bước mà `watchT` của một Anomaly tăng thì sau `a.age += dt` có `visOf(cam, a) >= 0.5`, `watching === cam`, `stage == null`, `!caught` và luật camera đang áp dụng (CAM 1 với `cam1Rules()`, CAM 4 ở Đêm 3); ngược lại `watchT` giữ nguyên; `watchT` khớp mô hình tham chiếu cộng `dt` đúng ở các bước đó, và Anomaly vào stage phá hủy khi `watchT` đạt 5 hoặc `age` đạt hạn, điều nào trước.

**Validates: Requirements 26.25, 15.35, 22.2, 22.4**

#### Property 26: Lịch và tính cô lập của Passing_Shadow (file `tests/prop-26-passing-shadow.test.mjs`)

*For any* seed, Night 1–2 và chuỗi thao tác (tick, setWatching, report, toggleBrain, pause): `passer` là `null` cho tới khi có `cam1_destroyed`; lượt đầu bắt đầu sau `cam1_destroyed` một khoảng trong [8, 15] s cộng các lần hoãn; khoảng giữa hai `passer_start` liên tiếp nằm trong [20, 40] s cộng các lần hoãn 3 s; mỗi lượt dài đúng 4 s (sai số một `dt`) với đúng một `passer_start`, một `passer_door`, một `passer_end`; không `passer_start` nào xảy ra khi CAM 2 có Anomaly hoặc Roaming_Scare; `report(2)` trong lượt mà CAM 2 không có Anomaly báo được trả `false_report`, đặt Paralysis 5 s và không đổi `reported`; Fly_Brain đã gắn ở CAM 2 vẫn gắn và không có sự kiện `brain` do Passing_Shadow; `anomalies`, `armed` và `spawnTimer` không bị lượt đi ảnh hưởng. *For any* Night không có `cam1_destroyed`, `passer` luôn `null` và chuỗi `rng()` trùng với code trước đợt 10; `startNight` luôn đặt `passer = null`.

**Validates: Requirements 27.1, 27.2, 27.3, 27.4, 27.7, 27.8, 27.9, 27.10, 27.11, 6.8, 7.7, 8.7, 22.5**

#### 19.8 Kế hoạch kiểm thử, file và rủi ro

Property 25–26 dùng fast-check `numRuns: 100`, dòng đầu `// Feature: night-shift-horror, Property N: <tiêu đề>`, mỗi property một test.

Test hiện có phải sửa:

| File | Thay đổi |
|---|---|
| `tests/game.test.mjs` các ví dụ Watch_Time (xem 3 s rồi 2 s) | tính lại theo 19.2: mốc 5 s Watch_Time rơi vào `age` 7,0 khi xem từ lúc sinh; đổi thời điểm bắt đầu xem hoặc kỳ vọng |
| `tests/prop-16-watch-time.test.mjs` | mô hình tham chiếu thêm điều kiện `visOf(cam, a) >= 0.5` |
| `tests/prop-17-first-of-single.test.mjs` | như trên, nếu mô hình tự tính `watchT` |
| `tests/prop-14-*` | snapshot thêm `passer` |

Test ví dụ mới (`game.test.mjs`): `passer_start` đầu tiên trong [8, 15] s sau `destroyCam1()`; hoãn 3 s khi CAM 2 có Anomaly; `passer_door` lúc `t` 2,4; pause giữa lượt không đổi `t`; thắng giữa lượt không phát `passer_end`, Night sau `passer === null`; `spawn` CAM 1 phát đúng một lần mỗi lượt sinh.

Kiểm thủ công: `#night=1&scene=monitor&cam=1` (cánh tay ở các bụi cây phải 3, 4, 5 và bồn cây 7 dễ thấy ở 384×216 và 1280×720; tiếng cổng khi Anomaly sinh, theo thanh Ambience); `#night=1&scene=monitor&cam=2&cam1=destroyed&passer=1` (bóng đi từ cửa trái sang cửa phải, cửa mở và đóng, `creak_b` theo thanh Effects; báo cáo trong lúc đi bị Paralysis); Pause giữa lượt.

File sửa:

| File | Mục |
|---|---|
| `src/game.js` | 19.2 điều kiện Visibility; 19.4 hằng số `PASSER_*`, `passer`, `tickPasser`, `feedState(2).passer` |
| `src/world3d.js` | 19.1 `ARM_K`, `armMat` emissive, `grassTop`, hướng `camRight`; 19.5 bản lề cửa phải, void, nhân vật bóng đen |
| `src/main.js` | 19.3 tiếng cổng; 19.6 `creak_b`, debug `passer=1` |
| `tests/prop-25-watch-visibility.test.mjs`, `tests/prop-26-passing-shadow.test.mjs` | mới |
| `tests/game.test.mjs`, `prop-14`, `prop-16`, `prop-17` | sửa như bảng trên |

Rủi ro:

- Bóng `0x0b0b0b` có thể chìm vào nền hành lang tối. Nếu không đọc được hình, tăng nhẹ đèn hành lang gần đường đi hoặc đổi màu sang `0x1a1a1a`; ưu tiên đổi màu vì không ảnh hưởng các Anomaly khác trên CAM 2.
- Emissive của cánh tay có thể trông như phát sáng. Nếu vậy giảm `emissive` xuống `0x26261f` hoặc giới hạn `emissiveIntensity = 0.7·e`. Kích thước không đổi nên không cần chạy lại script đo 19.1, chỉ kiểm bằng mắt.
- Dấu góc bản lề cửa phải dễ sai. Kiểm bằng `#…&passer=1` và đối chiếu với cửa trái; sai dấu thì cánh xuyên tường phải.

### 20. (mới – đợt 11) Logo OVERTIME có hoạt ảnh

Thực hiện Req 28 và các tiêu chí liên quan 1.1, 1.4, 1.6, 1.7, 1.10, 1.11, 17.9, 18.6 (phần logo), 19.2 (phần logo), 19.13, 22.6, 24.1, 24.4, 24.6. Mục này không đụng tới các thay đổi "đồng bộ Quân đợt 11" (Notebook, Staff_Photo, Painting_Woman ở cửa, video `be1_face.webm`). Khi mâu thuẫn với các mục trước về trình tự khởi động và Start_Screen, mục này là bản hiện hành.

Quyết định chính:

- Dựng bằng canvas 2D (không WebGL, không CSS animation) vì cần cắt bàn tay theo mặt nạ, clip theo mép chữ và vẽ lại con mắt mỗi frame. Canvas 2D chạy được cả khi WebGL lỗi, nhưng đường lỗi WebGL hiện ném lỗi trước `boot`, nên Req 24.6 đã thỏa sẵn và không cần nhánh riêng.
- Logic thời gian tách thành module thuần `src/logo_anim.js` (không DOM, WebAudio, `Math.random`) để kiểm bằng fast-check theo Req 22.6 và 28.14.
- Bàn tay cắt lúc chạy từ Logo_Full_Image bằng hộp chữ nhật cộng mặt nạ khác biệt so với Logo_Nohands_Image. Không cắt sẵn thành file, để chỉ có hai PNG người dùng cung cấp.
- Âm logo tổng hợp trong `audio.js`, đi qua một GainNode riêng `logoBus` nối vào bus `ui` (thanh Effects), để tắt dần được.

#### 20.1 Module thuần `src/logo_anim.js`

```js
export const LOGO_W = 1024, LOGO_H = 576;
export const LOGO_GEOM = {            // ước lượng, hiệu chỉnh ở 20.7
  eye:  { cx: 183, cy: 268, iris: 22, face: 92, range: 10 },
  led:  { cx: 900, cy: 233, r: 4 },
  hands: [                            // x0,y0,x1,y1, clipY = mép trên chữ
    { box: [372, 140, 472, 232], clipY: 198, phase: 0.00 },   // trên "V"
    { box: [562, 132, 662, 218], clipY: 196, phase: 0.37 },   // trên "R/T"
    { box: [752, 160, 872, 236], clipY: 205, phase: 0.71 },   // trên "M"
  ],
  fingerFrac: 0.45,                   // phần trên 45% hộp là dải ngón tay
};
export const LOGO_T = {
  fadeEnd: 0.6,                       // (a) 0 → 0,6
  eyeStart: 0.6, eyeEnd: 1.8,         // (b) trái → phải → giữa
  ledOn: 1.9,                         // (c)
  riseStart: 2.0, riseEnd: 2.8,       // (d) 0,8 s
  idle: 3.0,                          // (e) ngón tay bắt đầu từ riseEnd, Logo_Idle từ 3,0
  introFadeOut: 4.5,
};
export const LOGO_INTRO_DURATION = 5.0;
export const FINGER_AMP = 5;          // px trên ảnh 1024, trong [2, 8]
export const FINGER_PERIOD = 1.2;     // s, trong [0,6; 2]
export function logoState(t, { reduced = false, intro = false } = {}) { … }
// → { alpha, eyeX, led, hands: [{ rise, finger }], phase }
```

Định nghĩa `logoState` (chỉ phụ thuộc `t`, `reduced`, `intro`; `t < 0` coi như 0):

| Trường | Công thức |
|---|---|
| `phase` | `'fade'` (t < 0,6), `'eye'` (< 1,8), `'led'` (< 2,0), `'rise'` (< 2,8), `'settle'` (< 3,0), `'idle'`; với `intro` và t ≥ 4,5: `'out'`; t ≥ 5,0: `'done'` |
| `alpha` | smoothstep(0, 0,6, t); với `intro`: nhân `1 − smoothstep(4,5, 5,0, t)` |
| `eyeX` ∈ [−1, 1] | 0 ngoài [0,6; 1,8]; trong đó u = (t − 0,6)/1,2, nội suy ease giữa các mốc 0 → −1 (u 0,25) → +1 (u 0,7) → 0 (u 1) |
| `hands[i].rise` ∈ [0, 1] | easeOutCubic((t − 2,0)/0,8) kẹp [0, 1]; 0 trước 2,0, 1 từ 2,8 |
| `hands[i].finger` ∈ [0, 1] | 0 trước 2,8; sau đó `w · (0,5 − 0,5·cos(2π((t − 2,8)/1,2 + phase_i)))` với w = smoothstep(2,8, 3,0, t). Độ lệch px = `finger · FINGER_AMP`. Pha 0; 0,37; 0,71 khác nhau nên không hai tay nào đạt đỉnh cùng lúc |
| `led` ∈ [0, 1] | 0 trước 1,9; sau đó theo `ledLevel(t − 1,9, lim)` |

`lim = intro || reduced` (Req 28.5: Logo_Intro luôn dùng giới hạn Reduced_Flash_Mode bật).

`ledLevel(s, lim)`:

- Bình thường: chu kỳ 1,0 s, sáng 0,5 s rồi tắt 0,5 s, mỗi cạnh có ramp tuyến tính 0,04 s (tránh bật cứng nhưng vẫn là nháy). Mức 0 ↔ 1. Như vậy có 2 lần chuyển mỗi giây, tối đa 3 trong mọi cửa sổ 1 s.
- Giới hạn: chu kỳ 2,4 s gồm ramp lên 0,3 s, giữ 0,9 s, ramp xuống 0,3 s, giữ 0,9 s. Mức 0,25 ↔ 0,75 (biên độ 0,5 so với 1). Khoảng giữa hai lần chuyển là 1,2 s, nên tối đa 1 lần chuyển trong mọi cửa sổ 1 s; mỗi ramp 0,3 s ≥ 0,25 s.
- Ở s = 0 đèn bắt đầu ramp lên, nên "đèn bật lần đầu" là t = 1,9 (thỏa 28.3c: sau khi pha (b) kết thúc 1,8 và trong [1,6; 2,2]).

"Một lần chuyển" trong test được định nghĩa là một đoạn liên tục mà `led` đi từ mức thấp sang mức cao hoặc ngược lại; ramp tính là một lần chuyển.

Đối chiếu khoảng của Req 28.3: (a) kết thúc 0,6 ∈ [0,4; 0,8]; (b) kết thúc 1,8 ∈ [1,4; 2,0]; (c) 1,9 ∈ [1,6; 2,2] và ≥ 1,8; (d) 0,8 s ∈ [0,5; 1,0], kết thúc 2,8 ≤ 3,2; (e) Logo_Idle 3,0 ≤ 3,5. Req 28.6: 5,0 s ∈ [4; 6], mờ dần 0,5 s ∈ [0,3; 0,8], gồm một đoạn Logo_Idle 3,0–4,5.

#### 20.2 Renderer `src/logo.js`

```js
export function loadLogoImages(mode)   // mode 'auto' | 'full' | 'none' (debug logoimg)
  // → Promise<{ full: HTMLImageElement|null, nohands: HTMLImageElement|null }>
export function mountLogo(host, { kind, reduced, intro, onDone }) // → handle
export function unmountLogo(handle)
```

- Tải ảnh: `public/assets/textures/logo_overtime.png` và `logo_overtime_nohands.png` bằng `new Image()`, mỗi ảnh `onerror` → `null`. Gọi một lần ở `boot` (song song với Click_To_Start_Screen), cache Promise. `logoimg=full` ép `nohands = null`; `logoimg=none` ép cả hai `null`. Lỗi tải không ném, không chặn màn nào (Req 28.15, 21.4).
- Chế độ vẽ theo ảnh có được:
  - `layered` (đủ hai ảnh): nền là Logo_Nohands_Image, chồng ba Logo_Hand_Layer, con mắt và LED.
  - `full` (chỉ có Logo_Full_Image): vẽ ảnh đầy đủ, chạy (a), (b), (c) và LED; `rise` coi như 1, `finger` = 0 (bỏ pha (d) và ngón tay).
  - `text` (không có ảnh nào): Text_Title_Fallback `<div class="logoText">OVERTIME</div>` cùng kiểu với `#screenTitle`, độ mờ theo `alpha`. Không có mắt, tay, LED.
- Cắt bàn tay (một lần khi ảnh tải xong, trên canvas ngoài màn hình 1024×576): với mỗi hộp, lấy pixel của Full và Nohands, mặt nạ = `max(|ΔR|, |ΔG|, |ΔB|) > LOGO_DIFF_T` (mặc định 24), giãn 1 px; lớp tay = pixel Full với alpha mặt nạ. Mỗi lớp lưu thành hai canvas con: dải ngón tay (từ `y0` tới `y0 + fingerFrac·h`) và phần cổ tay còn lại.
- Vẽ bàn tay mỗi frame, trong hệ tọa độ ảnh 1024 (scale toàn bộ context theo kích thước hiển thị):
  - `ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 1024, clipY); ctx.clip()` khi `rise < 1`, nên không phần nào dưới mép trên hàng chữ hiện ra (Req 28.4). Khi `rise = 1` vẫn giữ clip nhưng ảnh đã ở đúng chỗ nên phần dưới `clipY` lấy từ ảnh nền Nohands (giống hệt Full ở đó trừ chính bàn tay). Để không mất phần tay nằm dưới `clipY`, khi `rise = 1` vẽ thêm phần cổ tay không clip.
  - Dịch dọc `dy = (1 − rise) · (y1 − clipY + 4)`: lúc `rise = 0` toàn bộ hộp nằm dưới `clipY` nên bị clip hết.
  - Ngón tay: dải ngón vẽ lệch thêm `−finger · FINGER_AMP` (đi lên), phần cổ tay không lệch, nên cổ tay bám mép chữ. Chỗ nối giữa dải ngón và cổ tay chồng 3 px để không hở khi dải nhấc lên.
  - Khi `rise = 1` và `finger = 0`, mọi pixel tay trùng vị trí gốc (sai lệch 0 px ≤ 4 px của Req 28.3).
- Con mắt: clip hình tròn bán kính `face − 2` quanh tâm mắt; lấp vùng tròng mắt gốc bằng màu tròng trắng `scleraRGB` (lấy trung bình vòng bán kính `iris + 4…iris + 8` khi cắt ảnh), rồi vẽ mảnh tròng mắt cắt từ ảnh (hình vuông `2·(iris+2)`, mặt nạ tròn) tại `cx + eyeX · range`. Ràng buộc hình học `iris + range ≤ face − 2` giữ con ngươi trong mặt đồng hồ.
- LED: `globalCompositeOperation = 'lighter'`, radial gradient đỏ `rgba(255,30,20,·)` bán kính `r · 6`, độ mạnh `led · 0,9`. Chỉ vùng LED đổi sáng, không có lớp phủ toàn khung, nên không có chớp toàn màn hình hay đổi độ sáng cả logo ngoài `alpha` (Req 28.5).
- Kim đồng hồ, bánh răng, chữ, biển phụ đề, dây thép gai nằm trong ảnh nền và không bị vẽ lại riêng, nên đứng yên.
- Vòng lặp: `mountLogo` tạo `<canvas>` trong `host`, chạy `requestAnimationFrame` riêng, `t` lấy từ `performance.now()` lúc mount. Canvas có kích thước pixel `cssW · devicePixelRatio` (tối đa DPR 2). `onDone` gọi một lần khi `phase === 'done'` (chỉ với `intro`). `unmountLogo` hủy rAF, xóa canvas, an toàn khi gọi nhiều lần.
- Tab ẩn: rAF tự dừng; `t` vẫn tính theo đồng hồ thật. Khi quay lại, Logo_Intro có thể đã quá 5 s và kết thúc ngay, chấp nhận được.

Bố cục:

- `index.html`: đổi `<title>` thành `OVERTIME`; thêm `<div id="screenLogo"></div>` ngay trước `#screenTitle` trong `#screen`; thêm `<div id="clickStart">CLICK TO START</div>` và `<div id="logoIntro"></div>` là lớp phủ toàn khung (nền đen, z-index trên `#screen`, dưới `#fade`).
- `style.css`:
  - `#screenLogo { width: calc(640 * var(--u)); aspect-ratio: 1024 / 576; }` cho menu (50% của 1280, trong [40%; 60%]); `#screen.ending #screenLogo { width: calc(512 * var(--u)); }` (40%, trong [30%; 50%]). `#screenLogo:empty { display: none; }`.
  - Menu: `#screen.menu #screenTitle { display: none; }` khi có logo (thay tiêu đề chữ, Req 1.6). Chiều cao logo menu 360u; `#screen` padding 60u cộng đoạn giới thiệu và ba nút ước 260u, tổng ≤ 720u. Nếu kiểm thủ công thấy tràn, giảm logo về 576u (45%) chứ không cuộn.
  - Ending: `.overlay` đẩy nội dung xuống đáy (padding-bottom 50u). Thêm `#screen.overlay.ending { justify-content: space-between; }` để logo ở đỉnh, tiêu đề 46u, dòng chữ và nút ở đáy; logo 288u cao cộng nội dung đáy ước 300u, dưới 720u − 2·50u, nên không chồng. Logo không che tiêu đề (Req 28.10, 17.9).
  - `#clickStart`: chữ trắng xám 28u giữa màn, `animation: clickPulse 2.4s ease-in-out infinite` đổi opacity 0,35 ↔ 1 (mờ dần, chu kỳ ≥ 2 s, Req 28.1). `body.reduced-flash` không cần khác vì không có bật/tắt đột ngột.
  - `#logoIntro canvas` rộng 640u, căn giữa.

#### 20.3 Luồng trong `main.js`

Thêm mode `'click'` và `'intro'` vào danh sách mode (~l.199). `let mode = 'click'` khởi đầu thay cho `'warning'`.

```js
let introPlayed = false, logoHandle = null, warnArmedAt = 0;

function showClickToStart() {           // Req 28.1
  setMode('click'); show #clickStart;
  const start = (e) => {
    if (e.type === 'keydown' && e.repeat) return;
    remove listeners (pointerdown, keydown);
    sfx.init(); music.attach();          // chính thao tác này, Req 1.7, 28.2
    startLogoIntro(e);
  };
  addEventListener('pointerdown', start); addEventListener('keydown', start);
}

function startLogoIntro(startEvent) {   // Req 28.2, 28.6, 28.7, 28.11
  introPlayed = true; setMode('intro'); hide #clickStart; show #logoIntro;
  const heldKey = startEvent.type === 'keydown' ? startEvent.code : null;
  logoHandle = mountLogo($('logoIntro'), { intro: true, onDone: () => endIntro(false) });
  sfx.logoIntroStart(logoHandle.t0);     // lên lịch âm, 20.4
  const skip = (e) => {
    if (e.type === 'keydown' && (e.repeat || e.code === heldKey)) return;
    endIntro(true);
  };
  const keyup = (e) => { if (e.code === heldKey) heldKey = null; };
  addEventListener('pointerdown', skip); addEventListener('keydown', skip); addEventListener('keyup', keyup);
  // endIntro gỡ cả ba listener
}

function endIntro(skipped) {
  if (mode !== 'intro') return;          // chỉ một lần
  unmountLogo(logoHandle); logoHandle = null; hide #logoIntro;
  sfx.logoFade(skipped ? 0.3 : 1.0);     // Req 28.7, 1.4
  showWarning();                         // trong cùng tick, < 300/500 ms
}
```

- `pointerdown` của thao tác bỏ qua sinh `click` sau đó trên phần tử dưới con trỏ. `showWarning` ghi `warnArmedAt = performance.now()`; handler của "I UNDERSTAND" và công tắc "Reduced flashing" bỏ qua sự kiện khi `performance.now() − warnArmedAt < 250` hoặc khi sự kiện là `keydown` lặp (Req 28.7). Tương tự, phím Enter/Space đang giữ từ lúc bỏ qua không kích hoạt nút vì `e.repeat`.
- `showWarning` giữ nguyên: I UNDERSTAND → `setReducedFlash`, `sfx.init()` (no-op nếu đã có ctx), `music.attach()`, `showMainMenu()`. Content_Warning_Screen không phát âm mới (Req 1.4); nhạc menu chỉ bắt đầu ở `showMainMenu` → `music.menu()` (Req 19.13). Không gọi `music.menu()` ở mode `'click'`, `'intro'`, `'warning'`.
- Global listeners (~l.77): điều kiện `if (sfx.ctx || mode !== 'warning') unlockAudio()` đổi thành `if (sfx.ctx || !['click', 'intro', 'warning'].includes(mode)) unlockAudio()`. Ở `'click'` audio đã init bởi chính handler; ở `'intro'` và `'warning'` không được tự `music.menu()` qua `unlockAudio`.
- `boot` (~l.1227): `loadLogoImages(debugLogoImg)` rồi `if (!debugBoot()) showClickToStart();`. Logo_Intro chỉ chạy một lần mỗi lần tải trang (`introPlayed`, Req 28.8); không có đường nào quay lại `showClickToStart`/`showWarning` sau đó.
- `showMainMenu` (~l.507): sau `showScreen(...)`, `unmountLogo(logoHandle); logoHandle = mountLogo($('screenLogo'), { reduced: settings.reducedFlash })`, thêm class `menu` vào `#screen`, bỏ tiêu đề `'NIGHT SHIFT OF TERROR'` (title rỗng khi logo ở chế độ ảnh; khi `text` thì `#screenLogo` chứa Text_Title_Fallback). Mỗi lần gọi `showMainMenu` (từ Pause_Menu, Ending_Screen, BACK của AUDIO CREDITS) mount lại nên Logo_Entrance chạy lại (Req 28.9). Settings_Menu là `#settings` nằm trên `#screen` và không gọi `showMainMenu`, nên mở/đóng không remount. Không phát âm logo trên Start_Screen (Req 28.13).
- Đổi Reduced_Flash_Mode trong Settings khi logo đang hiện: `logoHandle.setReduced(v)` cập nhật giới hạn LED ngay, không chạy lại Entrance.
- `finishEnding` (~l.602): sau `showScreen({ overlay: true, ... })`, thêm class `ending`, mount logo vào `#screenLogo` với `reduced: settings.reducedFlash`, gọi `sfx.logoEndHit()` cùng lúc (< 200 ms, Req 28.12). `finishEnding` chỉ chạy sau hoạt cảnh (frame loop ~l.992 gọi một lần), nên logo không chồng hoạt cảnh (Req 28.10, 18.6).
- `showScreen` và mọi lối rời màn (START, RETRY, MAIN MENU, chuyển mode khác 'title'/'ending'): gọi `unmountLogo(logoHandle)` và xóa class `menu`/`ending` ở đầu `showScreen` và trong `setMode` khi mode mới không phải `'title'`/`'ending'`. Khi rời Ending_Screen gọi `sfx.logoFade(1.0)` (Req 28.12).

#### 20.4 Âm thanh logo (`audio.js`)

`logoBus`: GainNode tạo trong `init()`, nối `logoBus → bus.ui`; ROUTE thêm `logoTick`, `logoImpact`, `logoBuzz`, `logoEndHit` → `'logo'`, và `_route('logo')` đặt `this._dest = this.logoBus`. Vì nối vào `ui`, các âm chịu thanh Volume và Effects (Req 28.14, 19.4). Mỗi lần bắt đầu Logo_Intro hoặc Ending_Screen, tạo một `logoBus` mới (nối vào `ui`) và ngắt cái cũ sau khi tắt dần, để đuôi cũ không bị bật lại.

Công thức (dùng `tone`, `noise` có sẵn; thời điểm tính theo `ctx.currentTime` lúc mount logo, gọi là `T0`):

| Âm | Mốc | Công thức |
|---|---|---|
| `logoTick` | T0 + k·0,7 với k = 0, 1, …, 6, đều < T0 + 4,5 (7 tiếng; 0,75 chỉ cho 6 tiếng) | `noise(0.03, 4500, 0.18, 'bandpass')` + `tone(2200, 0.04, 'square', 0.05)`; tiếng chẵn/lẻ lệch tông 2200/1900 Hz |
| `logoImpact` | T0 + 0,6 (kết thúc pha (a)) | `tone(55, 1.4, 'sine', 0.7, 30)` + `noise(0.5, 180, 0.4, 'lowpass')` |
| `logoBuzz` | T0 + 1,9 (LED bật lần đầu) | `tone(100, 0.6, 'sawtooth', 0.15)` qua amplitude 50 Hz (LFO gain) + `noise(0.6, 2500, 0.12, 'bandpass')`; tổng ≤ 0,7 s |
| `logoEndHit` | ngay khi mount ở Ending_Screen | `tone(45, 3.5, 'sine', 0.8, 28)` + `noise(2.5, 120, 0.35, 'lowpass')` (đuôi ≥ 2 s) + chuông lệch tông: `tone(523, 3.0, 'triangle', 0.18)`, `tone(529, 3.0, 'triangle', 0.14)` (lệch +20 cent), `tone(1307, 2.0, 'sine', 0.06)` qua WaveShaper méo nhẹ |

- Lên lịch bằng `setTimeout` theo từng mốc (không xếp trước vào WebAudio), mỗi lần kiểm `mode === 'intro'` và `handle` còn là handle hiện tại. Nhờ vậy bỏ qua trước mốc thì âm đó không phát (Req 28.11), mỗi âm phát đúng một lần.
- `logoFade(sec)`: `logoBus.gain.setTargetAtTime(0, now, sec/4)` và `linearRampToValueAtTime(0, now + sec)`, hủy các timeout còn lại. Bỏ qua: 0,3 s; hết intro tự nhiên và rời Ending_Screen: 1,0 s (Req 28.7, 1.4, 28.12).
- `sfx.ctx` null (init lỗi): mọi hàm logo là no-op, hoạt ảnh vẫn chạy đủ (Req 28.2, 1.8).
- Không dùng `relay_click` hay `flicker_buzz` qua `micro.play`: `micro.play` không trả handle dừng nên không tắt dần được theo 28.7, 28.12. Không thêm file âm thanh, AUDIO CREDITS giữ nguyên (Req 28.14).

#### 20.5 Debug (`debugBoot`)

| Hash | Hành vi |
|---|---|
| `#logo=intro` | `debugBoot` trả `false` cho tham số này để `boot` gọi `showClickToStart()` (đi đủ trình tự Click → Intro → Warning → Start) |
| `#logo=menu` | `showMainMenu()` ngay; audio khởi tạo theo `unlockAudio` ở thao tác đầu (Req 1.10) |
| `#logo=end&kind=be1\|be2\|be3\|good` | gọi `finishEnding(kind)` trực tiếp (mặc định `be1`), bỏ hoạt cảnh |
| `&logoimg=full` / `&logoimg=none` | truyền vào `loadLogoImages` để giả lập lỗi ảnh (Req 28.15) |

`end=…` hiện có vẫn chạy `startEnding` rồi `finishEnding` có logo. Không có tham số thì không có tác dụng gì (Req 28.16, 1.11).

#### 20.6 Text_Title_Fallback và lỗi

- Không ảnh: `#screenLogo` chứa `.logoText` "OVERTIME" ở Start_Screen, Ending_Screen và lớp `#logoIntro`; Logo_Intro vẫn dài 5 s, bỏ qua được, có âm (Req 28.15).
- Lỗi `getImageData` (canvas bị taint khi mở bằng `file://`): bắt lỗi, rơi về chế độ `full` (vẽ ảnh đầy đủ, không tách tay).
- Ảnh hai file khác kích thước: coi như không có Logo_Nohands_Image (chế độ `full`), `console.warn` một lần.

#### 20.7 Hiệu chỉnh `LOGO_GEOM` (script Node tạm, bắt buộc)

Bị chặn cho tới khi người dùng thêm `logo_overtime.png` và `logo_overtime_nohands.png` vào `public/assets/textures/`. `node_modules` chỉ có fast-check, three, vite, nên không thêm thư viện:

1. Script `tools/tmp_logo_calib.mjs`: decoder PNG tối thiểu (đọc chunk IHDR/IDAT, `zlib.inflateSync`, bỏ filter 0–4, hỗ trợ RGB/RGBA 8 bit, không interlace).
2. Kiểm hai ảnh cùng kích thước 1024×576 (hoặc ghi tỉ lệ).
3. Diff `max |Δ| > 24` → các vùng liên thông lớn nhất là ba bàn tay; in hộp bao (cộng lề 2 px) theo thứ tự x.
4. `clipY` mỗi tay: dòng đầu tiên từ trên xuống trong cột của hộp mà Nohands có pixel chữ (sáng > ngưỡng) chiếm ≥ 30% bề ngang hộp.
5. LED: tâm khối pixel có R > 180, G < 80, B < 80 lớn nhất ở nửa phải.
6. Con mắt: tâm vùng tối nhất trong mặt đồng hồ bên trái (con ngươi), bán kính tròng mắt theo biên màu; bán kính mặt đồng hồ theo vòng tròn viền sáng.
7. In `LOGO_GEOM` mới, chép vào `logo_anim.js`, chạy lại test Property 27–30, rồi xóa script.

#### 20.8 Correctness Properties bổ sung

Các property dưới đây kiểm `logo_anim.js` (thuần). Luồng DOM, layout và âm kiểm bằng ví dụ và kiểm thủ công.

#### Property 27: Thứ tự pha và mốc Logo_Entrance (file `tests/prop-27-logo-entrance.test.mjs`)

*For any* `t` ∈ [0, 10] và mọi `reduced`, `intro`: `alpha` không giảm trên [0; 4,5], bằng 1 trên [0,6; 4,5]; `eyeX = 0` ngoài [0,6; 1,8]; `led = 0` khi `t < 1,9` và `led > 0` tại một `t` nào đó trong [1,9; 2,0]; `rise = 0` khi `t ≤ 2,0`, không giảm, bằng 1 khi `t ≥ 2,8`; `finger = 0` khi `t ≤ 2,8`; `phase` đi đúng thứ tự `fade, eye, led, rise, settle, idle` (với `intro` thêm `out`, `done`). Với `intro`, `alpha(5,0) = 0`, `alpha` giảm trên [4,5; 5,0] và `LOGO_INTRO_DURATION` ∈ [4; 6]. Không có `intro` thì `alpha = 1` với mọi `t ≥ 0,6`. Gọi hai lần cùng đối số cho cùng kết quả.

**Validates: Requirements 28.3, 28.6, 28.14, 22.6**

#### Property 28: Con mắt trong mặt đồng hồ, bàn tay bị chữ che và ngón tay lệch pha (file `tests/prop-28-logo-geometry.test.mjs`)

*For any* `t` ∈ [0, 10]: `|eyeX| ≤ 1` và `iris + |eyeX|·range ≤ face − 2`
với `LOGO_GEOM` hiện hành; mọi `rise`, `finger` ∈ [0, 1]; với mỗi tay, `dy = (1 − rise)·(y1 − clipY + 4)` không tăng theo `t`, và khi `rise = 0` toàn bộ hộp sau dịch nằm dưới `clipY` (`y0 + dy ≥ clipY`), tức không pixel nào hiện; độ lệch ngón `finger·FINGER_AMP` ∈ [0; 8] px với `FINGER_AMP` ∈ [2; 8] và chu kỳ `FINGER_PERIOD` ∈ [0,6; 2]; khi `rise = 1` cổ tay có `dy = 0` (bám mép chữ, sai lệch so với Logo_Full_Image 0 ≤ 4 px). *For any* `t ≥ 3,0`, không có hai tay cùng có `finger ≥ 0,98` (lệch pha); trong mỗi chu kỳ 1,2 s mỗi tay đạt `finger ≥ 0,98` và `≤ 0,02` (biên độ đầy đủ).

**Validates: Requirements 28.3, 28.4, 28.14, 22.6**

#### Property 29: Giới hạn nhấp nháy của đèn LED (file `tests/prop-29-logo-led.test.mjs`)

*For any* `t0` ∈ [1,9; 60] và cờ `lim` (`reduced` hoặc `intro`), lấy mẫu `led` mỗi 0,005 s trong cửa sổ [t0; t0 + 1]: số lần chuyển (đoạn đơn điệu nối mức thấp với mức cao) ≤ 3 khi `lim` sai và ≤ 1 khi `lim` đúng. Khi `lim` đúng: mỗi lần chuyển kéo dài ≥ 0,25 s, `max(led) − min(led)` trên toàn chu kỳ ≤ 0,5, và độ thay đổi giữa hai mẫu liên tiếp ≤ 0,5 · 0,005 / 0,25. Với `intro = true`, kết quả của `reduced = false` và `reduced = true` trùng nhau với mọi `t`. Khi `lim` sai, `led` lặp lại có chu kỳ (có bật và tắt trong mỗi cửa sổ 1 s sau `t` 1,9). Không phụ thuộc `reduced`, `alpha` là hàm của `t` duy nhất (không đổi độ sáng toàn logo theo LED).

**Validates: Requirements 28.5, 28.3, 28.14, 22.6, 24.1, 24.4**

#### Property 30: Lịch âm Logo_Intro (file `tests/prop-30-logo-sound-schedule.test.mjs`)

Lịch âm là hàm thuần `logoSoundSchedule(skipAt)` trong `logo_anim.js` trả danh sách `{ id, t }` (mà `audio.js` thực thi bằng `setTimeout`). *For any* `skipAt` ∈ [0; 6] ∪ {∞}: mọi `logoTick` có `t < min(skipAt, 4,5)` và khoảng cách giữa hai tiếng liên tiếp bằng một hằng số trong [0,5; 1]; tiếng tick đầu ở `t = 0`; `logoImpact` xuất hiện đúng một lần ở `t` cách 0,6 không quá 0,1 khi `skipAt > 0,6`, và không xuất hiện khi `skipAt ≤ 0,6`; `logoBuzz` xuất hiện đúng một lần ở `t` cách thời điểm LED bật lần đầu (theo Property 27) không quá 0,1 khi `skipAt` lớn hơn mốc đó, và không xuất hiện trong trường hợp ngược lại; không có mục nào có `t ≥ skipAt`.

**Validates: Requirements 28.11, 28.7, 28.14, 22.6**

#### 20.9 Kế hoạch kiểm thử, file và rủi ro

Property 27–30 dùng fast-check `numRuns: 100`, dòng đầu `// Feature: night-shift-horror, Property N: <tiêu đề>`, mỗi property một test.

Test ví dụ mới (`tests/logo.test.mjs`, chỉ import `logo_anim.js`): mốc `phase` tại t = 0; 0,7; 1,85; 2,4; 2,9; 3,1; 4,6; 5,0; `logoState` với `t < 0` như `t = 0`; `logoSoundSchedule(Infinity)` có đúng 7 tick, 1 impact, 1 buzz. Phần DOM (`main.js`, `logo.js`) không có harness trong repo nên kiểm thủ công.

Kiểm thủ công (chạy `npm run dev` trong terminal riêng):

- `http://localhost:5173/` : Click_To_Start_Screen đen, chữ mờ dần lên xuống, không âm; click → logo hiện trong < 300 ms, tick đều, impact lúc chữ hiện rõ, rè điện khi LED bật; 5 s sau hiện Content_Warning_Screen, âm tắt dần; nhạc menu chỉ bắt đầu sau I UNDERSTAND.
- Như trên nhưng nhấn phím Space để bắt đầu và giữ phím: intro không bị bỏ qua; nhả rồi nhấn lại: bỏ qua, âm tắt trong 0,3 s; nút I UNDERSTAND không bị kích hoạt bởi cú click bỏ qua.
- Bỏ qua lúc t ≈ 0,3 s: không có impact, không có rè điện.
- `http://localhost:5173/#logo=intro` : giống đường không tham số.
- `http://localhost:5173/#logo=menu` : logo 50% bề ngang, tiêu đề chữ ẩn, đoạn giới thiệu và ba nút không chồng, không cuộn ở 1280×720 và cửa sổ nhỏ; mở/đóng SETTINGS không chạy lại Entrance; CREDITS → BACK chạy lại Entrance; không âm logo, chỉ `menu_sleep`.
- `#logo=menu` với Reduced flashing bật trong SETTINGS: LED mờ lên xuống chậm, biên độ nhỏ.
- `#logo=end&kind=be1`, `be2`, `be3`, `good` : logo 40% ở trên, tiêu đề và nút ở dưới không bị che; cú đập trầm và chuông méo đúng một lần; bấm MAIN MENU → đuôi âm tắt trong 1 s.
- `#end=be1` : logo chỉ hiện sau hoạt cảnh.
- `#logo=menu&logoimg=full` : ảnh đủ ba tay, mắt và LED chạy, tay không nhô lên; `#logo=intro&logoimg=none` : chữ "OVERTIME" ở intro, menu và ending, intro vẫn 5 s có âm.
- Kiểm bằng mắt tại t ≥ 3 s: bàn tay trùng vị trí ảnh gốc, không viền hở ở chỗ nối dải ngón, con ngươi không ra ngoài mặt đồng hồ.

File sửa:

| File | Mục |
|---|---|
| `src/logo_anim.js` | mới: `LOGO_GEOM`, `LOGO_T`, `LOGO_INTRO_DURATION`, `logoState`, `ledLevel`, `logoSoundSchedule` (20.1, 20.8) |
| `src/logo.js` | mới: `loadLogoImages`, `mountLogo`, `unmountLogo`, cắt tay, vẽ mắt và LED, Text_Title_Fallback (20.2, 20.6) |
| `src/main.js` | 20.3 mode `click`/`intro`, `showClickToStart`, `startLogoIntro`, `endIntro`, chặn 250 ms trên Content_Warning_Screen, điều kiện `unlockAudio`, mount/unmount logo ở `showMainMenu`, `finishEnding`, `showScreen`; 20.5 debug `logo`, `kind`, `logoimg` |
| `src/audio.js` | 20.4 `logoBus`, `logoTick`, `logoImpact`, `logoBuzz`, `logoEndHit`, `logoIntroStart`, `logoFade`, ROUTE `'logo'` |
| `index.html` | `<title>OVERTIME</title>`, `#screenLogo`, `#clickStart`, `#logoIntro` |
| `style.css` | 20.2 kích thước logo, `.menu`, `.ending`, `#clickStart` + `@keyframes clickPulse`, `.logoText` |
| `public/assets/textures/logo_overtime.png`, `logo_overtime_nohands.png` | người dùng cung cấp |
| `tests/prop-27-logo-entrance.test.mjs` … `tests/prop-30-logo-sound-schedule.test.mjs`, `tests/logo.test.mjs` | mới |
| `src/music.js` | không đổi |

Rủi ro:

- `LOGO_GEOM` hiện chỉ là ước lượng. Trước khi chạy script 20.7, bàn tay có thể bị cắt lệch hoặc lộ dưới mép chữ. Không bật chế độ `layered` khi chưa hiệu chỉnh: nếu script chưa chạy, để cờ `LOGO_GEOM.calibrated = false` và `logo.js` dùng chế độ `full`.
- Ngưỡng diff 24 có thể bắt cả nhiễu nén nếu Logo_Nohands_Image được xuất lại bằng trình sửa ảnh. Script in số pixel mỗi vùng; vùng lạ ngoài ba hộp thì tăng ngưỡng hoặc chỉ diff trong ba hộp.
- Tô tròng trắng bằng một màu trung bình có thể lộ vết khi con ngươi dịch. Nếu thấy vết, giảm `range` xuống 7 px hoặc tô bằng gradient lấy mẫu hai bên.
- Bố cục menu có logo 360u có thể tràn khi đoạn giới thiệu dài. Phương án dự phòng là logo 576u (45%), vẫn trong khoảng 40–60%.
- Trình duyệt có thể đưa `click` của cú bỏ qua tới nút I UNDERSTAND nếu dựng màn quá nhanh; khoảng chặn 250 ms xử lý việc này, cần kiểm trên thiết bị cảm ứng (`touchend` → `click` trễ ~300 ms ở một số trình duyệt). Nếu vẫn lọt, tăng lên 400 ms.

### 21. (mới – đợt 12) Ghost_Visit: ma nữ ghé cửa phòng bảo vệ, bỏ Back_Wall_Painting

Phạm vi: Req 29 (tiêu chí 1–20), Req 14 (1–13), 7.8, 8.16, 17.1/2/7/8, 18.6, 19.2/9/11, 20.1, 22.3, 22.7. Phần này thay cho sự kiện Painting_Woman đợt 11 (`painting`, `painting_start`, `painting_end`, `finishPainting`, khung tranh treo ở cửa, `showPainting`). Các mục cũ đã đánh dấu "(thay bằng §21 – đợt 12)".

Chốt với người dùng:

- Bad_Ending_3 xảy ra ở mọi Night (khoản trừ 15 giây đưa Night_Timer về 0).
- Player đã ở Rear_View khi Ghost_Warning bắt đầu ⇒ Ghost_Jumpscare ngay trong cùng lần cập nhật.
- Hết giờ trong lúc Ghost_Visit chạy, trước khoản trừ ⇒ thua hết giờ thông thường (`endReason = null`).
- Luật 20 giây CAM 3 nổ khi đang có Ghost_Visit ⇒ gắn vào Ghost_Visit đó, hình phạt tối đa 1 lần.

(cập nhật – đợt 12b) Phạm vi bổ sung: Req 7.9, 14.1/2/11/12/14, 29.1–29.4/16–19 bản 12b, 22.7 bản 12b, glossary Ghost_Trigger, Pending_Ghost, Ghost_Cooldown, CAM3_DEADLINE, Scare_Blocker. Ghost_Visit chỉ bắt đầu từ Ghost_Trigger do lỗi ở CAM 3 (`late`: CAM 3 đạt CAM3_DEADLINE 25/22/20 giây ở mọi Night; `false`: False_Report trên CAM 3), qua hàng chờ Pending_Ghost (tối đa 1, gộp) và Ghost_Cooldown 20 giây. Visit_Plan, Visit_Clock, giới hạn 30 giây đầu Night và `makeVisitPlan` bị bỏ. Scare_Blocker nay hoãn cả nguồn `late`. Chỉ `ghost=` (nguồn `debug`) bỏ qua hàng chờ.

Đã có trong code (commit 826289e), design chỉ ghi nhận:

- F0 hotfix: `showPainting` trong `world3d.js` luôn đặt `pw.group.visible = false`, khung tranh không bao giờ hiện. Việc bỏ hẳn khung và clip plane vẫn thuộc 21.6.
- `knock_far` và `c2_knock` đã bị bỏ khỏi danh sách MICRO ngẫu nhiên trong `music.js`: chỉ ma nữ gõ cửa.
- Lỗi `setStaffPhoto('wax')` đã sửa.
- Mắt logo làm mượt (ghi chú ở §20).

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Warning: Ghost_Trigger, được phép (không ghost, không Scare_Blocker, cooldown ≥ 20, timeLeft ≥ 10 – cập nhật đợt 12c)
  Idle --> Pending: Ghost_Trigger, chưa được phép
  Pending --> Pending: Ghost_Trigger mới (gộp)
  Pending --> Warning: lần update đầu tiên được phép
  Pending --> Idle: được phép nhưng timeLeft < 10 (bỏ, xóa CAM 3 painting)
  Warning --> Scare: Facing_Rear đúng (kể cả ngay lần cập nhật bắt đầu)
  Warning --> Idle: t ≥ 6 (leave, không hậu quả)
  Scare --> Idle: t ≥ 4 (đợt 12c) → Paralysis 5, −15 s (có thể Bad_Ending_3)
  Warning --> [*]: Night kết thúc / thử lại / rời Night
  Scare --> [*]: Night kết thúc / thử lại / rời Night
```

#### 21.1 Trạng thái và hằng số (`game.js`)

```js
export const GHOST_WARNING = 6;                          // Req 29.5, 29.11
export const GHOST_MIN_GAP = 20;                         // Ghost_Cooldown, Req 29.2
export const GHOST_TAIL = 10;                            // Req 29.4 (cập nhật – đợt 12c): GHOST_WARNING + PAINTING_EVENT
export const CAM3_DEADLINES = { 1: 25, 2: 22, 3: 20 };   // CAM3_DEADLINE theo Night, Req 14.1
export const CAM3_DEADLINE = 20;                         // giữ export để tương thích; code mới dùng CAM3_DEADLINES[night]
// PAINTING_EVENT = 4 (Ghost_Jumpscare; cập nhật – đợt 12c, trước là 3), PAINTING_PENALTY = 15 giữ nguyên; GHOST_MIN_START bị bỏ
```

| Trường | Kiểu | Ý nghĩa |
|---|---|---|
| `ghost` | `null \| {phase:'warning'\|'scare', t, sign:'laugh'\|'knock', source:'late'\|'false'\|'debug', cam3:boolean}` | Ghost_Visit đang chạy (tối đa 1). `cam3 = true` khi có Anomaly CAM 3 stage `painting` gắn vào |
| `pending` | `null \| {source:'late'\|'false', cam3:boolean}` | Pending_Ghost: tối đa 1 Ghost_Trigger đang chờ |
| `cooldown` | `number` | Ghost_Cooldown: số giây chơi kể từ khi Ghost_Visit trước kết thúc; `Infinity` lúc Night bắt đầu; không tính khoản trừ 15 giây, không tăng khi tạm dừng |
| `facingRear` | `boolean` | Giá trị Facing_Rear được báo gần nhất |

`painting` bị bỏ khỏi Game_Logic (thay bằng `ghost`). `feedState(3).paintingGone` giữ nguyên ý nghĩa (bức bị ảnh hưởng chính khi `stage === 'painting'`); `stageT` của CAM 3 lấy `ghost?.t ?? 0`. Test đang đọc `game.painting` được sửa theo 21.8.

`setFacingRear(v)`: `this.facingRear = !!v`. Gọi được ở mọi trạng thái; không phát sự kiện.

Sửa xung đột hạn sống: `deadlineOf(cam, a)` (và `night3Deadline` nếu còn dùng) phải trả `CAM3_DEADLINES[night]` cho CAM 3 ở mọi Night, để Anomaly CAM 3 được miễn Anomaly_Lifetime và không bị xóa trước khi Ghost_Trigger `late` xảy ra (Req 6.7). Trước đây Đêm 1–2 không có hạn CAM 3 nên Anomaly hết hạn theo Lifetime như camera khác.

#### 21.2 Nguồn ngẫu nhiên

`makeVisitPlan`, Visit_Plan và Visit_Clock bị bỏ.

- Constructor `Game` nhận `opts.ghostRng`, mặc định là `this.rng`.
- `ghostRng` chỉ được gọi 1 lần mỗi Ghost_Warning, trong `startGhost`, để chọn Warning_Sign (Req 29.5).
- `startNight(n)` không gọi thêm `rng` nào cho ma nữ, nên chuỗi `seq()` trong test chỉ lệch khi một Ghost_Warning thật sự bắt đầu. Test cần chuỗi cố định truyền `ghostRng: () => 0.5` (21.8).
- Tất định (Req 22.7): cùng seed, cùng `ghostRng` và cùng chuỗi lời gọi ⇒ cùng thời điểm Ghost_Trigger, cùng chuỗi Ghost_Visit và cùng Warning_Sign.

#### 21.3 Tích hợp vào `update(dt)` (`game.js`)

Thứ tự trong một lần `update(dt)` (chỉ các bước mới hoặc đổi; bước cũ giữ nguyên chỗ):

```
if status !== 'playing': return
(1)  timeLeft -= dt; paralysis = max(0, paralysis - dt)          // có sẵn
(1b) if !ghost && cooldown !== Infinity: cooldown += dt          // Req 29.2, 29.16
(2)  tickGhost(dt)                                               // TRƯỚC các deadline
(3)  cam4turn, cam1smash, tăng tuổi Anomaly, xóa hết hạn, spawn,
     Fly_Brain (bỏ qua Anomaly có stage != null), roam, passer,
     applyCam1Rule, applyCam3Rule(), applyNight3Deadlines        // applyNight3Deadlines nay chỉ còn CAM 5, CAM 4
(4)  maybeStartPending()
(5)  checkEnd()                                                  // có sẵn
```

`tickGhost(dt)`:

```
if !ghost: return
ghost.t += dt
if ghost.phase === 'warning':
  if facingRear: toScare()                                      // Req 29.10
  else if ghost.t >= GHOST_WARNING: endVisit('leave')            // Req 29.11
else if ghost.t >= PAINTING_EVENT && timeLeft > 0: finishScare() // Req 29.13; timeLeft ≤ 0 → checkEnd (Req 29.20)
```

Khi `timeLeft ≤ 0` trong lúc Ghost_Visit chạy và `reported < need`, `checkEnd()` gọi `lose()` với `endReason = null`; không khoản trừ, không Paralysis (Req 29.20). Vì `timeLeft` giảm ở bước (1) trước `tickGhost`, lần cập nhật đưa `timeLeft` về 0 không bao giờ chạy `finishScare`.

`applyCam3Rule()` (mọi Night, Req 14.1): Anomaly CAM 3 có `!caught && stage == null && age ≥ CAM3_DEADLINES[night]` ⇒ `a.stage = 'painting'` (đúng 1 lần), rồi `trigger('late')`.

`allowed()` = `!ghost && !blocker() && cooldown ≥ GHOST_MIN_GAP && timeLeft ≥ GHOST_TAIL`.

`blocker()` (Scare_Blocker; `ghost` không còn nằm trong đây):

```
return [...anomalies.values()].some(a => a.stage === 'cam4turn' || a.stage === 'cam1smash')
    || (roam?.active && (roam.active.approach != null || roam.active.lunging != null))
    || status !== 'playing'
```

`trigger(src)` với `src ∈ {'late','false'}` (Req 29.1–29.4, 14.2, 14.14), xét theo thứ tự:

```
(a) if ghost && src === 'late': ghost.cam3 = true; return         // gắn vào visit đang chạy: không reset t, hình phạt ≤ 1
(b) if pending: if src === 'late' { pending.source = 'late'; pending.cam3 = true }; return   // gộp
(c) if !ghost && !blocker() && cooldown ≥ 20 && timeLeft ≥ GHOST_TAIL:   // 10 (cập nhật – đợt 12c)
      startGhost(src, src === 'late'); if facingRear: toScare(); return
(d) if !ghost && !blocker() && cooldown ≥ 20 && timeLeft < GHOST_TAIL:
      if src === 'late': removeCam3Painting(); return               // bỏ lượt, không emit
(e) pending = { source: src, cam3: src === 'late' }
```

`maybeStartPending()`:

```
if !pending || ghost || blocker() || cooldown < GHOST_MIN_GAP: return
const p = pending; pending = null
if timeLeft < GHOST_TAIL: if p.cam3: removeCam3Painting(); return  // bỏ
startGhost(p.source, p.cam3)
if facingRear: toScare()
```

Lượt Ghost_Visit đầu tiên của Night không phải chờ vì `cooldown = Infinity`.

Các hàm chuyển pha:

| Hàm | Việc làm |
|---|---|
| `startGhost(src, cam3, forcedSign?)` | `r = ghostRng()`; `sign = forcedSign ?? (r < 0.5 ? 'laugh' : 'knock')`; `ghost = {phase:'warning', t:0, sign, source:src, cam3}`; emit `ghost_warning {sign, source}` |
| `toScare()` | emit `ghost_warning_end {result:'jumpscare'}`; `ghost.phase = 'scare'; ghost.t = 0`; emit `ghost_scare_start {}` |
| `endVisit('leave')` | emit `ghost_warning_end {result:'leave'}`; nếu `ghost.cam3` → `removeCam3Painting()`; `ghost = null; cooldown = 0` |
| `finishScare()` | xem dưới |
| `removeCam3Painting()` | `anomalies.delete(3)` nếu Anomaly CAM 3 có `stage === 'painting'`; không đổi `reported`, không False_Report (Req 14.5) |

```
finishScare():
  paralysis = 5                                       // gán, không cộng dồn (Req 29.13)
  const before = timeLeft
  timeLeft -= PAINTING_PENALTY                        // không cộng vào cooldown
  if ghost.cam3: removeCam3Painting()
  let lost = false
  if before > 0 && timeLeft <= 0 && reported < need:
    timeLeft = 0; endReason = 'painting'; lose(); lost = true   // Bad_Ending_3 ở mọi Night
  ghost = null; cooldown = 0
  emit('ghost_scare_end', { lost })
```

`lose()` phát `lost {night, reason: endReason}` trước `ghost_scare_end {lost:true}`; main.js chọn `be3` theo `reason`. Nếu khoản trừ để lại `timeLeft > 0`, Night tiếp tục (Req 14.7).

`report(cam)` thêm các nhánh `busy` trước logic cũ, không đổi Paralysis, Reported_Count hay Anomaly:

- `ghost?.phase === 'scare'` (Req 7.8, 29.12).
- `cam === 3 && anomalies.get(3)?.stage === 'painting'` (Req 14.10), kể cả khi Ghost_Trigger còn nằm trong Pending_Ghost.
- Nhánh `busy` của Lunge giữ nguyên.

Khi kết quả là False_Report và `cam === 3` (CAM 3 trống, có Roaming_Entity, Anomaly có `age < 0.5`, hoặc Anomaly đã bị bắt): sau khi gán Paralysis 5 như cũ, gọi `trigger('false')` (Req 7.9). Trong Ghost_Warning, báo cáo trên camera khác chạy như bình thường (Req 14.11, 29.6). `toggleBrain` không đổi: Fly_Brain bỏ qua Anomaly có `stage != null`, kể cả khi đang chờ (Req 8.16).

Dọn dẹp (Req 29.17, 14.12): `resetNightState()`, `lose()`, `win()`, `abandonNight()` đặt `ghost = null, pending = null, cooldown = Infinity, facingRear = false`, gọi `removeCam3Painting()` nếu có Anomaly CAM 3 stage `painting`; không áp dụng hình phạt, không phát `ghost_*`.

Sự kiện `emit` (không đổi so với bản 12; `painting_start`, `painting_end` bị bỏ):

| Sự kiện | Dữ liệu | Khi nào |
|---|---|---|
| `ghost_warning` | `{sign:'laugh'\|'knock', source:'late'\|'false'\|'debug'}` | `startGhost` |
| `ghost_warning_end` | `{result:'jumpscare'\|'leave'}` | `toScare`, `endVisit('leave')` |
| `ghost_scare_start` | `{}` | `toScare` |
| `ghost_scare_end` | `{lost:boolean}` | `finishScare` |
| `lost` (có sẵn) | `{night, reason: endReason}` | `reason === 'painting'` ⇒ Bad_Ending_3 |

Kết thúc Night giữa chừng không phát `ghost_warning_end`; main.js dừng Warning_Sign trong các handler `won`/`lost` và khi rời Night (21.4).

Helper thử nhanh `debugGhost(kind)` (Req 29.19), nguồn `debug`, bỏ qua Pending_Ghost, Scare_Blocker, Ghost_Cooldown và giới hạn `GHOST_TAIL` (10 giây, cập nhật – đợt 12c), không tạo Anomaly:

```
debugGhost(kind):
  if status !== 'playing' || ghost: return
  startGhost('debug', false, kind === 'scare' ? undefined : kind)   // tốn 1 lời gọi ghostRng như thường
  if kind === 'scare' || facingRear: toScare()
```

Khi kết thúc, Ghost_Visit `debug` vẫn đặt `cooldown = 0`. `debugBoot` với `painting=1` (mọi Night): `debugAnom(3)` rồi đặt `age = CAM3_DEADLINES[night]`, để lần `update` kế tiếp đi qua `applyCam3Rule` và `trigger('late')` như bình thường.

#### 21.4 `main.js`

Facing_Rear và chặn điều khiển:

- `setMode(m)` gọi `game.setFacingRear(m === 'rear')`. Lệnh quay (nút, phím S) đặt mode `'rear'` ngay khi ra lệnh, trước khi cú xoay camera hoàn tất, nên khớp "Facing_Rear đúng khi Player ra lệnh quay" (Req 29.10).
- `jumpscareActive()` = `game.ghost?.phase === 'scare' || game.roam?.active?.lunging != null || endAnim`. Ghost_Warning không nằm trong đó nên được tạm dừng (Req 29.16).
- Nút "⟲ Back to desk", phím S và click Interactable bị bỏ qua chỉ khi `game.ghost?.phase === 'scare'` (Req 29.12). Ghost_Warning không chặn gì (Req 29.6).
- `ghost_scare_start` vẫn gọi `closeModal()` để phòng trường hợp lệch trạng thái.

Handler sự kiện (không đổi so với bản 12):

| Sự kiện | Xử lý |
|---|---|
| `ghost_warning` | `sfx.ghostSignStart(sign)` |
| `ghost_warning_end` | `sfx.ghostSignStop(0.2)` |
| `ghost_scare_start` | `closeModal()`; nếu `mode !== 'rear'` → `setMode('rear')`; `sfx.duckAmbience(1.0, 2400)`; `sfx.jumpscare()`; `music.micro.play('breath_a', {route:'spatial', pos:[0.2,1.0,2.2], gain:0.35, rate:0.85})`; `music.event('impact')`; `fx.noise = 1`; `whisperDone = false` |
| `ghost_scare_end` | nếu `!lost` → `toast('-15 seconds', 2600)`; `fx.red = 0.5 * flashScale()`; giữ Player ở Rear_View |
| `lost` | `reason === 'painting'` ⇒ `be3` ở mọi Night, nút RETRY NIGHT N (đã có); thêm `sfx.ghostSignStop(0.2)` |
| `won` | thêm `sfx.ghostSignStop(0.2)` |

`whisper_rev` ở mốc 700 ms không dùng `setTimeout`: vòng lặp khung hình kiểm tra `game.ghost?.phase === 'scare' && game.ghost.t >= 0.7 && !whisperDone` rồi phát `music.micro.play('whisper_rev', {route:'spatial', pos:[0.2,1.1,2.2]})` và đặt `whisperDone = true`.

MicroDirector: điều kiện tạm hoãn Micro_Event ngẫu nhiên thêm `|| game.ghost`. `knock_far` đã bị bỏ khỏi danh sách Micro_Event ngẫu nhiên (commit 826289e), nên không còn tiếng gõ ngẫu nhiên dễ nhầm với Knock_Sign.

Vòng lặp khung hình:

- `room3d.showGhost(game.ghost?.phase === 'scare', game.ghost?.t ?? 0, flashScale())` thay cho `showPainting`.
- `sfx.ghostSignTick(dt)` chỉ gọi khi `!paused`; khi tạm dừng `sfx.suspend()` dừng AudioContext, và nhịp gõ/cười tiếp tục từ chỗ cũ khi `resume()` (Req 29.9).
- Bỏ `canvasStretch` và 3 `setTimeout` gõ cửa của đợt 11.

`debugBoot`: `ghost=laugh|knock|scare` (mọi Night) gọi `game.debugGhost(kind)` ngay sau khi Night bắt đầu; với `scare` thêm `setMode('rear')` trước. `painting=1` dùng được ở mọi Night, theo 21.3.

#### 21.5 `audio.js`: Warning_Sign

Định tuyến: `ghostBus` là một `GainNode` nối vào panner spatial tại cửa `[0, 1.0, 2.5]` qua `_panner` có sẵn, đi vào bus spatial nên theo thanh "Volume" và "Effects" (Req 29.9). Bảng `ROUTE` thêm `ghostKnock` và `ghostLaugh` → `spatial`. Warning_Sign không qua MicroDirector và không tăng bộ đếm `live` (Req 19.11).

API:

| Hàm | Việc làm |
|---|---|
| `ghostSignStart(sign)` | Tạo `ghostBus` mới (gain 1); `state = {sign, next: 0.1, phraseIdx: 0}` (âm đầu ≤ 0,2 giây) |
| `ghostSignTick(dt)` | `state.next -= dt`; khi `≤ 0` phát một tiếng gõ hoặc một chuỗi cười và đặt lại `next` |
| `ghostSignStop(fade = 0.2)` | Ramp `ghostBus.gain` về 0 trong `fade` giây, ngắt kết nối sau đó, xóa `state` |

Knock_Sign (Req 29.7):

- Nguồn: buffer đã giải mã `knock_far` lấy qua `music.micro.buffer?.('knock_far')` → `AudioBufferSourceNode` vào `ghostBus`, `playbackRate` ngẫu nhiên 0,88–0,95.
- Dự phòng khi buffer `null`: tổng hợp 2 cú gõ cách nhau 0,11 giây, mỗi cú là noise 15 ms qua bandpass 180 Hz cộng tone 90 Hz tắt dần 0,12 giây.
- Nhịp: `next = 0.5 + 0.7 · Math.random()` (0,5–1,2 giây). Trường hợp chậm nhất: lần 1 ở 0,1 giây, lần 5 ở `0.1 + 4 × 1.2 = 4.9` giây < 6, nên luôn có ít nhất 5 lần gõ.

Laugh_Sign (Req 29.8): chuỗi đầu ở 0,1 giây, các chuỗi sau cách 2,4–3,0 giây, nên chuỗi thứ hai bắt đầu trước 3,1 giây (≥ 2 chuỗi trong 6 giây). Công thức một chuỗi cười:

| Thành phần | Tham số |
|---|---|
| Âm tiết | 4–6 tiếng "ha", mỗi tiếng 110–170 ms, nghỉ 60–90 ms (chuỗi dài 1,0–2,2 giây) |
| Nguồn | 2 oscillator `sawtooth` lệch ±12 cent; f0 đầu chuỗi 380–460 Hz, trượt xuống ~25% qua cả chuỗi (cuối ≥ 285 Hz, nằm trong 200–500 Hz) |
| Vibrato | LFO 6 Hz, biên độ ±3% vào `detune`/`frequency` |
| Hơi thở | noise burst 30 ms ở đầu mỗi âm tiết |
| Formant | 3 bandpass song song ≈ 850 Hz Q6, 1250 Hz Q7, 2900 Hz Q9, gain 1 / 0,6 / 0,25, cộng lại |
| Bao âm | attack 15 ms, tắt dần hàm mũ trong âm tiết |
| Vang | 2 delay hồi tiếp 0,13 s và 0,19 s, feedback 0,35, lowpass 2500 Hz, wet 0,35 |

`Math.random` dùng được ở đây vì đây là trình diễn âm thanh, không thuộc Game_Logic. Nếu `music.micro` chưa có `buffer(name)`, thêm getter nhỏ trong `music.js` trả buffer đã giải mã hoặc `null`.

#### 21.6 `world3d.js`: ma nữ ở cửa, bỏ khung tranh

Đã có (commit 826289e): F0 hotfix, `showPainting` luôn đặt `pw.group.visible = false` nên khung tranh không bao giờ hiện. Phần dưới đây vẫn phải làm.

- Đổi `makePaintingWoman` thành `makeDoorGhost`. Xóa khung mạ vàng, plane nền tối (void), loader `guard_painting.jpg`, `resetArt` và 5 `clipPlanes`. Không cần clip vì mọi phần của hình được giữ ở `z ≤ 2.6`, luôn ở phía trong mặt cửa `Pub_Doors` (z = 2,7) (Req 29.14).
- Room không thêm group khung tranh nào; Back_Wall_Painting không tồn tại (Req 14.3).
- Mô hình `ghostly_woman.glb`; nếu không tải được dùng plane 2D Painting_Woman vẽ bằng code, chạy cùng trình tự.
- Xuất `showGhost(on, t, flash)` thay cho `showPainting` và cập nhật lời gọi trong `main.js`; không giữ alias cũ.
- `setStaffPhoto` giữ nguyên. Hiển thị `paintingGone` của CAM 3 giữ nguyên.

`showGhost(on, t, flash)`:

```
if !on: group.visible = false; doorLight.intensity = 0; return
tq = floor(t * 12) / 12                         // stop-motion 12 lần/giây (∈ [9, 14])
```

| Pha theo `tq` | Hình | Ánh sáng cửa |
|---|---|---|
| 0–1,0 s | Đứng ở ngưỡng cửa `(0, y, 2.55)`, hiện dần theo bậc (opacity, chiều cao 0,6 → 1,0) | `PointLight` mới tại `(0, 2.0, 2.35)` bật/tắt theo mẫu 6 Hz |
| 1,0–2,0 s | Trôi lơ lửng z 2,55 → 1,6, cao dần tới 1,6 m, đung đưa | Ổn định mờ |
| 2,0–2,35 s | Đứng im, đầu nghiêng 0,35 rad | Ổn định mờ |
| 2,35–3,0 s | Lao giật cục tới camera `(0, 1.3, 0.7)`, dừng cách 0,15 m, rung ±0,02 mỗi bước | Tắt |

(cập nhật – đợt 12c) Bảng trên tính theo thời gian hoạt cảnh 0–3 s. Từ đợt 12c `showGhost` chỉ là dự phòng của Ghost_Jumpscare_Video và main.js truyền `t · 3/4`, nên hoạt cảnh giãn đều trên 4 s (xem 21.10).

Mọi vị trí tính từ `tq` nên tư thế giữ nguyên giữa hai bước. Reduced_Flash_Mode (`flash < 1`): mẫu bật/tắt chậm còn 3 Hz và biên độ ×0,5, nên tối đa 3 lần chớp mỗi giây và chênh sáng ≤ 50% (Req 29.14, 18.6). `Pub_Doors` không đổi tư thế.

#### 21.7 Correctness Properties bổ sung

Generator dùng chung với các property trước (seed `mulberry32`, Night 1..3, chuỗi thao tác), thêm thao tác `{op:'rear', v:boolean}` (gọi `setFacingRear`) và `{op:'pause', n}` (bỏ n lần `update`). Property cần Ghost_Trigger dùng thao tác `report(3)` và để Anomaly CAM 3 sống quá hạn.

#### Property 31: Ghost_Visit chỉ từ Ghost_Trigger (file `tests/prop-31-ghost-trigger.test.mjs`)

*For any* seed, Night và chuỗi thao tác không có lỗi ở CAM 3 (không False_Report trên CAM 3, mọi Anomaly CAM 3 được báo cáo hoặc bị bắt trước hạn), không có sự kiện `ghost_warning` nào. Ghost_Trigger `late` xảy ra đúng 1 lần cho mỗi Anomaly CAM 3, đúng ở lần `update` mà Anomaly_Age đạt `CAM3_DEADLINES[night]`; Ghost_Trigger `false` xảy ra khi và chỉ khi `report(3)` cho False_Report; báo cáo sai hay Anomaly quá hạn ở camera khác không bao giờ tạo Ghost_Trigger.

**Validates: Requirements 29.1, 14.1, 7.9, 22.7**

#### Property 32: Pha và hình phạt Ghost_Visit (file `tests/prop-32-ghost-visit.test.mjs`)

*For any* seed, Night và chuỗi thao tác gồm `setFacingRear`, `tick`, `report` và tạm dừng: tại mọi thời điểm có tối đa 1 Ghost_Visit; Ghost_Warning kéo dài không quá 6 giây cộng 1 `dt`; Ghost_Jumpscare bắt đầu khi và chỉ khi Facing_Rear đúng trong một lần cập nhật của Ghost_Warning; mỗi Ghost_Jumpscare dẫn tới đúng một hình phạt (Paralysis gán bằng 5, Night_Timer giảm 15) trừ khi Night kết thúc trước; `endReason === 'painting'` khi và chỉ khi `before > 0 && after ≤ 0 && reported < need`; hết giờ trong Ghost_Visit trước khoản trừ cho `endReason = null` và không có hình phạt; Ghost_Visit không bao giờ đổi Reported_Count; Ghost_Cooldown không tính khoản trừ 15 giây; `report` trả `busy` trong Ghost_Jumpscare và chạy bình thường trên camera khác trong Ghost_Warning.

**Validates: Requirements 29.5, 29.10, 29.11, 29.12, 29.13, 29.20, 7.8**

#### Property 33: Hàng chờ, gộp, cooldown và bỏ lượt (file `tests/prop-33-ghost-queue.test.mjs`)

*For any* seed, Night và chuỗi thao tác: luôn có tối đa 1 Pending_Ghost; Ghost_Trigger mới khi đã có Pending_Ghost được gộp (nguồn thành `late` và `cam3 = true` nếu trigger mới là `late`); mỗi Ghost_Warning không phải `debug` bắt đầu khi Ghost_Cooldown ≥ 20 giây chơi kể từ Ghost_Visit trước kết thúc, còn Ghost_Visit đầu tiên của Night không phải chờ; không Ghost_Warning nào bắt đầu khi có Scare_Blocker; khi được phép mà `timeLeft < GHOST_TAIL` (10, cập nhật – đợt 12c) thì trigger bị bỏ (không emit) và Anomaly CAM 3 stage `painting` liên quan bị xóa; trigger `late` khi đang có Ghost_Visit thì gắn vào Ghost_Visit đó thay vì vào hàng chờ.

**Validates: Requirements 29.2, 29.3, 29.4, 14.2, 14.14**

#### Property 34: CAM 3 qua Ghost_Visit ở mọi Night (file `tests/prop-34-cam3-ghost.test.mjs`)

*For any* seed, Night 1–3 và chuỗi thao tác: Anomaly CAM 3 chưa báo cáo, chưa bị bắt vào stage `painting` đúng 1 lần khi Anomaly_Age đạt `CAM3_DEADLINES[night]` (25/22/20 giây); Fly_Brain không bao giờ bắt Anomaly đó, kể cả khi trigger đang chờ; `report(3)` trả `busy` khi Anomaly ở stage `painting`; Anomaly bị xóa khi Ghost_Visit gắn với nó kết thúc (bỏ đi hoặc Ghost_Jumpscare) hoặc khi trigger bị bỏ, với Reported_Count không đổi; gộp hay gắn trigger không làm hình phạt áp dụng quá 1 lần cho một Ghost_Visit.

**Validates: Requirements 14.1, 14.2, 14.4, 14.5, 14.10, 14.14, 8.16**

#### Property 35: Tạm dừng giữ nguyên Ghost_Visit (file `tests/prop-35-ghost-pause.test.mjs`)

*For any* trạng thái đạt được bằng chuỗi thao tác ngẫu nhiên, khi `paused = true` và không gọi `update`, các trường `ghost`, `pending`, `cooldown`, `facingRear` giữ nguyên giá trị; `report` và `toggleBrain` gọi trong lúc tạm dừng không đổi các trường đó.

**Validates: Requirements 29.16, 20.1**

Ảnh hưởng tới property cũ:

- Property 9: luật CAM 3 nay áp dụng ở mọi Night với hạn `CAM3_DEADLINES[night]`, kiểm tra stage `painting` và Ghost_Trigger `late` thay cho `painting_start`.
- Property 10 (Painting_Woman đợt 11) lỗi thời, thay bằng Property 32 và 34.

#### 21.8 Test cần sửa

| File | Thay đổi |
|---|---|
| `tests/prop-10-painting.test.mjs` | Xóa, thay bằng `prop-34-cam3-ghost` (Property 34) |
| `tests/prop-09-*.test.mjs` | CAM 3 ở Đêm 1–2 nay vào stage `painting` ở 25/22 giây (trước đây "không có luật ở Đêm 1–2"); kiểm tra stage `painting` và trigger `late` thay cho `painting_start` / `g.painting` |
| `tests/prop-14-*.test.mjs` | Snapshot thêm `ghost`, `pending`, `cooldown`, `facingRear`; bỏ `painting` |
| `tests/prop-05-*.test.mjs` | `fc.pre` loại pha `scare` và CAM 3 stage `painting`; `report(3)` False_Report nay còn gọi `trigger('false')` (Paralysis không đổi) |
| `tests/prop-06-*.test.mjs` | Sửa chú thích nhắc `painting` |
| `tests/game.test.mjs` L232–303 | Viết lại ví dụ Painting_Woman (xem dưới) |
| `tests/game.test.mjs` L565–573 | `feedState` deepEqual không đổi nếu tập khóa giữ nguyên; chỉ nguồn `stageT` của CAM 3 đổi |
| `game.test.mjs` và các prop test có Anomaly CAM 3 sống quá 22–25 giây ở Đêm 1–2 | Rà lại: test Lifetime 30 giây, test chạy Night 1 bằng `seq()`; CAM 3 nay được miễn Lifetime và tạo Ghost_Trigger |
| Helper tạo `Game` | Truyền `ghostRng: () => 0.5` khi test dựa vào chuỗi `seq()` cố định |

Ví dụ mới hoặc viết lại trong `game.test.mjs` (Req 22.7):

1. CAM 3 Đêm 1 đạt 25 giây (Đêm 2: 22, Đêm 3: 20) ⇒ stage `painting`, `ghost_warning {source:'late'}`; không quay ⇒ sau 6 giây `ghost_warning_end {result:'leave'}`, Anomaly CAM 3 bị xóa, Reported_Count không đổi.
2. `report(3)` khi CAM 3 trống ⇒ Paralysis 5 và `ghost_warning {source:'false'}`.
3. Chơi không lỗi ở CAM 3 ⇒ không có `ghost_warning`.
4. Quay ra Rear_View trong Ghost_Warning ⇒ Ghost_Jumpscare 4 giây (cập nhật – đợt 12c) rồi Paralysis 5, Night_Timer −15.
5. `timeLeft = 15` ngay trước khoản trừ, `reported < need` ⇒ `lost {reason:'painting'}`; `timeLeft = 15.01` ⇒ Night tiếp tục.
6. Hết giờ trong Ghost_Jumpscare trước khoản trừ ⇒ `lost {reason:null}`, không Paralysis.
7. Hai trigger liên tiếp ⇒ trigger thứ hai vào Pending_Ghost, bắt đầu khi Ghost_Cooldown đạt 20 giây; trigger thứ ba lúc đang chờ được gộp.
8. Trigger khi Scare_Blocker (cam4turn, Lunge) ⇒ hoãn; trigger được phép khi `timeLeft < 9` ⇒ bỏ, Anomaly CAM 3 bị xóa.
9. Trigger `late` khi đang có Ghost_Visit ⇒ gắn vào, hình phạt 1 lần.
10. Đã ở Rear_View khi Ghost_Warning bắt đầu ⇒ Ghost_Jumpscare trong cùng `update`.
11. Thử lại Night ⇒ `ghost = null`, `pending = null`, `cooldown = Infinity`.
12. `debugGhost('knock')`, `debugGhost('laugh')` ép đúng `sign`; `debugGhost('scare')` vào pha `scare` ngay; bỏ qua hàng chờ và cooldown.

#### 21.9 Kiểm tra thủ công, file thay đổi và rủi ro

Chạy `npm run dev` trong `ai-game/game`, mở các địa chỉ sau:

| Địa chỉ / thao tác | Kỳ vọng |
|---|---|
| `#night=1&scene=monitor&cam=3`, chờ ~25 giây khi CAM 3 có Anomaly | Bức tranh CAM 3 biến mất, Warning_Sign bắt đầu; ngồi yên ở bàn ⇒ không có gì; quay lại ⇒ jumpscare, Toast "-15 seconds", Paralysis |
| Báo cáo trên CAM 3 trống | Paralysis 5 và Warning_Sign bắt đầu |
| Tạo hai trigger liên tiếp | Lượt thứ hai bắt đầu ≥ 20 giây sau khi lượt đầu kết thúc |
| `#night=1&painting=1` | Như dòng đầu nhưng ngay khi vào Night |
| `#night=2&ghost=laugh` | Tiếng cười tổng hợp nghe như giọng nữ rùng rợn, có ít nhất 2 chuỗi trong 6 giây |
| `#night=1&ghost=knock` | Tiếng gõ từ phía cửa, cách nhau ~0,5–1,2 giây, không có hình hay chữ |
| `#night=1&ghost=scare` | Hoạt cảnh stop-motion; không có khung tranh ở cửa; ma nữ không cắt xuyên cửa |
| Bật Reduced_Flash_Mode, `ghost=scare` | Chập chờn ≤ 3 lần/giây, sáng tối chênh một nửa |
| Tạm dừng trong Ghost_Warning | Warning_Sign dừng; tiếp tục ⇒ phát tiếp phần còn lại |
| Đứng ở Rear_View khi Ghost_Warning bắt đầu | Jumpscare ngay |

File thay đổi:

| File | Nội dung |
|---|---|
| `src/game.js` | Hằng số, `CAM3_DEADLINES`, `deadlineOf` cho CAM 3, trạng thái `ghost`/`pending`/`cooldown`, `trigger`, `tickGhost`, `applyCam3Rule`, `maybeStartPending`, `blocker`, chuyển pha, `report` busy và `trigger('false')`, `debugGhost`, `opts.ghostRng`; bỏ `painting`, `finishPainting` |
| `src/main.js` | `setFacingRear`, `jumpscareActive`, handler `ghost_*`, `whisper_rev` theo `ghost.t`, `showGhost`, `ghostSignTick`, `debugBoot` `ghost=` và `painting=1` mọi Night; bỏ `canvasStretch` và 3 `setTimeout` gõ cửa |
| `src/audio.js` | `ghostBus`, `ghostSignStart/Tick/Stop`, Knock_Sign, Laugh_Sign tổng hợp |
| `src/music.js` | Getter nhỏ `micro.buffer(name)` nếu chưa có |
| `src/world3d.js` | `makeDoorGhost`, `showGhost`; bỏ khung tranh và clip plane |
| `tests/*` | Theo 21.8 và Property 31–35 |

Rủi ro:

- CAM 3 có thể ở trạng thái `busy` tới ~20 giây khi trigger `late` nằm trong Pending_Ghost chờ Ghost_Cooldown; Player không báo cáo được CAM 3 trong lúc đó. Nếu chơi thử thấy khó chịu, cần quay lại requirements (Req 14.10, 29.2).
- Tiếng cười tổng hợp có thể nghe máy móc; chỉnh f0, formant và vang bằng tai trong lúc kiểm tra thủ công.
- `ghostRng` mặc định là `this.rng` nên test dùng `seq()` sẽ lệch khi có Ghost_Warning thật; xử lý bằng `ghostRng: () => 0.5` trong helper.
- Code của Quân trong `world3d.js`: chỉ sửa phần Painting_Woman/ma ở cửa, không đụng phần khác.

#### 21.10 (mới – đợt 12c) Ghost_Jumpscare_Video

Phạm vi: Req 29.2–29.4 (ngưỡng 10 giây), 29.12 (4 giây), 29.14 (dự phòng), 29.17, 29.19, 29.20, 29.21–29.26, Req 14.3, 14.14, 18.6, 22.7, glossary Ghost_Jumpscare_Video. Game_Logic chỉ đổi hai hằng số; phần còn lại là trình diễn trong `main.js` và một module nhỏ mới. Hoạt cảnh `showGhost` của 21.6 trở thành dự phòng.

Video: `public/assets/video/devilinthedoor.mp4`, H.264, 1280×720, 24 fps, dài 4,0 s, không có kênh âm thanh.

##### Hằng số (`game.js`)

```js
export const PAINTING_EVENT = 4;                          // Ghost_Jumpscare 4 s (Req 29.12), trước là 3
export const GHOST_TAIL = GHOST_WARNING + PAINTING_EVENT; // = 10 (Req 29.2–29.4), trước là 9
```

`tickGhost`, `trigger`, `maybeStartPending`, `finishScare` và `debugGhost` không đổi vì đã dùng hằng theo tên. Bad_Ending_3 và trường hợp hết giờ của Req 29.20 vẫn đúng với 4 s.

##### Module `src/ghost_video.js`

Một module, hai phần. Phần thuần không chạm DOM khi import, nên Node test được. Phần DOM chỉ chạy khi `main.js` gọi `createGhostVideo`.

```js
export const GHOST_VIDEO_LEN = 4;
export const GHOST_VIDEO_TOL = 0.1;          // Req 29.22: lệch tối đa 0,1 s

// Vị trí phát mục tiêu: kẹp t vào [0, len − 1/48] để khung cuối hiện khi t ≥ len (Req 29.22).
export function ghostVideoTime(t, len = GHOST_VIDEO_LEN) {
  const x = Number.isFinite(t) ? t : 0;
  return Math.min(Math.max(x, 0), len - 1 / 48);
}
// Cần tua lại khi lệch quá dung sai.
export function needsSeek(current, target, tol = GHOST_VIDEO_TOL) {
  return !Number.isFinite(current) || Math.abs(current - target) > tol;
}

export function createGhostVideo(src, parent) { /* phần DOM, xem dưới */ }
```

Chọn module riêng thay vì viết thẳng trong `main.js` vì `main.js` đã rất dài và hàm đồng bộ cần test trong Node. Đánh đổi: thêm một file nhỏ.

Phần DOM, `createGhostVideo(src, parent)` trả `{ state, start(), sync(t, running, dim), stop() }`:

- Tạo lúc trang tải (Req 29.26): `<video id="ghostVideo" class="hidden" muted playsinline preload="auto">`, đặt `muted = true` bằng thuộc tính JS (Req 29.23). Không fetch sang blob như `be1Vid`, vì `preload="auto"` với file nhỏ (4 s) là đủ, và blob làm tăng bộ nhớ mà không thêm gì. `src = import.meta.env.BASE_URL + 'assets/video/devilinthedoor.mp4'`, sau đó gọi `load()`.
- `state`: `'loading' | 'ready' | 'failed'`. `canplaythrough` hoặc `loadeddata` ⇒ `'ready'`; sự kiện `error` ⇒ `'failed'`. Từ `'failed'` không quay lại trạng thái khác trong phiên chơi.
- `start()`: nếu `state !== 'ready'` hoặc `readyState < HAVE_FUTURE_DATA` (3) thì trả `false`, và lượt Ghost_Jumpscare này dùng dự phòng tới hết (không đổi giữa chừng từ dự phòng sang video). Ngược lại: `currentTime = 0`, bỏ class `hidden`, gọi `play()` và trả `true`.
- Lời hứa của `play()`: chỉ gọi khi video đang `paused` và chưa có lời gọi nào đang chờ (cờ `playing`). `.catch` ⇒ `state = 'failed'` và ẩn video, nên mỗi lượt chỉ có tối đa một lời từ chối, không bị lặp.
- `sync(t, running, dim)` gọi mỗi khung hình trong pha `scare`:
  - `target = ghostVideoTime(t)`; nếu `needsSeek(video.currentTime, target)` thì `video.currentTime = target`.
  - `running` sai (đang tạm dừng hoặc khung này không gọi `game.update`) ⇒ `video.pause()`; đúng ⇒ `play()` theo quy tắc trên.
  - `dim` đặt class `dim` (Reduced_Flash_Mode).
- `stop()`: `pause()`, `currentTime = 0`, thêm class `hidden`, xóa cờ `playing`. Gọi lặp lại vô hại.
- Lỗi giữa lượt (`error`, `stalled` lâu hơn dung sai, hoặc `play()` bị từ chối) ⇒ `state = 'failed'`; `main.js` thấy `state === 'failed'` thì chuyển sang dự phòng cho phần còn lại của 4 s (Req 29.25).

##### Cách hiển thị: lớp DOM trên `#gl`

Chọn đặt `<video>` thành phần tử DOM, `position:absolute; inset:0; width:100%; height:100%; object-fit:cover`, ngay sau `<canvas id="gl">` trong `#stage` và trước `#endCanvas`.

| Phương án | Ưu | Nhược |
|---|---|---|
| DOM overlay (chọn) | Không sửa shader hay pipeline Three.js; ẩn/hiện ngay trong cùng khung; trình duyệt tự giải mã; lỗi video không ảnh hưởng render | Hiệu ứng CRT, noise và `fx.red` không phủ lên video |
| `THREE.VideoTexture` qua CRT shader | Video có cùng hiệu ứng CRT | Cần plane gắn camera hoặc nhánh shader mới; upload texture mỗi khung; khó tách dự phòng; rủi ro lớn với code của Quân |

Video do người dùng cung cấp đã được xử lý sẵn, nên mất CRT là chấp nhận được. Không thêm CSS filter giả CRT (YAGNI).

Thứ tự chồng trong `#stage` (style.css, mới: `#ghostVideo { z-index: 5; pointer-events: none }`, và `#hud { z-index: 6 }`, `#toast` nằm trong `#hud`):

| Lớp | z-index |
|---|---|
| `#gl` | auto (0) |
| `#roomUI`, `#monitorUI`, các lớp gameplay | auto, xếp trước video theo thứ tự DOM ⇒ bị video che |
| `#ghostVideo` | 5 |
| `#hud` (gồm `#toast`) | 6 |
| `#screen`, Pause_Menu | tăng lên 10 nếu đang thấp hơn, để Ending_Screen nằm trên |
| `#clickStart`, `#logoIntro` | 20 (có sẵn) |
| `#fade` | 30 (có sẵn) |

Video che giao diện phòng (nút Back to desk vốn bị bỏ qua trong Ghost_Jumpscare, Req 29.12) nhưng để HUD và Toast "-15 seconds" hiện. Đồng hồ HUD hiện trong lúc jumpscare là chấp nhận được, vì Night_Timer vẫn chạy (Req 29.12). Pause_Menu không mở được trong Ghost_Jumpscare (`jumpscareActive()`), nên không có xung đột.

Reduced_Flash_Mode (Req 29.26, 18.6): `#ghostVideo.dim { filter: brightness(0.5) }`. Chọn filter thay cho lớp đen độ mờ 0,5 vì không cần thêm phần tử, và cả hai đều giảm đúng 50% độ sáng. `dim = settings.reducedFlash`, giữ cố định trong cả lượt.

##### Tích hợp `main.js`

```js
import { createGhostVideo } from './ghost_video.js';
const ghostVid = createGhostVideo(import.meta.env.BASE_URL + 'assets/video/devilinthedoor.mp4', $('#stage'));
let ghostVidOn = false; // lượt Ghost_Jumpscare hiện tại có dùng video không
```

| Chỗ | Việc làm |
|---|---|
| `ghost_scare_start` | Giữ các xử lý hiện có (21.4), thêm `ghostVidOn = ghostVid.start()` (Req 29.21) |
| Vòng lặp khung hình, nhánh room/rear | `const scare = game.status === 'playing' && game.ghost?.phase === 'scare'`. Nếu `scare && ghostVidOn && ghostVid.state !== 'failed'`: `ghostVid.sync(game.ghost.t, updatedThisFrame, settings.reducedFlash)` và `room3d.showGhost(false)`. Ngược lại: `if (ghostVidOn) { ghostVid.stop(); ghostVidOn = false }` khi đã lỗi, rồi `room3d.showGhost(scare, (game.ghost?.t ?? 0) * 3 / PAINTING_EVENT, flashScale())` |
| `ghost_scare_end` | `ghostVid.stop(); ghostVidOn = false` cùng với `room3d.showGhost(false)` (Req 29.24) |
| `stopGhost()` | Thêm `ghostVid.stop(); ghostVidOn = false`. Hàm này đã được gọi trong `won`, `lost` và khi rời Night (Req 29.17, 29.24) |
| Thử lại Night | Đường thử lại đi qua `startNight`; gọi `stopGhost()` ở đầu để chắc chắn video đã ẩn |

`updatedThisFrame` là cờ đặt `true` ở khung mà vòng lặp đã gọi `game.update(dt)` (không tạm dừng, `dt > 0`). Khi tab bị ẩn, `requestAnimationFrame` không chạy nên video bị `pause()` từ khung cuối cùng và `sync` tua lại khi chạy tiếp (Req 29.22). Ngoài ra thêm `visibilitychange` ⇒ `ghostVid.sync(game.ghost?.t ?? 0, false, …)` nếu đang ở pha `scare`, để video dừng ngay cả khi không còn khung hình.

Dự phòng: `showGhost` nhận `t · 3/4`, nên trình tự 3 s của 21.6 giãn đều trên 4 s (Req 29.14). Chọn giãn thay vì giữ khung cuối 1 s vì không phải sửa `world3d.js` và lần lao vào camera vẫn rơi vào cuối lượt. Nhịp stop-motion đo theo thời gian thực còn `12 · 3/4 = 9` lần mỗi giây, vẫn nằm trong 9–14. Reduced_Flash_Mode của dự phòng giữ cách làm cũ.

Âm thanh (Req 29.23): video luôn tắt tiếng; handler `ghost_scare_start` và `whisper_rev` ở 0,7 s không đổi.

Debug (Req 29.19): `ghost=scare` gọi `debugGhost('scare')`, phát `ghost_scare_start`, nên đi đúng đường video mà không cần code riêng. Muốn thử dự phòng: đổi tên file video tạm thời, hoặc chặn request trong DevTools.

##### Correctness Property bổ sung

#### Property 36: Đồng bộ Ghost_Jumpscare_Video (file `tests/prop-36-ghost-video.test.mjs`, tùy chọn)

*For any* số thực `t` (kể cả âm, `NaN`, `Infinity`) và độ dài `len > 1/24`, `ghostVideoTime(t, len)` nằm trong `[0, len − 1/48]`, bằng `t` khi `0 ≤ t ≤ len − 1/48`, và đơn điệu không giảm theo `t`; *for any* `current`, `target` hữu hạn, `needsSeek(current, target)` đúng khi và chỉ khi `|current − target| > 0.1`, nên sau một lần tua thì `needsSeek(target, target)` sai.

**Validates: Requirements 29.22**

Dùng fast-check `numRuns: 100`, dòng đầu `// Feature: night-shift-horror, Property 36: Đồng bộ Ghost_Jumpscare_Video`. Test này nhập `ghost_video.js` trong Node, nên module không được chạm `document` khi import.

##### Test cần sửa

| File | Thay đổi |
|---|---|
| `tests/game.test.mjs` L262–275 | `g.timeLeft = 19` (sau 4 s còn đúng 15); vòng `update(0.5)` chạy 8 lần thay cho 6; sửa chú thích "3 giây" |
| `tests/game.test.mjs` L276–290 | `g.timeLeft = 19.01`; 8 lần `update(0.5)` |
| `tests/game.test.mjs` L300–315 | Đổi tên test thành "4 giây"; `update(3.5)` thay cho `update(2.5)` và kỳ vọng `timeLeft = 300 − 0.5 − 0.5 − 3.5 = 295.5`; cuối cùng kỳ vọng `300 − 0.5 − 0.5 − 4 − 15` |
| `tests/game.test.mjs` các ví dụ 21.8 mục 4–6, 8 | Dùng `PAINTING_EVENT` và `GHOST_TAIL` theo tên; ví dụ bỏ lượt dùng `timeLeft` trong `[9, 10)` để kiểm ngưỡng mới |
| `tests/prop-05-report.test.mjs` | Đã nhập `GHOST_TAIL` theo tên, không phải sửa; chạy lại |
| `tests/prop-09-night3-deadlines.test.mjs` | Rà các khoảng thời gian cứng giả định Ghost_Jumpscare 3 s hoặc ngưỡng 9 s; thay bằng hằng số |
| `tests/prop-14-pause.test.mjs` | Không dựa vào giá trị; chạy lại |
| `tests/prop-31..35-*.test.mjs` | Thay mọi số `3` (thời lượng scare) và `9` (ngưỡng) viết cứng bằng `PAINTING_EVENT`, `GHOST_TAIL` |

##### Kiểm tra thủ công

| Địa chỉ / thao tác | Kỳ vọng |
|---|---|
| `#night=1&ghost=scare` | Video phủ khung Room, phát từ đầu, 4 s, không tiếng video, có âm jumpscare tổng hợp; Toast "-15 seconds" hiện trên video; không thấy mô hình ma ở cửa |
| Như trên, bật Reduced_Flash_Mode | Video tối đi một nửa |
| Chặn `devilinthedoor.mp4` trong DevTools, `ghost=scare` | Hoạt cảnh `showGhost` dài 4 s, không có thông báo lỗi |
| Chuyển tab trong lúc video phát rồi quay lại | Video đứng yên khi tab ẩn, tiếp tục khớp `ghost.t` |
| Đủ Quota hoặc hết giờ trong lúc video phát | Video ẩn ngay; lượt sau phát lại từ 0 |

##### File thay đổi và rủi ro

| File | Nội dung |
|---|---|
| `src/game.js` | `PAINTING_EVENT = 4`, `GHOST_TAIL = GHOST_WARNING + PAINTING_EVENT` |
| `src/ghost_video.js` (mới) | `ghostVideoTime`, `needsSeek`, `createGhostVideo` |
| `src/main.js` | Tạo `ghostVid` lúc tải, `start` trong `ghost_scare_start`, `sync`/dự phòng trong vòng lặp, `stop` trong `ghost_scare_end` và `stopGhost()`, `visibilitychange` |
| `src/style.css` | `#ghostVideo`, `#ghostVideo.dim`, z-index của `#hud` và `#screen` |
| `tests/*` | Theo bảng trên, thêm Property 36 nếu làm |

Rủi ro:

- Gán `currentTime` liên tục có thể gây giật trên máy yếu. Dung sai 0,1 s chỉ tua khi lệch thật, nên bình thường mỗi lượt chỉ tua một lần lúc bắt đầu.
- Safari có thể chưa đạt `HAVE_FUTURE_DATA` dù đã `preload="auto"`; khi đó lượt đầu dùng dự phòng. Chấp nhận được theo Req 29.25.
- Đổi z-index của `#hud`/`#screen` có thể ảnh hưởng thứ tự chồng của các màn hình khác; kiểm tra Pause_Menu, Night_Result_Screen và Ending_Screen sau khi sửa.
