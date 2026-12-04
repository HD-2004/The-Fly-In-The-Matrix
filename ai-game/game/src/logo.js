// Renderer logo OVERTIME (design 20.2, 20.6; Req 28.1, 28.3–28.5, 28.9, 28.10, 28.15, 21.4, 24.6).
// Canvas 2D, mọi phép vẽ trong hệ tọa độ ảnh LOGO_W × LOGO_H; logic thời gian ở logo_anim.js.
//
// API:
//   loadLogoImages(mode = 'auto')  mode 'auto' | 'full' | 'none' → Promise<{ full, nohands }> (cache; không bao giờ reject)
//   mountLogo(host, { kind, reduced, intro, onDone }) → handle { t0, alive, kind, intro, mode, setReduced(v) }
//   unmountLogo(handle)            hủy rAF, xóa canvas/text, alive = false; an toàn khi gọi nhiều lần hoặc với null
import { LOGO_W, LOGO_H, LOGO_GEOM, FINGER_AMP, logoState } from './logo_anim.js';

const LOGO_DIFF_T = 24;            // ngưỡng khác biệt màu khi tách tay
const DPR_MAX = 2;
const SCLERA_FALLBACK = 'rgb(226, 220, 204)';
const BASE = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/';
const SRC_FULL = BASE + 'assets/textures/logo_overtime.png';
const SRC_NOHANDS = BASE + 'assets/textures/logo_overtime_nohands.png';

// ---------- Tải ảnh ----------
const rawCache = {};                // src → Promise<HTMLImageElement|null>
function loadImg(src) {
  if (!rawCache[src]) {
    rawCache[src] = new Promise((resolve) => {
      if (typeof Image === 'undefined') { resolve(null); return; }
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }
  return rawCache[src];
}

let cached = null;                  // { mode, promise }
export function loadLogoImages(mode) {
  if (cached && (mode === undefined || mode === cached.mode)) return cached.promise;
  const m = mode === 'full' || mode === 'none' ? mode : 'auto';
  let promise;
  if (m === 'none') promise = Promise.resolve({ full: null, nohands: null });
  else {
    promise = Promise.all([loadImg(SRC_FULL), m === 'full' ? null : loadImg(SRC_NOHANDS)])
      .then(([full, nohands]) => ({ full: full || null, nohands: full ? nohands || null : null }))
      .catch(() => ({ full: null, nohands: null }));
  }
  cached = { mode: m, promise };
  return promise;
}

// ---------- Chuẩn bị (một lần cho mỗi cặp ảnh) ----------
const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const prepCache = new WeakMap();    // images object → prep
let warnedSize = false;

function irisPatch(img) {
  const { cx, cy, iris } = LOGO_GEOM.eye;
  const r = iris + 2, size = Math.ceil(2 * r);
  const c = makeCanvas(size, size), g = c.getContext('2d');
  g.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
  g.drawImage(img, cx - r, cy - r, size, size, 0, 0, size, size);
  // Mép mềm: alpha 1 tới 0,7r rồi giảm về 0 ở r (không có viền cứng).
  g.globalCompositeOperation = 'destination-in';
  const m = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, r);
  m.addColorStop(0, 'rgba(0,0,0,1)');
  m.addColorStop(0.7, 'rgba(0,0,0,1)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m;
  g.fillRect(0, 0, size, size);
  return c;
}

// Trung bình màu vòng bán kính iris+4 … iris+8 quanh tâm mắt (lấy từ ảnh nền đang vẽ).
function scleraColor(img) {
  const { cx, cy, iris } = LOGO_GEOM.eye;
  const R = Math.ceil(iris + 8), x0 = Math.floor(cx - R), y0 = Math.floor(cy - R), s = 2 * R + 1;
  const c = makeCanvas(s, s), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, x0, y0, s, s, 0, 0, s, s);
  const d = g.getImageData(0, 0, s, s).data;        // ném nếu canvas bị taint
  let r = 0, gg = 0, b = 0, n = 0;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dist = Math.hypot(x0 + x + 0.5 - cx, y0 + y + 0.5 - cy);
    if (dist < iris + 4 || dist > iris + 8) continue;
    const i = (y * s + x) * 4; r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++;
  }
  return n ? `rgb(${Math.round(r / n)}, ${Math.round(gg / n)}, ${Math.round(b / n)})` : SCLERA_FALLBACK;
}

// 'rgb(r, g, b)' → 'rgba(r, g, b, a)'; chuỗi khác trả lại fallback có alpha.
function withAlpha(rgb, a) {
  const m = /^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/.exec(rgb);
  return m ? `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${a})` : `rgba(226, 220, 204, ${a})`;
}

