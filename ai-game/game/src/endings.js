import { drawFace, drawMannequin, drawMinhBack, drawHand, rng, grain, FW, FH } from './art.js';
import { overlay } from './feeds.js';

const W = 1280, H = 720;

export const ENDINGS = {
  be1: {
    duration: 2.6, glitch: true, title: 'I caught you',
    text: 'Time is up. You did not find enough anomalies.',
  },
  be2: {
    duration: 15.5, glitch: false, title: 'BAD ENDING',
    text: 'When he opened his eyes, Minh had become a wax figure. One more statue in the museum.',
  },
  good: {
    duration: 9, glitch: false, title: 'GOOD ENDING',
    text: 'Minh gets into the taxi, a heavy bag of money in his hands. He leaves that terrible museum and never looks back.',
  },
  be3: {
    duration: 9, glitch: true, title: 'BAD ENDING 3',
    text: 'A new face for the collection.',
  },
};

// Hệ số chớp trắng: giảm một nửa khi Reduced_Flash_Mode (Req 18.6).
const flashK = (assets) => (assets && assets.reducedFlash ? 0.5 : 1);

function staticNoise(ctx, seed, n, alpha) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const g = Math.floor(r() * 255);
    ctx.fillStyle = `rgba(${g},${g},${g},${alpha})`;
    ctx.fillRect(r() * W, r() * H, 30 + r() * 120, 2 + r() * 4);
  }
}

// kind: 'be1' | 'be2' | 'be3' | 'good'; t tính bằng giây. Trả về true khi cảnh hoạt hình đã chạy xong.
export function drawEnding(ctx, kind, t, assets) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (kind === 'be1') return drawBe1(ctx, t, assets);
  else if (kind === 'be2') drawBe2(ctx, t, assets);
  else if (kind === 'be3') drawBe3(ctx, t, assets);
  else drawGood(ctx, t);
  return t >= ENDINGS[kind].duration;
}

