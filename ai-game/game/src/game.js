// Luật chơi theo ai-game/narrative/story.md. Không dùng DOM/Three.js nên test được bằng Node.

export const NIGHTS = [
  { need: 2, interval: 30, duration: 300, cams: [1, 2, 3, 4] },
  // 2026-12-02: đêm 2 180 -> 270 s, đêm 3 150 -> 300 s. Hạn chót CAM 3/4/5 và cú phạt tranh (-15 s) ăn hết
  // thời gian quá nhanh; 6 báo cáo trong 150 s gần như không kịp.
  { need: 4, interval: 22, duration: 270, cams: [1, 2, 3, 4] },
  // Đêm 3: khoảng sinh kế tiếp 5–10 giây (Req 6.2, đợt 9); giữ `interval` để code cũ không vỡ.
  { need: 6, interval: 17, spawn: [5, 10], duration: 300, cams: [1, 2, 3, 4, 5] }, // CAM 5 chỉ hoạt động từ đêm 3
];
export const NIGHT_TIME = 300; // giữ để code cũ không vỡ; code mới dùng cfg.duration
export const CLOCK_SPAN = 21600; // 6 giờ trong game
export const CAM5_DEADLINE = 10; // Req 13.4
export const CAM3_DEADLINE = 20; // giữ export để tương thích; code mới dùng CAM3_DEADLINES[night]
export const CAM3_DEADLINES = { 1: 25, 2: 22, 3: 20 }; // CAM3_DEADLINE theo Night, mọi Night (Req 14.1)
export const CAM4_DEADLINE = 15; // Req 15.1
export const CAM1_DEADLINE = 15; // Req 26.1: Watch_Time CAM 1 gốc (Đêm 1–2) trước Cam1_Smash
export const CAM1_SMASH = 1.5; // Req 26.1: thời lượng hoạt cảnh đập CAM 1, Night_Timer vẫn chạy
export const WATCH_DEADLINE = 5; // Req 26.25: Watch_Time tối đa trên một Anomaly
// CAM 1 hidden (Cam1_Mode 'hidden'): 8 Garden_Spot [x, z] tương ứng bush 0..7 (Req 26.18).
export const GARDEN_SPOTS = [[-1.0, 0.2], [0.8, -1.8], [2.6, 0.6], [4.2, -2.4], [5.6, 0.0], [3.0, -4.8], [7.6, -3.6], [-0.4, -4.0]];
// Luật hạn chót riêng Đêm 3: camera → giây. CAM 3 dùng CAM3_DEADLINES ở mọi Night (applyCam3Rule).
const NIGHT3_DEADLINES = { 5: CAM5_DEADLINE, 4: CAM4_DEADLINE };
const NIGHT3_ORDER = [5, 4];
export const PAINTING_PENALTY = 15; // khoản trừ Night_Timer sau Ghost_Jumpscare (Req 29.13)
export const PAINTING_EVENT = 4; // thời lượng Ghost_Jumpscare (4 giây), Night_Timer vẫn chạy
// Ghost_Visit (Req 29): ma nữ ghé cửa phòng bảo vệ khi Player mắc lỗi ở CAM 3.
export const GHOST_WARNING = 6; // thời lượng tối đa Ghost_Warning (Req 29.5, 29.11)
export const GHOST_MIN_GAP = 20; // Ghost_Cooldown tối thiểu giữa hai Ghost_Visit (Req 29.2)
// Không bắt đầu Ghost_Visit khi Night_Timer còn dưới GHOST_TAIL = 6 + 4 = 10 giây (Req 29.4).
export const GHOST_TAIL = GHOST_WARNING + PAINTING_EVENT;
export const CAM4_TURN = 1.5; // cảnh quay đầu + phá CAM 4, Night_Timer vẫn chạy
export const CAM4_OUTAGE = 60;
export const ROAM_MIN = 10, ROAM_MAX = 20, ROAM_DURATION = 5, ROAM_RETRY = 3;
export const ROAM_APPROACH = 2; // Approach_Phase (Req 15.12)
export const LUNGE_HIT = 0.2, LUNGE_HOLD = 0.8; // Lunge tổng 1,0 giây (Req 15.13)
export const ROAM_CAMS = [1, 2, 3, 5];
// Passing_Shadow ở CAM 2 sau CAM1_Destroyed (Req 27).
export const PASSER_FIRST = [8, 15];     // Req 27.2
export const PASSER_EVERY = [20, 40];    // Req 27.3
export const PASSER_DURATION = 4;        // Req 27.4
export const PASSER_RETRY = 3;           // Req 27.7
export const PASSER_DOOR_T = 2.4;        // lúc cửa phải mở hẳn

