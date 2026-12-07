import * as THREE from 'three';
import { ASSETS, loadOverride, FW, FH, mkCanvas } from './art.js';
import { drawFeed, camName, overlay, drawNoSignal } from './feeds.js';
import { createPerf, ISO } from './perf.js';
import { createQuality } from './quality.js';
import { createRoom, createCam1, createCam2, createCam3, createCam4, createCam5, setRoamReducedFlash, makeMainCctv, BE2_DRAG_EXTRA, roamStepsDone } from './world3d.js';
import { PAN_STEP, clampPan } from './view.js';
import {
  Game, NIGHTS, NIGHT_TIME, BRAIN_TOTAL, gameClockSecs,
  CAM2_AGES, CAM2_SEXES, CAM2_FORMS, CAM2_POSITIONS, CAM3_DEADLINES, ROAM_CAMS, LUNGE_HIT, LUNGE_HOLD,
  CAM3_TYPES, CAM3_PORTRAITS, CAM3_FIGURES, CAM3_SCENES, CAM3_INTRUDER_SRC, CAM4_TYPES, CAM4_SPOTS,
  CAM4_FIXED, PAINTING_EVENT,
} from './game.js';
import { createGhostVideo } from './ghost_video.js';
import { Sfx } from './audio.js';
import { AudioDirector, NIGHT_BED } from './music.js';
import { TRACKS } from './audio_tracks.js';
import { ENDINGS, drawEnding } from './endings.js';
import { NOTEBOOK_PAGES } from './notebook.js';
import { STAFF_PHOTOS, resolveStaffPhoto, nightReveal } from './story.js';
import { loadLogoImages, mountLogo, unmountLogo } from './logo.js';

const $ = (s) => document.querySelector(s);
const stage = $('#stage');
// Ghost_Jumpscare_Video (Req 29.21, 29.26): tạo và nạp sẵn lúc tải trang, lớp DOM ngay sau #gl.
const ghostVid = createGhostVideo(import.meta.env.BASE_URL + 'assets/video/devilinthedoor.mp4', $('#stage'));
let ghostVidOn = false; // lượt Ghost_Jumpscare hiện tại có dùng video không (false ⇒ dự phòng showGhost)
// Staff_Photo (Req 25.1, 25.4, 25.5): nạp sớm 4 bản (4, wax, legacy); lỗi tải thì im lặng giữ false.
const staffImgs = { 4: new Image(), wax: new Image(), legacy: new Image() };
const staffLoaded = { 4: false, wax: false, legacy: false };
for (const v of [4, 'wax', 'legacy']) {
  staffImgs[v].onload = () => { staffLoaded[v] = true; };
  staffImgs[v].onerror = () => { staffLoaded[v] = false; };
  staffImgs[v].src = import.meta.env.BASE_URL + STAFF_PHOTOS[v];
}
let nightPhoto = null; // 4 | 'wax' | 'legacy' | null (khóa của STAFF_PHOTOS) (chân dung vẽ bằng code); chỉ gán trong enterNight (Req 25.3)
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
  renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true }); // Req 21.6
} catch (e) {
  document.body.innerHTML = '<p style="color:#ccc;font:20px monospace;padding:40px">This game needs WebGL. Please use a recent Chrome, Edge or Firefox.</p>';
  throw e;
}
renderer.setPixelRatio(1);
const perf = createPerf(renderer);
let thumbEveryN = 1, thumbAcc = 0; // chất lượng thích ứng: nhịp vẽ ô nhỏ
let quality = null;
// mất/khôi phục ngữ cảnh WebGL: chặn mặc định để có thể khôi phục, tải lại trang khi được khôi phục
renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); });
renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

const sfx = new Sfx();
const music = new AudioDirector(sfx); // nhạc nền thích ứng, dùng chung AudioContext của sfx
// Mở khóa âm thanh sau cú chạm/phím đầu tiên (chính sách autoplay của trình duyệt, iOS Safari).
function unlockAudio() {
  sfx.init(); music.attach();
  if (!paused) sfx.resume?.();
  music.unlock?.();
  // vào thẳng một đêm bằng hash debug (không qua menu): bật nhạc đêm đó ở cú chạm đầu tiên
  if (music.ready && music.mode === 'off' && mode === 'ending' && endAnim) music.ending(endAnim.kind);
  if (music.ready && music.mode === 'off' && game.status === 'playing') { music.night(game.night); if (mode === 'monitor') camMusic(activeCam); }
}
// Lớp âm camera theo trạng thái phá: 'dead4' khi CAM4_Destroyed, 'dead1' khi CAM1_Destroyed (Req 26.9).
function camMusic(cam) { music.setCamera(cam, !!game.cam4?.destroyed, !!game.cam1?.destroyed); }
// Click_To_Start tự init audio trong handler riêng; Logo_Intro và Content_Warning không được tự bật nhạc menu (design 20.3).
['pointerdown', 'keydown', 'touchend'].forEach((ev) => window.addEventListener(ev, () => { if (sfx.ctx || !['click', 'intro', 'warning'].includes(mode)) unlockAudio(); }, { passive: true }));
const game = new Game();
// Cài đặt người chơi (âm lượng 0–100, giảm chớp sáng). Task 8.3/8.4 sẽ dùng và lưu lại.
const settings = { volume: 70, reducedFlash: false };
// Reduced_Flash_Mode (Req 18.6): độ sáng chớp/ánh đỏ ×0,5; lớp CSS giới hạn nhấp nháy ≤ 3 lần/giây.
const flashScale = () => (settings.reducedFlash ? 0.5 : 1);
function setReducedFlash(on) {
  settings.reducedFlash = !!on;
  document.body.classList.toggle('reduced-flash', settings.reducedFlash);
  setRoamReducedFlash(settings.reducedFlash); // Req 15.27: đèn Approach_Step chỉ tối một nửa
  logoHandle?.setReduced(settings.reducedFlash); // logo đang hiện: đổi giới hạn LED ngay, không chạy lại Entrance (design 20.3)
}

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
  addPlane(roomScene, art.painting_small, 240, 320, -500, 70, 1, 0.8, { id: 'painting', name: 'Painting on the wall' }),
  addPlane(roomScene, art.board_small, 260, 190, 500, 80, 1, 0.8, { id: 'board', name: 'Notice board' }),
  addPlane(roomScene, art.desk, 2000, 330, 0, -255, 2, 1),
  addPlane(roomScene, art.console, 760, 300, 0, -20, 3, 1, { id: 'console', name: 'Camera console' }),
  addPlane(roomScene, art.notebook_small, 210, 130, -470, -215, 4, 1, { id: 'notebook', name: 'Shift logbook' }),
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
let cam4 = null, room3d = null, mainCctv = null;
const cams3d = {}; // CAM 1,2,3,5 (cũng là cảnh 3D thật)
const noiseCanvas = mkCanvas(64, 36); // màn hình thứ 6 trên bàn: chỉ có nhiễu
if (use3d) {
  cam4 = createCam4(renderer);
  feedTex[4] = cam4.texture;
  cams3d[1] = createCam1(renderer); cams3d[2] = createCam2(renderer); cams3d[3] = createCam3(renderer); cams3d[5] = createCam5(renderer);
  for (const c of [1, 2, 3, 5]) feedTex[c] = cams3d[c].texture;
  cams3d[5].linkWaxRoom(cam4); // cảnh kết thúc be2: Minh bị lôi sang phòng tượng sáp (CAM 4)
  room3d = createRoom({ feedTex, art, noiseCanvas });
  if (perf.on) window.__dbg = { cams3d, cam4, room3d, game }; // chỉ khi ?perf=1: để script đo duyệt cảnh
  mainCctv = makeMainCctv(renderer); // Main_Feed 1280x720, MSAA (Req 4.19)
  quality = createQuality((tier) => { mainCctv.setQuality(tier.feedScale, tier.feedMsaa); thumbEveryN = tier.thumbEveryN; });
}
// Bản 3D: Main_Feed luôn dùng texture của mainCctv; bản 2D đổi map theo camera như cũ.
const mainFeedMat = new THREE.MeshBasicMaterial({ map: use3d ? mainCctv.texture : feedTex[1] });
const sceneOf = (c) => (c === 4 ? cam4 : cams3d[c]);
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
  uniforms: { tDiffuse: { value: rt.texture }, time: { value: 0 }, noise: { value: 0 }, flash: { value: 0 }, red: { value: 0 }, shake: { value: 0 }, calm: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  // calm = 1 ở Monitor_View: giảm phần nền của CRT (Req 18.1, 21.8); phần tăng theo noise/shake giữ nguyên.
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, noise, flash, red, shake, calm; varying vec2 vUv;
    float rnd(vec2 c){ return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
    vec2 curve(vec2 uv){ uv = uv * 2.0 - 1.0; vec2 o = abs(uv.yx) / mix(vec2(7.0, 5.0), vec2(10.0, 7.0), calm); uv += uv * o * o; return uv * 0.5 + 0.5; }
    void main(){
      vec2 uv = curve(vUv);
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
      uv.x += (rnd(vec2(floor(uv.y * 80.0), floor(time * 24.0))) - 0.5) * 0.012 * (shake + noise * 0.8);
      float ab = mix(0.0012, 0.0006, calm) + 0.006 * noise;
      vec3 col = vec3(texture2D(tDiffuse, uv + vec2(ab, 0.0)).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - vec2(ab, 0.0)).b);
      float sl = mix(0.14, 0.10, calm);
      col *= 1.0 - sl + sl * (sin(uv.y * 720.0 * 3.14159) * 0.5 + 0.5);
      float fl = mix(0.03, 0.015, calm);
      col *= 1.0 - fl + fl * sin(time * 55.0);
      float n = rnd(uv * vec2(1280.0, 720.0) + time);
      col += (n - 0.5) * (mix(0.05, 0.025, calm) + 0.5 * noise);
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
let mode = 'click'; // click | intro | warning | title | room | rear | monitor | ending | screen
let introPlayed = false, logoHandle = null, warnArmedAt = 0; // Logo_Intro chỉ một lần mỗi lần tải trang (Req 28.8)
let activeCam = 1;
let camX = 0, camXTarget = 0;
const mouse = { nx: 0, ny: 0, px: 0, py: 0 };
let hovered = null;
let hoveredId = null; // id vật thể đang chỉ vào (bản 3D)
const look3d = { yaw: 0, pitch: 0, turn: 0 };
let roamStepsHeard = 0, cam4TurnHeard = false, cam4StepsHeard = 0, lastMusicNow = performance.now(); // âm thanh trình diễn (music.js)
let modalOpen = false;
let lightningTimer = 12, thunderAt = -1;
let rearSoundTimer = 10; // Phase 3.3: lịch nhẹ cho âm thanh "phía sau" khi ngồi quay lưng (mode 'room')
let paused = false;
// Xoay/zoom Active_Camera ở Monitor_View (Req 4.11–4.15). pan, panTarget tính bằng độ; dương = xoay sang phải.
const view = { zoom: 1, pan: 0, panTarget: 0 };
function resetView() { view.zoom = 1; view.pan = 0; view.panTarget = 0; }

const hud = $('#hud'), roomUI = $('#roomUI'), monitorUI = $('#monitorUI'), tip = $('#tip');

function show(el, on) { el.classList.toggle('hidden', !on); }

function setMode(m) {
  if (mode === 'monitor' && m !== 'monitor') { resetView(); sfx.setCameraAmbience?.(null); music.setCamera(null); } // Req 4.15; Phase 7.2: rời CCTV -> về nền phòng bảo vệ thật
  if (mode === 'ending' && m !== 'ending') sfx.logoFade(1.0); // rời Ending_Screen: cú đánh kết tắt dần (Req 28.12)
  if (m !== 'title' && m !== 'ending') { unmountLogo(logoHandle); logoHandle = null; $('#screen').classList.remove('menu', 'ending'); }
  mode = m;
  game.setFacingRear(m === 'rear'); // Facing_Rear đúng ngay khi ra lệnh quay, trước khi cú xoay xong (Req 29.10)
  show(hud, ['room', 'rear', 'monitor'].includes(m));
  show(roomUI, m === 'room' || m === 'rear');
  show(monitorUI, m === 'monitor');
  show($('#endCanvas'), m === 'ending');
  $('#btnTurn').textContent = m === 'rear' ? '⟲ Back to desk' : '⟲ Turn around';
  if (m !== 'room') { hovered = null; show(tip, false); }
  game.setWatching(mode === 'monitor' ? activeCam : null);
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
  unmountLogo(logoHandle); logoHandle = null; s.classList.remove('menu', 'ending'); // logo do người gọi mount lại (design 20.3)
  $('#screenTitle').textContent = title;
  $('#screenTitle').classList.toggle('glitch', glitch);
  $('#screenText').textContent = text;
  const box = $('#screenButtons'); box.innerHTML = '';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.className = 'btn'; el.textContent = b.label;
    el.onclick = (ev) => { if (b.guard && !b.guard(ev)) return; sfx.click(); b.onClick(); };
    if (b.guard) el.addEventListener('keydown', (ev) => { if (!b.guard(ev)) ev.preventDefault(); });
    box.appendChild(el);
  }
  s.classList.toggle('overlay', overlay);
  s.classList.remove('pause');
  show(s, true);
}
const hideScreen = () => { show($('#screen'), false); $('#screen').classList.remove('pause'); };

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
// Nội dung 8 trang sổ nằm ở src/notebook.js (NOTEBOOK_PAGES, Req 3.2, 3.8).
const BOARD_TEXT = `FLY BRAIN SYSTEM GUIDE

1. Press the red button above the camera screen you want watched.
   Once on, it cannot be turned off.
2. The system watches for you. When it sees an anomaly, it reports it. 100% accurate.
3. When the indicator blinks fast, switch to that camera to see what the system saw.

POWER WARNING
Only enough for ${BRAIN_TOTAL} uses across all shifts.
Cannot be recharged. Spread them over the 3 nights.

False report: the system freezes for 5 seconds.`;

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
  else if (id === 'notebook') {
    // Mở theo đêm: đêm 1 → trang 1–3; đêm 2 → 4–7; đêm 3 → 8.
    const night = (game.status === 'playing' ? game.night : null) ?? 1;
    const ranges = { 1: [0, 3], 2: [3, 7], 3: [7, 8] };
    const [a, b] = ranges[night] ?? [0, 8];
    openModal('SHIFT LOGBOOK', NOTEBOOK_PAGES.slice(a, b), true);
  }
  else if (id === 'board') openModal('NOTICE BOARD', [BOARD_TEXT]);
  else if (id === 'painting') {
    let c;
    if (nightPhoto) { c = mkCanvas(440, 552); c.getContext('2d').drawImage(staffImgs[nightPhoto], 0, 0, 440, 552); }
    else { c = mkCanvas(700, 460); c.getContext('2d').drawImage(art.painting_zoom, 0, 0, 700, 460); }
    openModal('PHOTO: THE GUARDS', [c]);
  }
}

