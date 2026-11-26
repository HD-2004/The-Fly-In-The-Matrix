import { drawFace, drawMannequin, drawMinhBack, rng, grain } from './art.js';

const W = 1280, H = 720;

export const ENDINGS = {
  be1: {
    duration: 2.6, glitch: true, title: 'I caught you',
    text: 'Hết giờ. Anh chưa tìm đủ bất thường.',
  },
  be2: {
    duration: 9, glitch: false, title: 'BAD ENDING',
    text: 'Khi mở mắt ra, Minh đã trở thành một người sáp. Một bức tượng nữa trong bảo tàng.',
  },
  good: {
    duration: 9, glitch: false, title: 'GOOD ENDING',
    text: 'Minh ngồi vào taxi, túi tiền nặng trên tay. Anh rời bảo tàng đáng sợ ấy và không ngoái lại.',
  },
};

function staticNoise(ctx, seed, n, alpha) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const g = Math.floor(r() * 255);
    ctx.fillStyle = `rgba(${g},${g},${g},${alpha})`;
    ctx.fillRect(r() * W, r() * H, 30 + r() * 120, 2 + r() * 4);
  }
}

// kind: 'be1' | 'be2' | 'good'; t tính bằng giây. Trả về true khi cảnh hoạt hình đã chạy xong.
export function drawEnding(ctx, kind, t, assets) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (kind === 'be1') drawBe1(ctx, t);
  else if (kind === 'be2') drawBe2(ctx, t, assets);
  else drawGood(ctx, t);
  return t >= ENDINGS[kind].duration;
}

function drawBe1(ctx, t) {
  staticNoise(ctx, Math.floor(t * 30), 200, 0.35);
  if (t > 0.3) {
    const e = Math.min(1, (t - 0.3) / 0.9);
    const size = 60 + e * e * e * 430;
    const shake = (1 - e) * 0 + Math.sin(t * 90) * 6 * e;
    drawFace(ctx, W / 2 + shake, H / 2 + 30, size, t);
  }
  const g = ctx.createRadialGradient(W / 2, H / 2, 150, W / 2, H / 2, 800);
  g.addColorStop(0, 'rgba(139,0,0,0)'); g.addColorStop(1, 'rgba(139,0,0,0.65)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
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
    ctx.fillStyle = `rgba(255,255,255,${1 - (t - 5) / 0.6})`; ctx.fillRect(0, 0, W, H);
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