// Bảng biến thể Anomaly (Req 9.2, 10.3, 11.3, 12.2). Renderer và test dùng chung.
// CAM 2: điểm sàn [x, z] trong hành lang gallery (camera y≈1,6 nhìn dọc -z), đều nằm trong khung hình.
export const CAM2_POSITIONS = [
  [-0.8, -3.2], [0.7, -3.8], [-0.6, -5], [0.9, -6.5],
  [-0.9, -8], [0.5, -9.5], [-0.4, -11.5], [0.6, -13],
];
export const CAM3_PORTRAITS = 12;
// CAM 4: điểm sàn trống [x, z], cách các tượng hiện có ≥ 1,3 m, nằm trong khung hình.
// Điểm đầu KHÔNG được trùng WAX_SPOT (world3d.js, nơi Minh đứng hóa sáp ở cảnh kết thúc be2) — nếu trùng,
// một Anomaly kiểu 'move' có thể đưa tượng tới đúng chỗ Minh sẽ đứng. (-3.0, 0.9) cách WAX_SPOT 3,72 m.
export const CAM4_SPOTS = [[-3.0, 0.9], [1.5, -2.3], [-1.0, 0.6], [2.2, -1.0], [-2.8, -1.9]];
// CAM 4: tượng 2 (Equestrian_Statue) cố định; các tượng còn lại có thể bị đổi chỗ / dời / cầm rìu.
export const CAM4_FIXED = 2;
export const CAM4_MOVABLE = [1, 3, 4, 5, 6, 7];
export const CAM1_BUSHES = 8;
export const CAM2_AGES = ['child', 'adult', 'old'];
export const CAM2_SEXES = ['m', 'f'];
export const CAM2_FORMS = ['full', 'half', 'head', 'parts'];
// CAM 3 (Req 11.1, 11.3, 11.4): 12 bức gồm Figure_Painting và Scene_Painting.
export const CAM3_KINDS = ['figure', 'figure', 'figure', 'scene', 'figure', 'scene',
                           'figure', 'figure', 'figure', 'scene', 'figure', 'scene'];
export const CAM3_FIGURES = CAM3_KINDS.flatMap((k, i) => (k === 'figure' ? [i] : [])); // [0,1,2,4,6,7,8,10]
export const CAM3_SCENES = CAM3_KINDS.flatMap((k, i) => (k === 'scene' ? [i] : []));   // [3,5,9,11]
export const CAM3_TYPES = ['eyes', 'body', 'swap', 'pose', 'intrude'];
// Scene_Painting đích → Figure_Painting nguồn cố định của nhân vật xâm nhập (loại intrude).
export const CAM3_INTRUDER_SRC = { 3: 0, 5: 7, 9: 8, 11: 6 };
export const CAM4_TYPES = ['axe', 'swap', 'move'];

// Game_Clock (giây kể từ 00:00:00): mỗi đêm chạy từ 00:00:00 đến 06:00:00 bất kể thời lượng.
export function gameClockSecs(duration, timeLeft) {
  const el = Math.min(duration, Math.max(0, duration - timeLeft));
  return el * (CLOCK_SPAN / duration);
}
export const LIFETIME = 30; // một hiện tượng lạ tồn tại tối đa 30 giây nếu không ai báo
export const PARALYSIS = 5; // báo cáo sai: tê liệt 5 giây
export const BRAIN_TOTAL = 5; // tổng số lần dùng não ruồi cho cả game
export const FIRST_SPAWN = 6;
export const MAX_CONCURRENT = 2;

// Mức độ "nhìn thấy" của hiện tượng lạ theo tuổi (0..1). Hình ảnh và luật báo cáo dùng chung hàm này.
export function anomalyVisibility(age) {
  const c = age % 6;
  if (c < 1) return c;
  if (c < 4.5) return 1;
  if (c < 5.5) return 5.5 - c;
  return 0;
}
export const VISIBLE_MIN = 0.5;
export const REPORT_MIN_AGE = 0.5; // = tuổi lúc Visibility lần đầu đạt VISIBLE_MIN

export class Game {
  // opts.ghostRng: nguồn ngẫu nhiên chọn Warning_Sign, gọi đúng 1 lần mỗi Ghost_Warning (mặc định this.rng).
  constructor(rng = Math.random, opts = {}) {
    this.rng = rng;
    this.ghostRng = opts?.ghostRng ?? rng;
    this.emit = () => {};
    this.newGame();
  }

  newGame() {
    this.brainLeft = BRAIN_TOTAL;
    this.brainCaught = 0; // Anomaly do Fly_Brain bắt trong cả game
    this.brainLostCam4 = 0; // Fly_Brain mất do CAM4_Destroyed (Req 8.12)
    this.brainLostNight = 0; // Fly_Brain đang gắn bị mất khi Night kết thúc/thử lại/bỏ (Req 8.13)
    this.brainLostCam1 = 0; // Fly_Brain mất do CAM1_Destroyed (Req 8.15)
    this.cam1Mode = 'original'; // Cam1_Mode: 'original' | 'hidden' (Req 26.12)
    this.cam1ModeAtStart = 'original'; // snapshot lúc startNight, RETRY khôi phục (Req 26.14)
    this.hiddenSinceNight = null; // Night đầu tiên dùng hidden (Req 26.15)
    this.armed?.clear();
    this.alerts?.clear();
    this.night = 0;
    this.status = 'idle';
    this.paused = false;
    this.ghost = null;
    this.pending = null;
    this.cooldown = Infinity;
    this.facingRear = false;
  }

  // Dọn Ghost_Visit khi Night kết thúc/thử lại/rời Night (Req 29.17, 14.12): không hình phạt, không phát ghost_*.
  clearGhost() {
    this.removeCam3Painting();
    this.ghost = null;
    this.pending = null;
    this.cooldown = Infinity;
    this.facingRear = false;
  }

  // main.js báo Facing_Rear (Rear_View hoặc đang quay ra sau). Gọi được ở mọi trạng thái, không phát sự kiện.
  setFacingRear(v) { this.facingRear = !!v; }

  get cfg() { return NIGHTS[this.night - 1]; }

