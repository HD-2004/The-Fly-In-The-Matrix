import { FW, FH, drawMannequin, drawHand, drawMinhBack, CAM2_DOOR, CAM3_EYES, CAM4_STATUES, rng } from './art.js';

const NAMES = {
  1: 'CAM 01 - OUTDOOR',
  2: 'CAM 2 - HALLWAY',
  3: 'CAM 3 - GALLERY',
  4: 'CAM 4 - WAX ROOM',
  5: 'CAM 5 - GUARD ROOM',
};
// mode = Cam1_Mode ('original' | 'hidden'); chỉ ảnh hưởng ô CAM 1 (Req 4.6, 4.7, 26).
const HIDDEN_NAME = 'CAM 1.1 - HIDDEN';
export const camName = (c, mode = 'original') => (c === 1 && mode === 'hidden' ? HIDDEN_NAME : NAMES[c]);
// Nhãn No_Signal: "CAM N  NO SIGNAL" (hai dấu cách); ô CAM 1 là "CAM 1" hoặc "CAM 1.1" theo mode.
export const noSignalLabel = (c, mode = 'original') => `${c === 1 ? (mode === 'hidden' ? 'CAM 1.1' : 'CAM 1') : `CAM ${c}`}  NO SIGNAL`;

const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

// Vẽ một khung hình camera. v = mức hiện rõ của hiện tượng lạ (0 nếu không có).
export function drawFeed(ctx, cam, bg, t, v, mx, my, active, clockStr, isRec, night, mode = 'original') {
  ctx.save();
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, FW, FH);
  if (!active) {
    drawNoSignal(ctx, cam, t, mode);
    ctx.restore();
    return;
  }
  // rung nhẹ + parallax theo chuột
  const shake = cam === 1 ? 2.4 : 0.8;
  ctx.translate(Math.sin(t * 31) * shake * 0.4 + mx * 3, Math.cos(t * 23) * shake * 0.3 + my * 2);
  ctx.drawImage(bg, -6, -6, FW + 12, FH + 12);
  ({ 1: dyn1, 2: dyn2, 3: dyn3, 4: dyn4, 5: dyn5 })[cam](ctx, t, v, night);
  ctx.restore();
  overlay(ctx, cam, clockStr, isRec, mode);
}

export function overlay(ctx, cam, clockStr, isRec, mode = 'original') {
  ctx.font = 'bold 15px "Courier New", monospace';
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(8, 8, 214, 22); ctx.fillRect(FW - 104, 8, 96, 22);
  ctx.fillStyle = '#d4e4d4'; ctx.fillText(camName(cam, mode), 12, 24);
  ctx.fillText(clockStr, FW - 98, 24);
  if (isRec) {
    ctx.fillStyle = '#e01616'; ctx.beginPath(); ctx.arc(FW - 124, 19, 6, 0, 7); ctx.fill();
    ctx.fillStyle = '#e8c8c8'; ctx.font = '12px monospace'; ctx.fillText('REC', FW - 172, 24);
  }
}

export function drawNoSignal(ctx, cam, t, mode = 'original') {
  const r = rng(Math.floor(t * 20) + cam);
  for (let i = 0; i < 260; i++) {
    const g = Math.floor(r() * 120);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(r() * FW, r() * FH, 20 + r() * 60, 2 + r() * 3);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, FH / 2 - 26, FW, 52);
  ctx.fillStyle = '#c9d4c8'; ctx.font = 'bold 22px "Courier New", monospace'; ctx.textAlign = 'center';
  ctx.fillText(noSignalLabel(cam, mode), FW / 2, FH / 2 + 7);
  ctx.textAlign = 'left';
}