// ---------- Settings_Menu (Req 1.6, 18.6, 19.4) ----------
// Mở từ Start_Screen và (task 8.5) Pause_Menu. onClose được gọi khi đóng, ví dụ để quay lại Pause_Menu.
let settingsOpen = false, settingsOnClose = null;
const setVolume = $('#setVolume'), setFlash = $('#setFlash');
function applyVolume(v) {
  settings.volume = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
  $('#setVolumeVal').textContent = settings.volume;
  sfx.setVolume?.(settings.volume);
}
setVolume.addEventListener('input', () => applyVolume(setVolume.value));
setFlash.addEventListener('change', () => setReducedFlash(setFlash.checked));
// Nhạc nền / hiệu ứng (0–100, nhân dưới Âm lượng chung) và giảm tiếng hù. Không âm nào đi vòng qua Master.
const setMusicEl = $('#setMusic'), setSfxEl = $('#setSfx'), setJumpEl = $('#setJump');
settings.music = 100; settings.sfx = 100; settings.reducedJump = false;
function applyMix() {
  settings.music = Number(setMusicEl.value); settings.sfx = Number(setSfxEl.value); settings.reducedJump = setJumpEl.checked;
  $('#setMusicVal').textContent = settings.music; $('#setSfxVal').textContent = settings.sfx;
  sfx.jumpscareScale = settings.reducedJump ? 0.5 : 1;
  if (music.ready) { music.setVolumes({ music: settings.music / 100, sfx: settings.sfx / 100 }); sfx.setReducedJumpscare(settings.reducedJump, settings.sfx / 100); }
}
setMusicEl.addEventListener('input', applyMix); setSfxEl.addEventListener('input', applyMix); setJumpEl.addEventListener('change', applyMix);
function openSettings(onClose = null) {
  settingsOpen = true; settingsOnClose = onClose;
  setMusicEl.value = settings.music; setSfxEl.value = settings.sfx; setJumpEl.checked = settings.reducedJump;
  $('#setMusicVal').textContent = settings.music; $('#setSfxVal').textContent = settings.sfx;
  setVolume.value = settings.volume; $('#setVolumeVal').textContent = settings.volume;
  setFlash.checked = settings.reducedFlash;
  show($('#settings'), true);
}
function closeSettings() {
  if (!settingsOpen) return;
  settingsOpen = false; show($('#settings'), false);
  const cb = settingsOnClose; settingsOnClose = null;
  cb?.();
}
$('#setClose').onclick = () => { sfx.click(); closeSettings(); };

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
    const b = document.createElement('div'); b.className = 'brainBtn'; b.title = `Attach fly brain to CAM ${cam}`;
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
  resetView(); // Req 4.15
  activeCam = cam;
  if (!use3d) mainFeedMat.map = feedTex[cam];
  fx.noise = 1;
  sfx.switchCam();
  sfx.setCameraAmbience?.(cam); if (mode === 'monitor') camMusic(cam); // Phase 7.2: mỗi camera có lớp âm nền riêng (presentation, không đổi gameplay)
  game.viewCam(cam);
  game.setWatching(mode === 'monitor' ? activeCam : null);
}

function onBrain(cam) {
  if (game.status !== 'playing') return;
  const r = game.toggleBrain(cam);
  if (!r.ok) {
    sfx.error();
    // Req 8.3: camera đã gắn → 'locked', không gỡ được.
    toast(r.reason === 'locked' ? 'The fly brain cannot be turned off'
      : r.reason === 'empty' ? 'Fly brain power is used up'
      : 'This camera is offline');
    return;
  }
  sfx.brainOn(); toast(`Fly brain is watching CAM ${cam}`);
}

function onReport() {
  if (game.status !== 'playing') return;
  if (!game.isActive(activeCam)) { toast('This camera has no signal'); return; }
  // CAM 3 có ma nữ rời khung (stage 'painting') và không đang Ghost_Jumpscare: game.report trả 'busy' (Req 14.10)
  const cam3Gone = activeCam === 3 && game.ghost?.phase !== 'scare' && game.anomalies.get(3)?.stage === 'painting';
  const r = game.report(activeCam);
  // 'busy': không âm lỗi, không ánh đỏ, không Toast False_Report; Ghost_Jumpscare thì im lặng (Req 7.8, 29.12)
  if (!r?.ok && r?.reason === 'busy' && cam3Gone) toast('CAM 3 is not responding');
}

function enterMonitor() {
  setMode('monitor');
  if (!use3d) mainFeedMat.map = feedTex[activeCam];
  fx.noise = 0.8;
  sfx.switchCam();
  sfx.setCameraAmbience?.(activeCam); camMusic(activeCam);
  game.viewCam(activeCam);
  game.setWatching(mode === 'monitor' ? activeCam : null);
}