  // Req 8.13: Fly_Brain đang gắn mà chưa bắt được gì bị mất, không hoàn brainLeft. Idempotent.
  loseArmedBrains() {
    if (!this.armed) return;
    this.brainLostNight += this.armed.size;
    this.armed.clear();
    this.alerts?.clear();
  }

  win() {
    this.status = 'won';
    // Req 26.13, 26.15: thắng Đêm 1–2 sau khi CAM 1 gốc bị phá → các Night sau dùng Hidden_Camera.
    // Thắng giữa Cam1_Smash: cam1.destroyed còn false, không gọi destroyCam1 (Req 26.24).
    if (this.cam1?.destroyed && this.night < 3 && this.cam1Mode === 'original') {
      this.cam1Mode = 'hidden';
      this.hiddenSinceNight = this.night + 1;
    }
    this.clearGhost();
    this.loseArmedBrains();
    this.emit('won', { night: this.night });
  }

  lose() {
    this.timeLeft = Math.max(0, this.timeLeft);
    this.status = 'lost';
    this.clearGhost(); // hủy Ghost_Visit/Pending_Ghost đang có (Req 29.17)
    this.loseArmedBrains();
    this.emit('lost', { night: this.night, reason: this.endReason ?? null });
  }

  // Rời Night về Start_Screen (Req 8.13, 15.20, 20.5).
  abandonNight() {
    this.loseArmedBrains();
    this.resetNightState();
    this.status = 'idle';
  }

  startNight(n) {
    this.loseArmedBrains();
    this.night = n;
    this.cam1ModeAtStart = this.cam1Mode;
    this.resetNightState();
    this.status = 'playing';
  }

  // RETRY (Req 26.14): khôi phục Cam1_Mode lúc bắt đầu Night rồi chơi lại. Mode không đổi thì giống startNight.
  retryNight(n) {
    this.cam1Mode = this.cam1ModeAtStart;
    this.startNight(n);
  }

  // Luật CAM 1 gốc (hạn chót, Cam1_Smash, CAM1_Destroyed) chỉ áp dụng Đêm 1–2 với Cam1_Mode gốc (Req 26.2).
  cam1Rules() { return this.night <= 2 && this.cam1Mode === 'original'; }

  resetNightState() {
    this.timeLeft = this.cfg ? this.cfg.duration : 0;
    this.reported = 0;
    this.anomalies = new Map(); // cam -> {age, caught, seenAt}
    this.armed = new Set();
    this.alerts = new Set();
    this.paralysis = 0;
    this.spawnTimer = FIRST_SPAWN;
    this.cam4 = { destroyed: false, outage: 0 };
    this.cam1 = { destroyed: false, smashT: 0 }; // CAM1_Destroyed + bộ đếm Cam1_Smash (Req 26.1)
    this.turnT = 0; // thời gian của cảnh Wax_Figure quay đầu ở CAM 4
    this.roam = null;
    this.passer = null; // Passing_Shadow (Req 27)
    this.ghost = null; // Ghost_Visit đang chạy (Req 29)
    this.pending = null; // Pending_Ghost (Req 29.2, 29.3)
    this.cooldown = Infinity; // Ghost_Cooldown: lượt đầu của Night không phải chờ
    this.facingRear = false;
    this.endReason = null;
    this.watching = null;
    this.paused = false; // main.js đặt khi Pause_Menu mở (Req 20.1–20.3)
  }

  // Chọn đều một chỉ số trong [0, n); kẹp về n-1 phòng khi rng() trả 1.
  pickIndex(n) { return Math.min(n - 1, Math.floor(this.rng() * n)); }

  // Chọn đều hai chỉ số khác nhau trong [lo, lo+n).
  pickPair(lo, n) {
    const a = this.pickIndex(n);
    const b = (a + 1 + this.pickIndex(n - 1)) % n;
    return [lo + a, lo + b];
  }

  // Biến thể hình của Anomaly, chọn một lần lúc sinh (bảng "Chọn biến thể" của design).
  pickVariant(cam) {
    const pick = (arr) => arr[this.pickIndex(arr.length)];
    switch (cam) {
      case 1: return { bush: this.pickIndex(CAM1_BUSHES) }; // cả hai Cam1_Mode; hidden: bush = chỉ số GARDEN_SPOTS
      case 2: return { age: pick(CAM2_AGES), sex: pick(CAM2_SEXES), form: pick(CAM2_FORMS), pos: this.pickIndex(CAM2_POSITIONS.length) };
      case 3: {
        const type = pick(CAM3_TYPES);
        if (type === 'swap') { const [a, b] = this.pickPair(0, CAM3_PORTRAITS); return { type, a, b }; }
        if (type === 'intrude') { const a = CAM3_SCENES[this.pickIndex(CAM3_SCENES.length)]; return { type, a, b: CAM3_INTRUDER_SRC[a] }; }
        const a = CAM3_FIGURES[this.pickIndex(CAM3_FIGURES.length)]; // eyes | body | pose
        return { type, a, b: a };
      }
      case 4: {
        const type = pick(CAM4_TYPES);
        const [i, j] = this.pickPair(0, CAM4_MOVABLE.length);
        return { type, a: CAM4_MOVABLE[i], b: CAM4_MOVABLE[j], spot: this.pickIndex(CAM4_SPOTS.length) };
      }
      default: return {};
    }
  }

  isActive(cam) {
    return !!this.cfg && this.cfg.cams.includes(cam) && !(cam === 4 && this.cam4?.destroyed)
      && !(cam === 1 && this.cam1?.destroyed); // Req 26.6
  }

