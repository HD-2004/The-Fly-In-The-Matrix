// Cảnh 3D dựng hoàn toàn bằng code: phòng bảo vệ và CAM 4.
// Lưu ý: ColorManagement tắt (xem main.js), mọi màu là giá trị thô như các cảnh 2D.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mkCanvas, rng, grain, stains } from './art.js';

// Nếu có file public/assets/victorian_lady.glb / victorian_gent.glb thì thay hình nhân dựng bằng code.
async function tryLoadGlb(url) {
  try {
    const head = await fetch(url, { method: 'HEAD' });
    if (!head.ok || (head.headers.get('content-type') || '').includes('text/html')) return null;
    return (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url)).scene;
  } catch (err) { console.warn('GLB lỗi', url, err); return null; }
}

const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const rad = (d) => (d * Math.PI) / 180;

function ctex(canvas, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 4;
  return t;
}

// ---------- Vật liệu vẽ bằng code ----------
function wallCanvas() {
  const c = mkCanvas(512, 512), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#26382c'); g.addColorStop(1, '#16221a');
  x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  x.fillStyle = 'rgba(0,0,0,0.25)'; for (let i = 0; i < 4; i++) x.fillRect(i * 128, 0, 3, 512);
  stains(x, 512, 512, 3, 18, '0,0,0', 0.4);
  grain(x, 512, 512, 4, 3000, 0.1);
  return c;
}
function floorCanvas() {
  const c = mkCanvas(512, 512), x = c.getContext('2d');
  x.fillStyle = '#1b1f1c'; x.fillRect(0, 0, 512, 512);
  const r = rng(9);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const v = 28 + r() * 16;
    x.fillStyle = `rgb(${v},${v + 4},${v})`; x.fillRect(i * 128 + 2, j * 128 + 2, 124, 124);
  }
  stains(x, 512, 512, 6, 14, '0,0,0', 0.35);
  grain(x, 512, 512, 7, 2500, 0.1);
  return c;
}
function woodCanvas(base = '#2a1d12') {
  const c = mkCanvas(512, 512), x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 512, 512);
  const r = rng(21);
  for (let i = 0; i < 8; i++) {
    x.fillStyle = `rgba(0,0,0,${0.15 + r() * 0.25})`; x.fillRect(0, i * 64, 512, 3);
    for (let n = 0; n < 40; n++) { x.fillStyle = `rgba(255,220,170,${r() * 0.06})`; x.fillRect(r() * 512, i * 64 + r() * 64, 40 + r() * 120, 1); }
  }
  grain(x, 512, 512, 22, 2000, 0.1);
  return c;
}
function signCanvas() {
  const c = mkCanvas(512, 360), x = c.getContext('2d');
  x.fillStyle = '#b9b9b0'; x.fillRect(0, 0, 512, 360);
  x.strokeStyle = '#222'; x.lineWidth = 8; x.strokeRect(10, 10, 492, 340);
  x.fillStyle = '#7a0a0a'; x.fillRect(24, 24, 464, 70);
  x.fillStyle = '#f0e8e0'; x.font = 'bold 44px Arial'; x.textAlign = 'center'; x.fillText('CẢNH BÁO', 256, 76);
  x.fillStyle = '#1a1a1a'; x.font = 'bold 28px Arial';
  ['HỆ THỐNG NÃO RUỒI', 'ĐANG HOẠT ĐỘNG', 'NĂNG LƯỢNG CHỈ ĐỦ', '5 LẦN. KHÔNG SẠC LẠI.'].forEach((t, i) => x.fillText(t, 256, 140 + i * 42));
  grain(x, 512, 360, 31, 1200, 0.2);
  return c;
}

// ---------- Ma-nơ-canh có khớp ----------
function limbGeo(len, r) {
  const g = new THREE.CylinderGeometry(r, r * 0.85, len, 10);
  g.translate(0, -len / 2, 0);
  return g;
}

// Trang phục thời Victoria: 'lady' (váy phồng, corset, mũ) hoặc 'gent' (áo đuôi tôm, mũ chóp).
function dressVictorian(m, kind, T) {
  const cloth = new THREE.MeshStandardMaterial({ color: kind === 'lady' ? 0x6a5870 : 0x55555c, roughness: 0.9, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ color: 0xcfc8b8, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2c30, roughness: 0.7 });
  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); parent.add(o); return o; };
  const root = m.group;
  // ống tay áo
  for (const side of ['L', 'R']) {
    const { sh, el } = m.arms[side];
    add(sh, limbGeo(0.3 * T, 0.062), cloth);
    add(el, limbGeo(0.28 * T, 0.052), cloth);
    if (kind === 'lady') add(sh, new THREE.SphereGeometry(0.09, 10, 8), cloth, 0, -0.04, 0); // tay phồng
    add(el, new THREE.CylinderGeometry(0.056, 0.056, 0.03, 10), trim, 0, -0.27 * T, 0); // cổ tay áo
  }
  // cổ áo + đầu
  add(m.neck, new THREE.CylinderGeometry(0.058, 0.066, 0.1 * T, 10), trim, 0, 0.05 * T, 0);
  if (kind === 'lady') {
    const skirt = new THREE.LatheGeometry([
      [0.01, 1.02], [0.15, 1.0], [0.22, 0.9], [0.4, 0.62], [0.58, 0.3], [0.66, 0.04], [0.66, 0.0],
    ].map(([r, y]) => new THREE.Vector2(r, y * T)), 24);
    add(root, skirt, cloth);
    const bodice = add(root, new THREE.CylinderGeometry(0.2, 0.12, 0.56 * T, 14), cloth, 0, 1.22 * T, 0);
    bodice.scale.z = 0.66;
    add(root, new THREE.TorusGeometry(0.14, 0.018, 6, 16), trim, 0, 1.0 * T, 0).rotation.x = Math.PI / 2; // thắt eo
    // mũ nhỏ có vành
    add(m.head, new THREE.CylinderGeometry(0.17, 0.17, 0.012, 20), cloth, 0, 0.17, 0);
    add(m.head, new THREE.CylinderGeometry(0.1, 0.12, 0.08, 16), cloth, 0, 0.22, 0);
    add(m.head, new THREE.SphereGeometry(0.03, 8, 6), trim, 0.1, 0.25, 0);
  } else {
    const coat = add(root, new THREE.CylinderGeometry(0.2, 0.17, 0.58 * T, 14), cloth, 0, 1.2 * T, 0);
    coat.scale.z = 0.68;
    add(root, new THREE.CylinderGeometry(0.17, 0.24, 0.56 * T, 14, 1, true), cloth, 0, 0.74 * T, 0).scale.z = 0.7; // vạt áo dài
    add(root, new THREE.BoxGeometry(0.1, 0.34 * T, 0.02), trim, 0, 1.28 * T, 0.12); // ngực áo sơ mi
    add(root, new THREE.BoxGeometry(0.1, 0.05, 0.03), dark, 0, 1.43 * T, 0.12); // nơ cổ
    for (const sx of [-1, 1]) add(root, limbGeo(0.5 * T, 0.072), dark, sx * 0.1, 0.5 * T, 0); // quần
    // mũ chóp
    add(m.head, new THREE.CylinderGeometry(0.15, 0.15, 0.012, 20), dark, 0, 0.16, 0);
    add(m.head, new THREE.CylinderGeometry(0.095, 0.1, 0.22, 18), dark, 0, 0.27, 0);
    add(m.head, new THREE.CylinderGeometry(0.1, 0.1, 0.03, 18), trim, 0, 0.19, 0);
  }
}