$('#btnBack').onclick = () => { sfx.click(); setMode('room'); };
$('#btnTurn').onclick = () => {
  if (game.ghost?.phase === 'scare' && game.status === 'playing') return; // Ghost_Jumpscare: bỏ qua lệnh quay (Req 29.12)
  sfx.creak(); fx.noise = 0.5; setMode(mode === 'rear' ? 'room' : 'rear'); };
$('#btnReport').onclick = onReport;

// ---------- Luồng game ----------
function startGame() {
  sfx.init(); music.attach();
  game.newGame();
  beginNight(1);
}

// Thời lượng đêm dạng chữ: 300 → "5 phút", 150 → "2 phút 30 giây" (Req 5.3)
function fmtDur(secs) {
  const m = Math.floor(secs / 60), s = Math.round(secs % 60);
  const pl = (v, w) => `${v} ${w}${v === 1 ? '' : 's'}`;
  if (!m) return pl(s, 'second');
  return s ? `${pl(m, 'minute')} ${pl(s, 'second')}` : pl(m, 'minute');
}

// retry = true khi vào từ "RETRY NIGHT N": Cam1_Mode sẽ được khôi phục về giá trị lúc Night N bắt đầu (Req 26.14).
function beginNight(n, retry = false) {
  setMode('screen');
  music.screen(); music.prefetch(NIGHT_BED[n]); // màn giới thiệu đêm: nhạc lặng dần, tải trước nhạc đêm này
  const cfg = NIGHTS[n - 1];
  const cam1Mode = retry ? game.cam1ModeAtStart : game.cam1Mode;
  // Req 26.15: dòng camera ẩn chỉ ở Night đầu tiên dùng Hidden_Camera (kể cả khi thử lại Night đó).
  const hiddenLine = cam1Mode === 'hidden' && n === game.hiddenSinceNight
    ? '\nCAM 1 was destroyed. A hidden backup camera now covers the courtyard.' : '';
  showScreen({
    title: `NIGHT ${n}`,
    text: `Find and report ${cfg.need} anomalies within ${fmtDur(cfg.duration)}.\n` +
      (n === 3 ? 'CAM 5 is now online. Look very closely.' : 'CAM 5 is not online yet.') + hiddenLine +
      `\nFly brain charges left: ${game.brainLeft}/${BRAIN_TOTAL}.`,
    buttons: [{ label: 'START SHIFT', onClick: () => fadeOutIn(() => { hideScreen(); enterNight(n, retry); }) }],
  });
}

// Chốt Staff_Photo cho cả Night trước khung hình Room đầu tiên (Req 25.2–25.5); debugBoot dùng chung.
function lockStaffPhoto(n) {
  nightPhoto = resolveStaffPhoto(n, staffLoaded);
  room3d?.setStaffPhoto(nightPhoto, nightPhoto ? staffImgs[nightPhoto] : null);
}

function enterNight(n, retry = false) {
  stopGhost(); // thử lại/bắt đầu Night: chắc chắn Ghost_Jumpscare_Video đã ẩn (Req 29.24)
  lockStaffPhoto(n);
  if (retry) game.retryNight(n); else game.startNight(n);
  music.night(n);
  resetView(); // Req 4.15
  activeCam = 1; camX = camXTarget = 0;
  lightningTimer = 8 + Math.random() * 10;
  rearSoundTimer = 8 + Math.random() * 8;
  setMode('room');
  $('#night').textContent = `NIGHT ${n}`;
  updateSlots();
  toast('Shift started', 2000);
}

// Content_Warning_Screen (Req 1.1–1.5): hiện trước Start_Screen. Chưa gọi sfx.init() nên không có âm thanh;
// mode 'warning' không thuộc room/rear/monitor nên không có sét, và vòng lặp không render cảnh 3D.
// Click_To_Start_Screen (Req 28.1, 28.2): thao tác đầu tiên khởi tạo audio rồi chạy Logo_Intro.
function showClickToStart() {
  setMode('click');
  show($('#clickStart'), true);
  const start = (e) => {
    if (e.type === 'keydown' && e.repeat) return;
    window.removeEventListener('pointerdown', start); window.removeEventListener('keydown', start);
    sfx.init(); music.attach(); // chính thao tác này mở khóa audio (Req 1.7, 28.2)
    startLogoIntro(e);
  };
  window.addEventListener('pointerdown', start); window.addEventListener('keydown', start);
}

let introListeners = null;
function startLogoIntro(startEvent) { // Req 28.2, 28.6, 28.7, 28.11
  if (introPlayed) return;
  introPlayed = true;
  setMode('intro');
  show($('#clickStart'), false); show($('#logoIntro'), true);
  // phím bắt đầu đang giữ không tính là bỏ qua cho tới khi nhả (keyup)
  let heldKey = startEvent?.type === 'keydown' ? startEvent.code : null;
  logoHandle = mountLogo($('#logoIntro'), { kind: 'intro', intro: true, reduced: settings.reducedFlash, onDone: () => endIntro(false) });
  sfx.logoIntroStart(logoHandle);
  const skip = (e) => {
    if (e.type === 'keydown' && (e.repeat || (heldKey && e.code === heldKey))) return;
    endIntro(true);
  };
  const keyup = (e) => { if (e.code === heldKey) heldKey = null; };
  // listener thêm trong lúc sự kiện bắt đầu đang dispatch trên window không nhận chính sự kiện đó (DOM spec)
  introListeners = { skip, keyup };
  window.addEventListener('pointerdown', skip); window.addEventListener('keydown', skip); window.addEventListener('keyup', keyup);
}

function endIntro(skipped) {
  if (mode !== 'intro') return; // chỉ một lần
  if (introListeners) {
    const { skip, keyup } = introListeners; introListeners = null;
    window.removeEventListener('pointerdown', skip); window.removeEventListener('keydown', skip); window.removeEventListener('keyup', keyup);
  }
  unmountLogo(logoHandle); logoHandle = null;
  show($('#logoIntro'), false);
  sfx.logoFade(skipped ? 0.3 : 1.0); // Req 28.7, 1.4
  showWarning(); // cùng tick
}

// "I UNDERSTAND" / "Reduced flashing": bỏ qua click sinh ra từ thao tác bỏ qua Logo_Intro (< 250 ms) và keydown lặp (Req 28.7).
const warnReady = (ev) => !(ev?.type === 'keydown' && ev.repeat) && performance.now() - warnArmedAt >= 250;

function showWarning() {
  setMode('warning');
  warnArmedAt = performance.now();
  showScreen({
    title: 'CONTENT WARNING',
    text: 'This horror game contains:\n' +
      '• Jumpscares\n' +
      '• Flashing lights\n' +
      '• Lightning\n' +
      '• Sudden loud sounds\n' +
      '• Images of severed wax figure body parts\n',
    buttons: [{
      label: 'I UNDERSTAND',
      // cú click này mở khóa AudioContext (autoplay), để menu có nhạc
      onClick: () => { setReducedFlash($('#chkFlash')?.checked); sfx.init(); music.attach(); showMainMenu(); },
      guard: warnReady,
    }],
  });
  const label = document.createElement('label');
  label.className = 'chk';
  const chk = document.createElement('input');
  chk.type = 'checkbox'; chk.id = 'chkFlash'; chk.checked = false;
  // click bị chặn thì preventDefault để ô không đổi trạng thái; keydown lặp/sớm cũng bị chặn
  chk.addEventListener('click', (ev) => { if (!warnReady(ev)) ev.preventDefault(); });
  chk.addEventListener('keydown', (ev) => { if (!warnReady(ev)) ev.preventDefault(); });
  label.append(chk, ' Reduced flashing');
  $('#screenText').appendChild(label);
}

function showMainMenu() {
  setMode('title');
  music.menu();
  showScreen({
    title: '', // logo OVERTIME thay tiêu đề chữ (Req 28.9); không ảnh thì #screenLogo có Text_Title_Fallback
    text: 'You are Minh, the night guard of a museum where someone just went missing.\nWatch 5 cameras and report every anomaly.\nDo not report false alarms. Do not run out of time.',
    buttons: [{ label: 'START', onClick: startGame }, { label: 'SETTINGS', onClick: () => openSettings() }, { label: 'CREDITS', onClick: showCredits }],
  });
  // mỗi lần vào Start_Screen mount lại nên Logo_Entrance chạy lại; không có âm logo (Req 28.9, 28.13)
  $('#screen').classList.add('menu');
  logoHandle = mountLogo($('#screenLogo'), { kind: 'menu', reduced: settings.reducedFlash });
}

// Ghi công âm nhạc bên thứ ba (asset-src/audio/licenses/THIRD_PARTY_AUDIO.md).
function showCredits() {
  showScreen({
    title: 'AUDIO CREDITS',
    text: 'Menu: "Darkeyes Ambient" — Music by Rob Cawley (robcawley.bandcamp.com)\n' +
      '"Sounds From The Underground" — Simon Peter Curran (CC0)\n' +
      '"Lo-Fi Horror SFX" — The2000demon (CC0)\n' +
      '"Weird Horror Sound Pack" — Dilvox\n' +
      '"Free Horror SFX" — Liminal Games (CC0)\n' +
      'Pixabay: "Dark Ambience" — freesound_community\n' +
      'Other effects: synthesized in-game with WebAudio.',
    buttons: [{ label: 'BACK', onClick: showMainMenu }],
  });
}