  // Free_Camera: đang hoạt động, không có Anomaly, không có Roaming_Scare đang diễn ra.
  isFree(cam) {
    return this.isActive(cam) && !this.anomalies.has(cam) && this.roam?.active?.cam !== cam;
  }

  update(dt) {
    if (this.status !== 'playing' || this.paused) return;
    // CAM 4 bị phá trong chính khung này thì không trừ dt vào outage (đủ 60 giây, Req 15.3).
    const cam4WasDestroyed = this.cam4.destroyed;
    this.timeLeft -= dt;
    if (this.paralysis > 0) this.paralysis = Math.max(0, this.paralysis - dt);

    // Ghost_Cooldown: giây chơi kể từ Ghost_Visit trước kết thúc; không tăng khi tạm dừng (Req 29.2, 29.16).
    if (!this.ghost && this.cooldown !== Infinity) this.cooldown += dt;

    // Ghost_Visit chạy TRƯỚC các deadline; Night_Timer vẫn chạy (Req 29.5, 29.10–29.13, 29.20).
    if (this.tickGhost(dt)) return;

    // Wax_Figure quay đầu ở CAM 4 (Req 15.1, 15.2); Night_Timer vẫn chạy.
    if (this.anomalies.get(4)?.stage === 'cam4turn') {
      this.turnT += dt;
      if (this.turnT >= CAM4_TURN) this.destroyCam4();
    }

    // Cam1_Smash ở CAM 1 (Req 26.1); Night_Timer vẫn chạy.
    if (this.anomalies.get(1)?.stage === 'cam1smash') {
      this.cam1.smashT += dt;
      if (this.cam1.smashT >= CAM1_SMASH) this.destroyCam1();
    }

    for (const [cam, a] of this.anomalies) {
      a.age += dt;
      if (a.seenAt != null && a.caught) a.seenAt += dt;
      // Watch_Time (Req 26.25, 15.35): chỉ cộng khi đang xem camera này; không xét zoom/pan (Req 4.17).
      // Chỉ tính khi Visibility ≥ VISIBLE_MIN; visOf đọc age đã cộng nên khung đầu vượt ngưỡng được tính.
      if (!a.caught && a.stage == null && this.watching === cam
        && ((cam === 1 && this.cam1Rules()) || (cam === 4 && this.night === 3))
        && this.visOf(cam, a) >= VISIBLE_MIN) {
        a.watchT = (a.watchT ?? 0) + dt;
      }
      // Anomaly còn chịu luật hạn chót hoặc đang ở một stage thì không bị Lifetime xóa (Req 6.7).
      const expired = a.age > LIFETIME && a.stage == null && this.deadlineOf(cam, a) == null;
      const gone = expired || (a.caught && a.seenAt != null && a.seenAt > 3);
      if (gone) {
        this.anomalies.delete(cam);
        this.emit(a.caught ? 'cleared' : 'missed', { cam });
      }
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const free = this.anomalies.size < MAX_CONCURRENT ? this.cfg.cams.filter((c) => this.isFree(c)) : [];
      if (free.length > 0) {
        const cam = free[this.pickIndex(free.length)];
        const variant = this.pickVariant(cam);
        this.anomalies.set(cam, { age: 0, caught: false, seenAt: null, variant, stage: null, watchT: 0 });
        this.emit('spawn', { cam, variant });
        // Gọi rng() đúng một lần cho khoảng chờ (giữ thứ tự rng cho các test dùng seq).
        const r = this.rng();
        this.spawnTimer = this.cfg.spawn
          ? this.cfg.spawn[0] + (this.cfg.spawn[1] - this.cfg.spawn[0]) * r
          : this.cfg.interval * (0.8 + 0.4 * r);
      } else {
        // Đủ MAX_CONCURRENT hoặc không còn Free_Camera: thử lại sau 3 giây (Req 6.9).
        this.spawnTimer = 3;
      }
    }

    // Não ruồi bắt hiện tượng lạ trên camera đã gắn (độ chính xác 100%).
    for (const cam of [...this.armed]) {
      const a = this.anomalies.get(cam);
      if (a && !a.caught && a.stage == null && a.age >= 1) {
        a.caught = true;
        this.armed.delete(cam);
        this.alerts.add(cam);
        this.reported++;
        this.brainCaught++;
        this.emit('brain', { cam });
        if (this.checkEnd()) return;
      }
    }

    // CAM4_Destroyed: đếm ngược khôi phục (Req 15.5, 15.6); Roaming_Scare chạy trong lúc chờ.
    if (cam4WasDestroyed && this.cam4.destroyed) {
      this.cam4.outage -= dt;
      if (this.cam4.outage <= 0) this.restoreCam4();
      else this.tickRoam(dt);
    }

    // Passing_Shadow ở CAM 2 sau CAM1_Destroyed (Req 27).
    this.tickPasser(dt);

    // Chạy sau Fly_Brain để Anomaly vừa bị bắt trong khung này không bị áp luật (Req 13.5).
    this.applyCam1Rule();
    this.applyCam3Rule();
    if (this.applyNight3Deadlines()) return;

    // Pending_Ghost bắt đầu ở lần update đầu tiên được phép (Req 29.2, 29.3, 29.4).
    this.maybeStartPending();

    this.checkEnd();
  }

