// Âm thanh tổng hợp bằng WebAudio, không cần file âm thanh.
import { logoSoundSchedule } from './logo_anim.js';
// Mức gain gốc cho lớp ambience theo camera. Hạ từ 0,16 xuống 0,1 theo nguyên tắc thiết kế horror
// chung (dynamic budget: phần lớn thời gian phải đủ yên tĩnh để 1 tiếng động nhỏ cũng đáng chú ý,
// và biên độ giữa "yên tĩnh nhất" và "jumpscare" phải lớn để tạo contrast).
const AMB_LEVEL = 0.1;
export const BUSES = ['music', 'environment', 'tension', 'cctv', 'spatial', 'entity', 'ui', 'jumpscare', 'cinematic'];
// Hàm âm thanh -> bus. Mọi bus đi qua Master (out), nên thanh Âm lượng luôn có hiệu lực.
const ROUTE = {
  click: 'ui', switchCam: 'ui', pickup: 'ui', report: 'ui', error: 'ui', brainOn: 'ui', brainAlert: 'ui', win: 'ui',
  stinger: 'jumpscare', jumpscare: 'jumpscare', scream: 'jumpscare',
  smash: 'entity', lensHit: 'entity', creak: 'entity', scrape: 'entity', chairFall: 'entity', waxCrack: 'entity', canvasStretch: 'entity',
  waxStep: 'cctv', statueGlitch: 'cctv', jointClick: 'entity', thunder: 'environment',
  logoTick: 'logo', logoImpact: 'logo', logoBuzz: 'logo', logoEndHit: 'logo', // 'logo' = this.logoBus → bus ui (design 20.4)
  ghostKnock: 'entity', ghostLaugh: 'entity', // Warning_Sign: ghostBus → _panner cửa → bus entity (thanh Effects, design 21.5)
};
const GHOST_DOOR = [0, 1.0, 2.5]; // vị trí cửa sau lưng (thế giới phòng bảo vệ)

export class Sfx {
  constructor() { this.ctx = null; this.master = null; this.volume = 70; }