// Phase 12.1 be1 (New GAME Fix.md): cấu trúc "look, delay, reveal" (tham khảo nguyên tắc chung về timing
// jumpscare, không chép tài sản cụ thể) — cho một khoảnh khắc trông như bình thường trước khi lộ ra vấn đề,
// thay vì glitch + mặt phình to ngay từ đầu. Vẫn giữ nguyên ENDINGS.be1.duration = 2,6s (không đổi gameplay).
// Mặt be1: ảnh be1_face.jpg cùng khung bầu dục với drawFace (rộng 1,44·size, cao 2·size), mép mờ dần vào nhiễu.
// Chưa tải xong (hoặc chạy trong test không có DOM) thì dùng mặt vẽ bằng code.
const be1Face = typeof Image !== 'undefined' ? new Image() : { complete: false };
if (typeof Image !== 'undefined') be1Face.src = import.meta.env.BASE_URL + 'assets/textures/be1_face.jpg';
function drawBe1Face(ctx, cx, cy, size) {
  ctx.save(); ctx.translate(cx, cy);
  ctx.beginPath(); ctx.ellipse(0, 0, size * 0.72, size, 0, 0, 7); ctx.clip();
  ctx.drawImage(be1Face, -size * 0.72, -size, size * 1.44, size * 2);
  ctx.scale(0.72, 1);
  const f = ctx.createRadialGradient(0, 0, size * 0.6, 0, 0, size);
  f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(1, 'rgba(0,0,0,0.95)');
  ctx.fillStyle = f; ctx.fillRect(-size, -size, size * 2, size * 2);
  ctx.restore();
}
// Video be1_face.webm (đã xóa nền, VP9 có kênh alpha, có tiếng; từ 0,5s để giữ tiếng hét; mép trên mờ dần để giấu chỗ cụt trán) thay cho ảnh mặt: phát từ 0,5s, hiện dần
// trong 0,5s ở kích thước kín màn hình; nhiễu, rung và viền đỏ giữ nguyên. Video lỗi thì quay về ảnh/mặt vẽ, 2,6s.
const BE1_VIDEO_START = 0.5, BE1_VIDEO_MAX = 11;
const be1Vid = typeof document !== 'undefined' ? document.createElement('video') : null;
let be1VidStarted = false;
if (be1Vid) {
  Object.assign(be1Vid, { preload: 'auto', playsInline: true });
  be1Vid.onerror = () => { be1Vid.failed = true; };
  // Tải trọn file (~0,8 MB) vào bộ nhớ trước để lúc phát không phải chờ mạng → tiếng không bị khựng.
  const url = import.meta.env.BASE_URL + 'assets/video/be1_face.webm';
  if (typeof fetch === 'function' && typeof URL !== 'undefined' && URL.createObjectURL) {
    fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
      .then((b) => { be1Vid.src = URL.createObjectURL(b); be1Vid.load(); })
      .catch(() => { be1Vid.src = url; });
  } else be1Vid.src = url;
}
const be1VidOk = () => be1Vid && !be1Vid.failed;
// Đỏ chớp nháy thay cho gạch nhiễu trắng: mỗi nhịp (0,1s; Reduced_Flash 0,34s → ≤ 3 lần/giây)
// lấy một độ đỏ ngẫu nhiên cố định theo nhịp; Reduced_Flash giảm một nửa độ sáng.
function redFlicker(ctx, t, amount, assets) {
  const reduced = !!(assets && assets.reducedFlash);
  const step = Math.floor(t / (reduced ? 0.34 : 0.1));
  const v = rng(step * 7 + 3)();
  const a = (v > 0.7 ? 0.45 : v * 0.25) * amount * flashK(assets);
  ctx.fillStyle = `rgba(170,0,0,${a})`; ctx.fillRect(0, 0, W, H);
}
function drawBe1(ctx, t, assets) {
  if (t < BE1_VIDEO_START) {
    if (be1VidStarted) { be1VidStarted = false; be1Vid.pause(); be1Vid.currentTime = 0; } // cảnh mới bắt đầu lại
    // "Look": màn hình gần như bình thường, chỉ tối dần — người chơi vẫn tưởng là màn hình tắt thường
    ctx.fillStyle = `rgba(10,10,10,${Math.min(1, t * 2)})`; ctx.fillRect(0, 0, W, H);
    redFlicker(ctx, t, 0.25, assets); // đỏ chớp rất nhẹ, "lời giải thích bình thường có vẻ đủ"
    return false;
  }
  if (be1VidOk() && !be1VidStarted) {
    be1VidStarted = true; be1Vid.currentTime = 0; be1Vid.muted = false;
    be1Vid.play().catch(() => { be1Vid.muted = true; be1Vid.play().catch(() => { be1Vid.failed = true; }); });
  }
  // "Delay -> Reveal": từ 0,5s, khuôn mặt xuất hiện — chứng minh lời giải thích bình thường không đủ
  const e = Math.min(1, (t - 0.5) / 0.7);
  const size = 60 + e * e * e * 430;
  const shake = Math.sin(t * 90) * 6 * e;
  if (be1VidOk() && be1Vid.readyState >= 2) {
    // hiện dần (fade in) 0,5s ở kích thước kín màn hình, không phóng to từ xa;
    // hạ video xuống 9%: mép trên (đã làm mờ dần) chìm vào bóng tối, không lộ đường cắt trán
    ctx.save();
    ctx.globalAlpha = Math.min(1, (t - BE1_VIDEO_START) / 0.5);
    ctx.drawImage(be1Vid, shake, H * 0.09, W, H);
    ctx.restore();
  } else if (be1Face.complete && be1Face.naturalWidth) drawBe1Face(ctx, W / 2 + shake, H / 2 + 30, size);
  else drawFace(ctx, W / 2 + shake, H / 2 + 30, size, t);
  const g = ctx.createRadialGradient(W / 2, H / 2, 150, W / 2, H / 2, 800);
  g.addColorStop(0, 'rgba(139,0,0,0)'); g.addColorStop(1, 'rgba(139,0,0,0.65)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  redFlicker(ctx, t, 1, assets); // đỏ chớp nháy phủ lên mặt
  if (!be1VidOk()) return t >= ENDINGS.be1.duration;
  return be1Vid.ended || t >= BE1_VIDEO_MAX;
}

function drawBe2(ctx, t, assets) {
  if (t < 5) {
    ctx.save();
    const sh = (t / 5) * 6;
    ctx.translate(Math.sin(t * 60) * sh, Math.cos(t * 47) * sh);
    ctx.scale(W / 512, H / 288);
    ctx.drawImage(assets.cam5, 0, 0);
    const e = Math.min(1, t / 4.6);
    ctx.save();
    ctx.globalAlpha = 0.35 + e * 0.65;
    drawMannequin(ctx, { x: 130 + e * 85, y: 285, s: 1.12 + e * 1.1, tall: 1.55, shade: 0.7, back: true, lh: [-13, -42], rh: [13, -42 + e * -26] });
    ctx.restore();
    drawMinhBack(ctx, t);
    ctx.restore();
    staticNoise(ctx, Math.floor(t * 20), 40 + Math.floor(t * 30), 0.2);
    const g = ctx.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 800);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${0.5 + t * 0.08})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  } else if (t < 5.6) {
    ctx.fillStyle = `rgba(255,255,255,${(1 - (t - 5) / 0.6) * flashK(assets)})`; ctx.fillRect(0, 0, W, H);
  } else if (t > 7) {
    const k = Math.min(1, (t - 7) / 1.2);
    ctx.globalAlpha = k;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0a0f0b'); g.addColorStop(1, '#161d17');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // chiếc ghế và Minh hóa sáp, mặt trống
    ctx.fillStyle = '#0c0f0d'; ctx.fillRect(500, 330, 280, 280);
    drawMannequin(ctx, { x: 640, y: 640, s: 4.2, shade: 0.12, lh: [-20, -40], rh: [20, -40] });
    ctx.fillStyle = '#2f3a52'; ctx.fillRect(640 - 12 * 4.2, 640 - 86 * 4.2, 24 * 4.2, 38 * 4.2);
    ctx.fillStyle = '#c8b46a'; ctx.fillRect(640 + 4, 640 - 78 * 4.2, 18, 12);
    grain(ctx, W, H, 12, 900, 0.1);
    ctx.globalAlpha = 1;
  }
}

