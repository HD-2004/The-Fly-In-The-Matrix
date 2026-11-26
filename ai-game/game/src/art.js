// Toàn bộ ảnh tĩnh được vẽ bằng Canvas 2D. Mỗi ảnh có thể bị thay bằng file PNG cùng tên
// trong public/assets (xem public/assets/README.md).

export const FW = 512; // kích thước feed camera
export const FH = 288;

export function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function grain(ctx, w, h, seed, n, alpha = 0.08) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${r() * alpha})`;
    ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}

export function stains(ctx, w, h, seed, n, color = '0,0,0', alpha = 0.18) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = 20 + r() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(${color},${alpha * r()})`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

export function vignette(ctx, w, h, a = 0.7) {
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function lerp(a, b, t) { return a + (b - a) * t; }

// ---------- Ma-nơ-canh / tượng sáp ----------
function limb(ctx, x1, y1, x2, y2, bend, w, color) {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1;
  const l = Math.hypot(dx, dy) || 1;
  const ex = mx - (dy / l) * bend, ey = my + (dx / l) * bend;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = color; ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.fillStyle = 'rgba(60,58,52,0.9)';
  for (const [px, py] of [[ex, ey], [x2, y2]]) { ctx.beginPath(); ctx.arc(px, py, w * 0.42, 0, 7); ctx.fill(); }
}

export function shadeColor(shade) {
  const k = 1 - shade;
  return `rgb(${Math.round(207 * k)},${Math.round(205 * k)},${Math.round(196 * k)})`;
}

// o: {x, y(chân), s, tall, lh, rh (tọa độ tay, đơn vị lưu ý: -86 là vai), tilt, shade}
export function drawMannequin(ctx, o) {
  const { x, y, s = 1, tall = 1, lh = [-15, -46], rh = [15, -46], tilt = 0, shade = 0, back = false } = o;
  const sx = s, sy = s * tall;
  const P = (px, py) => [x + px * sx, y + py * sy];
  const col = shadeColor(shade);
  const w = Math.max(2, 5 * s);
  // chân
  limb(ctx, ...P(-5, -50), ...P(-7, 0), 0, w, col);
  limb(ctx, ...P(5, -50), ...P(7, 0), 0, w, col);
  // thân
  ctx.fillStyle = col;
  ctx.beginPath();
  const [a0, a1] = P(-12, -86), [b0, b1] = P(12, -86), [c0, c1] = P(8, -48), [d0, d1] = P(-8, -48);
  ctx.moveTo(a0, a1); ctx.lineTo(b0, b1); ctx.lineTo(c0, c1); ctx.lineTo(d0, d1); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,38,34,0.7)'; ctx.lineWidth = 1; ctx.stroke();
  // cổ + đầu
  limb(ctx, ...P(0, -86), ...P(0, -92), 0, w * 0.8, col);
  ctx.save();
  const [hx, hy] = P(0, -100);
  ctx.translate(hx, hy); ctx.rotate(tilt);
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.ellipse(0, 0, 7 * sx, 9.5 * sy, 0, 0, 7); ctx.fill();
  if (!back) {
    ctx.strokeStyle = 'rgba(40,38,34,0.5)'; ctx.lineWidth = Math.max(1, s * 0.8);
    ctx.beginPath(); ctx.moveTo(0, -9 * sy); ctx.lineTo(0, 9 * sy); ctx.stroke();
  }
  ctx.restore();
  // tay
  limb(ctx, ...P(-12, -83), ...P(lh[0], lh[1]), 4 * s, w, col);
  limb(ctx, ...P(12, -83), ...P(rh[0], rh[1]), -4 * s, w, col);
}

// Bàn tay ma-nơ-canh với 5 ngón cứng đờ. ang: hướng cổ tay -> đầu ngón (rad)
export function drawHand(ctx, x, y, ang, spread, len = 14, color = '#d8d6cf') {
  ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    const a = ang + i * 0.28 * spread;
    const l = len * (1 - Math.abs(i) * 0.1);
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill();
}

