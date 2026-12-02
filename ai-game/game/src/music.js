// AudioDirector: nhạc nền thích ứng (adaptive soundtrack) cho "Ca Trực Đêm Kinh Hoàng".
// Chỉ là TRÌNH DIỄN: đọc trạng thái game và các sự kiện người chơi ĐÃ thấy/nghe; không đổi luật chơi,
// không đọc Anomaly chưa được quan sát (không thành máy dò bất thường).
//
// Kiến trúc (một AudioContext duy nhất của Sfx):
//   Sfx.out (Master, thanh trượt Âm lượng)
//     ├─ music ──── bed (nhạc nền theo đêm, phát liên tục khi đổi camera)
//     ├─ tension ── lớp drone căng thẳng (DREAD/CRITICAL)
//     ├─ cctv ───── lớp âm theo camera, lọc như loa CCTV (chỉ khi xem màn hình)
//     ├─ environment  tiếng phòng thật (hum, drone gần), tổng hợp + file
//     ├─ cinematic  nhạc kết thúc, menu
//     └─ ui / entity / jumpscare  (âm tổng hợp của Sfx)
// Nhạc dài stream bằng <audio> qua MediaElementSource, vòng lặp bằng 2 giọng đan chéo (equal-power)
// để không lộ chỗ nối; drone ngắn (≤ 35 s) giải mã một lần thành AudioBuffer và lặp liền mạch.
import { TRACKS } from './audio_tracks.js';

const BASE = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
const dB = (d) => Math.pow(10, d / 20);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Mức LUFS mục tiêu của từng bus khi gain = 1. Nhạc nằm dưới tiếng game để không che tiếng báo cáo,
// báo sai, não ruồi, đổi camera (các tiếng đó do Sfx phát ở mức gốc).
const TARGET = { music: -31, tension: -34, cctv: -35, environment: -38, cinematic: -24 };
const XF = 2.5; // giây đan chéo của vòng lặp dài
const SHORT = 35; // ≤ giây: giải mã thành buffer

export const NIGHT_BED = { 1: 'n1_waiting', 2: 'n2_pressure', 3: 'n3_something' };
export const CAM_LAYER = { 1: 'drone_cold', 2: 'cam2_nameless', 3: 'cam3_silence', 4: 'cam4_cave', 5: 'drone_near' };
export const ENDING_TRACK = { be1: 'end_be1', be2: 'end_be2', be3: 'end_be3', good: 'end_good' };
// Mức (0..1) của từng lớp theo trạng thái trình diễn.
export const STATE_LEVELS = {
  CALM: { bed: 0.5, tension: 0, env: 1 },
  UNEASE: { bed: 0.8, tension: 0.15, env: 1 },
  DREAD: { bed: 1, tension: 0.4, env: 0.9 },
  CRITICAL: { bed: 1, tension: 0.75, env: 0.8 },
  PRE_SCARE: { bed: 0.12, tension: 0.08, env: 0.3 },
  IMPACT: { bed: 0.04, tension: 0, env: 0.2 },
  AFTERMATH: { bed: 0.3, tension: 0, env: 0.6 },
};

// Trạng thái nền theo đêm và tiến độ. lowTime: đồng hồ (người chơi nhìn thấy) sắp hết.
export function baseState(night, progress, lowTime) {
  if (night <= 1) return lowTime ? 'DREAD' : progress < 0.35 ? 'CALM' : 'UNEASE';
  if (night === 2) return lowTime ? 'DREAD' : progress < 0.25 ? 'UNEASE' : 'DREAD';
  return lowTime ? 'CRITICAL' : 'DREAD';
}