// Tách một bàn tay: mặt nạ khác biệt Full/Nohands trong hộp, giãn 1 px; chia dải ngón và cổ tay (chồng 3 px).
function cutHand(gFull, gNo, h) {
  const x0 = Math.max(0, Math.floor(h.box[0])), y0 = Math.max(0, Math.floor(h.box[1]));
  const x1 = Math.min(LOGO_W, Math.ceil(h.box[2])), y1 = Math.min(LOGO_H, Math.ceil(h.box[3]));
  const w = x1 - x0, hh = y1 - y0;
  const a = gFull.getImageData(x0, y0, w, hh), b = gNo.getImageData(x0, y0, w, hh).data;
  const da = a.data, n = w * hh;
  const m = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const k = i * 4;
    const diff = Math.max(Math.abs(da[k] - b[k]), Math.abs(da[k + 1] - b[k + 1]), Math.abs(da[k + 2] - b[k + 2]));
    if (diff > LOGO_DIFF_T) m[i] = 1;
  }
  const md = new Uint8Array(n);                       // giãn 1 px (8 lân cận)
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    let on = 0;
    for (let dy = -1; dy <= 1 && !on; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < hh && m[yy * w + xx]) { on = 1; break; }
    }
    md[y * w + x] = on;
  }
  for (let i = 0; i < n; i++) if (!md[i]) da[i * 4 + 3] = 0;
  const layer = makeCanvas(w, hh); layer.getContext('2d').putImageData(a, 0, 0);
  const fh = Math.max(1, Math.min(hh - 1, Math.round(LOGO_GEOM.fingerFrac * hh)));
  const fingerH = Math.min(hh, fh + 3);
  const finger = makeCanvas(w, fingerH); finger.getContext('2d').drawImage(layer, 0, 0, w, fingerH, 0, 0, w, fingerH);
  const wrist = makeCanvas(w, hh - fh); wrist.getContext('2d').drawImage(layer, 0, fh, w, hh - fh, 0, 0, w, hh - fh);
  return { x0, y0, y1, fh, finger, wrist, clipY: h.clipY };
}

function prepare(images) {
  if (prepCache.has(images)) return prepCache.get(images);
  const { full, nohands } = images;
  let prep;
  if (!full) prep = { mode: 'text' };
  else {
    // Ảnh nền luôn ở hệ tọa độ LOGO_W × LOGO_H (chuẩn hóa nếu file có kích thước khác).
    let base = full;
    if (full.naturalWidth !== LOGO_W || full.naturalHeight !== LOGO_H) {
      try { base = makeCanvas(LOGO_W, LOGO_H); base.getContext('2d').drawImage(full, 0, 0, LOGO_W, LOGO_H); } catch { base = full; }
    }
    prep = { mode: 'full', base, iris: null, sclera: SCLERA_FALLBACK, hands: null };
    let useNo = !!nohands;
    if (nohands && (nohands.naturalWidth !== full.naturalWidth || nohands.naturalHeight !== full.naturalHeight
        || full.naturalWidth !== LOGO_W || full.naturalHeight !== LOGO_H)) {
      if (!warnedSize) {
        warnedSize = true;
        console.warn(`logo: image sizes differ (full ${full.naturalWidth}×${full.naturalHeight}, nohands ${nohands.naturalWidth}×${nohands.naturalHeight}, expected ${LOGO_W}×${LOGO_H}); using full mode`);
      }
      useNo = false;
    }
    if (useNo && LOGO_GEOM.calibrated === true) {
      try {
        const cf = makeCanvas(LOGO_W, LOGO_H), cn = makeCanvas(LOGO_W, LOGO_H);
        const gf = cf.getContext('2d', { willReadFrequently: true }), gn = cn.getContext('2d', { willReadFrequently: true });
        gf.drawImage(full, 0, 0, LOGO_W, LOGO_H); gn.drawImage(nohands, 0, 0, LOGO_W, LOGO_H);
        const hands = LOGO_GEOM.hands.map((h) => cutHand(gf, gn, h));
        prep = { mode: 'layered', base: nohands, iris: null, sclera: SCLERA_FALLBACK, hands };
      } catch (e) {
        console.warn('logo: hand cut failed, using full mode', e);
      }
    }
    // Mắt lấy từ ảnh nền đang vẽ (Nohands ở layered, Full ở full); mắt không thuộc bàn tay nên hai ảnh giống nhau ở đó.
    try { prep.iris = irisPatch(prep.base); } catch { prep.iris = null; }
    try { prep.sclera = scleraColor(prep.base); } catch { prep.sclera = SCLERA_FALLBACK; }
  }
  prepCache.set(images, prep);
  return prep;
}

// ---------- Vẽ ----------
function drawEye(ctx, prep, eyeX) {
  if (!prep.iris || !(Math.abs(eyeX) >= 0.002)) return;      // lúc nghỉ không vẽ miếng tròng
  const { cx, cy, iris, face, range } = LOGO_GEOM.eye;
  const r = iris + 2, R = r + 3;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, face - 2, 0, Math.PI * 2); ctx.clip();
  // Lòng trắng che tròng gốc: gradient mềm (đặc tới 0,75r, mờ về 0 ở r+3) để không lộ đường nối.
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
  g.addColorStop(0, withAlpha(prep.sclera, 1));
  g.addColorStop((0.75 * r) / R, withAlpha(prep.sclera, 1));
  g.addColorStop(1, withAlpha(prep.sclera, 0));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.drawImage(prep.iris, cx + eyeX * range - r, cy - r, 2 * r, 2 * r);   // tọa độ dưới pixel, không làm tròn
  ctx.restore();
}