export function createMannequin({ tall = 1, tone = 0xd2d0c6, kind = null } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: tone, roughness: 0.55, metalness: 0.05 });
  const jmat = new THREE.MeshStandardMaterial({ color: 0x54524b, roughness: 0.7 });
  const T = tall;
  const root = new THREE.Group();
  const add = (parent, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); return o; };

  // chân
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(sx * 0.1, 0.92 * T, 0); root.add(hip);
    add(hip, limbGeo(0.92 * T, 0.062), mat);
    add(hip, new THREE.SphereGeometry(0.058, 10, 8), jmat, 0, -0.46 * T, 0);
  }
  add(root, new THREE.BoxGeometry(0.32, 0.16, 0.2), mat, 0, 0.94 * T, 0); // hông
  const torso = add(root, new THREE.CylinderGeometry(0.19, 0.14, 0.56 * T, 12), mat, 0, 1.2 * T, 0);
  torso.scale.z = 0.62;
  // cổ + đầu
  const neck = new THREE.Group(); neck.position.set(0, 1.48 * T, 0); root.add(neck);
  add(neck, new THREE.CylinderGeometry(0.045, 0.05, 0.1 * T, 8), jmat, 0, 0.05 * T, 0);
  const head = new THREE.Group(); head.position.set(0, 0.1 * T, 0); neck.add(head);
  const skull = add(head, new THREE.SphereGeometry(0.115, 14, 12), mat, 0, 0.09, 0);
  skull.scale.set(0.82, 1.08, 0.92);
  // tay
  const arms = {};
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const sh = new THREE.Group(); sh.position.set(sx * 0.225, 1.44 * T, 0); root.add(sh);
    add(sh, new THREE.SphereGeometry(0.058, 10, 8), jmat);
    add(sh, limbGeo(0.3 * T, 0.045), mat);
    const el = new THREE.Group(); el.position.y = -0.3 * T; sh.add(el);
    add(el, new THREE.SphereGeometry(0.05, 10, 8), jmat);
    add(el, limbGeo(0.28 * T, 0.04), mat);
    const hand = new THREE.Group(); hand.position.y = -0.28 * T; el.add(hand);
    add(hand, new THREE.SphereGeometry(0.052, 10, 8), mat);
    arms[side] = { sh, el, hand };
  }
  const out = { group: root, head, neck, arms };
  if (kind) dressVictorian(out, kind, T);
  return out;
}

export function poseMannequin(m, { shL = [0, 0.08], elL = 0, shR = [0, -0.08], elR = 0, headY = 0, headX = 0, yaw = 0 }) {
  m.arms.L.sh.rotation.set(shL[0], 0, shL[1]); m.arms.L.el.rotation.set(elL, 0, 0);
  m.arms.R.sh.rotation.set(shR[0], 0, shR[1]); m.arms.R.el.rotation.set(elR, 0, 0);
  m.head.rotation.set(headX, headY, 0);
  m.group.rotation.y = yaw;
}

function makeAxe() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.95, 8), new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.9 }));
  handle.position.y = 0.28; g.add(handle);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.17, 0.03), new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.35, metalness: 0.7 }));
  blade.position.set(0.12, 0.66, 0); g.add(blade);
  return g;
}