// RNG trình diễn riêng (không dùng RNG gameplay).
function lcg(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export class AudioDirector {
  constructor(sfx) {
    this.sfx = sfx; this.ready = false;
    this.fmt = 'ogg';
    this.elems = new Map(); // id -> [HTMLAudioElement, node][] (tối đa 2 giọng)
    this.buffers = new Map(); // id -> Promise<AudioBuffer|null>
    this.ch = {}; this.state = 'CALM'; this.stateSince = 0; this.override = null;
    this.t = 0; this.impactUntil = -1; this.afterUntil = -1;
    this.silence = { next: 60, until: -1, depth: 1 }; this.rng = lcg(90210);
    this.mode = 'off'; this.nightNo = 0; this.cam = null; this.hiddenPaused = false; this.userPaused = false;
    this.endingKind = null; this.musicVol = 1; this.sfxVol = 1;
    this.stats = { loads: 0, bytesHint: 0 };
  }

  // Gọi sau sfx.init() (trong một cú click của người chơi: mở khóa autoplay).
  attach() {
    const s = this.sfx;
    if (this.ready || !s.ctx || !s.bus) return;
    const c = s.ctx;
    try {
      const a = document.createElement('audio');
      this.fmt = a.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'm4a';
    } catch { this.fmt = 'm4a'; }
    // CCTV: lọc dải như loa giám sát rẻ tiền + hơi méo, tách bạch với tiếng phòng thật
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 220;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600;
    const sh = c.createWaveShaper(); const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; curve[i] = Math.tanh(1.6 * x) / Math.tanh(1.6); }
    sh.curve = curve;
    hp.connect(lp).connect(sh).connect(s.bus.cctv);
    this.cctvIn = hp;
    // Tiếng phòng thật: lọc thấp nhẹ (nghe qua không khí, không qua loa)
    const envLp = c.createBiquadFilter(); envLp.type = 'lowpass'; envLp.frequency.value = 1400; envLp.connect(s.bus.environment);
    this.envIn = envLp;
    const mk = (name, dest, bus) => (this.ch[name] = new Channel(this, name, dest, bus));
    mk('bed', s.bus.music, 'music');
    mk('tension', s.bus.tension, 'tension');
    mk('cam', this.cctvIn, 'cctv');
    mk('room', this.envIn, 'environment');
    mk('cine', s.bus.cinematic, 'cinematic');
    this.ready = true;
    if (/audiodbg/.test(location.search + location.hash)) this._debugPanel(); // ?audiodbg=1 (không vào chế độ thử nhanh)
    if (typeof window !== 'undefined') window.__audio = this;
  }

  url(id) { const t = TRACKS[id]; return t ? BASE + t[this.fmt] : null; }
  trim(id, bus) { const t = TRACKS[id]; return t ? dB(clamp((TARGET[bus] ?? -30) - t.lufs, -24, 6)) : 1; }

  // ---- Asset manager: cache + khử trùng lặp Promise ----
  voice(id, k) {
    let list = this.elems.get(id);
    if (!list) { list = []; this.elems.set(id, list); }
    if (!list[k]) {
      const el = new Audio(); el.preload = 'auto'; el.src = this.url(id); el.loop = false;
      const node = this.sfx.ctx.createMediaElementSource(el);
      list[k] = { el, node }; this.stats.loads++;
    }
    return list[k];
  }
  buffer(id) {
    if (!this.buffers.has(id)) {
      this.stats.loads++;
      this.buffers.set(id, fetch(this.url(id)).then((r) => r.arrayBuffer())
        .then((b) => new Promise((ok, no) => this.sfx.ctx.decodeAudioData(b, ok, no))).catch(() => null));
    }
    return this.buffers.get(id);
  }
  prefetch(id) { if (!this.ready || !TRACKS[id]) return; if (TRACKS[id].dur <= SHORT) this.buffer(id); else this.voice(id, 0); }

  // ---- Luồng game ----
  menu() { if (!this.ready) return; this.mode = 'menu'; this.endingKind = null; this._stopGame(1.2); this.ch.cine.play('menu_sleep', { level: 0.9, fade: 2.5, loop: true }); }
  night(n) {
    if (!this.ready) return;
    this.mode = 'night'; this.nightNo = n; this.endingKind = null; this.t = 0; this.override = null;
    this.impactUntil = this.afterUntil = -1;
    this.silence = { next: 40 + this.rng() * 50, until: -1, depth: 1 };
    this.ch.cine.stop(2);
    this.state = baseState(n, 0, false); this.stateSince = 0;
    this.ch.bed.play(NIGHT_BED[n], { level: STATE_LEVELS[this.state].bed, fade: 4, loop: true });
    this.ch.tension.play('tension_01', { level: 0, fade: 1, loop: true });
    this.ch.room.play('drone_near', { level: 0.6, fade: 3, loop: true });
    this.setCamera(null);
    if (NIGHT_BED[n + 1]) setTimeout(() => this.prefetch(NIGHT_BED[n + 1]), 20000); // tải trước đêm sau, không chặn
  }
  screen() { if (!this.ready) return; this.mode = 'screen'; this._stopGame(2); this.ch.cine.stop(2.5); }
  // Thử phát lại các phần tử bị trình duyệt chặn autoplay (gọi sau cú chạm của người chơi).
  unlock() { if (!this.ready || this.userPaused || this.hiddenPaused) return; Object.values(this.ch).forEach((c) => { if (c.pendingPlay) { c.pendingPlay = false; c.pauseEls(false); } }); }
  _stopGame(fade) { ['bed', 'tension', 'cam', 'room'].forEach((k) => this.ch[k]?.stop(fade)); this.cam = null; }

  // cam: số camera khi xem màn hình, null khi ở phòng. Nhạc nền (bed) KHÔNG khởi động lại.
  setCamera(cam, destroyed4 = false) {
    if (!this.ready || this.mode !== 'night') return;
    const key = cam == null ? null : cam === 4 && destroyed4 ? 'dead4' : cam;
    if (key === this.cam) return;
    this.cam = key;
    if (key == null) { this.ch.cam.stop(1.2); return; }
    if (key === 'dead4') { this.ch.cam.play('drone_near', { level: 0.9, fade: 0.4, loop: true, rate: 0.55 }); return; } // mất tín hiệu: hum trầm méo
    this.ch.cam.play(CAM_LAYER[key], { level: 1, fade: 1.2, loop: true });
  }

  // Sự kiện người chơi đã thấy: 'impact' (cú hù/phá camera/báo sai), 'pre' (ma đang tiến tới trên màn hình).
  event(kind) {
    if (!this.ready || this.mode !== 'night') return;
    if (kind === 'impact') { this.impactUntil = this.t + 2.4; this.afterUntil = this.t + 2.4 + 9 + this.rng() * 5; this.silence.until = -1; }
  }

  ending(kind) {
    if (!this.ready) return;
    this.mode = 'ending'; this.endingKind = kind; this._stopGame(0.25);
    const id = ENDING_TRACK[kind];
    this.ch.cine.play(id, { level: kind === 'be2' ? 0.75 : 0.95, fade: kind === 'be2' ? 1.5 : 0.15, loop: false });
  }
  // be2: đồng bộ với dòng thời gian cảnh (t giây). dragEnd = lúc cắt sang màn đen.
  endingTick(kind, t, dragEnd) {
    if (!this.ready || kind !== 'be2') return;
    const cine = this.ch.cine;
    let lv;
    if (t < 3.2) lv = 0.75; // ma-nơ-canh tiến tới
    else if (t < 4) lv = 0.95; // chộp
    else if (t < dragEnd - 0.05) lv = 0.6; // kéo xác: để tiếng lê xác nổi lên
    else if (t < dragEnd + 2.0) lv = 0.0; // cắt vào bóng tối
    else if (t < dragEnd + 5.7) lv = 0.08; // Minh tỉnh dậy: gần như im lặng
    else if (t < dragEnd + 9) lv = 0.5; // hóa sáp dần
    else lv = 0.85; // lộ ra: thêm một bức tượng
    cine.level(lv, t < dragEnd + 0.1 && t > dragEnd - 0.05 ? 0.03 : 0.8);
  }

  pause() { this.userPaused = true; this._pauseEls(true); }
  resume() { this.userPaused = false; if (!this.hiddenPaused) this._pauseEls(false); }
  setHidden(h) { this.hiddenPaused = h; if (h) this._pauseEls(true); else if (!this.userPaused) this._pauseEls(false); }
  _pauseEls(p) { Object.values(this.ch).forEach((c) => c.pauseEls(p)); }

  // Gọi mỗi khung từ main.js. info: { night, progress, lowTime, preScare, playing, dt }. Không cấp phát mỗi khung.
  tick(dt, info) {
    if (!this.ready) return;
    for (const k in this.ch) this.ch[k].tick();
    if (this.mode !== 'night' || !info?.playing) return;
    this.t += dt;
    const t = this.t;
    let st = baseState(info.night, info.progress, info.lowTime);
    // trễ chuyển trạng thái nền: phải giữ ≥ 5 s mới đổi (không dao động)
    if (st !== this.baseSt) { if (this.baseCand !== st) { this.baseCand = st; this.baseCandAt = t; } if (t - this.baseCandAt < 5 && this.baseSt) st = this.baseSt; else this.baseSt = st; }
    // im lặng động: định kỳ ngẫu nhiên, KHÔNG gắn với cú hù (không đoán trước được tấn công)
    const sil = this.silence;
    if (sil.until < 0 && t >= sil.next && t > this.afterUntil) { sil.until = t + 6 + this.rng() * 9; sil.depth = 0.55 + this.rng() * 0.35; }
    if (sil.until >= 0 && t >= sil.until) { sil.until = -1; sil.next = t + 45 + this.rng() * 80; }
    if (t < this.impactUntil) st = 'IMPACT';
    else if (t < this.afterUntil) st = 'AFTERMATH';
    else if (info.preScare) st = 'PRE_SCARE';
    if (this.override) st = this.override;
    if (st !== this.state) { this.state = st; this.stateSince = t; }
    const L = STATE_LEVELS[st];
    const silK = sil.until >= 0 && st !== 'IMPACT' ? 1 - sil.depth : 1;
    const tau = st === 'IMPACT' ? 0.08 : st === 'PRE_SCARE' ? 0.6 : 2.5;
    this.ch.bed.level(L.bed * silK, tau);
    this.ch.tension.level(L.tension * (sil.until >= 0 ? 0.3 : 1), tau);
    this.ch.room.level(0.6 * L.env * silK, tau);
    this.ch.cam.level(L.env * (sil.until >= 0 ? 0.5 : 1), tau);
    this.sfx.setEnvLevel?.(L.env * silK, tau);
    if (this.dbg && (this._dbgT = (this._dbgT || 0) + dt) > 0.25) { this._dbgT = 0; this._debugUpdate(); }
  }

  setVolumes({ music, sfx }) {
    const s = this.sfx; if (!s.bus) return;
    const now = s.ctx.currentTime;
    if (music != null) { this.musicVol = music; ['music', 'tension', 'cinematic', 'cctv'].forEach((b) => s.bus[b].gain.setTargetAtTime(music, now, 0.05)); }
    if (sfx != null) { this.sfxVol = sfx; ['ui', 'entity', 'environment'].forEach((b) => s.bus[b].gain.setTargetAtTime(sfx, now, 0.05)); s.bus.jumpscare.gain.setTargetAtTime(sfx * (s.jumpscareScale ?? 1), now, 0.05); }
  }

  // ---- Bảng debug (chỉ khi #audiodbg, không có trong giao diện người chơi) ----
  _debugPanel() {
    const d = document.createElement('pre');
    d.style.cssText = 'position:fixed;right:6px;bottom:6px;z-index:9999;margin:0;padding:6px 8px;background:rgba(0,0,0,.78);color:#9f9;font:11px/1.35 monospace;pointer-events:none;white-space:pre';
    document.body.appendChild(d); this.dbg = d; this._debugUpdate();
  }
  _debugUpdate() {
    if (!this.dbg) return;
    const s = this.sfx, b = s.bus || {};
    const g = (n) => (n ? n.gain.value.toFixed(2) : '-');
    const lines = [`mode ${this.mode}  night ${this.nightNo}  state ${this.state}${this.override ? ' (forced)' : ''}  t ${this.t.toFixed(0)}s`,
      `silence ${this.silence.until >= 0 ? 'ON ' + this.silence.depth.toFixed(2) : 'next ' + Math.max(0, this.silence.next - this.t).toFixed(0) + 's'}  cam ${this.cam}`,
      ...Object.values(this.ch).map((c) => `${c.name.padEnd(8)} ${String(c.id || '-').padEnd(14)} lvl ${c.target.toFixed(2)}`),
      'bus ' + Object.keys(b).map((k) => `${k}:${g(b[k])}`).join(' '),
      `master ${g(s.out)}  fmt ${this.fmt}  loads ${this.stats.loads}  voices ${[...this.elems.values()].reduce((a, l) => a + l.filter(Boolean).length, 0)}  ctx ${s.ctx?.state}`];
    this.dbg.textContent = lines.join('\n');
  }
  // Lệnh debug (console): __audio.force('DREAD'), __audio.preview('n2_pressure'), __audio.testSilence()
  force(st) { this.override = st && STATE_LEVELS[st] ? st : null; }
  preview(id) { this.ch.cine.play(id, { level: 1, fade: 0.3, loop: !!TRACKS[id]?.loop }); }
  testSilence() { this.silence.next = this.t; }
}