// Khung tranh vàng (tâm 0,0) với nền tranh xám tối bên trong. w,h là kích thước phần tranh.
function goldFrame(ctx, w, h) {
  const b = Math.max(14, w * 0.09);
  const g = ctx.createLinearGradient(-w / 2 - b, -h / 2 - b, w / 2 + b, h / 2 + b);
  g.addColorStop(0, '#7a5a1c'); g.addColorStop(0.35, '#c9a24a'); g.addColorStop(0.6, '#8a6824'); g.addColorStop(1, '#5a3f12');
  ctx.fillStyle = g; ctx.fillRect(-w / 2 - b, -h / 2 - b, w + 2 * b, h + 2 * b);
  ctx.strokeStyle = 'rgba(40,26,6,0.8)'; ctx.lineWidth = 3;
  ctx.strokeRect(-w / 2 - b * 0.5, -h / 2 - b * 0.5, w + b, h + b);
  const inner = ctx.createRadialGradient(0, 0, 10, 0, 0, Math.max(w, h) * 0.7);
  inner.addColorStop(0, '#2a2a28'); inner.addColorStop(1, '#0b0b0a');
  ctx.fillStyle = inner; ctx.fillRect(-w / 2, -h / 2, w, h);
}

// Cánh tay xám vươn ra từ trong tranh về phía người xem. e: 0..1 độ vươn.
function grayArm(ctx, e, t) {
  const len = 40 + e * 240;
  const ang = -Math.PI / 2 + Math.sin(t * 2.2) * 0.15;
  const x1 = Math.cos(ang) * -20, y1 = 60;
  const x2 = x1 + Math.cos(ang + Math.PI) * -len * 0.15, y2 = y1 - len;
  const wdt = 18 + e * 30;
  ctx.strokeStyle = '#8e8e8a'; ctx.lineCap = 'round'; ctx.lineWidth = wdt;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.fillStyle = '#a4a4a0';
  ctx.beginPath(); ctx.ellipse(x2, y2, wdt * 0.75, wdt * 0.9, 0, 0, 7); ctx.fill();
  ctx.save(); ctx.translate(x2, y2); ctx.scale(1 + e * 2.2, 1 + e * 2.2);
  drawHand(ctx, 0, 0, -Math.PI / 2, 0.32 + Math.sin(t * 5) * 0.05, 14, '#b4b4ae');
  ctx.restore();
}