// ---------- Phòng bảo vệ (nhìn trực diện) ----------
export function makeRoomWall() {
  const w = 2000, h = 720;
  const c = mkCanvas(w, h), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#0d1410'); g.addColorStop(0.55, '#1c2a21'); g.addColorStop(0.72, '#101712'); g.addColorStop(1, '#070807');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  for (let x = 0; x < w; x += 250) ctx.fillRect(x, 0, 3, 520);
  ctx.fillStyle = '#0b100c'; ctx.fillRect(0, 520, w, 12); // chân tường
  ctx.fillStyle = 'rgba(46,64,51,0.35)'; ctx.fillRect(0, 380, w, 4);
  let l = ctx.createRadialGradient(900, 30, 0, 900, 30, 520);
  l.addColorStop(0, 'rgba(150,170,150,0.22)'); l.addColorStop(1, 'rgba(150,170,150,0)');
  ctx.fillStyle = l; ctx.fillRect(0, 0, w, h);
  l = ctx.createRadialGradient(1750, 40, 0, 1750, 40, 300);
  l.addColorStop(0, 'rgba(139,0,0,0.28)'); l.addColorStop(1, 'rgba(139,0,0,0)');
  ctx.fillStyle = l; ctx.fillRect(0, 0, w, h);
  stains(ctx, w, h, 11, 40, '0,0,0', 0.3);
  grain(ctx, w, h, 12, 2500, 0.07);
  return c;
}

export function makePaintingSmall() {
  const c = mkCanvas(240, 320), ctx = c.getContext('2d');
  ctx.fillStyle = '#2a1b10'; ctx.fillRect(0, 0, 240, 320);
  ctx.strokeStyle = '#4a3320'; ctx.lineWidth = 4; ctx.strokeRect(6, 6, 228, 308);
  const g = ctx.createLinearGradient(0, 14, 0, 306);
  g.addColorStop(0, '#6d6a58'); g.addColorStop(1, '#2e2c24');
  ctx.fillStyle = g; ctx.fillRect(16, 16, 208, 288);
  ctx.fillStyle = '#3d3b30'; ctx.fillRect(16, 200, 208, 104); // bậc thềm
  for (let i = 0; i < 6; i++) {
    const x = 36 + i * 33;
    drawMannequin(ctx, { x, y: 290, s: 0.55, shade: 0.55 });
    ctx.fillStyle = '#0a0a0a'; ctx.beginPath(); ctx.ellipse(x, 290 - 100 * 0.55, 5, 6, 0, 0, 7); ctx.fill();
  }
  grain(ctx, 240, 320, 21, 500, 0.12);
  return c;
}

export function makePaintingZoom() {
  const w = 700, h = 460;
  const c = mkCanvas(w, h), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#8a8466'); g.addColorStop(1, '#3b3727');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // mặt tiền bảo tàng
  ctx.fillStyle = '#5f5a46'; ctx.fillRect(0, 0, w, 210);
  ctx.fillStyle = '#4a4636';
  for (let i = 0; i < 6; i++) ctx.fillRect(40 + i * 118, 20, 34, 190);
  ctx.fillStyle = '#3b3727'; ctx.fillRect(0, 210, w, 250);
  ctx.fillStyle = '#2d2a1f'; ctx.fillRect(0, 210, w, 8);
  for (let i = 0; i < 6; i++) {
    const x = 70 + i * 112;
    drawMannequin(ctx, { x, y: 430, s: 2.2, shade: 0.35 });
    // mặt bị bôi đen
    ctx.fillStyle = '#050505';
    ctx.beginPath(); ctx.ellipse(x, 430 - 100 * 2.2, 17, 22, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#3a4a6a'; ctx.fillRect(x - 24, 430 - 86 * 2.2, 48, 38 * 2.2); // đồng phục
    ctx.fillStyle = '#c8b46a'; ctx.fillRect(x - 3, 430 - 80 * 2.2, 6, 6); // huy hiệu
  }
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, w, 14);
  stains(ctx, w, h, 33, 14, '40,20,0', 0.35);
  grain(ctx, w, h, 34, 1600, 0.15);
  vignette(ctx, w, h, 0.75);
  return c;
}