// ====================== CAM 4: phòng hình sáp ======================
export function createCam4(renderer) {
  const W = 384, H = 216;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060706);
  scene.fog = new THREE.Fog(0x060706, 6, 16);
  const camera = new THREE.PerspectiveCamera(56, W / H, 0.1, 40);
  camera.position.set(2.6, 4.7, 3.8);
  camera.lookAt(-0.2, 0.7, -1.7);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 12), new THREE.MeshStandardMaterial({ map: ctex(woodCanvas('#3a2a1a'), 5, 4), roughness: 0.6 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -1); scene.add(floor);
  const wallMat = new THREE.MeshStandardMaterial({ map: ctex(wallCanvas(), 3, 1), roughness: 1 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(14, 4.5), wallMat); back.position.set(0, 2.25, -5); scene.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.5), wallMat); left.rotation.y = Math.PI / 2; left.position.set(-6, 2.25, -1); scene.add(left);
  const right = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.5), wallMat); right.rotation.y = -Math.PI / 2; right.position.set(6, 2.25, -1); scene.add(right);

  scene.add(new THREE.AmbientLight(0x8a9a8e, 1.3));
  const spot = new THREE.SpotLight(0xdde8dc, 90, 18, 0.9, 0.7, 1.6);
  spot.position.set(1.5, 5, 1.5); spot.target.position.set(0.3, 0, -2); scene.add(spot, spot.target);
  const moon = new THREE.PointLight(0x7080a0, 5, 12, 1.5); moon.position.set(5, 3, -2); scene.add(moon);

  // 8 tượng sáp: [x, z, yaw, tư thế]
  const R = rng(77);
  const defs = [
    [-3.6, -3.1, 0.5, null], // tượng góc tối cầm rìu
    [-1.7, -3.7], [0.1, -3.3], [2.0, -3.7],
    [-2.2, -0.7], [0.9, -0.9], [3.3, -2.0], [3.0, 0.1],
  ];
  const statues = defs.map(([x, z, yaw], i) => {
    const m = createMannequin({ tall: 0.97 + R() * 0.08, kind: i % 2 === 0 ? 'gent' : 'lady' });
    m.group.position.set(x, 0, z);
    scene.add(m.group);
    if (i > 0) {
      poseMannequin(m, {
        shL: [(R() - 0.5) * 1.1, 0.08 + R() * 0.35], elL: -R() * 1.1,
        shR: [(R() - 0.5) * 1.1, -0.08 - R() * 0.35], elR: -R() * 1.1,
        headY: (R() - 0.5) * 0.7, headX: (R() - 0.5) * 0.2, yaw: (R() - 0.5) * 0.9,
      });
    }
    return m;
  });
  const base = import.meta.env.BASE_URL + 'assets/';
  const fallback = tryLoadGlb(base + 'victorian_model.glb'); // 1 model dùng chung nếu thiếu file riêng
  for (const kind of ['lady', 'gent']) {
    tryLoadGlb(base + 'victorian_' + kind + '.glb').then(async (own) => {
      const src = own || await fallback;
      console.warn('GLB nạp xong', kind, !!src);
      if (!src) return;
      statues.forEach((m, i) => {
        if (i === 0 || (i % 2 === 0 ? 'gent' : 'lady') !== kind) return; // tượng cầm rìu giữ bản code (còn khớp tay)
        const g = src.clone(true);
        const box = new THREE.Box3().setFromObject(g);
        const s = 1.75 / Math.max(0.01, box.max.y - box.min.y);
        g.scale.setScalar(s); g.position.y = -box.min.y * s;
        g.rotation.y = (i * 0.9) % 6.28;
        m.group.children.slice().forEach((c) => c.removeFromParent());
        m.group.add(g);
      });
    });
  }
  // bụi lơ lửng trong chùm đèn
  const dustN = 260, dustPos = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) { dustPos[i * 3] = (R() - 0.5) * 8; dustPos[i * 3 + 1] = R() * 4; dustPos[i * 3 + 2] = -5 + R() * 9; }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xdfe8df, size: 0.012, transparent: true, opacity: 0.5, depthWrite: false })));

  const axeMan = statues[0];
  const axe = makeAxe(); axeMan.arms.R.hand.add(axe);

  function poseAxe(e) {
    const shRx = lerp(-0.12, -2.55, e), elRx = lerp(-0.45, -0.45, e);
    const shLx = lerp(0.1, -2.3, e);
    poseMannequin(axeMan, {
      shR: [shRx, lerp(-0.1, -0.12, e)], elR: elRx,
      shL: [shLx, lerp(0.1, -0.3, e)], elL: lerp(0, -0.6, e),
      headY: lerp(0.5, 0, e), headX: lerp(0, 0.15, e), yaw: lerp(0.5, 0.2, e),
    });
    axe.rotation.set(-(shRx + elRx) + lerp(0, -0.55, e), 0, 0);
  }
  poseAxe(0);

  // Qua hậu kỳ CCTV (xám xanh) rồi vẽ lớp chữ lên trên
  const rtRaw = new THREE.WebGLRenderTarget(W, H);
  const rtOut = new THREE.WebGLRenderTarget(W, H);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { t: { value: rtRaw.texture } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D t; varying vec2 vUv;
      void main(){ vec3 c = texture2D(t, vUv).rgb; float g = dot(c, vec3(0.3, 0.59, 0.11));
        g = pow(clamp(g * 1.5, 0.0, 1.0), 0.85); gl_FragColor = vec4(g * 0.82, g, g * 0.86, 1.0); }`,
  }));
  const postScene = new THREE.Scene(); postScene.add(quad);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const overlayCanvas = mkCanvas(512, 288); // lớp chữ giữ 512x288
  const overlayTex = new THREE.CanvasTexture(overlayCanvas);
  const overlayScene = new THREE.Scene();
  overlayScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: overlayTex, transparent: true, depthTest: false })));

  function render(v, t) {
    poseAxe(ease(v));
    for (let i = 0; i < dustN; i++) {
      dustPos[i * 3 + 1] -= 0.0025; dustPos[i * 3] += Math.sin(t * 0.7 + i) * 0.0012;
      if (dustPos[i * 3 + 1] < 0) dustPos[i * 3 + 1] = 4;
    }
    dustGeo.attributes.position.needsUpdate = true;
    spot.intensity = 90 * (0.94 + Math.sin(t * 13) * 0.04);
    const prev = renderer.autoClear;
    renderer.setRenderTarget(rtRaw); renderer.clear(); renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.setRenderTarget(rtOut); renderer.clear();
    renderer.render(postScene, ortho);
    renderer.render(overlayScene, ortho);
    renderer.setRenderTarget(null);
    renderer.autoClear = prev;
  }
  return { texture: rtOut.texture, overlayCanvas, overlayTex, render };
}


// ====================== Phòng bảo vệ (thiết kế lại theo ảnh tham chiếu, kiểu FNAF) ======================
function paintingFrameCanvas() {
  const c = mkCanvas(64, 64), x = c.getContext('2d');
  x.fillStyle = '#3b2412'; x.fillRect(0, 0, 64, 64);
  grain(x, 64, 64, 8, 300, 0.2);
  return c;
}

// Ảnh tập thể cũ màu nâu đỏ, mọi gương mặt bị bôi đen (theo ảnh ref).
function portraitCanvas() {
  const W = 400, H = 500, c = mkCanvas(W, H), x = c.getContext('2d');
  const g = x.createRadialGradient(W / 2, H * 0.4, 40, W / 2, H / 2, 330);
  g.addColorStop(0, '#4a3a30'); g.addColorStop(1, '#120c0a');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const r = rng(3);
  const person = (cx, top, s, hat, woman) => {
    const body = woman ? '#1c1618' : '#0e0e10';
    x.fillStyle = body; // vai + thân
    x.beginPath(); x.moveTo(cx - 62 * s, H); x.lineTo(cx - 52 * s, top + 70 * s); x.quadraticCurveTo(cx, top + 48 * s, cx + 52 * s, top + 70 * s); x.lineTo(cx + 62 * s, H); x.fill();
    if (!woman) { x.fillStyle = '#8a8076'; x.beginPath(); x.moveTo(cx - 12 * s, top + 58 * s); x.lineTo(cx + 12 * s, top + 58 * s); x.lineTo(cx, top + 120 * s); x.fill(); x.fillStyle = '#050505'; x.fillRect(cx - 3 * s, top + 70 * s, 6 * s, 40 * s); }
    else { x.fillStyle = '#7a6e66'; x.fillRect(cx - 14 * s, top + 52 * s, 28 * s, 10 * s); }
    x.fillStyle = '#6a5a4e'; x.fillRect(cx - 9 * s, top + 40 * s, 18 * s, 18 * s); // cổ
    x.fillStyle = '#020202'; x.beginPath(); x.ellipse(cx, top + 20 * s, 21 * s, 27 * s, 0, 0, 7); x.fill(); // mặt bôi đen
    x.fillStyle = woman ? '#120c0a' : '#0a0a0a';
    if (hat) { x.fillRect(cx - 28 * s, top - 4 * s, 56 * s, 6 * s); x.fillRect(cx - 17 * s, top - 26 * s, 34 * s, 24 * s); }
    else { x.beginPath(); x.ellipse(cx, top + 2 * s, 24 * s, 14 * s, 0, 0, 7); x.fill(); }
  };
  person(110, 90, 0.9, true); person(200, 70, 0.95, true); person(290, 90, 0.9, true);
  person(150, 230, 1.05, false, true); person(250, 225, 1.05, false, true);
  person(60, 250, 1.0, false); person(340, 255, 1.0, false);
  x.fillStyle = 'rgba(40,20,10,0.12)'; x.fillRect(0, 0, W, H);
  stains(x, W, H, 5, 40, '0,0,0', 0.4);
  grain(x, W, H, 17, 4000, 0.18);
  x.strokeStyle = 'rgba(0,0,0,0.6)'; x.lineWidth = 14; x.strokeRect(0, 0, W, H);
  return c;
}

// Bàn tay đeo găng đen đặt trên bàn, vươn tới cuốn sổ.
function makeGlove() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x2a221e, roughness: 0.35, metalness: 0.15, emissive: 0x0c0806 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0x14100e, roughness: 0.9 });
  const part = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  // lòng bàn tay: khối cầu dẹt
  part(new THREE.SphereGeometry(0.05, 16, 12), mat, 0, 0.012, 0).scale.set(1.05, 0.45, 1.15);
  // 4 ngón, mỗi ngón 2 đốt cong nhẹ xuống mặt bàn
  const lens = [0.062, 0.074, 0.07, 0.056];
  [-0.034, -0.011, 0.012, 0.034].forEach((fx, i) => {
    const L = lens[i], r = 0.0105;
    const a = part(new THREE.CapsuleGeometry(r, L * 0.55, 4, 8), mat, fx, 0.014, -0.05 - L * 0.28, Math.PI / 2 + 0.12, 0, 0);
    part(new THREE.SphereGeometry(r, 8, 6), mat, fx, 0.01, -0.05 - L * 0.56);
    part(new THREE.CapsuleGeometry(r * 0.92, L * 0.45, 4, 8), mat, fx, 0.0045, -0.05 - L * 0.56 - L * 0.22, Math.PI / 2 + 0.38, 0, 0);
  });
  // ngón cái
  part(new THREE.CapsuleGeometry(0.0125, 0.045, 4, 8), mat, 0.058, 0.01, -0.012, Math.PI / 2 - 0.1, 0, -0.75);
  // cổ tay + tay áo vest
  part(new THREE.CylinderGeometry(0.033, 0.038, 0.07, 14), mat, 0, 0.018, 0.085, Math.PI / 2 - 0.1, 0, 0);
  part(new THREE.CylinderGeometry(0.047, 0.052, 0.2, 14), cuffMat, 0, 0.03, 0.2, Math.PI / 2 - 0.1, 0, 0);
  return g;
}

export function createRoom({ feedTex, art, noiseCanvas }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050202);
  scene.fog = new THREE.Fog(0x080303, 4, 11);
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.05, 30);
  camera.position.set(0, 1.3, 0.7);
  camera.rotation.order = 'YXZ';

  // ---- Phòng: tường ốp gỗ tối, sàn, trần ----
  const wallMat = new THREE.MeshStandardMaterial({ map: ctex(wallCanvas(), 3, 1), roughness: 1, color: 0xb0a8a8 });
  const panelMat = new THREE.MeshStandardMaterial({ map: ctex(woodCanvas('#1c120c'), 3, 1), roughness: 0.8 });
  const W = 6.4;
  const wall = (w, h, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m; };
  const wains = (w, x, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.0), panelMat); m.position.set(x, 0.5, z); m.rotation.y = ry; scene.add(m); };
  wall(W, 2.8, 0, 1.4, -2.2, 0); wains(W, 0, -2.19, 0);
  wall(W, 2.8, 0, 1.4, 2.8, Math.PI); wains(W, 0, 2.79, Math.PI);
  wall(5, 2.8, -3.2, 1.4, 0.3, Math.PI / 2); wains(5, -3.19, 0.3, Math.PI / 2);
  wall(5, 2.8, 3.2, 1.4, 0.3, -Math.PI / 2); wains(5, 3.19, 0.3, -Math.PI / 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, 5), new THREE.MeshStandardMaterial({ map: ctex(floorCanvas(), 3, 2.5), roughness: 0.45 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 0.3); scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, 5), new THREE.MeshStandardMaterial({ color: 0x0b0707, roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 2.8, 0.3); scene.add(ceil);
  // đường gờ trần + gờ chân tường
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x120b08, roughness: 0.8 });
  const rail = new THREE.Mesh(new THREE.BoxGeometry(W, 0.05, 0.05), trimMat); rail.position.set(0, 1.02, -2.17); scene.add(rail);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(W, 0.12, 0.1), trimMat); crown.position.set(0, 2.74, -2.15); scene.add(crown);

  // ---- Ánh sáng: tối, đỏ, ánh xanh lạnh từ màn hình ----
  scene.add(new THREE.AmbientLight(0x5c5654, 2.2));
  const tube = new THREE.PointLight(0xaab8b0, 5, 8, 1.6); tube.position.set(0.2, 2.6, -0.6); scene.add(tube);
  const redA = new THREE.PointLight(0xff1010, 3.5, 5, 1.8); redA.position.set(-0.4, 2.45, -2.0); scene.add(redA);
  const redB = new THREE.PointLight(0xff1010, 4, 5, 1.8); redB.position.set(2.7, 2.4, -1.8); scene.add(redB);


  const backLight = new THREE.PointLight(0x9fb0b8, 6, 7, 1.5); backLight.position.set(0.3, 2.5, 1.2); scene.add(backLight); // đèn mờ phía sau lưng
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xff3a30 });
  for (const [x, y, z, ry] of [[-0.4, 2.45, -2.12, 0], [2.7, 2.4, -2.1, 0], [-3.12, 2.5, 0.2, Math.PI / 2]]) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.05, 12), trimMat); base.position.set(x, y, z); base.rotation.x = Math.PI / 2; base.rotation.z = ry; scene.add(base);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), lampMat); lamp.position.set(x + (ry ? 0.05 : 0), y, z + (ry ? 0 : 0.05)); scene.add(lamp);
  }

  const hs = {}; // id -> {name, mats[]}
  const hitMeshes = [];
  const tag = (mesh, id, name, mat) => {
    mesh.userData.hs = id;
    hs[id] ??= { name, mats: [] };
    if (mat && !hs[id].mats.includes(mat)) hs[id].mats.push(mat);
    hitMeshes.push(mesh);
  };

  // ---- Bàn gỗ cũ, chéo góc nhìn ----
  const wood = new THREE.MeshStandardMaterial({ map: ctex(woodCanvas('#2c1a10'), 2, 1), roughness: 0.5 });
  const desk = new THREE.Group(); desk.position.set(0.2, 0, -1.45); desk.rotation.y = -0.08; scene.add(desk);
  const top = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.08, 1.3), wood); top.position.set(0, 0.78, 0); desk.add(top);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.74, 0.06), wood); apron.position.set(0, 0.4, 0.6); desk.add(apron);
  for (const sx of [-2.2, 2.2]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.74, 1.2), wood); leg.position.set(sx, 0.4, 0); desk.add(leg); }

  // ---- Cột 3x2 màn hình CRT cũ, viền nâu đỏ, xoay nhẹ hướng về người ngồi ----
  const casing = new THREE.MeshStandardMaterial({ color: 0x2a1512, roughness: 0.55, emissive: 0x000000 });
  const backMat = new THREE.MeshStandardMaterial({ color: 0x120a09, roughness: 0.8 });
  const stack = new THREE.Group(); stack.position.set(1.15, 0, -1.8); stack.rotation.y = -0.38; scene.add(stack);
  const screens = [];
  const grid = [[-0.7, 1.12, 1], [0, 1.12, 2], [0.7, 1.12, 3], [-0.7, 1.7, 4], [0, 1.7, 5], [0.7, 1.7, 0]];
  for (const [x, y, cam] of grid) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.54, 0.16), casing);
    body.position.set(x, y, 0); stack.add(body); tag(body, 'console', 'Bàn điều khiển camera', casing);
    const rear = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.4, 0.36), backMat); rear.position.set(x, y, -0.24); stack.add(rear);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.38, 0.02), backMat); bezel.position.set(x, y + 0.02, 0.085); stack.add(bezel);
    const map = cam === 0 ? new THREE.CanvasTexture(noiseCanvas) : feedTex[cam];
    const scrMat = new THREE.MeshBasicMaterial({ map });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.34), scrMat);
    scr.position.set(x, y + 0.02, 0.097); stack.add(scr); tag(scr, 'console', 'Bàn điều khiển camera', scrMat);
    screens.push({ cam, mat: scrMat, mesh: scr });
  }

  // ---- Sổ trực mở, sổ đóng, đèn pin, chùm chìa khóa ----
  const nbMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(art.notebook_small), transparent: true, color: 0xaa9a8a });
  const nb = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.38), nbMat);
  nb.rotation.x = -Math.PI / 2; nb.rotation.z = 0.28; nb.position.set(-0.25, 0.83, -0.9); scene.add(nb); tag(nb, 'notebook', 'Cuốn sổ trực', nbMat);
  const bookMat = new THREE.MeshStandardMaterial({ color: 0x1b1613, roughness: 0.8 });
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.26), bookMat); book.position.set(-0.95, 0.85, -1.5); book.rotation.y = 0.25; scene.add(book);
  const book2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.14), new THREE.MeshStandardMaterial({ color: 0x7a6a50, roughness: 0.9 })); book2.position.set(-0.95, 0.88, -1.5); book2.rotation.y = 0.25; scene.add(book2);
  const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.35, metalness: 0.6 }));
  torch.rotation.z = Math.PI / 2; torch.rotation.y = -0.4; torch.position.set(0.55, 0.85, -0.85); scene.add(torch);
  const keyMat = new THREE.MeshStandardMaterial({ color: 0x8a7a50, roughness: 0.4, metalness: 0.8 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.005, 6, 14), keyMat); ring.rotation.x = Math.PI / 2; ring.position.set(0.95, 0.82, -0.8); scene.add(ring);
  for (let i = 0; i < 3; i++) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, 0.07), keyMat); k.position.set(0.95 + (i - 1) * 0.03, 0.82, -0.72); k.rotation.y = (i - 1) * 0.5; scene.add(k); }

  // ---- Tranh chân dung tập thể (mặt bị bôi đen) trên tường trước, bên trái ----
  const frameMat = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(paintingFrameCanvas()), roughness: 0.6, emissive: 0x000000 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.42, 0.08), frameMat);
  frame.position.set(-1.0, 1.55, -2.14); frame.rotation.y = 0.12; scene.add(frame); tag(frame, 'painting', 'Bức ảnh tập thể', frameMat);
  const pMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(portraitCanvas()), color: 0xb0a8a0 });
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 1.18), pMat);
  pic.position.set(-1.0, 1.55, -2.098); pic.rotation.y = 0.12; scene.add(pic); tag(pic, 'painting', 'Bức ảnh tập thể', pMat);

  const glove = makeGlove(); glove.position.set(0.3, 0.87, -0.78); glove.rotation.y = 0.5; glove.scale.setScalar(1.25); scene.add(glove);

  // ---- Biển cảnh báo kim loại cũ, treo nghiêng ----
  const sMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(signCanvas()), color: 0xa09890 });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.44), sMat);
  sign.position.set(-2.25, 1.5, -2.12); sign.rotation.set(0, 0.35, 0.03); scene.add(sign); tag(sign, 'board', 'Bảng tin', sMat);

  // ---- Ghế bảo vệ ở tiền cảnh trái ----
  const chairMat = new THREE.MeshStandardMaterial({ color: 0x120e0e, roughness: 0.6 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 0.55), chairMat); seat.position.set(-1.55, 0.52, 0.25); scene.add(seat);
  const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.75, 0.1), chairMat); chairBack.position.set(-1.55, 0.95, 0.55); chairBack.rotation.x = -0.12; chairBack.rotation.y = 0.35; scene.add(chairBack);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8), chairMat); post.position.set(-1.55, 0.25, 0.25); scene.add(post);

  // ---- Phía sau lưng: cửa, kệ, ma-nơ-canh cao ----
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.1, 0.08), new THREE.MeshStandardMaterial({ color: 0x0a0808, roughness: 0.9 }));
  door.position.set(0, 1.05, 2.76); scene.add(door);
  const exit = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.14), new THREE.MeshBasicMaterial({ color: 0x2a8a45 }));
  exit.position.set(0, 2.3, 2.71); exit.rotation.y = Math.PI; scene.add(exit);
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x1f160e, roughness: 0.8 });
  for (const y of [0.9, 1.5]) { const s = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.4), shelfMat); s.position.set(1.6, y, 2.55); scene.add(s); }
  const R = rng(5);
  for (let i = 0; i < 9; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.12 + R() * 0.08, 0.2 + R() * 0.12, 0.2), new THREE.MeshStandardMaterial({ color: new THREE.Color(0.2 + R() * 0.15, 0.15 + R() * 0.1, 0.1), roughness: 1 }));
    b.position.set(1.05 + i * 0.15, 0.93 + b.geometry.parameters.height / 2 + (i > 4 ? 0.6 : 0), 2.55); scene.add(b);
  }
  const tall = createMannequin({ tall: 1.35, tone: 0xb5b3aa, kind: 'gent' });
  tall.group.position.set(-0.7, 0, 2.3); tall.group.rotation.y = Math.PI; // quay lưng về phía người chơi
  poseMannequin(tall, { shL: [0.1, 0.1], elL: -0.3, shR: [0.05, -0.1], elR: -0.25, headY: 0.1 });
  swapToGlb(tall, 2.4);
  tall.group.visible = false; scene.add(tall.group);

  const raycaster = new THREE.Raycaster();
  let hoverId = null;

  function look(yaw, pitch, turn) {
    camera.rotation.y = yaw + turn;
    camera.rotation.x = pitch;
  }
  function pick(nx, ny) {
    raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
    const hit = raycaster.intersectObjects(hitMeshes, false)[0];
    return hit ? hit.object.userData.hs : null;
  }
  function setHover(id) {
    if (id === hoverId) return;
    hoverId = id;
    for (const [k, v] of Object.entries(hs)) {
      for (const m of v.mats) {
        if (m.emissive) m.emissive.setHex(k === id ? 0x4a2a22 : 0x000000);
        else if (m.color) m.color.setScalar(k === id ? 1.5 : 1);
      }
    }
  }
  function update(t, st) {
    const f = Math.sin(t * 37) * Math.sin(t * 11.3) > 0.7 ? 0.3 : 1;
    tube.intensity = 5 * f;
    const pulse = 0.55 + 0.45 * Math.sin(t * 2.6);
    redA.intensity = 3.5 * pulse; redB.intensity = 4 * (1.15 - pulse * 0.6);
    lampMat.color.setRGB(0.6 + pulse * 0.4, 0.1, 0.08);
    for (const s of screens) {
      const alert = s.cam && st.alerts?.has(s.cam) && Math.floor(t * 6) % 2 === 0;
      s.mat.color.setRGB(alert ? 1.6 : 0.9, alert ? 0.4 : 0.9, alert ? 0.4 : 0.9);
    }
    tall.group.visible = !!st.tall;
    if (st.tall) tall.group.position.y = Math.sin(t * 7) * 0.004;
  }
  return { scene, camera, hs, screens, look, pick, setHover, update, name: (id) => hs[id]?.name };
}







// ====================== Camera CCTV 3D dùng chung ======================
// Bộ dựng hình chung: render cảnh -> xám xanh kiểu camera an ninh -> lớp chữ (REC, giờ).
function makeCctv(renderer, scene, camera, W = 384, H = 216) {
  const rtRaw = new THREE.WebGLRenderTarget(W, H);
  const rtOut = new THREE.WebGLRenderTarget(W, H);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { t: { value: rtRaw.texture } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D t; varying vec2 vUv;
      void main(){ vec3 c = texture2D(t, vUv).rgb; float g = dot(c, vec3(0.3, 0.59, 0.11));
        g = pow(clamp(g * 1.5, 0.0, 1.0), 0.85); gl_FragColor = vec4(g * 0.82, g, g * 0.86, 1.0); }`,
  }));
  const postScene = new THREE.Scene(); postScene.add(quad);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const overlayCanvas = mkCanvas(512, 288); // lớp chữ giữ 512x288
  const overlayTex = new THREE.CanvasTexture(overlayCanvas);
  const overlayScene = new THREE.Scene();
  overlayScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: overlayTex, transparent: true, depthTest: false })));
  function draw(active) {
    const prev = renderer.autoClear;
    renderer.setRenderTarget(rtRaw); renderer.clear();
    if (active) renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.setRenderTarget(rtOut); renderer.clear();
    renderer.render(postScene, ortho);
    renderer.render(overlayScene, ortho);
    renderer.setRenderTarget(null);
    renderer.autoClear = prev;
  }
  return { texture: rtOut.texture, overlayCanvas, overlayTex, draw };
}