  // Hạn chót (giây) của Anomaly chưa bắt, chưa có stage: CAM 3 theo CAM3_DEADLINES ở mọi Night (Req 14.1, 6.7),
  // CAM 5 và CAM 4 theo luật Đêm 3. Ngược lại null.
  night3Deadline(cam, a) {
    if (a.caught || a.stage != null) return null;
    if (cam === 3) return CAM3_DEADLINES[this.night] ?? null;
    if (this.night !== 3) return null;
    return NIGHT3_DEADLINES[cam] ?? null;
  }

  // Luật CAM 3 (mọi Night, Req 14.1): quá CAM3_DEADLINES[night] → stage 'painting' đúng 1 lần và Ghost_Trigger 'late'.
  applyCam3Rule() {
    if (this.status !== 'playing') return;
    const a = this.anomalies.get(3);
    if (!a || a.caught || a.stage != null) return;
    const deadline = CAM3_DEADLINES[this.night];
    if (deadline == null || a.age < deadline) return;
    a.stage = 'painting';
    this.trigger('late');
  }

  // Scare_Blocker (Req 29.3): hoạt cảnh khác đang chạy hoặc Night không còn chơi. `ghost` không nằm trong đây.
  blocker() {
    for (const a of this.anomalies.values()) {
      if (a.stage === 'cam4turn' || a.stage === 'cam1smash') return true;
    }
    const ra = this.roam?.active;
    if (ra && (ra.approach != null || ra.lunging != null)) return true;
    return this.status !== 'playing';
  }

  // Ghost_Trigger (Req 29.1–29.4, 14.2, 14.14), src ∈ {'late','false'}; xét theo thứ tự (a)–(e) của design 21.3.
  trigger(src) {
    const late = src === 'late';
    // (a) 'late' khi đang có Ghost_Visit: gắn vào, không reset t, không đổi sign (hình phạt tối đa 1 lần).
    if (this.ghost && late) { this.ghost.cam3 = true; return; }
    // (b) Đã có Pending_Ghost: gộp.
    if (this.pending) {
      if (late) { this.pending.source = 'late'; this.pending.cam3 = true; }
      return;
    }
    if (!this.ghost && !this.blocker() && this.cooldown >= GHOST_MIN_GAP) {
      // (c) Được phép.
      if (this.timeLeft >= GHOST_TAIL) {
        this.startGhost(src, late);
        if (this.facingRear) this.toScare();
        return;
      }
      // (d) Được phép nhưng còn dưới GHOST_TAIL (10 giây): bỏ lượt, không emit.
      if (late) this.removeCam3Painting();
      return;
    }
    // (e) Chưa được phép: vào hàng chờ.
    this.pending = { source: src, cam3: late };
  }

  maybeStartPending() {
    if (!this.pending || this.ghost || this.blocker() || this.cooldown < GHOST_MIN_GAP) return;
    const p = this.pending;
    this.pending = null;
    if (this.timeLeft < GHOST_TAIL) {
      if (p.cam3) this.removeCam3Painting();
      return;
    }
    this.startGhost(p.source, p.cam3);
    if (this.facingRear) this.toScare();
  }

  // Bắt đầu Ghost_Warning; ghostRng gọi đúng 1 lần (Req 29.5).
  startGhost(src, cam3, forcedSign) {
    const r = this.ghostRng();
    const sign = forcedSign ?? (r < 0.5 ? 'laugh' : 'knock');
    this.ghost = { phase: 'warning', t: 0, sign, source: src, cam3: !!cam3 };
    this.emit('ghost_warning', { sign, source: src });
  }

  // Ghost_Warning → Ghost_Jumpscare (Req 29.10).
  toScare() {
    const g = this.ghost;
    if (!g || g.phase !== 'warning') return;
    this.emit('ghost_warning_end', { result: 'jumpscare' });
    g.phase = 'scare';
    g.t = 0;
    this.emit('ghost_scare_start', {});
  }

  // Ma nữ bỏ đi sau Ghost_Warning, không hậu quả (Req 29.11, 14.5).
  endVisit(result = 'leave') {
    const g = this.ghost;
    if (!g) return;
    this.emit('ghost_warning_end', { result });
    if (g.cam3) this.removeCam3Painting();
    this.ghost = null;
    this.cooldown = 0;
  }

  // Kết thúc Ghost_Jumpscare (Req 29.13, 14.4, 14.7, 17.7). Trả true nếu Night kết thúc.
  finishScare() {
    const g = this.ghost;
    this.paralysis = PARALYSIS; // gán, không cộng dồn
    const before = this.timeLeft;
    this.timeLeft -= PAINTING_PENALTY; // không cộng vào cooldown
    if (g?.cam3) this.removeCam3Painting();
    let lost = false;
    if (before > 0 && this.timeLeft <= 0 && this.reported < this.cfg.need) {
      this.timeLeft = 0;
      this.endReason = 'painting'; // Bad_Ending_3 ở mọi Night
      this.lose(); // phát 'lost' trước 'ghost_scare_end'; lose() dọn ghost/pending/cooldown
      lost = true;
    } else {
      this.ghost = null;
      this.cooldown = 0;
    }
    this.emit('ghost_scare_end', { lost });
    return lost;
  }

  // Xóa Anomaly CAM 3 stage 'painting'; không đổi Reported_Count, không False_Report (Req 14.5).
  removeCam3Painting() {
    if (this.anomalies?.get(3)?.stage === 'painting') this.anomalies.delete(3);
  }