// Bức chân dung mới: Minh mặc đồ Victoria, mắt trắng dã. Vẽ trong khung 512x288 (tâm cx, cy).
function minhPortrait(ctx, cx, cy, s, t) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  goldFrame(ctx, 90, 120);
  // áo khoác Victoria tối, cổ áo cao trắng, nơ cravat
  ctx.fillStyle = '#2b2b2a';
  ctx.beginPath(); ctx.moveTo(-42, 60); ctx.lineTo(-30, 18); ctx.lineTo(30, 18); ctx.lineTo(42, 60); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1a1a19';
  ctx.beginPath(); ctx.moveTo(-14, 18); ctx.lineTo(0, 52); ctx.lineTo(14, 18); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d9d9d4';
  ctx.beginPath(); ctx.moveTo(-12, 12); ctx.lineTo(-6, 30); ctx.lineTo(0, 22); ctx.lineTo(6, 30); ctx.lineTo(12, 12); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#efefea';
  ctx.beginPath(); ctx.moveTo(-6, 24); ctx.lineTo(0, 34); ctx.lineTo(6, 24); ctx.lineTo(0, 28); ctx.closePath(); ctx.fill();
  // cổ + mặt
  ctx.fillStyle = '#a6a6a1'; ctx.fillRect(-6, 4, 12, 10);
  ctx.fillStyle = '#b8b8b3';
  ctx.beginPath(); ctx.ellipse(0, -12, 16, 21, 0, 0, 7); ctx.fill();
  // tóc chải lệch + tóc mai
  ctx.fillStyle = '#1e1e1d';
  ctx.beginPath(); ctx.ellipse(-2, -30, 18, 9, -0.15, Math.PI, 0); ctx.fill();
  ctx.fillRect(-16, -28, 4, 18); ctx.fillRect(12, -28, 4, 18);
  // mắt trắng dã, không con ngươi
  const blink = 0.85 + 0.15 * Math.sin(t * 7);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(255,255,255,0.8)'; ctx.shadowBlur = 4;
  ctx.beginPath(); ctx.ellipse(-6, -14, 4.2, 2.6 * blink, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(6, -14, 4.2, 2.6 * blink, 0, 0, 7); ctx.fill();
  ctx.shadowBlur = 0;
  // miệng thẳng, vô cảm
  ctx.strokeStyle = '#5a5a57'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(-5, -1); ctx.lineTo(5, -1); ctx.stroke();
  ctx.restore();
}

function drawBe3(ctx, t, assets) {
  if (t < 5) {
    // 0–3 s: khung tranh ở giữa, tay xám vươn ra, rung, tối dần. 3–5 s: khung phóng to lấp màn hình.
    const z = t < 3 ? 1 : 1 + Math.pow((t - 3) / 2, 2) * 4.2;
    const sh = (t < 3 ? (t / 3) * 7 : 7 + (t - 3) * 6);
    ctx.fillStyle = '#121211'; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2 + Math.sin(t * 57) * sh, H / 2 + Math.cos(t * 43) * sh);
    ctx.scale(z, z);
    goldFrame(ctx, 300, 400);
    grayArm(ctx, Math.min(1, t / 3), t);
    ctx.restore();
    const dark = t < 3 ? (t / 3) * 0.55 : 0.55;
    ctx.fillStyle = `rgba(0,0,0,${dark})`; ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, 160, W / 2, H / 2, 780);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.75)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const nk = t < 3 ? 0 : (t - 3) / 2;
    staticNoise(ctx, Math.floor(t * 24), 30 + Math.floor(nk * 320), 0.15 + nk * 0.3);
  } else if (t < 5.6) {
    ctx.fillStyle = `rgba(255,255,255,${(1 - (t - 5) / 0.6) * flashK(assets)})`; ctx.fillRect(0, 0, W, H);
  } else {
    // 5,6–9 s: khung CCTV CAM 3 xám, phòng tranh có thêm bức chân dung Minh.
    const k = Math.min(1, (t - 5.6) / 0.8);
    ctx.globalAlpha = k;
    ctx.save();
    ctx.scale(W / FW, H / FH);
    const wall = ctx.createLinearGradient(0, 0, 0, FH);
    wall.addColorStop(0, '#2a2a29'); wall.addColorStop(0.72, '#3a3a38'); wall.addColorStop(0.73, '#1c1c1b'); wall.addColorStop(1, '#141413');
    ctx.fillStyle = wall; ctx.fillRect(0, 0, FW, FH);
    // các bức tranh cũ hai bên
    ctx.save(); ctx.translate(96, 112); ctx.scale(0.55, 0.55); goldFrame(ctx, 90, 120); ctx.restore();
    ctx.save(); ctx.translate(416, 112); ctx.scale(0.55, 0.55); goldFrame(ctx, 90, 120); ctx.restore();
    minhPortrait(ctx, FW / 2, 118, 1.05, t);
    grain(ctx, FW, FH, Math.floor(t * 12), 500, 0.09);
    overlay(ctx, 3, '05:59', Math.floor(t * 2) % 2 === 0);
    ctx.restore();
    // khử màu cảnh (tông xám)
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    staticNoise(ctx, Math.floor(t * 20), 24, 0.12);
    if (t > 6.4) {
      ctx.globalAlpha = k * Math.min(1, (t - 6.4) / 0.8);
      ctx.font = 'italic 34px Georgia, serif'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, H - 110, W, 64);
      ctx.fillStyle = '#e6e6e0'; ctx.fillText(ENDINGS.be3.text, W / 2, H - 68);
      ctx.textAlign = 'start';
    }
    ctx.globalAlpha = 1;
  }
}