let statueModel = null; // 1 model GLB dùng chung cho các tượng
function getStatueModel() {
  statueModel ??= tryLoadGlb(import.meta.env.BASE_URL + 'assets/victorian_model.glb');
  return statueModel;
}
function swapToGlb(m, height) {
  getStatueModel().then((src) => {
    if (!src) return;
    const g = src.clone(true);
    const box = new THREE.Box3().setFromObject(g);
    const s = height / Math.max(0.01, box.max.y - box.min.y);
    g.scale.setScalar(s); g.position.y = -box.min.y * s;
    m.group.children.slice().forEach((c) => c.removeFromParent());
    m.group.add(g);
  });
}

function makeDust(scene, n, w, h, d, z0, seed = 1) {
  const R = rng(seed), pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = (R() - 0.5) * w; pos[i * 3 + 1] = R() * h; pos[i * 3 + 2] = z0 + R() * d; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xdfe8df, size: 0.012, transparent: true, opacity: 0.5, depthWrite: false })));
  return (t) => {
    for (let i = 0; i < n; i++) { pos[i * 3 + 1] -= 0.0025; pos[i * 3] += Math.sin(t * 0.7 + i) * 0.0012; if (pos[i * 3 + 1] < 0) pos[i * 3 + 1] = h; }
    geo.attributes.position.needsUpdate = true;
  };
}