// ---------- CAM 1: cổng vào ----------
function dyn1(ctx, t, v) {
  // đèn tuýp nhấp nháy
  const f = Math.sin(t * 37) * Math.sin(t * 11.3) > 0.55 ? 0.25 : 1;
  const g = ctx.createRadialGradient(256, 0, 0, 256, 0, 230);
  g.addColorStop(0, `rgba(190,210,190,${0.34 * f})`); g.addColorStop(1, 'rgba(190,210,190,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, FW, FH);
  ctx.fillStyle = `rgba(230,240,230,${0.9 * f})`; ctx.fillRect(210, 0, 92, 5);
  // cánh tay ma-nơ-canh thò ra từ bụi cây bên phải
  if (v > 0) {
    const e = ease(v);
    const p0 = [418, 142], elbow = [418 - 44 * e, 142 + 10 * e], wrist = [elbow[0] - 40 * e, elbow[1] + 16 * e];
    ctx.strokeStyle = '#d8d6cf'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(...p0); ctx.lineTo(...elbow); ctx.lineTo(...wrist); ctx.stroke();
    ctx.fillStyle = '#6a685f'; ctx.beginPath(); ctx.arc(elbow[0], elbow[1], 4, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(wrist[0], wrist[1], 3.5, 0, 7); ctx.fill();
    drawHand(ctx, wrist[0], wrist[1], Math.PI * 0.82, Math.max(0.2, e * 1.6), 15);
  }
  // bụi cây đung đưa
  const bushes = [[40, 146, 46], [100, 154, 38], [420, 146, 50], [472, 152, 40], [250, 128, 30]];
  bushes.forEach(([x, y, r], i) => {
    const sway = Math.sin(t * 2.2 + i * 1.7) * (4 + Math.sin(t * 0.7 + i) * 2);
    ctx.fillStyle = i % 2 ? '#050a06' : '#070d08';
    ctx.beginPath(); ctx.ellipse(x + sway, y, r, r * 0.62, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + sway * 1.6, y - r * 0.4, r * 0.7, r * 0.5, 0, 0, 7); ctx.fill();
  });
  // mưa
  ctx.strokeStyle = 'rgba(180,200,220,0.2)'; ctx.lineWidth = 1;
  for (let i = 0; i < 46; i++) {
    const x = (i * 53 + t * 60) % FW, y = (i * 97 + t * 420) % (FH - 100);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 12); ctx.stroke();
  }
}

// ---------- CAM 2: hành lang ----------
function dyn2(ctx, t, v) {
  const [dx, dy] = CAM2_DOOR;
  if (v > 0) {
    const e = ease(v);
    const hx = dx - 6 + 17 * e, hy = dy + 2;
    ctx.fillStyle = '#d4d2c9';
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(-0.15 * e + Math.sin(t * 9) * 0.02);
    ctx.beginPath(); ctx.ellipse(0, 0, 6.5, 9, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(40,38,34,0.6)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, 9); ctx.stroke();
    ctx.restore();
  }
  // đèn hành lang chập chờn
  const f = 0.88 + Math.sin(t * 17) * 0.06;
  ctx.fillStyle = `rgba(0,0,0,${1 - f})`; ctx.fillRect(0, 0, FW, FH);
}

// ---------- CAM 3: phòng tranh ----------
function dyn3(ctx, t, v) {
  const { x, y, gap } = CAM3_EYES;
  // mắt trong tranh: chuyển động nhẹ khi có hiện tượng lạ
  for (const sx of [-1, 1]) {
    const ex = x + sx * gap / 2;
    ctx.fillStyle = '#c8c0a4'; ctx.beginPath(); ctx.ellipse(ex, y, 5.2, 3.2, 0, 0, 7); ctx.fill();
    const look = v > 0 ? Math.sin(t * 2.4) * 3.2 * v + 2 * v : 0;
    ctx.fillStyle = '#0a0806'; ctx.beginPath(); ctx.arc(ex + look, y, 2.1, 0, 7); ctx.fill();
  }
  // bóng cây ngoài cửa sổ
  ctx.save(); ctx.beginPath(); ctx.rect(426, 50, 68, 118); ctx.clip();
  ctx.strokeStyle = '#050607'; ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const sway = Math.sin(t * 1.4 + i) * 6;
    ctx.beginPath(); ctx.moveTo(500, 60 + i * 28); ctx.quadraticCurveTo(470 + sway, 70 + i * 26, 430 + sway * 1.4, 56 + i * 30); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#080808'; ctx.fillRect(458, 50, 4, 118); ctx.fillRect(426, 106, 68, 4);
}

// ---------- CAM 4: phòng hình sáp ----------
function dyn4(ctx, t, v) {
  CAM4_STATUES.forEach((st, i) => {
    if (!st.axe) { drawMannequin(ctx, { ...st }); return; }
    // tượng cầm rìu ở góc tối: một tay -> hai tay giơ cao bổ xuống
    const e = ease(v);
    const rh = [lerp(18, 6, e), lerp(-44, -112, e)];
    const lh = [lerp(-15, 10, e), lerp(-46, -92, e)];
    drawMannequin(ctx, { x: st.x, y: st.y, s: st.s, shade: st.shade, lh, rh });
    const s = st.s;
    const hx = st.x + rh[0] * s, hy = st.y + rh[1] * s;
    const ang = lerp(-0.12, 0.7, e); // độ nghiêng cán rìu
    const len = 46 * s;
    const ux = Math.sin(ang), uy = -Math.cos(ang);
    const tx = hx + ux * len, ty = hy + uy * len;
    ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 3.2 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx - ux * 8 * s, hy - uy * 8 * s); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.fillStyle = '#8c9296';
    ctx.save(); ctx.translate(tx, ty); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(0, -3 * s); ctx.lineTo(14 * s, -9 * s); ctx.lineTo(14 * s, 8 * s); ctx.lineTo(0, 4 * s); ctx.closePath(); ctx.fill();
    ctx.restore();
    // góc tối
    const g = ctx.createRadialGradient(st.x, st.y - 50 * s, 10, st.x, st.y - 50 * s, 120);
    g.addColorStop(0, 'rgba(0,0,0,0.0)'); g.addColorStop(1, 'rgba(0,0,0,0.0)');
  });
  const dark = ctx.createLinearGradient(0, 0, 150, 0);
  dark.addColorStop(0, 'rgba(0,0,0,0.5)'); dark.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = dark; ctx.fillRect(0, 0, 150, FH);
}

// ---------- CAM 5: phòng bảo vệ ----------
function dyn5(ctx, t, v) {
  if (v > 0) {
    // tượng sáp cao ngoằng, lưng quay về phía Minh, đứng trong góc tối sau ghế
    ctx.globalAlpha = Math.min(1, v * 1.2);
    drawMannequin(ctx, { x: 130, y: 280, s: 1.12, tall: 1.55, shade: 0.7, back: true, lh: [-13, -42], rh: [13, -42] });
    ctx.globalAlpha = 1;
  }
  drawMinhBack(ctx, t);
}