function drawGood(ctx, t) {
  const k = Math.min(1, t / 8);
  // bầu trời chuyển từ đêm sang bình minh
  const g = ctx.createLinearGradient(0, 0, 0, H);
  const mix = (a, b) => Math.round(a + (b - a) * k);
  g.addColorStop(0, `rgb(${mix(4, 40)},${mix(6, 50)},${mix(14, 90)})`);
  g.addColorStop(0.7, `rgb(${mix(10, 220)},${mix(14, 140)},${mix(24, 90)})`);
  g.addColorStop(1, `rgb(${mix(6, 120)},${mix(8, 70)},${mix(10, 60)})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // bảo tàng lùi dần về bên trái
  const mx = -60 - t * 24;
  ctx.fillStyle = '#05070a';
  ctx.fillRect(mx, 260, 520, 260);
  ctx.beginPath(); ctx.moveTo(mx - 20, 260); ctx.lineTo(mx + 260, 170); ctx.lineTo(mx + 540, 260); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 6; i++) ctx.fillRect(mx + 30 + i * 80, 260, 22, 260);
  // đường
  ctx.fillStyle = '#0a0b0c'; ctx.fillRect(0, 520, W, H - 520);
  ctx.fillStyle = 'rgba(200,190,140,0.5)';
  for (let x = -((t * 240) % 160); x < W; x += 160) ctx.fillRect(x, 610, 80, 8);
  // taxi chạy sang phải
  const tx = 260 + t * 90;
  ctx.fillStyle = '#d8b21a'; ctx.fillRect(tx, 470, 230, 52);
  ctx.fillRect(tx + 50, 430, 120, 44);
  ctx.fillStyle = '#1a2230'; ctx.fillRect(tx + 60, 438, 46, 32); ctx.fillRect(tx + 112, 438, 48, 32);
  ctx.fillStyle = '#e8e8e8'; ctx.fillRect(tx + 85, 418, 60, 12);
  ctx.fillStyle = '#111'; for (const wx of [40, 170]) { ctx.beginPath(); ctx.arc(tx + wx, 524, 20, 0, 7); ctx.fill(); }
  const hl = ctx.createLinearGradient(tx + 230, 0, tx + 520, 0);
  hl.addColorStop(0, 'rgba(255,240,180,0.45)'); hl.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = hl; ctx.beginPath(); ctx.moveTo(tx + 230, 495); ctx.lineTo(tx + 520, 450); ctx.lineTo(tx + 520, 560); ctx.lineTo(tx + 230, 510); ctx.fill();
  // mặt trời
  ctx.fillStyle = `rgba(255,200,120,${0.2 + k * 0.7})`;
  ctx.beginPath(); ctx.arc(1000, 520 - k * 80, 60, 0, 7); ctx.fill();
}