// ====================== CAM 1: cổng vào (ngoài trời, mưa, tay tượng thò ra từ bụi cây) ======================
export function createCam1(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05080a);
  scene.fog = new THREE.Fog(0x05080a, 6, 20);
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 40);
  camera.position.set(0.4, 2.7, 6.5);
  camera.lookAt(0, 1.2, -3);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x1b221c, roughness: 0.3, metalness: 0.2 }));
  ground.rotation.x = -Math.PI / 2; ground.position.z = -3; scene.add(ground);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 16), new THREE.MeshStandardMaterial({ color: 0x3a403a, roughness: 0.85 }));
  path.rotation.x = -Math.PI / 2; path.position.set(0, 0.01, -1); scene.add(path);
  const wallMat = new THREE.MeshStandardMaterial({ map: ctex(wallCanvas(), 5, 1), roughness: 1, color: 0xb8b8b8 });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(26, 5.5), wallMat); wall.position.set(0, 2.75, -8); scene.add(wall);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.5, 0.12), new THREE.MeshStandardMaterial({ color: 0x120e0a, roughness: 0.7 }));
  door.position.set(0, 1.25, -7.9); scene.add(door);
  const lampBox = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.2), new THREE.MeshBasicMaterial({ color: 0xe8f0e0 }));
  lampBox.position.set(0, 3.0, -7.8); scene.add(lampBox);
  const lamp = new THREE.PointLight(0xdfeadf, 14, 12, 1.4); lamp.position.set(0, 2.9, -7.0); scene.add(lamp);
  scene.add(new THREE.AmbientLight(0x5a6a68, 2.6));
  const moon = new THREE.DirectionalLight(0x8090b0, 0.9); moon.position.set(-4, 8, 4); scene.add(moon);

  // cổng sắt + cột
  const iron = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.5, metalness: 0.7 });
  for (const x of [-2.2, 2.2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.8, 0.45), new THREE.MeshStandardMaterial({ color: 0x2a2c2a, roughness: 0.9 })); p.position.set(x, 1.4, -3); scene.add(p); }
  for (let i = -9; i <= 9; i++) {
    if (Math.abs(i * 0.24) < 0.3) continue; // cổng mở ở giữa
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.2, 6), iron);
    bar.position.set(i * 0.24 + (i < 0 ? -0.2 : 0.2) * 5.5 * (Math.abs(i) > 4 ? 1 : 0), 1.1, -3); scene.add(bar);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(20, 0.05, 0.05), iron); rail.position.set(0, 2.1, -3); scene.add(rail);

  // bụi cây
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x0e1a10, roughness: 1 });
  const bushes = [];
  [[-3.6, -1.6, 1], [-5.2, 0.8, 0.9], [3.7, -1.0, 1.05], [5.4, 1.2, 0.85], [-1.4, -5.2, 0.8], [1.8, -5.0, 0.9], [-6.5, -3, 1.1], [6.8, -3.4, 1.1]].forEach(([x, z, s], i) => {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    for (let k = 0; k < 5; k++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.45 * s, 10, 8), bushMat);
      b.position.set((k - 2) * 0.32 * s, 0.4 * s + (k % 2) * 0.25 * s, ((k * 7) % 3 - 1) * 0.25 * s); b.scale.set(1, 0.85, 1); g.add(b);
    }
    scene.add(g); bushes.push({ g, x, i });
  });

  // cánh tay tượng sáp thò ra từ bụi bên phải
  const armMat = new THREE.MeshStandardMaterial({ color: 0xd8d6cf, roughness: 0.5 });
  const arm = new THREE.Group(); arm.position.set(3.2, 0.95, -0.9); scene.add(arm);
  const upper = new THREE.Mesh(limbGeo(0.55, 0.05), armMat); arm.add(upper);
  const fore = new THREE.Group(); fore.position.y = -0.55; upper.add(fore);
  fore.add(new THREE.Mesh(limbGeo(0.5, 0.043), armMat));
  const hand = new THREE.Group(); hand.position.y = -0.5; fore.add(hand);
  hand.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), armMat));
  for (let i = -1; i <= 2; i++) { const f = new THREE.Mesh(limbGeo(0.1, 0.014), armMat); f.position.set((i - 0.5) * 0.028, -0.04, 0); f.rotation.z = (i - 0.5) * 0.12; hand.add(f); }
  arm.visible = false;

  // mưa
  const N = 380, rp = new Float32Array(N * 6), R = rng(8);
  const drops = Array.from({ length: N }, () => [(R() - 0.5) * 16, R() * 6, 6.5 - R() * 14]);
  const rgeo = new THREE.BufferGeometry(); rgeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  scene.add(new THREE.LineSegments(rgeo, new THREE.LineBasicMaterial({ color: 0xaabccc, transparent: true, opacity: 0.35 })));

  const cctv = makeCctv(renderer, scene, camera);
  function render(v, t, active) {
    if (active) {
      const f = Math.sin(t * 37) * Math.sin(t * 11.3) > 0.55 ? 0.25 : 1;
      lamp.intensity = 14 * f;
      bushes.forEach((b) => { b.g.position.x = b.x + Math.sin(t * 2.2 + b.i * 1.7) * 0.06; b.g.rotation.z = Math.sin(t * 1.7 + b.i) * 0.03; });
      for (let i = 0; i < N; i++) {
        const d = drops[i]; d[1] -= 0.28; if (d[1] < 0) d[1] = 6;
        rp.set([d[0], d[1], d[2], d[0] - 0.03, d[1] + 0.35, d[2]], i * 6);
      }
      rgeo.attributes.position.needsUpdate = true;
      const e = ease(v);
      arm.visible = v > 0.01;
      arm.position.x = lerp(3.5, 3.0, e);
      upper.rotation.z = lerp(-0.1, -1.55, e);
      fore.rotation.z = lerp(0, -0.35, e);
      hand.rotation.z = lerp(0, 0.4, e);
    }
    cctv.draw(active);
  }
  return { ...cctv, render };
}

