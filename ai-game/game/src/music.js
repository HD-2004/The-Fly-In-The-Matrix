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
const TARGET = { music: -40, tension: -44, cctv: -37, environment: -41, cinematic: -30 };
const XF = 2.5; // giây đan chéo của vòng lặp dài
const SHORT = 35; // ≤ giây: giải mã thành buffer

// Không còn nhạc nền trong lúc chơi (yêu cầu chủ dự án, 2026-12-02): 'bed' là drone phi nhạc tính theo đêm,
// đêm 1 gần như không nghe thấy. 'tension' là lớp texture bất ổn (chỉ đêm 3).
export const NIGHT_BED = { 1: 'drone_low', 2: 'drone_terminal', 3: 'drone_endline' };
export const NIGHT_TEXTURE = { 1: null, 2: null, 3: 'tex_gallery' };
export const CAM_LAYER = { 1: 'wind_night', 2: 'tex_corridor', 3: 'drone_low', 4: 'rumble_far', 5: 'hum_fluor' };
export const CAM_LAYER_B = { 1: 'crickets' }; // lớp thứ hai qua CCTV (CAM 1: dế = sự bình thường)
// Kết thúc không có nhạc: chỉ môi trường + foley. good: dế lúc rạng sáng, căng thẳng tan dần.
export const ENDING_BED = { be1: null, be2: null, be3: null, good: 'crickets' };
// Mức (0..1) của từng lớp theo trạng thái trình diễn.
export const STATE_LEVELS = {
  CALM: { bed: 0.35, tension: 0, env: 1 },
  UNEASE: { bed: 0.6, tension: 0.3, env: 1 },
  DREAD: { bed: 0.85, tension: 0.6, env: 0.9 },
  CRITICAL: { bed: 1, tension: 0.85, env: 0.8 },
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
    mk('camB', this.cctvIn, 'cctv');
    mk('room', this.envIn, 'environment');
    mk('hum', s.bus.environment, 'environment');
    this.micro = new MicroDirector(this);
    mk('cine', s.bus.cinematic, 'cinematic');
    this.ready = true;
    s._director = this; // Sfx đọc buffer đã giải mã (vd. knock_far cho Knock_Sign, design 21.5)
    this.micro.buffer('knock_far'); // tải trước để Knock_Sign có buffer thật sớm nhất có thể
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
    this.ch.bed.play(NIGHT_BED[n], { level: STATE_LEVELS[this.state].bed, fade: 6, loop: true });
    if (NIGHT_TEXTURE[n]) this.ch.tension.play(NIGHT_TEXTURE[n], { level: 0, fade: 1, loop: true }); else this.ch.tension.stop(1);
    this.ch.room.play('tone_office', { level: 0.8, fade: 3, loop: true }); // phòng bảo vệ: chạy suốt, đổi camera không khởi động lại
    this.ch.hum.play('hum_fluor', { level: 0.7, fade: 3, loop: true });
    this.micro.reset(n);
    this.setCamera(null);
    if (NIGHT_BED[n + 1]) setTimeout(() => this.prefetch(NIGHT_BED[n + 1]), 20000); // tải trước đêm sau, không chặn
  }
  screen() { if (!this.ready) return; this.mode = 'screen'; this._stopGame(2); this.ch.cine.stop(2.5); }
  // Thử phát lại các phần tử bị trình duyệt chặn autoplay (gọi sau cú chạm của người chơi).
  unlock() { if (!this.ready || this.userPaused || this.hiddenPaused) return; Object.values(this.ch).forEach((c) => { if (c.pendingPlay) { c.pendingPlay = false; c.pauseEls(false); } }); }
  _stopGame(fade) { ['bed', 'tension', 'cam', 'camB', 'room', 'hum'].forEach((k) => this.ch[k]?.stop(fade)); this.cam = null; this.micro?.cancel(); }

  // cam: số camera khi xem màn hình, null khi ở phòng. Nhạc nền (bed) KHÔNG khởi động lại.
  // cam cũng nhận thẳng 'dead1'/'dead4'; destroyed1 = CAM 1 bị phá (CAM1_Destroyed) → lớp rè như 'dead4'.
  setCamera(cam, destroyed4 = false, destroyed1 = false) {
    if (!this.ready || this.mode !== 'night') return;
    const key = cam == null ? null : cam === 4 && destroyed4 ? 'dead4' : cam === 1 && destroyed1 ? 'dead1' : cam;
    if (key === this.cam) return;
    this.cam = key;
    // Lớp CCTV là lớp ĐIỆN TỬ thêm vào, không thay tiếng phòng thật (room/hum chạy tiếp bên dưới).
    if (key == null) { this.ch.cam.stop(1.2); this.ch.camB.stop(1.2); return; }
    if (key === 'dead4' || key === 'dead1') { this.ch.cam.play('static_loop', { level: 0.45, fade: 0.3, loop: true }); this.ch.camB.stop(0.2); return; } // mất tín hiệu: chỉ còn rè, phòng tượng im bặt
    this.ch.cam.play(CAM_LAYER[key], { level: 1, fade: 1.2, loop: true });
    if (CAM_LAYER_B[key]) this.ch.camB.play(CAM_LAYER_B[key], { level: 0.7, fade: 1.2, loop: true }); else this.ch.camB.stop(1);
  }

  // Sự kiện người chơi đã thấy: 'impact' (cú hù/phá camera/báo sai), 'pre' (ma đang tiến tới trên màn hình).
  event(kind) {
    if (!this.ready || this.mode !== 'night') return;
    if (kind === 'impact') { this.impactUntil = this.t + 2.4; this.afterUntil = this.t + 2.4 + 9 + this.rng() * 5; this.silence.until = -1; }
  }

  ending(kind) {
    if (!this.ready) return;
    this.mode = 'ending'; this.endingKind = kind;
    // không nhạc: drone/texture/CCTV tắt; phòng bảo vệ còn lại rất nhỏ (be2 cần nó cho cảnh bắt người)
    ['bed', 'tension', 'cam', 'camB'].forEach((k) => this.ch[k].stop(0.3)); this.micro.cancel(); this.cam = null;
    if (kind === 'be2') { this.ch.room.level(0.7, 0.3); this.ch.hum.level(0.6, 0.3); }
    else { this.ch.room.stop(kind === 'good' ? 4 : 0.4); this.ch.hum.stop(kind === 'good' ? 3 : 0.4); }
    const id = ENDING_BED[kind];
    if (id) this.ch.cine.play(id, { level: 0.55, fade: 6, loop: true }); else this.ch.cine.stop(0.3);
  }
  // be2: chỉ môi trường + foley theo dòng thời gian cảnh (t giây). dragEnd = lúc cắt sang màn đen.
  endingTick(kind, t, dragEnd) {
    if (!this.ready || kind !== 'be2') return;
    const { room, hum, cine } = this.ch;
    if (t < dragEnd - 0.05) { room.level(0.7, 0.5); hum.level(t < 3.2 ? 0.6 : 0.25, 0.8); } // hum rút dần khi bị chộp
    else if (t < dragEnd + 5.7) { room.level(0, 0.03); hum.level(0, 0.03); } // cắt vào bóng tối: im hẳn
    else {
      // tỉnh dậy trong phòng tượng sáp: tiếng vang phòng lớn ở xa, rồi tĩnh lặng cuối cùng
      if (cine.id !== 'rumble_far') cine.play('rumble_far', { level: 0.5, fade: 3, loop: true });
      cine.level(t < dragEnd + 12 ? 0.5 : 0.25, 2);
    }
    // hóa sáp: vài tiếng khớp sáp khô, thưa (khớp mốc hóa sáp 11,1–15,6 s của cảnh)
    const wx = Math.floor((t - dragEnd - 2.1) / 1.6);
    if (wx >= 0 && wx < 3 && wx !== this._waxK) { this._waxK = wx; this.micro.play(wx % 2 ? 'wax_joint_b' : 'wax_joint_a', { route: 'entity', gain: 0.35 - wx * 0.08, rate: 0.95 }); }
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
    this.ch.room.level(0.8 * L.env * silK, tau);
    // im lặng động: tiếng hum đèn quen tai biến mất trước tiên (sâu hơn các lớp khác)
    this.ch.hum.level(0.7 * L.env * (sil.until >= 0 ? Math.max(0, 1 - sil.depth * 1.3) : 1), tau);
    this.ch.cam.level(L.env * (sil.until >= 0 ? 0.5 : 1), tau);
    this.ch.camB.level(0.7 * L.env * silK, tau);
    this.sfx.setEnvLevel?.(L.env * silK, tau);
    this.micro.tick(dt, info, st);
    if (this.dbg && (this._dbgT = (this._dbgT || 0) + dt) > 0.25) { this._dbgT = 0; this._debugUpdate(); }
  }

  setVolumes({ music, sfx }) {
    const s = this.sfx; if (!s.bus) return;
    const now = s.ctx.currentTime;
    // music = thanh "Âm nền" (mọi lớp không khí: drone, texture, CCTV, phòng, tiếng động không gian); sfx = hiệu ứng.
    if (music != null) { this.musicVol = music; ['music', 'tension', 'cinematic', 'cctv', 'environment', 'spatial'].forEach((b) => s.bus[b]?.gain.setTargetAtTime(music, now, 0.05)); }
    if (sfx != null) { this.sfxVol = sfx; ['ui', 'entity'].forEach((b) => s.bus[b].gain.setTargetAtTime(sfx, now, 0.05)); s.bus.jumpscare.gain.setTargetAtTime(sfx * (s.jumpscareScale ?? 1), now, 0.05); }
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
      `micro live ${this.micro?.live ?? 0}  next common ${Math.max(0, (this.micro?.next.common ?? 0) - (this.micro?.t ?? 0)).toFixed(0)}s rare ${Math.max(0, (this.micro?.next.rare ?? 0) - (this.micro?.t ?? 0)).toFixed(0)}s  | ${(this.micro?.log ?? []).join(' · ')}`,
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

// ---------------------------------------------------------------------------------------------------------------
// MicroDirector: tiếng động nhỏ, thưa, khó đoán (lớp 3-4 của soundscape). Chỉ TRÌNH DIỄN: RNG riêng, không đọc
// Anomaly, không đổi luật. Phần lớn sự kiện là "không khí vô hại": không có gì phía sau khi quay lại nhìn.
// scene 'office' = tiếng thật trong phòng bảo vệ (PannerNode, vị trí cố định trong thế giới quanh người chơi:
// listener ở gốc, hướng theo góc nhìn). scene 1..5 = tiếng truyền qua CCTV, chỉ nghe khi đang xem đúng camera đó.
// Mỗi sự kiện: ids (biến thể), nights, scene, pos (danh sách vị trí), gain [min,max], rate [min,max], cd (s), w (trọng
// số theo đêm), tier common|rare|close, max concurrent chung 2. Khoảng hẹn giờ: common 15-40 s, rare 35-90 s,
// close (sát người, giống người) chỉ chọn từ nhánh rare với trọng số thấp. 30% lần hẹn giờ không phát gì.
// Hoãn khi: IMPACT/AFTERMATH (sau cú hù để im lặng), PRE_SCARE, game không chạy (pause, ending, menu).
const BEHIND = [[0, 0.2, 1.3], [-0.9, 0.1, 1.6], [1.0, 0.3, 1.4], [0.2, 1.0, 2.2]]; // sau ghế, góc sau trái/phải, tranh sau lưng
const FAR = [[-4, 0.5, -2.5], [4.5, 0.8, 1], [-3, 1.5, 4], [2, -0.5, -4]]; // ngoài phòng, sau tường
const SIDE = [[-1.3, 0.1, 0.3], [1.4, 0.2, 0.2]]; // trái/phải bàn
const CEIL = [[0.3, 2.3, -0.6]]; // máng đèn huỳnh quang
export const MICRO_EVENTS = [
  // phòng bảo vệ (thật, không gian)
  { id: 'creak_behind', ids: ['creak_a', 'creak_b', 'creak_c'], scene: 'office', pos: BEHIND, gain: [0.35, 0.6], rate: [0.9, 1.05], cd: 30, tier: 'common', w: [2, 2, 2] },
  { id: 'creak_side', ids: ['creak_c', 'creak_a'], scene: 'office', pos: SIDE, gain: [0.25, 0.45], rate: [0.85, 1], cd: 45, tier: 'common', w: [1, 1.2, 1.2] },
  // knock_far đã bỏ khỏi lịch ngẫu nhiên: tiếng gõ cửa chỉ dành cho ma nữ (đợt 12, người dùng chọn).
  { id: 'metal_far', ids: ['metal_scrape'], scene: 'office', pos: FAR, gain: [0.35, 0.55], rate: [0.85, 1], cd: 70, tier: 'common', w: [0.7, 1, 1] },
  { id: 'flicker', ids: ['flicker_buzz', 'relay_click'], scene: 'office', pos: CEIL, gain: [0.2, 0.35], rate: [0.95, 1.05], cd: 90, tier: 'common', w: [1, 1, 1.3] },
  { id: 'step_behind', ids: ['step_wood_1', 'step_wood_2', 'step_wood_3'], scene: 'office', pos: BEHIND, gain: [0.25, 0.45], rate: [0.85, 0.95], cd: 75, tier: 'rare', w: [0.4, 1.2, 2], steps: [1, 2] },
  { id: 'cloth_near', ids: ['cloth'], scene: 'office', pos: BEHIND, gain: [0.15, 0.28], rate: [0.8, 0.95], cd: 70, tier: 'rare', nights: [2, 3], w: [0, 1, 1.5] },
  { id: 'breath_close', ids: ['breath_a', 'breath_rev'], scene: 'office', pos: [[0.15, 0.4, 0.7], [-0.3, 0.3, 0.8]], gain: [0.12, 0.22], rate: [0.92, 1], cd: 150, tier: 'close', nights: [2, 3], w: [0, 0.4, 1] },
  { id: 'pass_by', ids: ['pass_by'], scene: 'office', pos: [[0, 0.5, 2.0]], gain: [0.15, 0.25], rate: [0.9, 1], cd: 200, tier: 'close', nights: [3], w: [0, 0, 0.8] },
  // qua CCTV (chỉ khi đang xem đúng camera)
  { id: 'c1_gate', ids: ['gate_rattle'], scene: 1, gain: [0.3, 0.5], rate: [0.9, 1.05], cd: 45, tier: 'common', w: [1, 1, 1] },
  { id: 'c1_branch', ids: ['creak_c'], scene: 1, gain: [0.2, 0.35], rate: [0.6, 0.75], cd: 40, tier: 'common', w: [1, 1, 1] },
  { id: 'c2_steps', ids: ['steps_far'], scene: 2, gain: [0.5, 0.8], rate: [0.9, 1], cd: 55, tier: 'rare', w: [0.6, 1.5, 2] },
  { id: 'c2_creak', ids: ['creak_b', 'creak_a'], scene: 2, gain: [0.3, 0.5], rate: [0.8, 0.95], cd: 35, tier: 'common', w: [1, 1, 1] },
  { id: 'c3_whisper', ids: ['whisper_rev'], scene: 3, gain: [0.12, 0.22], rate: [0.85, 1], cd: 80, tier: 'rare', nights: [2, 3], w: [0, 1, 1.5] },
  { id: 'c3_canvas', ids: ['cloth'], scene: 3, gain: [0.2, 0.35], rate: [0.7, 0.85], cd: 40, tier: 'common', w: [1, 1, 1] },
  { id: 'c3_frame', ids: ['creak_a', 'creak_c'], scene: 3, gain: [0.25, 0.4], rate: [1.05, 1.2], cd: 45, tier: 'common', w: [1, 1, 1] },
  { id: 'c4_wax', ids: ['wax_joint_a', 'wax_joint_b'], scene: 4, gain: [0.3, 0.5], rate: [0.9, 1.05], cd: 40, tier: 'common', w: [1, 1.3, 1.5] },
  { id: 'c4_glass', ids: ['glass_tap'], scene: 4, gain: [0.15, 0.3], rate: [0.85, 1], cd: 70, tier: 'rare', w: [0.5, 1, 1] },
  { id: 'c4_step', ids: ['heavy_step'], scene: 4, gain: [0.25, 0.4], rate: [0.85, 0.95], cd: 90, tier: 'rare', nights: [2, 3], w: [0, 0.8, 1.2] },
  { id: 'c5_cloth', ids: ['cloth'], scene: 5, gain: [0.15, 0.25], rate: [0.85, 0.95], cd: 60, tier: 'common', nights: [3], w: [0, 0, 1] },
  { id: 'c5_breath', ids: ['breath_rev'], scene: 5, gain: [0.1, 0.18], rate: [0.9, 1], cd: 140, tier: 'close', nights: [3], w: [0, 0, 1] },
];
const INTERVAL = { common: [15, 40], rare: [35, 90] };
const NIGHT_PACE = { 1: 1.3, 2: 1, 3: 0.8 }; // đêm 1 thưa nhất

export class MicroDirector {
  constructor(dir) { this.dir = dir; this.rng = lcg(4242); this.recent = []; this.cdUntil = {}; this.live = 0; this.log = []; this.reset(1); }
  reset(n) {
    this.night = n; this.t = 0; this.cdUntil = {}; this.recent = []; this.cancel();
    const p = NIGHT_PACE[n] ?? 1;
    this.next = { common: 12 + this.rng() * 15 * p, rare: 30 + this.rng() * 30 * p };
  }
  cancel() { for (const s of this.sources || []) { try { s.stop(); } catch { /* đã dừng */ } } this.sources = []; this.live = 0; }
  _pick(tier, scene) {
    const n = this.night, list = [];
    let sum = 0;
    for (const e of MICRO_EVENTS) {
      const tierOk = tier === 'rare' ? e.tier === 'rare' || e.tier === 'close' : e.tier === 'common';
      if (!tierOk || (e.scene !== 'office' && e.scene !== scene)) continue;
      if (e.nights && !e.nights.includes(n)) continue;
      if ((this.cdUntil[e.id] ?? -1) > this.t) continue;
      if (this.recent.slice(-2).includes(e.id)) continue; // chống lặp: không phát lại 2 sự kiện gần nhất
      const w = (e.w[n - 1] ?? 1) * (e.tier === 'close' ? 0.5 : 1);
      if (w <= 0) continue;
      list.push([e, w]); sum += w;
    }
    let r = this.rng() * sum;
    for (const [e, w] of list) { if ((r -= w) <= 0) return e; }
    return null;
  }
  // info: { playing, mode ('room'|'rear'|'monitor'), cam (camera đang xem) }; st: trạng thái trình diễn.
  tick(dt, info, st) {
    this.t += dt;
    if (!info?.playing || st === 'IMPACT' || st === 'AFTERMATH' || st === 'PRE_SCARE' || info.suppress) return;
    const scene = info.mode === 'monitor' ? info.cam : null;
    const p = NIGHT_PACE[this.night] ?? 1;
    for (const tier of ['common', 'rare']) {
      if (this.t < this.next[tier]) continue;
      const [a, b] = INTERVAL[tier];
      this.next[tier] = this.t + (a + this.rng() * (b - a)) * p;
      if (this.rng() < 0.3 || this.live >= 2) continue; // có những quãng không có gì
      const e = this._pick(tier, scene);
      if (!e) continue;
      this.fire(e, scene);
    }
  }
  fire(e, scene) {
    const R = (r) => r[0] + this.rng() * (r[1] - r[0]);
    const k = this.recent.filter((x) => x === e.id).length; // xoay vòng biến thể
    const id = e.ids[(k + Math.floor(this.rng() * e.ids.length)) % e.ids.length];
    const pos = e.pos ? e.pos[Math.floor(this.rng() * e.pos.length)] : null;
    const opts = { route: e.scene === 'office' ? 'spatial' : 'cctv', pos, gain: R(e.gain), rate: R(e.rate) };
    this.play(id, opts);
    if (e.steps) { const extra = Math.floor(R(e.steps)); for (let i = 1; i <= extra; i++) setTimeout(() => this.play(id, { ...opts, gain: opts.gain * 0.85 }), i * (520 + this.rng() * 240)); }
    this.cdUntil[e.id] = this.t + e.cd;
    this.recent.push(e.id); if (this.recent.length > 8) this.recent.shift();
    this.log.push(`${this.t.toFixed(0)}s ${e.id}${scene != null && e.scene !== 'office' ? ' @CAM' + scene : ''}`); if (this.log.length > 5) this.log.shift();
  }
  // Phát một mẫu ngắn (buffer giải mã một lần, dùng lại). route: spatial (PannerNode) | cctv (qua bộ lọc loa) | entity.
  play(id, { route = 'entity', pos = null, gain = 0.5, rate = 1 } = {}) {
    const d = this.dir, s = d.sfx;
    if (!d.ready || !TRACKS[id]) return;
    d.buffer(id).then((buf) => {
      if (!buf || d.userPaused || d.hiddenPaused) return; // không dồn tiếng khi tab ẩn/tạm dừng
      const c = s.ctx, src = c.createBufferSource(), g = c.createGain();
      src.buffer = buf; src.playbackRate.value = rate;
      g.gain.value = gain * oneShotTrim(id);
      let out = route === 'cctv' ? d.cctvIn : route === 'spatial' ? s._panner(...(pos || BEHIND[0])) : s.bus.entity;
      src.connect(g).connect(out);
      this.live++; this.sources.push(src);
      src.onended = () => { this.live = Math.max(0, this.live - 1); this.sources = this.sources.filter((x) => x !== src); try { g.disconnect(); if (route === 'spatial') out.disconnect(); } catch { /* bỏ qua */ } };
      src.start();
    });
  }
  // Getter đồng bộ: AudioBuffer đã giải mã của `id`, hoặc null khi chưa xong / lỗi / chưa sẵn sàng.
  // Lần gọi đầu bắt đầu tải (dùng chung Promise của AudioDirector.buffer). Không tăng `live`.
  buffer(id) {
    const d = this.dir;
    if (!d.ready || !TRACKS[id]) return null;
    this._dec ??= new Map();
    if (this._dec.has(id)) return this._dec.get(id);
    this._decPend ??= new Set();
    if (!this._decPend.has(id)) { this._decPend.add(id); d.buffer(id).then((b) => { this._dec.set(id, b || null); }); }
    return null;
  }
  trim(id) { return oneShotTrim(id); }
}
// Mẫu ngắn: đo LUFS không tin cậy (< 0,4 s), nên chuẩn theo đỉnh: đỉnh -1 dBFS -> 0 dB, hạ thêm theo đỉnh thật.
function oneShotTrim(id) { const t = TRACKS[id]; return t ? dB(clamp(-6 - (t.peak ?? -6), -18, 6)) : 1; }