// ---------- Pause_Menu (Req 20.1–20.7) ----------
// Jumpscare đang phát (Ghost_Jumpscare, Wax_Figure đang lao, hoạt cảnh kết thúc) thì không cho dừng.
// Ghost_Warning không nằm trong đó nên vẫn tạm dừng được (Req 29.16).
const jumpscareActive = () => !!(game.ghost?.phase === 'scare' || game.roam?.active?.lunging != null || endAnim);
function pause() {
  if (paused || game.status !== 'playing' || !['room', 'rear', 'monitor'].includes(mode) || jumpscareActive()) return;
  paused = true; game.paused = true;
  sfx.suspend?.(); music.pause();
  hovered = null; hoveredId = null; room3d?.setHover(null); show(tip, false);
  showPauseMenu();
}
function resume() {
  if (!paused) return;
  closeSettings();
  paused = false; game.paused = false;
  last = performance.now(); // không tính thời gian dừng vào dt
  hideScreen();
  sfx.resume?.(); music.resume();
}
function showPauseMenu() {
  if (!paused) return;
  showScreen({
    title: 'PAUSED',
    buttons: [
      { label: 'Resume', onClick: resume },
      { label: 'Settings', onClick: () => openSettings(() => showPauseMenu()) },
      {
        label: 'Main menu',
        onClick: () => {
          paused = false;
          closeModal();
          game.abandonNight();
          stopGhost(); // abandonNight không phát ghost_*: tự dừng Warning_Sign và ẩn ma nữ
          resetView(); // Req 4.15
          game.paused = false;
          sfx.resume?.(); music.resume();
          showMainMenu();
        },
      },
    ],
  });
  $('#screen').classList.add('pause');
}
// Tab ẩn: dừng mọi phần tử nhạc (kể cả ở menu) để không phát chồng hay dồn tiếng khi quay lại.
document.addEventListener('visibilitychange', () => { music.setHidden(document.hidden); });
// Tab ẩn giữa Ghost_Jumpscare: dừng video ngay vì requestAnimationFrame không còn chạy (Req 29.22)
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ghostVidOn && game.ghost?.phase === 'scare') ghostVid.sync(game.ghost.t, false, settings.reducedFlash);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else { last = performance.now(); fpsLast = null; } }); // tránh dt khổng lồ khi quay lại tab

let endAnim = null;
function startEnding(kind, retry) {
  closeModal(); hideScreen();
  setMode('ending');
  // be2 (3D): cảnh ma-nơ-canh bắt Minh diễn ngay trong CAM 5 thật, không dùng canvas 2D
  end3d = use3d && kind === 'be2' && !!cams3d[5]?.catchUpdate;
  if (end3d) { show($('#endCanvas'), false); cam5Dirty = true; }
  endAnim = { kind, t: 0, shown: false, retry, sfxDone: false, flashed: false };
  music.ending(kind);
  if (kind === 'good') playGoodVideo();
}
// Kết thúc tốt: phát video goodendingVer5.mp4 (có tiếng, ~10 giây) lên endCanvas; lỗi tải thì quay về cảnh vẽ 2D cũ.
const goodVideo = Object.assign(document.createElement('video'), { preload: 'auto', playsInline: true });
goodVideo.src = import.meta.env.BASE_URL + 'assets/video/goodendingVer5.mp4';
let goodVideoState = 'idle'; // idle | playing | done | failed
function playGoodVideo() {
  goodVideoState = 'playing';
  music.ch?.cine?.stop(0.5); // tiếng mưa trong video thay cho tiếng dế
  goodVideo.currentTime = 0;
  goodVideo.muted = false; // lần trước bị ép tắt tiếng thì không được giữ lại
  goodVideo.volume = Math.max(0, Math.min(1, (settings.volume ?? 70) / 100)); // theo thanh Volume
  goodVideo.onended = () => { goodVideoState = 'done'; };
  goodVideo.onerror = () => { goodVideoState = 'failed'; };
  goodVideo.play().catch(() => {
    // Trình duyệt chặn phát có tiếng (chưa có cú chạm nào, ví dụ link #end=good): phát không tiếng,
    // rồi bật tiếng ngay ở cú chạm/phím đầu tiên.
    goodVideo.muted = true;
    goodVideo.play().then(() => {
      toast('Click to enable sound', 3000);
      const unmute = () => {
        ['pointerdown', 'keydown'].forEach((e) => window.removeEventListener(e, unmute));
        if (goodVideoState === 'playing') goodVideo.muted = false;
      };
      ['pointerdown', 'keydown'].forEach((e) => window.addEventListener(e, unmute));
    }).catch(() => { goodVideoState = 'failed'; });
  });
}
let end3d = false, cam5Dirty = false;

function finishEnding() {
  const { kind, retry } = endAnim;
  const e = ENDINGS[kind];
  const buttons = kind === 'good'
    ? [{ label: 'PLAY AGAIN FROM NIGHT 1', onClick: startGame }, { label: 'MAIN MENU', onClick: () => { endAnim = null; showMainMenu(); } }]
    : [{ label: `RETRY NIGHT ${retry}`, onClick: () => { endAnim = null; beginNight(retry, true); } }, { label: 'MAIN MENU', onClick: () => { endAnim = null; showMainMenu(); } }];
  showScreen({ title: e.title, text: e.text, buttons, glitch: e.glitch, overlay: true });
  // logo chỉ sau hoạt cảnh (frame loop gọi finishEnding một lần), cú đánh kết cùng lúc (Req 28.10, 28.12)
  $('#screen').classList.add('ending');
  logoHandle = mountLogo($('#screenLogo'), { kind, reduced: settings.reducedFlash });
  sfx.logoEndHit();
}

// Ghost_Visit (design 21.4). Hoạt cảnh ma nữ lấy thời gian từ game.ghost.t nên tự đứng yên khi game.update
// không chạy. whisper_rev phát ở mốc 0,7 giây trong vòng lặp khung hình (không setTimeout).
let whisperDone = false;
let brainLost1At = -1; // thời điểm (elapsed) Toast "Fly brain lost on CAM 1" gần nhất, xem cam1_destroyed
// Night kết thúc giữa Ghost_Visit (won/lost/rời Night) không phát ghost_*: dừng Warning_Sign và ẩn ma nữ.
function stopGhost() {
  sfx.ghostSignStop?.(0.2);
  room3d?.showGhost(false);
  ghostVid.stop(); ghostVidOn = false;
}

