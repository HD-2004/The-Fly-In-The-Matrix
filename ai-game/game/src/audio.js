// Âm thanh tổng hợp bằng WebAudio, không cần file âm thanh.
export class Sfx {
  constructor() { this.ctx = null; this.master = null; this.volume = 70; }

  init() {
    try {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume()?.catch?.(() => {}); return; }
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = (this.volume ?? 70) / 100; this.master.connect(this.ctx.destination);
      this._noiseBuf = this._makeNoise(2);
      this._ambient();
    } catch (e) {
      // Lỗi âm thanh không bao giờ được làm hỏng game.
      console.warn('Audio init failed', e);
      this.ctx = null; this.master = null;
    }
  }

  // Req 19.4: âm lượng 0..100 áp lên master gain; lưu lại nếu chưa có AudioContext.
  setVolume(v) {
    this.volume = Math.max(0, Math.min(100, Number(v) || 0));
    if (!this.ctx || !this.master) return;
    try { this.master.gain.setTargetAtTime(this.volume / 100, this.ctx.currentTime, 0.02); } catch { /* bỏ qua */ }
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
    src.connect(lp).connect(g).connect(this.master); src.start();
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 52;
    const og = c.createGain(); og.gain.value = 0.045; o.connect(og).connect(this.master); o.start();
    const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 7800;
    const g2 = c.createGain(); g2.gain.value = 0.0035; o2.connect(g2).connect(this.master); o2.start(); // tiếng rè CRT
  }

  tone(freq, dur, type = 'sine', gain = 0.2, slideTo = null) {
    if (!this.ctx) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }

  noise(dur, freq = 1200, gain = 0.25, type = 'bandpass') {
    if (!this.ctx) return;
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this._noiseBuf; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + dur + 0.02);
  }

  click() { this.tone(1700, 0.04, 'square', 0.1); }
  switchCam() { this.noise(0.28, 1800, 0.3); this.tone(300, 0.1, 'square', 0.06); }
  pickup() { this.tone(520, 0.07, 'triangle', 0.15); }
  report() { this.tone(660, 0.1, 'square', 0.14); setTimeout(() => this.tone(990, 0.16, 'square', 0.14), 90); }
  error() { this.tone(110, 0.7, 'sawtooth', 0.28, 60); this.noise(0.5, 400, 0.25, 'lowpass'); }
  brainOn() { this.tone(200, 0.4, 'sine', 0.15, 800); }
  brainAlert() { this.tone(1400, 0.08, 'square', 0.14); setTimeout(() => this.tone(1400, 0.08, 'square', 0.14), 140); setTimeout(() => this.tone(1400, 0.08, 'square', 0.14), 280); }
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
  // Tiếng kính/camera vỡ (CAM 4 bị phá).
  smash() {
    this.noise(0.08, 4200, 0.6, 'highpass');
    this.tone(2600, 0.12, 'square', 0.12, 900);
    this.noise(0.6, 6000, 0.35, 'bandpass');
    this.noise(0.35, 250, 0.4, 'lowpass');
    setTimeout(() => { this.noise(0.15, 5200, 0.2, 'highpass'); this.tone(3400, 0.06, 'triangle', 0.08); }, 120);
    setTimeout(() => this.noise(0.12, 4600, 0.15, 'highpass'), 260);
  }
  win() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 'triangle', 0.18), i * 150)); }
}
