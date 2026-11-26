import * as THREE from 'three';
import { ASSETS, loadOverride, FW, FH, mkCanvas } from './art.js';
import { drawFeed, camName, overlay, drawNoSignal } from './feeds.js';
import { createRoom, createCam1, createCam2, createCam3, createCam4, createCam5 } from './world3d.js';
import { Game, NIGHTS, NIGHT_TIME, BRAIN_TOTAL } from './game.js';
import { Sfx } from './audio.js';
import { ENDINGS, drawEnding } from './endings.js';

const $ = (s) => document.querySelector(s);
const stage = $('#stage');
const W = 1280, H = 720;

// ---------- Co giãn khung theo cửa sổ ----------
function fit() {
  const s = Math.min(window.innerWidth / W, window.innerHeight / H);
  stage.style.setProperty('--u', s + 'px');
}
window.addEventListener('resize', fit); fit();
const px = (n) => `calc(${n} * var(--u))`;

// ---------- Khởi tạo WebGL ----------
// Bản 3D (phòng bảo vệ + CAM 4) là mặc định. Thêm ?2d vào địa chỉ để xem bản 2.5D cũ.
const use3d = !new URLSearchParams(location.search).has('2d');
THREE.ColorManagement.enabled = false; // dùng màu thô, giống các cảnh 2D
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: false });
} catch (e) {
  document.body.innerHTML = '<p style="color:#ccc;font:20px monospace;padding:40px">Game cần WebGL. Hãy dùng Chrome, Edge hoặc Firefox bản mới.</p>';
  throw e;
}
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

const sfx = new Sfx();
const game = new Game();

// ---------- Nạp ảnh (vẽ bằng code, có thể bị PNG trong public/assets thay thế) ----------
const art = {};
for (const [name, make] of Object.entries(ASSETS)) art[name] = make();
await Promise.all(Object.keys(art).map((n) => loadOverride(n, art[n])));

function tex(c) {
  const t = new THREE.CanvasTexture(c);
  t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  return t;
}
const camera = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 0.1, 100);
camera.position.z = 10;

function addPlane(scene, canvasOrTex, w, h, x, y, z, factor = 1, hotspot = null) {
  const map = canvasOrTex.isTexture ? canvasOrTex : tex(canvasOrTex);
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.userData = { baseX: x, factor, hotspot };
  scene.add(m);
  return m;
}

// Phòng bảo vệ (nhìn trực diện)
const roomScene = new THREE.Scene();
const roomLayers = [
  addPlane(roomScene, art.room_wall, 2000, 720, 0, 0, 0, 0.6),
  addPlane(roomScene, art.painting_small, 240, 320, -500, 70, 1, 0.8, { id: 'painting', name: 'Bức tranh trên tường' }),
  addPlane(roomScene, art.board_small, 260, 190, 500, 80, 1, 0.8, { id: 'board', name: 'Bảng tin' }),
  addPlane(roomScene, art.desk, 2000, 330, 0, -255, 2, 1),
  addPlane(roomScene, art.console, 760, 300, 0, -20, 3, 1, { id: 'console', name: 'Bàn điều khiển camera' }),
  addPlane(roomScene, art.notebook_small, 210, 130, -470, -215, 4, 1, { id: 'notebook', name: 'Cuốn sổ trực' }),
];
const hotspots = roomLayers.filter((m) => m.userData.hotspot);

// Phía sau lưng ghế
const rearScene = new THREE.Scene();
addPlane(rearScene, art.rear_wall, 2000, 720, 0, 0, 0, 0.5);
const rearStatue = addPlane(rearScene, art.rear_statue, 260, 600, -260, -60, 1, 0.9);
rearStatue.material.opacity = 0;
const rearLayers = rearScene.children.slice();