  init() {
    try {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume()?.catch?.(() => {}); return; }
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return;
      this.ctx = new AC();
      // Master (thanh Âm lượng) -> mọi bus. Mỗi bus một GainNode riêng (âm lượng nhạc / hiệu ứng, giảm jumpscare).
      this.out = this.ctx.createGain(); this.out.gain.value = (this.volume ?? 70) / 100; this.out.connect(this.ctx.destination);
      this.bus = {};
      for (const b of BUSES) { const g = this.ctx.createGain(); g.connect(this.out); this.bus[b] = g; }
      this.bus.jumpscare.gain.value = this.jumpscareScale ?? 1;
      this.master = this.bus.entity; // nơi mặc định của tone()/noise() (các lệnh hẹn giờ setTimeout bên trong hàm)
      this.envGain = this.ctx.createGain(); this.envGain.connect(this.bus.environment); // tiếng phòng tổng hợp, để im lặng động dìm được
      this.logoBus = this.ctx.createGain(); this.logoBus.connect(this.bus.ui); // âm logo (20.4), thay mới mỗi intro/ending
      this._noiseBuf = this._makeNoise(2);
      this._ambient();
      this._route();
    } catch (e) {
      // Lỗi âm thanh không bao giờ được làm hỏng game.
      console.warn('Audio init failed', e);
      this.ctx = null; this.master = null;
    }
  }

  // Req 19.4: âm lượng 0..100 áp lên master gain; lưu lại nếu chưa có AudioContext.
  setVolume(v) {
    this.volume = Math.max(0, Math.min(100, Number(v) || 0));
    if (!this.ctx || !this.out) return;
    try { this.out.gain.setTargetAtTime(this.volume / 100, this.ctx.currentTime, 0.02); } catch { /* bỏ qua */ }
  }

  // Giảm cường độ jumpscare (cài đặt): bus jumpscare x0,5.
  setReducedJumpscare(on, sfxVol = 1) {
    this.jumpscareScale = on ? 0.5 : 1;
    if (this.bus) this.bus.jumpscare.gain.setTargetAtTime(this.jumpscareScale * sfxVol, this.ctx.currentTime, 0.05);
  }

  // Mức lớp tiếng phòng tổng hợp (hum, rè CRT, lớp camera tổng hợp) cho im lặng động; 0..1.
  setEnvLevel(v, tau = 1) {
    if (!this.envGain || Math.abs((this._envLv ?? 1) - v) < 0.01) return;
    this._envLv = v;
    this.envGain.gain.setTargetAtTime(v, this.ctx.currentTime, tau / 3);
  }

  // Gắn mỗi hàm âm thanh vào bus của nó: lúc hàm chạy, tone()/noise() xuất ra bus đó.
  _route() {
    for (const [name, bus] of Object.entries(ROUTE)) {
      const fn = Sfx.prototype[name];
      if (!fn || Object.prototype.hasOwnProperty.call(this, name)) continue;
      this[name] = (...a) => { const prev = this._dest; this._dest = bus === 'logo' ? this.logoBus : this.bus[bus]; try { return fn.apply(this, a); } finally { this._dest = prev; } };
    }
  }

  // Bộ định vị không gian cho tiếng trong phòng bảo vệ (thế giới: camera phòng nhìn -z, sau lưng là +z).
  _panner(x, y, z, bus = 'spatial') {
    const c = this.ctx, p = c.createPanner();
    p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 0.8; p.rolloffFactor = 1.1;
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    p.connect(this.bus[bus] || this.bus.spatial);
    return p;
  }

  // Hướng nghe theo góc nhìn trong phòng (rad, giống camera.rotation.y). Gọi khi góc đổi.
  setListenerYaw(yaw) {
    if (!this.ctx || Math.abs((this._yaw ?? 99) - yaw) < 0.02) return;
    this._yaw = yaw;
    const L = this.ctx.listener, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    if (L.forwardX) { const t = this.ctx.currentTime; L.forwardX.setTargetAtTime(fx, t, 0.05); L.forwardY.setTargetAtTime(0, t, 0.05); L.forwardZ.setTargetAtTime(fz, t, 0.05); L.upY.value = 1; }
    else L.setOrientation(fx, 0, fz, 0, 1, 0);
  }

  // ---- Tiếng riêng của thực thể (tổng hợp) ----
  // Bước chân sáp nặng, khô (Roaming_Scare tiến từng bước, nghe qua CCTV).
  waxStep() { this.noise(0.16, 180, 0.32, 'lowpass'); this.noise(0.07, 1300, 0.08, 'bandpass'); }
  // Khớp ma-nơ-canh lách cách (gỗ/nhựa), lệch nhịp.
  jointClick() { this.tone(2100 + Math.random() * 500, 0.025, 'square', 0.05); this.noise(0.05, 900, 0.06, 'bandpass'); }
  // Nhiễu tín hiệu che cú đổi chỗ của tượng CAM 4 + một tiếng chân sáp nặng ở chỗ mới.
  statueGlitch() { this.noise(0.24, 2300, 0.22, 'bandpass'); this.noise(0.18, 160, 0.3, 'lowpass'); }
  // Sáp nứt khô khi tượng CAM 4 quay đầu.
  waxCrack() {
    for (let i = 0; i < 4; i++) setTimeout(() => this.noise(0.04 + Math.random() * 0.05, 2400 + Math.random() * 1800, 0.12, 'bandpass'), i * (60 + Math.random() * 90));
    this.noise(0.6, 350, 0.08, 'lowpass');
  }
  // Vải căng toạc + khung tranh rung (Painting_Woman).
  canvasStretch() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this._noiseBuf; f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.9);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    s.connect(f).connect(g).connect(this._dest || this.master); s.start(t); s.stop(t + 1.2);
    this.tone(95, 0.5, 'sawtooth', 0.06, 70); // khung gỗ rung
  }

  // Req 20: tạm dừng/tiếp tục toàn bộ âm thanh khi pause/resume.
  suspend() {
    try { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend()?.catch?.(() => {}); } catch { /* bỏ qua */ }
  }

  resume() {
    try { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume()?.catch?.(() => {}); } catch { /* bỏ qua */ }
  }

  _makeNoise(sec) {
    const n = this.ctx.sampleRate * sec, b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  _ambient() {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this._noiseBuf; src.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
    const g = c.createGain(); g.gain.value = 0.07;
    src.connect(lp).connect(g).connect(this.envGain); src.start();
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 52;
    const og = c.createGain(); og.gain.value = 0.045; o.connect(og).connect(this.envGain); o.start();
    const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 7800;
    const g2 = c.createGain(); g2.gain.value = 0.0035; o2.connect(g2).connect(this.envGain); o2.start(); // tiếng rè CRT
    // "Dissonant room tone" (nguyên tắc thiết kế horror chung: lệch nhẹ khỏi âm hài hòa để gây cảm giác
    // "không ổn" dưới ngưỡng nhận biết rõ ràng, không phải jumpscare). Thêm 1 oscillator ở quãng tritone
    // (lệch hài hòa nhất, 52Hz × 2^0.5 ≈ 73,5Hz) rất nhỏ, tần số trôi chậm theo thời gian (LFO) để không
    // bao giờ đứng yên ở 1 tần số cố định — tránh bị "học quen" như 1 nốt nhạc bình thường.
    const o3 = c.createOscillator(); o3.type = 'sine'; o3.frequency.value = 52 * Math.SQRT2;
    const lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.07; // trôi rất chậm, ~14s/chu kỳ
    const lfoGain = c.createGain(); lfoGain.gain.value = 1.2; // ±1,2 Hz quanh tritone
    lfo.connect(lfoGain).connect(o3.frequency); lfo.start();
    const g3 = c.createGain(); g3.gain.value = 0.014; // rất nhỏ, dưới ngưỡng chú ý trực tiếp
    o3.connect(g3).connect(this.envGain); o3.start();
  }

  tone(freq, dur, type = 'sine', gain = 0.2, slideTo = null) {
    if (!this.ctx) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this._dest || this.master); o.start(t); o.stop(t + dur + 0.02);
  }

  noise(dur, freq = 1200, gain = 0.25, type = 'bandpass') {
    if (!this.ctx) return;
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this._noiseBuf; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this._dest || this.master); s.start(t); s.stop(t + dur + 0.02);
  }

  click() { this.tone(1700, 0.04, 'square', 0.1); }
  switchCam() { this.noise(0.28, 1800, 0.3); this.tone(300, 0.1, 'square', 0.06); }
  pickup() { this.tone(520, 0.07, 'triangle', 0.15); }
  report() { this.tone(660, 0.1, 'square', 0.14); setTimeout(() => this.tone(990, 0.16, 'square', 0.14), 90); }
  error() { this.tone(110, 0.7, 'sawtooth', 0.28, 60); this.noise(0.5, 400, 0.25, 'lowpass'); }
  // Phase 9.2: Fly_Brain phải nghe như một bộ phận sinh học gắn vào hệ thống giám sát cũ, không phải
  // power-up thông thường. Lớp "relay điện tử" (click + tone trượt) chồng lên lớp "mô sinh học" (noise
  // lọc hẹp, tần số thấp, hơi bất thường) — giữ nguyên hành vi game (chỉ đổi âm thanh phát ra).
  brainOn() {
    this.tone(200, 0.4, 'sine', 0.15, 800); // relay điện tử (giữ nguyên, đã ổn)
    this.noise(0.5, 180, 0.05, 'lowpass'); // lớp mô sinh học: tiếng ẩm thấp, hơi bất thường
    setTimeout(() => this.tone(55, 0.3, 'sine', 0.04), 60); // mạch đập rất nhỏ, như nhịp sinh học
  }
  brainAlert() {
    this.tone(1400, 0.08, 'square', 0.14); setTimeout(() => this.tone(1400, 0.08, 'square', 0.14), 140); setTimeout(() => this.tone(1400, 0.08, 'square', 0.14), 280);
    this.noise(0.12, 900, 0.05, 'bandpass'); // "hệ thống thấy trước khi người chơi thấy": thêm 1 lớp rè bất thường ngay khi báo
  }
  stinger() { this.tone(55, 1.4, 'sawtooth', 0.22, 38); this.noise(1.0, 300, 0.3, 'lowpass'); }
  thunder() { this.noise(2.4, 130, 0.65, 'lowpass'); }
  creak() { this.tone(180, 0.5, 'sawtooth', 0.07, 90); }
  jumpscare() { this.noise(1.2, 3000, 0.7, 'highpass'); this.tone(90, 1.2, 'sawtooth', 0.5, 40); }
  // Tiếng thét chói ~1 giây cho cú lao của Roaming_Scare: nhiễu dải cao + các tone lệch nhau trượt tần số.
  scream() {
    if (!this.ctx) return;
    this.noise(1.0, 2600, 0.75, 'bandpass');
    this.noise(0.9, 5200, 0.45, 'highpass');
    this.tone(880, 1.0, 'sawtooth', 0.3, 1320);
    this.tone(1245, 0.95, 'square', 0.16, 1760);
    this.tone(1660, 0.9, 'sawtooth', 0.14, 2350);
    this.tone(70, 1.0, 'sawtooth', 0.45, 35); // nền trầm dồn dập
    setTimeout(() => { this.tone(1500, 0.5, 'sawtooth', 0.2, 900); this.noise(0.5, 3400, 0.4, 'bandpass'); }, 450);
  }
  // Tiếng xác lê trên sàn gạch trong một cú kéo dài `dur` giây: nhiễu dải trung thấp phồng lên rồi tắt
  // (vải cọ sàn), độ sáng tiếng trượt dần lên, rung nhám như da/giày miết gạch; thêm tiếng thịch trầm lúc gồng kéo.
  scrape(dur = 0.7) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this._noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
    f.frequency.setValueAtTime(320, t); f.frequency.linearRampToValueAtTime(620, t + dur);
    const g = c.createGain();
    // mức to gấp ~2,3 lần bản đầu (người chơi nghe không rõ)
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.75, t + Math.min(0.18, dur * 0.3));
    g.gain.setValueAtTime(0.65, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const grit = c.createOscillator(); grit.frequency.value = 17; // rung nhám
    const gg = c.createGain(); gg.gain.value = 0.22; grit.connect(gg).connect(g.gain);
    s.connect(f).connect(g).connect(this._dest || this.master);
    s.start(t); s.stop(t + dur + 0.05); grit.start(t); grit.stop(t + dur + 0.05);
    this.noise(0.3, 140, 0.6, 'lowpass');
  }
  // Ghế đổ: va gỗ trầm rồi nảy lại hai lần.
  chairFall() {
    this.noise(0.35, 260, 0.55, 'lowpass'); this.tone(150, 0.12, 'triangle', 0.18, 90);
    setTimeout(() => { this.noise(0.18, 420, 0.3, 'lowpass'); this.tone(210, 0.06, 'triangle', 0.1); }, 170);
    setTimeout(() => this.noise(0.1, 600, 0.15, 'bandpass'), 300);
  }
  // Tiếng kính/camera vỡ (CAM 4 bị phá).
  smash() {
    this.noise(0.08, 4200, 0.6, 'highpass');
    this.tone(2600, 0.12, 'square', 0.12, 900);
    this.noise(0.6, 6000, 0.35, 'bandpass');
    this.noise(0.35, 250, 0.4, 'lowpass');
    setTimeout(() => { this.noise(0.15, 5200, 0.2, 'highpass'); this.tone(3400, 0.06, 'triangle', 0.08); }, 120);
    setTimeout(() => this.noise(0.12, 4600, 0.15, 'highpass'), 260);
  }
  // Bàn tay ma-nơ-canh đập vào ống kính CAM 1 (Cam1_Smash): thịch trầm + nhiễu ngắn.
  lensHit() { this.tone(70, 0.25, 'sine', 0.35, 45); this.noise(0.12, 500, 0.4, 'lowpass'); }

  // ---------- Âm logo OVERTIME (design 20.4, Req 28.7, 28.11, 28.12, 28.14) ----------
  // API cho main.js (mọi hàm là no-op khi this.ctx null):
  //   sfx.logoIntroStart(handle)  gọi ngay sau mountLogo(..., { intro: true }). Tạo logoBus mới, lên lịch
  //       logoTick/logoImpact/logoBuzz bằng setTimeout theo logoSoundSchedule() (logo_anim.js).
  //       `handle`: object bất kỳ (vd. kết quả mountLogo). Mỗi timeout chỉ phát khi handle vẫn là handle
  //       hiện hành của sfx (chưa có logoIntroStart/logoEndHit/logoFade khác) và `handle.alive !== false`
  //       (nên cho alive = false hoặc getter trả false khi unmount / mode rời 'intro').
  //       Tùy chọn `handle.t0`: mốc mount theo performance.now() (ms); nếu có, lịch tính từ mốc đó.
  //   sfx.logoEndHit()            gọi cùng lúc mount logo ở Ending_Screen; tạo logoBus mới, phát cú đánh kết.
  //   sfx.logoFade(sec)           tắt dần logoBus về 0 trong `sec` giây (bỏ qua 0,3; hết intro / rời ending 1,0),
  //       hủy các timeout còn lại, ngắt logoBus đó sau khi tắt.
  // logoTick(k), logoImpact(), logoBuzz() chỉ dùng nội bộ (route 'logo' → this.logoBus → bus ui).
  _logoTimers = [];
  _logoHandle = null;

  _clearLogoTimers() { this._logoTimers.forEach((id) => clearTimeout(id)); this._logoTimers = []; }

  // Tắt dần bus logo hiện tại rồi ngắt; tạo bus mới nếu fresh. Không bật lại đuôi của lần trước.
  _retireLogoBus(sec) {
    const b = this.logoBus, c = this.ctx;
    if (!b || !c) return;
    const t = c.currentTime, s = Math.max(0.01, sec);
    try { b.gain.cancelScheduledValues(t); b.gain.setValueAtTime(b.gain.value, t); b.gain.setTargetAtTime(0, t, s / 4); b.gain.linearRampToValueAtTime(0, t + s); } catch { /* bỏ qua */ }
    setTimeout(() => { try { b.disconnect(); } catch { /* bỏ qua */ } }, (s + 0.1) * 1000);
  }

  _freshLogoBus() {
    this._clearLogoTimers();
    this._retireLogoBus(0.05);
    this.logoBus = this.ctx.createGain(); this.logoBus.connect(this.bus.ui);
  }

  logoIntroStart(handle) {
    if (!this.ctx || !this.bus) return;
    try {
      this._freshLogoBus();
      this._logoHandle = handle;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const elapsed = handle && typeof handle.t0 === 'number' ? Math.max(0, (now - handle.t0) / 1000) : 0;
      let tick = 0;
      for (const { id, t } of logoSoundSchedule()) {
        const k = id === 'logoTick' ? tick++ : 0;
        const tid = setTimeout(() => {
          if (!this.ctx || this._logoHandle !== handle || (handle && handle.alive === false)) return;
          try { if (id === 'logoTick') this.logoTick(k); else this[id](); } catch { /* bỏ qua */ }
        }, Math.max(0, t - elapsed) * 1000);
        this._logoTimers.push(tid);
      }
    } catch (e) { console.warn('logoIntroStart failed', e); }
  }

  logoFade(sec = 1.0) {
    this._clearLogoTimers();
    this._logoHandle = null;
    if (!this.ctx) return;
    this._retireLogoBus(sec);
  }

  // Tiếng tích tắc đồng hồ chấm công; chẵn/lẻ lệch tông.
  logoTick(k = 0) {
    if (!this.ctx) return;
    this.noise(0.03, 4500, 0.18, 'bandpass');
    this.tone(k % 2 ? 1900 : 2200, 0.04, 'square', 0.05);
  }

  logoImpact() {
    if (!this.ctx) return;
    this.tone(55, 1.4, 'sine', 0.7, 30);
    this.noise(0.5, 180, 0.4, 'lowpass');
  }

  // Tiếng rè đèn LED: sawtooth 100 Hz điều biên 50 Hz + noise; tổng ≤ 0,7 s.
  logoBuzz() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, base = this._dest || this.logoBus;
    const am = c.createGain(); am.gain.value = 0.5; am.connect(base);
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.type = 'square'; lfo.frequency.value = 50; lg.gain.value = 0.5;
    lfo.connect(lg).connect(am.gain); lfo.start(t); lfo.stop(t + 0.65);
    const prev = this._dest;
    this._dest = am;
    try { this.tone(100, 0.6, 'sawtooth', 0.15); } finally { this._dest = prev; }
    this.noise(0.6, 2500, 0.12, 'bandpass');
    setTimeout(() => { try { am.disconnect(); lg.disconnect(); } catch { /* bỏ qua */ } }, 900);
  }

  // Cú đánh kết ở Ending_Screen: trầm + đuôi noise ≥ 2 s + chuông lệch tông, bồi âm qua WaveShaper méo nhẹ.
  logoEndHit() {
    if (!this.ctx || !this.bus) return;
    this._freshLogoBus();
    this._logoHandle = null;
    const c = this.ctx, prev = this._dest;
    this._dest = this.logoBus;
    try {
      this.tone(45, 3.5, 'sine', 0.8, 28);
      this.noise(2.5, 120, 0.35, 'lowpass');
      this.tone(523, 3.0, 'triangle', 0.18);
      this.tone(529, 3.0, 'triangle', 0.14); // +20 cent
      const ws = c.createWaveShaper(), n = 256, curve = new Float32Array(n);
      for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(2 * x) / Math.tanh(2); }
      ws.curve = curve; ws.connect(this.logoBus);
      this._dest = ws;
      this.tone(1307, 2.0, 'sine', 0.06);
      setTimeout(() => { try { ws.disconnect(); } catch { /* bỏ qua */ } }, 2300);
    } finally { this._dest = prev; }
  }
  win() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 'triangle', 0.18), i * 150)); }

  // ---------- Lớp âm nền theo camera (New GAME Fix.md Phase 7.2) ----------
  // Mỗi camera có 1 "bản sắc" âm thanh riêng, tổng hợp bằng WebAudio (không cần file âm thanh mới).
  // Chỉ 1 lớp ambient hoạt động tại 1 thời điểm; chuyển camera thì fade-out lớp cũ, fade-in lớp mới.
  // Đây là presentation thuần (Phase 16: rendering không được tự ý tạo luật chơi) — không đổi gameplay,
  // không đụng game.js, chỉ phản ứng theo activeCam mà main.js đã có sẵn.
  _ambLayer = null; // { nodes: [...stop-ables], gain: GainNode }

  _stopAmbLayer(fadeSec = 0.6) {
    const L = this._ambLayer; this._ambLayer = null;
    if (!L || !this.ctx) return;
    const t = this.ctx.currentTime;
    try { L.gain.gain.cancelScheduledValues(t); L.gain.gain.setTargetAtTime(0.0001, t, fadeSec / 3); } catch { /* bỏ qua */ }
    setTimeout(() => { L.nodes.forEach((n) => { try { n.stop(); } catch { /* đã dừng */ } }); }, (fadeSec + 0.3) * 1000);
  }

  // cam: 1..5 hoặc null (phòng bảo vệ, không qua CCTV). silence: 0..1, giảm toàn bộ lớp nền (Phase 7.3 Dynamic Silence).
  setCameraAmbience(cam, { silence = 0 } = {}) {
    if (!this.ctx || !this.master) return;
    if (this._ambCam === cam) { this._setAmbSilence(silence); return; }
    this._ambCam = cam;
    this._stopAmbLayer();
    const c = this.ctx, nodes = [], gain = c.createGain();
    const baseLevel = 1 - Math.max(0, Math.min(1, silence));
    gain.gain.value = 0.0001; gain.connect(this.bus.cctv);
    const add = (build) => { const n = build(); nodes.push(n); };
    // mỗi hồ sơ: tiếng ồn lọc qua bandpass/lowpass + 0-2 dao động trầm, mức âm lượng riêng cho từng camera
    const profile = {
      1: () => { // CAM 1 sân ngoài: mưa (noise lowpass rộng) + sấm xa rời rạc do main.js gọi thunder() riêng
        add(() => { const s = c.createBufferSource(); s.buffer = this._noiseBuf; s.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 0.5; const g = c.createGain(); g.gain.value = 0.22; s.connect(f).connect(g).connect(gain); s.start(); return s; });
        add(() => { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 38; const g = c.createGain(); g.gain.value = 0.05; o.connect(g).connect(gain); o.start(); return o; });
      },
      2: () => { // CAM 2 hành lang tượng sáp: vọng âm trầm dài, cảm giác không gian rộng rỗng
        add(() => { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 44; const g = c.createGain(); g.gain.value = 0.06; o.connect(g).connect(gain); o.start(); return o; });
        add(() => { const s = c.createBufferSource(); s.buffer = this._noiseBuf; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180; const g = c.createGain(); g.gain.value = 0.045; s.connect(f).connect(g).connect(gain); s.start(); return s; });
      },
      3: () => { // CAM 3 tranh: gần như im lặng tuyệt đối, chỉ 1 dao động rất nhỏ tạo cảm giác "có ai đang nhìn"
        add(() => { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 60; const g = c.createGain(); g.gain.value = 0.018; o.connect(g).connect(gain); o.start(); return o; });
      },
      4: () => { // CAM 4 phòng tượng sáp lớn: cộng hưởng phòng lớn + rung nhẹ như sáp/vải cử động xa
        add(() => { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 33; const g = c.createGain(); g.gain.value = 0.07; o.connect(g).connect(gain); o.start(); return o; });
        add(() => { const s = c.createBufferSource(); s.buffer = this._noiseBuf; s.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8; const g = c.createGain(); g.gain.value = 0.035; s.connect(f).connect(g).connect(gain); s.start(); return s; });
      },
      5: () => { // CAM 5 góc trần phòng bảo vệ: cùng "bản sắc âm" với phòng bảo vệ thật (gần, không vọng âm)
        add(() => { const s = c.createBufferSource(); s.buffer = this._noiseBuf; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; const g = c.createGain(); g.gain.value = 0.05; s.connect(f).connect(g).connect(gain); s.start(); return s; });
        add(() => { const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 7800; const g2 = c.createGain(); g2.gain.value = 0.003; o2.connect(g2).connect(gain); o2.start(); return o2; }); // tiếng rè CRT, như _ambient() phòng thật
      },
      null: () => { // phòng bảo vệ thật (không qua CCTV): dùng _ambient() nền đã có, không thêm lớp riêng
      },
    };
    (profile[cam] || profile[null])();
    this._ambLayer = { nodes, gain };
    gain.gain.setTargetAtTime(AMB_LEVEL * baseLevel, c.currentTime, 0.5);
    this._ambLevel = baseLevel;
  }

  _setAmbSilence(silence) {
    if (!this._ambLayer || !this.ctx) return;
    const baseLevel = 1 - Math.max(0, Math.min(1, silence));
    if (baseLevel === this._ambLevel) return;
    this._ambLevel = baseLevel;
    this._ambLayer.gain.gain.setTargetAtTime(AMB_LEVEL * baseLevel, this.ctx.currentTime, 0.8);
  }

  // Phase 7.3 Dynamic Silence: dìm lớp âm nền xuống gần 0 ngay lập tức (im lặng đột ngột trước/trong một
  // cú sốc lớn), rồi tự phục hồi dần về mức hiện tại sau `recoverMs`. amount ∈ [0,1] (1 = im lặng hoàn toàn).
  // Chỉ ảnh hưởng lớp ambience trình diễn — không chạm game.js, không đổi luật chơi.
  duckAmbience(amount = 1, recoverMs = 2000) {
    if (!this._ambLayer || !this.ctx) return;
    const c = this.ctx, t = c.currentTime, g = this._ambLayer.gain;
    const target = AMB_LEVEL * (this._ambLevel ?? 1) * (1 - Math.max(0, Math.min(1, amount)));
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(Math.max(0.0001, target), t, 0.05);
    g.gain.setTargetAtTime(AMB_LEVEL * (this._ambLevel ?? 1), t + recoverMs / 3000, recoverMs / 3000);
  }

  // ---------- Horror event hierarchy (New GAME Fix.md Phase 11) ----------
  // Ánh xạ "mức độ sợ" (0-5, theo plan) sang hành vi âm thanh cụ thể, dùng lại các hàm sfx đã có — KHÔNG
  // thêm hiệu ứng mới, chỉ gọi đúng combo cho đúng cấp độ để các chỗ gọi trong main.js có 1 điểm chung
  // nhất quán thay vì rải lẻ tẻ. Không đổi hành vi âm thanh hiện tại của từng sự kiện cụ thể (đã verify
  // người chơi nghe quen) — chỉ thêm lớp điều phối, các lệnh gọi sfx.xxx() hiện có trong main.js vẫn chạy y
  // như trước; horrorLevel() là lối gọi THÊM, không bắt buộc thay thế cho an toàn không phá luồng cũ.
  horrorLevel(level) {
    switch (level) {
      case 0: break; // Ambient unease: không có âm riêng, dùng ambience nền (setCameraAmbience)
      case 1: this.creak(); break; // Subtle disturbance
      case 2: this.tone(240, 0.3, 'sine', 0.08, 500); break; // Entity reveal: tone nhỏ, không giật mình
      case 3: this.noise(0.4, 1400, 0.3, 'bandpass'); break; // Threat escalation
      case 4: this.jumpscare(); this.duckAmbience?.(1.0, 2200); break; // Major scripted scare
      case 5: this.stinger(); this.duckAmbience?.(1.0, 3000); break; // Ending climax
      default: break;
    }
  }

  // ---------- Rear-facing fear (New GAME Fix.md Phase 3.3) ----------
  // Âm thanh ngẫu nhiên, cosmetic thuần (RNG riêng _rearRng, KHÔNG phải RNG gameplay của game.js), khi
  // người chơi ngồi quay lưng lại ghế (mode 'room', KHÔNG quay đầu nhìn). Một số lần không phát gì —
  // không phải lúc nào cũng có tiếng, đúng yêu cầu "some events must reveal nothing". Không có hậu quả
  // gameplay nào (không trừ điểm, không spawn Anomaly) — chỉ là bầu không khí.
  _rearRngState = 1234567;
  _rearRng() { // LCG đơn giản, tách biệt hoàn toàn khỏi RNG của game.js
    this._rearRngState = (this._rearRngState * 1103515245 + 12345) & 0x7fffffff;
    return this._rearRngState / 0x7fffffff;
  }
  // Gọi định kỳ (vài giây/lần) khi player ở mode 'room'. Tự quyết có phát âm hay không, loại nào.
  maybeRearSound() {
    if (!this.ctx) return;
    const r = this._rearRng();
    if (r > 0.3) return; // phần lớn các lần: im lặng, không có gì xảy ra
    const kind = Math.floor(this._rearRng() * 4);
    const c = this.ctx, t = c.currentTime;
    // Tiếng thật trong phòng, đặt trong không gian: sau ghế, góc sau trái/phải, cạnh tranh phía sau.
    // Chỉ là không khí; không báo hiệu Anomaly nào. Âm thanh vẫn nghe được trên loa mono (không bắt buộc tai nghe).
    const spots = [[0, 1, 1.1], [-1.6, 0.4, 2.2], [1.7, 1.2, 1.9], [0.3, 1.6, 2.6]];
    const sp = spots[Math.floor(this._rearRng() * spots.length)];
    const pan = this._panner(sp[0], sp[1], sp[2]);
    const prevDest = this._dest; this._dest = pan;
    setTimeout(() => { try { pan.disconnect(); } catch { /* bỏ qua */ } }, 3000);
    try { this._rearPlay(kind, c, t); } finally { this._dest = prevDest; }
  }
  _rearPlay(kind, c, t) {
    if (kind === 0) { // creak ghế rất nhỏ, xa
      this.tone(140, 0.4, 'sawtooth', 0.025, 95);
    } else if (kind === 1) { // tiếng vải/rèm sột soạt ngắn
      this.noise(0.25, 2200, 0.035, 'bandpass');
    } else if (kind === 2) { // 1 tiếng gõ sàn gỗ cô lập, rất nhỏ
      this.noise(0.08, 600, 0.03, 'lowpass'); setTimeout(() => this.noise(0.06, 500, 0.02, 'lowpass'), 90);
    } else { // gần như hơi thở: noise rất nhỏ, tần số thấp, kéo dài rồi tắt — không tiết lộ gì
      const s = c.createBufferSource(); s.buffer = this._noiseBuf; const f = c.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 340; const g = c.createGain(); g.gain.value = 0.0001;
      s.connect(f).connect(g).connect(this._dest || this.master); s.start(t);
      g.gain.setTargetAtTime(0.022, t, 0.3); g.gain.setTargetAtTime(0.0001, t + 0.9, 0.4);
      s.stop(t + 1.6);
    }
  }

  // ---------- Warning_Sign của Ghost_Visit (design 21.5, Req 29.7–29.9, 19.11) ----------
  // API cho main.js (mọi hàm là no-op khi this.ctx null; lỗi WebAudio bị nuốt, không làm hỏng vòng lặp game):
  //   sfx.ghostSignStart(sign)    sign 'knock' | 'laugh'. Tạo ghostBus mới (GainNode gain 1) → _panner tại cửa
  //       [0, 1.0, 2.5] → bus entity (theo thanh Volume và Effects). Âm đầu phát ở 0,1 giây (lần tick đầu).
  //   sfx.ghostSignTick(dt)       gọi mỗi khung (dt giây) trong Ghost_Warning; phát tiếng gõ / chuỗi cười đúng nhịp.
  //   sfx.ghostSignStop(fade=0.2) ramp ghostBus về 0 trong `fade` giây, ngắt kết nối sau đó, xóa state.
  // Không qua MicroDirector, không tăng `live`. Math.random dùng được: đây là trình diễn, không phải Game_Logic.
  ghostBus = null;
  _ghost = null; // { sign, next, phraseIdx, bus, pan }

  ghostSignStart(sign) {
    if (!this.ctx || !this.bus) return;
    if (this._ghost) this.ghostSignStop(0.05);
    try {
      const g = this.ctx.createGain(); g.gain.value = 1;
      const pan = this._panner(...GHOST_DOOR, 'entity'); // bus entity theo thanh Effects (Req 29.9)
      g.connect(pan);
      this.ghostBus = g;
      this._ghost = { sign: sign === 'laugh' ? 'laugh' : 'knock', next: 0.1, phraseIdx: 0, bus: g, pan };
    } catch (e) { console.warn('ghostSignStart failed', e); this._ghost = null; this.ghostBus = null; }
  }

  ghostSignTick(dt) {
    const st = this._ghost;
    if (!this.ctx || !st) return;
    st.next -= Number(dt) || 0;
    if (st.next > 0) return;
    try {
      if (st.sign === 'knock') { this.ghostKnock(); st.next = 0.5 + 0.7 * Math.random(); }
      else { this.ghostLaugh(); st.next = 2.4 + 0.6 * Math.random(); }
    } catch (e) { console.warn('ghostSign failed', e); st.next = st.sign === 'knock' ? 0.8 : 2.7; }
    st.phraseIdx++;
  }

  ghostSignStop(fade = 0.2) {
    const st = this._ghost;
    this._ghost = null; this.ghostBus = null;
    if (!st || !this.ctx) return;
    const t = this.ctx.currentTime, s = Math.max(0.01, Number(fade) || 0);
    try { st.bus.gain.cancelScheduledValues(t); st.bus.gain.setValueAtTime(st.bus.gain.value, t); st.bus.gain.linearRampToValueAtTime(0, t + s); } catch { /* bỏ qua */ }
    setTimeout(() => { try { st.bus.disconnect(); st.pan.disconnect(); } catch { /* bỏ qua */ } }, (s + 0.1) * 1000);
  }

  // Knock_Sign: buffer knock_far đã giải mã (nếu có) với playbackRate 0,88–0,95; nếu chưa có thì 2 cú gõ
  // tổng hợp cách 0,11 giây (noise 15 ms qua bandpass 180 Hz + tone 90 Hz tắt dần 0,12 giây).
  ghostKnock() {
    const st = this._ghost;
    if (!this.ctx || !st) return;
    const c = this.ctx, out = st.bus, t = c.currentTime;
    let buf = null;
    try { buf = this._director?.micro?.buffer?.('knock_far') || null; } catch { buf = null; }
    if (buf) {
      const src = c.createBufferSource(), g = c.createGain();
      src.buffer = buf; src.playbackRate.value = 0.88 + 0.07 * Math.random();
      g.gain.value = 0.9 * (this._director.micro.trim?.('knock_far') ?? 1);
      src.connect(g).connect(out);
      src.onended = () => { try { g.disconnect(); } catch { /* bỏ qua */ } };
      src.start(t);
      return;
    }
    for (let i = 0; i < 2; i++) {
      const t0 = t + i * 0.11;
      const s = c.createBufferSource(), f = c.createBiquadFilter(), ng = c.createGain();
      s.buffer = this._noiseBuf; f.type = 'bandpass'; f.frequency.value = 180; f.Q.value = 1.2;
      ng.gain.setValueAtTime(0.9, t0); ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.015);
      s.connect(f).connect(ng).connect(out); s.start(t0); s.stop(t0 + 0.03);
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(90, t0);
      og.gain.setValueAtTime(0.0001, t0); og.gain.linearRampToValueAtTime(0.45, t0 + 0.003); og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      o.connect(og).connect(out); o.start(t0); o.stop(t0 + 0.14);
    }
  }

  // Laugh_Sign: một chuỗi 4–6 tiếng "ha" (bảng 21.5). Trả về độ dài chuỗi (giây).
  ghostLaugh() {
    const st = this._ghost;
    if (!this.ctx || !st) return 0;
    const c = this.ctx, out = st.bus, t0 = c.currentTime + 0.01;
    // lịch âm tiết
    const n = 4 + Math.floor(Math.random() * 3), syl = [];
    let T = 0;
    for (let i = 0; i < n; i++) {
      const d = 0.11 + 0.06 * Math.random();
      syl.push([T, d]);
      T += d + (i < n - 1 ? 0.06 + 0.03 * Math.random() : 0);
    }
    const f0 = 380 + 80 * Math.random();
    const nodes = [];
    const keep = (x) => { nodes.push(x); return x; };
    // vang: lowpass 2500 Hz → 2 delay hồi tiếp 0,13 / 0,19 s (feedback 0,35) → wet 0,35
    const dry = keep(c.createGain()); dry.gain.value = 1; dry.connect(out);
    const wet = keep(c.createGain()); wet.gain.value = 0.35; wet.connect(out);
    const lp = keep(c.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = 2500;
    for (const dt of [0.13, 0.19]) {
      const dl = keep(c.createDelay(0.5)), fb = keep(c.createGain());
      dl.delayTime.value = dt; fb.gain.value = 0.35;
      lp.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet);
    }
    // formant: 3 bandpass song song, cộng lại
    const fin = keep(c.createGain()); fin.gain.value = 1;
    const fsum = keep(c.createGain()); fsum.gain.value = 0.9;
    for (const [fq, q, gv] of [[850, 6, 1], [1250, 7, 0.6], [2900, 9, 0.25]]) {
      const bp = keep(c.createBiquadFilter()), bg = keep(c.createGain());
      bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = q; bg.gain.value = gv;
      fin.connect(bp).connect(bg).connect(fsum);
    }
    fsum.connect(dry); fsum.connect(lp);
    // nguồn: 2 sawtooth lệch ±12 cent, f0 trượt xuống ~25% qua cả chuỗi, vibrato 6 Hz ±3% (~51 cent)
    const env = keep(c.createGain()); env.gain.setValueAtTime(0.0001, t0); env.connect(fin);
    const lfo = keep(c.createOscillator()), lg = keep(c.createGain());
    lfo.type = 'sine'; lfo.frequency.value = 6; lg.gain.value = 51; lfo.connect(lg);
    const oscs = [12, -12].map((det) => {
      const o = keep(c.createOscillator());
      o.type = 'sawtooth'; o.detune.value = det;
      o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f0 * 0.75, t0 + T);
      lg.connect(o.detune); o.connect(env);
      return o;
    });
    // hơi thở: noise burst 30 ms đầu mỗi âm tiết
    const ns = keep(c.createBufferSource()), ng = keep(c.createGain());
    ns.buffer = this._noiseBuf; ns.loop = true; ng.gain.setValueAtTime(0.0001, t0);
    ns.connect(ng).connect(fin);
    // bao âm: attack 15 ms, tắt dần hàm mũ trong âm tiết
    for (const [s, d] of syl) {
      const ts = t0 + s;
      env.gain.setValueAtTime(0.0001, ts); env.gain.linearRampToValueAtTime(0.5, ts + 0.015); env.gain.exponentialRampToValueAtTime(0.0005, ts + d);
      ng.gain.setValueAtTime(0.0001, ts); ng.gain.linearRampToValueAtTime(0.3, ts + 0.004); ng.gain.exponentialRampToValueAtTime(0.0001, ts + 0.03);
    }
    const end = t0 + T + 0.05;
    for (const src of [...oscs, lfo, ns]) { src.start(t0); src.stop(end); }
    setTimeout(() => { nodes.forEach((x) => { try { x.disconnect(); } catch { /* bỏ qua */ } }); }, (T + 1.6) * 1000);
    return T;
  }
}