  // Bước Ghost_Visit trong update (design 21.3). Trả true nếu Night kết thúc.
  tickGhost(dt) {
    const g = this.ghost;
    if (!g) return false;
    g.t += dt;
    if (g.phase === 'warning') {
      if (this.facingRear) this.toScare();
      else if (g.t >= GHOST_WARNING) this.endVisit('leave');
      return false;
    }
    // Hết giờ trước khoản trừ → checkEnd thua với endReason null (Req 29.20).
    if (g.t >= PAINTING_EVENT && this.timeLeft > 0) return this.finishScare();
    return false;
  }

  // Thử nhanh Ghost_Visit (Req 29.19), nguồn 'debug': bỏ qua hàng chờ, Scare_Blocker, cooldown và ngưỡng GHOST_TAIL (10 giây).
  debugGhost(kind) {
    if (this.status !== 'playing' || this.ghost) return;
    this.startGhost('debug', false, kind === 'laugh' || kind === 'knock' ? kind : undefined);
    if (kind === 'scare' || this.facingRear) this.toScare();
  }

  // Hạn chót (giây) của Anomaly: luật Đêm 3, hoặc luật CAM 1 gốc Đêm 1–2 (Req 26.2, 6.7). Không có hạn → null.
  deadlineOf(cam, a) {
    const n3 = this.night3Deadline(cam, a);
    if (n3 != null) return n3;
    if (cam === 1 && this.cam1Rules() && !a.caught) return CAM1_DEADLINE;
    return null;
  }

  // Luật CAM 1 gốc (Req 26.2, 26.3, 26.25): hết hạn hoặc bị xem đủ WATCH_DEADLINE → Cam1_Smash, tối đa một lần.
  applyCam1Rule() {
    if (!this.cam1Rules()) return;
    const a = this.anomalies.get(1);
    if (!a || a.caught || a.stage != null) return;
    if (a.age >= CAM1_DEADLINE || (a.watchT ?? 0) >= WATCH_DEADLINE) {
      a.stage = 'cam1smash';
      this.cam1.smashT = 0;
      this.emit('cam1_smash', { cam: 1 });
    }
  }

  // Cam1_Smash xong → CAM1_Destroyed đến hết Night (Req 26.1, 26.6, 8.15). Không tăng Reported_Count,
  // không có bộ đếm khôi phục, không khởi động Roaming_Scare (Req 26.11).
  destroyCam1() {
    this.anomalies.delete(1);
    this.alerts.delete(1);
    if (this.armed.has(1)) {
      this.armed.delete(1); // không hoàn brainLeft
      this.brainLostCam1++;
      this.emit('brain_lost', { cam: 1 });
    }
    this.cam1 = { destroyed: true, smashT: 0 };
    // Passing_Shadow (Req 27.2): gọi rng() đúng một lần cho lượt đầu.
    this.passer = { next: this.uniform(PASSER_FIRST), active: null };
    this.emit('cam1_destroyed', {});
  }

  uniform([a, b]) { return a + (b - a) * this.rng(); }

  // Passing_Shadow (Req 27): không phải Anomaly, chỉ chạy sau CAM1_Destroyed.
  tickPasser(dt) {
    const p = this.passer;
    if (!p) return;
    if (p.active) {
      p.active.t += dt;
      if (!p.active.door && p.active.t >= PASSER_DOOR_T) {
        p.active.door = true;
        this.emit('passer_door', { cam: 2 });
      }
      if (p.active.t >= PASSER_DURATION) {
        p.active = null;
        this.emit('passer_end', { cam: 2 });
      }
      return;
    }
    p.next -= dt;
    if (p.next > 0) return;
    if (this.anomalies.has(2) || this.roam?.active?.cam === 2) {
      p.next = PASSER_RETRY; // Req 27.7
      return;
    }
    p.active = { t: 0, door: false };
    p.next = this.uniform(PASSER_EVERY); // 1 lần rng()
    this.emit('passer_start', { cam: 2 });
  }

  // Luật hạn chót Đêm 3, theo thứ tự cam 5 → 3 → 4. Trả true nếu Night kết thúc.
  applyNight3Deadlines() {
    if (this.night !== 3) return false;
    for (const cam of NIGHT3_ORDER) {
      const a = this.anomalies.get(cam);
      if (!a) continue;
      const deadline = this.night3Deadline(cam, a);
      if (deadline == null) continue;
      // CAM 4 còn có Watch_Time (Req 15.35).
      const due = a.age >= deadline || (cam === 4 && (a.watchT ?? 0) >= WATCH_DEADLINE);
      if (!due) continue;
      if (cam === 5) {
        this.lose(); // endReason null → Bad_Ending_2 (Req 13.4)
        return true;
      }
      if (cam === 4) {
        a.stage = 'cam4turn';
        this.turnT = 0;
        this.emit('cam4_turn', {});
      }
    }
    return false;
  }

  // Wax_Figure phá CAM 4 (Req 15.2, 15.3, 8.12). Không tăng Reported_Count.
  destroyCam4() {
    this.anomalies.delete(4);
    this.alerts.delete(4);
    if (this.armed.has(4)) {
      this.armed.delete(4); // không hoàn brainLeft
      this.brainLostCam4++;
      this.emit('brain_lost', { cam: 4 });
    }
    this.turnT = 0;
    this.cam4 = { destroyed: true, outage: CAM4_OUTAGE };
    this.roam = {
      nextAt: ROAM_MIN + (ROAM_MAX - ROAM_MIN) * this.rng(),
      deferred: 0, retry: null, active: null, pending: null,
    };
    this.emit('cam4_destroyed', {});
  }

