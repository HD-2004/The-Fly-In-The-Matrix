// Luật chơi theo ai-game/narrative/story.md. Không dùng DOM/Three.js nên test được bằng Node.

export const NIGHTS = [
  { need: 2, interval: 30, duration: 300, cams: [1, 2, 3, 4] },
  // 2026-12-02: đêm 2 180 -> 270 s, đêm 3 150 -> 300 s. Hạn chót CAM 3/4/5 và cú phạt tranh (-15 s) ăn hết
  // thời gian quá nhanh; 6 báo cáo trong 150 s gần như không kịp.
  { need: 4, interval: 22, duration: 270, cams: [1, 2, 3, 4] },
  { need: 6, interval: 17, duration: 300, cams: [1, 2, 3, 4, 5] }, // CAM 5 chỉ hoạt động từ đêm 3
];
export const NIGHT_TIME = 300; // giữ để code cũ không vỡ; code mới dùng cfg.duration
export const CLOCK_SPAN = 21600; // 6 giờ trong game
export const CAM5_DEADLINE = 10; // Req 13.4
export const CAM3_DEADLINE = 20; // Req 14.1
export const CAM4_DEADLINE = 15; // Req 15.1
// Luật hạn chót Đêm 3: camera → giây.
const NIGHT3_DEADLINES = { 5: CAM5_DEADLINE, 3: CAM3_DEADLINE, 4: CAM4_DEADLINE };
const NIGHT3_ORDER = [5, 3, 4];
export const PAINTING_PENALTY = 15;
export const PAINTING_EVENT = 3.0; // thời lượng jumpscare Painting_Woman, Night_Timer vẫn chạy
export const CAM4_TURN = 1.5; // cảnh quay đầu + phá CAM 4, Night_Timer vẫn chạy
export const CAM4_OUTAGE = 60;
export const ROAM_MIN = 10, ROAM_MAX = 20, ROAM_DURATION = 5, ROAM_RETRY = 3;
export const ROAM_APPROACH = 2; // Approach_Phase (Req 15.12)
export const LUNGE_HIT = 0.2, LUNGE_HOLD = 0.8; // Lunge tổng 1,0 giây (Req 15.13)
export const ROAM_CAMS = [1, 2, 3, 5];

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
  constructor(rng = Math.random) {
    this.rng = rng;
    this.emit = () => {};
    this.newGame();
  }

  newGame() {
    this.brainLeft = BRAIN_TOTAL;
    this.brainCaught = 0; // Anomaly do Fly_Brain bắt trong cả game
    this.brainLostCam4 = 0; // Fly_Brain mất do CAM4_Destroyed (Req 8.12)
    this.brainLostNight = 0; // Fly_Brain đang gắn bị mất khi Night kết thúc/thử lại/bỏ (Req 8.13)
    this.armed?.clear();
    this.alerts?.clear();
    this.night = 0;
    this.status = 'idle';
    this.paused = false;
  }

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
    this.loseArmedBrains();
    this.emit('won', { night: this.night });
  }

  lose() {
    this.timeLeft = Math.max(0, this.timeLeft);
    this.status = 'lost';
    this.painting = null; // hủy Painting_Woman đang phát (Night kết thúc vì lý do khác)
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
    this.resetNightState();
    this.status = 'playing';
  }

  resetNightState() {
    this.timeLeft = this.cfg ? this.cfg.duration : 0;
    this.reported = 0;
    this.anomalies = new Map(); // cam -> {age, caught, seenAt}
    this.armed = new Set();
    this.alerts = new Set();
    this.paralysis = 0;
    this.spawnTimer = FIRST_SPAWN;
    this.cam4 = { destroyed: false, outage: 0 };
    this.turnT = 0; // thời gian của cảnh Wax_Figure quay đầu ở CAM 4
    this.roam = null;
    this.painting = null;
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
      case 1: return { bush: this.pickIndex(CAM1_BUSHES) };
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
    return !!this.cfg && this.cfg.cams.includes(cam) && !(cam === 4 && this.cam4?.destroyed);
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

    // Painting_Woman: Night_Timer vẫn chạy (Req 14.2). Chạy sau khi trừ dt để `before` trong
    // finishPainting là giá trị đúng lúc trừ 15 giây; nếu dt đã đưa timeLeft về 0 thì đây là
    // hết giờ thông thường (Bad_Ending_2), để checkEnd xử lý.
    if (this.painting && this.timeLeft > 0) {
      this.painting.t += dt;
      if (this.painting.t >= PAINTING_EVENT && this.finishPainting()) return;
    }

    // Wax_Figure quay đầu ở CAM 4 (Req 15.1, 15.2); Night_Timer vẫn chạy.
    if (this.anomalies.get(4)?.stage === 'cam4turn') {
      this.turnT += dt;
      if (this.turnT >= CAM4_TURN) this.destroyCam4();
    }

    for (const [cam, a] of this.anomalies) {
      a.age += dt;
      if (a.seenAt != null && a.caught) a.seenAt += dt;
      // Anomaly còn chịu luật hạn chót Đêm 3 hoặc đang ở một stage thì không bị Lifetime xóa (Req 6.7).
      const expired = a.age > LIFETIME && a.stage == null && !this.night3Deadline(cam, a);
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
        this.anomalies.set(cam, { age: 0, caught: false, seenAt: null, variant, stage: null });
        this.emit('spawn', { cam, variant });
        this.spawnTimer = this.cfg.interval * (0.8 + 0.4 * this.rng());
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

    // Chạy sau Fly_Brain để Anomaly vừa bị bắt trong khung này không bị áp luật (Req 13.5).
    if (this.applyNight3Deadlines()) return;

    this.checkEnd();
  }

  // Hạn chót (giây) nếu Anomaly đang chịu luật Đêm 3, ngược lại null.
  night3Deadline(cam, a) {
    if (this.night !== 3 || a.caught || a.stage != null) return null;
    return NIGHT3_DEADLINES[cam] ?? null;
  }

  // Luật hạn chót Đêm 3, theo thứ tự cam 5 → 3 → 4. Trả true nếu Night kết thúc.
  applyNight3Deadlines() {
    if (this.night !== 3) return false;
    for (const cam of NIGHT3_ORDER) {
      const a = this.anomalies.get(cam);
      if (!a) continue;
      const deadline = this.night3Deadline(cam, a);
      if (deadline == null || a.age < deadline) continue;
      if (cam === 5) {
        this.lose(); // endReason null → Bad_Ending_2 (Req 13.4)
        return true;
      }
      if (cam === 3) {
        a.stage = 'painting';
        this.painting = { t: 0, idx: a.variant?.a ?? 0 };
        this.emit('painting_start', { idx: this.painting.idx });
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

  // Kết thúc Jumpscare Painting_Woman (Req 14.4, 14.6, 14.7). Trả true nếu Night kết thúc.
  finishPainting() {
    this.paralysis = PARALYSIS;
    this.anomalies.delete(3);
    const before = this.timeLeft;
    this.timeLeft -= PAINTING_PENALTY;
    let lost = false;
    if (before > 0 && this.timeLeft <= 0 && this.reported < this.cfg.need) {
      this.timeLeft = 0;
      this.endReason = 'painting';
      this.lose();
      lost = true;
    }
    this.painting = null;
    this.emit('painting_end', { lost });
    return lost;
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
    if (this.painting) return { ok: false, reason: 'busy' }; // Jumpscare đang phát, không phạt
    if (this.roam?.active?.lunging != null) return { ok: false, reason: 'busy' }; // Wax_Figure đang lao, không phạt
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
    return {
      v: a ? (a.stage ? 1 : this.visOf(cam, a)) : 0,
      variant: a?.variant ?? null,
      stage: a?.stage ?? null,
      stageT: cam === 4 ? this.turnT : (this.painting?.t ?? 0),
      roam: r && r.cam === cam ? { kind: r.kind, t: r.t, approach: r.approach, lunging: r.lunging } : null,
      paintingGone: cam === 3 && this.painting ? this.painting.idx : null,
    };
  }
}