// Bàn điều khiển: 1 màn hình lớn + 5 màn hình nhỏ
const monScene = new THREE.Scene();
addPlane(monScene, art.monitor_back, W, H, 0, 0, 0);
const feedCanvas = {}, feedTex = {}, feedBg = {};
for (let c = 1; c <= 5; c++) {
  feedCanvas[c] = mkCanvas(FW, FH);
  feedTex[c] = tex(feedCanvas[c]);
  feedBg[c] = art[`cam${c}_bg`];
}
// Bản 3D: CAM 4 là cảnh 3D thật, phòng bảo vệ là cảnh 3D, các màn CRT hiện hình camera.
let cam4 = null, room3d = null;
const cams3d = {}; // CAM 1,2,3,5 (cũng là cảnh 3D thật)
const noiseCanvas = mkCanvas(64, 36); // màn hình thứ 6 trên bàn: chỉ có nhiễu
if (use3d) {
  cam4 = createCam4(renderer);
  feedTex[4] = cam4.texture;
  cams3d[1] = createCam1(renderer); cams3d[2] = createCam2(renderer); cams3d[3] = createCam3(renderer); cams3d[5] = createCam5(renderer);
  for (const c of [1, 2, 3, 5]) feedTex[c] = cams3d[c].texture;
  room3d = createRoom({ feedTex, art, noiseCanvas });
}
const mainFeedMat = new THREE.MeshBasicMaterial({ map: feedTex[1] });
const mainFeed = new THREE.Mesh(new THREE.PlaneGeometry(800, 450), mainFeedMat);
mainFeed.position.set(0, 105, 1); monScene.add(mainFeed);
const THUMB_X = [-490, -245, 0, 245, 490], THUMB_Y = -255;
for (let i = 0; i < 5; i++) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(232, 130), new THREE.MeshBasicMaterial({ map: feedTex[i + 1] }));
  m.position.set(THUMB_X[i], THUMB_Y, 1); monScene.add(m);
}