game.emit = (type, d) => {
  if (type === 'ghost_warning') sfx.ghostSignStart?.(d.sign); // không Toast hay chỉ báo hình (Req 29.6)
  else if (type === 'ghost_warning_end') sfx.ghostSignStop?.(0.2);
  else if (type === 'ghost_scare_start') {
    closeModal();
    if (mode !== 'rear') setMode('rear');
    sfx.duckAmbience?.(1.0, 2400);
    sfx.jumpscare();
    music.micro?.play('breath_a', { route: 'spatial', pos: [0.2, 1.0, 2.2], gain: 0.35, rate: 0.85 });
    music.event('impact');
    fx.noise = 1;
    whisperDone = false;
    ghostVidOn = ghostVid.start(); // false ⇒ dùng dự phòng showGhost cho cả lượt (Req 29.25)
  } else if (type === 'ghost_scare_end') {
    room3d?.showGhost(false);
    ghostVid.stop(); ghostVidOn = false; // Req 29.24
    // Player ở lại Rear_View (Req 29.13)
    if (!d.lost && game.status === 'playing') { toast('-15 seconds', 2600); fx.red = 0.5 * flashScale(); }
  } else if (type === 'reported') { sfx.report(); toast(`Report logged (${game.reported}/${game.cfg.need})`); }
  else if (type === 'false_report') { sfx.error(); fx.noise = 1; fx.red = 0.6 * flashScale(); toast('Nothing there! System frozen for 5 seconds'); } // cả khi d.roam
  else if (type === 'brain_lost') { sfx.error(); toast(`Fly brain lost on CAM ${d.cam}`, 3000); if (d.cam === 1) brainLost1At = elapsed; } // Req 8.12, 8.15
  else if (type === 'spawn') {
    // Req 26.26: Anomaly CAM 1 xuất hiện → tiếng cổng/kẽo kẹt xa ngoài sân (không gian, nhỏ), không Toast.
    if (d.cam === 1 && game.cam1Rules()) music.micro?.play(TRACKS.gate_rattle ? 'gate_rattle' : 'creak_a', { route: 'spatial', pos: [-3, 1, -6], gain: 0.25 });
  }
  else if (type === 'passer_door') music.micro?.play('creak_b', { gain: 0.5 }); // Req 27.6: cửa sau hành lang CAM 2 (bus entity)
  // passer_start / passer_end: không Toast, không âm thanh (Req 27.12).
  else if (type === 'cam1_smash') { if (game.watching === 1) sfx.lensHit(); } // Req 26.8: tiếng va vào ống kính khi đang xem CAM 1
  else if (type === 'cam1_destroyed') {
    // Req 26.8: kính vỡ + impact; fx.noise giảm 3,3/giây nên về 0 trong ~0,3 giây (≤ 1 giây).
    sfx.smash(); fx.noise = 1; music.event('impact');
    toast('CAM 1 destroyed', 3000);
    // destroyCam1 phát brain_lost ngay trước sự kiện này; Toast chỉ có một ô nên hiện lại
    // "Fly brain lost on CAM 1" sau khi "CAM 1 destroyed" đủ 3 giây (Req 8.15 và 26.8 cùng thấy được).
    if (brainLost1At === elapsed) {
      const night = game.night;
      setTimeout(() => { if (game.status === 'playing' && game.night === night) toast('Fly brain lost on CAM 1', 3000); }, 3000);
    }
    brainLost1At = -1;
    if (mode === 'monitor') camMusic(activeCam); // Req 26.9: đang xem CAM 1 → lớp nhiễu 'dead1'
  }
  else if (type === 'cam4_destroyed') {
    sfx.smash(); fx.noise = 1; sfx.duckAmbience?.(1.0, 2000); music.event('impact');
    if (mode === 'monitor') music.setCamera(activeCam, true, !!game.cam1?.destroyed); // CAM 4: dư âm mất tín hiệu
  }
  else if (type === 'cam4_restored') { if (mode === 'monitor') music.setCamera(activeCam, false, !!game.cam1?.destroyed); toast('CAM 4 signal restored', 3000); }
  else if (type === 'roam_lunge') { sfx.scream(); fx.noise = 1; music.event('impact'); roamNoiseUntil = elapsed + LUNGE_HIT + LUNGE_HOLD; sfx.duckAmbience?.(1.0, 2200); } // Req 15.13
  else if (type === 'brain') {
    sfx.brainAlert();
    toast(`FLY BRAIN detected an anomaly on CAM ${d.cam}! (${game.reported}/${game.cfg.need})`, 3500);
  } else if (type === 'won') {
    stopGhost(); // Fly_Brain có thể đủ Quota trong lúc Ghost_Visit đang chạy
    sfx.win();
    setTimeout(() => {
      if (d.night >= 3) startEnding('good');
      else {
        setMode('screen');
        music.screen();
        showScreen({
          title: `END OF NIGHT ${d.night}`,
          text: 'Dawn breaks. Minh survived one more night.\nBut tomorrow night there will be more.',
          buttons: [{ label: `GO TO NIGHT ${d.night + 1}`, onClick: () => beginNight(d.night + 1) }],
        });
        // Night_Reveal (Req 25.7–25.9): Burnt_Notes giữa hai dòng mở đầu và dòng Brain_Charges, hiện ngay.
        const st = $('#screenText');
        const lines = nightReveal(d.night, true);
        if (lines) {
          const box = document.createElement('div');
          box.className = 'reveal';
          for (const line of lines) { const p = document.createElement('p'); p.textContent = line; box.appendChild(p); }
          st.appendChild(box);
        } else st.appendChild(document.createTextNode('\n'));
        st.appendChild(document.createTextNode(`Fly brain charges left: ${game.brainLeft}/${BRAIN_TOTAL}.`));
      }
    }, 900);
  } else if (type === 'lost') {
    stopGhost(); // Night kết thúc trong lúc Ghost_Visit đang chạy (be3 hoặc lý do khác)
    sfx.jumpscare();
    // be3: hình phạt Ghost_Jumpscare làm hết giờ, ở mọi Night (Req 29.13); be2: hết giờ đêm 3; be1: hết giờ đêm 1–2.
    const kind = d.reason === 'painting' ? 'be3' : d.night >= 3 ? 'be2' : 'be1';
    startEnding(kind, d.night);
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

let fearShake = 0; // độ run của camera phòng bảo vệ (0..1), làm mượt theo thời gian
let last = performance.now(), feedAcc = 0, elapsed = 0, roamNoiseUntil = 0;
const feedLast = {}; // lần vẽ cuối của mỗi camera (bản 2D)
let fpsLast = null, fpsSum = 0, thumbNext = 0; // fps ước lượng và ô nhỏ kế tiếp (bản 3D)
const fpsWin = [];
function frame(now) {
  perf.frameStart(now);
  // Khi paused: dt = 0 nên Game_Logic, sét và `elapsed` animation đều đứng yên; cảnh vẫn render dưới Pause_Menu.
  const dt = paused ? 0 : Math.min(0.1, (now - last) / 1000); last = now; elapsed += dt;
  const playing = !paused && game.status === 'playing' && ['room', 'rear', 'monitor'].includes(mode);
  const updatedThisFrame = playing && dt > 0; // khung này có gọi game.update(dt) (Req 29.22)
  if (playing) game.update(dt);
  // Warning_Sign: nhịp gõ/cười chỉ chạy khi không tạm dừng (Req 29.9)
  // Ghost_Warning bắt đầu khi AudioContext chưa có (chưa có cú chạm): bật Warning_Sign ngay khi âm thanh mở khóa.
  if (game.ghost?.phase === 'warning' && sfx.ctx && !sfx._ghost) sfx.ghostSignStart?.(game.ghost.sign);
  if (!paused) sfx.ghostSignTick?.(dt);
  // whisper_rev ở mốc 0,7 giây của Ghost_Jumpscare
  if (game.ghost?.phase === 'scare' && game.ghost.t >= 0.7 && !whisperDone) {
    music.micro?.play('whisper_rev', { route: 'spatial', pos: [0.2, 1.1, 2.2], gain: 0.3, rate: 0.8 });
    whisperDone = true;
  }

  // sét + sấm
  if (playing) {
    lightningTimer -= dt;
    if (lightningTimer <= 0) { fx.flash = 0.55 * flashScale(); thunderAt = elapsed + 0.7 + Math.random(); lightningTimer = 14 + Math.random() * 26; }
    if (thunderAt > 0 && elapsed >= thunderAt) { sfx.thunder(); thunderAt = -1; }
  }
  // Phase 3.3 rear-facing fear: định kỳ (không cố định, 8-16s) khi Minh ngồi quay lưng về ghế (mode 'room',
  // KHÔNG phải 'rear' vì đó là lúc đã quay đầu nhìn). Thuần presentation, dùng RNG riêng trong sfx, không
  // phải RNG gameplay, không có hậu quả luật chơi nào.
  if (playing && mode === 'room') {
    rearSoundTimer -= dt;
    // tiếng sau lưng tổng hợp cũ chỉ còn là dự phòng khi chưa nạp được soundscape (MicroDirector thay thế)
    if (rearSoundTimer <= 0) { if (!music.ready) sfx.maybeRearSound?.(); rearSoundTimer = 8 + Math.random() * 8; }
  }
  // Nhạc nền thích ứng: chỉ đọc thứ người chơi thấy (đêm, đồng hồ, ma ĐANG tiến tới trên camera đang xem).
  if (music.ready) {
    const ra = playing ? game.roam?.active : null;
    const seen = ra && mode === 'monitor' && ra.cam === activeCam;
    const steps = seen && ra.approach != null ? roamStepsDone(ra.approach) : 0;
    if (steps > roamStepsHeard) music.micro?.play('heavy_step', { route: 'cctv', gain: 0.5 + 0.12 * steps, rate: 0.85 }); // bước nặng mỗi lần ma nhảy tới (khớp Approach_Step), gần dần
    roamStepsHeard = steps;
    const turnNow = playing && mode === 'monitor' && activeCam === 4 && game.turnT > 0;
    if (turnNow && !cam4TurnHeard) {
      // tượng CAM 4 quay đầu: sáp nứt + khớp sáp từng tượng lệch nhịp trong ~35% đầu pha quay, rồi im bặt
      sfx.waxCrack();
      [0, 0.12, 0.27, 0.38, 0.5].forEach((d, k) => setTimeout(() => music.micro?.play(k % 2 ? 'wax_joint_b' : 'wax_joint_a', { route: 'cctv', gain: 0.45, rate: 0.85 + 0.05 * k }), d * 1000));
    }
    cam4TurnHeard = turnNow;
    const cfgD = game.cfg?.duration || 1;
    music.tick(paused ? 0 : Math.min(0.1, (now - lastMusicNow) / 1000), {
      playing, night: game.night, progress: 1 - game.timeLeft / cfgD, lowTime: game.timeLeft < 45,
      preScare: !!(seen && ra.approach != null),
      mode, cam: activeCam, suppress: !!(game.ghost || ra?.lunging != null), // MicroDirector: hoãn khi cú hù lớn đang chạy
    });
    sfx.setListenerYaw?.(look3d.yaw + look3d.turn);
  }
  lastMusicNow = now;
  fx.flash = Math.max(0, fx.flash - dt * 2.2);
  fx.noise = Math.max(0, fx.noise - dt * 3.3);
  if (elapsed < roamNoiseUntil) fx.noise = Math.max(fx.noise, 0.9); // Static_Effect nặng suốt Lunge
  fx.red = Math.max(0, fx.red - dt * 1.5);

  // fps ước lượng: trung bình trượt 1 giây trên Δt thật (Req 4.10)
  const rawDt = now - (fpsLast ?? now); fpsLast = now;
  if (rawDt > 0) { fpsWin.push(rawDt); fpsSum += rawDt; while (fpsSum > 1000 && fpsWin.length > 1) fpsSum -= fpsWin.shift(); }
  const fpsEst = fpsWin.length && fpsSum > 0 ? (fpsWin.length * 1000) / fpsSum : 60;

  // nội suy Pan_Angle (Req 4.11); không chạy khi paused
  if (!paused) {
    view.pan += (view.panTarget - view.pan) * Math.min(1, dt * 12);
    if (Math.abs(view.panTarget - view.pan) < 0.05) view.pan = view.panTarget;
  }

  perf.mark('feeds');
  const feedsOn = mode === 'monitor' || (use3d && (mode === 'room' || mode === 'rear'));
  const dur = game.cfg?.duration ?? NIGHT_TIME;
  // mỗi đêm chạy 00:00:00 -> 06:00:00 bất kể thời lượng (Req 4.8)
  const secs = game.status === 'playing' || game.status === 'won' ? gameClockSecs(dur, game.timeLeft ?? dur) : 0;
  const clock = `${pad(secs / 3600)}:${pad((secs / 60) % 60)}:${pad(secs % 60)}`;

  // Bản 3D: ô nhỏ luân phiên ceil(50 / fps) ô mỗi khung ở Default_View; ở Monitor_View camera đang xem
  // vẽ ô nhỏ mỗi khung rồi vẽ Main_Feed 1280x720 với zoom/pan (design đợt 2, mục 1–2).
  if (use3d && feedsOn && !paused) {
    feedAcc += dt;
    if (feedAcc >= 1 / 30) {
      feedAcc = 0;
      const nctx = noiseCanvas.getContext('2d');
      for (let i = 0; i < 90; i++) { const g = Math.floor(Math.random() * 140); nctx.fillStyle = `rgb(${g},${g},${g})`; nctx.fillRect(Math.random() * 64, Math.random() * 36, 8, 2); }
      room3d.screens.find((s) => s.cam === 0).mat.map.needsUpdate = true;
    }
    const monitor = mode === 'monitor';
    const list = [];
    // ô nhỏ cập nhật theo THỜI GIAN (tổng ~32 ô/giây chia cho các camera, ~8 Hz mỗi camera), không theo số khung: máy chậm không bị đẩy thêm tải
    thumbAcc = Math.min(0.25, thumbAcc + Math.max(0, rawDt) / 1000);
    const thumbInterval = thumbEveryN / 32, per = Math.min(2, Math.floor(thumbAcc / thumbInterval)); thumbAcc -= per * thumbInterval;
    for (let i = 0, guard = 0; i < per && guard < 5 && !ISO.has('nothumbs'); guard++) {
      thumbNext = (thumbNext % 5) + 1;
      if (monitor && thumbNext === activeCam) continue; // camera đang xem đã vẽ mỗi khung
      list.push(thumbNext); i++;
    }
    if (monitor) list.push(activeCam);
    for (const cam of list) {
      const sc = sceneOf(cam);
      const active = game.status === 'playing' && game.isActive(cam);
      const v = active ? game.visibility(cam) : 0;
      const state = game.status === 'playing' ? game.feedState(cam) : null;
      const isRec = cam === activeCam;
      const octx = sc.overlayCanvas.getContext('2d');
      octx.clearRect(0, 0, FW, FH);
      const mode1 = cam === 1 ? game.cam1Mode : undefined; // nhãn ô CAM 1: "CAM 01 - OUTDOOR" hoặc "CAM 1.1 - HIDDEN" (Req 26.16)
      if (active) overlay(octx, cam, clock, isRec, mode1);
      else {
        // CAM 4 luôn vẽ cảnh 3D nên cần lớp phủ đen che khi bị phá
        if (cam === 4) { octx.fillStyle = '#000'; octx.fillRect(0, 0, FW, FH); }
        drawNoSignal(octx, cam, elapsed, mode1);
      }
      sc.overlayTex.needsUpdate = true;
      sc.resetView(); // ô nhỏ luôn ở Default_View (Req 4.16)
      const dark = sc.render(v, elapsed, active, state) || 0;
      if (!(monitor && cam === activeCam)) continue;
      if (cam === 4) {
        const st4 = sc.steps?.() ?? 0; // tiếng chân sáp nặng mỗi lần tượng đặt chân xuống (khớp pha Walk)
        if (st4 > cam4StepsHeard) music.micro?.play('heavy_step', { route: 'cctv', gain: 0.35, rate: 0.8 + 0.1 * Math.random() });
        cam4StepsHeard = st4;
      }
      // Main_Feed
      const mctx = mainCctv.overlayCanvas.getContext('2d');
      mctx.setTransform(1, 0, 0, 1, 0, 0);
      mctx.clearRect(0, 0, mainCctv.width, mainCctv.height);
      if (active) {
        mctx.setTransform(mainCctv.width / FW, 0, 0, mainCctv.height / FH, 0, 0);
        overlay(mctx, cam, clock, true, mode1);
        mctx.setTransform(1, 0, 0, 1, 0, 0);
        sc.setView(view.zoom, cam === 3 ? view.pan : 0);
        mainCctv.render(sc.scene, sc.camera, mainCctv.overlayCanvas, v, dark);
        sc.resetView();
      } else {
        // No_Signal_Feed: vẽ noiseCanvas vào overlay, bỏ qua cảnh 3D
        mctx.imageSmoothingEnabled = false;
        mctx.drawImage(noiseCanvas, 0, 0, mainCctv.width, mainCctv.height);
        mctx.setTransform(mainCctv.width / FW, 0, 0, mainCctv.height / FH, 0, 0);
        drawNoSignal(mctx, cam, elapsed, mode1);
        mctx.setTransform(1, 0, 0, 1, 0, 0);
        mainCctv.render(null, null, mainCctv.overlayCanvas, false, 0);
      }
    }
  }

  // Bản 2D (?2d): 5 feed canvas, 30 khung/giây
  if (!use3d) feedAcc += dt;
  if (!use3d && feedAcc >= 1 / 30 && mode === 'monitor') {
    feedAcc = 0;
    for (let cam = 1; cam <= 5; cam++) {
      // camera đang xem vẽ 30 khung/giây, các màn hình nhỏ chỉ 10 khung/giây cho nhẹ máy
      const focus = cam === activeCam;
      if (!focus && elapsed - (feedLast[cam] ?? -1) < 0.1) continue;
      feedLast[cam] = elapsed;
      const active = game.status === 'playing' && game.isActive(cam);
      const v = active ? game.visibility(cam) : 0;
      drawFeed(feedCanvas[cam].getContext('2d'), cam, feedBg[cam], elapsed, v, mouse.nx, mouse.ny, active, clock, cam === activeCam, game.night, cam === 1 ? game.cam1Mode : undefined);
      feedTex[cam].needsUpdate = true;
    }
  }

  // HUD
  if (playing || ['room', 'rear', 'monitor'].includes(mode)) {
    const tl = Math.max(0, game.timeLeft ?? game.cfg?.duration ?? NIGHT_TIME);
    const timer = $('#timer');
    timer.textContent = `${pad(tl / 60)}:${pad(tl % 60)}`;
    timer.classList.toggle('low', tl < 30);
    $('#quota').textContent = `Reported ${game.reported ?? 0}/${game.cfg?.need ?? 0}`;
    $('#brainDots').textContent = '●'.repeat(game.brainLeft) + '○'.repeat(BRAIN_TOTAL - game.brainLeft);
    updateSlots();
    const para = (game.paralysis ?? 0) > 0;
    $('#btnReport').disabled = para;
    show($('#paralysis'), para);
    $('#paraSec').textContent = Math.ceil(game.paralysis ?? 0);
  }

  // Người chơi (Minh) run sợ khi có ma trong phòng bảo vệ: tượng cao sau lưng (đêm 3) hoặc Roaming_Scare ở CAM 5.
  // Ở phòng/quay lưng thì rung camera 3D; ở Monitor_View thì rung cả khung hình (xem cuối hàm).
  {
    const playingNow = game.status === 'playing';
    const roam5 = playingNow && game.roam?.active?.cam === 5 ? game.roam.active : null;
    const tallV = game.night === 3 && playingNow ? game.visibility(5) : 0;
    const fear = Math.max(
      tallV > 0.3 ? 0.35 + 0.4 * tallV : 0,
      roam5 ? (roam5.lunging != null ? 1 : roam5.approach != null ? 0.5 + 0.2 * roam5.approach : 0.3) : 0,
    );
    fearShake += (fear - fearShake) * (1 - Math.exp(-(fear > fearShake ? 10 : 3) * dt));
  }
  // góc nhìn phòng bảo vệ (bản 3D): xoay theo chuột, quay đầu 180 độ khi bấm nút
  if (use3d && (mode === 'room' || mode === 'rear')) {
    camXTarget = Math.max(-250, Math.min(250, camXTarget));
    const yawT = -(camXTarget / 250) * (70 * Math.PI / 180);
    const pitchT = -0.1 + (mode === 'room' && !modalOpen ? mouse.ny * 0.28 : 0);
    const turnT = mode === 'rear' ? Math.PI : 0;
    const a7 = 1 - Math.exp(-7 * dt), a5 = 1 - Math.exp(-5 * dt); // giảm chấn theo thời gian thật, không phụ thuộc FPS
    look3d.yaw += (yawT - look3d.yaw) * a7;
    look3d.pitch += (pitchT - look3d.pitch) * a7;
    look3d.turn += (turnT - look3d.turn) * a5;
    room3d.look(look3d.yaw, look3d.pitch, look3d.turn, paused ? 0 : fearShake);
    const tall = game.night === 3 && game.status === 'playing' && game.visibility(5) > 0.3;
    room3d.update(elapsed, { alerts: game.alerts, tall });
    // Ghost_Jumpscare: video phủ trên #gl; video lỗi/không sẵn sàng ⇒ dự phòng showGhost giãn trên PAINTING_EVENT giây
    const scare = game.status === 'playing' && game.ghost?.phase === 'scare';
    if (scare && ghostVidOn && ghostVid.state !== 'failed') {
      ghostVid.sync(game.ghost.t, updatedThisFrame, settings.reducedFlash);
      room3d.showGhost(false);
    } else {
      if (ghostVidOn) { ghostVid.stop(); ghostVidOn = false; } // lỗi giữa lượt: dự phòng tới hết lượt (Req 29.25)
      room3d.showGhost(scare, (game.ghost?.t ?? 0) * 3 / PAINTING_EVENT, flashScale());
    }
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
    if (!endAnim.hold) endAnim.t += dt;
    let done;
    if (end3d) {
      const sc = cams3d[5];
      sc.resetView();
      const info = sc.catchUpdate(endAnim.t);
      // tiếng lê xác: mỗi cú kéo mới phát một lần; tiếng ghế đổ: một lần khi ghế chạm sàn
      if (info.tug != null && info.tug !== endAnim.tug) { endAnim.tug = info.tug; sfx.scrape?.(info.tugDur); }
      if (info.chairFell && !endAnim.chairSnd) { endAnim.chairSnd = true; sfx.chairFall?.(); }
      if (info.step != null && info.step !== endAnim.step) { // ma-nơ-canh: chân chạm sàn + khớp kêu, nhịp không đều
        endAnim.step = info.step; sfx.jointClick();
        if (info.step % 2 === 0) music.micro?.play(['step_wood_1', 'step_wood_2', 'step_wood_3'][(info.step / 2) % 3], { route: 'cctv', gain: 0.6, rate: 0.8 });
      } // khớp ma-nơ-canh mỗi bước giật
      music.endingTick('be2', endAnim.t, 5.4 + BE2_DRAG_EXTRA);
      const MW = mainCctv.width, MH = mainCctv.height;
      const mctx = mainCctv.overlayCanvas.getContext('2d');
      mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.clearRect(0, 0, MW, MH);
      if (info.showRec) {
        mctx.setTransform(MW / FW, 0, 0, MH / FH, 0, 0);
        overlay(mctx, info.camNo ?? 5, '05:59:59', true);
        mctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      if (info.eyelid > 0.01) { // mí mắt khép/mở (POV của Minh)
        const h = (MH / 2) * info.eyelid;
        mctx.fillStyle = '#000';
        mctx.fillRect(0, 0, MW, h); mctx.fillRect(0, MH - h, MW, h);
        const gt = mctx.createLinearGradient(0, h, 0, h + 70); gt.addColorStop(0, 'rgba(0,0,0,0.9)'); gt.addColorStop(1, 'rgba(0,0,0,0)');
        mctx.fillStyle = gt; mctx.fillRect(0, h, MW, 70);
        const gb = mctx.createLinearGradient(0, MH - h, 0, MH - h - 70); gb.addColorStop(0, 'rgba(0,0,0,0.9)'); gb.addColorStop(1, 'rgba(0,0,0,0)');
        mctx.fillStyle = gb; mctx.fillRect(0, MH - h - 70, MW, 70);
      }
      if (info.caption) {
        mctx.font = 'italic 34px Georgia, serif'; mctx.textAlign = 'center';
        mctx.fillStyle = 'rgba(0,0,0,0.55)'; mctx.fillRect(0, MH - 120, MW, 64);
        mctx.fillStyle = '#e6e6e0'; mctx.fillText(info.caption, MW / 2, MH - 77);
        mctx.textAlign = 'start';
      }
      mainCctv.render(info.scene ?? sc.scene, info.cam, mainCctv.overlayCanvas, 1, 0);
      const dragEnd = 5.4 + BE2_DRAG_EXTRA; // cảnh kéo xác dài thêm, các mốc sau dời theo
      fx.noise = Math.max(fx.noise, endAnim.t < dragEnd ? 0.1 + Math.min(1, endAnim.t / 5.4) * 0.4 : 0.05);
      if (!endAnim.flashed && endAnim.t > dragEnd - 0.1) { endAnim.flashed = true; fx.flash = flashScale(); }
      done = endAnim.t >= ENDINGS.be2.duration + BE2_DRAG_EXTRA;
    } else if (endAnim.kind === 'good' && goodVideoState !== 'failed') {
      const ctx = $('#endCanvas').getContext('2d');
      if (goodVideo.readyState >= 2) ctx.drawImage(goodVideo, 0, 0, 1280, 720);
      else { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1280, 720); }
      done = goodVideoState === 'done';
    } else {
      const ctx = $('#endCanvas').getContext('2d');
      done = drawEnding(ctx, endAnim.kind, endAnim.t, { cam5: feedBg[5], reducedFlash: settings.reducedFlash });
    }
    if (endAnim.kind === 'be2' && !endAnim.sfxDone && endAnim.t > 4.7) { sfx.jumpscare(); endAnim.sfxDone = true; }
    if (endAnim.kind === 'be3' && !endAnim.sfxDone && endAnim.t > 0.2) { sfx.jumpscare(); endAnim.sfxDone = true; }
    if (endAnim.kind === 'good' && !endAnim.sfxDone) { endAnim.sfxDone = true; } // không nhạc chiến thắng: dế rạng sáng (music.ending)
    if (done && !endAnim.shown) { endAnim.shown = true; finishEnding(); }
  }

  // render
  perf.mark('render');
  quality?.update(fpsEst, now, !paused && ['room', 'rear', 'monitor'].includes(mode));
  const u = post.material.uniforms;
  u.time.value = elapsed; u.noise.value = Math.min(1, fx.noise + 0.03);
  u.flash.value = fx.flash; u.red.value = fx.red; u.shake.value = fx.noise;
  u.calm.value = mode === 'monitor' ? 1 : 0; // CRT nhẹ hơn ở Monitor_View (Req 18.1)
  // Monitor_View: rung cả khung hình như Minh run (phóng 4% để không lộ mép đen)
  const fs = mode === 'monitor' && !paused ? fearShake : 0;
  if (fs > 0.001) {
    const k = fs * 0.012;
    post.position.set((Math.sin(elapsed * 47) + Math.sin(elapsed * 31.7)) * k, (Math.sin(elapsed * 53) + Math.cos(elapsed * 37.3)) * k, 0);
    post.rotation.z = Math.sin(elapsed * 43) * 0.01 * fs;
    post.scale.setScalar(1.04);
  } else { post.position.set(0, 0, 0); post.rotation.z = 0; post.scale.setScalar(1); }
  if (mode !== 'ending' && cam5Dirty) { cams3d[5]?.catchReset?.(); cam5Dirty = false; end3d = false; }
  if ((mode !== 'ending' || end3d) && !['click', 'intro', 'warning'].includes(mode)) {
    const scene = mode === 'monitor' || mode === 'ending' ? monScene : mode === 'rear' ? rearScene : roomScene;
    perf.gpuBegin();
    renderer.setRenderTarget(rt);
    if (use3d && (mode === 'room' || mode === 'rear')) renderer.render(room3d.scene, room3d.camera);
    else renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
    perf.gpuEnd();
  }
  perf.frameEnd();
  requestAnimationFrame(frame);
}

// ---------- Chuột & phím ----------
const raycaster = new THREE.Raycaster();
function updateHover() {
  if (mode !== 'room' || modalOpen || paused) { hovered = null; hoveredId = null; room3d?.setHover(null); show(tip, false); return; }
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
  if ((mode === 'room' || mode === 'rear') && !modalOpen && !paused) camXTarget = mouse.nx * 250;
});
$('#gl').addEventListener('click', () => {
  if (paused) return; // Req 20.2
  if (game.ghost?.phase === 'scare') return; // Ghost_Jumpscare: bỏ qua click Interactable (Req 29.12)

  const id = use3d ? hoveredId : hovered?.userData.hotspot.id;
  if (mode === 'room' && id && !modalOpen) activate(id);
});

const keys = new Set();
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (settingsOpen) { if (k === 'escape') closeSettings(); return; }
  // Req 20.2, 20.3: trong lúc dừng chỉ phản hồi phím P (Esc đóng Settings đã xử lý ở trên).
  if (paused) { if (k === 'p' && !e.repeat) { sfx.click(); resume(); } return; }
  if (k === 'p' && !e.repeat) { pause(); return; }
  if (k === 'escape') {
    if (modalOpen) closeModal();
    else if (mode === 'monitor') setMode('room');
    return;
  }
  if (modalOpen) return;
  if (mode === 'monitor') {
    if (k >= '1' && k <= '5') selectCam(Number(k));
    else if (k === ' ' || k === 'enter') { e.preventDefault(); onReport(); }
    // Xoay chỉ cho CAM 3 đang hoạt động (Req 4.11, 4.12); camera khác bỏ qua.
    else if (k === 'a' || k === 'arrowleft' || k === 'd' || k === 'arrowright') {
      e.preventDefault();
      if (activeCam === 3 && game.isActive(3)) view.panTarget = clampPan(view.panTarget, (k === 'a' || k === 'arrowleft') ? -PAN_STEP : PAN_STEP);
    } else if (k === 'w') {
      if (game.isActive(activeCam)) { view.zoom = 2; fx.noise = Math.max(fx.noise, 0.3); } // Req 4.13
    } else if (k === 's') {
      if (view.zoom !== 1) fx.noise = Math.max(fx.noise, 0.3);
      view.zoom = 1; // Req 4.14; không quay đầu ở Monitor_View (Req 2.3)
    }
  } else if (mode === 'room' || mode === 'rear') {
    if (k === 'a' || k === 'arrowleft') camXTarget -= 60;
    else if (k === 'd' || k === 'arrowright') camXTarget += 60;
    else if (k === 's') $('#btnTurn').click();
  }
});

