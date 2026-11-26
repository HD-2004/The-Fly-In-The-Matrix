// Luật chơi theo ai-game/narrative/story.md. Không dùng DOM/Three.js nên test được bằng Node.

export const NIGHTS = [
  { need: 2, interval: 30, cams: [1, 2, 3, 4] },
  { need: 4, interval: 22, cams: [1, 2, 3, 4] },
  { need: 6, interval: 17, cams: [1, 2, 3, 4, 5] }, // CAM 5 chỉ hoạt động từ đêm 3
];
export const NIGHT_TIME = 300; // 5 phút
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

export class Game {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.emit = () => {};
    this.newGame();
  }

  newGame() {
    this.brainLeft = BRAIN_TOTAL;
    this.night = 0;
    this.status = 'idle';
  }

  get cfg() { return NIGHTS[this.night - 1]; }

  startNight(n) {
    this.night = n;
    this.timeLeft = NIGHT_TIME;
    this.reported = 0;
    this.anomalies = new Map(); // cam -> {age, caught, seenAt}
    this.armed = new Set();
    this.alerts = new Set();
    this.paralysis = 0;
    this.spawnTimer = FIRST_SPAWN;
    this.status = 'playing';
  }

  isActive(cam) { return !!this.cfg && this.cfg.cams.includes(cam); }

  update(dt) {
    if (this.status !== 'playing') return;
    this.timeLeft -= dt;
    if (this.paralysis > 0) this.paralysis = Math.max(0, this.paralysis - dt);

    for (const [cam, a] of this.anomalies) {
      a.age += dt;
      if (a.seenAt != null && a.caught) a.seenAt += dt;
      const gone = a.age > LIFETIME || (a.caught && a.seenAt != null && a.seenAt > 3);
      if (gone) {
        this.anomalies.delete(cam);
        this.emit(a.caught ? 'cleared' : 'missed', { cam });
      }
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      if (this.anomalies.size < MAX_CONCURRENT) {
        const free = this.cfg.cams.filter((c) => !this.anomalies.has(c));
        const cam = free[Math.floor(this.rng() * free.length)];
        this.anomalies.set(cam, { age: 0, caught: false, seenAt: null });
        this.emit('spawn', { cam });
        this.spawnTimer = this.cfg.interval * (0.8 + 0.4 * this.rng());
      } else {
        this.spawnTimer = 3;
      }
    }

    // Não ruồi bắt hiện tượng lạ trên camera đã gắn (độ chính xác 100%).
    for (const cam of [...this.armed]) {
      const a = this.anomalies.get(cam);
      if (a && !a.caught && a.age >= 1) {
        a.caught = true;
        this.armed.delete(cam);
        this.alerts.add(cam);
        this.reported++;
        this.emit('brain', { cam });
        if (this.checkEnd()) return;
      }
    }

    this.checkEnd();
  }

  checkEnd() {
    if (this.status !== 'playing') return true;
    if (this.reported >= this.cfg.need) {
      this.status = 'won';
      this.emit('won', { night: this.night });
      return true;
    }
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.status = 'lost';
      this.emit('lost', { night: this.night });
      return true;
    }
    return false;
  }

  // Người chơi bấm Báo cáo khi đang xem `cam`.
  report(cam) {
    if (this.status !== 'playing') return { ok: false, reason: 'idle' };
    if (this.paralysis > 0) return { ok: false, reason: 'paralysed' };
    const a = this.anomalies.get(cam);
    if (a && !a.caught && anomalyVisibility(a.age) >= VISIBLE_MIN) {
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

  // Bật/tắt não ruồi trên một camera. Tắt khi chưa bắt được gì thì được hoàn lại lượt dùng.
  toggleBrain(cam) {
    if (this.status !== 'playing' || !this.isActive(cam)) return { ok: false, reason: 'inactive' };
    if (this.armed.has(cam)) {
      this.armed.delete(cam);
      this.brainLeft++;
      return { ok: true, armed: false };
    }
    if (this.brainLeft <= 0) return { ok: false, reason: 'empty' };
    this.brainLeft--;
    this.armed.add(cam);
    return { ok: true, armed: true };
  }

  // Người chơi chuyển sang xem `cam`.
  viewCam(cam) {
    this.alerts.delete(cam);
    const a = this.anomalies.get(cam);
    if (a && a.caught && a.seenAt == null) a.seenAt = 0;
  }

  visibility(cam) {
    const a = this.anomalies.get(cam);
    return a ? anomalyVisibility(a.age) : 0;
  }
}