// ---------- Hậu kỳ CRT ----------
const rt = new THREE.WebGLRenderTarget(W, H);
const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: rt.texture }, time: { value: 0 }, noise: { value: 0 }, flash: { value: 0 }, red: { value: 0 }, shake: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, noise, flash, red, shake; varying vec2 vUv;
    float rnd(vec2 c){ return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
    vec2 curve(vec2 uv){ uv = uv * 2.0 - 1.0; vec2 o = abs(uv.yx) / vec2(7.0, 5.0); uv += uv * o * o; return uv * 0.5 + 0.5; }
    void main(){
      vec2 uv = curve(vUv);
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
      uv.x += (rnd(vec2(floor(uv.y * 80.0), floor(time * 24.0))) - 0.5) * 0.012 * (shake + noise * 0.8);
      float ab = 0.0012 + 0.006 * noise;
      vec3 col = vec3(texture2D(tDiffuse, uv + vec2(ab, 0.0)).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - vec2(ab, 0.0)).b);
      col *= 0.86 + 0.14 * (sin(uv.y * 720.0 * 3.14159) * 0.5 + 0.5);
      col *= 0.97 + 0.03 * sin(time * 55.0);
      float n = rnd(uv * vec2(1280.0, 720.0) + time);
      col += (n - 0.5) * (0.05 + 0.5 * noise);
      col += vec3(0.5, 0.52, 0.55) * flash;
      col += vec3(0.35, 0.0, 0.0) * red;
      col *= mix(0.45, 1.0, smoothstep(0.95, 0.25, length(vUv - 0.5)));
      gl_FragColor = vec4(col, 1.0);
    }`,
}));
const postScene = new THREE.Scene(); postScene.add(post);
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const fx = { noise: 0, flash: 0, red: 0, shake: 0 };

// ---------- Trạng thái giao diện ----------
let mode = 'title'; // title | room | rear | monitor | ending | screen
let activeCam = 1;
let camX = 0, camXTarget = 0;
const mouse = { nx: 0, ny: 0, px: 0, py: 0 };
let hovered = null;
let hoveredId = null; // id vật thể đang chỉ vào (bản 3D)
const look3d = { yaw: 0, pitch: 0, turn: 0 };
let modalOpen = false;
let lightningTimer = 12, thunderAt = -1;
let paused = false;

const hud = $('#hud'), roomUI = $('#roomUI'), monitorUI = $('#monitorUI'), tip = $('#tip');

function show(el, on) { el.classList.toggle('hidden', !on); }

function setMode(m) {
  mode = m;
  show(hud, ['room', 'rear', 'monitor'].includes(m));
  show(roomUI, m === 'room' || m === 'rear');
  show(monitorUI, m === 'monitor');
  show($('#endCanvas'), m === 'ending');
  $('#btnTurn').textContent = m === 'rear' ? '⟲ Quay lại bàn' : '⟲ Quay đầu';
  if (m !== 'room') { hovered = null; show(tip, false); }
}

let toastTimer = 0;
function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

function showScreen({ title, text = '', buttons = [], glitch = false, overlay = false }) {
  const s = $('#screen');
  $('#screenTitle').textContent = title;
  $('#screenTitle').classList.toggle('glitch', glitch);
  $('#screenText').textContent = text;
  const box = $('#screenButtons'); box.innerHTML = '';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.className = 'btn'; el.textContent = b.label;
    el.onclick = () => { sfx.click(); b.onClick(); };
    box.appendChild(el);
  }
  s.classList.toggle('overlay', overlay);
  show(s, true);
}
const hideScreen = () => show($('#screen'), false);

function fadeOutIn(mid, ms = 450) {
  const f = $('#fade'); show(f, true);
  requestAnimationFrame(() => f.classList.add('on'));
  setTimeout(() => {
    mid();
    f.classList.remove('on');
    setTimeout(() => show(f, false), 520);
  }, ms);
}

// ---------- Cuốn sổ, tranh, bảng tin ----------
const NOTEBOOK = [
  { s: 'font-size:1em', t: 'Ngày 1.\nLương ca đêm gấp ba lần ca ngày. Bảo tàng vắng tanh, tôi thích thế.\nSếp dặn: thấy gì lạ thì báo cáo ngay qua hệ thống.' },
  { s: 'font-size:1em;transform:rotate(-0.6deg)', t: 'Ngày 3.\nCó một cánh tay trắng thò ra từ bụi cây ngoài cổng. Đèn ở cổng cứ nhấp nháy.\nTôi báo cáo. Họ bảo tôi hoa mắt.' },
  { s: 'font-size:1.05em;transform:rotate(1.2deg);letter-spacing:1px', t: 'Ngày 5.\nCái đầu ma-nơ-canh ở cuối hành lang. Hôm qua nó chưa ở đó!\nĐôi mắt trong bức tranh ở phòng tranh nhìn theo tôi.' },
  { s: 'font-size:1.15em;transform:rotate(-2deg);letter-spacing:2px', t: 'Ngày 6.\nTượng sáp trong góc tối phòng hình sáp. Hôm qua nó cầm rìu một tay. Giờ nó cầm hai tay.\nHãy quan sát thật kỹ. CHÚNG ĐANG THEO DÕI BẠN.' },
  { s: 'font-size:1.3em;transform:rotate(3deg);letter-spacing:3px;font-weight:bold', t: 'đừng báo cáo bậy. hệ thống sẽ tê liệt.\nvà chúng biết lúc mày không nhìn được.\nđêm thứ ba, còn có camera thứ năm.\nphía sau mày' },
];

const BOARD_TEXT = `HƯỚNG DẪN HỆ THỐNG NÃO RUỒI

1. Bấm nút đỏ phía trên màn hình camera cần giám sát.
2. Hệ thống tự quan sát thay bạn. Thấy bất thường là tự gửi báo cáo. Độ chính xác 100%.
3. Khi đèn báo nhấp nhanh, hãy chuyển sang camera đó để xem hệ thống đã thấy gì.

CẢNH BÁO NĂNG LƯỢNG
Chỉ đủ dùng ${BRAIN_TOTAL} lần cho toàn bộ chuỗi ca trực.
Không thể sạc lại. Hãy chia đều cho 3 đêm.

