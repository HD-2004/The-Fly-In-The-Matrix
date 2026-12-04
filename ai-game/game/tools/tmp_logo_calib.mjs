// Temp calibration script (design 20.7). Delete after use.
import fs from 'node:fs';
import zlib from 'node:zlib';

function decodePNG(file) {
  const b = fs.readFileSync(file);
  let p = 8, w, h, bd, ct, il; const idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p), type = b.toString('ascii', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); bd = d[8]; ct = d[9]; il = d[12]; }
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (bd !== 8 || (ct !== 2 && ct !== 6) || il !== 0) throw new Error(`unsupported ${file} bd=${bd} ct=${ct} il=${il}`);
  const bpp = ct === 6 ? 4 : 3, stride = w * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const out = new Uint8Array(w * h * 4), cur = new Uint8Array(stride), prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, up = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = row[i];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; out[o] = cur[x * bpp]; out[o + 1] = cur[x * bpp + 1]; out[o + 2] = cur[x * bpp + 2]; out[o + 3] = bpp === 4 ? cur[x * bpp + 3] : 255; }
    prev.set(cur);
  }
  return { w, h, px: out };
}

const dir = 'public/assets/textures/';
const A = decodePNG(dir + 'logo_overtime.png'), B = decodePNG(dir + 'logo_overtime_nohands.png');
console.log('sizes', A.w, A.h, B.w, B.h);
if (A.w !== 1344 || A.h !== 756 || B.w !== 1344 || B.h !== 756) { console.log('SIZE MISMATCH'); process.exit(1); }
const W = A.w, H = A.h;
let aMin = 255, a0 = 0, aPart = 0; for (let i = 3; i < A.px.length; i += 4) { aMin = Math.min(aMin, A.px[i]); if (A.px[i] === 0) a0++; else if (A.px[i] < 255) aPart++; }
console.log('A alpha min', aMin, 'alpha0', a0, 'partial', aPart);
if (process.env.PREMUL) for (const img of [A, B]) for (let i = 0; i < img.px.length; i += 4) { const a = img.px[i + 3] / 255; for (let c = 0; c < 3; c++) img.px[i + c] = Math.round(img.px[i + c] * a); img.px[i + 3] = 255; }

// Sample B with offset/scale (scale about center), bilinear
function sampleB(x, y, dx, dy, s) {
  const sx = (x - W / 2) / s + W / 2 - dx, sy = (y - H / 2) / s + H / 2 - dy;
  const x0 = Math.floor(sx), y0 = Math.floor(sy);
  if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) return null;
  const fx = sx - x0, fy = sy - y0, r = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const g = (xx, yy) => B.px[(yy * W + xx) * 4 + c];
    r[c] = (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
  }
  return r;
}
const pxDiff = (x, y) => { const o = (y * W + x) * 4; let m = 0; for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(A.px[o + c] - B.px[o + c])); return m; };

// Diff mask at identity
const mask = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (pxDiff(x, y) > Number(process.env.MT || 24)) mask[y * W + x] = 1;
let mcount = 0; for (const v of mask) mcount += v; console.log('mask >24 px', mcount, (100 * mcount / (W * H)).toFixed(2) + '%');

// Connected components (8-conn)
const lab = new Int32Array(W * H); const comps = [];
for (let i = 0; i < W * H; i++) {
  if (!mask[i] || lab[i]) continue;
  const id = comps.length + 1, st = [i]; lab[i] = id; let n = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
  while (st.length) {
    const j = st.pop(), x = j % W, y = (j / W) | 0; n++;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    for (let ddy = -1; ddy <= 1; ddy++) for (let ddx = -1; ddx <= 1; ddx++) {
      const nx = x + ddx, ny = y + ddy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const k = ny * W + nx; if (mask[k] && !lab[k]) { lab[k] = id; st.push(k); }
    }
  }
  comps.push({ id, n, box: [x0, y0, x1, y1] });
}
comps.sort((a, b) => b.n - a.n);
console.log('comps n>=1000:', comps.filter((c) => c.n >= 1000).length, 'n>=300:', comps.filter((c) => c.n >= 300).length);
if (process.env.ASCII) { for (let y = 0; y < H; y += 12) { let s = ''; for (let x = 0; x < W; x += 8) { let n = 0; for (let yy = 0; yy < 12; yy++) for (let xx = 0; xx < 8; xx++) if (y + yy < H) n += mask[(y + yy) * W + x + xx]; s += n > 48 ? '#' : n > 12 ? '+' : n > 0 ? '.' : ' '; } console.log(String(y).padStart(3), s); } }
if (process.env.QUICK) { for (const c of comps.slice(0, 6)) console.log('  n', c.n, 'box', c.box.join(',')); process.exit(0); }
console.log('components', comps.length, 'top10:'); for (const c of comps.slice(0, 10)) console.log('  n', c.n, 'box', c.box.join(','));