// ====================== CAM 2: hành lang (đầu tượng thò ra từ cửa bên trái) ======================
export function createCam2(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040605);
  scene.fog = new THREE.Fog(0x040605, 5, 17);
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 40);
  camera.position.set(0.2, 1.65, 6.5);
  camera.lookAt(0, 1.35, -8);

  const wallMat = new THREE.MeshStandardMaterial({ map: ctex(wallCanvas(), 4, 1), roughness: 1, side: THREE.DoubleSide });
  const panelMat = new THREE.MeshStandardMaterial({ map: ctex(woodCanvas('#1c140e'), 6, 1), roughness: 0.8, side: THREE.DoubleSide });
  const seg = (z0, z1, x, ry, mat, y0 = 0, y1 = 3) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, y1 - y0), mat);
    m.position.set(x, (y0 + y1) / 2, (z0 + z1) / 2); m.rotation.y = ry; scene.add(m);
  };
  // tường trái có khe cửa mở ở z = -2.5..-1.5; tường phải liền
  for (const [z0, z1] of [[-14, -2.5], [-1.5, 7.5]]) { seg(z0, z1, -1.5, Math.PI / 2, wallMat, 1, 3); seg(z0, z1, -1.5, Math.PI / 2, panelMat, 0, 1); }
  seg(-14, 7.5, 1.5, -Math.PI / 2, wallMat, 1, 3); seg(-14, 7.5, 1.5, -Math.PI / 2, panelMat, 0, 1);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(3, 22), new THREE.MeshStandardMaterial({ map: ctex(floorCanvas(), 1.5, 11), roughness: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -3); scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(3, 22), new THREE.MeshStandardMaterial({ color: 0x0d0e0d, roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3, -3); scene.add(ceil);
  const end = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), wallMat); end.position.set(0, 1.5, -14); scene.add(end);
  const endDoor = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.3, 0.1), new THREE.MeshStandardMaterial({ color: 0x0a0806, roughness: 0.8 })); endDoor.position.set(0, 1.15, -13.9); scene.add(endDoor);

  // ô cửa mở: hốc tối bên trái
  const dark = new THREE.MeshStandardMaterial({ color: 0x0d0c0b, roughness: 1, side: THREE.DoubleSide });
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 3), dark); hole.rotation.y = Math.PI / 2; hole.position.set(-3.6, 1.5, -2); scene.add(hole);
  for (const z of [-1.5, -2.5]) { const s = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 3), dark); s.rotation.y = 0; s.position.set(-2.55, 1.5, z); scene.add(s); }
  const rf = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.1), new THREE.MeshStandardMaterial({ color: 0x1a140e, roughness: 1 })); rf.rotation.x = -Math.PI / 2; rf.position.set(-2.55, 0.001, -2); scene.add(rf);
  const frameM = new THREE.MeshStandardMaterial({ color: 0x1d130b, roughness: 0.8 });
  for (const z of [-1.5, -2.5]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.3, 0.1), frameM); p.position.set(-1.5, 1.15, z); scene.add(p); }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.1), frameM); lintel.position.set(-1.5, 2.3, -2); scene.add(lintel);
  // các cửa đóng
  for (const [x, z, ry] of [[-1.47, -6.5, 0], [1.47, -4, 0], [1.47, -9, 0], [-1.47, -10.5, 0]]) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 1.0), new THREE.MeshStandardMaterial({ color: 0x120d09, roughness: 0.7 }));
    d.position.set(x, 1.1, z); scene.add(d);
  }

  scene.add(new THREE.AmbientLight(0x4a5a50, 1.2));
  const lights = [];
  [1.5, -4.5, -10].forEach((z, i) => {
    const l = new THREE.PointLight(0xd6e6d6, 14, 9, 1.5); l.position.set(0, 2.8, z); scene.add(l); lights.push(l);
    const tube = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.04, 0.9), new THREE.MeshBasicMaterial({ color: 0xe8f2e8 })); tube.position.set(0, 2.97, z); scene.add(tube);
  });

  // tượng đứng trong hốc, đầu thò ra khi có hiện tượng lạ
  const peek = createMannequin({ tall: 1, kind: 'gent' });
  peek.group.position.set(-3.1, 0, -2); peek.group.rotation.y = Math.PI / 2 + 0.25; scene.add(peek.group);
  swapToGlb(peek, 1.75);
  const stepDust = makeDust(scene, 140, 3, 3, 18, -12, 4);

  const cctv = makeCctv(renderer, scene, camera);
  function render(v, t, active) {
    if (active) {
      lights.forEach((l, i) => { l.intensity = 14 * (0.86 + Math.sin(t * (17 + i * 5) + i) * 0.07) * (Math.sin(t * 23 + i) * Math.sin(t * 7.1) > 0.8 ? 0.5 : 1); });
      const e = ease(v);
      peek.group.position.x = lerp(-3.4, -1.9, e);
      peek.group.rotation.y = lerp(Math.PI / 2 + 0.25, Math.PI / 2 - 0.5, e) + Math.sin(t * 9) * 0.02 * e;
      stepDust(t);
    }
    cctv.draw(active);
  }
  return { ...cctv, render };
}