Báo cáo nhầm: hệ thống tê liệt 5 giây.`;

let modalPages = [], modalIdx = 0;
function openModal(title, pages, hand = false) {
  modalOpen = true; modalPages = pages; modalIdx = 0;
  $('#modalTitle').textContent = title;
  $('#modalBody').classList.toggle('hand', hand);
  renderModalPage();
  show($('#modal'), true);
}
function renderModalPage() {
  const body = $('#modalBody'); body.innerHTML = '';
  const p = modalPages[modalIdx];
  if (p instanceof HTMLElement) body.appendChild(p);
  else if (typeof p === 'string') body.textContent = p;
  else { const d = document.createElement('div'); d.style.cssText = p.s; d.textContent = p.t; body.appendChild(d); }
  $('#mPage').textContent = modalPages.length > 1 ? `${modalIdx + 1}/${modalPages.length}` : '';
  show($('#mPrev'), modalPages.length > 1); show($('#mNext'), modalPages.length > 1);
}
function closeModal() { modalOpen = false; show($('#modal'), false); }
$('#mPrev').onclick = () => { modalIdx = (modalIdx + modalPages.length - 1) % modalPages.length; renderModalPage(); sfx.click(); };
$('#mNext').onclick = () => { modalIdx = (modalIdx + 1) % modalPages.length; renderModalPage(); sfx.click(); };
$('#mClose').onclick = () => { closeModal(); sfx.click(); };

function activate(id) {
  sfx.click();
  if (id === 'console') enterMonitor();
  else if (id === 'notebook') openModal('CUỐN SỔ TRỰC', NOTEBOOK, true);
  else if (id === 'board') openModal('BẢNG TIN', [BOARD_TEXT]);
  else if (id === 'painting') {
    const c = mkCanvas(700, 460); c.getContext('2d').drawImage(art.painting_zoom, 0, 0, 700, 460);
    openModal('BỨC ẢNH: NHỮNG NGƯỜI BẢO VỆ', [c]);
  }
}

// ---------- Bàn điều khiển ----------
const slotEls = {};
function buildSlots() {
  const box = $('#slots');
  for (let i = 0; i < 5; i++) {
    const cam = i + 1;
    const el = document.createElement('div');
    el.className = 'slot';
    el.style.left = px(THUMB_X[i] + W / 2 - 116);
    el.style.top = px(H / 2 - THUMB_Y - 65);
    const b = document.createElement('div'); b.className = 'brainBtn'; b.title = `Gắn não ruồi lên CAM ${cam}`;
    el.appendChild(b);
    el.onclick = () => selectCam(cam);
    b.onclick = (e) => { e.stopPropagation(); onBrain(cam); };
    box.appendChild(el);
    slotEls[cam] = { el, b };
  }
}
buildSlots();

function selectCam(cam) {
  if (cam === activeCam && mode === 'monitor') return;
  activeCam = cam;
  mainFeedMat.map = feedTex[cam];
  fx.noise = 1;
  sfx.switchCam();
  game.viewCam(cam);
}

function onBrain(cam) {
  if (game.status !== 'playing') return;
  const r = game.toggleBrain(cam);
  if (!r.ok) {
    sfx.error();
    toast(r.reason === 'empty' ? 'Hết năng lượng não ruồi' : 'Camera này không hoạt động');
    return;
  }
  if (r.armed) { sfx.brainOn(); toast(`Não ruồi đang giám sát CAM ${cam}`); } else { sfx.click(); toast(`Đã tắt não ruồi ở CAM ${cam}`); }
}

function onReport() {
  if (game.status !== 'playing') return;
  if (!game.isActive(activeCam)) { toast('Camera này không có tín hiệu'); return; }
  game.report(activeCam);
}

function enterMonitor() {
  setMode('monitor');
  mainFeedMat.map = feedTex[activeCam];
  fx.noise = 0.8;
  sfx.switchCam();
  game.viewCam(activeCam);
}

$('#btnBack').onclick = () => { sfx.click(); setMode('room'); };
$('#btnTurn').onclick = () => { sfx.creak(); fx.noise = 0.5; setMode(mode === 'rear' ? 'room' : 'rear'); };
$('#btnReport').onclick = onReport;

// ---------- Luồng game ----------
function startGame() {
  sfx.init();
  game.newGame();
  beginNight(1);
}

function beginNight(n) {
  setMode('screen');
  const cfg = NIGHTS[n - 1];
  showScreen({
    title: `ĐÊM ${n}`,
    text: `Tìm và báo cáo ${cfg.need} sự kiện bất thường trong 5 phút.\n` +
      (n === 3 ? 'CAM 5 đã hoạt động. Hãy nhìn thật kỹ.' : 'CAM 5 chưa hoạt động.') +
      `\nNão ruồi còn ${game.brainLeft}/${BRAIN_TOTAL} lần.`,
    buttons: [{ label: 'VÀO CA TRỰC', onClick: () => fadeOutIn(() => { hideScreen(); enterNight(n); }) }],
  });
}

function enterNight(n) {
  game.startNight(n);
  activeCam = 1; camX = camXTarget = 0;
  lightningTimer = 8 + Math.random() * 10;
  setMode('room');
  $('#night').textContent = `ĐÊM ${n}`;
  updateSlots();
  toast('Ca trực bắt đầu', 2000);
}

function showMainMenu() {
  setMode('title');
  showScreen({
    title: 'CA TRỰC ĐÊM KINH HOÀNG',
    text: 'Bạn là Minh, bảo vệ ca đêm của một bảo tàng vừa có người mất tích.\nQuan sát 5 camera, báo cáo mọi điều bất thường.\nĐừng báo sai. Đừng để hết giờ.',
    buttons: [{ label: 'BẮT ĐẦU', onClick: startGame }],
  });
}

let endAnim = null;
function startEnding(kind, retry) {
  closeModal(); hideScreen();
  setMode('ending');
  endAnim = { kind, t: 0, shown: false, retry, sfxDone: false };
}

function finishEnding() {
  const { kind, retry } = endAnim;
  const e = ENDINGS[kind];
  const buttons = kind === 'good'
    ? [{ label: 'CHƠI LẠI TỪ ĐÊM 1', onClick: startGame }, { label: 'VỀ MÀN HÌNH CHÍNH', onClick: () => { endAnim = null; showMainMenu(); } }]
    : [{ label: `THỬ LẠI ĐÊM ${retry}`, onClick: () => { endAnim = null; beginNight(retry); } }, { label: 'VỀ MÀN HÌNH CHÍNH', onClick: () => { endAnim = null; showMainMenu(); } }];
  showScreen({ title: e.title, text: e.text, buttons, glitch: e.glitch, overlay: true });
}

game.emit = (type, d) => {
  if (type === 'reported') { sfx.report(); toast(`Đã ghi nhận báo cáo (${game.reported}/${game.cfg.need})`); }
  else if (type === 'false_report') { sfx.error(); fx.noise = 1; fx.red = 0.6; toast('Không có gì cả! Hệ thống bị tê liệt 5 giây'); }
  else if (type === 'brain') {
    sfx.brainAlert();
    toast(`NÃO RUỒI phát hiện bất thường ở CAM ${d.cam}! (${game.reported}/${game.cfg.need})`, 3500);
  } else if (type === 'won') {
    sfx.win();
    setTimeout(() => {
      if (d.night >= 3) startEnding('good');
      else {
        setMode('screen');
        showScreen({
          title: `HẾT ĐÊM ${d.night}`,
          text: 'Bình minh lên. Minh sống sót thêm một đêm.\nNhưng đêm mai sẽ còn nhiều thứ hơn.\n' + `Não ruồi còn ${game.brainLeft}/${BRAIN_TOTAL} lần.`,
          buttons: [{ label: `SANG ĐÊM ${d.night + 1}`, onClick: () => beginNight(d.night + 1) }],
        });
      }
    }, 900);
  } else if (type === 'lost') {
    sfx.jumpscare();
    startEnding(d.night >= 3 ? 'be2' : 'be1', d.night);
  }
};

// ---------- Vòng lặp ----------
function pad(n) { return String(Math.floor(n)).padStart(2, '0'); }

function updateSlots() {
  for (let cam = 1; cam <= 5; cam++) {
    const { el, b } = slotEls[cam];
    const on = game.status === 'playing' && game.isActive(cam);
    el.classList.toggle('active', cam === activeCam);
    el.classList.toggle('off', !on);
    el.classList.toggle('alert', game.alerts?.has(cam) || false);
    b.classList.toggle('armed', game.armed?.has(cam) || false);
    b.classList.toggle('dead', !on || (game.brainLeft <= 0 && !game.armed?.has(cam)));
  }
}

let last = performance.now(), feedAcc = 0, elapsed = 0;
const feedLast = {}; // lần vẽ cuối của mỗi camera
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; elapsed += dt;
  const playing = game.status === 'playing' && ['room', 'rear', 'monitor'].includes(mode);
  if (playing) game.update(dt);

  // sét + sấm
  if (playing) {
    lightningTimer -= dt;
    if (lightningTimer <= 0) { fx.flash = 0.55; thunderAt = elapsed + 0.7 + Math.random(); lightningTimer = 14 + Math.random() * 26; }
    if (thunderAt > 0 && elapsed >= thunderAt) { sfx.thunder(); thunderAt = -1; }
  }
  fx.flash = Math.max(0, fx.flash - dt * 2.2);
  fx.noise = Math.max(0, fx.noise - dt * 3.3);
  fx.red = Math.max(0, fx.red - dt * 1.5);

  // vẽ 5 feed camera (30 khung/giây)
  feedAcc += dt;
  if (feedAcc >= 1 / 30 && (mode === 'monitor' || (use3d && (mode === 'room' || mode === 'rear')))) {
    feedAcc = 0;
    const gameElapsed = game.status === 'playing' || game.status === 'won' ? NIGHT_TIME - (game.timeLeft ?? NIGHT_TIME) : 0;
    const secs = gameElapsed * 72; // 5 phút thật = 6 giờ trong game (00:00 -> 06:00)
    const clock = `${pad(secs / 3600)}:${pad((secs / 60) % 60)}:${pad(secs % 60)}`;
    if (use3d) {
      const nctx = noiseCanvas.getContext('2d');
      for (let i = 0; i < 90; i++) { const g = Math.floor(Math.random() * 140); nctx.fillStyle = `rgb(${g},${g},${g})`; nctx.fillRect(Math.random() * 64, Math.random() * 36, 8, 2); }
      room3d.screens.find((s) => s.cam === 0).mat.map.needsUpdate = true;
    }
    for (let cam = 1; cam <= 5; cam++) {
      // camera đang xem vẽ 30 khung/giây, các màn hình nhỏ chỉ 10 khung/giây cho nhẹ máy
      const focus = mode === 'monitor' && cam === activeCam;
      if (!focus && elapsed - (feedLast[cam] ?? -1) < 0.1) continue;
      feedLast[cam] = elapsed;
      const active = game.status === 'playing' && game.isActive(cam);
      const v = active ? game.visibility(cam) : 0;
      if (use3d && cam === 4) {
        // CAM 4 là cảnh 3D thật: vẽ lớp chữ rồi render cảnh
        const octx = cam4.overlayCanvas.getContext('2d');
        octx.clearRect(0, 0, FW, FH);
        overlay(octx, 4, clock, cam === activeCam);
        cam4.overlayTex.needsUpdate = true;
        cam4.render(v, elapsed);
        continue;
      }
      if (use3d && cams3d[cam]) {
        const c3 = cams3d[cam], octx = c3.overlayCanvas.getContext('2d');
        octx.clearRect(0, 0, FW, FH);
        if (active) overlay(octx, cam, clock, cam === activeCam); else drawNoSignal(octx, cam, elapsed);
        c3.overlayTex.needsUpdate = true;
        c3.render(v, elapsed, active);
        continue;
      }
      drawFeed(feedCanvas[cam].getContext('2d'), cam, feedBg[cam], elapsed, v, mouse.nx, mouse.ny, active, clock, cam === activeCam, game.night);
      feedTex[cam].needsUpdate = true;
    }
  }

  // HUD
  if (playing || ['room', 'rear', 'monitor'].includes(mode)) {
    const tl = Math.max(0, game.timeLeft ?? NIGHT_TIME);
    const timer = $('#timer');
    timer.textContent = `${pad(tl / 60)}:${pad(tl % 60)}`;
    timer.classList.toggle('low', tl < 30);
    $('#quota').textContent = `Đã báo cáo ${game.reported ?? 0}/${game.cfg?.need ?? 0}`;
    $('#brainDots').textContent = '●'.repeat(game.brainLeft) + '○'.repeat(BRAIN_TOTAL - game.brainLeft);
    updateSlots();
    const para = (game.paralysis ?? 0) > 0;
    $('#btnReport').disabled = para;
    show($('#paralysis'), para);
    $('#paraSec').textContent = Math.ceil(game.paralysis ?? 0);
  }

  // góc nhìn phòng bảo vệ (bản 3D): xoay theo chuột, quay đầu 180 độ khi bấm nút
  if (use3d && (mode === 'room' || mode === 'rear')) {
    camXTarget = Math.max(-250, Math.min(250, camXTarget));
    const yawT = -(camXTarget / 250) * (70 * Math.PI / 180);
    const pitchT = -0.1 + (mode === 'room' && !modalOpen ? mouse.ny * 0.28 : 0);
    const turnT = mode === 'rear' ? Math.PI : 0;
    look3d.yaw += (yawT - look3d.yaw) * Math.min(1, dt * 7);
    look3d.pitch += (pitchT - look3d.pitch) * Math.min(1, dt * 7);
    look3d.turn += (turnT - look3d.turn) * Math.min(1, dt * 5);
    room3d.look(look3d.yaw, look3d.pitch, look3d.turn);
    const tall = game.night === 3 && game.status === 'playing' && game.visibility(5) > 0.3;
    room3d.update(elapsed, { alerts: game.alerts, tall });
    updateHover();
  } else if (mode === 'room' || mode === 'rear') {
    if (!modalOpen) camXTarget = Math.max(-250, Math.min(250, camXTarget));
    camX += (camXTarget - camX) * Math.min(1, dt * 6);
    const layers = mode === 'room' ? roomLayers : rearLayers;
    for (const m of layers) m.position.x = m.userData.baseX - camX * m.userData.factor;
    if (mode === 'rear') {
      const vis = game.night === 3 && game.status === 'playing' ? game.visibility(5) : 0;
      rearStatue.material.opacity = vis * 0.9;
    }
    updateHover();
  }

  // màn hình kết thúc
  if (mode === 'ending' && endAnim) {
    endAnim.t += dt;
    const ctx = $('#endCanvas').getContext('2d');
    const done = drawEnding(ctx, endAnim.kind, endAnim.t, { cam5: feedBg[5] });
    if (endAnim.kind === 'be2' && !endAnim.sfxDone && endAnim.t > 4.7) { sfx.jumpscare(); endAnim.sfxDone = true; }
    if (endAnim.kind === 'good' && !endAnim.sfxDone) { sfx.win(); endAnim.sfxDone = true; }
    if (done && !endAnim.shown) { endAnim.shown = true; finishEnding(); }
  }

  // render
  const u = post.material.uniforms;
  u.time.value = elapsed; u.noise.value = Math.min(1, fx.noise + 0.03);
  u.flash.value = fx.flash; u.red.value = fx.red; u.shake.value = fx.noise;
  if (mode !== 'ending') {
    const scene = mode === 'monitor' ? monScene : mode === 'rear' ? rearScene : roomScene;
    renderer.setRenderTarget(rt);
    if (use3d && (mode === 'room' || mode === 'rear')) renderer.render(room3d.scene, room3d.camera);
    else renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
  }
  requestAnimationFrame(frame);
}

// ---------- Chuột & phím ----------
const raycaster = new THREE.Raycaster();
function updateHover() {
  if (mode !== 'room' || modalOpen) { hovered = null; hoveredId = null; room3d?.setHover(null); show(tip, false); return; }
  if (use3d) {
    hoveredId = room3d.pick(mouse.nx, mouse.ny);
    room3d.setHover(hoveredId);
    if (hoveredId) {
      tip.textContent = room3d.name(hoveredId);
      tip.style.left = px(mouse.px); tip.style.top = px(mouse.py);
      show(tip, true);
    } else show(tip, false);
    return;
  }
  raycaster.setFromCamera(new THREE.Vector2(mouse.nx, mouse.ny), camera);
  const hits = raycaster.intersectObjects(hotspots, false);
  // ưu tiên vật thể nằm trên cùng (z lớn nhất)
  hovered = hits.length ? hits.reduce((a, b) => (a.object.position.z >= b.object.position.z ? a : b)).object : null;
  for (const m of hotspots) m.material.color.setScalar(m === hovered ? 1.35 : 0.85);
  if (hovered) {
    tip.textContent = hovered.userData.hotspot.name;
    tip.style.left = px(mouse.px);
    tip.style.top = px(mouse.py);
    show(tip, true);
  } else show(tip, false);
}

stage.addEventListener('mousemove', (e) => {
  const r = stage.getBoundingClientRect();
  mouse.nx = ((e.clientX - r.left) / r.width) * 2 - 1;
  mouse.ny = -((e.clientY - r.top) / r.height) * 2 + 1;
  mouse.px = (e.clientX - r.left) / r.width * W;
  mouse.py = (e.clientY - r.top) / r.height * H;
  if ((mode === 'room' || mode === 'rear') && !modalOpen) camXTarget = mouse.nx * 250;
});
$('#gl').addEventListener('click', () => {
  const id = use3d ? hoveredId : hovered?.userData.hotspot.id;
  if (mode === 'room' && id && !modalOpen) activate(id);
});

const keys = new Set();
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'escape') {
    if (modalOpen) closeModal();
    else if (mode === 'monitor') setMode('room');
    return;
  }
  if (modalOpen) return;
  if (mode === 'monitor') {
    if (k >= '1' && k <= '5') selectCam(Number(k));
    else if (k === ' ' || k === 'enter') { e.preventDefault(); onReport(); }
  } else if (mode === 'room' || mode === 'rear') {
    if (k === 'a' || k === 'arrowleft') camXTarget -= 60;
    else if (k === 'd' || k === 'arrowright') camXTarget += 60;
    else if (k === 's') $('#btnTurn').click();
  }
});

// ---------- Chế độ thử nhanh: mở bằng #night=2&scene=monitor&cam=1&anom=1,3 ----------
function debugBoot() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (![...p.keys()].length) return false;
  const night = Number(p.get('night') || 1);
  if (p.get('end')) { startEnding(p.get('end'), night); endAnim.t = Number(p.get('t') || 0); return true; }
  game.newGame(); game.startNight(night);
  game.spawnTimer = 9999;
  for (const c of (p.get('anom') || '').split(',').filter(Boolean)) game.anomalies.set(Number(c), { age: 2, caught: false, seenAt: null });
  for (const c of (p.get('arm') || '').split(',').filter(Boolean)) game.armed.add(Number(c));
  $('#night').textContent = `ĐÊM ${night}`;
  activeCam = Number(p.get('cam') || 1);
  const scene = p.get('scene') || 'room';
  if (scene === 'monitor') enterMonitor(); else setMode(scene);
  if (p.get('modal')) activate(p.get('modal'));
  return true;
}

window.__game = { game, sfx, fx, get mode() { return mode; } };

if (!debugBoot()) showMainMenu();
requestAnimationFrame(frame);