export function makeBoardSmall() {
  const c = mkCanvas(260, 190), ctx = c.getContext('2d');
  ctx.fillStyle = '#1b130c'; ctx.fillRect(0, 0, 260, 190);
  ctx.fillStyle = '#6b4a2e'; ctx.fillRect(8, 8, 244, 174);
  const r = rng(5);
  for (let i = 0; i < 7; i++) {
    const x = 18 + (i % 4) * 58 + r() * 8, y = 18 + Math.floor(i / 4) * 80 + r() * 10;
    ctx.save(); ctx.translate(x, y); ctx.rotate((r() - 0.5) * 0.2);
    ctx.fillStyle = i === 2 ? '#c9b6b0' : '#d8d2bd'; ctx.fillRect(0, 0, 50, 68);
    ctx.fillStyle = 'rgba(30,30,30,0.6)';
    for (let l = 0; l < 7; l++) ctx.fillRect(5, 8 + l * 8, 40 - r() * 14, 2);
    ctx.fillStyle = '#b00'; ctx.beginPath(); ctx.arc(25, 3, 3.5, 0, 7); ctx.fill();
    ctx.restore();
  }
  grain(ctx, 260, 190, 6, 300, 0.1);
  return c;
}

export function makeDesk() {
  const w = 1500, h = 330;
  const c = mkCanvas(w, h), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2a2018'); g.addColorStop(0.35, '#17110c'); g.addColorStop(1, '#060504');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#3a2d20'; ctx.fillRect(0, 0, w, 10); // mép bàn
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  for (let x = 0; x < w; x += 140) ctx.fillRect(x, 10, 2, 320);
  stains(ctx, w, h, 41, 20, '0,0,0', 0.3);
  grain(ctx, w, h, 42, 1500, 0.09);
  return c;
}