// ====================== CAM 3: phòng tranh (mắt trong tranh nhìn theo) ======================
function faceCanvas(look) {
  const c = mkCanvas(256, 320), x = c.getContext('2d');
  const g = x.createRadialGradient(128, 120, 20, 128, 160, 220);
  g.addColorStop(0, '#6b5a44'); g.addColorStop(1, '#1b140e');
  x.fillStyle = g; x.fillRect(0, 0, 256, 320);
  x.fillStyle = '#0e0b09'; x.beginPath(); x.moveTo(30, 320); x.lineTo(46, 240); x.quadraticCurveTo(128, 214, 210, 240); x.lineTo(226, 320); x.fill(); // áo
  x.fillStyle = '#c8c0b0'; x.fillRect(112, 200, 32, 30); // cổ áo
  x.fillStyle = '#8a7660'; x.beginPath(); x.ellipse(128, 130, 52, 68, 0, 0, 7); x.fill(); // mặt
  x.fillStyle = '#17110c'; x.beginPath(); x.ellipse(128, 78, 56, 30, 0, Math.PI, 0); x.fill(); // tóc
  for (const sx of [-1, 1]) {
    const ex = 128 + sx * 22;
    x.fillStyle = '#d8d2b8'; x.beginPath(); x.ellipse(ex, 118, 13, 7, 0, 0, 7); x.fill();
    x.fillStyle = '#0a0706'; x.beginPath(); x.arc(ex + look * 6, 118, 4.2, 0, 7); x.fill();
  }
  x.fillStyle = '#4a352a'; x.fillRect(116, 168, 24, 3); // miệng
  stains(x, 256, 320, 4, 30, '0,0,0', 0.35); grain(x, 256, 320, 11, 2000, 0.12);
  x.strokeStyle = '#000'; x.lineWidth = 8; x.strokeRect(0, 0, 256, 320);
  return c;
}