  // CAM 4 tự khôi phục (Req 15.6). Luật 15 giây áp dụng lại cho Anomaly CAM 4 mới (Req 15.7).
  restoreCam4() {
    this.cam4 = { destroyed: false, outage: 0 };
    if (this.roam?.active) this.emit('roam_end', { cam: this.roam.active.cam, reason: 'restore' });
    this.roam = null;
    this.emit('cam4_restored', {});
  }

  // Bộ lập lịch Roaming_Scare (Req 15.8–15.10, 15.15, 15.18, 15.23, 15.24). Chỉ chạy khi CAM4_Destroyed.
  tickRoam(dt) {
    const r = this.roam;
    if (!r) return;

    // 1. Lượt theo lịch: luôn đếm, không dời; lượt đến hạn mà chưa đặt được thì hoãn (deferred).
    r.nextAt -= dt;
    while (r.nextAt <= 0) {
      r.deferred++;
      r.nextAt += ROAM_MIN + (ROAM_MAX - ROAM_MIN) * this.rng();
    }

    // 2. Lần xuất hiện đang hiển thị (Req 15.12–15.15, 15.25).
    const a = r.active;
    if (a) {
      if (a.lunging != null) {
        // Lunge: Lunge_Hit + Lunge_Hold = 1,0 giây, không tạo Extra (Req 15.13).
        a.lunging += dt;
        if (a.lunging >= LUNGE_HIT + LUNGE_HOLD) this.endActive('lunge');
      } else if (this.watching === a.cam) {
        // Approach_Phase: xem liên tục ROAM_APPROACH giây thì lao (Req 15.12).
        a.approach = (a.approach ?? 0) + dt;
        if (a.approach >= ROAM_APPROACH) {
          a.lunging = 0;
          a.approach = null;
          this.emit('roam_lunge', { cam: a.cam });
        }
      } else {
        a.approach = null; // Req 15.14: rời camera thì hủy, về điểm xa
      }
      a.t += dt;
      // Không bị cắt bởi 5 giây khi Approach_Phase hoặc Lunge đang chạy (Req 15.15, 15.25).
      if (r.active === a && a.lunging == null && a.approach == null && a.t >= ROAM_DURATION) this.endActive('timeout');
    }

    // 3. Pending_Extra: thử lại mỗi ROAM_RETRY giây.
    if (!r.active && r.pending) {
      r.pending.retry -= dt;
      if (r.pending.retry <= 0) this.tryPlaceExtra();
    }

    // 4. Lượt theo lịch bị hoãn: chỉ đặt khi không có Roaming_Scare nào và không có Pending_Extra.
    if (!r.active && !r.pending && r.deferred > 0) {
      if (r.retry == null || (r.retry -= dt) <= 0) {
        const cam = this.pickFreeRoam([]);
        if (cam != null) {
          r.deferred--;
          r.retry = null;
          this.show(cam, 'main');
        } else {
          r.retry = ROAM_RETRY;
        }
      }
    }
  }

  // Chọn đều một Free_Camera trong ROAM_CAMS trừ các camera bị loại; null nếu không có.
  pickFreeRoam(excluded) {
    const ex = Array.isArray(excluded) ? excluded : [excluded];
    const free = ROAM_CAMS.filter((c) => !ex.includes(c) && this.isFree(c));
    return free.length > 0 ? free[this.pickIndex(free.length)] : null;
  }

  show(cam, kind) {
    this.roam.active = { cam, kind, t: 0, approach: null, lunging: null };
    this.emit('roam_show', { cam, kind });
  }

  endActive(reason) {
    const a = this.roam?.active;
    if (!a) return;
    this.emit('roam_end', { cam: a.cam, reason, kind: a.kind });
    this.roam.active = null;
  }

  // Đặt Extra_Roaming_Scare vào Free_Camera khác camera vừa báo cáo; không có thì thử lại sau ROAM_RETRY giây.
  tryPlaceExtra() {
    const p = this.roam?.pending;
    if (!p) return;
    const cam = this.pickFreeRoam(p.excluded);
    if (cam != null) {
      this.roam.pending = null;
      this.show(cam, 'extra');
    } else {
      p.retry = ROAM_RETRY;
    }
  }