function drawHands(ctx, prep, hands) {
  prep.hands.forEach((h, i) => {
    const { rise, finger } = hands[i] || { rise: 1, finger: 0 };
    if (rise <= 0) return;
    const dy = (1 - rise) * (h.y1 - h.clipY + 4);
    const fOff = -finger * FINGER_AMP;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, LOGO_W, h.clipY); ctx.clip();
    if (rise < 1) ctx.drawImage(h.wrist, h.x0, h.y0 + h.fh + dy);
    ctx.drawImage(h.finger, h.x0, h.y0 + dy + fOff);
    ctx.restore();
    if (rise >= 1) {                                  // cổ tay ở đúng chỗ: vẽ không clip để giữ phần dưới clipY
      ctx.drawImage(h.wrist, h.x0, h.y0 + h.fh);
      ctx.save();                                     // dải ngón vẽ lại trên chỗ nối (chồng 3 px)
      ctx.beginPath(); ctx.rect(0, 0, LOGO_W, h.clipY); ctx.clip();
      ctx.drawImage(h.finger, h.x0, h.y0 + fOff);
      ctx.restore();
    }
  });
}

function drawLed(ctx, led) {
  if (!(led > 0)) return;
  const { cx, cy, r } = LOGO_GEOM.led;
  const R = r * 6, k = led * 0.9;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
  g.addColorStop(0, `rgba(255,30,20,${k})`);
  g.addColorStop(0.35, `rgba(255,30,20,${k * 0.45})`);
  g.addColorStop(1, 'rgba(255,30,20,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function renderFrame(st, prep, s) {
  const c = st.canvas;
  const cssW = c.clientWidth, cssH = c.clientHeight;
  if (!cssW || !cssH) return;                         // đang ẩn
  const dpr = Math.min(DPR_MAX, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
  const pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
  if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
  const ctx = st.ctx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pw, ph);
  ctx.setTransform(pw / LOGO_W, 0, 0, ph / LOGO_H, 0, 0);
  ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(prep.base, 0, 0, LOGO_W, LOGO_H);
  if (prep.mode === 'layered') drawHands(ctx, prep, s.hands);   // 'full': rise = 1, finger = 0 → không vẽ tay riêng
  drawEye(ctx, prep, s.eyeX);
  drawLed(ctx, s.led);
  c.style.opacity = String(s.alpha);                  // độ mờ toàn logo, tránh chồng lớp bán trong suốt
}

function setupView(st, prep) {
  st.prep = prep;
  st.handle.mode = prep.mode;
  if (prep.mode === 'text') {
    const d = document.createElement('div');
    d.className = 'logoText'; d.textContent = 'OVERTIME'; d.style.opacity = '0';
    st.host.appendChild(d); st.el = d;
  } else {
    const c = document.createElement('canvas');
    c.className = 'logoCanvas'; c.style.opacity = '0';
    st.host.appendChild(c); st.el = c; st.canvas = c; st.ctx = c.getContext('2d');
  }
}

// ---------- Mount / unmount ----------
export function mountLogo(host, { kind = 'menu', reduced = false, intro = false, onDone = null } = {}) {
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const handle = {
    t0: now(), alive: true, kind, intro: !!intro, mode: 'pending',
    setReduced(v) { st.reduced = !!v; },
  };
  const st = { host, handle, reduced: !!reduced, intro: !!intro, onDone, done: false, raf: 0, prep: null, el: null, canvas: null, ctx: null };
  handle._st = st;

  const frame = () => {
    st.raf = 0;
    if (!handle.alive) return;
    const t = (now() - handle.t0) / 1000;
    const s = logoState(t, { reduced: st.reduced, intro: st.intro });
    try {
      if (st.prep && st.prep.mode === 'text') st.el.style.opacity = String(s.alpha);
      else if (st.prep && st.canvas) renderFrame(st, st.prep, s);
    } catch (e) { console.warn('logo: draw failed', e); }
    if (st.intro && s.phase === 'done' && !st.done) {
      st.done = true;
      if (typeof st.onDone === 'function') { try { st.onDone(); } catch (e) { console.error(e); } }
      return;                                          // hết intro: dừng vòng lặp
    }
    if (handle.alive) st.raf = requestAnimationFrame(frame);
  };

  loadLogoImages().then((images) => {
    if (!handle.alive) return;
    let prep;
    try { prep = prepare(images || { full: null, nohands: null }); } catch (e) { console.warn('logo: prepare failed', e); prep = { mode: 'text' }; }
    setupView(st, prep);
  });
  st.raf = requestAnimationFrame(frame);
  return handle;
}

export function unmountLogo(handle) {
  if (!handle || !handle._st) return;
  const st = handle._st;
  handle.alive = false;
  if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; }
  if (st.el && st.el.parentNode) st.el.parentNode.removeChild(st.el);
  st.el = null; st.canvas = null; st.ctx = null;
}