// ---------- Chế độ thử nhanh: mở bằng #night=2&scene=monitor&cam=1&anom=1,3 ----------
// Thêm: v2=age,sex,form,pos (biến thể CAM 2), v3=eyes|body|pose|intrude,N hoặc v3=swap,a,b (CAM 3),
// v4=axe|swap|move[,a,b,spot] (CAM 4), cam4=destroyed, roam=N (1|2|3|5),
// cam1=smash (Anomaly CAM 1 gốc vào thẳng Cam1_Smash, smashT = 0) | cam1=destroyed (CAM1_Destroyed ngay đầu Night);
// cả hai chỉ chạy ở night=1|2 với CAM 1 gốc. cam1mode=hidden: Night dùng Hidden_Camera (CAM 1.1).
// painting=1 (mọi Night: CAM 3 chạm CAM3_DEADLINES → Ghost_Trigger 'late'),
// ghost=laugh|knock|scare (mọi Night: Ghost_Visit nguồn 'debug' ngay; scare vào Rear_View rồi Ghost_Jumpscare),
// end=be1|be2|be3|good[&t=giây].
function debugBoot() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (![...p.keys()].length) return false;
  // Logo OVERTIME (design 20.5): logo=intro đi đủ trình tự Click → Intro → Warning → Start;
  // logo=menu vào Start_Screen ngay; logo=end&kind=be1|be2|be3|good hiện Ending_Screen ngay (bỏ hoạt cảnh).
  // logoimg=full|none chỉ đổi loadLogoImages ở boot, không tự vào chế độ thử nhanh.
  const logo = p.get('logo');
  if (logo === 'intro') return false;
  if (logo === 'menu') { showMainMenu(); return true; }
  if (logo === 'end') {
    const kind = ['be1', 'be2', 'be3', 'good'].includes(p.get('kind')) ? p.get('kind') : 'be1';
    setMode('ending'); show($('#endCanvas'), false); // không có hoạt cảnh phía sau
    endAnim = { kind, t: ENDINGS[kind].duration, shown: true, retry: Number(p.get('night') || 1), sfxDone: true, flashed: true, hold: true };
    finishEnding();
    endAnim = null; // frame loop không vẽ/phát hoạt cảnh (video be1/good) phía sau Ending_Screen
    return true;
  }
  if ([...p.keys()].every((k) => k === 'logoimg')) return false;
  const night = Number(p.get('night') || 1);
  if (p.get('end')) { startEnding(p.get('end'), night); endAnim.t = Number(p.get('t') || 0); endAnim.hold = p.get('hold') === '1'; return true; }
  game.newGame();
  // cam1mode=hidden: đặt trước startNight để cam1ModeAtStart (RETRY) cũng là 'hidden' (Req 26.14).
  if (p.get('cam1mode') === 'hidden') { game.cam1Mode = 'hidden'; game.cam1ModeAtStart = 'hidden'; game.hiddenSinceNight = night; }
  lockStaffPhoto(night); // cùng bước chốt Staff_Photo như enterNight (Req 25.2–25.5)
  game.startNight(night);
  game.spawnTimer = 9999;
  // Cùng dạng Anomaly mà Game.update sinh ra (variant chọn bằng pickVariant).
  const debugAnom = (cam) => {
    const a = { age: 2, caught: false, seenAt: null, variant: game.pickVariant(cam), stage: null, watchT: 0 };
    game.anomalies.set(cam, a);
    return a;
  };
  for (const c of (p.get('anom') || '').split(',').filter(Boolean)) debugAnom(Number(c));
  // turn4=1: vào thẳng pha tượng CAM 4 quay đầu (cam4turn) để xem/kiểm tra xương Head.
  if (p.get('turn4') === '1') { const a = game.anomalies.get(4) ?? debugAnom(4); a.stage = 'cam4turn'; game.turnT = 0; }
  // v2=age,sex,form,pos: ghi đè biến thể CAM 2 (trường để trống hoặc sai thì giữ giá trị ngẫu nhiên).
  if (p.get('v2')) {
    const v = (game.anomalies.get(2) ?? debugAnom(2)).variant;
    const [age, sex, form, pos] = p.get('v2').split(',');
    if (CAM2_AGES.includes(age)) v.age = age;
    if (CAM2_SEXES.includes(sex)) v.sex = sex;
    if (CAM2_FORMS.includes(form)) v.form = form;
    const pi = Number(pos);
    if (pos !== undefined && pos !== '' && Number.isInteger(pi) && pi >= 0 && pi < CAM2_POSITIONS.length) v.pos = pi;
  }
  // Ghi đè cặp chỉ số a,b trong [lo, hi); thiếu/sai/bằng skip thì giữ giá trị do pickVariant chọn;
  // nếu sau khi lọc a===b thì giữ nguyên cả cặp.
  const overridePair = (v, sa, sb, lo, hi, skip) => {
    const idx = (s) => { const n = Number(s); return s !== undefined && s !== '' && Number.isInteger(n) && n >= lo && n < hi && n !== skip ? n : null; };
    const a = idx(sa) ?? v.a, b = idx(sb) ?? v.b;
    if (a !== b) { v.a = a; v.b = b; }
  };
  // v3=eyes,N | body,N | pose,N | intrude,N | swap,a,b: ép biến thể CAM 3.
  // eyes|body|pose: N ∈ CAM3_FIGURES, b = N; intrude: N ∈ CAM3_SCENES, b = CAM3_INTRUDER_SRC[N];
  // swap: a ≠ b ∈ 0..CAM3_PORTRAITS-1 (thiếu/sai thì giữ cặp ngẫu nhiên).
  // type sai, hoặc N có nhưng sai nhóm → bỏ qua cả override, giữ biến thể pickVariant đã chọn.
  // Không có N (vd v3=pose) → ép type; a hiện tại sai nhóm thì chọn ngẫu nhiên trong nhóm đúng.
  if (p.get('v3')) {
    const v = (game.anomalies.get(3) ?? debugAnom(3)).variant;
    const [type, a, b] = p.get('v3').split(',');
    if (type === 'swap') {
      v.type = 'swap';
      overridePair(v, a, b, 0, CAM3_PORTRAITS);
      // Biến thể cũ loại figure có a === b: tách ra để swap hợp lệ.
      if (v.a === v.b) v.b = (v.a + 1) % CAM3_PORTRAITS;
    } else if (CAM3_TYPES.includes(type)) {
      const group = type === 'intrude' ? CAM3_SCENES : CAM3_FIGURES;
      const hasN = a !== undefined && a !== '';
      const n = Number(a);
      if (!hasN || group.includes(n)) {
        v.type = type;
        if (hasN) v.a = n;
        else if (!group.includes(v.a)) v.a = group[game.pickIndex(group.length)];
        v.b = type === 'intrude' ? CAM3_INTRUDER_SRC[v.a] : v.a;
      }
    }
  }
  // v4=type[,a,b,spot]: ép biến thể CAM 4 (type ∈ axe|swap|move, a,b ∈ CAM4_MOVABLE, spot ∈ 0..CAM4_SPOTS-1).
  // a hoặc b = CAM4_FIXED (ngựa) bị bỏ qua, giữ giá trị đã sinh, nên ngựa không bao giờ bị di chuyển.
  if (p.get('v4')) {
    const v = (game.anomalies.get(4) ?? debugAnom(4)).variant;
    const [type, a, b, spot] = p.get('v4').split(',');
    if (CAM4_TYPES.includes(type)) v.type = type;
    overridePair(v, a, b, 1, 8, CAM4_FIXED); // miền 1..7 (hi loại trừ) trừ CAM4_FIXED = CAM4_MOVABLE
    const si = Number(spot);
    if (spot !== undefined && spot !== '' && Number.isInteger(si) && si >= 0 && si < CAM4_SPOTS.length) v.spot = si;
  }
  for (const c of (p.get('arm') || '').split(',').filter(Boolean)) game.armed.add(Number(c));
  // cam4=destroyed: CAM4_Destroyed + outage 60 giây; roam=N cần CAM 4 bị phá nên tự phá nếu chưa.
  const roamCam = Number(p.get('roam') || 0);
  if (p.get('cam4') === 'destroyed' || roamCam) game.destroyCam4();
  if (roamCam) {
    if (ROAM_CAMS.includes(roamCam) && game.isFree(roamCam)) game.show(roamCam, 'main');
    else console.warn(`[debug] roam=${roamCam}: không phải Free_Camera trong ${ROAM_CAMS}`);
  }
  // cam1=smash|destroyed: luật CAM 1 gốc chỉ có ở Đêm 1–2 với Cam1_Mode gốc (Req 26.2, 26.23).
  const cam1Param = p.get('cam1');
  let cam1Smash = false;
  if (cam1Param === 'smash' || cam1Param === 'destroyed') {
    if (!game.cam1Rules()) console.warn(`[debug] cam1=${cam1Param} chỉ chạy ở night=1|2 với CAM 1 gốc`);
    else if (cam1Param === 'destroyed') game.destroyCam1();
    else {
      // Không chờ CAM1_DEADLINE: Anomaly CAM 1 (tạo mới nếu chưa có) vào thẳng Cam1_Smash.
      const a = game.anomalies.get(1) ?? debugAnom(1);
      Object.assign(a, { caught: false, stage: 'cam1smash' });
      game.cam1.smashT = 0;
      cam1Smash = true;
    }
  }
  // passer=1: Corridor_Passer chạy ngay (chỉ sau cam1=destroyed, Đêm 1–2; destroyCam1 tạo game.passer).
  if (p.get('passer') === '1') {
    if (game.passer && game.night <= 2) game.passer.next = 0;
    else console.warn('[debug] passer=1 cần cam1=destroyed và night=1|2');
  }
  $('#night').textContent = `NIGHT ${game.night}`;
  activeCam = Number(p.get('cam') || 1);
  const scene = p.get('scene') || 'room';
  if (scene === 'monitor') enterMonitor(); else setMode(scene);
  // Phát sau khi vào cảnh để game.watching đúng: đang xem CAM 1 thì nghe tiếng va ống kính (Req 26.8).
  if (cam1Smash) game.emit('cam1_smash', { cam: 1 });
  if (p.get('modal')) activate(p.get('modal'));
  // painting=1 (mọi Night): Anomaly CAM 3 chạm CAM3_DEADLINES[night] → lần update kế tiếp đi qua
  // applyCam3Rule và trigger('late') như bình thường.
  if (p.get('painting') === '1') {
    const a = game.anomalies.get(3) ?? debugAnom(3);
    Object.assign(a, { caught: false, stage: null, age: CAM3_DEADLINES[game.night] });
  }
  // ghost=laugh|knock|scare (mọi Night): Ghost_Visit nguồn 'debug' ngay (Req 29.19); scare quay ra sau trước.
  const ghostKind = p.get('ghost');
  if (['laugh', 'knock', 'scare'].includes(ghostKind)) {
    // Trình duyệt chặn âm thanh tới cú chạm đầu tiên: chưa có AudioContext thì chờ cú chạm rồi mới gọi ma nữ,
    // để Warning_Sign (6 giây) không trôi qua trong im lặng.
    const fire = () => { if (ghostKind === 'scare') setMode('rear'); game.debugGhost(ghostKind); };
    if (sfx.ctx) fire();
    else {
      toast('Click anywhere to start the ghost test', 4000);
      const once = () => { ['pointerdown', 'keydown'].forEach((e) => window.removeEventListener(e, once)); setTimeout(fire, 0); };
      ['pointerdown', 'keydown'].forEach((e) => window.addEventListener(e, once));
    }
  }
  return true;
}

window.__game = { game, sfx, fx, settings, setReducedFlash, openSettings, closeSettings, pause, resume, get mode() { return mode; }, get paused() { return paused; } };

// logoimg=full|none giả lập thiếu ảnh (Req 28.15); không có tham số thì 'auto'
const debugLogoImg = ['full', 'none'].includes(new URLSearchParams(location.hash.slice(1)).get('logoimg'))
  ? new URLSearchParams(location.hash.slice(1)).get('logoimg') : 'auto';
loadLogoImages(debugLogoImg);
if (!debugBoot()) showClickToStart();
requestAnimationFrame(frame);