export function createCam3(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050604);
  scene.fog = new THREE.Fog(0x050604, 6, 16);
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 40);
  camera.position.set(2.4, 1.6, 2.2);
  camera.lookAt(-0.9, 1.6, -3.9);

  const wallMat = new THREE.MeshStandardMaterial({ map: ctex(wallCanvas(), 3, 1), roughness: 1, color: 0xc0b8a8 });
  const mk = (w, h, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); };
  mk(12, 3.6, 0, 1.8, -4, 0); mk(10, 3.6, -6, 1.8, 1, Math.PI / 2); mk(10, 3.6, 6, 1.8, 1, -Math.PI / 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 10), new THREE.MeshStandardMaterial({ map: ctex(woodCanvas('#2e2014'), 5, 4), roughness: 0.45 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 1); scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(12, 10), new THREE.MeshStandardMaterial({ color: 0x0b0b0a, roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3.6, 1); scene.add(ceil);

  // 3 bức chân dung; bức giữa-trái có mắt chuyển động
  const frameMat = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(paintingFrameCanvas()), roughness: 0.6 });
  const portraits = [];
  [[-3.4, 0], [-0.9, 0.3], [1.6, -0.4]].forEach(([x, look], i) => {
    const fr = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.9, 0.1), frameMat); fr.position.set(x, 1.75, -3.93); scene.add(fr);
    const cv = faceCanvas(look);
    const tex = new THREE.CanvasTexture(cv);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.7), new THREE.MeshBasicMaterial({ map: tex, color: 0xb0aa9e }));
    pic.position.set(x, 1.75, -3.87); scene.add(pic);
    portraits.push({ cv, tex, look, i });
  });
  const live = portraits[1]; // bức có mắt di chuyển

  // cửa sổ bên phải có bóng cây
  const winCanvas = mkCanvas(256, 320), wx = winCanvas.getContext('2d');
  const winTex = new THREE.CanvasTexture(winCanvas);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.1), new THREE.MeshBasicMaterial({ map: winTex }));
  win.rotation.y = -Math.PI / 2; win.position.set(5.95, 1.8, -1); scene.add(win);
  const winLight = new THREE.PointLight(0x8aa0c0, 12, 8, 1.6); winLight.position.set(5.2, 2.0, -1); scene.add(winLight);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(2, 0.45, 0.6), new THREE.MeshStandardMaterial({ color: 0x1a0f08, roughness: 0.7 })); bench.position.set(-0.6, 0.23, -1.5); scene.add(bench);
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 7, 6), new THREE.MeshStandardMaterial({ color: 0x4a1010 })); rope.rotation.z = Math.PI / 2; rope.position.set(-0.5, 0.7, -3.0); scene.add(rope);
  scene.add(new THREE.AmbientLight(0x66705e, 2.4));
  const spot = new THREE.SpotLight(0xe0e8d8, 60, 14, 0.8, 0.8, 1.5); spot.position.set(-0.9, 3.4, -1.2); spot.target.position.set(-0.9, 1.7, -3.9); scene.add(spot, spot.target);
  const dustTick = makeDust(scene, 160, 8, 3.4, 8, -4, 9);

  const cctv = makeCctv(renderer, scene, camera);
  let lastLook = 99;
  function render(v, t, active) {
    if (active) {
      const look = v > 0 ? Math.sin(t * 2.4) * 0.9 * v + 0.7 * v : 0;
      if (Math.abs(look - lastLook) > 0.02) {
        lastLook = look;
        const c = faceCanvas(look); live.cv.getContext('2d').drawImage(c, 0, 0); live.tex.needsUpdate = true;
      }
      wx.fillStyle = '#7f9ab8'; wx.fillRect(0, 0, 256, 320);
      wx.strokeStyle = '#050607'; wx.lineWidth = 7;
      for (let i = 0; i < 4; i++) { const sw = Math.sin(t * 1.4 + i) * 22; wx.beginPath(); wx.moveTo(256, 40 + i * 70); wx.quadraticCurveTo(190 + sw, 50 + i * 66, 100 + sw * 1.4, 30 + i * 72); wx.stroke(); }
      wx.fillStyle = '#050607'; wx.fillRect(124, 0, 8, 320); wx.fillRect(0, 150, 256, 8);
      winTex.needsUpdate = true;
      spot.intensity = 60 * (0.94 + Math.sin(t * 13) * 0.04);
      dustTick(t);
    }
    cctv.draw(active);
  }
  return { ...cctv, render };
}

// ====================== CAM 5: phòng bảo vệ nhìn từ góc trần (đêm 3) ======================
export function createCam5(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040404);
  scene.fog = new THREE.Fog(0x040404, 4, 12);
  const camera = new THREE.PerspectiveCamera(66, 16 / 9, 0.1, 30);
  camera.position.set(-2.3, 2.6, 2.6);
  camera.lookAt(0.3, 0.9, -1.0);

  const wallMat = new THREE.MeshStandardMaterial({ map: ctex(wallCanvas(), 3, 1), roughness: 1, color: 0xa8a0a0 });
  const mk = (w, h, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); };
  mk(6, 2.8, 0, 1.4, -2.2, 0); mk(6, 2.8, -3, 1.4, 0.8, Math.PI / 2); mk(6, 2.8, 3, 1.4, 0.8, -Math.PI / 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshStandardMaterial({ map: ctex(floorCanvas(), 3, 3), roughness: 0.5 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 0.8); scene.add(floor);

  const wood = new THREE.MeshStandardMaterial({ map: ctex(woodCanvas('#2c1a10'), 2, 1), roughness: 0.5 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 1.0), wood); top.position.set(0.2, 0.78, -1.5); scene.add(top);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.74, 0.06), wood); apron.position.set(0.2, 0.4, -1.05); scene.add(apron);
  // màn hình sáng nhấp nháy
  const scr = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.48, 0.3), new THREE.MeshStandardMaterial({ color: 0x1c1210, roughness: 0.6 }));
    body.position.set(-0.4 + c * 0.64, 1.07 + r * 0.54, -1.75); scene.add(body);
    const m = new THREE.MeshBasicMaterial({ color: 0xaecab8 });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.36), m); s.position.set(-0.4 + c * 0.64, 1.08 + r * 0.54, -1.595); scene.add(s); scr.push(m);
  }
  scene.add(new THREE.AmbientLight(0x54504e, 1.5));
  const glow = new THREE.PointLight(0xb8d8d0, 8, 5, 1.6); glow.position.set(0.2, 1.4, -0.9); scene.add(glow);
  const red = new THREE.PointLight(0xff1010, 3, 5, 1.8); red.position.set(-2.4, 2.5, -1.8); scene.add(red);

  // Minh ngồi quay lưng về phía camera
  const minh = new THREE.Group(); minh.position.set(0.2, 0, -0.1); scene.add(minh);
  const chairM = new THREE.MeshStandardMaterial({ color: 0x15100f, roughness: 0.6 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.5), chairM); seat.position.set(0, 0.5, 0); minh.add(seat);
  const cback = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.07), chairM); cback.position.set(0, 0.88, 0.25); minh.add(cback);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8), chairM); post.position.set(0, 0.25, 0); minh.add(post);
  const jacket = new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.9 });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.62, 12), jacket); torso.position.set(0, 0.88, 0.05); torso.scale.z = 0.7; minh.add(torso);
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), jacket); shoulders.position.set(0, 1.16, 0.05); shoulders.scale.set(1.15, 0.45, 0.7); minh.add(shoulders);
  const head = new THREE.Group(); head.position.set(0, 1.32, 0.05); minh.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), new THREE.MeshStandardMaterial({ color: 0x1a120e, roughness: 1 })); hair.scale.set(0.95, 1.1, 1); head.add(hair);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 8, 0, 6.3, 0, 1.2), new THREE.MeshStandardMaterial({ color: 0x1a2030, roughness: 0.9 })); cap.position.y = 0.02; head.add(cap);

  // tượng cao ngoằng đứng trong góc tối sau lưng Minh (xuất hiện khi có hiện tượng lạ)
  const tall = createMannequin({ tall: 1.45, tone: 0xb9b7ae, kind: 'gent' });
  tall.group.position.set(-1.9, 0, 1.9); tall.group.rotation.y = 0.5; scene.add(tall.group);
  swapToGlb(tall, 2.4);
  tall.group.visible = false;

  const cctv = makeCctv(renderer, scene, camera);
  function render(v, t, active) {
    if (active) {
      head.rotation.y = Math.sin(t * 0.5) * 0.25; head.rotation.x = Math.sin(t * 0.8) * 0.05;
      torso.scale.x = 1 + Math.sin(t * 1.6) * 0.012;
      scr.forEach((m, i) => { const f = 0.75 + Math.sin(t * (8 + i) + i) * 0.1 + (Math.sin(t * 31 + i * 3) > 0.9 ? 0.2 : 0); m.color.setRGB(0.55 * f, 0.8 * f, 0.7 * f); });
      red.intensity = 3 * (0.55 + 0.45 * Math.sin(t * 2.6));
      tall.group.visible = v > 0.05;
      tall.group.scale.setScalar(0.96 + ease(v) * 0.04);
      if (tall.group.visible) tall.group.position.y = Math.sin(t * 7) * 0.003;
    }
    cctv.draw(active);
  }
  return { ...cctv, render };
}