// Một kênh phát: giữ một track tại một thời điểm, đổi track bằng đan chéo; gain riêng → bus.
class Channel {
  constructor(dir, name, dest, bus) {
    this.dir = dir; this.name = name; this.bus = bus; this.id = null; this.target = 0; this.voices = [];
    const c = dir.sfx.ctx;
    this.gain = c.createGain(); this.gain.gain.value = 0; this.gain.connect(dest);
  }
  get ctx() { return this.dir.sfx.ctx; }
  level(v, tau = 1) {
    if (Math.abs(v - this.target) < 0.005 && tau === this._tau) return;
    this.target = v; this._tau = tau;
    try { this.gain.gain.setTargetAtTime(v, this.ctx.currentTime, tau / 3); } catch { /* bỏ qua */ }
  }
  play(id, { level = 1, fade = 1, loop = true, rate = 1 } = {}) {
    if (!id || !TRACKS[id]) return;
    if (this.id === id && this.rate === rate) { this.level(level, fade); return; }
    this._release(fade);
    this.id = id; this.loop = loop; this.rate = rate; this.trim = this.dir.trim(id, this.bus);
    const tok = (this.tok = (this.tok || 0) + 1);
    this.level(level, fade);
    if (TRACKS[id].dur <= SHORT) {
      this.dir.buffer(id).then((buf) => {
        if (!buf || tok !== this.tok) return;
        const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
        src.buffer = buf; src.loop = loop; src.playbackRate.value = rate;
        g.gain.value = 0; g.gain.setTargetAtTime(this.trim, c.currentTime, Math.max(0.02, fade / 3));
        src.connect(g).connect(this.gain); src.start();
        this.voices.push({ src, g });
      });
    } else {
      this._startEl(0, fade, 0);
    }
  }
  _startEl(k, fade, at) {
    const v = this.dir.voice(this.id, k), c = this.ctx;
    if (!v.g) { v.g = c.createGain(); v.node.connect(v.g); }
    v.g.disconnect(); v.g.connect(this.gain);
    v.g.gain.cancelScheduledValues(c.currentTime);
    v.g.gain.setValueAtTime(0.0001, c.currentTime);
    v.g.gain.setTargetAtTime(this.trim, c.currentTime, Math.max(0.02, fade / 3));
    v.el.playbackRate = this.rate || 1;
    try { v.el.currentTime = at; } catch { /* chưa có metadata */ }
    v.k = k; v.started = c.currentTime; v.live = true;
    const p = this.dir.userPaused || this.dir.hiddenPaused ? null : v.el.play();
    p?.catch?.(() => { this.pendingPlay = true; });
    this.voices.push(v); this.cur = v;
  }
  // Vòng lặp dài: khi giọng hiện tại còn XF giây, bắt đầu giọng kia từ 0 và đan chéo equal-power.
  tick() {
    const v = this.cur;
    if (!v || !v.el || !this.loop || !v.live) return;
    const d = v.el.duration;
    if (!(d > XF * 2) || v.el.paused) return;
    if (d - v.el.currentTime <= XF && !v.handed) {
      v.handed = true;
      const c = this.ctx, now = c.currentTime;
      v.g.gain.cancelScheduledValues(now); v.g.gain.setValueAtTime(v.g.gain.value, now);
      v.g.gain.setValueCurveAtTime(fadeCurve(false, this.trim, v.g.gain.value), now, XF);
      const nk = v.k ? 0 : 1;
      const w = this.dir.voice(this.id, nk);
      if (!w.g) { w.g = c.createGain(); w.node.connect(w.g); }
      w.g.disconnect(); w.g.connect(this.gain);
      w.g.gain.cancelScheduledValues(now); w.g.gain.setValueAtTime(0.0001, now);
      w.g.gain.setValueCurveAtTime(fadeCurve(true, this.trim), now, XF);
      w.el.playbackRate = this.rate || 1;
      try { w.el.currentTime = 0; } catch { /* bỏ qua */ }
      w.k = nk; w.live = true; w.handed = false;
      w.el.play()?.catch?.(() => {});
      this.cur = w;
      setTimeout(() => { if (this.cur !== v) { v.el.pause(); v.live = false; } }, (XF + 0.3) * 1000);
      this.voices = this.voices.filter((x) => x !== v).concat(w);
    }
  }
  pauseEls(p) {
    for (const v of this.voices) if (v.el && v.live) { if (p) v.el.pause(); else v.el.play()?.catch?.(() => {}); }
  }
  _release(fade) {
    const c = this.ctx, now = c.currentTime, old = this.voices;
    this.voices = []; this.cur = null; this.tok = (this.tok || 0) + 1;
    for (const v of old) {
      try { v.g.gain.cancelScheduledValues(now); v.g.gain.setTargetAtTime(0.0001, now, Math.max(0.02, fade / 3)); } catch { /* bỏ qua */ }
      setTimeout(() => {
        if (v.src) { try { v.src.stop(); } catch { /* đã dừng */ } v.src.disconnect(); v.g.disconnect(); }
        else if (!this.voices.includes(v)) { v.el.pause(); v.live = false; }
      }, (fade + 0.4) * 1000);
    }
  }
  stop(fade = 1) { this._release(fade); this.id = null; this.level(0, fade); }
}

function fadeCurve(up, trim, from = trim) {
  const n = 32, a = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1); a[i] = Math.max(0.0001, up ? trim * Math.sin(x * Math.PI / 2) : from * Math.cos(x * Math.PI / 2)); }
  return a;
}