const top3 = comps.slice(0, 3).map((c) => ({ ...c, box: [Math.max(0, c.box[0] - 2), Math.max(0, c.box[1] - 2), Math.min(W - 1, c.box[2] + 2), Math.min(H - 1, c.box[3] + 2)] })).sort((a, b) => a.box[0] - b.box[0]);
const inHands = (x, y) => top3.some(({ box: [a, b, c, d] }) => x >= a && x <= c && y >= b && y <= d);

function meanDiff(dx, dy, s, step = 2) {
  let sum = 0, n = 0;
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
    if (inHands(x, y)) continue; const r = sampleB(x, y, dx, dy, s); if (!r) continue;
    const o = (y * W + x) * 4; sum += (Math.abs(A.px[o] - r[0]) + Math.abs(A.px[o + 1] - r[1]) + Math.abs(A.px[o + 2] - r[2])) / 3; n++;
  }
  return sum / n;
}
const id0 = meanDiff(0, 0, 1, 1);
console.log('mean |d| outside hands @identity', id0.toFixed(3));
// Search
let best = { m: id0, dx: 0, dy: 0, s: 1 };
for (const s of [0.98, 0.99, 1.0, 1.01, 1.02]) for (let dy = -8; dy <= 8; dy += 2) for (let dx = -8; dx <= 8; dx += 2) {
  const m = meanDiff(dx, dy, s, 4); if (m < best.m) best = { m, dx, dy, s };
}
// Refine
const c0 = { ...best };
for (let s = c0.s - 0.01; s <= c0.s + 0.0101; s += 0.0025) for (let dy = c0.dy - 2; dy <= c0.dy + 2; dy += 0.5) for (let dx = c0.dx - 2; dx <= c0.dx + 2; dx += 0.5) {
  const m = meanDiff(dx, dy, s, 4); if (m < best.m) best = { m, dx, dy, s };
}
best.m = meanDiff(best.dx, best.dy, best.s, 1);
console.log('best', JSON.stringify(best));

// Geometry from B (identity)
const lum = (img, x, y) => { const o = (y * W + x) * 4; return 0.299 * img.px[o] + 0.587 * img.px[o + 1] + 0.114 * img.px[o + 2]; };
const TH = Number(process.env.TH || 140);
for (const h of top3) {
  const [x0, y0, x1, y1] = h.box; let clip = null;
  for (let y = y0; y <= Math.min(H - 1, y1 + 80) && clip === null; y++) {
    let n = 0; for (let x = x0; x <= x1; x++) if (lum(B, x, y) > TH) n++;
    if (n >= 0.3 * (x1 - x0 + 1)) clip = y;
  }
  h.clipY = clip;
  console.log('hand box', h.box.join(','), 'n', h.n, 'clipY', clip);
}
// LED
{
  const m = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = W >> 1; x < W; x++) { const o = (y * W + x) * 4; if (B.px[o] > 180 && B.px[o + 1] < 80 && B.px[o + 2] < 80) m[y * W + x] = 1; }
  const seen = new Uint8Array(W * H); let bestC = null;
  for (let i = 0; i < W * H; i++) {
    if (!m[i] || seen[i]) continue; const st = [i]; seen[i] = 1; let n = 0, sx = 0, sy = 0, bx0 = W, by0 = H, bx1 = 0, by1 = 0;
    while (st.length) { const j = st.pop(), x = j % W, y = (j / W) | 0; n++; sx += x; sy += y; bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y);
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (y + ay) * W + x + ax; if (m[k] && !seen[k]) { seen[k] = 1; st.push(k); } } }
    if (!bestC || n > bestC.n) bestC = { n, cx: sx / n, cy: sy / n, box: [bx0, by0, bx1, by1] };
  }
  console.log('LED', JSON.stringify(bestC));
}
// Eye: search left third, around estimate
{
  const ex = 240, ey = 352, R = 150;
  // darkest disk of radius ~10 within region
  let bestD = null;
  for (let cy = ey - R; cy <= ey + R; cy += 2) for (let cx = Math.max(12, ex - R); cx <= ex + R; cx += 2) {
    let s = 0, n = 0; for (let y = -8; y <= 8; y += 2) for (let x = -8; x <= 8; x += 2) if (x * x + y * y <= 64) { s += lum(B, cx + x, cy + y); n++; }
    const v = s / n; if (!bestD || v < bestD.v) bestD = { v, cx, cy };
  }
  console.log('darkest disk', JSON.stringify(bestD));
  // radial profiles from that centre
  const { cx, cy } = bestD;
  for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const prof = []; for (let r = 0; r <= 160; r += 4) { const x = cx + ax * r, y = cy + ay * r; prof.push(x >= 0 && y >= 0 && x < W && y < H ? Math.round(lum(B, x, y)) : -1); }
    console.log('profile', ax, ay, prof.join(' '));
  }
  const o = (cy * W + cx) * 4; console.log('centre rgb', B.px[o], B.px[o + 1], B.px[o + 2]);
}