  checkEnd() {
    if (this.status !== 'playing') return true;
    if (this.reported >= this.cfg.need) {
      this.win();
      return true;
    }
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.lose();
      return true;
    }
    return false;
  }

  // Người chơi bấm Báo cáo khi đang xem `cam`.
  report(cam) {
    if (this.status !== 'playing') return { ok: false, reason: 'idle' };
    if (this.paused) return { ok: false, reason: 'paused' }; // Req 20.2
    if (this.ghost?.phase === 'scare') return { ok: false, reason: 'busy' }; // Ghost_Jumpscare, không phạt (Req 7.8, 29.12)
    // CAM 3 stage 'painting' (kể cả khi trigger còn trong Pending_Ghost): không phạt (Req 14.10).
    if (cam === 3 && this.anomalies.get(3)?.stage === 'painting') return { ok: false, reason: 'busy' };
    if (this.roam?.active?.lunging != null) return { ok: false, reason: 'busy' }; // Wax_Figure đang lao, không phạt
    if (cam === 1 && this.anomalies.get(1)?.stage === 'cam1smash') return { ok: false, reason: 'busy' }; // Req 26.7
    // Camera không hoạt động (CAM 5 Đêm 1–2, CAM4_Destroyed, CAM1_Destroyed): no-signal, không Paralysis (Req 7.4).
    if (!this.isActive(cam)) return { ok: false, reason: 'inactive' };
    if (this.paralysis > 0) return { ok: false, reason: 'paralysed' };
    // Báo cáo camera đang có Roaming_Scare là False_Report (Req 7.6, 15.16, 15.17, 15.19).
    const ra = this.roam?.active;
    if (ra && ra.cam === cam) {
      this.paralysis = PARALYSIS;
      this.emit('false_report', { cam, roam: true });
      this.endActive('reported');
      if (ra.kind === 'main') {
        this.roam.pending = { excluded: cam, retry: 0 };
        this.tryPlaceExtra();
      }
      if (cam === 3) this.trigger('false'); // Req 7.9
      return { ok: false, reason: 'none' };
    }
    const a = this.anomalies.get(cam);
    if (this.isReportable(a)) {
      this.anomalies.delete(cam);
      this.reported++;
      this.emit('reported', { cam });
      this.checkEnd();
      return { ok: true };
    }
    this.paralysis = PARALYSIS;
    this.emit('false_report', { cam });
    if (cam === 3) this.trigger('false'); // Ghost_Trigger 'false' (Req 7.9)
    return { ok: false, reason: 'none' };
  }

  // Bấm Brain_Button. Chỉ gắn được, không gỡ được (Req 8.3, 8.14):
  // camera đang gắn Fly_Brain → 'locked', không đổi brainLeft/armed/alerts; không có đường hoàn lượt.
  toggleBrain(cam) {
    if (this.status !== 'playing') return { ok: false, reason: 'inactive' };
    if (this.paused) return { ok: false, reason: 'paused' }; // Req 20.2
    if (!this.isActive(cam)) return { ok: false, reason: 'inactive' };
    if (this.armed.has(cam)) return { ok: false, reason: 'locked' }; // Req 8.3
    if (this.brainLeft <= 0) return { ok: false, reason: 'empty' };
    this.brainLeft--;
    this.armed.add(cam);
    return { ok: true, armed: true };
  }

  // main.js báo Active_Camera trong Monitor_View (null khi không ở Monitor_View). Req 15.12, 15.14.
  setWatching(cam) {
    this.watching = cam ?? null;
    const a = this.roam?.active;
    if (a && this.watching !== a.cam && a.lunging == null) a.approach = null; // Req 15.14
  }

  // Người chơi chuyển sang xem `cam`.
  viewCam(cam) {
    this.alerts.delete(cam);
    const a = this.anomalies.get(cam);
    if (a && a.caught && a.seenAt == null) a.seenAt = 0;
  }

  // Báo cáo hợp lệ khi Anomaly đã hiện rõ ít nhất một lần (tuổi ≥ REPORT_MIN_AGE, tức Visibility đã đạt VISIBLE_MIN
  // trong lần hiện đầu) và chưa bị não ruồi bắt. Trước đây so Visibility TỨC THỜI ≥ 0,5: bấm đúng lúc hình đang mờ dần
  // (chu kỳ 6 s) bị tính báo sai và tê liệt 5 giây dù người chơi đã thấy rõ hiện tượng (lỗi báo cáo, 2026-12-02).
  isReportable(a) {
    return !!a && !a.caught && a.age >= REPORT_MIN_AGE;
  }

  visibility(cam) {
    const a = this.anomalies.get(cam);
    return a ? this.visOf(cam, a) : 0;
  }

  // CAM 4 tượng dời/đổi chỗ: hiện dần 1 giây rồi giữ nguyên tới khi bị báo cáo hoặc hết hạn (không nhấp nháy theo
  // chu kỳ 6 s), để tượng có thời gian đi bộ nặng nề tới chỗ mới và đứng lại đó. Các hiện tượng khác giữ chu kỳ cũ.
  visOf(cam, a) {
    const t = a.variant?.type;
    if (cam === 4 && (t === 'move' || t === 'swap')) return Math.min(1, a.age);
    return anomalyVisibility(a.age);
  }

  // Trạng thái một feed cho renderer. Anomaly đang ở stage giữ Visibility 1 (Req 6.6).
  feedState(cam) {
    const a = this.anomalies?.get(cam);
    const r = this.roam?.active;
    const cam1 = cam === 1 ? { mode: this.cam1Mode, smashT: this.cam1?.smashT ?? 0, destroyed: !!this.cam1?.destroyed } : {};
    const cam2 = cam === 2 ? { passer: this.passer?.active ? { t: this.passer.active.t } : null } : {};
    return {
      ...cam1,
      ...cam2,
      v: a ? (a.stage ? 1 : this.visOf(cam, a)) : 0,
      variant: a?.variant ?? null,
      stage: a?.stage ?? null,
      stageT: cam === 4 ? this.turnT : (this.ghost?.t ?? 0),
      roam: r && r.cam === cam ? { kind: r.kind, t: r.t, approach: r.approach, lunging: r.lunging } : null,
      // Bức bị ảnh hưởng chính (Req 14.1) biến mất khi CAM 3 ở stage 'painting', kể cả khi trigger đang chờ.
      paintingGone: cam === 3 && a?.stage === 'painting' ? (a.variant?.a ?? 0) : null,
    };
  }
}