export function makeConsole() {
  const w = 760, h = 300;
  const c = mkCanvas(w, h), ctx = c.getContext('2d');
  ctx.fillStyle = '#0d0f0d'; ctx.fillRect(0, 40, w, 260);
  ctx.fillStyle = '#1a1d1a'; ctx.fillRect(0, 40, w, 6);
  const names = ['CAM 1', 'CAM 2', 'CAM 3', 'CAM 4', 'CAM 5'];
  for (let i = 0; i < 5; i++) {
    const x = 18 + i * 148, y = 74, mw = 134, mh = 100;
    ctx.fillStyle = '#050605'; ctx.fillRect(x - 6, y - 6, mw + 12, mh + 12);
    const g = ctx.createLinearGradient(x, y, x, y + mh);
    g.addColorStop(0, '#25382b'); g.addColorStop(1, '#0f1a13');
    ctx.fillStyle = g; ctx.fillRect(x, y, mw, mh);
    const r = rng(100 + i);
    for (let n = 0; n < 40; n++) { ctx.fillStyle = `rgba(200,230,200,${r() * 0.18})`; ctx.fillRect(x + r() * mw, y + r() * mh, 6 + r() * 20, 1); }
    ctx.fillStyle = '#7f927f'; ctx.font = '11px monospace'; ctx.fillText(names[i], x + 6, y + 14);
    // nút đỏ phía trên mỗi màn hình
    ctx.fillStyle = '#3a0505'; ctx.beginPath(); ctx.arc(x + mw / 2, 52, 9, 0, 7); ctx.fill();
    ctx.fillStyle = '#a01010'; ctx.beginPath(); ctx.arc(x + mw / 2, 52, 5, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#141714'; ctx.fillRect(0, 200, w, 100);
  for (let i = 0; i < 24; i++) { ctx.fillStyle = '#242a25'; ctx.fillRect(40 + i * 28, 220, 20, 14); ctx.fillRect(40 + i * 28, 244, 20, 14); }
  grain(ctx, w, h, 51, 500, 0.08);
  return c;
}

export function makeNotebookSmall() {
  const c = mkCanvas(210, 130), ctx = c.getContext('2d');
  ctx.save(); ctx.translate(105, 70); ctx.rotate(-0.08);
  ctx.fillStyle = '#16100b'; ctx.fillRect(-100, -52, 200, 104);
  ctx.fillStyle = '#d3cab0'; ctx.fillRect(-96, -48, 94, 96); ctx.fillStyle = '#c9bfa3'; ctx.fillRect(2, -48, 94, 96);
  ctx.fillStyle = 'rgba(30,20,10,0.55)';
  const r = rng(77);
  for (let l = 0; l < 9; l++) { ctx.fillRect(-88, -38 + l * 9, 70 - r() * 30, 2); ctx.fillRect(10, -38 + l * 9, 70 - r() * 40, 2); }
  ctx.fillStyle = '#8b0000'; ctx.fillRect(14, 30, 36, 3);
  ctx.restore();
  ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(170, 20); ctx.lineTo(196, 100); ctx.stroke();
  return c;
}

// ---------- Phía sau lưng ghế ----------
export function makeRearWall() {
  const w = 2000, h = 720;
  const c = mkCanvas(w, h), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#080c09'); g.addColorStop(0.6, '#121b15'); g.addColorStop(1, '#050605');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // cửa thoát hiểm
  ctx.fillStyle = '#050605'; ctx.fillRect(880, 150, 240, 390);
  ctx.strokeStyle = '#2e4033'; ctx.lineWidth = 6; ctx.strokeRect(880, 150, 240, 390);
  ctx.fillStyle = '#1a3d22'; ctx.fillRect(960, 110, 80, 28);
  ctx.fillStyle = '#7dff9a'; ctx.font = 'bold 18px monospace'; ctx.fillText('EXIT', 975, 131);
  // kệ
  ctx.fillStyle = '#1b130c'; ctx.fillRect(1300, 250, 420, 10); ctx.fillRect(1300, 360, 420, 10);
  const r = rng(61);
  for (let i = 0; i < 9; i++) { ctx.fillStyle = `rgb(${40 + r() * 30},${30 + r() * 20},20)`; ctx.fillRect(1310 + i * 45, 205 + r() * 20, 36, 45); }
  for (let i = 0; i < 7; i++) { ctx.fillStyle = `rgb(${50 + r() * 30},${44 + r() * 20},30)`; ctx.fillRect(1315 + i * 55, 318, 44, 42); }
  // móc áo + đồng phục
  ctx.fillStyle = '#2f3a52'; ctx.fillRect(450, 190, 90, 200); ctx.fillStyle = '#111'; ctx.fillRect(488, 160, 14, 30);
  // đồng hồ treo tường đã dừng
  ctx.fillStyle = '#c9c2a8'; ctx.beginPath(); ctx.arc(250, 220, 52, 0, 7); ctx.fill();
  ctx.strokeStyle = '#111'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(250, 220); ctx.lineTo(250, 185); ctx.moveTo(250, 220); ctx.lineTo(276, 232); ctx.stroke();
  ctx.fillStyle = '#080a08'; ctx.fillRect(0, 520, w, 200);
  stains(ctx, w, h, 62, 30, '0,0,0', 0.3);
  grain(ctx, w, h, 63, 2000, 0.07);
  return c;
}

export function makeRearStatue() {
  const c = mkCanvas(260, 600), ctx = c.getContext('2d');
  drawMannequin(ctx, { x: 130, y: 590, s: 2.6, tall: 1.5, shade: 0.72, back: true, lh: [-15, -40], rh: [15, -40] });
  return c;
}

export function makeMonitorBack() {
  const w = 1280, h = 720;
  const c = mkCanvas(w, h), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#0d0f0d'); g.addColorStop(1, '#050605');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // khung màn hình chính
  ctx.fillStyle = '#1a1d1a'; ctx.fillRect(220, 6, 840, 480);
  ctx.fillStyle = '#050505'; ctx.fillRect(236, 20, 808, 452);
  // dải điều khiển dưới
  ctx.fillStyle = '#101310'; ctx.fillRect(0, 520, w, 200);
  ctx.fillStyle = '#1d211d'; ctx.fillRect(0, 520, w, 4);
  const r = rng(9);
  for (let i = 0; i < 40; i++) { ctx.fillStyle = r() > 0.8 ? '#4a0a0a' : '#1c211d'; ctx.fillRect(r() * w, 20 + r() * 480, 6, 6); }
  stains(ctx, w, h, 8, 20, '0,0,0', 0.3);
  grain(ctx, w, h, 10, 2000, 0.06);
  return c;
}

// ---------- Nền tĩnh của 5 camera (512x288) ----------
export function makeCamBg(cam) {
  const c = mkCanvas(FW, FH), ctx = c.getContext('2d');
  ({ 1: bg1, 2: bg2, 3: bg3, 4: bg4, 5: bg5 })[cam](ctx);
  grain(ctx, FW, FH, 200 + cam, 700, 0.1);
  return c;
}

function bg1(ctx) { // cổng vào, góc cao
  let g = ctx.createLinearGradient(0, 0, 0, 150);
  g.addColorStop(0, '#04070a'); g.addColorStop(1, '#0c1217');
  ctx.fillStyle = g; ctx.fillRect(0, 0, FW, FH);
  ctx.fillStyle = '#05080a'; ctx.fillRect(0, 118, FW, 22); // hàng rào xa
  for (let x = 0; x < FW; x += 14) ctx.fillRect(x, 106, 3, 34);
  // khung cửa
  ctx.fillStyle = '#1c2a21'; ctx.fillRect(170, 70, 172, 140);
  g = ctx.createLinearGradient(0, 78, 0, 210);
  g.addColorStop(0, '#18261c'); g.addColorStop(1, '#2c4435');
  ctx.fillStyle = g; ctx.fillRect(182, 82, 148, 128);
  ctx.fillStyle = '#0a0f0b'; ctx.fillRect(254, 82, 4, 128);
  ctx.fillStyle = '#6b7f6c'; ctx.fillRect(246, 150, 3, 20); ctx.fillRect(263, 150, 3, 20);
  // sàn sảnh, đường chạy về điểm tụ
  g = ctx.createLinearGradient(0, 210, 0, FH);
  g.addColorStop(0, '#222b25'); g.addColorStop(1, '#0b0e0c');
  ctx.fillStyle = g; ctx.fillRect(0, 210, FW, FH - 210);
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1;
  for (let i = -6; i <= 6; i++) { ctx.beginPath(); ctx.moveTo(256 + i * 24, 210); ctx.lineTo(256 + i * 120, FH); ctx.stroke(); }
  for (let y = 215; y < FH; y += 14 + (y - 210) * 0.15) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(FW, y); ctx.stroke(); }
  vignette(ctx, FW, FH, 0.6);
}

function wallPoint(side, s, h) {
  const e = 1 - (1 - s) * (1 - s);
  const x = lerp(side < 0 ? 0 : FW, side < 0 ? 236 : 276, e);
  const floor = lerp(FH, 158, e), ceil = lerp(0, 128, e);
  return [x, lerp(floor, ceil, h)];
}

function bg2(ctx) { // hành lang
  ctx.fillStyle = '#050706'; ctx.fillRect(0, 0, FW, FH);
  const quad = (pts, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(...pts[0]); for (const p of pts.slice(1)) ctx.lineTo(...p); ctx.closePath(); ctx.fill(); };
  quad([[0, FH], [FW, FH], [276, 158], [236, 158]], '#141c17'); // sàn
  quad([[0, 0], [FW, 0], [276, 128], [236, 128]], '#0a0e0b'); // trần
  quad([[0, 0], [236, 128], [236, 158], [0, FH]], '#17231b'); // tường trái
  quad([[FW, 0], [276, 128], [276, 158], [FW, FH]], '#17231b'); // tường phải
  ctx.fillStyle = '#020303'; ctx.fillRect(236, 128, 40, 30);
  for (const s of [0.15, 0.4, 0.6, 0.78]) {
    for (const side of [-1, 1]) {
      const a = wallPoint(side, s, 0), b = wallPoint(side, s + 0.12, 0), c2 = wallPoint(side, s + 0.12, 0.78), d = wallPoint(side, s, 0.78);
      quad([a, b, c2, d], '#060908');
      // khe cửa khép hờ
      const e1 = wallPoint(side, s + 0.02, 0.1), e2 = wallPoint(side, s + 0.035, 0.1), e3 = wallPoint(side, s + 0.035, 0.7), e4 = wallPoint(side, s + 0.02, 0.7);
      quad([e1, e2, e3, e4], '#2a3a2e');
    }
  }
  // ánh đèn gần camera
  const g = ctx.createRadialGradient(256, 40, 0, 256, 40, 230);
  g.addColorStop(0, 'rgba(180,200,180,0.28)'); g.addColorStop(1, 'rgba(180,200,180,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, FW, FH);
  const d = ctx.createRadialGradient(256, 145, 0, 256, 145, 190);
  d.addColorStop(0, 'rgba(0,0,0,0.9)'); d.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = d; ctx.fillRect(0, 0, FW, FH);
  vignette(ctx, FW, FH, 0.6);
}
export const CAM2_DOOR = wallPoint(-1, 0.72, 0.4); // cánh cửa nơi đầu ma-nơ-canh thò ra

function bg3(ctx) { // phòng tranh
  ctx.fillStyle = '#18241c'; ctx.fillRect(0, 0, FW, FH);
  const g = ctx.createLinearGradient(0, 0, 0, FH);
  g.addColorStop(0, '#0a100c'); g.addColorStop(0.7, '#1a281f'); g.addColorStop(1, '#0a0d0b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, FW, FH);
  ctx.fillStyle = '#0b0d0a'; ctx.fillRect(0, 214, FW, FH - 214);
  ctx.fillStyle = '#1c130c'; ctx.fillRect(0, 210, FW, 6);
  // tranh chân dung
  const frames = [[34, 54, 96, 130], [170, 66, 62, 82], [256, 66, 62, 82], [338, 60, 62, 88]];
  frames.forEach(([x, y, w, h], i) => {
    ctx.fillStyle = '#3a2814'; ctx.fillRect(x - 6, y - 6, w + 12, h + 12);
    ctx.fillStyle = '#17110b'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#4b3d29';
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + h * 0.4, w * 0.24, h * 0.22, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#271c12'; ctx.fillRect(x + w * 0.2, y + h * 0.65, w * 0.6, h * 0.35);
    if (i > 0) { ctx.fillStyle = '#17110b'; ctx.fillRect(x + w * 0.35, y + h * 0.3, w * 0.3, h * 0.1); }
  });
  // cửa sổ
  ctx.fillStyle = '#2a2a1c'; ctx.fillRect(420, 44, 80, 130);
  ctx.fillStyle = '#10182a'; ctx.fillRect(426, 50, 68, 118);
  ctx.fillStyle = '#080808'; ctx.fillRect(458, 50, 4, 118); ctx.fillRect(426, 106, 68, 4);
  // ghế dài
  ctx.fillStyle = '#1b130c'; ctx.fillRect(200, 190, 130, 12); ctx.fillRect(208, 202, 6, 20); ctx.fillRect(316, 202, 6, 20);
  vignette(ctx, FW, FH, 0.6);
}
export const CAM3_EYES = { x: 82, y: 54 + 130 * 0.38, gap: 15 };

function bg4(ctx) { // phòng tượng sáp
  const g = ctx.createLinearGradient(0, 0, 0, FH);
  g.addColorStop(0, '#080b09'); g.addColorStop(0.55, '#141e17'); g.addColorStop(1, '#0a0c0a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, FW, FH);
  ctx.fillStyle = '#0c0f0c'; ctx.fillRect(0, 150, FW, FH - 150);
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  for (let x = 0; x < FW; x += 40) { ctx.beginPath(); ctx.moveTo(x, 150); ctx.lineTo(x - 40 + (x - 256) * 0.4, FH); ctx.stroke(); }
  const l = ctx.createRadialGradient(300, 20, 0, 300, 20, 320);
  l.addColorStop(0, 'rgba(160,180,160,0.22)'); l.addColorStop(1, 'rgba(160,180,160,0)');
  ctx.fillStyle = l; ctx.fillRect(0, 0, FW, FH);
  vignette(ctx, FW, FH, 0.65);
}
// 8 tượng sáp: vị trí chân (x,y), tỉ lệ, dáng tay. Tượng số 0 ở góc tối, cầm rìu.
export const CAM4_STATUES = [
  { x: 52, y: 196, s: 0.98, shade: 0.55, axe: true },
  { x: 150, y: 176, s: 0.8, lh: [-17, -60], rh: [17, -44] },
  { x: 232, y: 170, s: 0.78, lh: [-13, -40], rh: [18, -70], tilt: 0.1 },
  { x: 318, y: 174, s: 0.8, lh: [-20, -52], rh: [13, -44] },
  { x: 402, y: 180, s: 0.84, lh: [-12, -80], rh: [14, -46], tilt: -0.1 },
  { x: 462, y: 224, s: 1.0, lh: [-18, -46], rh: [16, -52] },
  { x: 300, y: 250, s: 1.1, lh: [-14, -44], rh: [20, -60], tilt: 0.12 },
  { x: 170, y: 246, s: 1.08, lh: [-22, -58], rh: [14, -44] },
];

function bg5(ctx) { // phòng bảo vệ nhìn từ trần
  const g = ctx.createLinearGradient(0, 0, 0, FH);
  g.addColorStop(0, '#141f18'); g.addColorStop(0.55, '#0e1611'); g.addColorStop(1, '#060807');
  ctx.fillStyle = g; ctx.fillRect(0, 0, FW, FH);
  // tường: ảnh bên trái, bảng tin bên phải
  ctx.fillStyle = '#3a2814'; ctx.fillRect(48, 36, 54, 70);
  ctx.fillStyle = '#6d6a58'; ctx.fillRect(53, 41, 44, 60);
  ctx.fillStyle = '#6b4a2e'; ctx.fillRect(398, 40, 84, 62);
  ctx.fillStyle = '#d8d2bd'; ctx.fillRect(408, 48, 18, 24); ctx.fillRect(434, 52, 18, 24); ctx.fillRect(456, 48, 16, 20);
  // bàn + 5 màn hình
  ctx.fillStyle = '#1a130d'; ctx.fillRect(70, 150, 372, 56);
  for (let i = 0; i < 5; i++) {
    const x = 90 + i * 68;
    ctx.fillStyle = '#050605'; ctx.fillRect(x, 118, 58, 40);
    ctx.fillStyle = 'rgba(80,130,90,0.55)'; ctx.fillRect(x + 3, 121, 52, 34);
  }
  ctx.fillStyle = '#d3cab0'; ctx.fillRect(96, 170, 36, 20); // cuốn sổ
  // sàn
  ctx.fillStyle = '#070908'; ctx.fillRect(0, 206, FW, FH - 206);
  const l = ctx.createRadialGradient(256, 150, 0, 256, 150, 260);
  l.addColorStop(0, 'rgba(90,150,100,0.18)'); l.addColorStop(1, 'rgba(90,150,100,0)');
  ctx.fillStyle = l; ctx.fillRect(0, 0, FW, FH);
  vignette(ctx, FW, FH, 0.7);
}

// Vẽ Minh (nhìn từ sau lưng) ngồi trên ghế trong CAM 5
export function drawMinhBack(ctx, t) {
  ctx.fillStyle = '#0c0f0d'; ctx.fillRect(214, 214, 84, 74); // lưng ghế
  ctx.fillStyle = '#26324a'; ctx.beginPath(); ctx.ellipse(256, 244, 36, 34, 0, 0, 7); ctx.fill();
  const bob = Math.sin(t * 1.6) * 1.2;
  ctx.fillStyle = '#c9a98f'; ctx.beginPath(); ctx.arc(256, 205 + bob, 17, 0, 7); ctx.fill();
  ctx.fillStyle = '#0b0b0d'; ctx.beginPath(); ctx.arc(256, 201 + bob, 17, Math.PI, 0); ctx.fill();
}

// ---------- Ảnh dùng cho màn hình kết thúc ----------
export function drawFace(ctx, cx, cy, size, t = 0) {
  ctx.save(); ctx.translate(cx, cy);
  const g = ctx.createRadialGradient(0, -size * 0.1, size * 0.1, 0, 0, size);
  g.addColorStop(0, '#e6e3d8'); g.addColorStop(1, '#8c887a');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, size * 0.72, size, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#050505';
  ctx.beginPath(); ctx.ellipse(-size * 0.28, -size * 0.12, size * 0.14, size * 0.18, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(size * 0.28, -size * 0.12, size * 0.14, size * 0.18, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, size * 0.45, size * 0.22, size * 0.06 + Math.abs(Math.sin(t * 30)) * size * 0.06, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#8b0000'; ctx.lineWidth = size * 0.02;
  ctx.beginPath(); ctx.moveTo(-size * 0.5, size * 0.1); ctx.lineTo(-size * 0.2, size * 0.2); ctx.stroke();
  ctx.restore();
}

// Danh sách ảnh có thể thay thế bằng PNG: tên file -> hàm sinh
export const ASSETS = {
  room_wall: makeRoomWall, painting_small: makePaintingSmall, painting_zoom: makePaintingZoom,
  board_small: makeBoardSmall, desk: makeDesk, console: makeConsole, notebook_small: makeNotebookSmall,
  rear_wall: makeRearWall, rear_statue: makeRearStatue, monitor_back: makeMonitorBack,
  cam1_bg: () => makeCamBg(1), cam2_bg: () => makeCamBg(2), cam3_bg: () => makeCamBg(3),
  cam4_bg: () => makeCamBg(4), cam5_bg: () => makeCamBg(5),
};

// Thử nạp public/assets/<tên>.png; thành công thì vẽ đè lên canvas (giữ nguyên kích thước canvas).
export function loadOverride(name, canvas) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 8) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        // cắt giữa ảnh để lấp đầy khung, không làm méo ảnh khác tỉ lệ
        const k = Math.max(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
        const sw = canvas.width / k, sh = canvas.height / k;
        ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
      }
      resolve(true);
    };
    img.onerror = () => resolve(false);
    img.src = `/assets/${name}.png`;
  });
}
