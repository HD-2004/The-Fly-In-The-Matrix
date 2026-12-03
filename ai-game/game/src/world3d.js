// Cảnh 3D dựng hoàn toàn bằng code: phòng bảo vệ và CAM 4.
// Lưu ý: ColorManagement tắt (xem main.js), mọi màu là giá trị thô như các cảnh 2D.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mkCanvas, rng, grain, stains } from './art.js';
import { CAM2_POSITIONS, CAM3_PORTRAITS, CAM3_KINDS, CAM3_INTRUDER_SRC, CAM4_SPOTS, CAM4_MOVABLE, CAM4_TURN, LUNGE_HIT, LUNGE_HOLD, ROAM_APPROACH, GARDEN_SPOTS } from './game.js';
import { zoomFov } from './view.js';

// Thư mục con của đồ phố Victoria trong public/assets/props (dùng chung cho CAM 1 và CAM 4).
const VS = 'street/';

// Nếu có file public/assets/victorian_lady.glb / victorian_gent.glb thì thay hình nhân dựng bằng code.
let sharedLoader = null; // một GLTFLoader + decoder dùng chung cho mọi lần nạp
async function tryLoadGlb(url) {
  try {
    const head = await fetch(url, { method: 'HEAD' });
    if (!head.ok || (head.headers.get('content-type') || '').includes('text/html')) return null;
    const gltf = await (sharedLoader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)).loadAsync(url);
    gltf.scene.animations = gltf.animations; // clip đi kèm scene (clone/SkeletonUtils.clone giữ lại)
    return gltf.scene;
  } catch (err) { console.warn('GLB lỗi', url, err); return null; }
}

// Đồ trang trí tải về (public/assets/props/*.glb). Gốc model được chuẩn hóa: tâm x/z về 0, đáy y về 0.
const propCache = new Map();
function loadProp(name) {
  if (!propCache.has(name)) propCache.set(name, tryLoadGlb(import.meta.env.BASE_URL + 'assets/props/' + name + '.glb'));
  return propCache.get(name);
}
// opts: x, y, z, ry (xoay quanh trục y), s (tỉ lệ), glow (0..1: tự phát sáng nhẹ để còn thấy trong camera đêm), parent
// Gộp mesh tĩnh: các mesh dưới holder `userData.staticProp` có cùng material + cùng bộ thuộc tính -> 1 mesh (1 draw call).
// Bỏ qua: vật liệu trong suốt, mesh có tương tác (userData.hs), mesh hoạt họa/skinned/instanced, mesh đang ẩn.
const mergeTimers = new WeakMap();
function scheduleStaticMerge(scene) {
  clearTimeout(mergeTimers.get(scene));
  mergeTimers.set(scene, setTimeout(() => mergeStaticProps(scene), 500)); // đợi đợt nạp bất đồng bộ lắng xuống
}
export function mergeStaticProps(scene) {
  scene.updateMatrixWorld(true);
  const groups = new Map();
  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.merged || o.userData.hs || Array.isArray(o.material)) return;
    if (o.material.transparent || o.material.alphaTest > 0) return;
    let p = o, st = false;
    while (p) { if (!p.visible) return; if (p.userData?.staticProp) st = true; p = p.parent; }
    if (!st) return;
    const g = o.geometry; if (!g.attributes.position || !g.attributes.normal) return;
    const sig = Object.keys(g.attributes).sort().map((k) => k + g.attributes[k].itemSize + g.attributes[k].array.constructor.name + g.attributes[k].normalized).join(',') + (g.index ? 'i' : 'n');
    const key = o.material.uuid + '|' + sig;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  let merged = 0;
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue;
    const geos = meshes.map((m) => { const c = m.geometry.clone(); c.applyMatrix4(m.matrixWorld); return c; });
    const mg = mergeGeometries(geos, false);
    geos.forEach((c) => c.dispose());
    if (!mg) continue;
    const mesh = new THREE.Mesh(mg, meshes[0].material); mesh.userData.merged = true; mesh.frustumCulled = false;
    scene.add(mesh);
    meshes.forEach((m) => { m.userData.merged = true; m.visible = false; });
    merged += meshes.length;
  }
  return merged;
}
// Vật liệu dùng chung: mọi bản sao cùng (vật liệu gốc, glow, cutout) dùng chung MỘT material (ít state change, ít program).
const sharedMatCache = new Map();
function sharedMat(m, glow, cutout) {
  const k = m.uuid + '|' + glow + '|' + (cutout ? 1 : 0);
  let c = sharedMatCache.get(k);
  if (!c) {
    c = m.clone();
    if (glow > 0 && c.map) { c.emissive = new THREE.Color(0xffffff); c.emissiveMap = c.map; c.emissiveIntensity = glow; }
    if (cutout) { c.transparent = false; c.alphaTest = 0.5; c.depthWrite = true; } // cỏ/lá: cắt alpha, không trộn (rẻ hơn, không lỗi sắp xếp)
    sharedMatCache.set(k, c);
  }
  return c;
}
// Nhiều bản sao cùng một model tĩnh -> InstancedMesh (mỗi mesh con 1 draw call). list: [{x,y,z,ry,s}]. Trả Promise<boolean> (đã nạp được hay chưa).
export function placeInstanced(scene, name, list, { glow = 0.25, cutout = false } = {}) {
  return loadProp(name).then((src) => {
    if (!src || !list.length) return false;
    const g = src.clone(true); g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3());
    const pivot = new THREE.Matrix4().makeTranslation(-c.x, -b.min.y, -c.z);
    const T = new THREE.Matrix4(), R = new THREE.Matrix4(), S = new THREE.Matrix4(), M = new THREE.Matrix4(), I = new THREE.Matrix4();
    g.traverse((o) => {
      if (!o.isMesh) return;
      const mat = Array.isArray(o.material) ? o.material.map((m) => sharedMat(m, glow, cutout)) : sharedMat(o.material, glow, cutout);
      const im = new THREE.InstancedMesh(o.geometry, mat, list.length);
      list.forEach((it, k) => {
        T.makeTranslation(it.x, it.y || 0, it.z); R.makeRotationY(it.ry || 0); S.makeScale(it.s, it.s, it.s);
        M.copy(T).multiply(R).multiply(S).multiply(pivot).multiply(o.matrixWorld);
        im.setMatrixAt(k, M);
      });
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere?.(); im.frustumCulled = false; // lệch tâm lớn -> tắt cull cho an toàn (1 draw call)
      scene.add(im);
    });
    return true;
  });
}
// fit [x, y, z] (mét, hệ model trước khi xoay ry): co giãn từng trục cho vừa kích thước này, bất kể đơn vị gốc của GLB
// (Desk.glb xuất ở đơn vị cm nên nếu không fit thì rộng ~246 m, nằm ngoài phòng -> "mất bàn").
export function placeProp(scene, name, { x = 0, y = 0, z = 0, ry = 0, s = 1, glow = 0.25, parent = null, fit = null } = {}) {
  const holder = new THREE.Group(); holder.position.set(x, y, z); holder.rotation.y = ry; holder.scale.setScalar(s);
  holder.userData.staticProp = !parent; // gắn vào scene trực tiếp = tĩnh, đủ điều kiện gộp draw call
  (parent || scene).add(holder);
  loadProp(name).then((src) => {
    if (!src) return;
    const g = src.clone(true);
    g.traverse((o) => {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      o.material = sharedMat(o.material, glow, false);
    });
    const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3());
    if (fit) {
      const sz = b.getSize(new THREE.Vector3());
      const k = [fit[0] / Math.max(1e-6, sz.x), fit[1] / Math.max(1e-6, sz.y), fit[2] / Math.max(1e-6, sz.z)];
      const fg = new THREE.Group(); fg.scale.set(k[0], k[1], k[2]);
      g.position.set(-c.x, -b.min.y, -c.z); fg.add(g); holder.add(fg);
    } else {
      g.position.set(-c.x, -b.min.y, -c.z);
      holder.add(g);
    }
    if (!parent) scheduleStaticMerge(scene);
  });
  return holder;
}

// Gộp transform vào lưới rồi ép mọi đỉnh có y < yCut về yCut (cắt phần thân dưới). Trả về group chứa các mesh.
function bakeClampBelow(root, yCut) {
  root.updateMatrixWorld(true);
  const ms = []; root.traverse((o) => { if (o.isMesh) ms.push(o); });
  const holder = new THREE.Group();
  ms.forEach((m) => {
    const geo = m.geometry.clone(); geo.applyMatrix4(m.matrixWorld);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < yCut) p.setY(i, yCut);
    p.needsUpdate = true; geo.computeBoundingSphere(); geo.computeBoundingBox();
    m.geometry = geo; m.removeFromParent(); m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1); m.updateMatrix();
    holder.add(m);
  });
  return holder;
}

// Tìm xương theo tên (three đổi dấu cách thành _), bỏ qua hoa thường.
export function findBone(root, key) {
  const norm = (s) => s.replace(/[\s_.]/g, '').toLowerCase();
  const k = norm(key); let hit = null;
  root.traverse((o) => { if (!hit && o.isBone && norm(o.name) === k) hit = o; });
  return hit;
}
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
// Xoay xương quanh trục thế giới `axis` một góc `ang` (root chưa gắn vào cảnh nên thế giới = hệ model).
export function swingBone(bone, axis, ang) {
  if (!bone) return;
  bone.updateWorldMatrix(true, false);
  const pq = new THREE.Quaternion(); bone.parent?.getWorldQuaternion(pq);
  const r = new THREE.Quaternion().setFromAxisAngle(axis, ang);
  bone.quaternion.premultiply(pq).premultiply(r).premultiply(pq.clone().invert());
  bone.updateMatrixWorld(true);
}
// Hạ cánh tay đang dang ngang (T-pose) xuống dọc thân.
export function dropArm(upper, hand, extra = 0) {
  if (!upper || !hand) return;
  upper.updateWorldMatrix(true, true); hand.updateWorldMatrix(true, false);
  upper.getWorldPosition(_v1); hand.getWorldPosition(_v2);
  const dx = _v2.x - _v1.x, dy = _v2.y - _v1.y;
  // góc quanh trục z đưa hướng tay (dx,dy) về (0,-1): cross = dx*(-1) - dy*0, dot = dx*0 + dy*(-1)
  const ang = Math.atan2(-dx, -dy);
  swingBone(upper, new THREE.Vector3(0, 0, 1), ang + extra * Math.sign(dx || 1));
}
// Ma-nơ-canh dạng lưới tĩnh đang T-pose: bẻ hai cánh tay xuống bằng cách xoay đỉnh quanh vai (trọng số mượt).
export function relaxTPose(root, down = 1.2) {
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  meshes.forEach((m) => {
    const geo = m.geometry.clone(); geo.applyMatrix4(m.matrixWorld);
    m.geometry = geo; m.removeFromParent(); m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1); m.updateMatrix();
    root.add(m);
  });
  const box = new THREE.Box3().setFromObject(root);
  const H = box.max.y - box.min.y, cx = (box.min.x + box.max.x) / 2;
  // độ cao vai = trung vị y của các đỉnh nằm xa thân (cánh tay)
  const ys = [];
  meshes.forEach((m) => { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - cx) > 0.3 * H) ys.push(p.getY(i)); });
  if (ys.length < 20) return;
  ys.sort((a, b) => a - b);
  const ys0 = ys[Math.floor(ys.length / 2)], xs = 0.1 * H, blend = 0.07 * H;
  meshes.forEach((m) => {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) - cx, y = p.getY(i);
      const side = Math.sign(x), ax = Math.abs(x);
      if (ax <= xs || y < box.min.y + 0.55 * H) continue;
      const w = ease(Math.min(1, (ax - xs) / blend));
      const th = -side * down * w; // tay phải (x>0) xoay xuống = góc âm quanh z
      const px = side * xs, dxv = x - px, dyv = y - ys0;
      const c = Math.cos(th), s = Math.sin(th);
      p.setXYZ(i, cx + px + dxv * c - dyv * s, ys0 + dxv * s + dyv * c, p.getZ(i));
    }
    p.needsUpdate = true;
    m.geometry.computeVertexNormals(); m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere();
  });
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
  x.fillStyle = '#f0e8e0'; x.font = 'bold 44px Arial'; x.textAlign = 'center'; x.fillText('WARNING', 256, 76);
  x.fillStyle = '#1a1a1a'; x.font = 'bold 28px Arial';
  ['FLY BRAIN SYSTEM', 'IS ACTIVE', 'POWER ONLY LASTS', '5 USES. NO RECHARGE.'].forEach((t, i) => x.fillText(t, 256, 140 + i * 42));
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

// hipL/hipR/kneeL/kneeR chỉ áp dụng khi hình nhân có `legs` (createSculptedFigure); ma-nơ-canh cũ bỏ qua.
// hip âm = đùi đưa ra trước, knee dương = cẳng chân gập ra sau.
export function poseMannequin(m, { shL = [0, 0.08], elL = 0, shR = [0, -0.08], elR = 0, headY = 0, headX = 0, yaw = 0, hipL = 0, hipR = 0, kneeL = 0, kneeR = 0 }) {
  m.arms.L.sh.rotation.set(shL[0], 0, shL[1]); m.arms.L.el.rotation.set(elL, 0, 0);
  m.arms.R.sh.rotation.set(shR[0], 0, shR[1]); m.arms.R.el.rotation.set(elR, 0, 0);
  m.head.rotation.set(headX, headY, 0);
  m.group.rotation.y = yaw;
  if (m.legs?.L && m.legs?.R) {
    m.legs.L.hip.rotation.set(hipL, 0, 0); m.legs.L.knee.rotation.set(kneeL, 0, 0);
    m.legs.R.hip.rotation.set(hipR, 0, 0); m.legs.R.knee.rotation.set(kneeR, 0, 0);
  }
}

// ---------- Tượng tạc giống người thật (CAM 4, Req 12.7, 12.19; design đợt 6 mục 4) ----------
// Một instance vật liệu cho mọi tượng dựng bằng code; bệ dùng tông tối hơn.
export const SCULPT_MAT = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.45, metalness: 0, emissive: 0x141412 });
export const SCULPT_BASE_MAT = new THREE.MeshStandardMaterial({ color: 0xb8b4ac, roughness: 0.7, metalness: 0 });
const SCULPT_EYE_MAT = new THREE.MeshStandardMaterial({ color: 0x4a4843, roughness: 0.9, metalness: 0 }); // hốc mắt tối

const SC_OUTFITS = {
  drape: { bottom: 'wrap' },                                                     // vải quấn hông (Hermes, David)
  dress: { top: 'bodice', bottom: 'gown', sleeves: 'short' },                    // váy dài (Flower_Maiden)
  lady: { top: 'bodice', bottom: 'gown', sleeves: 'long', hat: 'bonnet' },       // fallback Victorian lady
  gent: { top: 'coat', bottom: 'trousers', sleeves: 'long', feet: 'shoes', hat: 'top' }, // fallback Victorian gent
  rider: { top: 'coat', coatBack: true, bottom: 'trousers', sleeves: 'long', feet: 'boots', hat: 'tricorn' },
  labourer: { top: 'shirt', bottom: 'trousers', wide: true, sleeves: 'rolled', feet: 'boots' },
};

// Nhiễu giá trị 3D (value noise) xác định từ seed, trả về [0, 1).
function scNoise(seed) {
  const R = rng(seed * 7 + 101);
  const v = new Float32Array(256), P = new Uint8Array(256);
  for (let i = 0; i < 256; i++) { v[i] = R(); P[i] = i; }
  for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [P[i], P[j]] = [P[j], P[i]]; }
  const h = (x, y, z) => v[P[(P[(P[x & 255] + (y & 255)) & 255] + (z & 255)) & 255]];
  const s = (t) => t * t * (3 - 2 * t);
  return (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = s(x - xi), w = s(y - yi), q = s(z - zi);
    const a = lerp(lerp(h(xi, yi, zi), h(xi + 1, yi, zi), u), lerp(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), w);
    const b = lerp(lerp(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), lerp(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), w);
    return lerp(a, b, q);
  };
}

// Nội suy tuyến tính profile [[r, y], ...] thành `rows` điểm.
function scResample(prof, rows) {
  const out = [];
  for (let k = 0; k < rows; k++) {
    const s = (k / (rows - 1)) * (prof.length - 1), i = Math.min(Math.floor(s), prof.length - 2), f = s - i;
    out.push([lerp(prof[i][0], prof[i + 1][0], f), lerp(prof[i][1], prof[i + 1][1], f)]);
  }
  return out;
}

// Lathe từ profile [[r, y], ...] (y tăng dần), thiết diện elip sx/sz; dr(y, phi, r) đẩy đỉnh theo bán kính
// (nếp gấp, phình cơ); fn(v, phi, r) chỉnh tự do. phi đo từ +z (mặt trước). Hàn đường nối rồi tính pháp tuyến mượt.
function scLathe(prof, seg, { rows = 0, sx = 1, sz = 1, dr = null, fn = null, phiStart = 0, phiLength = Math.PI * 2 } = {}) {
  const pts = rows ? scResample(prof, rows) : prof;
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(r, 0), y)), seg, phiStart, phiLength);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const r0 = Math.hypot(v.x, v.z), phi = Math.atan2(v.x, v.z);
    const r = r0 > 1e-7 ? Math.max(0, r0 + (dr ? dr(v.y, phi, r0) : 0)) : 0;
    v.x = r * Math.sin(phi) * sx; v.z = r * Math.cos(phi) * sz;
    if (fn) fn(v, phi, r0);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const out = mergeVertices(g, 1e-5);
  g.dispose();
  out.computeVertexNormals();
  return out;
}

// Đoạn chi: radii từ đầu xa (t = 0, y = -len) tới đầu gần khớp (t = 1, y = 0).
function scLimb(len, radii, dr = null) {
  const prof = radii.map((r, i) => [r, -len * (1 - i / (radii.length - 1))]);
  return scLathe(prof, 16, { rows: 12, dr: dr ? (y, phi, r) => dr(1 + y / len, phi, r) : null });
}

function scXf(g, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], order = 'XYZ') {
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], order)), new THREE.Vector3(...s)));
  return g;
}
const scSph = (r, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h);

// Gộp các khối tĩnh của một đoạn xương thành một geometry (1 draw call).
function scMerge(list) {
  const gs = list.map((g) => {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (g.index) return g;
    const m = mergeVertices(g, 1e-6); g.dispose(); return m;
  });
  const out = gs.length === 1 ? gs[0] : mergeGeometries(gs, false);
  if (out !== gs[0]) gs.forEach((g) => g.dispose());
  out.computeBoundingSphere();
  return out;
}

// Nếp vải: vòng ngang uốn lượn và nếp dọc, biên độ trong 0,006–0,012 m.
const scRingFold = (amp, k, ph = 0) => (y, phi) => amp * Math.sin(k * y + 1.3 * Math.sin(2 * phi + ph));
const scVertFold = (amp, n, ph = 0) => (y, phi) => amp * Math.sin(n * phi + ph);

// Mũ (trong hệ head): base = độ cao chân mũ.
function scHat(kind, base, T) {
  const out = [];
  const k = T;
  if (kind === 'top') {
    out.push(scXf(new THREE.CylinderGeometry(0.13 * k, 0.13 * k, 0.01 * k, 24), [0, base, -0.01 * k], [-0.06, 0, 0], [0.92, 1, 1.05]));
    out.push(scXf(new THREE.CylinderGeometry(0.088 * k, 0.094 * k, 0.16 * k, 20), [0, base + 0.08 * k, -0.012 * k], [-0.06, 0, 0], [0.92, 1, 1.08]));
  } else if (kind === 'bowler') {
    out.push(scXf(new THREE.CylinderGeometry(0.12 * k, 0.12 * k, 0.01 * k, 24), [0, base, -0.01 * k], [-0.06, 0, 0], [0.92, 1, 1.05]));
    out.push(scXf(new THREE.SphereGeometry(0.097 * k, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), [0, base, -0.01 * k], [-0.06, 0, 0], [0.92, 1, 1.08]));
  } else if (kind === 'bonnet') {
    out.push(scXf(new THREE.CylinderGeometry(0.15 * k, 0.15 * k, 0.012 * k, 22), [0, base, -0.01 * k], [-0.1, 0, 0], [0.9, 1, 1]));
    out.push(scXf(new THREE.CylinderGeometry(0.09 * k, 0.105 * k, 0.07 * k, 18), [0, base + 0.04 * k, -0.012 * k], [-0.1, 0, 0], [0.92, 1, 1.05]));
    out.push(scXf(scSph(0.028 * k, 8, 6), [0.09 * k, base + 0.05 * k, 0]));
  } else if (kind === 'tricorn') {
    out.push(scXf(new THREE.SphereGeometry(0.098 * k, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), [0, base, -0.01 * k], [-0.05, 0, 0], [0.92, 0.85, 1.08]));
    const ri = 0.088 * k, ro = 0.165 * k, th = 0.006 * k;
    // vành dày (đi ra ở mặt dưới, vòng lên mép, đi vào ở mặt trên), gập lên 3 phía, 3 góc nhọn (một góc phía trước)
    const brim = scLathe([[ri, -th], [ro, -th], [ro + th * 0.5, 0], [ro, th], [ri, th]], 36, {
      fn: (v, phi, r0) => {
        const f = Math.max(0, (r0 - ri) / (ro - ri));
        const c = Math.cos(3 * phi);
        const rr = ri + (r0 - ri) * (1 + 0.45 * Math.max(0, c) ** 4);
        v.x = rr * Math.sin(phi) * 0.95; v.z = rr * Math.cos(phi) * 1.05;
        v.y += 0.06 * k * f ** 1.3 * (0.5 - 0.5 * c);
      },
    });
    out.push(scXf(brim, [0, base, -0.01 * k], [-0.05, 0, 0]));
  }
  return out;
}

// createSculptedFigure: tượng người tạc liền khối, cùng cấu trúc khớp với createMannequin.
// sex 'male' | 'female' (chấp nhận 'm'/'f'); tall = T (hông 0,92·T, vai 1,43·T, đỉnh đầu 1,75·T);
// build nhân bề ngang; outfit là tên trong SC_OUTFITS hoặc object
// { top: bodice|shirt|coat, coatBack, bottom: wrap|gown|trousers, wide, sleeves: long|short|rolled, feet: shoes|boots, hat: top|bowler|bonnet|tricorn, hairAmp }.
// Dùng cho chỉ số 1, 3, 5, 6, người cưỡi ở chỉ số 2 và fallback của 4, 7 (chỉ số 0 dùng createCarvedFigure).
function createSculptedFigure({ sex = 'male', tall = 1, build = 1, outfit, seed = 1 } = {}) {
  const male = sex === 'male' || sex === 'm';
  const T = tall, W = build;
  const o = { ...(typeof outfit === 'string' ? SC_OUTFITS[outfit] : (outfit ?? SC_OUTFITS[male ? 'drape' : 'dress'])) };
  const noise = scNoise(seed);
  const root = new THREE.Group();
  const mesh = (parent, list, mat = SCULPT_MAT) => { const m = new THREE.Mesh(scMerge(list), mat); parent.add(m); return m; };
  const parts = {};

  // ---- thân: lathe 14 điểm (đáy chậu → eo → ngực → vai), thiết diện elip ----
  const torsoProf = (male
    ? [[0, 0.84], [0.10, 0.85], [0.165, 0.90], [0.17, 0.96], [0.155, 1.03], [0.15, 1.08], [0.16, 1.14], [0.175, 1.22], [0.185, 1.30], [0.19, 1.36], [0.185, 1.41], [0.15, 1.455], [0.08, 1.475], [0, 1.48]]
    : [[0, 0.84], [0.11, 0.85], [0.18, 0.90], [0.185, 0.95], [0.165, 1.01], [0.135, 1.08], [0.14, 1.14], [0.155, 1.22], [0.16, 1.29], [0.16, 1.35], [0.155, 1.40], [0.125, 1.445], [0.07, 1.47], [0, 1.475]]
  ).map(([r, y]) => [r * W, y * T]);
  const depth = male ? 0.62 : 0.64;
  const torsoR = (y) => { // bán kính profile tại độ cao y
    for (let i = 0; i < torsoProf.length - 1; i++) {
      const [r0, y0] = torsoProf[i], [r1, y1] = torsoProf[i + 1];
      if (y >= y0 && y <= y1) return lerp(r0, r1, (y - y0) / (y1 - y0 || 1));
    }
    return 0;
  };
  const rootList = [];
  const top = o.top;
  const topOfs = { bodice: 0.008, shirt: 0.015, coat: 0.022 }[top] ?? 0;
  if (top) {
    const fr = scRingFold(top === 'bodice' ? 0.006 : 0.008, top === 'coat' ? 34 : 46, seed);
    const fv = scVertFold(0.006, top === 'bodice' ? 12 : 7, seed * 0.7);
    // vải đi theo thân, nếp ngang và dọc; tắt dần ở hai cực để giữ bề mặt kín
    rootList.push(scLathe(torsoProf, 24, { rows: 24, sz: depth, dr: (y, phi, r) => (r > 0.03 * W ? topOfs + fr(y, phi) * (y > 0.95 * T && y < 1.42 * T ? 1 : 0.3) + fv(y, phi) * (top === 'bodice' ? 0.6 : 1) : 0) }));
    if (top !== 'bodice') rootList.push(scXf(new THREE.TorusGeometry(0.06 * W, 0.012, 6, 16), [0, 1.455 * T, 0.005], [Math.PI / 2 + 0.25, 0, 0], [1, 0.85, 1])); // cổ áo
  } else {
    rootList.push(scLathe(torsoProf, 24, { sz: depth }));
  }
  if (male && !top) { // cơ ngực: 2 sphere chìm một nửa vào thân
    const zf = torsoR(1.31 * T) * depth;
    for (const sx of [-1, 1]) rootList.push(scXf(new THREE.SphereGeometry(0.5, 14, 10), [sx * 0.075 * W, 1.31 * T, zf - 0.02], [0, sx * 0.25, 0], [0.13 * W, 0.09, 0.07]));
  }
  if (!male) { // ngực nữ (dưới áo thì thành khối áo)
    const zf = torsoR(1.28 * T) * depth + topOfs;
    for (const sx of [-1, 1]) rootList.push(scXf(scSph(1, 14, 10), [sx * 0.068 * W, 1.27 * T, zf - 0.03], [0, sx * 0.3, 0], [0.058 * W, 0.052, 0.045]));
  }
  // vải quấn hông, quần, váy, vạt áo khoác
  if (o.bottom === 'wrap') {
    const rh = (male ? 0.172 : 0.187) * W + 0.03;
    const prof = [[rh + 0.012, 0.76], [rh + 0.006, 0.82], [rh, 0.88], [rh - 0.004, 0.94], [torsoR(1.0 * T) + 0.02, 1.0]].map(([r, y]) => [r, y * T]);
    const f = scNoise(seed + 3);
    rootList.push(scLathe(prof, 24, {
      rows: 12, sz: depth + 0.05,
      dr: (y, phi) => 0.009 * Math.sin(38 * y + 3 * phi + seed) + 0.003 * Math.sin(5 * phi),
      fn: (v, phi) => { if (v.y < 0.8 * T) v.y += 0.06 * T * (f(phi * 1.3 + 5, 0.5, 0.5) - 0.3) + 0.03 * T * Math.sin(phi + seed); }, // mép dưới so le
    }));
    rootList.push(scXf(new THREE.TorusGeometry(torsoR(1.0 * T) + 0.02, 0.014, 6, 24), [0, 1.0 * T, 0], [Math.PI / 2, 0, 0], [1, depth + 0.05, 1])); // nút thắt vải
  } else if (o.bottom === 'gown') {
    const prof = [[0.40, 0.0], [0.39, 0.05], [0.34, 0.25], [0.28, 0.5], [0.22, 0.75], [0.19, 0.9], [0.165, 1.0], [0.15, 1.04]].map(([r, y]) => [r * W, y * T]);
    rootList.push(scLathe(prof, 40, { rows: 18, sz: 0.9, dr: (y, phi) => lerp(0.012, 0.006, Math.min(1, y / T)) * Math.sin(10 * phi + seed) + 0.004 * Math.sin(16 * y + phi) }));
    rootList.push(scXf(new THREE.TorusGeometry(0.152 * W, 0.012, 6, 24), [0, 1.04 * T, 0], [Math.PI / 2, 0, 0], [1, 0.8, 1])); // thắt eo
  } else if (o.bottom === 'trousers') {
    rootList.push(scXf(new THREE.TorusGeometry(torsoR(0.98 * T) + topOfs + 0.006, 0.012, 6, 24), [0, 0.98 * T, 0], [Math.PI / 2, 0, 0], [1, depth, 1])); // thắt lưng
  }
  if (top === 'coat') { // vạt áo khoác dài tới gối (người cưỡi: chỉ nửa sau để đùi đưa ra trước không xuyên vạt)
    const prof = [[0.25, 0.5], [0.23, 0.62], [0.21, 0.76], [0.195, 0.88], [0.185, 1.0]].map(([r, y]) => [r * W, y * T]);
    rootList.push(scLathe(prof, o.coatBack ? 16 : 28, {
      rows: 12, sz: 0.78, dr: (y, phi) => 0.01 * Math.sin(8 * phi + seed) * (1 - (y / T - 0.5) * 1.5),
      ...(o.coatBack ? { phiStart: Math.PI / 2, phiLength: Math.PI } : {}),
    }));
  }
  parts.torso = mesh(root, rootList);

  // ---- cổ + đầu ----
  const neck = new THREE.Group(); neck.position.set(0, 1.465 * T, 0); root.add(neck);
  const nr = (male ? 0.052 : 0.043) * W;
  parts.neck = mesh(neck, [scLathe([[nr * 1.08, -0.05 * T], [nr, 0.0], [nr * 0.96, 0.04 * T], [nr * 0.95, 0.075 * T]], 16, { rows: 5, sz: 1.05 })]);
  const head = new THREE.Group(); head.position.set(0, 0.06 * T, 0); neck.add(head);
  const hh = 0.233 * T, y0 = -0.008 * T; // cao đầu ≈ H/7,5; cằm ở 1,517·T, đỉnh ở 1,75·T
  const yU = (u) => y0 + u * hh;
  const skullProf = [[0, 0], [0.14, 0.015], [0.24, 0.07], [0.30, 0.17], [0.335, 0.3], [0.36, 0.42], [0.38, 0.55], [0.395, 0.68], [0.38, 0.8], [0.33, 0.9], [0.22, 0.97], [0, 1]];
  const RU = (u) => { for (let i = 0; i < skullProf.length - 1; i++) if (u <= skullProf[i + 1][1]) return lerp(skullProf[i][0], skullProf[i + 1][0], (u - skullProf[i][1]) / (skullProf[i + 1][1] - skullProf[i][1])) * hh; return 0; };
  const HX = 0.8; // bề ngang sọ so với bề sâu
  const surfZ = (x, u) => { const r = RU(u); return r * Math.sqrt(Math.max(0, 1 - (x / (r * HX)) ** 2)); };
  const headList = [];
  // sọ: trán–gáy–cằm (hàm dưới thu hẹp phía trước, gáy thu vào cổ)
  headList.push(scLathe(skullProf.map(([r, u]) => [r * hh, yU(u)]), 24, {
    sx: HX,
    fn: (v) => {
      const u = (v.y - y0) / hh;
      if (v.z > 0 && u < 0.35) v.x *= 0.75 + 0.25 * (u / 0.35);
      if (v.z < 0) v.z *= 1.08 * (u < 0.35 ? 0.55 + 1.3 * u : 1);
    },
  }));
  const jw = (male ? 0.05 : 0.041) * T;
  headList.push(scXf(scSph(1, 14, 8), [0, yU(0.14), 0.03 * T], [0, 0, 0], [jw, 0.03 * T, 0.045 * T])); // hàm
  headList.push(scXf(scSph(0.021 * T, 10, 8), [0, yU(0.06), surfZ(0, 0.06) - 0.012 * T])); // cằm
  headList.push(scXf(scSph(1, 10, 8), [0, yU(0.38), surfZ(0, 0.38) - 0.004 * T], [-0.25, 0, 0], [0.018 * T, 0.03 * T, 0.025 * T])); // mũi
  for (const sx of [-1, 1]) {
    headList.push(scXf(new THREE.CapsuleGeometry(0.011 * T, 0.03 * T, 3, 6), [sx * 0.026 * T, yU(0.57), surfZ(0.026 * T, 0.57) - 0.004 * T], [0, sx * 0.4, Math.PI / 2], [1, 1, 0.8], 'YXZ')); // cung mày
    headList.push(scXf(scSph(1, 10, 8), [sx * 0.038 * T, yU(0.42), surfZ(0.038 * T, 0.42) - 0.008 * T], [0, 0, 0], [0.02 * T, 0.014 * T, 0.016 * T])); // gò má
    headList.push(scXf(scSph(1, 8, 6), [sx * RU(0.47) * HX * 0.97, yU(0.47), -0.005 * T], [0, 0, 0], [0.012 * T, 0.028 * T, 0.018 * T])); // tai
  }
  // tóc tạc: sphere cap đẩy đỉnh theo value noise; phần dưới đường chân tóc thụt vào trong sọ
  if (!o.hat) {
    const amp = o.hairAmp ?? (male ? 0.01 : 0.008), freq = 1 / (0.022 * T);
    const rx = RU(0.68) * HX + 0.009 * T, ry = 0.45 * hh + 0.01 * T, rz = RU(0.68) * 1.08 + 0.01 * T, cy = yU(0.55), cz = -0.004 * T;
    const hair = new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.85);
    const p = hair.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i), dy = p.getY(i), dz = p.getZ(i);
      const f = Math.min(1, Math.max(0, (dz + 0.3) / 1.1));
      const th = lerp(male ? -0.6 : -0.8, 0.35, f);
      let x = dx * rx, y = dy * ry, z = dz * rz;
      if (dy < th) { x *= 0.6; y *= 0.6; z *= 0.6; } else {
        const n = noise(x * freq, y * freq, z * freq) * 0.7 + noise(x * freq * 2.3 + 9, y * freq * 2.3, z * freq * 2.3) * 0.3;
        const k = 1 + (amp * (2 * n - 1) + amp * 0.5) / Math.hypot(x, y, z);
        x *= k; y *= k; z *= k;
      }
      p.setXYZ(i, x, y + cy, z + cz);
    }
    hair.deleteAttribute('normal'); hair.deleteAttribute('uv');
    const hm = mergeVertices(hair, 1e-6); hair.dispose(); hm.computeVertexNormals();
    headList.push(hm);
    if (!male) { // búi tóc
      const bun = scSph(0.042 * T, 14, 10), bp = bun.attributes.position;
      for (let i = 0; i < bp.count; i++) {
        const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), n = noise(x * freq + 40, y * freq, z * freq);
        const k = 1 + (amp * (2 * n - 1)) / (0.042 * T);
        bp.setXYZ(i, x * k, y * k, z * k);
      }
      bun.computeVertexNormals();
      headList.push(scXf(bun, [0, yU(0.8), -RU(0.8) * 1.08 - 0.012 * T]));
    }
  } else {
    headList.push(...scHat(o.hat, yU(0.8), T));
  }
  parts.head = mesh(head, headList);
  // hốc mắt tối, chìm nhẹ dưới cung mày
  parts.eyes = mesh(head, [-1, 1].map((sx) => scXf(scSph(1, 10, 8), [sx * 0.03 * T, yU(0.5), surfZ(0.03 * T, 0.5) - 0.004 * T], [0, sx * 0.35, 0], [0.017 * T, 0.012 * T, 0.009 * T])), SCULPT_EYE_MAT);
  parts.face = [parts.eyes];

  // ---- tay ----
  const arms = {};
  parts.arms = {};
  const fem = male ? 1 : 0.84;
  const shX = (male ? 0.175 : 0.15) * W;
  const sl = o.sleeves, slOfs = sl ? 0.012 : 0;
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const sh = new THREE.Group(); sh.position.set(sx * shX, 1.43 * T, 0); root.add(sh);
    const upR = [0.036, 0.037, 0.040, 0.045, 0.048, 0.047, 0.046, 0.047, 0.05].map((r) => r * fem * W);
    const foR = [0.024, 0.025, 0.028, 0.033, 0.038, 0.041, 0.040, 0.037].map((r) => r * fem * W);
    const upLen = 0.30 * T, foLen = 0.26 * T;
    const ringF = scRingFold(0.008, 70, seed + (sx > 0 ? 1 : 2));
    const upClothed = sl === 'long' || sl === 'rolled';
    const upDr = (t, phi) => 0.004 * Math.max(0, Math.cos(phi)) * Math.exp(-(((t - 0.6) / 0.2) ** 2)) // bắp tay trước
      + (upClothed ? slOfs + ringF(t * upLen, phi) * (t < 0.35 ? 1 : 0.35) : 0);
    const shList = [scXf(scSph(1, 14, 10), [sx * 0.004, 0, 0], [0, 0, 0], [(0.055 * fem + (top ? topOfs * 0.8 : 0)) * W, 0.058 * fem * W + (top ? topOfs : 0), 0.052 * fem * W + (top ? topOfs * 0.8 : 0)]), scLimb(upLen, upR, upDr)];
    if (sl === 'short') { // tay áo ngắn: ống vải nửa trên cánh tay, mép có nếp
      shList.push(scLathe(upR.slice(4).map((r, i) => [r + 0.014, -upLen * (0.5 - i * 0.125)]), 16, { rows: 6, dr: (y, phi) => 0.007 * Math.sin(5 * phi + seed) * (y < -upLen * 0.3 ? 1 : 0.3) }));
    }
    const shM = mesh(sh, shList);
    const el = new THREE.Group(); el.position.y = -upLen; sh.add(el);
    const elR = Math.max(upR[0] + (upClothed ? slOfs : 0), foR[foR.length - 1] + (sl === 'long' ? slOfs : 0)) * 1.02;
    const foDr = (t, phi) => 0.003 * Math.max(0, -Math.cos(phi)) * Math.exp(-(((t - 0.75) / 0.15) ** 2))
      + (sl === 'long' ? slOfs + ringF(t * foLen, phi) * (t > 0.7 ? 1 : 0.4) : 0);
    const elList = [scSph(elR, 12, 8), scLimb(foLen, foR, foDr)];
    if (sl === 'long' && top === 'coat') elList.push(scXf(new THREE.TorusGeometry(foR[1] + slOfs + 0.004, 0.009, 6, 16), [0, -foLen * 0.9, 0], [Math.PI / 2, 0, 0])); // cổ tay áo
    if (sl === 'rolled') elList.push(scXf(new THREE.TorusGeometry(foR[6] + 0.012, 0.014, 6, 16), [0, -0.05 * T, 0], [Math.PI / 2, 0, 0], [1, 1, 1.3])); // tay áo xắn
    const elM = mesh(el, elList);
    // bàn tay: khối găng + 4 ngón capsule gập 20° vào lòng + ngón cái
    const hand = new THREE.Group(); hand.position.y = -foLen; el.add(hand);
    const hk = T * (male ? 1 : 0.9);
    const handList = [scSph(0.026 * hk, 10, 8), scXf(scSph(1, 12, 8), [-sx * 0.002, -0.045 * hk, 0], [0, 0, 0], [0.017 * hk, 0.048 * hk, 0.041 * hk])];
    [[0.027, 0.045], [0.009, 0.05], [-0.009, 0.048], [-0.027, 0.038]].forEach(([z, len]) => {
      const f = new THREE.CapsuleGeometry(0.009 * hk, (len - 0.018) * hk, 2, 6); f.translate(0, -len * hk / 2, 0);
      handList.push(scXf(f, [-sx * 0.004 * hk, -0.085 * hk, z * hk], [0, 0, -sx * rad(20)]));
    });
    const th = new THREE.CapsuleGeometry(0.01 * hk, 0.022 * hk, 2, 6); th.translate(0, -0.021 * hk, 0);
    handList.push(scXf(th, [-sx * 0.006 * hk, -0.028 * hk, 0.036 * hk], [-0.6, 0, -sx * 0.4]));
    const handM = mesh(hand, handList);
    arms[side] = { sh, el, hand };
    parts.arms[side] = { upper: shM, fore: elM, hand: handM };
  }

  // ---- chân ----
  const legs = {};
  parts.legs = {};
  const hipX = (male ? 0.09 : 0.1) * W;
  const tr = o.bottom === 'trousers', trOfs = tr ? 0.014 : 0;
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const hip = new THREE.Group(); hip.position.set(sx * hipX, 0.92 * T, 0); root.add(hip);
    const thR = [0.048, 0.05, 0.056, 0.064, 0.071, 0.076, 0.079, 0.08, 0.078].map((r) => r * (male ? 1 : 1.04) * W);
    const shR = (o.wide
      ? [0.064, 0.063, 0.062, 0.061, 0.06, 0.06, 0.058, 0.056, 0.054].map((r) => r - trOfs)
      : [0.03, 0.031, 0.036, 0.044, 0.052, 0.055, 0.052, 0.048, 0.047]).map((r) => r * (male ? 1 : 0.92) * W);
    const thLen = 0.46 * T, shLen = 0.40 * T;
    const fold = scRingFold(0.007, 55, seed + sx * 3);
    const hipM = mesh(hip, [
      scSph(thR[thR.length - 1] + trOfs, 14, 10),
      scLimb(thLen, thR, (t, phi) => (tr ? trOfs + fold(t * thLen, phi) * (t < 0.25 ? 1 : 0.4) : 0)),
    ]);
    const knee = new THREE.Group(); knee.position.y = -thLen; hip.add(knee);
    const boots = o.feet === 'boots', shoes = o.feet === 'shoes';
    const kneeList = [
      scSph(Math.max(thR[0], shR[shR.length - 1]) + trOfs + 0.002, 12, 10),
      scLimb(shLen, shR, (t, phi) => 0.01 * Math.max(0, -Math.cos(phi)) * Math.exp(-(((t - 0.65) / 0.18) ** 2)) * (o.wide ? 0 : 1) // bắp chân
        + (boots && t < 0.55 ? 0.02 : 0) + (tr ? trOfs + fold(t * shLen, phi) * (t < 0.3 ? 1 : 0.5) : 0)),
      scSph(shR[0] + (boots ? 0.02 : trOfs) + 0.002, 12, 8).translate(0, -shLen, 0), // mắt cá
    ];
    if (boots) kneeList.push(scXf(new THREE.TorusGeometry(shR[4] + 0.02, 0.008, 6, 16), [0, -shLen * 0.45, 0], [Math.PI / 2, 0, 0])); // miệng ủng
    const floorY = -0.46 * T;
    if (shoes || boots) {
      kneeList.push(scXf(scSph(1, 14, 8), [0, floorY + 0.036 * T, 0.045 * T], [0.08, 0, 0], [0.048 * W, 0.036 * T, 0.13 * T])); // mũi giày
      kneeList.push(scXf(new THREE.BoxGeometry(0.095 * W, 0.015 * T, 0.27 * T), [0, floorY + 0.0075 * T, 0.045 * T])); // đế
    } else {
      kneeList.push(scXf(scSph(1, 14, 8), [0, floorY + 0.03 * T, 0.05 * T], [0.1, 0, 0], [0.04 * W, 0.03 * T, 0.11 * T])); // bàn chân
      kneeList.push(scXf(scSph(0.03 * T, 10, 8), [0, floorY + 0.03 * T, -0.012 * T])); // gót
    }
    const kneeM = mesh(knee, kneeList);
    legs[side] = { hip, knee };
    parts.legs[side] = { thigh: hipM, shin: kneeM };
  }

  return { group: root, head, neck, arms, legs, parts, T, sex: male ? 'male' : 'female' };
}

// ---------- 5 loại tượng CAM 4 và bệ (design đợt 6 mục 1, 5; Req 12.8–12.13, 12.18, 12.20) ----------
// Ma trận của obj trong hệ root (sau khi đã đặt tư thế).
function scLocalMatrix(root, obj) {
  root.updateMatrixWorld(true);
  return new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(obj.matrixWorld);
}
const scLocalPos = (root, obj, p = [0, 0, 0]) => new THREE.Vector3(...p).applyMatrix4(scLocalMatrix(root, obj));
// Gắn obj vào parent sao cho ma trận của obj trong hệ root bằng M (vật tĩnh đi theo khớp).
function scAttachAt(root, parent, obj, M) {
  scLocalMatrix(root, parent).invert().multiply(M).decompose(obj.position, obj.quaternion, obj.scale);
  parent.add(obj);
}
// Ống lathe giữa hai điểm, bán kính radii từ p0 tới p1, có nắp; sx/sz = thiết diện elip.
function scTube(p0, p1, radii, { seg = 14, rows = 8, sx = 1, sz = 1, dr = null } = {}) {
  const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1), len = a.distanceTo(b);
  const prof = scResample(radii.map((r, i) => [r, (len * i) / (radii.length - 1)]), Math.max(rows, radii.length));
  const g = scLathe([[0, 0], ...prof, [0, len]], seg, { sx, sz, dr });
  g.applyMatrix4(new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize()), new THREE.Vector3(1, 1, 1)));
  return g;
}
// Đẩy đỉnh geometry theo hàm f(v) rồi tính lại pháp tuyến.
function scDisplace(g, f) {
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); f(v); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
}
const scMesh = (parent, list, mat = SCULPT_MAT) => { const m = new THREE.Mesh(scMerge(list), mat); parent.add(m); return m; };

// Vỏ chung: bệ là con của group, thân trong group con `body` ở y = chiều cao bệ, group.position.y = 0.
function scStatue(fig, baseList, baseH, yaw, extra = {}) {
  const group = new THREE.Group();
  const base = baseList.length ? scMesh(group, baseList, SCULPT_BASE_MAT) : null; // [] = không bệ (fallback 4, 7)
  const body = new THREE.Group(); body.position.y = baseH; group.add(body);
  body.add(fig.group);
  group.rotation.y = yaw;
  return {
    group, body, base, head: fig.head, neck: fig.neck, arms: fig.arms, legs: fig.legs, parts: fig.parts, figure: fig,
    baseH, headY0: baseH + 1.6 * fig.T, pitchMax: 0.6, ...extra,
  };
}

// Hermes (chỉ số 1): tay phải cụt giữa cẳng tay giơ lên, vải vắt tay trái, cột thân cây, vải quấn hông.
function buildHermes(seed = 11) {
  const W = 1.05;
  const fig = createSculptedFigure({ sex: 'male', build: W, outfit: 'drape', seed });
  poseMannequin(fig, { shR: [-2.6, -0.15], elR: -0.3, shL: [-0.2, 0.25], elL: -1.4, headY: 0.35 });
  const root = fig.group, nz = scNoise(seed + 5);
  // cắt cẳng tay phải ở giữa: bỏ cẳng tay + bàn tay, dựng nửa cẳng tay và nắp tròn sần
  const pa = fig.parts.arms.R;
  for (const mm of [pa.fore, pa.hand]) { mm.removeFromParent(); mm.geometry.dispose(); }
  const len = 0.13, rCut = 0.0355 * W;
  const cap = scDisplace(new THREE.SphereGeometry(rCut, 12, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.45, 1), (v) => {
    const k = 1 + 0.22 * (nz(v.x * 90, v.y * 90, v.z * 90) - 0.5) * Math.min(1, -v.y / (rCut * 0.45));
    v.multiplyScalar(k); v.y -= len;
  });
  pa.fore = scMesh(fig.arms.R.el, [scSph(0.037 * W * 1.02, 12, 8), scLimb(len, [0.0355, 0.038, 0.041, 0.040, 0.037].map((r) => r * W)), cap]);
  pa.hand = null;
  // vải vắt qua cẳng tay trái, rủ hai bên (tấm 0,35 × 0,9 dày 0,012 uốn bằng đẩy đỉnh)
  const E = scLocalPos(root, fig.arms.L.el), Hd = scLocalPos(root, fig.arms.L.hand);
  const mid = E.clone().lerp(Hd, 0.45);
  const fz = Hd.clone().sub(E).setY(0).normalize(), up = new THREE.Vector3(0, 1, 0), fx = new THREE.Vector3().crossVectors(up, fz);
  const R0 = 0.05, wrap = (R0 * Math.PI) / 2;
  const cloth = scDisplace(new THREE.BoxGeometry(0.9, 0.012, 0.35, 28, 1, 8), (v) => {
    const u = v.x, t = v.y, w = v.z, rr = R0 + 0.006 + t;
    if (Math.abs(u) <= wrap) { const a = u / R0; v.set(rr * Math.sin(a), rr * Math.cos(a), w); return; }
    const s = Math.abs(u) - wrap, fold = Math.min(1, s * 5);
    v.set(Math.sign(u) * (rr + s * 0.18 + 0.012 * Math.sin(w * 30 + s * 7 + seed) * fold), -s - 0.05 * Math.max(0, s - 0.2) * Math.sin(w * 11 + u * 3), w + 0.02 * s * Math.sin(s * 9));
  });
  cloth.applyMatrix4(new THREE.Matrix4().makeBasis(fx, up, fz).setPosition(mid));
  fig.parts.drape = scMesh(root, [cloth]);
  // cột đỡ thân cây cạnh chân trái, vỏ sần theo nhiễu, một mấu cành cụt
  const trunk = scLathe([[0.085, 0], [0.08, 0.1], [0.076, 0.4], [0.072, 0.66], [0.064, 0.705], [0, 0.715]], 16, {
    rows: 14, dr: (y, phi, r) => (r > 0.03 ? 0.016 * (nz(Math.cos(phi) * 3, y * 9, Math.sin(phi) * 3) - 0.5) + 0.004 * Math.sin(7 * phi + y * 3) : 0),
  });
  fig.parts.trunk = scMesh(root, [scXf(trunk, [-0.25, 0, -0.06]), scTube([-0.25, 0.48, -0.06], [-0.33, 0.57, 0.0], [0.034, 0.024])]);
  return scStatue(fig, [scXf(new THREE.BoxGeometry(0.7, 0.5, 0.7), [0, 0.25, 0])], 0.5, 0.3);
}

// David (chỉ số 3): contrapposto (chân trụ phải, chân trái thả), tay trái đặt ở vai, tóc xoăn, vải quấn hông, bệ cao.
function buildDavid(seed = 13) {
  const fig = createSculptedFigure({ sex: 'male', outfit: { bottom: 'wrap', hairAmp: 0.015 }, seed });
  poseMannequin(fig, { shL: [-1.9, 0.6], elL: -2.3, shR: [0.04, -0.06], elR: -0.12, headY: -0.5, hipR: 0, kneeR: 0, hipL: 0.18, kneeL: 0.32 });
  fig.group.rotation.z = rad(4); // thân nghiêng 4°, hông bên chân trụ nâng lên
  return scStatue(fig, [scXf(new THREE.BoxGeometry(0.75, 0.9, 0.75), [0, 0.45, 0])], 0.9, 0);
}

// Flower_Maiden (chỉ số 5): váy dài 10 nếp, tay phải giơ giữ vòng hoa trên đầu, giỏ hoa dưới chân trái, bệ tròn.
function buildFlowerMaiden(seed = 15) {
  // build 0,9 để mép váy (r ≈ 0,36) chừa chỗ cho giỏ hoa trong bệ r 0,45
  const fig = createSculptedFigure({ sex: 'female', build: 0.9, outfit: 'dress', seed });
  poseMannequin(fig, { shR: [-2.9, -0.3], elR: -1.2, shL: [0.1, 0.15], elL: -0.5, headX: -0.1 });
  const root = fig.group, up = new THREE.Vector3(0, 1, 0);
  const flower = (list, p, r) => {
    list.push(scXf(scSph(1, 10, 6), p, [0, 0, 0], [r, r * 0.7, r]));
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; list.push(scXf(scSph(r * 0.55, 6, 4), [p[0] + Math.cos(a) * r * 0.9, p[1] - r * 0.15, p[2] + Math.sin(a) * r * 0.9])); }
  };
  // vòng hoa: torus r 0,13 + 10 bông, tâm trên đỉnh đầu, nghiêng để vành chạm bàn tay phải
  const top = scLocalPos(root, fig.head, [0, 0.225, 0]), palm = scLocalPos(root, fig.arms.R.hand, [0, -0.05, 0]);
  const Rw = 0.13, dir = palm.clone().sub(top).setY(0);
  const dh = dir.length();
  if (dh < 1e-4) dir.set(1, 0, 0); else dir.normalize();
  const C = top.clone().add(new THREE.Vector3(0, 0.05, 0)).addScaledVector(dir, Math.min(0.06, Math.max(0, dh - Rw)));
  const tiltA = Math.max(-0.6, Math.min(0.6, Math.atan2(palm.y - C.y, Rw)));
  const wl = [new THREE.TorusGeometry(Rw, 0.02, 8, 32).rotateX(Math.PI / 2)];
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; flower(wl, [Math.cos(a) * Rw, 0.012, Math.sin(a) * Rw], 0.024); }
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().crossVectors(dir, up).normalize(), tiltA);
  fig.parts.wreath = scMesh(root, wl.map((g) => g.applyMatrix4(new THREE.Matrix4().compose(C, q, new THREE.Vector3(1, 1, 1)))));
  // giỏ hoa đan (lathe có sọc đan) + quai + hoa, đặt trên bệ phía trước chân trái, tựa vào mép váy
  const bx = -0.19, bz = 0.33;
  const basket = scLathe([[0, 0], [0.06, 0], [0.072, 0.04], [0.08, 0.1], [0.085, 0.12], [0.075, 0.123], [0.07, 0.11], [0.062, 0.045], [0, 0.015]], 20, {
    dr: (y, phi, r) => (r > 0.03 && y < 0.118 ? 0.004 * Math.sin(12 * phi + (Math.floor(y / 0.02) % 2) * Math.PI) : 0),
  });
  const bl = [basket, scXf(new THREE.TorusGeometry(0.07, 0.007, 6, 16, Math.PI), [0, 0.12, 0])];
  [[0, 0.115, 0], [0.04, 0.11, 0.02], [-0.04, 0.11, -0.01], [0.01, 0.11, -0.045], [-0.02, 0.105, 0.045], [0.045, 0.105, -0.03], [-0.045, 0.105, 0.03]].forEach((p) => flower(bl, p, 0.022));
  fig.parts.basket = scMesh(root, bl.map((g) => scXf(g, [bx, 0, bz], [0, 0.7, 0], [0.8, 0.8, 0.8])));
  return scStatue(fig, [new THREE.CylinderGeometry(0.45, 0.45, 0.35, 36).translate(0, 0.175, 0)], 0.35, -0.2);
}

// Pickaxe_Labourer (chỉ số 6): áo vải thô xắn tay, quần ống rộng, ủng, cuốc chéo trước ngực, tấm đá thấp.
function buildPickaxeLabourer(seed = 17) {
  const fig = createSculptedFigure({ sex: 'male', build: 1.1, outfit: 'labourer', seed });
  poseMannequin(fig, { shR: [-0.9, -0.2], elR: -1.3, shL: [-1.1, 0.35], elL: -1.0 });
  const root = fig.group;
  // cán đi qua hai nắm tay (tay phải giữ gốc, tay trái ôm cán), lưỡi cuốc ở đầu trên
  const pR = scLocalPos(root, fig.arms.R.hand, [0, -0.06, 0]), pL = scLocalPos(root, fig.arms.L.hand, [0, -0.06, 0]);
  const Y = pL.clone().sub(pR).normalize(), X = new THREE.Vector3(0, 0, 1).cross(Y).normalize(), Z = new THREE.Vector3().crossVectors(X, Y);
  const hl = [new THREE.CylinderGeometry(0.022, 0.024, 0.9, 10).translate(0, 0.3, 0)]; // y ∈ [-0.15, 0.75]
  const pk = new THREE.Shape(), N = 14, half = 0.26;
  const yt = (x) => -0.06 * (x / half) ** 2 + 0.022 * (1 - (x / half) ** 2), yb = (x) => -0.06 * (x / half) ** 2 - 0.022 * (1 - (x / half) ** 2);
  pk.moveTo(-half, yt(-half));
  for (let i = 1; i <= N; i++) { const x = -half + (2 * half * i) / N; pk.lineTo(x, yt(x)); }
  for (let i = N - 1; i >= 0; i--) { const x = -half + (2 * half * i) / N; pk.lineTo(x, yb(x)); }
  const head = new THREE.ExtrudeGeometry(pk, { depth: 0.034, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 });
  hl.push(head.translate(0, 0.74, -0.017), new THREE.CylinderGeometry(0.036, 0.036, 0.075, 10).translate(0, 0.74, 0));
  const pick = new THREE.Mesh(scMerge(hl), SCULPT_MAT);
  scAttachAt(root, fig.arms.R.hand, pick, new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(pR));
  fig.parts.pickaxe = pick;
  return scStatue(fig, [scXf(new THREE.BoxGeometry(0.6, 0.08, 0.6), [0, 0.04, 0])], 0.08, -0.6);
}

// Kiếm lưỡi cong: gốc tại chắn tay trên trục lưỡi, lưỡi dọc +y, sống lưng cong về +x, chuôi ở y < 0.
function makeSabre() {
  const L = 0.82, c = 0.07, N = 18, sh = new THREE.Shape();
  const w = (t) => 0.034 * (t < 0.82 ? 1 - 0.25 * t : (1 - 0.25 * 0.82) * (1 - (t - 0.82) / 0.18));
  sh.moveTo(0, 0);
  for (let i = 1; i <= N; i++) { const t = i / N; sh.lineTo(c * t * t, L * t); }
  for (let i = N - 1; i >= 0; i--) { const t = i / N; sh.lineTo(c * t * t - w(t), L * t); }
  const blade = new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 }).translate(0.017, 0, -0.004);
  return new THREE.Mesh(scMerge([
    blade,
    new THREE.BoxGeometry(0.1, 0.014, 0.03), // chắn tay
    scXf(new THREE.TorusGeometry(0.06, 0.006, 4, 12, Math.PI), [-0.008, -0.065, 0], [0, 0, Math.PI / 2]), // vành che tay
    new THREE.CylinderGeometry(0.014, 0.016, 0.12, 10).translate(0, -0.065, 0), // chuôi
    scSph(0.02, 8, 6).translate(0, -0.13, 0), // núm chuôi
  ]), SCULPT_MAT);
}

// Equestrian (chỉ số 2, CAM4_FIXED), design mục 12.2: bệ lớn và ngựa nằm trong group `pedestal` đặt lệch
// BASE_OFF trong group và xoay YAW = 1,840 (trục thân ngựa vuông góc hướng nhìn CAM 4, đầu ngựa sang phải màn hình);
// ngựa chồm 32°, đuôi cách mép sau bệ 0,05 m; đầu ngựa tách thành `horseHead` (pivot ở đầu cổ) để quay riêng;
// người cưỡi ngồi trong `riderTurn` (pivot ở hông); ngựa + người cưỡi cao 5,25 m (không tính bệ, không tính kiếm),
// đỉnh kiếm ≤ SWORD_MAX kể cả bệ.
function buildEquestrian() {
  const baseH = 0.8, HEIGHT = 5.25, SWORD_MAX = 6.3, BASE_OFF = [-0.7, -2.1], YAW = 1.840;
  const group = new THREE.Group();
  const pedestal = new THREE.Group(); group.add(pedestal); // offset + yaw đặt sau khi căn ngựa (bên dưới)
  const base = scMesh(pedestal, [ // footprint đúng 1,4 × 2,8: chân bệ, thân lùi vào, gờ dưới mặt, mặt bệ
    scXf(new THREE.BoxGeometry(1.4, 0.1, 2.8), [0, 0.05, 0]),
    scXf(new THREE.BoxGeometry(1.3, 0.6, 2.7), [0, 0.4, 0]),
    scXf(new THREE.BoxGeometry(1.36, 0.04, 2.76), [0, 0.7, 0]),
    scXf(new THREE.BoxGeometry(1.38, 0.08, 2.78), [0, 0.76, 0]),
  ], SCULPT_BASE_MAT);
  const body = new THREE.Group(); body.position.set(0, baseH, 0); pedestal.add(body);
  const equine = new THREE.Group(); body.add(equine);
  // ngựa dựng theo kích thước người thật (người cưỡi T = 1), cuối cùng scale cả cụm
  const P = new THREE.Vector3(0, 0, -0.45), tilt = rad(32), X1 = new THREE.Vector3(1, 0, 0);
  const tiltG = new THREE.Group(); tiltG.position.copy(P); tiltG.rotation.x = -tilt; equine.add(tiltG);
  const horse = new THREE.Group(); horse.position.copy(P).negate(); tiltG.add(horse);
  const Tl = (x, y, z) => new THREE.Vector3(x, y, z).sub(P).applyAxisAngle(X1, -tilt).add(P).toArray(); // hệ ngựa → hệ equine
  const hl = [], gl = [], hh = [], hdark = [];
  const limb = (list, pts, rads, joints) => pts.slice(0, -1).forEach((p, i) => {
    list.push(scTube(p, pts[i + 1], rads[i], { seg: 12, rows: 8 }));
    if (i > 0) list.push(scXf(scSph(joints[i - 1], 10, 8), p));
  });
  // thân (lathe nằm ngang), mông, ngực, u vai, yên
  hl.push(scTube([0, 1.15, -0.62], [0, 1.15, 0.62], [0.12, 0.28, 0.34, 0.36, 0.36, 0.35, 0.33, 0.28, 0.14], { seg: 24, rows: 14, sx: 0.8 }));
  for (const sx of [-1, 1]) hl.push(scXf(scSph(0.25, 14, 10), [sx * 0.12, 1.2, -0.52], [0, 0, 0], [1, 1, 1.1]));
  hl.push(scXf(scSph(1, 14, 10), [0, 1.1, 0.58], [0, 0, 0], [0.25, 0.32, 0.24]));
  hl.push(scXf(scSph(1, 12, 8), [0, 1.42, 0.38], [0, 0, 0], [0.12, 0.12, 0.28]));
  hl.push(scXf(scSph(1, 14, 8), [0, 1.5, 0.02], [0, 0, 0], [0.27, 0.07, 0.32]));
  // cổ, bờm tạc (ở lại thân)
  hl.push(scTube([0, 1.28, 0.58], [0, 1.86, 1.08], [0.26, 0.24, 0.21, 0.18, 0.15, 0.13], { seg: 18, sx: 0.6 }));
  hl.push(scTube([0, 1.39, 0.45], [0, 1.94, 0.99], [0.06, 0.075, 0.075, 0.07, 0.06, 0.045], { seg: 14, rows: 14, sx: 0.32, dr: (y, phi) => 0.014 * Math.sin(26 * y + 2 * phi) }));
  // đầu ngựa (mục 12.2): ống đầu, trán, mõm, tai, mắt, lỗ mũi dựng trong hệ `horseHead` (pivot HP ở đầu cổ)
  const HP = [0, 1.86, 1.08], hp = (x, y, z) => [x - HP[0], y - HP[1], z - HP[2]];
  hh.push(scTube(hp(0, 1.9, 1.1), hp(0, 1.5, 1.42), [0.11, 0.125, 0.12, 0.105, 0.09, 0.08, 0.075], { seg: 16, sx: 0.62 }));
  hh.push(scXf(scSph(1, 12, 8), hp(0, 1.8, 1.13), [0, 0, 0], [0.09, 0.12, 0.13]));
  hh.push(scXf(scSph(1, 12, 8), hp(0, 1.5, 1.42), [0, 0, 0], [0.065, 0.075, 0.08]));
  for (const sx of [-1, 1]) {
    hh.push(scXf(new THREE.ConeGeometry(0.035, 0.13, 6), hp(sx * 0.055, 2.0, 1.06), [-0.3, 0, -sx * 0.15]));
    hdark.push(scXf(scSph(0.022, 8, 6), hp(sx * 0.072, 1.82, 1.2)), scXf(scSph(0.015, 6, 4), hp(sx * 0.035, 1.5, 1.48)));
  }
  // 2 chân trước co lên (trong hệ ngựa nghiêng)
  for (const [sx, dy] of [[1, 0], [-1, 0.06]]) {
    const x = sx * 0.15, fet = [x, 0.39 + dy, 0.51 + dy * 1.2], ht = [x, 0.31 + dy, 0.47 + dy * 1.2];
    limb(hl, [[sx * 0.13, 1.05, 0.55], [x, 0.85, 0.5], [x, 0.55 + dy, 0.76 + dy * 0.6], fet, ht], [[0.14, 0.1], [0.085, 0.07, 0.055], [0.045, 0.04, 0.045], [0.045, 0.04]], [0.09, 0.055, 0.05]);
    hl.push(scTube(ht, [x, ht[1] - 0.06, ht[2] - 0.03], [0.05, 0.065], { seg: 12, rows: 3 }));
  }
  // 2 chân sau chống bệ và đuôi chạm bệ (hệ equine, không nghiêng)
  for (const sx of [-1, 1]) {
    const hip = Tl(sx * 0.15, 1.05, -0.45);
    limb(gl, [hip, [sx * 0.17, 0.6, -0.7], [sx * 0.15, 0.36, -1.02], [sx * 0.14, 0.1, -0.66], [sx * 0.14, 0.08, -0.57]], [[0.2, 0.18, 0.13], [0.12, 0.09, 0.065], [0.05, 0.042, 0.048], [0.045, 0.042]], [0.13, 0.065, 0.052]);
    gl.push(new THREE.CylinderGeometry(0.058, 0.072, 0.08, 12).translate(sx * 0.14, 0.04, -0.56));
  }
  const tail0 = Tl(0, 1.32, -0.7), tailDr = (y, phi) => 0.012 * Math.sin(9 * phi + y * 6);
  gl.push(scTube(tail0, [0, 0.62, -1.2], [0.06, 0.08, 0.09], { dr: tailDr }), scTube([0, 0.62, -1.2], [0, 0.03, -1.12], [0.09, 0.11, 0.13], { dr: tailDr }));
  gl.push(scXf(scSph(1, 12, 6), [0, 0.03, -1.12], [0, 0, 0], [0.14, 0.04, 0.16]), scXf(scSph(0.09, 10, 8), [0, 0.62, -1.2]));
  const horseHead = new THREE.Group(); horseHead.position.fromArray(HP); horse.add(horseHead);
  const horseParts = { body: scMesh(horse, hl), legs: scMesh(equine, gl), head: scMesh(horseHead, hh), headEyes: scMesh(horseHead, hdark, SCULPT_EYE_MAT) };
  // Glowing_Eyes của ngựa (mục 12.5): đĩa r 0,03 + quầng r gấp 2,2, con của horseHead, ẩn ngoài cam4turn.
  // Đĩa tại mắt ngựa trừ pivot, dời ra ngoài 0,01 theo ±x, pháp tuyến ≈ (±1, 0, 0,3) chuẩn hóa; quầng lùi 0,001 sau đĩa.
  const glowMat = (o) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthWrite: false, fog: false, toneMapped: false });
  const eyeMat = glowMat(0), haloMat = glowMat(0), Z1 = new THREE.Vector3(0, 0, 1);
  const horseEyes = [-1, 1].map((sx) => new THREE.Vector3(...hp(sx * 0.082, 1.82, 1.2)));
  const glowMeshes = [];
  horseEyes.forEach((p, j) => {
    const sx = j ? 1 : -1, n = new THREE.Vector3(sx, 0, 0.3).normalize(), q = new THREE.Quaternion().setFromUnitVectors(Z1, n);
    for (const [r, mat, back] of [[0.03, eyeMat, 0], [0.03 * 2.2, haloMat, 0.001]]) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(r, 16), mat);
      d.position.copy(p).addScaledVector(n, -back); d.quaternion.copy(q);
      d.renderOrder = 3; d.visible = false;
      horseHead.add(d); glowMeshes.push(d);
    }
  });
  const horseGlow = { meshes: glowMeshes, eyes: [eyeMat, haloMat] };

  // người cưỡi: ngồi (hông −1,4, gối +1,6), hai chân dạng ôm thân ngựa, kiếm giơ cao tay phải, tay trái cầm cương ngang ngực
  const rider = createSculptedFigure({ sex: 'male', outfit: 'rider', seed: 19 });
  poseMannequin(rider, { shR: [-2.7, -0.2], elR: -0.4, shL: [-0.75, 0.3], elL: -1.25, hipL: -1.4, hipR: -1.4, kneeL: 1.6, kneeR: 1.6 });
  rider.legs.L.hip.rotation.z = -0.55; rider.legs.R.hip.rotation.z = 0.55;
  const riderTurn = new THREE.Group(); riderTurn.position.fromArray(Tl(0, 1.57, 0.02)).y += 0.08; equine.add(riderTurn);
  rider.group.position.y = -0.92 * rider.T; riderTurn.add(rider.group);
  // dây cương từ hàm ngựa tới tay trái
  const palmL = scLocalPos(equine, rider.arms.L.hand, [0, -0.05, 0]).toArray();
  const rein = [-1, 1].map((sx) => scTube(Tl(sx * 0.07, 1.55, 1.36), palmL, [0.008, 0.008], { seg: 6, rows: 2 }));
  horseParts.reins = scMesh(equine, rein);

  // scale cả cụm để đỉnh mũ (hoặc tai ngựa) cao HEIGHT trên mặt bệ; equine.rotation.y = 0 (yaw nằm ở pedestal).
  // Box3 của equine tính trong hệ body (pedestal chưa xoay/dời nên hệ group trùng hệ pedestal, body chỉ lệch y):
  // căn giữa theo bề ngang bệ, rồi đẩy để đuôi cách mép sau bệ (z = −1,4) 0,05 m.
  group.updateMatrixWorld(true);
  const top0 = Math.max(new THREE.Box3().setFromObject(horseParts.body, true).max.y, new THREE.Box3().setFromObject(horseParts.head, true).max.y,
    new THREE.Box3().setFromObject(rider.parts.head, true).max.y) - baseH;
  const k = HEIGHT / top0;
  equine.scale.setScalar(k); equine.rotation.y = 0;
  group.updateMatrixWorld(true);
  const box1 = new THREE.Box3().setFromObject(equine, true);
  equine.position.x -= (box1.min.x + box1.max.x) / 2;
  equine.position.z += (-1.4 + 0.05) - box1.min.z;
  pedestal.position.set(BASE_OFF[0], 0, BASE_OFF[1]); pedestal.rotation.y = YAW;
  group.updateMatrixWorld(true);

  // kiếm: hướng lưỡi (0, sin e, cos e) trong hệ người cưỡi, e lớn nhất sao cho đỉnh kiếm ≤ SWORD_MAX
  const sword = makeSabre(), hand = rider.arms.R.hand;
  const placeSword = (e) => {
    sword.removeFromParent();
    const palmR = scLocalPos(rider.group, hand, [0, -0.05, 0]);
    const d = new THREE.Vector3(0, Math.sin(e), Math.cos(e)), u = new THREE.Vector3(0, Math.cos(e), -Math.sin(e)), z = new THREE.Vector3().crossVectors(u, d);
    sword.removeFromParent();
    scAttachAt(rider.group, hand, sword, new THREE.Matrix4().makeBasis(u, d, z).setPosition(palmR.clone().addScaledVector(d, 0.065)));
    group.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(sword, true).max.y;
  };
  // Ở tỉ lệ ×k, tay giơ thẳng shR -2,7 đã cao hơn giới hạn 6,35 m, nên hạ dần vai từ -2,7 tới khi tìm được
  // góc kiếm ngẩng ≥ 0,05 rad (mũi kiếm vẫn chĩa lên, tư thế xung trận) mà mũi kiếm ≤ SWORD_MAX.
  let e = 0, swordTop = Infinity, shRx = -2.7;
  for (; shRx <= -1.2 && swordTop > SWORD_MAX; shRx += 0.05) {
    rider.arms.R.sh.rotation.x = shRx;
    for (e = 1.2; e >= 0.05; e -= 0.05) { swordTop = placeSword(e); if (swordTop <= SWORD_MAX) break; }
  }
  if (swordTop > SWORD_MAX) { rider.arms.R.sh.rotation.x = -1.2; e = 0; swordTop = placeSword(e); }

  const headY0 = scLocalPos(group, rider.head, [0, 0.1, 0]).y;
  return {
    group, pedestal, body, base, equine, riderTurn, rider, head: rider.head, neck: rider.neck, arms: rider.arms, legs: rider.legs,
    riderHead: rider.head, horseHead, horseEyes, horseGlow, heads: [rider.head, horseHead],
    parts: { horse: horseParts, rider: rider.parts, sword }, baseH, headY0, pitchMax: 0.6,
    height: top0 * k, swordTop, swordElev: e, scale: k,
  };
}

// ---------- Wax_Face_Style (Req 16) ----------
// Mặt tượng sáp vẽ sẵn ở thang xám: da trắng bệch nứt nẻ, ố bẩn, hốc mắt thâm sâu, tròng trắng dã,
// miệng há rộng lộ răng, tóc đen dài. 'ghost' = mặt ma quầng mắt thâm nhìn chằm chằm; 'inverted' = lộn ngược.
const WAX_FACE_KINDS = ['cracked', 'ghost', 'inverted'];
const waxFaceCache = new Map();
const waxFaceTexCache = new Map();

function drawWaxFace(x, seed, ghost) {
  const W = 256, H = 320, cx = 128, R = rng(seed * 7919 + (ghost ? 13 : 0));
  x.clearRect(0, 0, W, H);
  // tóc đen dài phía sau, rủ xuống quá cằm
  x.fillStyle = '#0b0b0b';
  x.beginPath(); x.moveTo(cx - 92, H); x.quadraticCurveTo(cx - 112, 40, cx, 18); x.quadraticCurveTo(cx + 112, 40, cx + 92, H); x.closePath(); x.fill();
  // mặt trái xoan trắng bệch
  x.save();
  x.beginPath(); x.ellipse(cx, 160, 70, 104, 0, 0, Math.PI * 2); x.clip();
  const skin = x.createRadialGradient(cx, 140, 10, cx, 170, 120);
  skin.addColorStop(0, ghost ? '#ecebe8' : '#d6d4cf'); skin.addColorStop(1, ghost ? '#a9a8a5' : '#8c8a86');
  x.fillStyle = skin; x.fillRect(0, 0, W, H);
  stains(x, W, H, seed * 3 + 1, ghost ? 8 : 16, '40,40,40', ghost ? 0.25 : 0.45); // vết ố
  stains(x, W, H, seed * 3 + 2, 6, '20,20,20', 0.3);
  // vết nứt khô: đường gấp khúc + viền sáng
  const cracks = ghost ? 5 : 16;
  for (let i = 0; i < cracks; i++) {
    let px = cx - 70 + R() * 140, py = 60 + R() * 210, a = R() * Math.PI * 2;
    const pts = [[px, py]];
    for (let s = 0, n = 5 + Math.floor(R() * 7); s < n; s++) {
      a += (R() - 0.5) * 1.3; const l = 6 + R() * 16;
      px += Math.cos(a) * l; py += Math.sin(a) * l; pts.push([px, py]);
    }
    for (const [col, off, lw] of [['rgba(235,235,235,0.35)', 1, 1], ['rgba(15,15,15,0.85)', 0, 1 + R() * 1.4]]) {
      x.strokeStyle = col; x.lineWidth = lw; x.beginPath();
      pts.forEach(([qx, qy], k) => (k ? x.lineTo(qx + off, qy + off) : x.moveTo(qx + off, qy + off))); x.stroke();
    }
  }
  // hốc mắt thâm sâu
  for (const sx of [-1, 1]) {
    const ex = cx + sx * 28, ey = 136, rr = ghost ? 38 : 32;
    const g = x.createRadialGradient(ex, ey, 4, ex, ey, rr);
    g.addColorStop(0, 'rgba(0,0,0,0.97)'); g.addColorStop(ghost ? 0.55 : 0.6, 'rgba(10,10,10,0.8)'); g.addColorStop(1, 'rgba(30,30,30,0)');
    x.fillStyle = g; x.beginPath(); x.ellipse(ex, ey, rr, rr * 0.82, 0, 0, Math.PI * 2); x.fill();
    // tròng trắng dã
    x.fillStyle = ghost ? '#f4f4f4' : '#e6e6e6';
    x.beginPath(); x.ellipse(ex, ey + 2, ghost ? 12 : 13, ghost ? 9 : 7, 0, 0, Math.PI * 2); x.fill();
    if (ghost) { x.fillStyle = '#050505'; x.beginPath(); x.arc(ex, ey + 2, 2.6, 0, Math.PI * 2); x.fill(); } // con ngươi nhỏ nhìn chằm chằm
  }
  // sống mũi + lỗ mũi
  x.fillStyle = 'rgba(20,20,20,0.5)'; x.fillRect(cx - 7, 178, 4, 4); x.fillRect(cx + 3, 178, 4, 4);
  // miệng há rộng lộ răng
  const mw = ghost ? 18 : 26, mh = ghost ? 26 : 36, my = 222;
  x.fillStyle = '#060606'; x.beginPath(); x.ellipse(cx, my, mw, mh, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = ghost ? '#bdbdbd' : '#c9c6bd';
  for (let i = -3; i <= 3; i++) {
    const tx = cx + i * (mw / 3.6), tw = mw / 4.4;
    if (Math.abs(i) * (mw / 3.6) > mw - 4) continue;
    const top = my - mh * Math.sqrt(Math.max(0, 1 - ((tx - cx) / mw) ** 2));
    const bot = my + mh * Math.sqrt(Math.max(0, 1 - ((tx - cx) / mw) ** 2));
    x.fillRect(tx - tw / 2, top, tw, 6 + R() * 5); // răng trên
    x.fillRect(tx - tw / 2, bot - 5 - R() * 4, tw, 6); // răng dưới
  }
  grain(x, W, H, seed * 5 + 3, 2500, 0.18);
  x.restore();
  // lọn tóc rủ trước trán và hai bên má
  x.strokeStyle = 'rgba(8,8,8,0.92)'; x.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const side = i % 2 ? 1 : -1, x0 = cx + side * (10 + R() * 60), len = 120 + R() * 200;
    x.lineWidth = 2 + R() * 5; x.beginPath(); x.moveTo(x0, 30 + R() * 20);
    x.quadraticCurveTo(x0 + side * (30 + R() * 30), 120, x0 + side * (40 + R() * 40), Math.min(H, 60 + len)); x.stroke();
  }
}

export function waxFaceCanvas(seed = 1, kind = 'cracked') {
  if (!WAX_FACE_KINDS.includes(kind)) kind = 'cracked';
  const key = `${seed}|${kind}`;
  let c = waxFaceCache.get(key);
  if (c) return c;
  c = mkCanvas(256, 320);
  const x = c.getContext('2d');
  if (kind === 'inverted') {
    // lộn ngược 180° từ mặt ma hoặc mặt nứt (tùy seed)
    const base = waxFaceCanvas(seed, seed % 2 ? 'ghost' : 'cracked');
    x.translate(256, 320); x.rotate(Math.PI); x.drawImage(base, 0, 0);
  } else drawWaxFace(x, seed, kind === 'ghost');
  waxFaceCache.set(key, c);
  return c;
}

function waxFaceTexture(seed, kind) {
  const key = `${seed}|${kind}`;
  let t = waxFaceTexCache.get(key);
  if (!t) { t = new THREE.CanvasTexture(waxFaceCanvas(seed, kind)); waxFaceTexCache.set(key, t); }
  return t;
}

// Mesh mặt Wax_Face_Style: mảnh cầu phía trước (+z) dán waxFaceTexture.
function waxFaceMesh(seed, kind, mat = null) {
  const faceMat = mat ?? new THREE.MeshBasicMaterial({ map: waxFaceTexture(seed, kind), transparent: true, alphaTest: 0.02, color: 0xd8d8d8 });
  return new THREE.Mesh(new THREE.SphereGeometry(0.126, 20, 16, Math.PI / 2 - 0.95, 1.9, 0.3, 2.2), faceMat);
}

// Mặt sáp cho cảnh quay đầu CAM 4 (mục 11.4): group `fit` (elip như attachWaxFace, nhân thêm scale) chứa mặt,
// material riêng mờ dần từ opacity 0, vẽ sau mặt tạc (renderOrder 2), ẩn mặc định.
function makeWaxMask(seed, kind, scale) {
  const mat = new THREE.MeshBasicMaterial({
    map: waxFaceTexture(seed, kind), transparent: true, opacity: 0, alphaTest: 0.02, color: 0xd8d8d8, depthWrite: true,
  });
  const face = waxFaceMesh(seed, kind, mat);
  face.renderOrder = 2;
  const fit = new THREE.Group(); fit.scale.set(0.82, 1.08, 0.92); fit.add(face);
  // Glowing_Eyes (mục 12.5): đĩa r 0,016 + quầng r gấp 2,2 tại tâm mắt canvas (u = (128 ± 28)/256, v = 136/320),
  // trên mảnh cầu r 0,126 (phiStart π/2 − 0,95, phiLength 1,9, thetaStart 0,3, thetaLength 2,2), dời ra 0,003;
  // quầng lùi 0,001 sau đĩa. Mặt 'inverted' lộn 180° nên mắt ở v = 1 − 0,425. Opacity do cam4turn đặt (mắt k, quầng 0,35k).
  const glowMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false });
  const eyeMat = glowMat(), haloMat = glowMat(), Z1 = new THREE.Vector3(0, 0, 1);
  const v = kind === 'inverted' ? 1 - 136 / 320 : 136 / 320, theta = 0.3 + v * 2.2;
  for (const u of [(128 - 28) / 256, (128 + 28) / 256]) {
    const phi = Math.PI / 2 - 0.95 + u * 1.9;
    const n = new THREE.Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
    const q = new THREE.Quaternion().setFromUnitVectors(Z1, n);
    for (const [r, m, rr] of [[0.016, eyeMat, 0.126 + 0.003], [0.016 * 2.2, haloMat, 0.126 + 0.002]]) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(r, 16), m);
      d.position.copy(n).multiplyScalar(rr); d.quaternion.copy(q); d.renderOrder = 3;
      fit.add(d);
    }
  }
  const mask = new THREE.Group(); mask.add(fit); mask.scale.setScalar(scale); mask.visible = false;
  return { mask, mat, s0: scale, eyes: [eyeMat, haloMat] };
}

// Gắn mặt Wax_Face_Style (mặt trước hình cầu) + tóc dài vào đầu ma-nơ-canh.
function attachWaxFace(head, seed, kind) {
  const fit = new THREE.Group(); fit.position.set(0, 0.09, 0); fit.scale.set(0.82, 1.08, 0.92); head.add(fit);
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.95 });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.121, 14, 12), hairMat); fit.add(cap);
  const face = waxFaceMesh(seed, kind);
  fit.add(face);
  // tóc dài rủ sau lưng tới vai
  const longHair = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.42, 14, 1, true, Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.95, side: THREE.DoubleSide }));
  longHair.position.set(0, -0.03, 0); head.add(longHair);
  return { face, longHair };
}

const WAX_TALL = { child: 0.6, adult: 1, old: 0.95 };

// Wax_Figure cho CAM 2 / Roaming_Scare / cảnh quay đầu (Req 16.1–16.2).
// age ∈ child|adult|old, sex ∈ m|f, form ∈ full|half|head|parts. group gốc tại sàn (y = 0), tự đặt x/z.
export function createWaxFigure({ age = 'adult', sex = 'f', form = 'full', seed = 1, faceKind = null, rigged = true } = {}) {
  const T = WAX_TALL[age] ?? 1;
  const m = createMannequin({ tall: T, tone: 0xc8c6c0, kind: sex === 'm' ? 'gent' : 'lady' });
  const kind = faceKind ?? WAX_FACE_KINDS[Math.abs(seed | 0) % WAX_FACE_KINDS.length];
  const { longHair } = attachWaxFace(m.head, seed, kind);
  if (age === 'child') m.head.scale.setScalar(0.85);
  const outer = new THREE.Group();
  const root = m.group;
  outer.add(root);

  // phân loại các phần con của thân
  const kids = root.children.slice();
  const legs = kids.filter((o) => o.isGroup && Math.abs(o.position.y - 0.92 * T) < 1e-6 && Math.abs(Math.abs(o.position.x) - 0.1) < 1e-6);
  const arms = [m.arms.L.sh, m.arms.R.sh];
  const lower = kids.filter((o) => !legs.includes(o) && o.position.y < 0.9 * T); // váy, vạt áo, quần

  if (age === 'old') {
    // gù lưng: gập phần thân trên quanh hông
    root.updateMatrixWorld(true);
    const pivot = new THREE.Group(); pivot.position.set(0, 0.94 * T, 0); root.add(pivot); pivot.updateMatrixWorld(true);
    kids.filter((o) => o.position.y > 0.95 * T).forEach((o) => pivot.attach(o));
    pivot.rotation.x = 0.38;
    m.neck.rotation.x = -0.3;
  }
  poseMannequin(m, { shL: [0.05, 0.06], elL: -0.15, shR: [0.05, -0.06], elR: -0.15 });

  const R = rng(seed * 31 + 7);
  if (form === 'half') {
    legs.concat(lower).forEach((o) => { o.visible = false; });
    root.position.y = -0.92 * T; // chỉ nửa thân trên nhô lên khỏi sàn/bệ
  } else if (form === 'head' || form === 'parts') {
    root.updateMatrixWorld(true);
    const parts = [m.head, ...(form === 'parts' ? [...arms, ...legs] : [])];
    parts.forEach((p) => outer.attach(p));
    root.visible = false;
    longHair.visible = false;
    m.head.rotation.set(form === 'head' ? -0.5 : -0.9, (R() - 0.5) * 0.8, (R() - 0.5) * 0.6); // nghiêng, mặt hướng lên
    m.head.position.set(0, 0.035, 0);
    if (form === 'parts') {
      const n = parts.length - 1;
      parts.slice(1).forEach((p, i) => {
        const a = (i / n) * Math.PI * 2 + R() * 0.8, r = 0.35 + R() * 0.55;
        p.position.set(Math.cos(a) * r, 0.06, Math.sin(a) * r);
        p.rotation.set(0, R() * Math.PI * 2, Math.PI / 2);
        if (p.children.length) p.children.forEach((c) => { if (c.isGroup) c.rotation.set((R() - 0.5) * 0.8, 0, 0); });
      });
      m.head.position.set((R() - 0.5) * 0.3, 0.035, (R() - 0.5) * 0.3);
    }
  }

  // vật liệu riêng của tượng này -> chỉnh độ hiện rõ theo Visibility
  const mats = new Set(), geos = new Set();
  outer.traverse((o) => { if (o.isMesh) { mats.add(o.material); geos.add(o.geometry); } });
  mats.forEach((mt) => { mt.transparent = true; });
  function setOpacity(v) {
    const a = Math.max(0, Math.min(1, v));
    outer.visible = a > 0.01;
    mats.forEach((mt) => { mt.opacity = a; });
  }
  let disposed = false, curOpacity = 1;
  const _setOpacity = setOpacity;
  function dispose() {
    disposed = true;
    geos.forEach((g) => g.dispose());
    mats.forEach((mt) => mt.dispose()); // texture mặt dùng chung trong cache, không dispose
  }
  // Tượng sáp CAM 2 toàn thân: thay bản dựng bằng code bằng nhân vật Victoria đã gắn xương (rigged/cNN.glb), dáng Idle.
  // Chưa nạp xong (hoặc thiếu file) thì giữ bản code. Dạng head/half/parts cần tách rời nên giữ bản code.
  if (form === 'full' && rigged) {
    const pool = sex === 'm' ? ['c04', 'c08', 'c10', 'c00'] : ['c05', 'c07', 'c02', 'c03', 'c09'];
    const cid = pool[Math.abs(seed | 0) % pool.length], bs = import.meta.env.BASE_URL + 'assets/';
    tryLoadGlb(bs + 'rigged/' + cid + '.glb').then((src) => {
      if (!src || disposed) return;
      const g = cloneSkinned(src);
      const clip = (src.animations || []).find((c) => c.name === 'Idle');
      if (clip) { const mx = new THREE.AnimationMixer(g); mx.clipAction(clip).play(); mx.setTime((Math.abs(seed | 0) % 7) * 0.2); }
      const box = new THREE.Box3().setFromObject(g), ctr = box.getCenter(new THREE.Vector3());
      const s = (1.75 * T) / Math.max(0.01, box.max.y - box.min.y);
      g.scale.setScalar(s); g.position.set(-ctr.x * s, -box.min.y * s, -ctr.z * s);
      g.traverse((o) => {
        if (o.isSkinnedMesh) o.frustumCulled = false;
        if (o.isMesh && o.material && !Array.isArray(o.material)) {
          o.material = o.material.clone(); o.material.transparent = true;
          o.material.color.lerp(new THREE.Color(0xc8c6c0), 0.55); // màu sáp nhạt
          mats.add(o.material); geos.add(o.geometry);
        }
      });
      const pivot = new THREE.Group(); pivot.rotation.y = Math.PI; pivot.add(g); // mặt nhân vật về +z như tượng code
      root.visible = false; outer.add(pivot);
      _setOpacity(curOpacity);
    });
  }
  function setOpacityAll(v) { curOpacity = v; _setOpacity(v); }
  return { group: outer, head: m.head, setOpacity: setOpacityAll, dispose };
}

// Rìu: cán dọc +y từ y = −pivot tới y = len − pivot, lưỡi xòe +x ở gần đỉnh cán.
// Mặc định (0,95; 0,195) giữ đúng hình học cũ (cán tâm 0,28, lưỡi 0,66).
function makeAxe({ len = 0.95, pivot = 0.195 } = {}) {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, len, 8), new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.9 }));
  handle.position.y = len / 2 - pivot; g.add(handle);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.17, 0.03), new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.35, metalness: 0.7 }));
  blade.position.set(0.12, len - pivot - 0.095, 0); g.add(blade);
  return g;
}

// ---------- Axe_Figure tạc thô (design đợt 6b mục 11.1, 11.2; Req 12.22–12.25, 12.27) ----------
// Dịch mỗi đỉnh (gộp theo vị trí để không rách mặt) ngẫu nhiên ±amp, rồi tính lại pháp tuyến.
// lockY: chỉ dịch theo x/z (giữ mặt trên/dưới phẳng, dùng cho gốc cây).
function chisel(geo, R, amp, { lockY = false } = {}) {
  const p = geo.attributes.position, seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    let d = seen.get(key);
    if (!d) { d = [(R() * 2 - 1) * amp, lockY ? 0 : (R() * 2 - 1) * amp, (R() * 2 - 1) * amp]; seen.set(key, d); }
    p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  p.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}
// Thu/giãn bề ngang (x, và z nếu sz) các đỉnh nửa trên (top) / nửa dưới (bottom) của khối tâm gốc.
function taperGeo(geo, { top = 1, bottom = 1, sz = false } = {}) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const f = p.getY(i) > 0 ? top : p.getY(i) < 0 ? bottom : 1;
    p.setX(i, p.getX(i) * f); if (sz) p.setZ(i, p.getZ(i) * f);
  }
  return geo;
}
// Vân vòng năm cho mặt trên gốc cây: 7 vòng đồng tâm hơi méo + 1 vết nứt xuyên tâm.
function stumpTopTexture(R) {
  const c = mkCanvas(128, 128), g = c.getContext('2d');
  g.fillStyle = '#b8af9c'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(70,60,46,0.75)';
  for (let k = 1; k <= 7; k++) {
    const r0 = k * 8.5, ph = R() * 6.28;
    g.lineWidth = 1 + R() * 1.2; g.beginPath();
    for (let a = 0; a <= 64; a++) {
      const t = (a / 64) * Math.PI * 2, r = r0 * (1 + 0.06 * Math.sin(3 * t + ph) + 0.03 * Math.sin(7 * t + k));
      const x = 64 + r * Math.cos(t), y = 64 + r * Math.sin(t);
      a ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  }
  g.strokeStyle = 'rgba(30,26,20,0.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(66, 62);
  for (let s = 1; s <= 6; s++) g.lineTo(66 + s * 9, 62 - s * 5 + (R() - 0.5) * 6);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

const CARVED_MAT = new THREE.MeshStandardMaterial({ color: 0xcfc8b6, roughness: 0.75, metalness: 0, emissive: 0x0e0d0b, flatShading: true });
const CARVED_DARK_MAT = new THREE.MeshStandardMaterial({ color: 0x2a2824, roughness: 0.9, metalness: 0, flatShading: true });
const CARVED_GROOVE_MAT = new THREE.MeshStandardMaterial({ color: 0x8f897a, roughness: 0.8, metalness: 0, flatShading: true });

// Axe_Figure (chỉ số 0): H = 1,75 m trên Tree_Stump_Base cao h; cùng trục tay/chân với createMannequin.
function createCarvedFigure({ seed = 9, baseH = 0.6 } = {}) {
  const R = rng(seed), h = baseH;
  const group = new THREE.Group();
  const blk = (parent, geo, { x = 0, y = 0, z = 0, rx = 0, amp = 0.012, mat = CARVED_MAT } = {}) => {
    const m = new THREE.Mesh(chisel(geo, R, amp), mat);
    m.position.set(x, y, z); m.rotation.x = rx; parent.add(m); return m;
  };
  const face = [];

  // Tree_Stump_Base: trụ 11 cạnh, đáy y = 0, mặt trên phẳng y = h
  const barkMat = new THREE.MeshStandardMaterial({ color: 0xa89f8c, roughness: 0.85, metalness: 0, flatShading: true });
  const topMat = new THREE.MeshStandardMaterial({ color: 0xa89f8c, map: stumpTopTexture(R), roughness: 0.85, metalness: 0, flatShading: true });
  const stump = new THREE.Mesh(chisel(new THREE.CylinderGeometry(0.42, 0.48, h, 11, 3), R, 0.02, { lockY: true }), [barkMat, topMat, barkMat]);
  stump.position.y = h / 2; group.add(stump);
  for (let i = 0; i < 5; i++) { // 5 gờ rễ nghiêng ra ngoài
    const a = (i / 5) * Math.PI * 2 + 0.4 + R() * 0.3;
    const root = new THREE.Mesh(chisel(new THREE.BoxGeometry(0.08, 0.12, 0.2), R, 0.012), barkMat);
    root.position.set(Math.sin(a) * 0.5, 0.05, Math.cos(a) * 0.5);
    root.rotation.set(0.35, a, 0, 'YXZ'); stump.add(root); root.position.y -= h / 2;
  }

  // thân vai vát, khố liền thân + vạt trước
  blk(group, taperGeo(new THREE.BoxGeometry(0.42, 0.46, 0.24), { top: 0.85 }), { y: h + 1.11 });
  blk(group, new THREE.BoxGeometry(0.36, 0.18, 0.26), { y: h + 0.86, amp: 0.01 });
  blk(group, taperGeo(new THREE.BoxGeometry(0.26, 0.30, 0.05), { bottom: 0.85 }), { y: h + 0.77, z: 0.13, amp: 0.01 });

  // cổ ngắn + đầu (pivot cằm-cổ y = h + 1,39)
  const neck = new THREE.Group(); neck.position.set(0, h + 1.33, 0); group.add(neck);
  blk(neck, new THREE.CylinderGeometry(0.07, 0.07, 0.06, 6), { y: 0.03, amp: 0.008 });
  const head = new THREE.Group(); head.position.y = 0.06; neck.add(head);
  blk(head, taperGeo(new THREE.BoxGeometry(0.24, 0.36, 0.26, 1, 2, 1), { bottom: 0.8 }), { y: 0.18, amp: 0.012 }); // mặt dài, cằm thu
  face.push(blk(head, new THREE.BoxGeometry(0.25, 0.05, 0.07), { y: 0.25, z: 0.135, amp: 0.008 })); // gờ mày
  face.push(blk(head, new THREE.CylinderGeometry(0.025, 0.04, 0.12, 3), { y: 0.15, z: 0.16, amp: 0.006 })); // mũi nêm
  for (const sx of [-1, 1]) {
    face.push(blk(head, new THREE.BoxGeometry(0.06, 0.035, 0.02), { x: sx * 0.055, y: 0.215, z: 0.125, amp: 0.004, mat: CARVED_DARK_MAT })); // hốc mắt
    blk(head, new THREE.BoxGeometry(0.02, 0.08, 0.05), { x: sx * 0.125, y: 0.18, amp: 0.006 }); // tai
  }
  // râu trụ 5 cạnh dài 0,34 từ cằm xuống ngực, nghiêng 8° ra trước, có rãnh lọn râu
  const beard = blk(head, new THREE.CylinderGeometry(0.10, 0.06, 0.34, 5), { y: 0.02 - 0.17, z: 0.07, rx: -rad(8), amp: 0.02 });
  for (let i = 0; i < 4; i++) {
    const gx = (i - 1.5) * 0.035;
    const gr = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.26, 0.012), CARVED_GROOVE_MAT);
    gr.position.set(gx, 0.01, 0.075 + 0.012 * (1 - Math.abs(i - 1.5) / 1.5)); beard.add(gr);
  }

  // tay: cùng trục với createMannequin (buông dọc −y)
  const arms = {};
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const sh = new THREE.Group(); sh.position.set(sx * 0.24, h + 1.30, 0); group.add(sh);
    blk(sh, new THREE.BoxGeometry(0.11, 0.30, 0.11), { y: -0.15 });
    const el = new THREE.Group(); el.position.y = -0.30; sh.add(el);
    blk(el, new THREE.BoxGeometry(0.10, 0.27, 0.10), { y: -0.135 });
    const hand = new THREE.Group(); hand.position.y = -0.27; el.add(hand);
    blk(hand, new THREE.BoxGeometry(0.09, 0.11, 0.06), { y: -0.055, amp: 0.008 });
    arms[side] = { sh, el, hand };
  }
  // chân khuỵu nhẹ
  const legs = {};
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const hip = new THREE.Group(); hip.position.set(sx * 0.10, h + 0.90, 0); hip.rotation.x = -0.18; group.add(hip);
    blk(hip, new THREE.BoxGeometry(0.15, 0.43, 0.16), { y: -0.215 });
    const knee = new THREE.Group(); knee.position.y = -0.43; knee.rotation.x = 0.30; hip.add(knee);
    blk(knee, new THREE.BoxGeometry(0.12, 0.43, 0.13), { y: -0.215 });
    const foot = new THREE.Group(); foot.position.y = -0.43; foot.rotation.x = -0.12; knee.add(foot); // bàn chân nằm ngang
    blk(foot, new THREE.BoxGeometry(0.12, 0.05, 0.24), { y: -0.025, z: 0.05, amp: 0.008 });
    legs[side] = { hip, knee };
  }

  return {
    group, head, neck, arms, legs, parts: { face, beard }, headY0: h + 1.55, pitchMax: 0.35,
    stump, waxFace: null, baseH: h, T: 1,
  };
}

// ---------- Knight_Statue CAM 2 (Req 10.6, 10.7) ----------
// Vật liệu không màu dùng chung cho cả hai tượng; tạo một lần trong createCam2 rồi truyền vào.
function createKnightMats() {
  return {
    knightMat: new THREE.MeshStandardMaterial({ color: 0xa3a19b, roughness: 0.5, metalness: 0.15, emissive: 0x161614 }),
    armorMat: new THREE.MeshStandardMaterial({ color: 0x8f8d87, roughness: 0.38, metalness: 0.3, emissive: 0x121211 }),
    slitMat: new THREE.MeshBasicMaterial({ color: 0x0a0a0a }),
  };
}

// Vũ khí của Knight_Statue. Gốc group tại chân cán (y = 0), cán dọc trục +y.
// Không dùng makeAxe() của CAM 4 (khác màu). Lưỡi rìu xòe về phía -x (phía tường của bệ trái).
function makeKnightWeapon(kind, { knightMat, armorMat }) {
  const g = new THREE.Group();
  const add = (geo, mt, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, mt); o.position.set(x, y, z); g.add(o); return o; };
  if (kind === 'axe') {
    const L = 1.45;
    add(new THREE.CylinderGeometry(0.02, 0.025, L, 10), armorMat, 0, L / 2, 0);
    add(new THREE.CylinderGeometry(0.032, 0.032, 0.2, 10), armorMat, 0, L - 0.16, 0); // ống chụp đầu cán
    // lưỡi rìu: hình thang, cạnh ngoài cong, đặt lệch về -x, mặt rộng vuông góc trục z
    const s = new THREE.Shape();
    s.moveTo(0, -0.06);
    s.lineTo(-0.28, -0.13);
    s.quadraticCurveTo(-0.36, 0, -0.28, 0.13);
    s.lineTo(0, 0.06);
    s.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false });
    bladeGeo.translate(-0.02, 0, -0.015);
    add(bladeGeo, armorMat, 0, L - 0.16, 0);
    add(new THREE.ConeGeometry(0.03, 0.14, 4), armorMat, 0, L + 0.07, 0); // gai trên đỉnh
    add(new THREE.ConeGeometry(0.022, 0.11, 4), armorMat, 0.075, L - 0.16, 0).rotation.z = -Math.PI / 2; // gai sau lưỡi
  } else {
    const L = 1.75;
    add(new THREE.CylinderGeometry(0.018, 0.022, L, 10), knightMat, 0, L / 2, 0);
    add(new THREE.TorusGeometry(0.03, 0.012, 6, 14), armorMat, 0, L, 0).rotation.x = Math.PI / 2;
    add(new THREE.ConeGeometry(0.045, 0.24, 4), armorMat, 0, L + 0.12, 0); // mũi thương
  }
  return g;
}

// Tư thế cố định (không rng) để tượng giống hệt nhau ở mọi Night (Req 10.9).
// Góc z của vai theo dấu của poseMannequin: dương = mở ra ngoài với tay R, âm = mở ra ngoài với tay L.
function poseKnight(m, weapon) {
  if (weapon === 'axe') {
    // tay L cầm rìu ngang ngực; tay R đặt ở hông
    poseMannequin(m, { shL: [-0.35, -0.14], elL: -1.0, shR: [0.05, 0.2], elR: -0.55 });
    return 'L';
  }
  // tay R cầm thương ngang ngực; tay L mang khiên, hơi đưa ra trước
  // (tay L gần như buông, khuỷu gập nhẹ: với shL [-0.18,…], elL -0.45 bàn tay và khiên vượt |x| < 1.39 về phía lối đi)
  poseMannequin(m, { shL: [0.05, -0.14], elL: -0.2, shR: [-0.35, 0.14], elR: -1.0 });
  return 'R';
}

// Knight_Statue: mannequin + giáp nguyên thủy. Gốc group tại lòng bàn chân (y = 0), tự đặt vị trí/yaw.
// weaponGroup chưa gắn vào cảnh; caller đặt nó trong hệ tọa độ thế giới cạnh m.arms[hand].hand.
function createKnightStatue({ weapon = 'spear', tall = 0.72 } = {}, mats) {
  const { knightMat, armorMat, slitMat } = mats;
  const T = tall;
  const m = createMannequin({ tall: T, tone: 0xa3a19b });
  const group = m.group;
  // thay `mat` riêng của mannequin bằng knightMat dùng chung (giữ jmat cho khớp)
  const bodyMat = m.head.children[0].material;
  group.traverse((o) => { if (o.isMesh && o.material === bodyMat) o.material = knightMat; });
  bodyMat.dispose();
  const add = (parent, geo, mt, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, mt); o.position.set(x, y, z); parent.add(o); return o; };

  // mũ giáp: trụ + nửa cầu ở đỉnh, bao quanh skull
  add(m.head, new THREE.CylinderGeometry(0.128, 0.12, 0.17, 16), armorMat, 0, 0.07, 0);
  add(m.head, new THREE.SphereGeometry(0.128, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), armorMat, 0, 0.155, 0);
  // tấm che mặt + khe mắt
  add(m.head, new THREE.BoxGeometry(0.19, 0.13, 0.016), armorMat, 0, 0.075, 0.128);
  add(m.head, new THREE.BoxGeometry(0.15, 0.016, 0.01), slitMat, 0, 0.1, 0.138);
  add(m.head, new THREE.BoxGeometry(0.012, 0.13, 0.03), armorMat, 0, 0.075, 0.138); // gờ dọc giữa mặt nạ
  // chỏm lông: chuỗi cầu kéo dài từ đỉnh ra sau
  [[0, 0.3, 0.0, 0.1], [0, 0.295, -0.06, 0.45], [0, 0.275, -0.115, 0.8], [0, 0.24, -0.16, 1.15]].forEach(([x, y, z, rx]) => {
    const p = add(m.head, new THREE.SphereGeometry(0.028, 8, 6), knightMat, x, y, z);
    p.scale.set(1, 2.5, 1); p.rotation.x = -rx;
  });

  // giáp ngực + gờ dọc giữa
  add(group, new THREE.CylinderGeometry(0.205, 0.16, 0.5 * T, 14), armorMat, 0, 1.2 * T, 0).scale.z = 0.72;
  add(group, new THREE.BoxGeometry(0.022, 0.48 * T, 0.02), armorMat, 0, 1.2 * T, 0.14);
  // giáp vai + găng tay
  for (const side of ['L', 'R']) {
    const pd = add(m.arms[side].sh, new THREE.SphereGeometry(0.085, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), armorMat, 0, 0.005, 0);
    pd.scale.set(1.2, 0.8, 1.1);
    add(m.arms[side].hand, new THREE.CylinderGeometry(0.05, 0.045, 0.1, 10), armorMat, 0, 0.03, 0);
  }
  // ống chân: nửa dưới mỗi chân (nhóm hip ở y = 0.92T, x = ±0.1)
  group.children
    .filter((o) => o.isGroup && Math.abs(o.position.y - 0.92 * T) < 1e-6 && Math.abs(Math.abs(o.position.x) - 0.1) < 1e-6)
    .forEach((hip) => add(hip, new THREE.CylinderGeometry(0.072, 0.064, 0.4 * T, 10), armorMat, 0, -0.69 * T, 0));
  // tabard trước hông
  add(group, new THREE.BoxGeometry(0.26, 0.42 * T, 0.012), knightMat, 0, 0.79 * T, 0.11);
  // khiên trên cẳng tay trái phía ngoài (chỉ tượng cầm thương)
  if (weapon === 'spear') {
    // bán kính 0,16 và lùi 5 cm để mép khiên không vượt |x| < 1.39 (mép nắp bệ phía lối đi)
    add(m.arms.L.el, new THREE.CylinderGeometry(0.16, 0.16, 0.03, 18), armorMat, -0.065, -0.14 * T, -0.05).rotation.z = Math.PI / 2;
  }

  const hand = poseKnight(m, weapon);
  const weaponGroup = makeKnightWeapon(weapon, mats);
  return { group, body: m, weaponGroup, hand };
}

// ====================== CAM 4: phòng hình sáp ======================
export function createCam4(renderer) {
  const W = 384, H = 216;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060706);
  scene.fog = new THREE.Fog(0x060706, 8, 22);
  // Phòng cao 7,5 m (Req 12.4, 12.14): camera đặt cao, lùi về z = 7,2 để thấy trọn 8 tượng và bệ.
  const camera = new THREE.PerspectiveCamera(60, W / H, 0.1, 40);
  camera.position.set(3.0, 6.0, 7.2);
  camera.lookAt(-0.3, 2.4, -2.4);
  const view = makeView(camera); // lưu fov0/homeQuat SAU khi đặt camera

  // Sàn 16 × 16 tâm z = 0,5 (z ∈ [-7.5, 8.5]) để camera ở z = 7,2 vẫn đứng trên sàn.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshStandardMaterial({ map: ctex(woodCanvas('#3a2a1a'), 6, 6), roughness: 0.6 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 0.5); scene.add(floor);
  const wallMat = new THREE.MeshStandardMaterial({ map: ctex(wallCanvas(), 3, 2), roughness: 1 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(16, 7.5), wallMat); back.position.set(0, 3.75, -7.5); scene.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(16, 7.5), wallMat); left.rotation.y = Math.PI / 2; left.position.set(-7, 3.75, 0.5); scene.add(left);
  const right = new THREE.Mesh(new THREE.PlaneGeometry(16, 7.5), wallMat); right.rotation.y = -Math.PI / 2; right.position.set(7, 3.75, 0.5); scene.add(right);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), wallMat); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 7.5, 0.5); scene.add(ceil); // mặt quay xuống

  scene.add(new THREE.AmbientLight(0x8a9a8e, 1.3));
  const spot = new THREE.SpotLight(0xdde8dc, 140, 24, 0.9, 0.7, 1.6);
  spot.position.set(1.8, 7.0, 2.0); spot.target.position.set(0.1, 1.5, -3.5); scene.add(spot, spot.target);
  // Spot phụ chiếu Axe_Figure ở góc trái, nhắm (-3.1, h + 1,2, -3.4) với h = 0,6.
  const spot2 = new THREE.SpotLight(0xdde8dc, 60, 16, 0.5, 0.6, 1.6);
  spot2.position.set(-2.5, 7.0, 0); spot2.target.position.set(-3.1, 1.8, -3.4); scene.add(spot2, spot2.target);
  const moon = new THREE.PointLight(0x7080a0, 5, 12, 1.5); moon.position.set(5, 3, -2); scene.add(moon);

  // 8 tượng sáp: [x, z]. Hướng mặt (yaw) do poseAxe (tượng 0) hoặc poseMannequin random (tượng khác) quyết định,
  // không đọc từ đây — không khai báo cột yaw chết trong defs nữa (trước đây có giá trị 0.5 không bao giờ dùng tới).
  const R = rng(77);
  const defs = [
    [-3.1, -3.4, 0.5, null], // Axe_Figure trên Tree_Stump_Base (mục 11.6)
    [-1.7, -3.7], [0.1, -3.3], [2.0, -3.7],
    [-2.2, -0.7], [0.9, -0.9], [3.3, -2.0], [3.0, 0.1],
  ];
  // 0 Axe_Figure, 1 Hermes, 2 Equestrian (CAM4_FIXED), 3 David, 4 Victorian lady, 5 Flower_Maiden,
  // 6 Pickaxe_Labourer, 7 Victorian gent (design đợt 6 mục 1). 4/7: fallback tạc, GLB thay children khi nạp được.
  const builders = {
    0: () => createCarvedFigure(), 1: buildHermes, 2: buildEquestrian, 3: buildDavid, 5: buildFlowerMaiden, 6: buildPickaxeLabourer,
    4: () => scStatue(createSculptedFigure({ sex: 'female', outfit: 'lady', seed: 4 }), [], 0, 0),
    7: () => scStatue(createSculptedFigure({ sex: 'male', outfit: 'gent', seed: 7 }), [], 0, 0),
  };
  const statues = defs.map(([x, z, yaw], i) => {
    R(); // giữ số lần gọi R() như bản cũ (tall) để bố cục bụi không đổi
    const m = builders[i]();
    m.group.position.set(x, 0, z);
    scene.add(m.group);
    if (i === 4 || i === 7) {
      poseMannequin(m, {
        shL: [(R() - 0.5) * 1.1, 0.08 + R() * 0.35], elL: -R() * 1.1,
        shR: [(R() - 0.5) * 1.1, -0.08 - R() * 0.35], elR: -R() * 1.1,
        headY: (R() - 0.5) * 0.7, headX: (R() - 0.5) * 0.2, yaw: (R() - 0.5) * 0.9,
      });
    }
    return m;
  });
  const glbYaw = statues.map(() => 0);
  // Mặt sáp khi quay đầu (mục 11.4, Req 16.1): kind luân phiên cracked/ghost, seed 40 + i.
  // Tượng code: con của head; mặt trước mask cách đầu mũi tạc ≥ 0,01 m
  // (Axe_Figure: mũi tới z ≈ 0,20, mask trước 0,07 + 0,157; Realistic_Human_Form: mũi ≈ 0,10, mask 0,01 + 0,11).
  const maskKind = (i) => (i % 2 ? 'ghost' : 'cracked');
  const masks = statues.map((m, i) => {
    const axeFig = i === 0;
    const wm = makeWaxMask(40 + i, maskKind(i), axeFig ? 1.35 : 0.95);
    const T = m.figure?.T ?? m.rider?.T ?? 1;
    if (axeFig) wm.mask.position.set(0, 0.19, 0.07);
    else wm.mask.position.set(0, 0.1 * T, 0.01 * T);
    m.head.add(wm.mask);
    const face = m.riderTurn ? (m.parts.rider?.face ?? []) : (m.parts?.face ?? []);
    return { ...wm, face };
  });
  const base = import.meta.env.BASE_URL + 'assets/';
  // Tượng Victoria dùng nhân vật tải về public/assets/chars/cNN.glb (3,8 nghìn mặt, tượng khối liền, không xương).
  // Giữ code cho tượng 0 (Axe_Figure, tay IK cầm rìu) và 2 (Equestrian, ngựa + người cưỡi) vì có khớp/animation riêng.
  // Chỉ số tượng -> nhân vật: 1 c04 (quý ông râu), 3 c08 (người đọc sách), 4 c07 (quý bà), 5 c05 (phụ nữ áo đỏ),
  // 6 c10 (người lao động), 7 c00 (ông già mũ cao, gậy).
  const STATUE_CHAR = { 1: 'c04', 3: 'c08', 4: 'c07', 5: 'c05', 6: 'c10', 7: 'c00' };
  // Bản đã gắn xương (public/assets/rigged/cNN.glb, tools/rig/rig_char.py): xương Head quay theo faceAnchor trong
  // cam4turn để cả đầu + mũ quay thật (trước đây chỉ mặt nạ quay). Không có bản rig -> dùng bản tĩnh chars/cNN.glb.
  Object.entries(STATUE_CHAR).forEach(([key, cid]) => {
    const i = +key, m = statues[i];
    tryLoadGlb(base + 'rigged/' + cid + '.glb').then((r) => r || tryLoadGlb(base + 'chars/' + cid + '.glb')).then((src) => {
      if (!src) return; // thiếu file -> giữ tượng dựng bằng code
      const g = cloneSkinned(src); // mỗi tượng một bộ xương riêng
      const clips = src.animations || [];
      const poseClip = clips.find((c) => c.name === 'Pose'); // dáng tượng tự nhiên (nghiêng hông, nghiêng đầu...)
      const walkClip = clips.find((c) => c.name === 'Walk');
      const px = new THREE.AnimationMixer(g);
      const poseA = poseClip ? px.clipAction(poseClip) : null, walkA = walkClip ? px.clipAction(walkClip) : null;
      if (poseA) { poseA.play(); px.update(0); }
      if (walkA) {
        // Đi bộ khi bị dời chỗ (anomaly move/swap): thời gian clip tính theo QUÃNG ĐƯỜNG nên chân không trượt.
        let rig = null; g.traverse((o) => { if (o.userData?.walk_speed && !rig) rig = o; });
        walkA.play(); walkA.setEffectiveWeight(0);
        m.anim = { mixer: px, poseA, walkA, cycle: rig?.userData.walk_cycle ?? walkClip.duration, speed0: rig?.userData.walk_speed ?? 0.8, w: 0, phase: 0 };
      }
      g.traverse((o) => { // áo tối nên tự phát sáng nhẹ để còn thấy trong camera đêm
        if (o.isMesh && o.material?.map) {
          o.material = o.material.clone(); o.material.emissive = new THREE.Color(0xffffff);
          o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = 0.45;
        }
      });
      const box = new THREE.Box3().setFromObject(g), ctr = box.getCenter(new THREE.Vector3());
      const s = 1.75 / Math.max(0.01, box.max.y - box.min.y);
      g.scale.setScalar(s); g.position.set(-ctr.x * s, -box.min.y * s, -ctr.z * s); // model xuất từ Blender còn lệch tâm
      if (m.anim) m.anim.speed = m.anim.speed0 * s; // m/giây của clip Walk ở kích thước trong cảnh
      const pivot = new THREE.Group(); pivot.add(g);
      pivot.rotation.y = (i * 0.9) % 6.28;
      glbYaw[i] = pivot.rotation.y; // hướng mặt GLB = group.rotation.y + glbYaw (dùng khi quay đầu)
      m.group.children.slice().forEach((c) => c.removeFromParent());
      m.group.add(pivot);
      m.headY0 = 1.62; // độ cao đầu GLB (mục 11.5)
      // faceAnchor tạo SAU bước xóa children (mask fallback đã bị xóa theo đầu tượng code)
      const faceAnchor = new THREE.Group();
      faceAnchor.position.set(0, 1.75 - 0.13, 0); faceAnchor.rotation.y = glbYaw[i];
      m.group.add(faceAnchor);
      const wm = makeWaxMask(40 + i, maskKind(i), 0.95);
      wm.mask.position.z = 0.11; faceAnchor.add(wm.mask);
      masks[i] = { ...wm, face: [] };
      // mục 12.3–12.4: GLB không tách được đầu, faceAnchor (mask + mắt) là node quay thay cho m.head
      const th = turnHeads.find((h) => h.i === i);
      th.node = faceAnchor; th.homeQ = faceAnchor.quaternion.clone();
      let bone = null; g.traverse((o) => { if (o.isBone && o.name === 'Head') bone = o; });
      if (bone) {
        g.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; }); // bbox gốc không theo xương
        m.group.updateWorldMatrix(true, true);
        const gq = m.group.getWorldQuaternion(new THREE.Quaternion()).invert();
        headBones.push({ i, anchor: faceAnchor, bone, group: m.group, homeA: faceAnchor.quaternion.clone(),
          boneHomeG: gq.multiply(bone.getWorldQuaternion(new THREE.Quaternion())), boneRestQ: bone.quaternion.clone() });
      }
    });
  });
  // Đồng bộ xương Head với faceAnchor (cùng góc quay trong hệ tượng). Gọi sau mọi lần đặt quaternion của đầu.
  const headBones = [];
  const _hd = new THREE.Quaternion(), _hg = new THREE.Quaternion(), _hp = new THREE.Quaternion(), _pqi = new THREE.Quaternion();
  function syncHeadBones() {
    for (const hb of headBones) {
      _hd.copy(hb.homeA).invert().premultiply(hb.anchor.quaternion); // delta = anchor * homeA^-1 (hệ cha của anchor)
      if (hb.pq) _hd.premultiply(hb.pq).multiply(_pqi.copy(hb.pq).invert()); // đổi sang hệ group nếu cha của anchor bị xoay (đầu ngựa)
      hb.group.updateWorldMatrix(true, false);
      hb.bone.parent.updateWorldMatrix(true, false);
      _hg.copy(hb.group.getWorldQuaternion(_hg)).invert();
      _hp.copy(hb.bone.parent.getWorldQuaternion(_hp)).premultiply(_hg).invert(); // (parent trong hệ group)^-1
      hb.bone.quaternion.copy(_hp).multiply(_hd).multiply(hb.boneHomeG);
    }
  }
  // bụi lơ lửng trong chùm đèn
  const dustN = 260, dustPos = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) { dustPos[i * 3] = (R() - 0.5) * 8; dustPos[i * 3 + 1] = R() * 6; dustPos[i * 3 + 2] = -7 + R() * 11; }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xdfe8df, size: 0.012, transparent: true, opacity: 0.5, depthWrite: false })));

  // Rìu là con của group (mục 11.3): T0 chống trên gốc cây, T1 giơ bổ (từ tư thế tay cũ của poseAxe(1)).
  const axeMan = statues[0], axeH = axeMan.baseH;
  const axe = makeAxe({ len: 1.25, pivot: 0 }); axeMan.group.add(axe);
  const ARM_L1 = 0.30, ARM_L2 = 0.27 + 0.05, GRIP = new THREE.Vector3(0, -0.05, 0); // điểm nắm trong hệ hand
  const p0 = new THREE.Vector3(0.16, axeH, 0.32), q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.10, 0, 0));
  const p1 = new THREE.Vector3(), q1 = new THREE.Quaternion();
  {
    const A = axeMan.arms, shRx = -2.55, elRx = -0.45;
    A.R.sh.rotation.set(shRx, 0, -0.12); A.R.el.rotation.set(elRx, 0, 0);
    A.L.sh.rotation.set(-2.3, 0, -0.3); A.L.el.rotation.set(-0.6, 0, 0);
    const qa = new THREE.Quaternion().setFromEuler(new THREE.Euler(-(shRx + elRx) - 0.55, 0, 0));
    const M = scLocalMatrix(axeMan.group, A.R.hand)
      .multiply(new THREE.Matrix4().makeTranslation(GRIP.x, GRIP.y, GRIP.z))
      .multiply(new THREE.Matrix4().makeRotationFromQuaternion(qa))
      .multiply(new THREE.Matrix4().makeTranslation(0, -0.20, 0)); // tay nắm cách đầu dưới 0,20 m
    M.decompose(p1, q1, new THREE.Vector3());
  }
  const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _e = new THREE.Euler();
  // IK hai đoạn giải tích trong hệ group: đặt sh (x, 0, z) và el.x (≤ 0) để điểm nắm của bàn tay tới target.
  // w < 1 trộn từ tư thế hiện tại của tay (đã đặt trước) sang nghiệm IK.
  function solveArm(arm, target, w = 1) {
    _d.copy(target).sub(arm.sh.position);
    const D = Math.min(ARM_L1 + ARM_L2 - 1e-4, Math.max(Math.abs(ARM_L1 - ARM_L2) + 1e-3, _d.length()));
    _d.setLength(D);
    const bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, (ARM_L1 ** 2 + ARM_L2 ** 2 - D * D) / (2 * ARM_L1 * ARM_L2))));
    const vy = -ARM_L1 - ARM_L2 * Math.cos(bend), vz = ARM_L2 * Math.sin(bend); // điểm nắm trong hệ vai (khi sh = 0)
    if (Math.abs(_d.x) <= Math.abs(vy)) {
      const z = Math.asin(-_d.x / vy), Y = vy * Math.cos(z);
      _q.setFromEuler(_e.set(Math.atan2(_d.z, _d.y) - Math.atan2(vz, Y), 0, z));
    } else { // ngoài miền Euler (x, 0, z): quay ngắn nhất
      _q.setFromUnitVectors(_v.set(0, vy, vz).normalize(), _d.normalize());
    }
    if (w >= 1) { arm.sh.quaternion.copy(_q); arm.el.rotation.set(-bend, 0, 0); return; }
    _qr.copy(arm.sh.quaternion); arm.sh.quaternion.slerpQuaternions(_qr, _q, w);
    arm.el.rotation.set(lerp(arm.el.rotation.x, -bend, w), 0, 0);
  }
  const axePoint = (s, out) => out.set(0, s, 0).applyQuaternion(axe.quaternion).add(axe.position); // điểm cách đầu dưới s m
  const _t = new THREE.Vector3();

  // Đồ bảo tàng tải về: cột ở hai góc sau, dây chắn quanh tượng rìu, bệ + tượng, tủ kính có kim cương
  placeProp(scene, 'Column', { x: -6.3, z: -7.0, s: 1.35 }); placeProp(scene, 'Column', { x: 6.3, z: -7.0, s: 1.35 });
  placeProp(scene, 'RopeBarrierFull', { x: -3.6, z: -3.1, s: 1.15 });
  placeProp(scene, 'Pedestal', { x: -5.0, z: 0.6, s: 1.3 }); placeProp(scene, 'Sculpture', { x: -5.0, y: 1.03, z: 0.6, s: 1.1, ry: 0.6 });
  placeProp(scene, 'Table', { x: 5.0, z: -2.6, s: 1.2, ry: -1.4 });
  placeProp(scene, 'GlassBox', { x: 5.0, y: 0.7, z: -2.6, ry: -1.4 }); placeProp(scene, 'Diamond', { x: 5.0, y: 0.7, z: -2.6, s: 0.6 });
  placeProp(scene, 'StoneSlab', { x: 2.6, z: -5.6, s: 1.2 }); placeProp(scene, 'Piramid', { x: 2.6, y: 0.14, z: -5.6, s: 0.7 });
  // Đồ phố Victoria (Victorian Street): đèn gas tường, cửa sổ, cửa quán, bàn ghế, thùng rượu, hòm gỗ, xe đẩy, ghế dài, đèn đường
  // Đồ gắn tường đặt theo mặt trong tường sau z = -7,5 và tường bên x = ±7.
  placeProp(scene, VS + 'Pub_Doors', { x: -1.8, z: -7.43, s: 1.3, glow: 0.35 });
  placeProp(scene, VS + 'Window_Sash', { x: -4.0, y: 1.0, z: -7.43, s: 1.1, glow: 0.35 });
  placeProp(scene, VS + 'Window_Sash', { x: 3.6, y: 1.0, z: -7.43, s: 1.1, glow: 0.35 });
  placeProp(scene, VS + 'Gas_Wall_Bracket', { x: -3.0, y: 1.7, z: -7.29, s: 1.2, glow: 0.8 });
  placeProp(scene, VS + 'Gas_Wall_Bracket', { x: 2.4, y: 1.7, z: -7.29, s: 1.2, glow: 0.8 });
  placeProp(scene, VS + 'Gas_Wall_Bracket', { x: -6.79, y: 1.7, z: -1.0, ry: Math.PI / 2, s: 1.2, glow: 0.8 });
  placeProp(scene, VS + 'Gas_Wall_Bracket', { x: 6.79, y: 1.7, z: 0.4, ry: -Math.PI / 2, s: 1.2, glow: 0.8 });
  const gasA = new THREE.PointLight(0xffb060, 5, 7, 1.6); gasA.position.set(-3.0, 1.9, -7.0); scene.add(gasA);
  const gasB = new THREE.PointLight(0xffb060, 5, 7, 1.6); gasB.position.set(6.4, 1.9, 0.4); scene.add(gasB);
  placeProp(scene, VS + 'Pub_Table', { x: -4.4, z: -0.9, s: 1.4, glow: 0.35 });
  placeProp(scene, VS + 'Windsor_Chair', { x: -3.7, z: -0.7, ry: 1.9, s: 1.3, glow: 0.35 });
  placeProp(scene, VS + 'Windsor_Chair', { x: -4.6, z: -1.7, ry: 0.4, s: 1.3, glow: 0.35 });
  placeProp(scene, VS + 'Ale_Cask', { x: 5.3, z: -0.8, s: 1.2, glow: 0.35 });
  placeProp(scene, VS + 'Ale_Cask', { x: 5.4, z: 0.1, ry: 0.5, s: 1.2, glow: 0.35 });
  placeProp(scene, VS + 'Crate_Nailed', { x: -5.2, z: 1.6, ry: 0.3, s: 1.2, glow: 0.35 });
  placeProp(scene, VS + 'Crate_Nailed', { x: -5.1, y: 0.72, z: 1.6, ry: 0.9, s: 1.0, glow: 0.35 });
  placeProp(scene, VS + 'Hand_Cart', { x: -2.6, z: 2.6, ry: 0.6, s: 1.1, glow: 0.35 });
  placeProp(scene, VS + 'Street_Bench', { x: 1.2, z: 2.9, ry: Math.PI, s: 1.1, glow: 0.35 });
  placeProp(scene, VS + 'Gas_Street_Lamp', { x: 4.9, z: 2.0, s: 1.0, glow: 0.35 });
  placeProp(scene, VS + 'Gas_Street_Lamp', { x: -5.3, z: -3.9, s: 1.0, glow: 0.35 });

  function poseAxe(e) {
    const dbgE = /dbgaxe=([\d.]+)/.exec(location.hash); if (dbgE) e = +dbgE[1]; // debug: #dbgaxe=0..1 khoá dáng rìu
    const A = axeMan.arms;
    axeMan.group.rotation.y = lerp(0.5, 0.2, e);
    axeMan.head.rotation.set(lerp(0, 0.15, e), lerp(0.3, 0, e), 0);
    axe.position.lerpVectors(p0, p1, e);
    axe.quaternion.slerpQuaternions(q0, q1, e);
    solveArm(A.R, axePoint(lerp(1.05, 0.20, e), _t));
    A.L.sh.rotation.set(0.05, 0, 0.12); A.L.el.rotation.set(-0.1, 0, 0); // tay trái buông dọc thân
    if (e >= 0.3) solveArm(A.L, axePoint(0.45, _t), ease((e - 0.3) / 0.7));
    if (axeRig) axeRig.set(e); // bản rig: hai dáng AxeRest/AxeRaise trộn theo e (tất định, mixer.update(0))
  }
  let axeRig = null;
  poseAxe(0);

  // Axe_Figure bản gắn xương "cắt khúc": c02 (áo choàng trùm đầu, chưa dùng) chia đoạn cứng theo xương, cầm Axe.glb ở Hand_R.
  // Gốc cây Tree_Stump_Base (con đầu tiên của group) giữ nguyên; thân/tay/đầu/rìu dựng bằng code bị ẩn. Thiếu file -> giữ bản code.
  Promise.all([tryLoadGlb(base + 'rigged/c02_axe.glb'), tryLoadGlb(base + 'props/Axe.glb')]).then(([src, axeSrc]) => {
    if (!src || !axeSrc) return;
    const m = axeMan, g = cloneSkinned(src);
    const box = new THREE.Box3().setFromObject(g), ctr = box.getCenter(new THREE.Vector3());
    const s = 1.75 / Math.max(0.01, box.max.y - box.min.y);
    g.scale.setScalar(s); g.position.set(-ctr.x * s, axeH - box.min.y * s, -ctr.z * s); // chân đứng trên mặt gốc cây
    g.traverse((o) => {
      if (o.isSkinnedMesh) o.frustumCulled = false;
      if (o.isMesh && o.material?.map) {
        o.material = o.material.clone(); o.material.emissive = new THREE.Color(0xffffff);
        o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = 0.45;
      }
    });
    const bones = {}; g.traverse((o) => { if (o.isBone) bones[o.name] = o; });
    const hand = bones.Hand_R, fore = bones.Forearm_R;
    if (!hand || !fore) return;
    const pivot = new THREE.Group(); pivot.add(g);
    m.group.children.slice(1).forEach((c) => { c.visible = false; }); // giữ gốc cây (con đầu tiên)
    m.group.add(pivot); m.group.updateWorldMatrix(true, true);
    // điểm nắm: cổ tay + 0,08 m theo hướng cẳng tay (lấy ở dáng bind), lưu theo hệ xương Hand_R
    const hp = hand.getWorldPosition(new THREE.Vector3()), fp = fore.getWorldPosition(new THREE.Vector3());
    const gripLocal = hand.worldToLocal(hp.clone().add(hp.clone().sub(fp).normalize().multiplyScalar(0.08)));
    const clips = src.animations || [], mixer = new THREE.AnimationMixer(g);
    const a0 = mixer.clipAction(clips.find((c) => c.name === 'AxeRest')), a1 = mixer.clipAction(clips.find((c) => c.name === 'AxeRaise'));
    a0.play(); a1.play(); a0.setEffectiveWeight(1); a1.setEffectiveWeight(0); mixer.update(0);
    m.group.updateWorldMatrix(true, true);
    // rìu: cán dọc +z của model, lưỡi ở đầu −z (x rộng). Dựng cho cán thẳng đứng, lưỡi lên trên, theo dáng AxeRest
    const ax = cloneSkinned(axeSrc), AXE_LEN = 1.25, AXE_Z = [-52.76, 18.72], GRIP_Z = -22;
    ax.traverse((o) => { if (o.isMesh && o.material?.map) { o.material = o.material.clone(); o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = 0.35; } });
    const sc = AXE_LEN / (AXE_Z[1] - AXE_Z[0]);
    const qWorld = pivot.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
    const gripW = hand.localToWorld(gripLocal.clone());
    const Mw = new THREE.Matrix4().compose(gripW, qWorld, new THREE.Vector3(sc, sc, sc))
      .multiply(new THREE.Matrix4().makeTranslation(2.5, -1, -GRIP_Z)); // đưa điểm cầm của model về gốc
    hand.updateWorldMatrix(true, false);
    Mw.premultiply(hand.matrixWorld.clone().invert()).decompose(ax.position, ax.quaternion, ax.scale);
    // scale của bone cha (g.scale = s) đã nằm trong hand.matrixWorld nên decompose cho scale cục bộ đúng
    hand.add(ax);
    // đầu: xương Head quay theo m.head (code) như các tượng khác
    const hb = bones.Head;
    if (hb) {
      m.group.updateWorldMatrix(true, true);
      const gq = m.group.getWorldQuaternion(new THREE.Quaternion()).invert();
      headBones.push({ i: 0, anchor: m.head, bone: hb, group: m.group, homeA: m.head.quaternion.clone(),
        boneHomeG: gq.multiply(hb.getWorldQuaternion(new THREE.Quaternion())), boneRestQ: hb.quaternion.clone() });
    }
    axeRig = { set(e) { a0.setEffectiveWeight(1 - e); a1.setEffectiveWeight(e); mixer.update(0); if (hb) syncHeadBones(); } };
    axeRig.set(0);
  });

  // Equestrian (tượng 2): ngựa Warhorse_Lite (Literock, props/Warhorse.glb) đã gắn xương, dựng dáng "rear" (chồm) ở khung cao nhất.
  // Thay phần ngựa dựng bằng code; người cưỡi (code) dời tới saddle_socket; xương head quay theo horseHead. Thiếu file -> giữ bản code.
  tryLoadGlb(base + 'props/Warhorse.glb').then((src) => {
    const m = statues[2], clip = src?.animations?.find((c) => c.name === 'rear');
    if (!src || !clip || !m.equine) return;
    const g = cloneSkinned(src), HS = 0.85;
    const bones = {}; g.traverse((o) => { if (o.isBone) bones[o.name] = o; if (o.isSkinnedMesh) o.frustumCulled = false; });
    if (!bones.head || !bones.saddle_socket || !bones.foot_L || !bones.pelvis) return;
    const pv = new THREE.Group(); pv.scale.setScalar(HS); pv.add(g); m.equine.add(pv);
    const mixer = new THREE.AnimationMixer(g), act = mixer.clipAction(clip); act.play();
    const wp = (b) => m.equine.worldToLocal(b.getWorldPosition(new THREE.Vector3()));
    let bestT = 0, bestY = -1;
    for (let t = 0; t <= clip.duration; t += 0.05) { // khung chồm cao nhất = đầu cao nhất
      mixer.setTime(t); m.group.updateWorldMatrix(true, true); const y = wp(bones.head).y;
      if (y > bestY) { bestY = y; bestT = t; }
    }
    mixer.setTime(bestT); m.group.updateWorldMatrix(true, true);
    const d0 = wp(bones.head).sub(wp(bones.pelvis)); pv.rotation.y = -Math.atan2(d0.x, d0.z); // đầu ngựa về +z như bản code
    m.group.updateWorldMatrix(true, true);
    const f = [wp(bones.foot_L), wp(bones.foot_R)], fy = Math.min(f[0].y, f[1].y), fx = (f[0].x + f[1].x) / 2, fz = (f[0].z + f[1].z) / 2;
    pv.position.set(-fx, -fy + 0.02, -0.6 - fz); // hai chân sau chạm mặt bệ, hông lùi về phía sau bệ
    m.group.updateWorldMatrix(true, true);
    Object.values(m.parts.horse).forEach((p) => { if (p) p.visible = false; }); // ẩn thân/chân/đầu/dây cương dựng bằng code
    const sp = wp(bones.saddle_socket); m.riderTurn.position.copy(sp); m.riderTurn.position.y += 0.02; m.riderTurn.rotation.x = 0.3;
    loadRider(m);
    // mắt phát sáng (cam4turn): dời sang xương head, ở ~40% từ chẩm tới mõm
    const Hw = bones.head.getWorldPosition(new THREE.Vector3()), Mw = (bones.mouth_socket || bones.jaw).getWorldPosition(new THREE.Vector3());
    const dw = Mw.clone().sub(Hw), Lh = dw.length(); dw.normalize();
    const sw = new THREE.Vector3().crossVectors(dw, new THREE.Vector3(0, 1, 0)).normalize(), uw = new THREE.Vector3().crossVectors(sw, dw);
    const hq = bones.head.getWorldQuaternion(new THREE.Quaternion()).invert(), Z1 = new THREE.Vector3(0, 0, 1);
    m.horseGlow.meshes.forEach((d, j) => {
      const s = (j >> 1) ? 1 : -1; // meshes xếp theo cặp (đĩa, quầng) cho mỗi mắt: j 0,1 -> mắt trái; 2,3 -> mắt phải
      const pw = Hw.clone().addScaledVector(dw, 0.4 * Lh).addScaledVector(sw, s * 0.16 * Lh).addScaledVector(uw, 0.06 * Lh);
      const nw = sw.clone().multiplyScalar(s).addScaledVector(dw, 0.3).normalize();
      d.removeFromParent(); bones.head.add(d);
      d.position.copy(bones.head.worldToLocal(pw)); d.scale.setScalar(1 / HS);
      d.quaternion.setFromUnitVectors(Z1, nw.applyQuaternion(hq));
    });
    g.updateMatrixWorld(true);
    const gq = m.group.getWorldQuaternion(new THREE.Quaternion()).invert();
    headBones.push({ i: 2, anchor: m.horseHead, bone: bones.head, group: m.group, homeA: m.horseHead.quaternion.clone(),
      pq: m.group.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(m.horseHead.parent.getWorldQuaternion(new THREE.Quaternion())),
      boneHomeG: gq.multiply(bones.head.getWorldQuaternion(new THREE.Quaternion())), boneRestQ: bones.head.quaternion.clone() });
    g.traverse((o) => { // ngựa bay màu tối nên làm sáng + ngả màu đá để hợp bệ và người cưỡi trắng, nhưng giữ chi tiết texture
      if (o.isMesh && o.material?.map) {
        o.material = stoneMat(o.material);
      }
    });
  });

  // Người cưỡi ngựa = nhân vật Victoria c01 (ông già áo choàng, rigged/c01.glb), thay người cưỡi dựng bằng code.
  // Tạo dáng ngồi trên xương trước khi gắn vào cảnh (hệ thế giới = hệ model, model nhìn +z): đùi ra trước, hơi dạng
  // ôm thân ngựa, cẳng chân rủ xuống, người hơi đổ về trước, hai tay đưa ra trước cầm cương. Gậy của c01 đi theo tay.
  // Hông (xương Pelvis) đặt đúng gốc riderTurn như bản code; đầu (xương Head) quay theo m.riderHead trong cam4turn,
  // mặt nạ sáp của tượng 2 dời sang xương Head. Thiếu file -> giữ người cưỡi code.
  function loadRider(m) {
    tryLoadGlb(base + 'rigged/c01.glb').then((src) => {
      if (!src) return;
      const r = cloneSkinned(src);
      r.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(r), s = 1.75 / Math.max(0.01, box.max.y - box.min.y);
      const B = (n) => findBone(r, n), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
      ['L', 'R'].forEach((sd) => {
        const out = sd === 'L' ? 1 : -1; // bên trái nhân vật (nhìn +z) là +x
        swingBone(B('Thigh_' + sd), X, -1.42);
        swingBone(B('Thigh_' + sd), Y, 0.34 * out);
        swingBone(B('Shin_' + sd), X, 1.45);
        swingBone(B('Foot_' + sd), X, -0.25);
        swingBone(B('UpperArm_' + sd), X, -0.75);
        swingBone(B('UpperArm_' + sd), new THREE.Vector3(0, 0, 1), 0.12 * out);
        swingBone(B('Forearm_' + sd), X, -0.85);
      });
      swingBone(B('Spine'), X, 0.12);
      swingBone(B('Chest'), X, 0.08);
      r.traverse((o) => {
        if (o.isSkinnedMesh) o.frustumCulled = false;
        if (o.isMesh && o.material && !Array.isArray(o.material)) { // cùng tông đá với ngựa: một khối tượng
          o.material = stoneMat(o.material);
        }
      });
      r.scale.setScalar(s);
      const holder = new THREE.Group(); holder.add(r); m.riderTurn.add(holder);
      m.group.updateWorldMatrix(true, true);
      const pel = B('Pelvis');
      if (pel) { const pl = m.riderTurn.worldToLocal(pel.getWorldPosition(new THREE.Vector3())); holder.position.set(-pl.x, 0.06 - pl.y, -pl.z); }
      m.group.updateWorldMatrix(true, true);
      // ẩn người cưỡi code (giữ nút đầu m.riderHead làm mốc quay đầu), bỏ mặt tạc code khỏi danh sách hiện lại
      const w = masks[2];
      m.rider.group.traverse((o) => { if (o.isMesh && !isUnder(o, w.mask)) o.visible = false; });
      w.face = [];
      const head = B('Head');
      if (!head) return;
      // mặt nạ sáp: trước mặt c01, hướng +z của người cưỡi, bù tỉ lệ xương để cỡ như cũ
      const hl = m.riderTurn.worldToLocal(head.getWorldPosition(new THREE.Vector3())).add(new THREE.Vector3(0, 0.1, 0.13));
      const ws = (o) => o.getWorldScale(new THREE.Vector3()).x;
      w.mask.removeFromParent(); head.add(w.mask);
      w.mask.position.copy(head.worldToLocal(m.riderTurn.localToWorld(hl)));
      w.mask.quaternion.copy(head.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(m.riderTurn.getWorldQuaternion(new THREE.Quaternion())));
      w.s0 = w.s0 * ws(m.riderTurn) / ws(head); w.mask.scale.setScalar(w.s0);
      const gq = m.group.getWorldQuaternion(new THREE.Quaternion()).invert();
      headBones.push({ i: 2, anchor: m.riderHead, bone: head, group: m.group, homeA: m.riderHead.quaternion.clone(),
        pq: m.group.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(m.riderHead.parent.getWorldQuaternion(new THREE.Quaternion())),
        boneHomeG: gq.multiply(head.getWorldQuaternion(new THREE.Quaternion())), boneRestQ: head.quaternion.clone() });
    }).catch((e) => console.error('rider c01', e));
  }
  // Tượng kỵ sĩ bằng đá sáng: texture gốc của ngựa và áo c01 gần như đen, nhân màu kiểu gì cũng vẫn đen trong CCTV.
  // Bỏ texture màu, dùng màu đá + tự phát sáng nhẹ đều; giữ normal map (nếu có) để còn nếp cơ bắp, nếp áo.
  const stoneMat = (src) => new THREE.MeshStandardMaterial({
    color: 0xcac6bd, roughness: 0.85, metalness: 0, normalMap: src.normalMap ?? null,
    emissive: 0x34332f,
  });
  const isUnder = (o, root) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false; };

  // Vị trí gốc của mọi tượng (Req 12.3, 15.6). GLB chỉ thay children nên group.position/rotation.y vẫn đúng.
  const home = statues.map((m) => ({
    pos: m.group.position.clone(),
    yaw: m.group.rotation.y,
    head: m.head.rotation.clone(),
    riderYaw: m.riderTurn ? m.riderTurn.rotation.y : 0,
  }));
  const camHome = camera.position.clone();

  // Đầu xoay được trong cam4turn (mục 12.3): { i, node, homeQ, yawMax }. homeQ lấy sau poseAxe(0);
  // GLB 4/7 thay node bằng faceAnchor trong callback GLB (callback chạy bất đồng bộ, sau khi mảng này đã dựng).
  const turnHeads = [];
  statues.forEach((m, i) => {
    const add = (node, yawMax = Infinity) => turnHeads.push({ i, node, homeQ: node.quaternion.clone(), yawMax });
    if (m.riderHead && m.horseHead) { add(m.riderHead); add(m.horseHead, 2.0); }
    else add(m.head);
  });
  const axeHead = turnHeads.find((h) => h.i === 0);
  // Quaternion mục tiêu trong hệ cha: trục +z cục bộ của đầu trỏ tới camera, up = trục y thế giới đổi sang hệ cha.
  // Dùng Matrix4.lookAt(eye = camera, target = pivot) vì nó dựng +z = eye − target (chọn cách thủ công, không dùng
  // Object3D.lookAt). Camera lấy từ camHome (không dính rung camera cuối pha). Pivot là node.position trong hệ cha,
  // tức vị trí thế giới của đầu qua parent.matrixWorld, nên đúng cả với ngựa (bệ lệch xa group) và tượng swap/move.
  const _m = new THREE.Matrix4(), _M = new THREE.Matrix4(), _c = new THREE.Vector3(), _up = new THREE.Vector3(), _eT = new THREE.Euler();
  function faceCamQuat(node, yawMax, out) {
    node.parent.updateWorldMatrix(true, false);
    _m.copy(node.parent.matrixWorld).invert();
    _c.copy(camHome).applyMatrix4(_m);
    _up.set(0, 1, 0).transformDirection(_m);
    _M.lookAt(_c, node.position, _up);
    out.setFromRotationMatrix(_M);
    // kẹp pitch ±1,2 rad (mọi đầu); yaw chỉ kẹp khi có yawMax (đầu ngựa ±2,0), người và GLB vặn kiểu ma
    _eT.setFromQuaternion(out, 'YXZ');
    _eT.x = Math.max(-1.2, Math.min(1.2, _eT.x));
    if (Number.isFinite(yawMax)) _eT.y = Math.max(-yawMax, Math.min(yawMax, _eT.y));
    return out.setFromEuler(_eT);
  }
  const _qT = new THREE.Quaternion();
  const axeParts = statues[0].parts, horseParts = statues[2].parts?.horse, horseGlow = statues[2].horseGlow;

  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  // Làm mượt chuyển động của tượng (di chuyển/hoán đổi/quay đầu): vị trí và góc xoay đi theo đích bằng giảm chấn theo thời gian thật,
  // thay vì nhảy tức thời. Không đổi logic game (đích vẫn do applyState tính), chỉ đổi cách hiển thị.
  const smPos = statues.map((m) => m.group.position.clone()), smYaw = statues.map((m) => m.group.rotation.y);
  let smLast = performance.now();
  // Tượng có clip Walk (bản rig) ĐI BỘ tới chỗ mới (xem nhánh dưới). Tượng không có clip (rìu, ngựa, fallback code)
  // giữ cách trượt mượt cũ. WALK_MAX: trần tốc độ (m/s); TURN_RATE: tốc độ xoay người (rad/s).
  const HEAVY = 0.7, TURN_RATE = 1.8, _wd = new THREE.Vector3();
  let statueSteps = 0; // số bước chân tượng đã đặt xuống (main.js phát tiếng chân sáp khi đang xem CAM 4)
  const glitchAt = -1e9; // (không còn dùng cú nhiễu đổi chỗ; giữ để render() trả độ tối 0)

  // ---- Né vật cản khi tượng đi bộ ----
  // Vật cản là các vòng tròn trên sàn: (1) đồ tĩnh trong phòng (bệ, tủ kính, cột...) đo một lần từ hộp bao của mesh
  // chạm sàn, cao > 0,35 m, rộng < 2,6 m (loại sàn, tường, khối gộp lớn); (2) các tượng khác ở vị trí đang hiển thị.
  // Lái kiểu "steering": hướng tới đích + lực đẩy khỏi vật gần + lực vòng theo tiếp tuyến về phía đích, nên tượng
  // lượn quanh vật cản thay vì đi xuyên. Vật cản chứa chính đích (chỗ tượng sẽ đứng) thì bỏ qua.
  const BODY_R = 0.28, AVOID = 0.55;
  let staticObs = null, obsAt = 0;
  const _ob = new THREE.Box3(), _os = new THREE.Vector3(), _oc = new THREE.Vector3(), _st = new THREE.Vector3(), _tg = new THREE.Vector3();
  function buildObstacles() {
    const own = new Set(); statues.forEach((m) => m.group.traverse((o) => own.add(o)));
    const out = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isMesh || own.has(o) || !o.visible || !o.geometry) return;
      _ob.setFromObject(o); if (_ob.isEmpty()) return;
      _ob.getSize(_os); _ob.getCenter(_oc);
      if (_ob.min.y > 0.4 || _os.y < 0.35 || Math.max(_os.x, _os.z) > 2.6 || Math.min(_os.x, _os.z) < 0.08) return;
      out.push({ x: _oc.x, z: _oc.z, r: Math.hypot(_os.x, _os.z) * 0.45 });
    });
    return out;
  }
  if (typeof location !== 'undefined' && location.search.includes('perf=1')) window.__cam4Obs = () => ({ obs: staticObs, homes: home.map((h) => [h.pos.x, h.pos.z]) });
  function obstaclesFor(i) {
    const now = performance.now();
    if (!staticObs || now - obsAt > 8000) { staticObs = buildObstacles(); obsAt = now; } // GLB nạp muộn: đo lại thưa
    const list = staticObs.slice();
    statues.forEach((m, j) => { if (j !== i) list.push({ x: smPos[j].x, z: smPos[j].z, r: j === 2 ? 1.1 : j === 0 ? 0.55 : 0.32 }); });
    return list;
  }
  // dir: vectơ tới đích (độ dài dist), được thay bằng hướng đi đã né (cùng độ dài).
  function steer(i, dir, dist) {
    const p = smPos[i], gx = p.x + dir.x, gz = p.z + dir.z;
    _st.copy(dir).divideScalar(dist);
    for (const o of obstaclesFor(i)) {
      const R = o.r + BODY_R;
      if (Math.hypot(gx - o.x, gz - o.z) < R) continue; // đích nằm trong vật: bỏ qua (đứng sát bên)
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 1e-3;
      if (d > R + AVOID) continue;
      // chỉ né vật nằm phía trước trên đường đi
      if (dx * _st.x + dz * _st.z > 0.2 && d > R) continue;
      const k = Math.min(2, (R + AVOID - d) / AVOID);
      _tg.set(-dz / d, 0, dx / d); // tiếp tuyến; chọn chiều gần hướng tới đích hơn
      if (_tg.x * _st.x + _tg.z * _st.z < 0) _tg.negate();
      _st.x += (dx / d) * k * 0.9 + _tg.x * k * 1.2; _st.z += (dz / d) * k * 0.9 + _tg.z * k * 1.2;
    }
    if (_st.lengthSq() < 1e-6) _st.copy(dir).divideScalar(dist);
    dir.copy(_st.normalize().multiplyScalar(dist));
  }
  // không cho thân tượng lún vào vật cản (sau mỗi bước)
  function pushOut(i) {
    const p = smPos[i], g = statues[i].group.position;
    for (const o of obstaclesFor(i)) {
      const R = o.r + BODY_R;
      if (Math.hypot(g.x - o.x, g.z - o.z) < R) continue;
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz);
      if (d < R && d > 1e-4) { p.x = o.x + (dx / d) * R; p.z = o.z + (dz / d) * R; }
    }
  }
  if (typeof location !== 'undefined' && location.search.includes('perf=1')) window.__cam4Statues = statues; // chỉ để script đo
  function smoothStatues() {
    const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - smLast) / 1000)); smLast = now;
    const a = 1 - Math.exp(-6 * dt);
    statues.forEach((m, i) => {
      const g = m.group, A = m.anim;
      if (!A) {
        smPos[i].lerp(g.position, a); g.position.copy(smPos[i]);
        smYaw[i] += wrapAngle(g.rotation.y - smYaw[i]) * a; g.rotation.y = smYaw[i];
        return;
      }
      // Đi bộ thật tới đích (đích do applyState đặt theo mốc hiện tượng, nhấp nháy theo chu kỳ 6 s nên tượng đi tới đi lui):
      // 1) đứng tại chỗ bước nhỏ để xoay người về hướng đi, 2) bước đều với tốc độ của clip Walk, pha bước tính theo
      // QUÃNG ĐƯỜNG (chân không trượt), 3) tới nơi giảm bước, xoay tại chỗ về hướng đứng và trở về dáng Pose.
      if (!A.init) { A.init = true; smPos[i].copy(home[i].pos); } // GLB nạp xong khi tượng đã ở chỗ mới: đi từ chỗ cũ tới
      const targetYaw = g.rotation.y;
      _wd.subVectors(g.position, smPos[i]).setY(0);
      const dist = _wd.length();
      let stepD = 0, walking = false;
      // Tốc độ cho mỗi chuyến: đủ để tới đích trong ~TRIP_T giây (hiện tượng chỉ hiện ~4,5 s mỗi chu kỳ 6 s),
      // không chậm hơn nhịp tự nhiên của clip, không quá WALK_MAX. Đi nhanh thì bước chân dồn dập hơn (pha theo quãng đường).
      // Đi nặng nề: chậm hơn nhịp tự nhiên của clip (HEAVY). Hiện tượng dời/đổi chỗ giờ giữ nguyên tới khi bị báo cáo
      // (Game.visOf), nên tượng có đủ thời gian đi hết đường rồi đứng lại.
      A.trip = A.speed * HEAVY;
      if (dist > 0.02) {
        if (dist > 0.3) steer(i, _wd, dist); // đi vòng tránh bệ, tủ kính, tượng khác (đổi _wd thành hướng đi đã né)
        const faceYaw = Math.atan2(_wd.x, _wd.z) - (glbYaw[i] ?? 0);
        const err = wrapAngle(faceYaw - smYaw[i]);
        const turn = Math.sign(err) * Math.min(Math.abs(err), TURN_RATE * dt);
        smYaw[i] += turn;
        if (Math.abs(err) < 1.1) {
          // vừa đi vừa quay (lệch lớn thì đi chậm lại); chậm dần trong 0,35 m cuối để dừng chân tự nhiên
          const v = A.trip * Math.max(0.35, Math.min(1, dist / 0.35)) * (1 - 0.55 * Math.min(1, Math.abs(err) / 1.1));
          stepD = Math.min(dist, v * dt);
          smPos[i].addScaledVector(_wd.normalize(), stepD);
          pushOut(i);
        } else stepD = Math.abs(turn) * 0.18; // bước tại chỗ khi xoay người
        walking = true;
      } else {
        smPos[i].copy(g.position);
        const err = wrapAngle(targetYaw - smYaw[i]);
        if (Math.abs(err) > 0.01) {
          const turn = Math.sign(err) * Math.min(Math.abs(err), TURN_RATE * 0.8 * dt);
          smYaw[i] += turn; stepD = Math.abs(turn) * 0.18; walking = Math.abs(err) > 0.12;
        }
      }
      smYaw[i] = wrapAngle(smYaw[i]);
      g.position.copy(smPos[i]); g.rotation.y = smYaw[i];
      // trộn Pose <-> Walk trong ~0,3 s; khi dừng, pha bước chạy nốt tới tư thế hai chân gần nhau rồi mới tắt hẳn
      A.w += ((walking ? 1 : 0) - A.w) * (1 - Math.exp(-dt / 0.1));
      const ph0 = A.phase;
      A.phase = (A.phase + stepD / Math.max(0.05, A.speed)) % A.cycle;
      // chân chạm sàn 2 lần mỗi chu kỳ Walk (pha 0 và 0,5)
      if (walking && A.w > 0.5 && Math.floor(A.phase / (A.cycle / 2)) !== Math.floor(ph0 / (A.cycle / 2))) statueSteps++;
      if (A.w < 0.005 && !walking) {
        if (A.on) { A.walkA.setEffectiveWeight(0); A.poseA?.setEffectiveWeight(1); A.mixer.update(0); A.on = false; }
        return;
      }
      A.on = true;
      A.walkA.setEffectiveWeight(A.w); A.poseA?.setEffectiveWeight(1 - A.w);
      A.walkA.time = A.phase; A.mixer.update(0);
    });
  }

  function resetStatues() {
    statues.forEach((m, i) => {
      m.group.position.copy(home[i].pos);
      if (i === 0) return; // Axe_Figure: yaw và đầu do poseAxe đặt
      m.group.rotation.y = home[i].yaw;
      if (m.riderTurn) m.riderTurn.rotation.y = home[i].riderYaw; // không đổi trong cam4turn
    });
    // mọi đầu về hướng ban đầu (Req 15.6); Axe_Figure: poseAxe đặt lại đầu ngay sau đó
    for (const h of turnHeads) h.node.quaternion.copy(h.homeQ);
    // mặt sáp + Glowing_Eyes chỉ có trong pha cam4turn (Req 16.5, 16.6): ẩn mask, mắt, trả mặt tạc, râu, dây cương
    for (const w of masks) {
      w.mask.visible = false; w.mat.opacity = 0; w.mask.scale.setScalar(w.s0);
      for (const e of w.eyes) e.opacity = 0;
      for (const f of w.face) f.visible = true;
    }
    if (axeParts?.beard) axeParts.beard.visible = true;
    if (horseParts?.reins) horseParts.reins.visible = true;
    if (horseGlow) {
      for (const d of horseGlow.meshes) d.visible = false;
      for (const e of horseGlow.eyes) e.opacity = 0;
    }
  }

  // Áp biến thể Anomaly CAM 4 (Req 12.2) và cảnh quay đầu (Req 15.1).
  function applyState(v, state) {
    const variant = state?.variant ?? null;
    const type = state ? variant?.type : 'axe'; // state undefined -> hành vi cũ (chỉ rìu)
    resetStatues();
    poseAxe(type === 'axe' ? ease(v) : 0);
    const valid = (k) => CAM4_MOVABLE.includes(k);
    if (type === 'swap' && v > 0.5 && valid(variant.a) && valid(variant.b) && variant.a !== variant.b) {
      const A = statues[variant.a].group.position, B = statues[variant.b].group.position;
      const ax = A.x, az = A.z;
      A.x = B.x; A.z = B.z; B.x = ax; B.z = az;
    } else if (type === 'move' && v > 0.5 && valid(variant.a) && CAM4_SPOTS[variant.spot]) {
      const [sx, sz] = CAM4_SPOTS[variant.spot];
      statues[variant.a].group.position.set(sx, 0, sz);
    }
    // home của đầu Axe_Figure = quaternion ngay sau poseAxe của khung này (mục 12.3)
    if (axeHead.node === statues[0].head) axeHead.homeQ.copy(axeHead.node.quaternion);
    if (state?.stage === 'cam4turn') {
      const p = Math.max(0, Math.min(1, (state.stageT ?? 0) / CAM4_TURN));
      const k = ease(Math.min(1, p / 0.35)); // quay đầu trong ~35% đầu của pha
      // Chỉ phần đầu quay (Req 15.1): thân, tay, vật cầm, bệ, group giữ trạng thái sau resetStatues + biến thể.
      // smoothStatues trước để hướng đầu tính theo vị trí/yaw thế giới cuối cùng của khung này.
      smoothStatues();
      for (const h of turnHeads) {
        faceCamQuat(h.node, h.yawMax, _qT);
        h.node.quaternion.slerpQuaternions(h.homeQ, _qT, k);
      }
      // mặt sáp + Glowing_Eyes hiện dần cùng cú quay đầu (Req 16.4, 16.7); độ sáng chỉ theo k, không sin/ngẫu nhiên,
      // nên không nhấp nháy kể cả Reduced_Flash_Mode (Req 16.9). k ≥ 0,5 ẩn mặt tạc để không xuyên mask.
      for (const w of masks) {
        w.mask.visible = true; w.mat.opacity = k; w.mask.scale.setScalar(w.s0 * (0.7 + 0.3 * k));
        w.eyes[0].opacity = k; w.eyes[1].opacity = 0.35 * k;
        if (k >= 0.5) for (const f of w.face) f.visible = false;
      }
      if (horseGlow) {
        for (const d of horseGlow.meshes) d.visible = true;
        horseGlow.eyes[0].opacity = k; horseGlow.eyes[1].opacity = 0.35 * k;
      }
      if (k >= 0.5) {
        if (axeParts?.beard) axeParts.beard.visible = false; // mặt tạc (parts.face) ẩn qua masks[0].face
        if (horseParts?.reins) horseParts.reins.visible = false;
      }
      syncHeadBones();
      return p;
    }
    smoothStatues();
    syncHeadBones();
    return 0;
  }

  // Qua hậu kỳ CCTV (xám xanh) rồi vẽ lớp chữ lên trên. CAM 4 luôn vẽ cảnh 3D (lớp phủ đen của main.js che khi bị phá).
  const cctv = makeCctv(renderer, scene, camera, W, H);

  function render(v, t, active, state) {
    const turnP = applyState(v, state);
    camera.position.copy(camHome);
    const dbg4 = /dbgcam4=([-\d.,]+)/.exec(location.hash); // debug: #dbgcam4=x,y,z,tx,ty,tz đặt camera soi cận cảnh
    if (dbg4) { const n = dbg4[1].split(',').map(Number); camera.position.set(n[0], n[1], n[2]); camera.lookAt(n[3], n[4], n[5]); }
    if (turnP > 0.7) {
      // rung camera nhẹ cuối pha quay đầu (sắp bị phá)
      const s = 0.04 * ((turnP - 0.7) / 0.3);
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s;
    }
    for (let i = 0; i < dustN; i++) {
      dustPos[i * 3 + 1] -= 0.0025; dustPos[i * 3] += Math.sin(t * 0.7 + i) * 0.0012;
      if (dustPos[i * 3 + 1] < 0) dustPos[i * 3 + 1] = 6;
    }
    dustGeo.attributes.position.needsUpdate = true;
    spot.intensity = 140 * (0.94 + Math.sin(t * 13) * 0.04);
    // nhiễu che cú đổi chỗ của tượng: tối nhanh, giữ, sáng lại trong 0,26 s (Reduced_Flash: chỉ tối một nửa)
    const gu = (performance.now() - glitchAt) / 1000;
    const dark = gu >= 0 && gu < 0.26 ? Math.min(1, gu / 0.03, (0.26 - gu) / 0.08) * (roamReducedFlash ? 0.5 : 0.92) : 0;
    cctv.draw(true, dark);
    return dark; // độ tối khung, main.js truyền cho Main_Feed
  }
  return { ...cctv, ...view, scene, render, steps: () => statueSteps };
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

// ---- Painting_Woman trong Room (Req 14.2, 14.3) ----
// Chuyển canvas sang tông xám hơi xanh giống hình CCTV, giữ nguyên alpha.
function cctvGray(c) {
  const x = c.getContext('2d'), img = x.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    d[i] = l * 0.9; d[i + 1] = l; d[i + 2] = l * 0.94;
  }
  x.putImageData(img, 0, 0);
  return c;
}
// Người phụ nữ thời Victoria (bán thân) trên nền trong suốt; scream: mắt đen hốc, miệng há.
function paintingWomanCanvas(scream) {
  const W = 256, H = 384, c = mkCanvas(W, H), x = c.getContext('2d');
  const s = 1.5, cx = W / 2, cy = H * 0.3;
  const eyes = drawSitter(x, cx, cy, s, 'f', rng(907), true);
  if (scream) {
    x.fillStyle = '#050505';
    for (const e of eyes) { x.beginPath(); x.ellipse(e.x, e.y + 1, 7 * s, 6 * s, 0, 0, 7); x.fill(); }
    x.beginPath(); x.ellipse(cx, cy + 17 * s, 8 * s, 12 * s, 0, 0, 7); x.fill(); // miệng há
  } else paintEyes(x, eyes, 0);
  x.globalCompositeOperation = 'source-atop'; // nhiễu hạt chỉ trên hình người
  grain(x, W, H, 908, 1800, 0.16);
  x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(0, H * 0.75, W, H * 0.25); // tối dần phía dưới
  x.globalCompositeOperation = 'source-over';
  return cctvGray(c);
}
// Nền bức tranh (khoảng trống còn lại khi bà ta đã bước ra).
function paintingVoidCanvas() {
  const W = 128, H = 168, c = mkCanvas(W, H), x = c.getContext('2d');
  const g = x.createRadialGradient(W / 2, H * 0.4, 6, W / 2, H / 2, H * 0.7);
  g.addColorStop(0, '#5c5c58'); g.addColorStop(1, '#0c0c0b');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  stains(x, W, H, 909, 8, '0,0,0', 0.35);
  grain(x, W, H, 910, 900, 0.14);
  x.strokeStyle = 'rgba(0,0,0,0.6)'; x.lineWidth = 6; x.strokeRect(0, 0, W, H);
  return cctvGray(c);
}
// Khung tranh + người phụ nữ. animate(t, camera): pha 1 (0–1 s) hiện trong khung, pha 2 (1–2 s)
// bước ra khỏi khung, pha 3 (2–3 s) lao thẳng vào mặt người chơi.
function makePaintingWoman() {
  const group = new THREE.Group();
  const gild = new THREE.MeshStandardMaterial({ map: ctex(gildCanvas(), 1, 1), color: 0x6e6248, roughness: 0.5, metalness: 0.3 });
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.24, 0.06), gild));
  const voidMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.05), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(paintingVoidCanvas()), color: 0xa8a8a4, fog: false }));
  voidMesh.position.z = 0.032; group.add(voidMesh);
  group.visible = false;
  // 2026-12-03: bức tranh người phụ nữ mặt cháy (ảnh người dùng, 3:4) nằm trong khung này.
  // Ma bước ra thì tranh còn lại nền trống (voidTex).
  const voidMat = voidMesh.material, voidTex = voidMat.map;
  let artTex = null;
  new THREE.ImageLoader().load(import.meta.env.BASE_URL + 'assets/textures/guard_painting.jpg', (img) => {
    artTex = new THREE.Texture(img); artTex.colorSpace = THREE.SRGBColorSpace; artTex.anisotropy = 4; artTex.needsUpdate = true;
    resetArt();
  });
  // tranh treo cố định trên tường sau; sau cú hù bà ta "trở về" trong tranh
  function resetArt() {
    if (group.userData.home) group.position.copy(group.userData.home);
    voidMat.map = artTex ?? voidTex; voidMat.color.set(artTex ? 0xd8d0c8 : 0xa8a8a4); voidMat.needsUpdate = true;
  }
  group.visible = true;

  const calm = new THREE.CanvasTexture(paintingWomanCanvas(false)), scream = new THREE.CanvasTexture(paintingWomanCanvas(true));
  const figMat = new THREE.MeshBasicMaterial({ map: calm, transparent: true, alphaTest: 0.05, fog: false, side: THREE.DoubleSide });
  // 2026-12-03: fig là Group. Tấm 2D (figPlane) chỉ còn làm dự phòng khi ghostly_woman.glb chưa tải được.
  // Model 3D: người phụ nữ váy trắng dính máu, tay đã bẻ sẵn vươn về phía trước (Blender, ghost_arms.py).
  const fig = new THREE.Group();
  const figPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.2), figMat);
  figPlane.renderOrder = 10; fig.add(figPlane); fig.visible = false;
  const ghostMats = [];
  let ghost = null, ghostHead = null;
  // 5 mặt phẳng cắt: mặt tranh + 4 mép khung. Lúc chui ra, chỉ phần đã qua mặt tranh và nằm trong khung
  // mới hiện (tay không lòi ra ngoài khung). Ra hẳn rồi thì đẩy các mặt phẳng ra xa (giữ số lượng để không biên dịch lại shader).
  const clipPlanes = [0, 1, 2, 3, 4].map(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e4));
  tryLoadGlb(import.meta.env.BASE_URL + 'assets/props/ghostly_woman.glb').then((src) => {
    if (!src) return;
    const g = src.clone(true);
    const box = new THREE.Box3().setFromObject(g), size = box.getSize(new THREE.Vector3());
    const k = 1.0 / size.y; // cao 1 m; fig.scale = chiều cao thật (1,0 trong khung -> 1,6 m)
    g.scale.setScalar(k);
    // gốc của fig đặt ở mặt (90% chiều cao): lúc lao sát camera thì mặt nằm giữa khung hình
    g.position.set(-(box.min.x + size.x / 2) * k, -(box.min.y + size.y * 0.9) * k, -(box.min.z + size.z / 2) * k);
    g.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material.clone();
      m.transparent = true; m.fog = false; m.depthWrite = true; m.clippingPlanes = clipPlanes;
      if (m.map) { m.emissive = new THREE.Color(0x9a9a9a); m.emissiveMap = m.map; m.emissiveIntensity = 0.55; }
      o.material = m; o.renderOrder = 10; o.frustumCulled = false; ghostMats.push(m);
    });
    ghostHead = new THREE.Group(); ghostHead.add(g);
    ghost = ghostHead; fig.add(ghost); figPlane.visible = false;
  });

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const inFrame = new THREE.Vector3(), out = new THREE.Vector3(), near = new THREE.Vector3(), dir = new THREE.Vector3();
  const look = new THREE.Object3D(), qFace = new THREE.Quaternion();
  // Ma 3D, kiểu chuyển động của ma trong phim kinh dị: không bước chân, trôi lơ lửng, khựng giật như
  // thiếu khung hình (stop-motion), đứng im bất động một nhịp rồi mới lao tới.
  //   0,0–1,0 s: chỉ có bức tranh, rung nhẹ và chập chờn.
  //   1,0–1,45 s: bóc ra khỏi mặt tranh (dẹt -> đầy đặn), tranh còn lại nền trống.
  //   1,45–2,0 s: trôi xuống sàn, cao dần lên 1,6 m, trôi giật cục về phía người chơi.
  //   2,0–2,35 s: đứng im, đầu nghiêng.  2,35–3,0 s: lao giật cục vào mặt.
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const nrm = new THREE.Vector3(), side = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  function animateGhost(t, camera) {
    const inPic = t < 1.0;
    const want = inPic && artTex ? artTex : voidTex;
    if (voidMat.map !== want) { voidMat.map = want; voidMat.color.set(want === artTex ? 0xd8d0c8 : 0xa8a8a4); voidMat.needsUpdate = true; }
    group.position.copy(group.userData.home ??= group.position.clone());
    if (inPic) { // tranh rung, chập chờn sáng tối
      const j = clamp01((t - 0.4) / 0.6);
      group.position.x += (hash(Math.floor(t * 24)) - 0.5) * 0.012 * j;
      voidMat.color.setScalar(Math.sin(t * 43) > 0.8 - 0.5 * j ? 0.55 : 0.85);
      fig.visible = false; return;
    }
    fig.visible = true;
    nrm.set(0, 0, 1).applyQuaternion(group.quaternion); // hướng ra phòng
    side.set(1, 0, 0).applyQuaternion(group.quaternion);
    const home = group.userData.home;
    // A: mặt ma trong khung (thân cao 1 m vừa khung); B: lơ lửng trên sàn, cách tranh 1 m; C: sát mặt camera
    A.copy(home).addScaledVector(nrm, 0.06); A.y = home.y + 0.36;
    // B: trên đường từ tranh tới camera (40%), lệch vào giữa khung hình; lơ lửng 7 cm trên sàn
    B.copy(home).lerp(camera.position, 0.4).addScaledVector(side, 0.25); B.y = 0.9 * 1.6 + 0.07;
    camera.getWorldDirection(C); C.multiplyScalar(0.3).add(camera.position);
    let h = 1.0, sz = 1.0, pitch = 0, roll = 0.18;
    const step = (rate) => Math.floor(t * rate) / rate; // thời gian bị lượng tử hóa: chuyển động khựng giật
    const clip = t < 1.5;
    if (clip) {
      const up = C.set(0, 1, 0);
      const d0 = home.dot(nrm) + 0.03, ds = home.dot(side);
      clipPlanes[0].normal.copy(nrm); clipPlanes[0].constant = -d0; // trước mặt tranh
      clipPlanes[1].normal.copy(side); clipPlanes[1].constant = -ds + 0.4;
      clipPlanes[2].normal.copy(side).negate(); clipPlanes[2].constant = ds + 0.4;
      clipPlanes[3].normal.copy(up).negate(); clipPlanes[3].constant = home.y + 0.525;
      clipPlanes[4].normal.copy(up); clipPlanes[4].constant = -home.y + 0.525;
      camera.getWorldDirection(C); C.multiplyScalar(0.3).add(camera.position);
    } else for (const p of clipPlanes) { p.normal.set(0, 1, 0); p.constant = 1e4; }
    if (t < 1.5) {
      // chui ra xuyên mặt tranh: tay ra trước, rồi mặt, rồi thân; giật cục từng nhịp
      const e = clamp01((step(12) - 1.0) / 0.5);
      fig.position.copy(A).addScaledVector(nrm, lerp(-0.6, 0.3, ease(e)));
      pitch = 0.2 * (1 - e);
    } else if (t < 2.0) {
      const e = clamp01((step(9) - 1.5) / 0.5);
      h = lerp(1.0, 1.6, ease(e));
      fig.position.copy(A).addScaledVector(nrm, 0.3).lerp(B, ease(e));
      fig.position.y += Math.sin(t * 3) * 0.02; // lơ lửng
      if (hash(Math.floor(t * 9)) > 0.75) fig.position.addScaledVector(side, (hash(Math.floor(t * 9) + 7) - 0.5) * 0.08);
    } else if (t < 2.35) {
      h = 1.6; fig.position.copy(B);
      roll = 0.18 + (t > 2.2 ? 0.22 : 0); // đầu bẻ nghiêng đột ngột
    } else {
      const e = clamp01((step(14) - 2.35) / 0.65);
      h = 1.6; fig.position.lerpVectors(B, C, e * e);
      pitch = 0.28 * e; roll = 0.4 * (1 - e);
      fig.position.x += (hash(Math.floor(t * 14)) - 0.5) * 0.05 * e;
    }
    fig.scale.set(h, h, h * sz);
    // quay mặt (chỉ quanh trục đứng) về phía camera, rồi chúi người tới trước và nghiêng
    const yaw0 = Math.atan2(nrm.x, nrm.z);
    const yaw1 = Math.atan2(camera.position.x - fig.position.x, camera.position.z - fig.position.z);
    let dy = yaw1 - yaw0; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    fig.rotation.set(0, 0, 0); fig.rotation.order = 'YXZ';
    fig.rotation.y = yaw0 + dy * clamp01((t - 1.3) / 0.6);
    fig.rotation.x = pitch; fig.rotation.z = roll;
    ghost.rotation.set(0, 0, 0); ghost.position.set(0, 0, 0);
    const op = t < 1.5 ? (hash(Math.floor(t * 30)) > 0.25 ? 1 : 0.4) : 1;
    for (const gm of ghostMats) { gm.opacity = op; gm.transparent = op < 1; }
  }
  function animate(t, camera) {
    if (ghost) { animateGhost(t, camera); return; }
    const p1 = clamp01(t), p2 = clamp01(t - 1), p3 = clamp01(t - 2);
    // vị trí trong khung: lệch 4 cm về phía phòng (mặt tranh nhìn theo trục z cục bộ của group)
    inFrame.set(0, -0.04, 0.04).applyQuaternion(group.quaternion).add(group.position);
    out.copy(inFrame).add(dir.set(-0.3, -0.25, 0.55).applyQuaternion(group.quaternion)); // bước ra phía giữa phòng, hạ thấp
    camera.getWorldDirection(dir);
    near.copy(camera.position).addScaledVector(dir, 0.35); // sát mặt camera, giữa khung hình
    fig.position.lerpVectors(inFrame, out, ease(p2));
    if (p3 > 0) fig.position.lerp(near, p3 * p3);
    fig.scale.setScalar(lerp(0.82, 1.2, ease(p2)) + p3 * 0.5);
    // quay từ mặt phẳng tranh sang nhìn thẳng camera
    look.position.copy(fig.position); look.lookAt(camera.position); qFace.copy(look.quaternion);
    fig.quaternion.copy(group.quaternion).slerp(qFace, clamp01(p2 * 1.4));
    fig.rotateZ(Math.sin(t * 11) * 0.07 * p2 * (1 - p3)); // giật cục khi bước ra
    // pha 1: hiện dần, chập chờn; từ giữa pha 2: khuôn mặt gào thét
    const op = p2 > 0 ? 1 : clamp01(p1 * 2.5) * (Math.sin(t * 43) > 0.75 ? 0.55 : 1);
    figMat.opacity = op;
    const m = t >= 1.6 ? scream : calm;
    if (figMat.map !== m) { figMat.map = m; figMat.needsUpdate = true; }
    figMat.depthTest = p3 === 0; // lúc lao tới không bị đồ vật che
  }
  return { group, fig, animate, resetArt };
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
  // Nguyên tắc thiết kế horror chung (tham khảo, không chép tài sản cụ thể): màn hình CRT nên là nguồn
  // sáng quan trọng của phòng giám sát; tránh biến mọi nguồn sáng thành màu đỏ (giảm cảm giác báo động giả).
  // monitorGlow đặt đúng vị trí cột CRT thật (STACK_POS ở createCam5, cùng toạ độ (1.15,-1.8) ở đây) để
  // ánh xanh lạnh hắt lên mặt/tay người chơi đúng như lúc nhìn màn hình thật, thay vì đèn trần chung xa.
  scene.add(new THREE.AmbientLight(0x5c5654, 2.2));
  const monitorGlow = new THREE.PointLight(0x8fd8c8, 4.2, 3.2, 1.8); monitorGlow.position.set(1.1, 1.5, -1.5); scene.add(monitorGlow);
  const tube = new THREE.PointLight(0xaab8b0, 5, 8, 1.6); tube.position.set(0.2, 2.6, -0.6); scene.add(tube);
  { const fl = placeProp(scene, 'Fluorescent', { x: 0.83, y: 2.74, z: -0.6, s: 1.0, glow: 1.0 }); fl.rotation.z = Math.PI / 2; } // đèn huỳnh quang nằm ngang trên trần
  // Đèn đỏ giảm cường độ/bán kính (từ 3.5/5 và 4/5 xuống 2.2/3.5) — vẫn giữ cảnh báo đỏ có chủ đích
  // (đêm càng về sau càng đỏ hơn qua update()), nhưng không lấn hết màu xanh lạnh của màn hình khi ở mức nghỉ.
  const redA = new THREE.PointLight(0xff1010, 2.2, 3.5, 1.8); redA.position.set(-0.4, 2.45, -2.0); scene.add(redA);
  const redB = new THREE.PointLight(0xff1010, 2.5, 3.5, 1.8); redB.position.set(2.7, 2.4, -1.8); scene.add(redB);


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
  // Desk.glb (medieval_table_free, kích thước thật 0,995 × 0,825 × 2,395 m — chiều dài đi theo Z của model)
  // thay bộ 3 khối code trên khi nạp xong. Model nhỏ hơn mặt bàn code (4,6 m) nên chỉ phủ phần giữa bàn;
  // giữ bộ khối code làm diềm/chân bàn phía dưới hai bên, model thật nổi trên làm mặt bàn chính.
  const deskCode = [top, apron];
  loadProp('Desk').then((src) => { if (src) deskCode.forEach((o) => { o.visible = false; }); });
  placeProp(scene, 'Desk', { parent: desk, x: 0, y: 0, z: -0.1, ry: Math.PI / 2, s: 1, fit: [1.3, 0.8, 4.4] });

  // ---- Cột 3x2 màn hình CRT cũ, viền nâu đỏ, xoay nhẹ hướng về người ngồi ----
  const casing = new THREE.MeshStandardMaterial({ color: 0x2a1512, roughness: 0.55, emissive: 0x000000 });
  const backMat = new THREE.MeshStandardMaterial({ color: 0x120a09, roughness: 0.8 });
  const stack = new THREE.Group(); stack.position.set(1.15, 0, -1.8); stack.rotation.y = -0.38; scene.add(stack);
  const screens = [];
  const grid = [[-0.7, 1.12, 1], [0, 1.12, 2], [0.7, 1.12, 3], [-0.7, 1.7, 4], [0, 1.7, 5], [0.7, 1.7, 0]];
  for (const [x, y, cam] of grid) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.54, 0.16), casing);
    body.position.set(x, y, 0); stack.add(body); tag(body, 'console', 'Camera console', casing);
    const rear = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.4, 0.36), backMat); rear.position.set(x, y, -0.24); stack.add(rear);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.38, 0.02), backMat); bezel.position.set(x, y + 0.02, 0.085); stack.add(bezel);
    const map = cam === 0 ? new THREE.CanvasTexture(noiseCanvas) : feedTex[cam];
    const scrMat = new THREE.MeshBasicMaterial({ map });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.34), scrMat);
    scr.position.set(x, y + 0.02, 0.097); stack.add(scr); tag(scr, 'console', 'Camera console', scrMat);
    screens.push({ cam, mat: scrMat, mesh: scr });
  }

  // Retro_Tv.glb (máy tính cũ: màn hình CRT đặt trên thùng máy, đã bỏ bàn phím + chuột) xếp chồng 3x2 thay khung hộp.
  // Kính màn hình (Monitor_Glass) dùng chung vật liệu feed của khung cũ nên ảnh camera hiện đúng trên kính.
  const fallbackTv = stack.children.slice();
  loadProp('Retro_Tv').then((src) => {
    if (!src) return;
    fallbackTv.forEach((o) => { o.visible = false; const k = hitMeshes.indexOf(o); if (k >= 0) hitMeshes.splice(k, 1); });
    const TS = 1.15, COLX = [-0.55, 0, 0.55];
    let unitH = 0;
    grid.forEach(([, , cam], i) => {
      const g = src.clone(true);
      g.traverse((o) => {
        if (!o.isMesh) return;
        if (o.material?.name === 'Monitor_Glass') o.material = screens[i].mat;
        else o.material = o.material.clone();
        tag(o, 'console', 'Camera console', o.material);
      });
      const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3());
      g.position.set(-c.x, -b.min.y, -c.z);
      unitH = (b.max.y - b.min.y) * TS;
      const holder = new THREE.Group(); holder.rotation.y = -Math.PI / 2; holder.scale.setScalar(TS);
      holder.position.set(COLX[i % 3], 0.82 + (i >= 3 ? unitH : 0), 0);
      holder.add(g); stack.add(holder);
    });
  });

  // ---- Sổ trực mở, sổ đóng, đèn pin, chùm chìa khóa ----
  const nbMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(art.notebook_small), transparent: true, color: 0xaa9a8a });
  const nb = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.38), nbMat);
  nb.rotation.x = -Math.PI / 2; nb.rotation.z = 0.28; nb.position.set(-0.25, 0.83, -0.9); scene.add(nb); tag(nb, 'notebook', 'Shift logbook', nbMat);
  const bookMat = new THREE.MeshStandardMaterial({ color: 0x1b1613, roughness: 0.8 });
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.26), bookMat); book.position.set(-0.95, 0.85, -1.5); book.rotation.y = 0.25; scene.add(book);
  const book2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.14), new THREE.MeshStandardMaterial({ color: 0x7a6a50, roughness: 0.9 })); book2.position.set(-0.95, 0.88, -1.5); book2.rotation.y = 0.25; scene.add(book2);
  const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.35, metalness: 0.6 }));
  torch.rotation.z = Math.PI / 2; torch.rotation.y = -0.4; torch.position.set(0.55, 0.85, -0.85); scene.add(torch);
  loadProp('Flashlight').then((src) => { if (src) torch.visible = false; });
  placeProp(scene, 'Flashlight', { x: 0.55, y: 0.82, z: -0.85, ry: -0.4, s: 0.05, glow: 0.5 });
  const keyMat = new THREE.MeshStandardMaterial({ color: 0x8a7a50, roughness: 0.4, metalness: 0.8 });
  const keyStart = scene.children.length;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.005, 6, 14), keyMat); ring.rotation.x = Math.PI / 2; ring.position.set(0.95, 0.82, -0.8); scene.add(ring);
  for (let i = 0; i < 3; i++) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, 0.07), keyMat); k.position.set(0.95 + (i - 1) * 0.03, 0.82, -0.72); k.rotation.y = (i - 1) * 0.5; scene.add(k); }

  const keyCode = scene.children.slice(keyStart);
  loadProp('Keys').then((src) => { if (src) keyCode.forEach((o) => { o.visible = false; }); });
  placeProp(scene, 'Keys', { x: 0.95, y: 0.82, z: -0.75, ry: 0.3, s: 0.2, glow: 0.5 });

  // ---- Tranh chân dung tập thể (mặt bị bôi đen) trên tường trước, bên trái ----
  const frameMat = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(paintingFrameCanvas()), roughness: 0.6, emissive: 0x000000 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.42, 0.08), frameMat);
  frame.position.set(-1.0, 1.55, -2.14); frame.rotation.y = 0.12; scene.add(frame); tag(frame, 'painting', 'Group photo', frameMat);
  // Chân dung vẽ bằng code: bản dự phòng khi chưa có/không tải được ảnh Staff_Photo.
  const portraitTex = new THREE.CanvasTexture(portraitCanvas());
  const pMat = new THREE.MeshBasicMaterial({ map: portraitTex, color: 0xb0a8a0 });
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 1.18), pMat);
  pic.position.set(-1.0, 1.55, -2.098); pic.rotation.y = 0.12; scene.add(pic); tag(pic, 'painting', 'Group photo', pMat);
  // Staff_Photo (Req 25): main.js truyền chính Image dùng cho Zoom_Modal; texture cache theo version (4/5/'legacy').
  const staffPhotoTex = new Map();
  function setStaffPhoto(version, img) {
    let tx = null;
    if ((version === 4 || version === 5 || version === 'legacy') && img) {
      tx = staffPhotoTex.get(version);
      if (!tx || tx.image !== img) {
        tx?.dispose();
        tx = new THREE.Texture(img);
        tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; tx.needsUpdate = true;
        staffPhotoTex.set(version, tx);
      }
    }
    pMat.map = tx ?? portraitTex;
    pMat.color.set(tx ? 0xd0c8c0 : 0xb0a8a0);
    pMat.needsUpdate = true;
  }

  // Máy tính cũ và sách tải về đặt trên bàn
  placeProp(scene, 'BookWithBookStand', { x: -0.55, y: 0.82, z: -1.1, ry: 0.3, s: 1.5 });
  // HorrorKit V2.0: bộ đàm (cao ~0,22 m kể cả ăng-ten) trên bàn, ổ khóa treo ở tay nắm cửa sau lưng.
  placeProp(scene, 'Radio', { x: 1.45, y: 0.82, z: -1.15, ry: -0.5, s: 0.046, glow: 0.5 });
  placeProp(scene, 'Lock', { x: 0.38, y: 1.0, z: 2.62, ry: Math.PI, s: 0.09, glow: 0.4 });
  const glove = makeGlove(); glove.position.set(0.3, 0.87, -0.78); glove.rotation.y = 0.5; glove.scale.setScalar(1.25); scene.add(glove);
  loadProp('Glove').then((src) => { if (src) glove.visible = false; });
  placeProp(scene, 'Glove', { x: 0.3, y: 0.83, z: -0.78, ry: 0.5, s: 0.12, glow: 0.5 });
  // security_male.glb là người đứng nguyên khối, không tách riêng được bàn tay bằng mã,
  // nên bàn tay đeo găng trên bàn vẫn dùng bản dựng bằng code (makeGlove) như trước.

  // ---- Biển cảnh báo kim loại cũ, treo nghiêng ----
  const sMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(signCanvas()), color: 0xa09890 });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.44), sMat);
  sign.position.set(-2.25, 1.5, -2.12); sign.rotation.set(0, 0.35, 0.03); scene.add(sign); tag(sign, 'board', 'Notice board', sMat);

  // ---- Ghế bảo vệ ở tiền cảnh trái ----
  const chairMat = new THREE.MeshStandardMaterial({ color: 0x120e0e, roughness: 0.6 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 0.55), chairMat); seat.position.set(-1.55, 0.52, 0.25); scene.add(seat);
  const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.75, 0.1), chairMat); chairBack.position.set(-1.55, 0.95, 0.55); chairBack.rotation.x = -0.12; chairBack.rotation.y = 0.35; scene.add(chairBack);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8), chairMat); post.position.set(-1.55, 0.25, 0.25); scene.add(post);
  loadProp('Chair').then((src) => { if (src) { seat.visible = false; chairBack.visible = false; post.visible = false; } });
  placeProp(scene, 'Chair', { x: -1.55, z: 0.4, ry: Math.PI + 0.35, s: 1.5, glow: 0.3 });

  // ---- Phía sau lưng: cửa, kệ, ma-nơ-canh cao ----
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.1, 0.08), new THREE.MeshStandardMaterial({ color: 0x0a0808, roughness: 0.9 }));
  door.position.set(0, 1.05, 2.76); scene.add(door);
  // Pub_Doors.glb (cửa đôi gỗ Victoria, 1,21 × 1,91 m) thay khối hộp cửa.
  loadProp(VS + 'Pub_Doors').then((src) => { if (src) door.visible = false; });
  placeProp(scene, VS + 'Pub_Doors', { x: 0, y: 0, z: 2.7, ry: Math.PI, s: 1.1, glow: 0.3 });
  const exit = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.14), new THREE.MeshBasicMaterial({ color: 0x2a8a45 }));
  exit.position.set(0, 2.3, 2.71); exit.rotation.y = Math.PI; scene.add(exit);
  const shelfStart = scene.children.length;
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x1f160e, roughness: 0.8 });
  for (const y of [0.9, 1.5]) { const s = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.4), shelfMat); s.position.set(1.6, y, 2.55); scene.add(s); }
  const R = rng(5);
  for (let i = 0; i < 9; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.12 + R() * 0.08, 0.2 + R() * 0.12, 0.2), new THREE.MeshStandardMaterial({ color: new THREE.Color(0.2 + R() * 0.15, 0.15 + R() * 0.1, 0.1), roughness: 1 }));
    b.position.set(1.05 + i * 0.15, 0.93 + b.geometry.parameters.height / 2 + (i > 4 ? 0.6 : 0), 2.55); scene.add(b);
  }
  const shelfCode = scene.children.slice(shelfStart);
  loadProp('Bookshelf').then((src) => { if (src) shelfCode.forEach((o) => { o.visible = false; }); });
  placeProp(scene, 'Bookshelf', { x: 1.6, z: 2.55, ry: Math.PI, s: 1.0, glow: 0.4 });
  placeProp(scene, 'Clock', { x: 2.75, z: 2.5, ry: Math.PI, s: 1.0, glow: 0.4 });
  const tall = createMannequin({ tall: 1.35, tone: 0xb5b3aa, kind: 'gent' });
  tall.group.position.set(-0.7, 0, 2.3); tall.group.rotation.y = Math.PI; // quay lưng về phía người chơi
  poseMannequin(tall, { shL: [0.1, 0.1], elL: -0.3, shR: [0.05, -0.1], elR: -0.25, headY: 0.1 });
  swapToGlb(tall, 2.4);
  tall.group.visible = false; scene.add(tall.group);

  // ---- Painting_Woman → Door_Ghost: ma mở cửa phòng bảo vệ và lao vào (Req 14.2, 14.3) ----
  // Đặt group tại vị trí cửa (z=2.7) thay vì treo trên tường sau.
  // Khung tranh ẩn đi; ghost lao từ cửa thẳng vào camera.
  const pw = makePaintingWoman();
  // Ma đứng sau cửa (z=2.7), không phải trên tường; mặt khung tranh ẩn.
  pw.group.position.set(0, 1.6, 2.72); pw.group.rotation.y = Math.PI;
  pw.group.visible = false; // ẩn khung tranh — ghost là mesh riêng
  scene.add(pw.group);
  scene.add(pw.fig); // người phụ nữ là mesh riêng để bước ra khỏi khung và lao tới camera

  const raycaster = new THREE.Raycaster();
  let hoverId = null;

  // shake ∈ [0, 1]: Minh run sợ khi có ma trong phòng bảo vệ (rung nhanh, biên độ nhỏ, hơi nghiêng đầu)
  function look(yaw, pitch, turn, shake = 0) {
    camera.rotation.y = yaw + turn;
    camera.rotation.x = pitch;
    camera.rotation.z = 0;
    if (shake > 0.001) {
      const t = performance.now() / 1000;
      camera.rotation.y += (Math.sin(t * 47) + Math.sin(t * 31.7)) * 0.007 * shake;
      camera.rotation.x += (Math.sin(t * 53) + Math.cos(t * 37.3)) * 0.006 * shake;
      camera.rotation.z = Math.sin(t * 43) * 0.01 * shake;
    }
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
    monitorGlow.intensity = 4.2 * (0.92 + 0.08 * Math.sin(t * 1.4)); // CRT nhấp nháy rất nhẹ, như quét dòng thật
    const pulse = 0.55 + 0.45 * Math.sin(t * 2.6);
    // Hệ số giảm theo cùng tỉ lệ với mức khởi tạo mới (2.2/3.5 thay 3.5/4) để không bị đèn trần/đỏ lấn
    // ánh xanh lạnh của màn hình CRT khi ở mức nghỉ (nguyên tắc "avoid making every light red").
    redA.intensity = 2.2 * pulse; redB.intensity = 2.5 * (1.15 - pulse * 0.6);
    lampMat.color.setRGB(0.6 + pulse * 0.4, 0.1, 0.08);
    for (const s of screens) {
      const alert = s.cam && st.alerts?.has(s.cam) && Math.floor(t * 6) % 2 === 0;
      s.mat.color.setRGB(alert ? 1.6 : 0.9, alert ? 0.4 : 0.9, alert ? 0.4 : 0.9);
    }
    tall.group.visible = !!st.tall;
    if (st.tall) tall.group.position.y = Math.sin(t * 7) * 0.004;
  }
  // on=false: gỡ tranh khỏi Room (Req 14.5). on=true: hoạt cảnh theo t ∈ [0; 3] giây (Req 14.2).
  function showPainting(on, t = 0) {
    pw.group.visible = true; // khung tranh luôn treo trên tường sau
    pw.fig.visible = !!on;
    if (on) pw.animate(t, camera); else pw.resetArt();
  }
  return { scene, camera, hs, screens, look, pick, setHover, update, showPainting, setStaffPhoto, name: (id) => hs[id]?.name };
}







// ====================== Camera CCTV 3D dùng chung ======================
// Bộ dựng hình chung: render cảnh -> xám xanh kiểu camera an ninh -> lớp chữ (REC, giờ).
// CCTV_Filter (Req 21.9): nâng điểm đen nhẹ, khuếch đại 1,35 (cũ 1,5 làm bệt trắng từ 0,67), gamma 0,9.
// `dark` ∈ [0, 1]: làm tối khung (đèn cảnh tắt trong Approach_Step); lớp chữ REC/giờ không bị ảnh hưởng.
const CCTV_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const CCTV_FRAG = `uniform sampler2D t; uniform float dark; varying vec2 vUv;
  void main(){ vec3 c = texture2D(t, vUv).rgb; float g = dot(c, vec3(0.3, 0.59, 0.11));
    g = clamp((g - 0.04) * 1.35, 0.0, 1.0);
    g = pow(g, 0.9) * (1.0 - dark);
    gl_FragColor = vec4(g * 0.82, g, g * 0.86, 1.0); }`;

// Lõi CCTV không gắn cảnh: drawWith(scene, camera, active, dark). opts.samples = MSAA của rtRaw (chỉ WebGL2),
// opts.overlayW/H = kích thước canvas lớp chữ.
function makeCctvCore(renderer, W, H, { samples = 0, overlayW = 512, overlayH = 288 } = {}) {
  const webgl2 = !!renderer?.capabilities?.isWebGL2;
  const rtRaw = new THREE.WebGLRenderTarget(W, H, webgl2 && samples > 0 ? { samples } : {});
  const rtOut = new THREE.WebGLRenderTarget(W, H);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { t: { value: rtRaw.texture }, dark: { value: 0 } },
    vertexShader: CCTV_VERT,
    fragmentShader: CCTV_FRAG,
  }));
  const postScene = new THREE.Scene(); postScene.add(quad);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const overlayCanvas = mkCanvas(overlayW, overlayH);
  const overlayTex = new THREE.CanvasTexture(overlayCanvas);
  const overlayScene = new THREE.Scene();
  overlayScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: overlayTex, transparent: true, depthTest: false })));
  function drawWith(scene, camera, active, dark = 0) {
    quad.material.uniforms.dark.value = Math.max(0, Math.min(1, dark || 0));
    const prev = renderer.autoClear;
    renderer.setRenderTarget(rtRaw); renderer.clear();
    if (active && scene && camera) renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.setRenderTarget(rtOut); renderer.clear();
    renderer.render(postScene, ortho);
    renderer.render(overlayScene, ortho);
    renderer.setRenderTarget(null);
    renderer.autoClear = prev;
  }
  // Đổi độ phân giải/MSAA lúc chạy (chất lượng thích ứng). Chỉ tạo lại bộ đệm khi thật sự đổi.
  function setRes(w, h, s = samples) {
    if (rtRaw.width !== w || rtRaw.height !== h) { rtRaw.setSize(w, h); rtOut.setSize(w, h); }
    const ss = webgl2 ? s : 0;
    if (rtRaw.samples !== ss) { rtRaw.samples = ss; rtRaw.dispose(); }
  }
  return { texture: rtOut.texture, overlayCanvas, overlayTex, drawWith, setRes };
}

// Bộ CCTV gắn với một cảnh (ô nhỏ 384x216 mặc định). opts.samples mặc định 0.
function makeCctv(renderer, scene, camera, W = 384, H = 216, opts = {}) {
  const core = makeCctvCore(renderer, W, H, opts);
  const draw = (active, dark = 0) => core.drawWith(scene, camera, active, dark);
  return { texture: core.texture, overlayCanvas: core.overlayCanvas, overlayTex: core.overlayTex, draw };
}

// Main_Feed (Req 4.19, 21.6): một bộ CCTV dùng chung 1280x720, MSAA 4 (WebGL2), lớp chữ 1280x720.
// render(scene, camera, overlayCanvas, active = true, darkness = 0):
// - overlayCanvas: canvas lớp chữ đã vẽ; null/undefined hoặc chính `mainCctv.overlayCanvas` → dùng nguyên; canvas khác
//   (vd. noiseCanvas cho No_Signal_Feed) → được vẽ giãn vào overlay 1280x720 (xóa trước).
// - active: chỉ `false` (hoặc null) mới bỏ qua cảnh 3D (No_Signal_Feed); số (vd. Visibility, kể cả 0) vẫn vẽ cảnh.
// - darkness: độ tối khung của Approach_Step (giá trị trả về từ `cams3d[c].render(...)`).
export const MAIN_FEED_W = 1280, MAIN_FEED_H = 720;
export function makeMainCctv(renderer) {
  const core = makeCctvCore(renderer, MAIN_FEED_W, MAIN_FEED_H, { samples: 2, overlayW: MAIN_FEED_W, overlayH: MAIN_FEED_H });
  const own = core.overlayCanvas, octx = own.getContext('2d');
  function render(scene, camera, overlayCanvas, active = true, darkness = 0) {
    if (overlayCanvas && overlayCanvas !== own) {
      octx.clearRect(0, 0, MAIN_FEED_W, MAIN_FEED_H);
      octx.imageSmoothingEnabled = false;
      octx.drawImage(overlayCanvas, 0, 0, MAIN_FEED_W, MAIN_FEED_H);
    }
    core.overlayTex.needsUpdate = true;
    core.drawWith(scene, camera, active !== false && active !== null, darkness);
  }
  // scale 0..1 so với 1280x720; samples = MSAA. Lớp chữ vẫn 1280x720 nên chữ luôn rõ.
  function setQuality(scale, samples) { core.setRes(Math.round(MAIN_FEED_W * scale), Math.round(MAIN_FEED_H * scale), samples); }
  return { texture: core.texture, overlayCanvas: own, overlayTex: core.overlayTex, width: MAIN_FEED_W, height: MAIN_FEED_H, render, setQuality };
}

// Xoay/zoom camera (Req 4.11–4.18). Gọi ngay sau camera.lookAt: lưu fov0 và homeQuat.
// setView(zoom, panDeg): fov = zoomFov(fov0, zoom); quaternion = qYaw(-panDeg) * homeQuat (quay quanh trục Y thế
// giới, nhân bên trái để không nghiêng chân trời; panDeg dương = xoay sang phải). resetView(): về fov0, homeQuat.
const WORLD_Y = new THREE.Vector3(0, 1, 0);
function makeView(camera) {
  const fov0 = camera.fov, homeQuat = camera.quaternion.clone(), qYaw = new THREE.Quaternion();
  function setView(zoom = 1, panDeg = 0) {
    camera.fov = zoomFov(fov0, zoom);
    qYaw.setFromAxisAngle(WORLD_Y, -rad(panDeg || 0));
    camera.quaternion.multiplyQuaternions(qYaw, homeQuat);
    camera.updateProjectionMatrix();
  }
  function resetView() {
    camera.fov = fov0;
    camera.quaternion.copy(homeQuat);
    camera.updateProjectionMatrix();
  }
  return { camera, fov0, setView, resetView };
}

const texAniso = (renderer) => Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 4);

let statueModel = null; // 1 model GLB dùng chung cho các tượng
function getStatueModel() {
  statueModel ??= tryLoadGlb(import.meta.env.BASE_URL + 'assets/chars/c06.glb');
  return statueModel;
}
function swapToGlb(m, height) {
  getStatueModel().then((src) => {
    if (!src) return;
    const g = src.clone(true);
    const box = new THREE.Box3().setFromObject(g);
    const s = height / Math.max(0.01, box.max.y - box.min.y);
    // Mesh trong GLB lệch tâm xa gốc (x≈-3,75, z≈3): phải đưa cả x/z về gốc, không thì tượng nằm ngoài tường.
    g.scale.setScalar(s);
    g.position.set(-(box.min.x + box.max.x) / 2 * s, -box.min.y * s, -(box.min.z + box.max.z) / 2 * s);
    m.group.children.slice().forEach((c) => c.removeFromParent());
    m.group.add(g);
  });
}

// Roaming_Scare (Req 15.11–15.14, 15.27, 16.1): Wax_Figure người lớn, toàn thân, mặt 'ghost', ẩn sẵn tại `spot` [x, z]
// nhìn chằm chằm vào camera. update(roam) với roam = feedState(cam).roam (null → ẩn), trả { dark } ∈ [0, 1] để
// makeCctv làm tối khung:
// - Approach_Phase (`approach` != null): 4 Approach_Step tại ROAM_STEPS; mỗi bước đèn tắt ROAM_BLACKOUT giây, tượng
//   nhảy (giữa lúc tối) tới tỉ lệ k/4 của đường từ điểm xa tới điểm mặt cách ống kính ROAM_NEAR. Bước cuối sáng lại
//   ở 1,82 giây < ROAM_APPROACH. Rời camera → approach = null → về điểm xa.
// - Lunge_Hit (`lunging` ∈ [0, LUNGE_HIT]): ease-in từ điểm bước cuối tới cách ống kính ROAM_LUNGE_GAP.
// - Lunge_Hold (`lunging` ∈ [LUNGE_HIT, 1.0)): plane mặt Wax_Face_Style gắn trước ống kính phủ 100% khung, rung.
// Reduced_Flash_Mode (setRoamReducedFlash): dark ≤ 0,5; 4 bước cách nhau 0,45 giây → ≤ 3 lần tắt/sáng trong 1 giây.
const ROAM_LUNGE_GAP = 0.15, ROAM_NEAR = 1.2;
const _roamR = new THREE.Vector3(), _roamU = new THREE.Vector3();
const ROAM_STEPS = [0.35, 0.8, 1.25, 1.7], ROAM_BLACKOUT = 0.12;
let roamReducedFlash = false;
export function setRoamReducedFlash(on) { roamReducedFlash = !!on; }

// Độ tối của khung trong Approach_Phase: xung ngắn tại mỗi Approach_Step (tắt nhanh, giữ, sáng lại).
function roamDark(approach) {
  for (const s of ROAM_STEPS) {
    const u = approach - s;
    if (u >= 0 && u < ROAM_BLACKOUT) {
      const d = Math.min(1, u / 0.02, (ROAM_BLACKOUT - u) / 0.03);
      return roamReducedFlash ? 0.5 * d : d;
    }
  }
  return 0;
}
// Số Approach_Step đã nhảy vị trí (tượng dịch chỗ ở giữa lúc đèn tắt).
export const roamStepsDone = (approach) => ROAM_STEPS.filter((s) => approach >= s + ROAM_BLACKOUT / 2).length;

// Canvas 16:9 cho Lunge_Hold: mặt 'cracked' (da nứt, mắt trắng dã, miệng há răng) phóng to chiếm gần hết chiều
// cao khung, tóc đen dài phủ hai bên trên nền đen đặc. Mặt vẽ ở 512×640 (gấp đôi 256×320, Req 21.7). Cache theo seed.
const ROAM_HOLD_W = 1024, ROAM_HOLD_H = 576;
const roamHoldCache = new Map();
function roamHoldTexture(seed, renderer) {
  let t = roamHoldCache.get(seed);
  if (!t) {
    const face = mkCanvas(512, 640), fx = face.getContext('2d');
    fx.scale(2, 2); drawWaxFace(fx, seed, false); // cùng nét vẽ với waxFaceCanvas(seed, 'cracked'), độ phân giải ×2
    const c = mkCanvas(ROAM_HOLD_W, ROAM_HOLD_H), x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, ROAM_HOLD_W, ROAM_HOLD_H);
    // tỉ lệ như bản 576×324 cũ (mặt 256×320 ×1,35, lệch -50) quy đổi sang canvas 1024×576
    const k = ROAM_HOLD_W / 576, w = 256 * 1.35 * k, h = 320 * 1.35 * k;
    x.drawImage(face, (ROAM_HOLD_W - w) / 2, -50 * k, w, h);
    t = new THREE.CanvasTexture(c);
    t.anisotropy = texAniso(renderer);
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    roamHoldCache.set(seed, t);
  }
  return t;
}

// Quái tải về cho Roaming_Scare (props/<glb>.glb). def: { glb, scale, yaw, face:[x,y,z] (tâm mặt, theo group), depth, patrol? }.
// Chưa nạp xong thì không hiện gì (opacity 0 cho tới khi có model). play(clip, t) đặt dáng tất định theo giây t.
function makeMonsterFigure(def) {
  const outer = new THREE.Group();
  const head = new THREE.Object3D(); head.position.set(def.face[0], def.face[1] - 0.09, def.face[2]); outer.add(head);
  const mats = new Set(); let mixer = null, cur = null, disposed = false, curOpacity = 1; const actions = {};
  const apply = () => { outer.visible = curOpacity > 0.01 && (mats.size > 0); mats.forEach((m) => { m.opacity = curOpacity; }); };
  tryLoadGlb(import.meta.env.BASE_URL + 'assets/' + (def.dir || 'props') + '/' + def.glb + '.glb').then((src) => {
    if (!src || disposed) return;
    const g = cloneSkinned(src);
    g.scale.setScalar(def.scale);
    const pivot = new THREE.Group(); pivot.rotation.y = def.yaw || 0; pivot.add(g); outer.add(pivot);
    g.traverse((o) => {
      if (o.isSkinnedMesh) o.frustumCulled = false;
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      o.material = o.material.clone(); o.material.transparent = true;
      if (o.material.map && !o.material.isMeshStandardMaterial && !o.material.isMeshPhongMaterial) {
        const old = o.material; o.material = new THREE.MeshStandardMaterial({ map: old.map, roughness: 1, metalness: 0, transparent: true, side: old.side });
      }
      if (o.material.map) { o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = def.glow ?? 0.5; }
      mats.add(o.material);
    });
    if (src.animations?.length) { mixer = new THREE.AnimationMixer(g); for (const c of src.animations) actions[c.name] = mixer.clipAction(c); }
    apply();
  });
  outer.visible = false;
  return {
    group: outer, head,
    setOpacity(v) { curOpacity = Math.max(0, Math.min(1, v)); apply(); },
    dispose() { disposed = true; },
    play(name, t) {
      const a = actions[name]; if (!mixer || !a) return;
      if (cur !== a) { mixer.stopAllAction(); a.play(); cur = a; }
      a.time = ((t % a.getClip().duration) + a.getClip().duration) % a.getClip().duration; mixer.update(0);
    },
  };
}
// Ba loại quái cho Roaming_Scare theo camera (CAM 5 vẫn dùng tượng sáp rig).
// The Rake (CAM 1, sân): đi tuần trong sân, bị nhìn thì chạy tới rồi nhảy vào ống kính. Mandela trái/phải: CAM 2 / CAM 3.
const ROAM_MONSTERS = {
  rake: { glb: 'Rake', scale: 2.8, yaw: 0, face: [0, 1.4, 0.9], depth: 0.25, glow: 0.7, patrol: [1.4, 1.2] },
  mandelaL: { glb: 'Mandela_L', dir: 'rigged', scale: 1, yaw: 0, face: [0, 1.62, 0.12], depth: 0.14, glow: 0.6 },
  mandelaR: { glb: 'Mandela_R', dir: 'rigged', scale: 1, yaw: 0, face: [0, 1.62, 0.14], depth: 0.16, glow: 0.6 },
};

function makeRoamFigure(scene, camera, spot, seed, renderer, monster = null) {
  const mon = monster ? ROAM_MONSTERS[monster] : null;
  const fig = mon ? makeMonsterFigure(mon) : createWaxFigure({ age: 'adult', sex: seed % 2 ? 'f' : 'm', form: 'full', seed, faceKind: 'ghost', rigged: true });
  const g = fig.group;
  // tâm mặt trong hệ tọa độ của group (group đang ở gốc, chưa xoay)
  g.updateMatrixWorld(true);
  const faceLocal = fig.head.localToWorld(new THREE.Vector3(0, 0.09, 0));
  const FACE_DEPTH = mon ? mon.depth : 0.126 * 0.92; // bán kính mặt theo trục z (fit.scale.z)
  g.position.set(spot[0], 0, spot[1]);
  g.rotation.y = Math.atan2(camera.position.x - spot[0], camera.position.z - spot[1]);
  g.updateMatrixWorld(true);
  const restQuat = g.quaternion.clone();
  const restFace = faceLocal.clone().applyQuaternion(restQuat).add(g.position);
  // tư thế cuối: +z của tượng hướng ngược hướng nhìn của camera, mặt cách ống kính ROAM_LUNGE_GAP
  const camDir = new THREE.Vector3(); camera.getWorldDirection(camDir);
  const hitQuat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), camDir, camera.up));
  const hitFace = camera.position.clone().addScaledVector(camDir, ROAM_LUNGE_GAP + FACE_DEPTH);
  // điểm mặt của Approach_Step cuối: trên đường thẳng ống kính → mặt ở điểm xa, cách ống kính ROAM_NEAR
  // (mặt giữ nguyên chỗ trên khung hình và to dần qua từng bước).
  const nearFace = camera.position.clone().add(restFace.clone().sub(camera.position).setLength(ROAM_NEAR));
  const stepQuat = (k) => new THREE.Quaternion().slerpQuaternions(restQuat, hitQuat, (k / 4) ** 2 * 0.85);
  // Camera đặt cao: các bước đầu tượng bước trên sàn (giữ độ cao mặt), càng gần càng bị "nhấc" lên đường ngắm,
  // bước cuối nằm đúng trên đường ngắm cách ống kính ROAM_NEAR (thân lúc đó đã ra ngoài khung).
  const STEP_FACE = [0, 1, 2, 3, 4].map((k) => {
    const onRay = restFace.clone().lerp(nearFace, k / 4);
    const grounded = onRay.clone().setY(restFace.y);
    return grounded.lerp(onRay, (k / 4) ** 3);
  });
  const STEP_QUAT = [0, 1, 2, 3, 4].map(stepQuat);

  // Lunge_Hold: plane mặt là con của camera, đặt ngay sau near plane tại (0, 0, -HOLD_DIST), nên xoay cùng camera ở
  // mọi Pan_Angle (Req 4.18). Kích thước tính một lần từ fov lúc tạo (= fov0): zoom 2 có fov nhỏ hơn nên vẫn phủ kín.
  const HOLD_DIST = Math.max(camera.near * 1.2, 0.12);
  const frameH = 2 * HOLD_DIST * Math.tan(rad(camera.fov / 2)), frameW = frameH * camera.aspect;
  // rộng hơn khung 5%; biên độ rung bên dưới giữ trong phần dư này để không lộ mép
  const planeW = frameW * 1.05, planeH = Math.max(planeW * (ROAM_HOLD_H / ROAM_HOLD_W), frameH * 1.05);
  const holdMat = new THREE.MeshBasicMaterial({ map: roamHoldTexture(seed, renderer), color: 0xdedede, fog: false, transparent: true, depthTest: false, depthWrite: false });
  const hold = new THREE.Mesh(new THREE.PlaneGeometry(planeW, planeH), holdMat);
  hold.renderOrder = 999; hold.frustumCulled = false; hold.visible = false;
  camera.add(hold);
  scene.add(camera); // con của camera chỉ được vẽ khi camera nằm trong scene graph

  fig.setOpacity(0);
  scene.add(g);
  const q = new THREE.Quaternion(), face = new THREE.Vector3();
  const place = (f, qq) => { g.quaternion.copy(qq); g.position.copy(f).sub(faceLocal.clone().applyQuaternion(qq)); };
  const OUT = { dark: 0 };
  // The Rake: đi tuần (đường số 8 quanh `spot`, clip walk); bị nhìn thì chạy mượt tới camera (standing_run), rồi nhảy vào
  // ống kính (Lunge_Hit, vòng cung) và bám sát ống kính trong Lunge_Hold. Không cần tối/nhảy cóc như các Roaming_Scare khác.
  const patrolQ = new THREE.Quaternion(), qa = new THREE.Quaternion(), pf = new THREE.Vector3(), nearGround = new THREE.Vector3();
  const _yq = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
  const smooth01 = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
  function rakeUpdate(roam) {
    const now = performance.now() / 1000, [px, pz] = mon.patrol;
    const ox = Math.sin(now * 0.35) * px, oz = Math.sin(now * 0.7) * pz;
    const dx = Math.cos(now * 0.35) * 0.35 * px, dz = Math.cos(now * 0.7) * 0.7 * pz;
    patrolQ.setFromAxisAngle(_up, Math.atan2(dx, dz));
    pf.set(restFace.x + ox, restFace.y, restFace.z + oz);
    if (roam.lunging == null) {
      const k = roam.approach == null ? 0 : smooth01((roam.approach - 0.9) / (ROAM_APPROACH - 0.9)); // 0,9 giây đầu: còn đi tuần, rồi mới chạy
      if (k <= 0) { place(pf, patrolQ); fig.play('walk', now); return OUT; }
      // chạy: từ điểm đi tuần tới điểm mặt cách ống kính ROAM_NEAR (cùng đích với Approach_Step cuối)
      const onRay = pf.clone().lerp(nearFace, k);
      nearGround.copy(onRay).setY(restFace.y);
      face.copy(nearGround).lerp(onRay, k * k * k);
      q.slerpQuaternions(patrolQ, hitQuat, k * k * 0.85);
      place(face, q); fig.play('standing_run', now * 1.3); return OUT;
    }
    const L = roam.lunging;
    if (L < LUNGE_HIT) {
      const u = Math.max(0, L / LUNGE_HIT), k = u * u * u;
      qa.slerpQuaternions(patrolQ, hitQuat, 0.85);
      q.slerpQuaternions(qa, hitQuat, Math.min(1, u * 1.6));
      face.lerpVectors(nearFace, hitFace, k); face.y += Math.sin(u * Math.PI) * 0.35; // nhảy vòng cung
      place(face, q); fig.play('standing_run', now * 1.3); return OUT;
    }
    const tj = L * 60, cr = _roamR.setFromMatrixColumn(camera.matrixWorld, 0), cu = _roamU.setFromMatrixColumn(camera.matrixWorld, 1);
    face.copy(hitFace).addScaledVector(cr, Math.sin(tj * 1.7) * 0.012).addScaledVector(cu, Math.cos(tj * 2.3) * 0.01);
    place(face, hitQuat); fig.play('standing_run', now * 2);
    return OUT;
  }
  return function update(roam) {
    OUT.dark = 0;
    hold.visible = false;
    if (!roam) { fig.setOpacity(0); return OUT; }
    fig.setOpacity(1);
    if (mon?.patrol) return rakeUpdate(roam);
    if (roam.lunging == null) {
      // đứng xa (approach null) hoặc ở Approach_Step gần nhất đã nhảy
      const a = roam.approach;
      const k = a == null ? 0 : roamStepsDone(a);
      place(STEP_FACE[k], STEP_QUAT[k]);
      if (mon) fig.play(a == null ? 'Idle' : 'Walk', performance.now() / 1000);
      if (a != null) OUT.dark = roamDark(a);
      return OUT;
    }
    const L = roam.lunging;
    if (L < LUNGE_HIT) {
      // Lunge_Hit: ease-in bậc 3, chậm lúc đầu rồi lao cực nhanh vào ống kính
      const u = Math.max(0, L / LUNGE_HIT), k = u * u * u;
      q.slerpQuaternions(STEP_QUAT[4], hitQuat, Math.min(1, u * 1.6));
      face.lerpVectors(STEP_FACE[4], hitFace, k);
      place(face, q);
      if (mon) fig.play('Lunge', L);
      return OUT;
    }
    // Lunge_Hold: mặt phủ kín khung, rung nhẹ, phóng to chậm (thân 3D ẩn, plane đã che toàn bộ)
    if (mon) { // quái tải về: giữ chính model sát ống kính, rung mạnh, không dùng plane mặt sáp
      const tj = L * 60, cr = _roamR.setFromMatrixColumn(camera.matrixWorld, 0), cu = _roamU.setFromMatrixColumn(camera.matrixWorld, 1);
      face.copy(hitFace).addScaledVector(cr, Math.sin(tj * 1.7) * 0.012).addScaledVector(cu, Math.cos(tj * 2.3) * 0.01);
      place(face, hitQuat);
      fig.play('Lunge', LUNGE_HIT + (L - LUNGE_HIT) * 0.5);
      return OUT;
    }
    fig.setOpacity(0);
    const h = Math.min(1, (L - LUNGE_HIT) / LUNGE_HOLD);
    const tt = L * 60;
    // rung trong hệ tọa độ camera: ≤ 1,6% ngang, ≤ 1,2% dọc, nghiêng ≤ 0,01 rad → nằm trong phần dư 2,5% mỗi mép
    const jx = (Math.sin(tt * 1.7) + Math.sin(tt * 3.1)) * 0.008 * planeW;
    const jy = (Math.cos(tt * 2.3) + Math.sin(tt * 1.3)) * 0.006 * planeH;
    hold.position.set(jx, jy, -HOLD_DIST); // mắt ở nửa trên khung, miệng ở nửa dưới
    hold.rotation.set(0, 0, Math.sin(tt * 2.7) * 0.01);
    hold.scale.setScalar(1 + 0.08 * h);
    hold.visible = true;
    return OUT;
  };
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

// ====================== CAM 1: sân trước bảo tàng (Req 9, ảnh tham chiếu CCTV "CAM 01 - OUTDOOR") ======================
// Camera góc cao ở góc trước-trái sân, nhìn chéo về mặt tiền tân cổ điển (z = -10). Lối đi giữa hai hàng rào cây
// (x ≈ -1,4 và x ≈ 6,4) dẫn tới bậc thang ở nửa phải khung hình; hàng rào sắt + cây lớn ở nửa trái.

// Sàn đá lát (phiến chữ nhật so le, mạch vữa tối) – dùng với roughness thấp để trông ướt.
function pavingCanvas() {
  const c = mkCanvas(512, 512), x = c.getContext('2d'), r = rng(91);
  x.fillStyle = '#141514'; x.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 8; row++) {
    const off = row % 2 ? 48 : 0;
    for (let col = -1; col < 6; col++) {
      const v = 46 + r() * 26;
      x.fillStyle = `rgb(${v},${v},${v - 2})`;
      x.fillRect(col * 96 + off + 2, row * 64 + 2, 92, 60);
    }
  }
  stains(x, 512, 512, 92, 24, '0,0,0', 0.35);
  grain(x, 512, 512, 93, 3000, 0.12);
  return c;
}
// Băng rôn dọc treo giữa cột.
function museumBannerCanvas() {
  const c = mkCanvas(128, 512), x = c.getContext('2d');
  x.fillStyle = '#3a3836'; x.fillRect(0, 0, 128, 512);
  x.strokeStyle = '#d8d4c8'; x.lineWidth = 4; x.strokeRect(8, 8, 112, 496);
  x.fillStyle = '#eeeae0'; x.textAlign = 'center'; x.font = 'bold 22px Georgia, serif';
  x.save(); x.translate(64, 256); x.rotate(Math.PI / 2);
  x.fillText('NATIONAL', -100, -6); x.fillText('MUSEUM', 100, -6);
  x.font = '14px Georgia, serif'; x.fillText('— EST. 1887 —', 0, 22);
  x.restore();
  grain(x, 128, 512, 94, 800, 0.15);
  return c;
}

// 8 bụi cây / đoạn hàng rào cây cố định: [x, z, scale, chân (y gốc)]. 0–5: hàng rào cây hai bên lối đi,
// 6–7: bụi trong bồn đá vuông cạnh bậc thang. Đã kiểm tra chiếu vào khung hình (|ndc| < 0,9) và không bị che hết.
export const CAM1_BUSH_SPOTS = [
  [-1.4, 1.5, 1.0, 0], [-1.4, -1.6, 1.0, 0], [-1.4, -4.4, 0.95, 0],
  [6.4, 1.8, 1.0, 0], [6.4, -1.4, 1.0, 0], [6.4, -4.4, 0.95, 0],
  [0.6, -6.8, 0.8, 0.6], [10.5, -6.6, 0.8, 0.6],
];
const CAM1_PATH_X = 2.5; // tâm lối đi: cánh tay thò ra hướng về đây

// Vết nứt kính Cam1_Smash: tâm va chạm lệch phải-giữa, tia nứt gấp khúc + vòng nứt, nền trong suốt. Tất định (rng).
function cam1CrackCanvas() {
  const W = 1024, H = 576, c = mkCanvas(W, H), x = c.getContext('2d'), r = rng(1701);
  const cx = W * 0.54, cy = H * 0.47;
  x.lineCap = 'round'; x.lineJoin = 'round';
  const rays = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + (r() - 0.5) * 0.3, len = 380 + r() * 520;
    const pts = [[cx, cy]]; let px = cx, py = cy, aa = a;
    for (let d = 0; d < len; d += 30 + r() * 40) { aa += (r() - 0.5) * 0.35; px += Math.cos(aa) * 40; py += Math.sin(aa) * 40; pts.push([px, py]); }
    rays.push(pts);
  }
  for (const [w, col] of [[5, 'rgba(0,0,0,0.75)'], [1.6, 'rgba(255,255,255,0.9)']]) {
    x.strokeStyle = col; x.lineWidth = w;
    for (const pts of rays) { x.beginPath(); pts.forEach(([px, py], k) => (k ? x.lineTo(px, py) : x.moveTo(px, py))); x.stroke(); }
    for (const rr of [40, 95, 170]) {
      x.beginPath();
      for (let k = 0; k <= 16; k++) { const a = (k / 16) * Math.PI * 2, q = rr * (0.8 + r() * 0.4); k ? x.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q) : x.moveTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); }
      x.stroke();
    }
  }
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, 70); // điểm vỡ đục
  g.addColorStop(0, 'rgba(235,235,235,0.85)'); g.addColorStop(1, 'rgba(235,235,235,0)');
  x.fillStyle = g; x.fillRect(cx - 70, cy - 70, 140, 140);
  return c;
}
// Nhiễu tĩnh cho cuối Cam1_Smash (pixel xám ngẫu nhiên, đục). Dịch offset theo smashT để nhiễu "chạy".
function cam1NoiseCanvas() {
  const W = 128, H = 72, c = mkCanvas(W, H), x = c.getContext('2d'), r = rng(77), img = x.createImageData(W, H);
  for (let i = 0; i < W * H; i++) { const g = 30 + r() * 200; img.data.set([g, g, g, 255], i * 4); }
  x.putImageData(img, 0, 0);
  return c;
}

export function createCam1(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07090b);
  scene.fog = new THREE.Fog(0x07090b, 14, 44.8); // +40% (Req 21.9)
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 60);
  camera.position.set(-6.5, 5.2, 5.5);
  camera.lookAt(2.5, 1.8, -6);
  const view = makeView(camera);

  // geometry dùng chung
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const ball = new THREE.SphereGeometry(1, 12, 9);
  const box = (mat, w, h, d, x, y, z) => { const m = new THREE.Mesh(unitBox, mat); m.scale.set(w, h, d); m.position.set(x, y, z); scene.add(m); return m; };

  const stone = new THREE.MeshStandardMaterial({ color: 0xd6d3ca, roughness: 0.75 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x8e8b84, roughness: 0.85 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.45, metalness: 0.7 });

  // ---- sàn đá ướt phản chiếu + vũng nước ----
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(44, 40), new THREE.MeshStandardMaterial({
    map: ctex(pavingCanvas(), 11, 10), color: 0x9a9a98, roughness: 0.15, metalness: 0.2,
  }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(2, 0, -4); scene.add(ground);
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x0b0d0f, roughness: 0.03, metalness: 0.6, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2 });
  const disc = new THREE.CircleGeometry(1, 24);
  [[1.6, 0.6, 1.3, 0.6, 0.3], [3.8, -3.2, 0.9, 0.45, -0.4], [0.4, -2.6, 0.7, 0.35, 0.9], [4.6, 2.8, 1.1, 0.5, 0.1]].forEach(([x, z, sx, sz, ry]) => {
    const p = new THREE.Mesh(disc, puddleMat); p.rotation.set(-Math.PI / 2, 0, ry); p.scale.set(sx, sz, 1); p.position.set(x, 0.006, z); scene.add(p);
  });

  // ---- mặt tiền bảo tàng tân cổ điển ----
  const facadeStart = scene.children.length;
  box(stoneDark, 18, 8.2, 6, 4, 4.1, -13); // khối nhà chính
  box(stone, 18.2, 0.5, 6.2, 4, 8.25, -13); // gờ mái
  const winMat = new THREE.MeshBasicMaterial({ color: 0x2c2e2c });
  const winGeo = new THREE.PlaneGeometry(0.9, 1.7);
  for (const wx of [-3.6, -1.8, 0]) for (const wy of [2.4, 5.4]) { const w = new THREE.Mesh(winGeo, winMat); w.position.set(wx, wy, -9.98); scene.add(w); }
  box(stone, 10.4, 0.9, 2.4, 6, 0.45, -9.4); // bệ (stylobate)
  // 8 cột trụ trắng: thân + chân + đầu cột
  const colGeo = new THREE.CylinderGeometry(0.27, 0.32, 5.3, 14);
  for (let i = 0; i < 8; i++) {
    const cx = 1.8 + i * 1.2;
    const c = new THREE.Mesh(colGeo, stone); c.position.set(cx, 0.9 + 2.65 + 0.15, -9.2); scene.add(c);
    box(stone, 0.78, 0.3, 0.78, cx, 1.05, -9.2);
    box(stone, 0.8, 0.28, 0.8, cx, 6.2, -9.2);
  }
  box(stone, 9.8, 0.75, 1.4, 6, 6.7, -9.4); // đầu tường (entablature)
  // trán tường tam giác
  const ped = new THREE.Shape(); ped.moveTo(-5, 0); ped.lineTo(5, 0); ped.lineTo(0, 1.9); ped.closePath();
  const pediment = new THREE.Mesh(new THREE.ExtrudeGeometry(ped, { depth: 1.3, bevelEnabled: false }), stone);
  pediment.position.set(6, 7.07, -10.05); scene.add(pediment);
  const tymp = new THREE.Shape(); tymp.moveTo(-4.2, 0); tymp.lineTo(4.2, 0); tymp.lineTo(0, 1.45); tymp.closePath();
  const tympanum = new THREE.Mesh(new THREE.ShapeGeometry(tymp), stoneDark);
  tympanum.position.set(6, 7.2, -8.74); scene.add(tympanum);
  // cửa lớn sáng đèn (chỉ dùng vật liệu sáng, không thêm light)
  const doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 3.4), new THREE.MeshBasicMaterial({ color: 0xf2eedc }));
  doorGlow.position.set(6, 0.9 + 1.7, -9.97); scene.add(doorGlow);
  box(stoneDark, 2.4, 0.3, 0.2, 6, 4.45, -9.92); // lanh tô
  // vệt sáng cửa hắt xuống bậc
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.2), new THREE.MeshBasicMaterial({ color: 0xe8e4d0, transparent: true, opacity: 0.18, depthWrite: false }));
  spill.rotation.x = -Math.PI / 2; spill.position.set(6, 0.91, -9.2); scene.add(spill);
  // 2 băng rôn dọc "NATIONAL MUSEUM" treo giữa cột
  const bannerMat = new THREE.MeshStandardMaterial({ map: ctex(museumBannerCanvas()), roughness: 0.9, side: THREE.DoubleSide, emissive: 0x222222 });
  const bannerGeo = new THREE.PlaneGeometry(0.78, 3.1);
  for (const bx of [3.6, 8.4]) { const b = new THREE.Mesh(bannerGeo, bannerMat); b.position.set(bx, 4.6, -9.05); scene.add(b); }
  // bậc thang rộng lên lối vào (nửa phải khung hình)
  for (let k = 0; k < 6; k++) {
    const zf = -6.0 - k * 0.4, depth = -8.2 - zf;
    box(k % 2 ? stone : stoneDark, 6.4, (k + 1) * 0.15, -depth, 6, (k + 1) * 0.075, (zf - 8.2) / 2);
  }
  for (const sx of [2.6, 9.4]) box(stone, 0.5, 1.2, 2.6, sx, 0.6, -7.3); // má bậc
  // Nếu có public/assets/museum.glb thì thay toàn bộ mặt tiền dựng bằng code ở trên (cửa chính tại x=6, bậc thang kết thúc quanh z=-6.3).
  const oldFacade = scene.children.slice(facadeStart);
  tryLoadGlb(import.meta.env.BASE_URL + 'assets/museum.glb').then((src) => {
    if (!src) return;
    const g = src.clone(true);
    g.scale.setScalar(0.36);
    g.position.set(6, 0, -12.4);
    oldFacade.forEach((o) => { o.visible = false; });
    g.userData.staticProp = true; scheduleStaticMerge(scene);
    scene.add(g);
  });

  // Ghế dài + dây chắn tải về trên sân
  placeProp(scene, 'Bench', { x: -1.7, z: -4.6, ry: Math.PI / 2, s: 1.2, glow: 0.35 });
  placeProp(scene, 'Bench', { x: 1.0, z: -1.2, ry: -0.25, s: 1.2, glow: 0.35 });
  placeProp(scene, 'RopeBarrier', { x: 6, z: -5.6, s: 1.6, glow: 0.35 });
  // Máng nước ngựa (2,5 × 0,8 m) cạnh hàng rào, hai trụ neo (0,6 m, phóng 1,5 lần) đánh dấu hai bên đầu lối đi.
  placeProp(scene, VS + 'Horse_Trough', { x: -2.45, z: -2.9, ry: Math.PI / 2, s: 1.0, glow: 0.35 });
  placeProp(scene, VS + 'Mooring_Bollard', { x: 1.1, z: 0.3, s: 1.5, glow: 0.35 });
  placeProp(scene, VS + 'Mooring_Bollard', { x: 3.9, z: 0.3, s: 1.5, glow: 0.35 });

  // ---- hàng rào sắt (song sắt) ở nửa trái ----
  const FX = -3.2, FZ0 = 1.0, FZ1 = -9.6;
  const barGeo = new THREE.CylinderGeometry(0.016, 0.016, 1.7, 5);
  const fenceStart = scene.children.length;
  for (let z = FZ0; z >= FZ1; z -= 0.2) { const b = new THREE.Mesh(barGeo, iron); b.position.set(FX, 0.85, z); scene.add(b); }
  for (const y of [0.15, 1.45]) box(iron, 0.04, 0.05, FZ0 - FZ1, FX, y, (FZ0 + FZ1) / 2);
  // Railing_Embankment.glb (2 × 1,1 m) xếp 4 đoạn thay ~55 song sắt code, cao 1,43 m như hàng rào cũ (1,6 m).
  const fenceCode = scene.children.slice(fenceStart);
  loadProp(VS + 'Railing_Embankment').then((src) => { if (src) fenceCode.forEach((o) => { o.visible = false; }); });
  for (let k = 0; k < 4; k++) placeProp(scene, VS + 'Railing_Embankment', { x: FX, z: FZ0 - 1.325 - k * 2.65, ry: Math.PI / 2, s: 1.3, glow: 0.35 });
  for (let z = FZ0; z >= FZ1 - 0.01; z -= 3.5) { box(stoneDark, 0.36, 1.9, 0.36, FX, 0.95, z); box(stone, 0.44, 0.12, 0.44, FX, 1.94, z); }

  // ---- cây lớn bên trái (thân + tán nhiều khối cầu) trong bồn đá ----
  const TX = -5.5, TZ = -3.5;
  const treeStart = scene.children.length;
  box(stoneDark, 2.0, 0.55, 2.0, TX, 0.275, TZ);
  const bark = new THREE.MeshStandardMaterial({ color: 0x1e1a16, roughness: 1 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 4.2, 10), bark); trunk.position.set(TX, 2.4, TZ); scene.add(trunk);
  for (const [rz, ry, len] of [[0.7, 0.3, 1.8], [-0.6, 2.2, 1.6], [0.5, 3.9, 1.5]]) {
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, len, 6), bark);
    br.position.set(TX, 3.6, TZ); br.rotation.set(0, ry, rz); br.translateY(len / 2); scene.add(br);
  }
  const leaf = new THREE.MeshStandardMaterial({ color: 0x1a221a, roughness: 1 });
  const canopy = new THREE.Group(); canopy.position.set(TX, 0, TZ); scene.add(canopy);
  const RT = rng(95);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2, r = i === 0 ? 0 : 0.9 + RT() * 0.9, s = 1.0 + RT() * 0.7;
    const l = new THREE.Mesh(ball, leaf); l.position.set(Math.cos(a) * r, 4.6 + RT() * 1.6, Math.sin(a) * r); l.scale.set(s, s * 0.85, s); canopy.add(l);
  }

  // Cây chết tải về (island_tree trụi lá) thay cây dựng bằng code; thêm cây khô + cỏ khô rải quanh sân.
  const oldTree = scene.children.slice(treeStart + 1); // giữ bồn đá, ẩn thân/cành/tán
  loadProp('nature/Island_Trunk').then((src) => { if (src) oldTree.forEach((o) => { o.visible = false; }); });
  placeProp(scene, 'nature/Island_Trunk', { x: TX, y: 0.55, z: TZ, ry: 0.8, s: 1.5, glow: 0.12 });
  [['A', -7.4, -8.0, 0.2, 1.5], ['B', -9.0, -6.5, 2.0, 1.6], ['C', 0.2, -11.0, 1.1, 1.3], ['B', 11.6, -4.8, 3.0, 1.4], ['A', 10.2, 3.2, 4.0, 1.1]]
    .forEach(([k, x, z, ry, s]) => placeProp(scene, 'nature/Dead_Tree_' + k, { x, z, ry, s, glow: 0.1 }));
  const RG = rng(311);
  const grassList = []; // toàn bộ cỏ khô của CAM 1 gộp vào MỘT InstancedMesh (1 draw call thay vì hàng chục)
  for (let i = 0; i < 10; i++) {
    // dọc hàng rào + hai bên lối đi + rìa sân; tránh bậc thang/lối vào
    const zone = i % 3;
    const x = zone === 0 ? -3.0 - RG() * 4.5 : zone === 1 ? -2.4 + RG() * 1.8 : 3 + RG() * 8;
    const z = zone === 2 ? 0.8 + RG() * 3.4 : 2 - RG() * 12;
    grassList.push({ x, y: 0, z, ry: RG() * 6.28, s: 2.2 + RG() * 1.2 });
  }
  // ---- bồn cây vuông bằng đá + bụi/hàng rào cây ----
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x18221a, roughness: 1 });
  const bushes = CAM1_BUSH_SPOTS.map(([x, z, s, base], i) => {
    if (base > 0) { box(stoneDark, 1.5 * s + 0.3, base, 1.5 * s + 0.3, x, base / 2, z); box(stone, 1.6 * s + 0.4, 0.08, 1.6 * s + 0.4, x, base + 0.04, z); }
    const g = new THREE.Group(); g.position.set(x, base, z);
    const hedge = base === 0; // hàng rào cây: dài theo trục z; bụi trong bồn: tròn
    const n = hedge ? 5 : 3;
    for (let k = 0; k < n; k++) {
      const b = new THREE.Mesh(ball, bushMat);
      const r = (hedge ? 0.5 : 0.48) * s;
      if (hedge) b.position.set(((k * 5) % 3 - 1) * 0.06, 0.45 * s + (k % 2) * 0.12 * s, (k - (n - 1) / 2) * 0.5 * s);
      else b.position.set((k - 1) * 0.32 * s, 0.4 * s + (k % 2) * 0.22 * s, ((k * 7) % 3 - 1) * 0.18 * s);
      b.scale.set(r, r * 0.95, hedge ? r * 1.15 : r); g.add(b);
    }
    scene.add(g);
    return { g, x, z, s, y: base, i };
  });

  // Bụi cây = cụm cỏ khô (grass_medium) phóng to, thay các quả cầu; vị trí/độ cao giữ nguyên để tay ma-nơ-canh vẫn thò ra từ bụi.
  bushes.forEach(({ x, z, s, y }, i) => {
    const hedge = y === 0, n = hedge ? 4 : 3;
    for (let k = 0; k < n; k++) {
      const off = (k - (n - 1) / 2) * (hedge ? 0.62 : 0.45) * s;
      grassList.push({ x: hedge ? x : x + off * 0.7, y, z: hedge ? z + off : z + ((k * 7) % 3 - 1) * 0.18 * s, ry: i * 1.7 + k * 2.1, s: (hedge ? 3.4 : 3.0) * s });
    }
  });
  placeInstanced(scene, 'nature/Grass_Tuft', grassList, { glow: 0.9, cutout: true }).then((ok) => { if (ok) bushes.forEach(({ g }) => { g.visible = false; }); });
  // ---- cột đèn đường kiểu cổ có PointLight ----
  // Gas_Street_Lamp.glb (đã dùng ở sân ngoài khác, dòng ~746) thay bản code khi nạp xong; code chỉ còn là
  // khung chờ + đèn PointLight thật (model không tự phát sáng).
  const glass = new THREE.MeshBasicMaterial({ color: 0xf4efdc });
  const lampLights = [];
  for (const [lx, lz] of [[-1.4, -6.3], [7.2, -0.2]]) {
    const lampCodeStart = scene.children.length;
    box(iron, 0.34, 0.4, 0.34, lx, 0.2, lz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 3.4, 8), iron); pole.position.set(lx, 2.0, lz); scene.add(pole);
    box(iron, 0.36, 0.06, 0.36, lx, 3.72, lz);
    const lan = new THREE.Mesh(unitBox, glass); lan.scale.set(0.26, 0.38, 0.26); lan.position.set(lx, 3.95, lz); scene.add(lan);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.22, 4), iron); cap.position.set(lx, 4.25, lz); cap.rotation.y = Math.PI / 4; scene.add(cap);
    const lampCode = scene.children.slice(lampCodeStart);
    loadProp(VS + 'Gas_Street_Lamp').then((src) => { if (src) lampCode.forEach((o) => { o.visible = false; }); });
    placeProp(scene, VS + 'Gas_Street_Lamp', { x: lx, z: lz, s: 1.0, glow: 0.35 });
    const light = new THREE.PointLight(0xe8e2cc, 12, 12, 1.3); light.position.set(lx, 3.9, lz); scene.add(light);
    lampLights.push(light);
  }
  // ánh sáng chung: ambient + trăng (tổng cộng 4 light: 2 đèn đường, trăng, ambient)
  scene.add(new THREE.AmbientLight(0x5a6668, 2.2));
  const moon = new THREE.DirectionalLight(0x8494b0, 0.8); moon.position.set(-6, 10, 6); scene.add(moon);

  // ---- cánh tay ma-nơ-canh thò ra từ bụi `variant.bush` ----
  // Mục 19.1 (Req 9.5–9.7): tay to ×ARM_K, tự sáng nhẹ theo Visibility, vươn theo trục X của camera (ngang màn hình).
  const ARM_K = 1.6;
  const armMat = new THREE.MeshStandardMaterial({ color: 0xd8d6cf, roughness: 0.5, emissive: 0x3a3a36, emissiveIntensity: 0 });
  const arm = new THREE.Group(); scene.add(arm);
  const upper = new THREE.Mesh(limbGeo(0.55 * ARM_K, 0.05 * ARM_K), armMat); arm.add(upper);
  const fore = new THREE.Group(); fore.position.y = -0.55 * ARM_K; upper.add(fore);
  fore.add(new THREE.Mesh(limbGeo(0.5 * ARM_K, 0.043 * ARM_K), armMat));
  const hand = new THREE.Group(); hand.position.y = -0.5 * ARM_K; fore.add(hand);
  hand.add(new THREE.Mesh(new THREE.SphereGeometry(0.06 * ARM_K, 10, 8), armMat));
  for (let i = -1; i <= 2; i++) {
    const f = new THREE.Mesh(limbGeo(0.1 * ARM_K, 0.014 * ARM_K), armMat);
    f.position.set((i - 0.5) * 0.028 * ARM_K, -0.04 * ARM_K, 0); f.rotation.z = (i - 0.5) * 0.12; hand.add(f);
  }
  arm.visible = false;

  // Req 9.1–9.7: tay gắn vào bụi `variant.bush`, tính lại khi variant đổi. Không có variant → bụi 3 (mặc định cũ: bên phải).
  // Vai ngay trên đỉnh tán; hướng vươn d = trục X camera chiếu xuống mặt đất, đổi dấu để chĩa về phía lối đi.
  const grassTop = (b) => (b.y > 0 ? b.y + 0.95 * b.s : 1.07 * b.s);
  const shoulderY = (b) => grassTop(b) + 0.12;
  const ARM_TILT = { 3: -0.4 }; // rotation.x riêng theo bụi (đo bằng script chiếu, mục 19.1)
  camera.updateMatrixWorld(true);
  const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  camRight.y = 0; camRight.normalize();
  const armDir = new THREE.Vector3();
  let armBase = null, armBush, armS = 1;
  function placeArm(bushIdx) {
    if (bushIdx === armBush && armBase) return;
    armBush = bushIdx;
    const b = (Number.isInteger(bushIdx) ? bushes[bushIdx] : null) ?? bushes[3];
    const sgn = b.x >= CAM1_PATH_X ? -1 : 1;
    armDir.copy(camRight).multiplyScalar(sgn);
    armS = b.s;
    // armBase = vai trên đỉnh tán, lệch 0,2s theo d; render cộng thêm d·lerp(0,2; 0,75; e)·s
    armBase = new THREE.Vector3(b.x + armDir.x * 0.2 * b.s, shoulderY(b), b.z + armDir.z * 0.2 * b.s);
    arm.position.copy(armBase);
    arm.rotation.y = Math.atan2(armDir.z, -armDir.x); // trục −x cục bộ (trục vươn) trùng d
    arm.rotation.x = ARM_TILT[b.i] ?? 0; // nghiêng riêng: bụi 3 gần ống kính, không nghiêng thì trục tay chỉ 57° so với hướng vai → ống kính
    // Glowing_Eyes: sau vai (ngược d), cao hơn vai 0,1; kéo 0,15s về phía camera rồi quay về ống kính
    _smA.copy(armBase).addScaledVector(armDir, -0.15 * b.s); _smA.y += 0.1;
    _smB.subVectors(camera.position, _smA).setY(0).normalize();
    smEyes.position.copy(_smA).addScaledVector(_smB, 0.15 * b.s);
    smEyes.lookAt(camera.position);
  }

  // ---- Cam1_Smash (Req 26.4, 26.5, 26.10, 9.4, 18.6): mọi hình chỉ là hàm của state.smashT ----
  // Glowing_Eyes (mục 12.5): 2 đĩa trắng + quầng, MeshBasicMaterial toneMapped:false, fog:false. Bụi cây cách ống kính
  // ~10 m nên đĩa to hơn mắt người (r 0,05) để còn thấy trên ô nhỏ; depthTest:false để lá cỏ không che mất "đôi mắt trong bụi".
  const _smA = new THREE.Vector3(), _smB = new THREE.Vector3(), _smY = new THREE.Vector3(0, 1, 0);
  const eyeMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false, toneMapped: false });
  const smEyeMat = eyeMat(), smGlowMat = eyeMat();
  const smEyes = new THREE.Group(); smEyes.visible = false; scene.add(smEyes);
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.CircleGeometry(0.05, 16), smEyeMat); e.position.set(sx * 0.09, 0, 0.001); e.renderOrder = 4; smEyes.add(e);
    const h = new THREE.Mesh(new THREE.CircleGeometry(0.05 * 2.2, 16), smGlowMat); h.position.set(sx * 0.09, 0, 0); h.renderOrder = 3; smEyes.add(h);
  }
  // Cánh tay vươn + bàn tay: con của camera (hệ camera nhìn −z). Gốc vai lấy từ vị trí thế giới của `arm` mỗi khung.
  const reach = new THREE.Group(); reach.visible = false; camera.add(reach);
  const reachGeo = new THREE.CylinderGeometry(0.04, 0.05, 1, 10); reachGeo.translate(0, 0.5, 0);
  // vật liệu sáp riêng, transparent (opacity 1) + renderOrder 5 để vẽ sau Glowing_Eyes (depthTest:false) và che được mắt
  const reachMat = armMat.clone(); reachMat.transparent = true; reachMat.emissiveIntensity = 1;
  const reachArm = new THREE.Mesh(reachGeo, reachMat); reachArm.frustumCulled = false; reach.add(reachArm);
  const bigHand = new THREE.Group(); reach.add(bigHand); // lòng bàn tay quay về ống kính (+z), ngón chỉ lên (+y)
  const palm = new THREE.Mesh(ball, armMat); palm.scale.set(0.05, 0.058, 0.022); bigHand.add(palm);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(limbGeo(0.09 - Math.abs(i - 1.5) * 0.012, 0.012), armMat);
    f.position.set((i - 1.5) * 0.026, 0.045, 0); f.rotation.set(0.35, 0, Math.PI + (i - 1.5) * 0.12); bigHand.add(f);
  }
  const thumb = new THREE.Mesh(limbGeo(0.065, 0.013), armMat); thumb.position.set(0.045, -0.01, 0.005); thumb.rotation.set(0.3, 0, Math.PI + 1.0); bigHand.add(thumb);
  reach.traverse((o) => { if (o.isMesh) { o.material = reachMat; o.renderOrder = 5; o.frustumCulled = false; } });
  // Lớp phủ gắn trước ống kính (như plane Lunge_Hold): vết nứt, chớp vỡ kính, nhiễu. Rộng hơn khung 10%.
  const SM_D = Math.max(camera.near * 1.2, 0.12);
  const smFH = 2 * SM_D * Math.tan(rad(camera.fov / 2)) * 1.1, smFW = smFH * camera.aspect;
  const smPlane = (mat, order) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(smFW, smFH), mat); m.position.z = -SM_D; m.renderOrder = order; m.frustumCulled = false; m.visible = false; camera.add(m); return m; };
  const flatMat = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, ...o });
  const crack = smPlane(flatMat({ map: ctex(cam1CrackCanvas()) }), 1000);
  const flash = smPlane(flatMat({ color: 0xffffff, blending: THREE.AdditiveBlending, opacity: 0 }), 1001);
  const noiseTex = ctex(cam1NoiseCanvas(), 3, 1.7); noiseTex.magFilter = THREE.NearestFilter;
  const noise = smPlane(flatMat({ map: noiseTex, opacity: 0 }), 1002);
  const SM_FLASH = 0.85; // độ sáng cộng thêm tối đa của chớp vỡ kính khi Reduced_Flash_Mode tắt
  const _smS = new THREE.Vector3(), _smH = new THREE.Vector3(), _smW = new THREE.Vector3(), _smD = new THREE.Vector3();
  // Mốc (giây theo smashT): mắt 0–0,35; tay vươn 0,2–0,9; bàn tay to dần 0,9–1,1, đập 1,0; nứt + chớp từ 1,0; nhiễu 1,2–1,5.
  function updateSmash(on, t) {
    smEyes.visible = on;
    reach.visible = on && t >= 0.2;
    crack.visible = flash.visible = on && t >= 1.0;
    noise.visible = on && t >= 1.2;
    if (!on) return;
    // độ sáng mắt chỉ theo smashT: tăng đều tới 1 rồi giữ (không sin/ngẫu nhiên, không đổi theo Reduced_Flash_Mode)
    const k = Math.min(1, Math.max(0, t / 0.35));
    smEyeMat.opacity = k; smGlowMat.opacity = 0.35 * k;
    if (reach.visible) {
      camera.updateMatrixWorld(true);
      arm.updateMatrixWorld(true);
      camera.worldToLocal(arm.getWorldPosition(_smS)); // vai: chính bụi cây của variant.bush
      const h0 = camera.worldToLocal(hand.getWorldPosition(_smH)); // đầu tay lúc thò ra hết (Visibility 1)
      let sc = 1;
      if (t < 0.9) {
        const u = ease((t - 0.2) / 0.7);
        h0.lerp(_smD.set(0, -0.05, -1.0), u); // vươn về giữa khung, cách ống kính 1 m
      } else {
        const u2 = Math.min(1, (t - 0.9) / 0.1);
        const z = t < 1.0 ? lerp(1.0, 0.3, u2 * u2) : 0.3 - Math.min(1, (t - 1.0) / 0.1) * 0.03;
        // ở z 0,3 m khung (fov 52) rộng 0,52 × cao 0,29 m; lòng bàn tay ×3,4 là elip 0,34 × 0,39 m cộng ngón → ≥ 50% khung
        sc = t < 1.0 ? lerp(1, 3.4, u2) : lerp(3.4, 3.8, Math.min(1, (t - 1.0) / 0.1));
        const sh = t >= 1.0 ? Math.exp(-(t - 1.0) / 0.08) * 0.012 : 0; // giật sau cú đập, chỉ theo smashT
        h0.set(Math.sin(t * 97) * sh, lerp(-0.05, 0, u2) + Math.sin(t * 71) * sh, -z);
      }
      bigHand.position.copy(h0); bigHand.scale.setScalar(sc);
      _smW.set(0, -0.06 * sc, 0).add(h0); // cổ tay
      _smD.subVectors(_smW, _smS);
      reachArm.position.copy(_smS);
      reachArm.scale.set(1, Math.max(0.01, _smD.length()), 1);
      reachArm.quaternion.setFromUnitVectors(_smY, _smD.normalize());
    }
    if (flash.visible) {
      // một chớp duy nhất giảm dần (không strobe); Reduced_Flash_Mode: ≤ 50% độ sáng cộng thêm
      flash.material.opacity = SM_FLASH * (roamReducedFlash ? 0.5 : 1) * Math.exp(-(t - 1.0) / 0.12);
    }
    if (noise.visible) {
      const f = Math.floor(t * 30);
      noiseTex.offset.set(((f * 0.618) % 1), ((f * 0.414) % 1));
      noise.material.opacity = ease(Math.min(1, (t - 1.2) / 0.3));
    }
  }

  // ---- mưa: LineSegments rơi, quay vòng khi chạm sàn ----
  const N = 460, rp = new Float32Array(N * 6), R = rng(8);
  const drops = Array.from({ length: N }, () => [-8 + R() * 20, R() * 9, 5 - R() * 15]);
  const rgeo = new THREE.BufferGeometry(); rgeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  scene.add(new THREE.LineSegments(rgeo, new THREE.LineBasicMaterial({ color: 0xaabccc, transparent: true, opacity: 0.35 })));

  // Roaming_Scare đứng giữa sân, trên lối đi; đường thẳng tới camera không bị vật nào chắn.
  const roamFigure = makeRoamFigure(scene, camera, [3.2, -3.4], 11, renderer, 'rake');

  // ---- Hidden_Camera "CAM 1.1 - HIDDEN" (Req 26.16, 26.17, 15.34): cùng sân, góc phải-trước, thấp hơn ----
  // Pose đề xuất (11; 2,6; 4) bị cây khô (10,2; 3,2) che giữa khung (ống kính cách cây ~1,1 m) nên dời về z = 1,5
  // (cây nằm sau lưng camera). Đã kiểm bằng script: 8 GARDEN_SPOTS (người 1,8 m, tay giơ tới 2,1 m) |ndc| ≤ 0,59,
  // đầu và ngực không bị che; Rake tại [5,0; −1,0] |ndc| ≤ 0,47, đường mặt → ống kính không bị chắn; thấy mặt tiền + 7 bụi cây.
  const hiddenCam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 60);
  hiddenCam.position.set(11, 2.6, 1.5);
  hiddenCam.lookAt(1, 1.0, -4);
  const hiddenView = makeView(hiddenCam);
  const hiddenRoam = makeRoamFigure(scene, hiddenCam, [5.0, -1.0], 11, renderer, 'rake');

  // ---- Garden_Figure (Req 26.18–26.20, 21.4): ma-nơ-canh sáp toàn thân tại GARDEN_SPOTS[variant.bush], chỉ ở mode hidden ----
  // Nạp như createCam5: rigged/creepy_mannequin.glb → props/creepy_mannequin.glb → createMannequin (không dùng Roaming_Monster).
  // Không có clip giơ tay nên xoay xương UpperArm theo hướng thế giới (không phụ thuộc trục xương); bản props không xương thì đứng tĩnh.
  const GF_H = 1.8;
  const gf = new THREE.Group(); gf.visible = false; scene.add(gf);
  const gfFallback = createMannequin({ tall: GF_H / 1.75, tone: 0xe6e3da });
  gf.add(gfFallback.group);
  let gfMats = [], gfRig = null; // gfRig: { idle(), arms: [{ up, fore, q0 }] } khi có xương
  const collectMats = (root) => { const out = []; root.traverse((o) => { if (o.isMesh && o.material && !Array.isArray(o.material)) out.push(o.material); }); return out; };
  gfMats = collectMats(gfFallback.group);
  tryLoadGlb(import.meta.env.BASE_URL + 'assets/rigged/creepy_mannequin.glb')
    .then((r) => r || tryLoadGlb(import.meta.env.BASE_URL + 'assets/props/creepy_mannequin.glb')).then((src) => {
    if (!src) return;
    const g = cloneSkinned(src);
    const b = new THREE.Box3().setFromObject(g);
    const s = GF_H / Math.max(0.01, b.max.y - b.min.y);
    g.scale.setScalar(s);
    g.position.set(-(b.min.x + b.max.x) / 2 * s, -b.min.y * s, -(b.min.z + b.max.z) / 2 * s);
    g.traverse((o) => {
      if (o.isSkinnedMesh) o.frustumCulled = false;
      // chất liệu sáp: bỏ ánh kim, hơi phát sáng như createCam5
      if (o.isMesh && o.material && !Array.isArray(o.material)) { o.material = o.material.clone(); o.material.metalness = 0; if (o.material.emissive) o.material.emissive.setRGB(0.12, 0.12, 0.11); }
    });
    const arms = ['L', 'R'].map((sd) => ({ up: g.getObjectByName('UpperArm_' + sd), fore: g.getObjectByName('Forearm_' + sd) }))
      .filter((a) => a.up && a.fore).map((a) => ({ ...a, q0: a.up.quaternion.clone() }));
    let idle = null;
    const ic = (src.animations || []).find((c) => c.name === 'Idle');
    if (ic) { const mixer = new THREE.AnimationMixer(g); const a = mixer.clipAction(ic); a.play(); idle = () => { a.time = 0; mixer.update(0); }; }
    gf.clear(); gf.add(g);
    gfMats = collectMats(g);
    gfRig = arms.length ? { idle: idle ?? (() => arms.forEach((a) => a.up.quaternion.copy(a.q0))), arms } : null;
  });
  const _gfA = new THREE.Vector3(), _gfB = new THREE.Vector3(), _gfD = new THREE.Vector3(), _gfT = new THREE.Vector3();
  const _gfQ = new THREE.Quaternion(), _gfP = new THREE.Quaternion(), _gfW = new THREE.Quaternion();
  // k ∈ [0, 1]: 0 tay buông theo dáng nghỉ, 1 tay giơ thẳng lên cao nhất (hơi chếch ra ngoài).
  function raiseBone(arm, side, k) {
    arm.up.getWorldPosition(_gfA); arm.fore.getWorldPosition(_gfB);
    _gfD.subVectors(_gfB, _gfA).normalize();
    // hướng "ra ngoài" theo trục x cục bộ của hình (L = −x, R = +x), quy ra thế giới
    _gfT.set(side * 0.22, 1, 0.12).applyQuaternion(gf.quaternion).normalize();
    _gfT.lerpVectors(_gfD, _gfT, k).normalize();
    _gfQ.setFromUnitVectors(_gfD, _gfT); // xoay thế giới
    arm.up.getWorldQuaternion(_gfW); arm.up.parent.getWorldQuaternion(_gfP);
    arm.up.quaternion.copy(_gfP.invert().multiply(_gfQ).multiply(_gfW));
    arm.up.updateMatrixWorld(true);
  }
  function updateGardenFigure(show, spotIdx, v) {
    const spot = show && Number.isInteger(spotIdx) ? GARDEN_SPOTS[spotIdx] : null;
    gf.visible = !!spot && v > 0.01;
    if (!gf.visible) return;
    const e = ease(v);
    const [x, z] = spot;
    gf.position.set(x, 0, z);
    gf.rotation.y = Math.atan2(hiddenCam.position.x - x, hiddenCam.position.z - z); // mặt (+z) hướng về ống kính
    // như placeArm: hiện dần theo Visibility (ở đây là opacity + nhô lên từ cỏ một chút)
    gf.scale.setScalar(lerp(0.94, 1, e));
    const tr = e < 0.999;
    for (const m of gfMats) { if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } m.opacity = e; m.depthWrite = !tr; }
    // Garden_Spot chẵn: giơ tay phải; lẻ: giơ hai tay
    const both = spotIdx % 2 === 1;
    if (gf.children[0] === gfFallback.group) {
      poseMannequin(gfFallback, { shL: [0, lerp(0.08, both ? -2.75 : 0.08, e)], shR: [0, lerp(-0.08, 2.75, e)], elL: both ? lerp(0, -0.25, e) : 0, elR: lerp(0, -0.25, e) });
    } else if (gfRig) {
      gfRig.idle();
      gf.updateMatrixWorld(true);
      for (const a of gfRig.arms) {
        // bên ngoài theo vị trí thật của xương trong hệ của hình (không đoán quy ước L/R của rig)
        const side = gf.worldToLocal(a.up.getWorldPosition(_gfA)).x < 0 ? -1 : 1;
        if (side < 0 && !both) continue;
        raiseBone(a, side, e);
      }
    }
  }

  // Ô nhỏ vẽ bằng camera của Cam1_Mode hiện tại; `camera`, `fov0`, `setView`, `resetView` trả ra cũng theo mode
  // để Main_Feed của main.js (sc.setView → mainCctv.render(sc.scene, sc.camera) → sc.resetView) tự dùng đúng camera.
  let mode = 'original', curCam = camera, curView = view;
  function setMode(m) {
    const next = m === 'hidden' ? 'hidden' : 'original';
    if (next === mode) return;
    curView.resetView();
    mode = next;
    curCam = mode === 'hidden' ? hiddenCam : camera;
    curView = mode === 'hidden' ? hiddenView : view;
  }
  const core = makeCctvCore(renderer, 384, 216);
  const cctv = { texture: core.texture, overlayCanvas: core.overlayCanvas, overlayTex: core.overlayTex, draw: (active, dark = 0) => core.drawWith(scene, curCam, active, dark) };
  function render(v, t, active, state) {
    setMode(state?.mode); // thiếu state → original như cũ
    placeArm(state?.variant?.bush);
    // Rake của camera kia luôn ẩn (update(null)); Approach_Phase/Lunge dùng chung `state.roam` nên thời lượng như cũ.
    const roam = state?.roam ?? null, hidden = mode === 'hidden';
    const fxOrig = roamFigure(hidden ? null : roam), fxHidden = hiddenRoam(hidden ? roam : null);
    const roamFx = hidden ? fxHidden : fxOrig;
    // Garden_Figure chỉ ở hidden và khi còn Anomaly (variant != null); cánh tay thò từ bụi chỉ ở original.
    const anomaly = active && state?.variant != null;
    updateGardenFigure(hidden && anomaly, state?.variant?.bush, anomaly ? v : 0);
    if (hidden) arm.visible = false;
    // Cam1_Smash chỉ ở CAM 1 gốc; CAM1_Destroyed / không active → ẩn hết, không giữ khung smash cũ.
    const smash = active && !hidden && !state?.destroyed && state?.stage === 'cam1smash';
    if (smash) v = 1; // Visibility 1 suốt cảnh (Req 26.5)
    if (!active || hidden) arm.visible = false;
    if (active) {
      const f = Math.sin(t * 37) * Math.sin(t * 11.3) > 0.6 ? 0.3 : 1; // đèn đường trái chập chờn
      lampLights[0].intensity = 12 * f;
      bushes.forEach((b) => { b.g.position.x = b.x + Math.sin(t * 2.2 + b.i * 1.7) * 0.04; b.g.rotation.z = Math.sin(t * 1.7 + b.i) * 0.03; });
      canopy.rotation.z = Math.sin(t * 0.9) * 0.012;
      for (let i = 0; i < N; i++) {
        const d = drops[i]; d[1] -= 0.3; if (d[1] < 0) d[1] += 9;
        rp.set([d[0], d[1], d[2], d[0] - 0.03, d[1] + 0.38, d[2]], i * 6);
      }
      rgeo.attributes.position.needsUpdate = true;
      const e = ease(v);
      arm.visible = !hidden && v > 0.01;
      arm.position.copy(armBase).addScaledVector(armDir, lerp(0.2, 0.75, e) * armS);
      armMat.emissiveIntensity = e;
      upper.rotation.z = lerp(-0.1, -1.55, e);
      fore.rotation.z = lerp(0, -0.35, e);
      hand.rotation.z = lerp(0, 0.4, e);
    }
    updateSmash(smash, smash ? state.smashT ?? 0 : 0);
    if (reach.visible) arm.visible = false; // cánh tay vươn (reach) thay cho cánh tay thò ra
    cctv.draw(active, roamFx.dark);
    return roamFx.dark; // độ tối khung, để main.js truyền cho makeMainCctv().render
  }
  return {
    ...cctv, scene, render, setMode, hiddenCam,
    get mode() { return mode; },
    get camera() { return curCam; },
    get fov0() { return curView.fov0; },
    setView: (zoom, panDeg) => curView.setView(zoom, panDeg),
    resetView: () => curView.resetView(),
  };
}

// ====================== CAM 2: hành lang gallery bảo tàng (Req 10) ======================
// Tường gạch đá, xám, chia khối so le.
function stoneCanvas(seed = 41) {
  const c = mkCanvas(512, 512), x = c.getContext('2d'), r = rng(seed);
  x.fillStyle = '#262624'; x.fillRect(0, 0, 512, 512);
  const bh = 32, bw = 512 / 6;
  for (let row = 0; row < 16; row++) {
    const off = (row % 2) * bw / 2;
    for (let col = -1; col < 7; col++) {
      const v = (88 + r() * 44) | 0, px = col * bw + off;
      x.fillStyle = `rgb(${v},${v - 2},${v - 5})`; x.fillRect(px + 2, row * bh + 2, bw - 4, bh - 4);
      x.fillStyle = 'rgba(0,0,0,0.2)'; x.fillRect(px + 2, row * bh + bh - 7, bw - 4, 5); // bóng mép dưới
      x.fillStyle = 'rgba(255,255,255,0.06)'; x.fillRect(px + 2, row * bh + 2, bw - 4, 3);
    }
  }
  stains(x, 512, 512, seed + 1, 22, '0,0,0', 0.35);
  grain(x, 512, 512, seed + 2, 4000, 0.12);
  return c;
}
// Sàn lát gạch vuông xám, mạch vữa tối.
function galleryTileCanvas() {
  const c = mkCanvas(512, 512), x = c.getContext('2d'), r = rng(57);
  x.fillStyle = '#1e1f1e'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const v = (78 + r() * 22) | 0;
    x.fillStyle = `rgb(${v},${v},${v - 2})`; x.fillRect(i * 128 + 3, j * 128 + 3, 122, 122);
  }
  stains(x, 512, 512, 58, 12, '0,0,0', 0.3);
  grain(x, 512, 512, 59, 2500, 0.1);
  return c;
}
// Tranh treo tường: phong cảnh hoặc chân dung tối màu.
function galleryArtCanvas(seed, kind) {
  const W = 320, H = kind === 'portrait' ? 400 : 230, c = mkCanvas(W, H), x = c.getContext('2d'), r = rng(seed);
  if (kind === 'portrait') {
    const g = x.createRadialGradient(W / 2, H * 0.4, 20, W / 2, H / 2, 260);
    g.addColorStop(0, '#5a5044'); g.addColorStop(1, '#100d0b');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = '#0c0a09'; x.beginPath(); x.moveTo(40, H); x.lineTo(70, 270); x.quadraticCurveTo(W / 2, 236, W - 70, 270); x.lineTo(W - 40, H); x.fill();
    x.fillStyle = '#8c8070'; x.beginPath(); x.ellipse(W / 2, 170, 48, 64, 0, 0, 7); x.fill();
    x.fillStyle = '#15100c'; x.beginPath(); x.ellipse(W / 2, 128, 56, 36, 0, Math.PI, 0); x.fill();
    x.fillStyle = 'rgba(10,8,6,0.75)'; for (const sx of [-1, 1]) { x.beginPath(); x.ellipse(W / 2 + sx * 19, 160, 9, 5, 0, 0, 7); x.fill(); }
  } else {
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#8a8478'); g.addColorStop(0.55, '#4a463e'); g.addColorStop(1, '#1a1814');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let k = 0; k < 3; k++) {
      const v = 60 - k * 18; x.fillStyle = `rgb(${v},${v},${v - 4})`;
      x.beginPath(); x.moveTo(0, H);
      for (let px = 0; px <= W; px += 20) x.lineTo(px, H * (0.5 + k * 0.13) + Math.sin(px * 0.02 + seed + k) * 14 + r() * 6);
      x.lineTo(W, H); x.fill();
    }
    x.fillStyle = '#0c0b09';
    for (let i = 0; i < 4; i++) {
      const tx = 30 + r() * (W - 60), ty = H * (0.55 + r() * 0.2), s = 14 + r() * 18;
      x.fillRect(tx - 2, ty, 4, s * 1.6); x.beginPath(); x.arc(tx, ty, s, 0, 7); x.fill();
    }
  }
  stains(x, W, H, seed + 3, 18, '0,0,0', 0.4);
  grain(x, W, H, seed + 4, 1800, 0.15);
  return c;
}

const CAM2_DEFAULT_VARIANT = { age: 'adult', sex: 'f', form: 'full', pos: 2 }; // khi không có state (bản debug cũ)

export function createCam2(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030403);
  scene.fog = new THREE.Fog(0x030403, 4.2, 32.2); // càng xa càng tối; +40% (Req 21.9)
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 40);
  camera.position.set(0, 1.6, 2.2);
  camera.lookAt(0, 1.25, -18);
  const view = makeView(camera);

  // Hành lang: x ∈ [-2,2; 2,2], z ∈ [3; -18,5] (21,5 m), tường đứng cao 2,8 m rồi trần vòm bán kính 2,2 m.
  const HW = 2.2, WH = 2.8, Z0 = 3, Z1 = -18.5, LEN = Z0 - Z1, ZC = (Z0 + Z1) / 2;
  const add = (geo, mat, x, y, z, parent = scene) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  const stone = stoneCanvas();
  const wallMat = new THREE.MeshStandardMaterial({ map: ctex(stone, LEN / 2, WH / 2), roughness: 0.95 });
  const vaultMat = new THREE.MeshStandardMaterial({ map: ctex(stone, 3.5, LEN / 2), roughness: 0.95, side: THREE.DoubleSide, color: 0xb8b8b8 });
  const endMat = new THREE.MeshStandardMaterial({ map: ctex(stone, 2.2, 2.5), roughness: 0.95 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x6e6c66, roughness: 0.9 });
  const woodTex = woodCanvas('#2a1d12');
  const doorMat = new THREE.MeshStandardMaterial({ map: ctex(woodTex, 1, 2), roughness: 0.7 });
  const woodMat = new THREE.MeshStandardMaterial({ map: ctex(woodTex, 1, 1), roughness: 0.65 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x1a120b, roughness: 0.6 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x24180f, roughness: 0.7 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0x8a7a50, roughness: 0.35, metalness: 0.7 });
  const gildMat = new THREE.MeshStandardMaterial({ color: 0x6e5a30, roughness: 0.45, metalness: 0.5 });
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1b, roughness: 0.55 });
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0x9a9892, roughness: 0.6 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide });
  const voidMat = new THREE.MeshBasicMaterial({ color: 0x020202 });

  // sàn, tường, trần vòm, gờ tường, chân tường
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, LEN), new THREE.MeshStandardMaterial({ map: ctex(galleryTileCanvas(), HW, LEN / 2), roughness: 0.32, metalness: 0.1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, ZC); scene.add(floor);
  for (const s of [-1, 1]) {
    const w = add(new THREE.PlaneGeometry(LEN, WH), wallMat, s * HW, WH / 2, ZC); w.rotation.y = -s * Math.PI / 2;
    add(box(0.14, 0.16, LEN), trimMat, s * (HW - 0.05), WH, ZC); // gờ chân vòm
    add(box(0.05, 0.18, LEN), darkWood, s * (HW - 0.02), 0.09, ZC); // chân tường
  }
  const vault = new THREE.Mesh(new THREE.CylinderGeometry(HW, HW, LEN, 20, 1, true, Math.PI / 2, Math.PI), vaultMat);
  vault.rotation.x = Math.PI / 2; vault.position.set(0, WH, ZC); scene.add(vault);
  [0.5, -4.5, -9.5, -14.5].forEach((z) => { // sườn vòm
    add(new THREE.TorusGeometry(HW - 0.04, 0.07, 6, 20, Math.PI), trimMat, 0, WH, z);
  });
  add(new THREE.PlaneGeometry(HW * 2, WH + HW), endMat, 0, (WH + HW) / 2, Z1);

  // cửa gỗ hai bên tường: ô cửa rộng 1 m từ z0 tới z0 + 1; cửa khép hờ xoay 25° lộ hốc tối
  const leafGeo = box(0.05, 2.36, 0.96), knobGeo = new THREE.SphereGeometry(0.035, 8, 6);
  // hinged: cánh đóng nhưng nằm trong nhóm bản lề (mép gần camera, z0 + 1) để mở được; trả về nhóm bản lề.
  function door(s, z0, ajar, hinged = false) {
    const wx = s * HW, zc = z0 + 0.5;
    for (const dz of [-0.05, 1.05]) add(box(0.12, 2.5, 0.1), frameMat, wx - s * 0.04, 1.25, z0 + dz);
    add(box(0.12, 0.12, 1.2), frameMat, wx - s * 0.04, 2.5, zc);
    if (hinged) {
      // tọa độ cục bộ = vị trí cánh tĩnh cũ trừ gốc bản lề (wx − s·0,05; z0 + 1); tay nắm ở mép tự do như cửa trái
      const hinge = new THREE.Group(); hinge.position.set(wx - s * 0.05, 0, z0 + 1); scene.add(hinge);
      add(leafGeo, doorMat, s * 0.02, 1.2, -0.5, hinge);
      for (const dy of [0.62, 1.72]) add(box(0.02, 0.8, 0.7), darkWood, -s * 0.01, dy, -0.5, hinge); // pa-nô cánh cửa
      add(knobGeo, brassMat, -s * 0.03, 1.05, -0.86, hinge);
      return hinge;
    }
    if (ajar) {
      const hole = add(new THREE.PlaneGeometry(1.0, 2.44), voidMat, wx - s * 0.006, 1.22, zc); hole.rotation.y = -s * Math.PI / 2;
      // bản lề ở mép gần camera, cánh mở về phía xa để camera nhìn thấy hốc tối
      const hinge = new THREE.Group(); hinge.position.set(wx - s * 0.05, 0, z0 + 1); hinge.rotation.y = s * rad(25); scene.add(hinge);
      add(leafGeo, doorMat, 0, 1.2, -0.5, hinge);
      add(knobGeo, brassMat, -s * 0.05, 1.05, -0.86, hinge);
    } else {
      add(leafGeo, doorMat, wx - s * 0.03, 1.2, zc);
      for (const dy of [0.62, 1.72]) add(box(0.02, 0.8, 0.7), darkWood, wx - s * 0.06, dy, zc); // pa-nô cánh cửa
      add(knobGeo, brassMat, wx - s * 0.08, 1.05, z0 + 0.86);
    }
  }
  door(-1, -4.6, true); door(-1, -11.5, false); door(1, -13.2, true);
  // Cửa phải z −7,5..−6,5 mở được cho Passing_Shadow (design 19.5): rotation.y = +θ đưa mép tự do về −x (vào hành lang),
  // cùng quy ước s·θ với cửa trái đang hé (s = −1, −25°). Hốc tối chỉ hiện khi cửa hé; đặt trước mặt tường (x = HW − 0,006)
  // như hốc cửa trái vì tường hành lang là một mặt phẳng liền, đặt sau x = HW sẽ bị tường che.
  const rightHinge = door(1, -7.5, false, true);
  const rightVoid = add(new THREE.PlaneGeometry(1.0, 2.36), voidMat, HW - 0.006, 1.18, -7.0);
  rightVoid.rotation.y = -Math.PI / 2; rightVoid.visible = false;

  // tranh lớn có khung
  const artTex = [
    new THREE.CanvasTexture(galleryArtCanvas(3, 'landscape')),
    new THREE.CanvasTexture(galleryArtCanvas(5, 'portrait')),
    new THREE.CanvasTexture(galleryArtCanvas(8, 'landscape')),
    new THREE.CanvasTexture(galleryArtCanvas(11, 'portrait')),
  ];
  const artMats = artTex.map((map) => new THREE.MeshStandardMaterial({ map, roughness: 0.75 }));
  function painting(s, z, y, w, h, k) {
    const g = new THREE.Group(); g.position.set(s * (HW - 0.04), y, z); g.rotation.y = -s * Math.PI / 2; scene.add(g);
    add(box(w + 0.2, h + 0.2, 0.07), gildMat, 0, 0, 0, g);
    add(new THREE.PlaneGeometry(w, h), artMats[k], 0, 0, 0.037, g);
  }
  painting(-1, -1.3, 1.85, 1.5, 1.08, 0); painting(-1, -7.0, 1.75, 1.6, 1.15, 2); painting(-1, -14.2, 1.8, 0.9, 1.15, 3);
  painting(1, -0.6, 1.9, 0.95, 1.2, 1); painting(1, -4.6, 1.8, 1.5, 1.08, 2); painting(1, -10.3, 1.75, 1.6, 1.15, 0); painting(1, -16.2, 1.8, 0.9, 1.15, 1);

  // tủ gỗ thấp sát tường
  function cabinet(s, z, len = 1.3) {
    const x = s * (HW - 0.28);
    add(box(0.5, 0.84, len), woodMat, x, 0.48, z);
    add(box(0.58, 0.05, len + 0.08), darkWood, x, 0.92, z);
    add(box(0.46, 0.06, len - 0.06), darkWood, x, 0.03, z);
    for (const dz of [-len / 4, len / 4]) add(box(0.02, 0.58, len / 2 - 0.12), darkWood, x - s * 0.255, 0.5, z + dz);
  }
  cabinet(-1, -14.2); cabinet(1, -4.6); cabinet(1, -16.2, 1.1);

  // băng ghế không tựa
  function bench(s, z) {
    const x = s * (HW - 0.4);
    add(box(0.42, 0.07, 1.6), woodMat, x, 0.45, z);
    for (const dz of [-0.68, 0.68]) add(box(0.36, 0.42, 0.07), darkWood, x, 0.21, z + dz);
  }
  bench(-1, -7.0); bench(1, -10.3);

  // Đồ bảo tàng tải về: cổng vòm cuối hành lang, tranh treo tường, dây chắn, bệ + tượng
  placeProp(scene, 'Arch', { z: -12.8, s: 1.07, glow: 0.3 });
  placeProp(scene, 'Picture7', { x: HW - 0.07, y: 1.1, z: -8.4, ry: -Math.PI / 2, glow: 0.4 }); placeProp(scene, 'Picture7Image', { x: HW - 0.12, y: 1.14, z: -8.4, ry: -Math.PI / 2, glow: 0.5 });
  placeProp(scene, 'Picture3', { x: -HW + 0.07, y: 0.8, z: -11.4, ry: Math.PI / 2, glow: 0.4 }); placeProp(scene, 'Picture3Image', { x: -HW + 0.12, y: 0.84, z: -11.4, ry: Math.PI / 2, glow: 0.5 });
  placeProp(scene, 'RopeBarrier', { x: -1.7, z: -5.8, ry: Math.PI / 2, s: 1.3, glow: 0.4 });
  placeProp(scene, 'RopeBarrier', { x: 1.7, z: -12.0, ry: Math.PI / 2, s: 1.3, glow: 0.4 });
  placeProp(scene, 'Pedestal', { x: 1.75, z: -16.8, s: 1.3, glow: 0.4 }); placeProp(scene, 'Sculpture', { x: 1.75, y: 1.03, z: -16.8, s: 1.1, glow: 0.4 });

  // 2 Knight_Statue trên bệ, quay mặt ra lối đi (hơi về phía camera). Tĩnh: dựng một lần, render không đụng tới (Req 10.9).
  // knight.glb (model Tripo, 1 mesh liền khối, không xương/không tách vũ khí, 31.601 tam giác thật — xem
  // docs/perf/ASSET_AUDIT.csv) thay bản code dựng tay khi nạp được (xem loadProp('knight') dưới đây). Vì tượng
  // là vật tĩnh không cần hoạt họa tay cầm vũ khí, khối liền này dùng được; bản code chỉ còn là fallback khi
  // model tải lỗi. Hệ quả: 2 tượng (giáo/rìu) dùng chung đúng 1 mesh khi GLB nạp xong, không còn phân biệt vũ khí.
  const knightMats = createKnightMats();
  const handPos = new THREE.Vector3();
  function statue(s, z, kind) {
    const x = s * (HW - 0.48), yaw = -s * (Math.PI / 2 - 0.5);
    add(box(0.56, 1.0, 0.56), plinthMat, x, 0.5, z);
    add(box(0.66, 0.06, 0.66), plinthMat, x, 1.03, z);
    const k = createKnightStatue({ weapon: kind }, knightMats);
    k.group.position.set(x, 1.06, z);
    k.group.rotation.y = yaw;
    scene.add(k.group);
    k.group.updateMatrixWorld(true);
    // vũ khí theo hệ thế giới (không xoay theo thân), cán đứng trên nắp bệ cạnh bàn tay cầm
    k.body.arms[k.hand].hand.getWorldPosition(handPos);
    const clamp = (v, c) => Math.max(c - 0.3, Math.min(c + 0.3, v));
    k.weaponGroup.position.set(clamp(handPos.x, x), 1.09, clamp(handPos.z, z));
    // lưỡi rìu dựng sẵn ở phía -x; với bệ phải (s = 1) xoay π để vẫn xòe về phía tường
    if (s > 0) k.weaponGroup.rotation.y = Math.PI;
    scene.add(k.weaponGroup);
    // knight.glb (xuất lại, giảm mặt nhẹ ~237k) thay bản code khi nạp xong
    loadProp('knight').then((src) => { if (src) { k.group.visible = false; k.weaponGroup.visible = false; } });
    placeProp(scene, 'knight', { x, y: 1.06, z, ry: yaw, s: 1.8, glow: 0.35 });
    // đèn bệ cố định, không nằm trong danh sách nhấp nháy, không có chóp đèn (Req 10.8)
    const kl = new THREE.SpotLight(0xe6ece2, 22, 5, 0.42, 0.6, 1.5);
    kl.position.set(s * 1.0, 3.7, z + 0.9);
    kl.target.position.set(s * 1.72, 1.9, z);
    scene.add(kl, kl.target);
  }
  statue(1, -2.2, 'spear'); statue(-1, -9.0, 'axe');

  const fountainStart = scene.children.length;
  // bồn đá/đài phun nước giữa lối đi, sau mọi điểm CAM2_POSITIONS (z ≥ -13) để không che Wax_Figure
  const FZ = -15.2;
  add(new THREE.CylinderGeometry(0.98, 1.0, 0.08, 24), marbleMat, 0, 0.04, FZ);
  add(new THREE.CylinderGeometry(0.8, 0.74, 0.5, 24), marbleMat, 0, 0.33, FZ);
  add(new THREE.TorusGeometry(0.8, 0.06, 6, 24), marbleMat, 0, 0.58, FZ).rotation.x = Math.PI / 2;
  add(new THREE.CircleGeometry(0.76, 20), new THREE.MeshStandardMaterial({ color: 0x1c2020, roughness: 0.08, metalness: 0.4 }), 0, 0.52, FZ).rotation.x = -Math.PI / 2;
  add(new THREE.CylinderGeometry(0.09, 0.15, 0.85, 12), marbleMat, 0, 0.95, FZ);
  add(new THREE.CylinderGeometry(0.38, 0.2, 0.14, 18), marbleMat, 0, 1.4, FZ);
  add(new THREE.TorusGeometry(0.38, 0.03, 6, 18), marbleMat, 0, 1.47, FZ).rotation.x = Math.PI / 2;
  add(new THREE.SphereGeometry(0.08, 10, 8), marbleMat, 0, 1.58, FZ);

  const fountainCode = scene.children.slice(fountainStart);
  loadProp('Fountain').then((src) => { if (src) fountainCode.forEach((o) => { o.visible = false; }); });
  placeProp(scene, 'Fountain', { x: 0, z: FZ, s: 0.0085, glow: 0.45 });

  // bệ trưng bày có hộp kính ở giữa, phía sau bồn đá. Tách riêng khỏi fountainCode (lỗi cũ: biến cờ của
  // Fountain từng vô tình kiểm soát luôn việc ẩn bệ này, không liên quan tới Fountain.glb).
  const PZ = -17.4;
  const pedestalStart = scene.children.length;
  add(box(0.7, 1.05, 0.7), plinthMat, 0, 0.525, PZ);
  add(box(0.8, 0.06, 0.8), trimMat, 0, 1.08, PZ);
  const caseGeo = box(0.6, 0.55, 0.6);
  add(caseGeo, new THREE.MeshStandardMaterial({ color: 0xd0d8d8, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.1, depthWrite: false }), 0, 1.385, PZ);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(caseGeo), new THREE.LineBasicMaterial({ color: 0x8a8a86 }));
  edges.position.set(0, 1.385, PZ); scene.add(edges);
  add(new THREE.SphereGeometry(0.12, 12, 10), marbleMat, 0, 1.35, PZ).scale.set(0.85, 1.1, 0.9); // tượng bán thân nhỏ
  add(box(0.18, 0.12, 0.14), marbleMat, 0, 1.17, PZ);
  // BustPedestal.glb (antique_classical_pedestal_stands_type_d, biến thể Austere 01, kích thước thật
  // 0,61 × 0,854 × 0,61 m) thay khối bệ + hộp kính + tượng nhỏ dựng bằng code khi nạp xong.
  const pedestalCode = scene.children.slice(pedestalStart);
  loadProp('BustPedestal').then((src) => { if (src) pedestalCode.forEach((o) => { o.visible = false; }); });
  placeProp(scene, 'BustPedestal', { x: 0, z: PZ, s: 1.2, glow: 0.4 });
  placeProp(scene, 'Vitrine', { x: 0, z: PZ, s: 0.5, glow: 0.45 });

  // cửa đôi cuối hành lang
  add(box(1.9, 2.9, 0.12), frameMat, 0, 1.45, Z1 + 0.05);
  for (const sx of [-1, 1]) add(box(0.78, 2.7, 0.06), doorMat, sx * 0.4, 1.38, Z1 + 0.13);

  // ánh sáng: ambient yếu + 4 spotlight treo dưới đỉnh vòm (nhấp nháy như cũ)
  scene.add(new THREE.AmbientLight(0x5c6660, 1.0));
  const lights = [];
  [0.5, -4.5, -9.5, -14.5].forEach((z) => {
    const l = new THREE.SpotLight(0xe6ece2, 80, 13, 0.62, 0.55, 1.5);
    l.position.set(0, 4.3, z); l.target.position.set(0, 0, z - 1.2); scene.add(l, l.target);
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.65, 6), ironMat, 0, 4.72, z);
    add(new THREE.CylinderGeometry(0.06, 0.16, 0.22, 12, 1, true), ironMat, 0, 4.32, z);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xf2f4ee });
    add(new THREE.CircleGeometry(0.14, 12), bulbMat, 0, 4.22, z).rotation.x = Math.PI / 2;
    lights.push({ l, bulbMat });
  });
  const stepDust = makeDust(scene, 160, HW * 2, 4.5, 20, -18, 4);

  // Dạng 'parts' rải bộ phận tới ~0,9 m quanh điểm đặt, chân tay nằm ngang dài thêm tới ~0,9 m, nên ở điểm sát tường
  // ([0.9,-6.5], [-0.9,-8]) có thể lấn vào vùng Knight_Statue (|x| ≥ 1.39). Dịch bộ phận nào vượt PARTS_XMAX về phía lối đi
  // (Req 10.10, không đổi CAM2_POSITIONS).
  const PARTS_XMAX = 1.3;
  const partBox = new THREE.Box3(), partQ = new THREE.Quaternion(), partD = new THREE.Vector3();
  function keepPartsOffPlinths(g) {
    g.updateMatrixWorld(true);
    g.getWorldQuaternion(partQ).invert();
    for (const part of g.children) {
      if (!part.visible) continue;
      partBox.setFromObject(part);
      const dx = partBox.max.x > PARTS_XMAX ? PARTS_XMAX - partBox.max.x : partBox.min.x < -PARTS_XMAX ? -PARTS_XMAX - partBox.min.x : 0;
      if (dx) { part.position.add(partD.set(dx, 0, 0).applyQuaternion(partQ)); part.updateMatrixWorld(true); }
    }
  }

  // Wax_Figure của Anomaly CAM 2: dựng lại khi key variant đổi, gỡ khi variant null
  let fig = null, figKey = null;
  function setVariant(vr) {
    const key = vr ? `${vr.age}|${vr.sex}|${vr.form}|${vr.pos}` : null;
    if (key === figKey) return;
    figKey = key;
    if (fig) { scene.remove(fig.group); fig.dispose(); fig = null; }
    if (!vr) return;
    const p = CAM2_POSITIONS[vr.pos] ?? CAM2_POSITIONS[0];
    let h = 7; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) | 0;
    fig = createWaxFigure({ age: vr.age, sex: vr.sex, form: vr.form, seed: (Math.abs(h) % 9973) + 1 });
    fig.group.position.set(p[0], 0, p[1]);
    fig.group.rotation.y = Math.atan2(camera.position.x - p[0], camera.position.z - p[1]); // nhìn về camera
    if (vr.form === 'parts') keepPartsOffPlinths(fig.group);
    scene.add(fig.group);
  }

  const roamFigure = makeRoamFigure(scene, camera, [0.3, -4.5], 22, renderer, 'mandelaL'); // giữa hành lang

  // ---- Passing_Shadow (Req 27.5, design 19.5): bóng đen đi từ khe cửa trái hé sang cửa phải ----
  // Không phải Anomaly: không có Visibility, không nhấp nháy (an toàn với Reduced_Flash_Mode), chỉ theo state.passer.t (0–4 s).
  // Đường đi so với bảng 19.5 đã dời nhẹ để không xuyên vật: P1 bước ra phía lối đi, tránh đầu Rope_Barrier (x −1,81..−1,59;
  // z −7,1..−4,5). Điểm chờ (1,1; −7,2) cách bản lề phải 1,26 m, ngoài cung quét của cánh (0,96 m) nên cánh mở không xuyên
  // qua người; từ đó đi sau cánh đang mở 70° vào ô cửa (2,3; −7,2).
  const PS_H = 1.8;
  const PS_PATH = [[-2.0, -4.1], [-1.25, -4.2], [0, -5.4], [1.1, -7.2], [2.3, -7.2]].map(([x, z]) => new THREE.Vector2(x, z));
  const PS_ARC = [0]; for (let i = 1; i < PS_PATH.length; i++) PS_ARC.push(PS_ARC[i - 1] + PS_PATH[i].distanceTo(PS_PATH[i - 1]));
  const PS_KNOT = [[0, 0.4, 0, 1], [0.4, 2.6, 1, 3], [2.6, 3.2, 3, 4]]; // [t0, t1, điểm đầu, điểm cuối]: mỗi đoạn ease in-out
  const PS_DOOR = rad(70);
  const psMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 1, metalness: 0, emissive: 0x000000 });
  const blacken = (root) => root.traverse((o) => { if (o.isMesh) { o.material = psMat; o.castShadow = false; } });
  const ps = new THREE.Group(); ps.visible = false; scene.add(ps);
  const psFallback = createMannequin();
  psFallback.group.scale.setScalar(PS_H / Math.max(0.01, new THREE.Box3().setFromObject(psFallback.group).max.y));
  blacken(psFallback.group); ps.add(psFallback.group);
  let psWalk = null; // (dist) => đặt dáng Walk theo quãng đường
  tryLoadGlb(import.meta.env.BASE_URL + 'assets/rigged/creepy_mannequin.glb')
    .then((r) => r || tryLoadGlb(import.meta.env.BASE_URL + 'assets/props/creepy_mannequin.glb')).then((src) => {
    if (!src) return;
    const g = cloneSkinned(src);
    const b = new THREE.Box3().setFromObject(g);
    const s = PS_H / Math.max(0.01, b.max.y - b.min.y);
    g.scale.setScalar(s);
    g.position.set(-(b.min.x + b.max.x) / 2 * s, -b.min.y * s, -(b.min.z + b.max.z) / 2 * s);
    g.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; });
    blacken(g);
    ps.clear(); ps.add(g);
    const wc = (src.animations || []).find((c) => c.name === 'Walk');
    if (!wc) return;
    let rig = null; g.traverse((o) => { if (o.userData?.walk_speed && !rig) rig = o; });
    const mixer = new THREE.AnimationMixer(g), act = mixer.clipAction(wc); act.play();
    const speed = (rig?.userData.walk_speed ?? 0.8) * s, cycle = rig?.userData.walk_cycle ?? wc.duration; // walk-by-distance như createCam5
    psWalk = (dist) => { act.time = (dist / speed) % cycle; mixer.update(0); };
  });
  const _psA = new THREE.Vector2(), _psB = new THREE.Vector2();
  function psPoint(d, out) { // điểm trên đường gấp khúc ở quãng đường d
    d = Math.max(0, Math.min(PS_ARC[PS_ARC.length - 1], d));
    let i = 1; while (i < PS_ARC.length - 1 && PS_ARC[i] < d) i++;
    const k = (d - PS_ARC[i - 1]) / Math.max(1e-6, PS_ARC[i] - PS_ARC[i - 1]);
    return out.lerpVectors(PS_PATH[i - 1], PS_PATH[i], k);
  }
  function psDist(t) { // quãng đường đã đi tại t
    for (const [t0, t1, a, b] of PS_KNOT) if (t < t1) return PS_ARC[a] + (PS_ARC[b] - PS_ARC[a]) * ease(Math.max(0, (t - t0) / (t1 - t0)));
    return PS_ARC[PS_ARC.length - 1];
  }
  function psDoor(t) { // 0..1 độ mở cửa phải
    if (t < 2.2) return 0;
    if (t < 2.7) return ease((t - 2.2) / 0.5);
    if (t < 3.2) return 1;
    if (t < 3.9) return 1 - ease((t - 3.2) / 0.7);
    return 0;
  }
  function updatePasser(p) {
    const t = p ? p.t : -1;
    const k = p ? psDoor(t) : 0;
    rightHinge.rotation.y = PS_DOOR * k;
    rightVoid.visible = k > 0;
    const d = p ? psDist(t) : 0;
    psPoint(d, _psA);
    ps.visible = !!p && t < 3.2 && _psA.x <= 2.15;
    if (!ps.visible) return;
    ps.position.set(_psA.x, 0, _psA.y);
    // hướng mặt theo tiếp tuyến (lấy hai điểm cách ±0,2 m cho mượt ở góc gấp)
    psPoint(d + 0.2, _psB); psPoint(d - 0.2, _psA);
    ps.rotation.y = Math.atan2(_psB.x - _psA.x, _psB.y - _psA.y);
    psWalk?.(d);
  }

  const cctv = makeCctv(renderer, scene, camera);
  function render(v, t, active, state) {
    setVariant(state === undefined ? (v > 0.01 ? CAM2_DEFAULT_VARIANT : null) : (state?.variant ?? null));
    updatePasser(state?.passer ?? null);
    const roamFx = roamFigure(state?.roam ?? null);
    if (fig) fig.setOpacity(v);
    if (active) {
      lights.forEach(({ l, bulbMat }, i) => {
        const f = (0.86 + Math.sin(t * (17 + i * 5) + i) * 0.07) * (Math.sin(t * 23 + i) * Math.sin(t * 7.1) > 0.8 ? 0.5 : 1);
        l.intensity = 80 * f;
        bulbMat.color.setScalar(Math.min(1, 0.35 + 0.7 * f));
      });
      stepDust(t);
    }
    cctv.draw(active, roamFx.dark);
    return roamFx.dark; // độ tối khung, để main.js truyền cho makeMainCctv().render
  }
  return { ...cctv, ...view, scene, render };
}

// ====================== CAM 3: phòng tranh chân dung Victoria (Req 11, 14) ======================
// Góc phòng nhìn chéo từ trần: tường trái (x = -4) và tường sau (z = -4) treo dày CAM3_PORTRAITS chân dung.
// [tường, u (m tính từ góc), y tâm, rộng, cao, oval, kiểu người | 'scene'] (scene khớp CAM3_KINDS trong game.js)
const CAM3_LAYOUT = [
  ['L', 1.25, 1.8, 1.25, 1.85, false, 'woman'], // quý bà váy nhạt khổ lớn
  ['L', 2.75, 2.45, 0.78, 0.95, false, 'man'],
  ['L', 2.75, 1.2, 0.6, 0.76, true, 'woman'],
  ['L', 4.25, 1.85, 1.15, 1.0, false, 'scene'],
  ['L', 5.75, 2.4, 0.66, 0.84, true, 'man'],
  ['L', 5.75, 1.2, 0.72, 0.9, false, 'scene'],
  ['B', 1.3, 2.4, 0.7, 0.9, true, 'woman'],
  ['B', 1.3, 1.2, 0.72, 0.9, false, 'man'],
  ['B', 2.9, 1.8, 1.2, 1.7, false, 'man'], // quý ông áo tối ở giữa
  ['B', 4.4, 2.4, 1.0, 0.8, false, 'scene'],
  ['B', 4.4, 1.2, 0.6, 0.78, true, 'man'],
  ['B', 5.9, 1.8, 0.95, 1.3, false, 'scene'],
].slice(0, CAM3_PORTRAITS);
const CAM3_BORDER = 0.1; // bề rộng khung
const CAM3_SPOT = 55; // cường độ spotlight chiếu tranh, không còn emissive trên tranh (Req 11.15)
// Mắt trên Painting_Image cho Anomaly 'eyes' (Req 11.8, 11.11): bức → [{x, y, r}], x, y chuẩn hóa 0–1 theo canvas
// tranh sau fit cover, r theo cạnh ngắn. Bức chưa có mục ở đây dùng tranh canvas trong lúc Anomaly 'eyes' tồn tại.
// Đo trên ảnh cam3_pNN.png sau fit cover (task 22.4), mắt trái rồi mắt phải theo người xem.
export const CAM3_EYES = {
  0: [{ x: 0.489, y: 0.163, r: 0.009 }, { x: 0.531, y: 0.162, r: 0.009 }],
  1: [{ x: 0.472, y: 0.1625, r: 0.013 }, { x: 0.57, y: 0.161, r: 0.013 }],
  2: [{ x: 0.44, y: 0.342, r: 0.022 }, { x: 0.58, y: 0.342, r: 0.022 }],
  4: [{ x: 0.4425, y: 0.288, r: 0.0175 }, { x: 0.6175, y: 0.287, r: 0.0175 }],
  6: [{ x: 0.4415, y: 0.387, r: 0.021 }, { x: 0.575, y: 0.383, r: 0.021 }],
  7: [{ x: 0.45, y: 0.188, r: 0.009 }, { x: 0.508, y: 0.1865, r: 0.009 }],
  8: [{ x: 0.4867, y: 0.1245, r: 0.009 }, { x: 0.536, y: 0.123, r: 0.009 }],
  10: [{ x: 0.44, y: 0.294, r: 0.022 }, { x: 0.577, y: 0.298, r: 0.022 }],
};

// Fit cover: phủ kín ô (dx, dy, W, H), căn giữa, cắt phần thừa.
function drawCover(ctx, img, W, H, dx = 0, dy = 0) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const k = Math.max(W / iw, H / ih), sw = W / k, sh = H / k;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, dx, dy, W, H);
}
// Nạp ảnh bất đồng bộ như loadOverride; lỗi hoặc ảnh rỗng → null.
function loadAssetImage(name) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 8 ? img : null);
    img.onerror = () => resolve(null);
    img.src = `${import.meta.env.BASE_URL}assets/${name}.png`;
  });
}

// Hoa văn chạm trổ cho khung mạ vàng (nhân với màu 0xb8902a). strong: nền sáng hơn, nét chạm đậm hơn (CAM 3, Req 11.6).
function gildCanvas(strong = false) {
  const c = mkCanvas(128, 128), x = c.getContext('2d'), r = rng(71);
  x.fillStyle = strong ? '#f2e6c4' : '#d8ccae'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 9; i++) {
    x.strokeStyle = strong ? `rgba(34,20,4,${0.6 + r() * 0.35})` : `rgba(60,40,10,${0.35 + r() * 0.3})`; x.lineWidth = (strong ? 2.5 : 2) + r() * 3;
    x.beginPath(); const a = r() * 6; x.arc(r() * 128, r() * 128, 8 + r() * 18, a, a + 3); x.stroke();
  }
  x.strokeStyle = strong ? 'rgba(255,253,240,0.9)' : 'rgba(255,250,225,0.55)'; x.lineWidth = strong ? 2 : 1.5;
  for (let i = 0; i < 7; i++) { x.beginPath(); const a = r() * 6; x.arc(r() * 128, r() * 128, 6 + r() * 12, a, a + 2); x.stroke(); }
  x.fillStyle = strong ? 'rgba(30,18,4,0.7)' : 'rgba(40,25,5,0.45)'; x.fillRect(0, 0, 128, 6); x.fillRect(0, 122, 128, 6);
  grain(x, 128, 128, 72, 500, 0.2);
  return c;
}
// Giấy dán tường hoa văn damask.
function wallpaperCanvas() {
  const c = mkCanvas(256, 256), x = c.getContext('2d');
  x.fillStyle = '#4c4a42'; x.fillRect(0, 0, 256, 256);
  x.fillStyle = 'rgba(160,152,130,0.22)';
  const motif = (cx, cy) => {
    x.beginPath(); x.ellipse(cx, cy, 16, 32, 0, 0, 7); x.fill();
    for (const s of [-1, 1]) { x.beginPath(); x.ellipse(cx + s * 22, cy + 8, 11, 19, s * 0.6, 0, 7); x.fill(); }
    x.beginPath(); x.arc(cx, cy - 40, 7, 0, 7); x.fill();
  };
  for (const [cx, cy] of [[64, 70], [192, 70], [0, 198], [128, 198], [256, 198]]) motif(cx, cy);
  x.fillStyle = 'rgba(0,0,0,0.12)'; for (let i = 0; i < 256; i += 32) x.fillRect(i, 0, 2, 256);
  stains(x, 256, 256, 73, 10, '0,0,0', 0.35);
  grain(x, 256, 256, 74, 1500, 0.1);
  return c;
}
// Sàn gạch hoa văn: ô sáng/tối xen kẽ có hình thoi khảm.
function patternTileCanvas() {
  const c = mkCanvas(256, 256), x = c.getContext('2d');
  x.fillStyle = '#2a2926'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const ox = i * 128, oy = j * 128, light = (i + j) % 2 === 0, a = light ? '#8e8b82' : '#55534d', b = light ? '#3c3a36' : '#9a978e';
    x.fillStyle = a; x.fillRect(ox + 2, oy + 2, 124, 124);
    x.fillStyle = b; x.beginPath(); x.moveTo(ox + 64, oy + 16); x.lineTo(ox + 112, oy + 64); x.lineTo(ox + 64, oy + 112); x.lineTo(ox + 16, oy + 64); x.fill();
    x.fillStyle = a; x.beginPath(); x.arc(ox + 64, oy + 64, 14, 0, 7); x.fill();
  }
  stains(x, 256, 256, 75, 8, '0,0,0', 0.3);
  grain(x, 256, 256, 76, 1500, 0.08);
  return c;
}

// Vẽ một người Victoria (bán thân). Trả về vị trí mắt để vẽ lại đồng tử.
function drawSitter(x, cx, cy, s, sex, R, pale = false) {
  const H = x.canvas.height, SKIN = '#b4a690';
  const body = (col) => {
    x.fillStyle = col; x.beginPath();
    x.moveTo(cx - 70 * s, H); x.lineTo(cx - 50 * s, cy + 62 * s); x.quadraticCurveTo(cx, cy + 44 * s, cx + 50 * s, cy + 62 * s); x.lineTo(cx + 70 * s, H); x.fill();
  };
  if (sex === 'f') {
    const dress = pale ? '#cfcac0' : (R() < 0.5 ? '#1c1a1c' : '#3e383a');
    body(dress);
    x.fillStyle = dress;
    for (const sx of [-1, 1]) { x.beginPath(); x.ellipse(cx + sx * 50 * s, cy + 74 * s, 20 * s, 26 * s, sx * 0.3, 0, 7); x.fill(); } // tay áo phồng
    x.fillStyle = pale ? 'rgba(80,76,70,0.35)' : 'rgba(255,255,255,0.07)';
    for (let k = -2; k <= 2; k++) x.fillRect(cx + k * 15 * s, cy + 92 * s, 2 * s, H); // nếp váy
    if (pale || R() < 0.5) { // cổ áo khoét
      x.fillStyle = SKIN; x.beginPath(); x.moveTo(cx - 32 * s, cy + 56 * s); x.quadraticCurveTo(cx, cy + 86 * s, cx + 32 * s, cy + 56 * s); x.fill();
    } else { // cổ ren cao
      x.fillStyle = '#e4e0d6'; x.beginPath(); x.ellipse(cx, cy + 50 * s, 20 * s, 9 * s, 0, 0, 7); x.fill();
      x.fillStyle = '#2a2420'; x.beginPath(); x.arc(cx, cy + 60 * s, 4 * s, 0, 7); x.fill(); // trâm cài
    }
    x.fillStyle = '#100c0a'; x.beginPath(); x.ellipse(cx, cy - 4 * s, 31 * s, 36 * s, 0, 0, 7); x.fill(); // tóc sau
    for (const sx of [-1, 1]) { x.beginPath(); x.ellipse(cx + sx * 29 * s, cy + 14 * s, 7 * s, 15 * s, 0, 0, 7); x.fill(); } // lọn tóc
  } else {
    body(R() < 0.6 ? '#0e0e10' : '#26242a');
    x.fillStyle = '#d8d4ca'; x.beginPath(); x.moveTo(cx - 15 * s, cy + 54 * s); x.lineTo(cx + 15 * s, cy + 54 * s); x.lineTo(cx, cy + 120 * s); x.fill(); // sơ mi
    x.fillStyle = '#060606'; x.beginPath(); x.moveTo(cx - 13 * s, cy + 50 * s); x.lineTo(cx + 13 * s, cy + 62 * s); x.lineTo(cx + 13 * s, cy + 50 * s); x.lineTo(cx - 13 * s, cy + 62 * s); x.fill(); // nơ cổ
    x.strokeStyle = 'rgba(255,255,255,0.08)'; x.lineWidth = 2 * s;
    for (const sx of [-1, 1]) { x.beginPath(); x.moveTo(cx + sx * 16 * s, cy + 56 * s); x.lineTo(cx + sx * 30 * s, H); x.stroke(); } // ve áo
  }
  x.fillStyle = SKIN; x.fillRect(cx - 9 * s, cy + 22 * s, 18 * s, 30 * s); // cổ
  x.beginPath(); x.ellipse(cx, cy, 24 * s, 31 * s, 0, 0, 7); x.fill(); // mặt
  x.fillStyle = 'rgba(0,0,0,0.16)'; x.beginPath(); x.ellipse(cx + 9 * s, cy + 2 * s, 14 * s, 28 * s, 0, 0, 7); x.fill(); // bóng má
  x.fillStyle = '#0e0b09';
  if (sex === 'f') {
    x.beginPath(); x.ellipse(cx, cy - 20 * s, 25 * s, 14 * s, 0, Math.PI, 0); x.fill(); // tóc rẽ ngôi giữa
    x.beginPath(); x.ellipse(cx, cy - 38 * s, 13 * s, 10 * s, 0, 0, 7); x.fill(); // búi tóc
  } else {
    x.beginPath(); x.ellipse(cx - 2 * s, cy - 18 * s, 27 * s, 17 * s, -0.1, Math.PI, 0); x.fill(); // tóc
    for (const sx of [-1, 1]) x.fillRect(cx + sx * 21 * s - 3 * s, cy - 14 * s, 6 * s, 26 * s); // tóc mai
    x.beginPath(); x.ellipse(cx, cy + 13 * s, 11 * s, 3.5 * s, 0, 0, 7); x.fill(); // ria
    if (R() < 0.45) { x.beginPath(); x.ellipse(cx, cy + 24 * s, 17 * s, 13 * s, 0, 0, Math.PI); x.fill(); } // râu cằm
  }
  x.strokeStyle = '#1a1410'; x.lineWidth = 2 * s;
  for (const sx of [-1, 1]) { x.beginPath(); x.moveTo(cx + sx * 4 * s, cy - 10 * s); x.lineTo(cx + sx * 15 * s, cy - 11 * s); x.stroke(); } // lông mày
  x.strokeStyle = 'rgba(40,30,24,0.6)'; x.beginPath(); x.moveTo(cx + 1 * s, cy - 2 * s); x.lineTo(cx + 2 * s, cy + 7 * s); x.stroke(); // mũi
  if (sex === 'f') { x.fillStyle = '#5a4238'; x.fillRect(cx - 6 * s, cy + 14 * s, 12 * s, 2.5 * s); } // môi
  return [-1, 1].map((sx) => ({ x: cx + sx * 9.5 * s, y: cy - 4 * s, r: s }));
}
function paintEyes(x, eyes, look) {
  for (const e of eyes) {
    x.fillStyle = '#ddd8cb'; x.beginPath(); x.ellipse(e.x, e.y, 5.2 * e.r, 2.8 * e.r, 0, 0, 7); x.fill();
    x.fillStyle = '#0a0908'; x.beginPath(); x.arc(e.x + look * 3 * e.r, e.y, 2.1 * e.r, 0, 7); x.fill();
  }
}
// Mắt CAM 3 (Req 11.6, 11.8): to, tròng trắng sáng viền đậm, đồng tử đen. look ∈ [-1; 1] dịch đồng tử
// ±30% độ rộng mắt; blink = mí mắt khép.
const CAM3_EYE_W = 6.2, CAM3_EYE_H = 3.4, CAM3_PUPIL = 2.4, CAM3_LOOK = 0.3;
function paintCam3Eyes(x, eyes, look = 0, blink = false) {
  for (const e of eyes) {
    const ew = CAM3_EYE_W * e.r, eh = CAM3_EYE_H * e.r;
    if (blink) {
      x.fillStyle = '#b4a690'; x.beginPath(); x.ellipse(e.x, e.y, ew, eh, 0, 0, 7); x.fill();
      x.strokeStyle = '#120d0a'; x.lineWidth = 1.2 * e.r;
      x.beginPath(); x.moveTo(e.x - ew, e.y); x.quadraticCurveTo(e.x, e.y + eh * 0.7, e.x + ew, e.y); x.stroke();
      continue;
    }
    x.save();
    x.beginPath(); x.ellipse(e.x, e.y, ew, eh, 0, 0, 7);
    x.fillStyle = '#f8f6ee'; x.fill();
    x.clip();
    const px = e.x + look * CAM3_LOOK * 2 * ew;
    x.fillStyle = '#000'; x.beginPath(); x.arc(px, e.y, CAM3_PUPIL * e.r, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(px + 0.7 * e.r, e.y - 0.8 * e.r, 0.55 * e.r, 0, 7); x.fill(); // ánh sáng
    x.restore();
    x.strokeStyle = '#120d0a'; x.lineWidth = 1.1 * e.r;
    x.beginPath(); x.ellipse(e.x, e.y, ew, eh, 0, 0, 7); x.stroke();
  }
}
// Canvas chân dung riêng cho mỗi bức: nền + người (chưa có đồng tử) và danh sách mắt.
// empty = chỉ có nền (khoảng trống khi hình nhân 'body' đã nhô ra khỏi khung).
// kind 'scene' = nội thất không người (fallback Scene_Painting); pose = tay giơ lên ngực (fallback Anomaly 'pose', Req 11.14).
function portraitFigure(seed, kind = 'woman', W = 256, H = 320, pale = false, empty = false, pose = false) {
  const base = mkCanvas(W, H), x = base.getContext('2d'), R = rng(seed);
  const tone = 36 + ((R() * 30) | 0);
  const g = x.createRadialGradient(W * 0.5, H * 0.36, 10, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
  g.addColorStop(0, `rgb(${tone + 40},${tone + 34},${tone + 26})`); g.addColorStop(1, '#0d0b09');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  if (R() < 0.5) { x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(W * (R() < 0.5 ? -0.05 : 0.72), 0, W * 0.33, H); } // rèm/cột nền
  let eyes = [];
  if (empty) {
    // bóng người mờ còn sót lại nơi nhân vật từng ngồi
    x.fillStyle = 'rgba(0,0,0,0.3)'; x.beginPath(); x.ellipse(W / 2, H * 0.62, W * 0.32, H * 0.42, 0, 0, 7); x.fill();
  } else if (kind === 'scene') {
    // sàn, cửa sổ, lò sưởi/tủ, ghế: các mảng lớn dễ đọc ở thang xám
    x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(0, H * 0.7, W, H * 0.3);
    x.fillStyle = 'rgba(210,200,180,0.55)'; x.fillRect(W * 0.12, H * 0.16, W * 0.22, H * 0.34);
    x.strokeStyle = 'rgba(20,14,10,0.8)'; x.lineWidth = 4 * (W / 256);
    x.strokeRect(W * 0.12, H * 0.16, W * 0.22, H * 0.34);
    x.beginPath(); x.moveTo(W * 0.23, H * 0.16); x.lineTo(W * 0.23, H * 0.5); x.moveTo(W * 0.12, H * 0.33); x.lineTo(W * 0.34, H * 0.33); x.stroke();
    x.fillStyle = '#2a201a'; x.fillRect(W * 0.5, H * 0.42, W * 0.36, H * 0.32);
    x.fillStyle = '#0a0806'; x.fillRect(W * 0.58, H * 0.52, W * 0.2, H * 0.22);
    x.fillStyle = '#1c1612'; x.beginPath(); x.ellipse(W * 0.3, H * 0.72, W * 0.12, H * 0.08, 0, 0, 7); x.fill();
    x.fillRect(W * 0.2, H * 0.56, W * 0.08, H * 0.16);
  } else if (kind === 'group') {
    const s = H / 300;
    eyes = [...drawSitter(x, W * 0.3, H * 0.34, s * 0.82, 'm', R), ...drawSitter(x, W * 0.7, H * 0.38, s * 0.78, 'f', R)];
    if (W > H) eyes.push(...drawSitter(x, W * 0.5, H * 0.62, s * 0.58, R() < 0.5 ? 'f' : 'm', R)); // đứa trẻ phía trước
  } else {
    const cx = W / 2, cy = H * 0.34, s = Math.min(W / 170, H / 280);
    eyes = drawSitter(x, cx, cy, s, kind === 'man' ? 'm' : 'f', R, pale);
    if (pose) { // tay phải gập lên, bàn tay đặt trước ngực
      x.strokeStyle = kind === 'man' ? '#18161a' : '#2e2a2c'; x.lineCap = 'round'; x.lineWidth = 18 * s;
      x.beginPath(); x.moveTo(cx - 52 * s, cy + 72 * s); x.lineTo(cx - 38 * s, cy + 128 * s); x.lineTo(cx + 4 * s, cy + 86 * s); x.stroke();
      x.fillStyle = '#b4a690'; x.beginPath(); x.ellipse(cx + 10 * s, cy + 80 * s, 10 * s, 8 * s, -0.6, 0, 7); x.fill();
      x.lineCap = 'butt';
    }
  }
  const k = W / 256; // giữ mật độ vết ố/nhiễu như canvas 256 px cũ
  stains(x, W, H, seed + 3, 16, '0,0,0', 0.3);
  grain(x, W, H, seed + 4, ((W * H) / (60 * k)) | 0, 0.12);
  x.strokeStyle = 'rgba(0,0,0,0.55)'; x.lineWidth = 10 * k; x.strokeRect(0, 0, W, H);
  return { base, eyes };
}

export function createCam3(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050604);
  scene.fog = new THREE.Fog(0x050604, 10, 24); // Req 21.9
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 40);
  camera.position.set(3.2, 3.15, 3.2); // góc trần
  camera.lookAt(-2.4, 1.35, -2.4);
  const view = makeView(camera);

  const RW = 4, WH = 3.6; // phòng x,z ∈ [-4; 4]
  const add = (geo, mat, x, y, z, parent = scene) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  const paperMat = new THREE.MeshStandardMaterial({ map: ctex(wallpaperCanvas(), 8, 3.6), roughness: 0.95 });
  const woodMat = new THREE.MeshStandardMaterial({ map: ctex(woodCanvas('#2a1d12'), 2, 1), roughness: 0.6 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x1a120b, roughness: 0.55 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x8a867c, roughness: 0.8 });
  // khung vàng sáng hơn tường, hoa văn đậm (Req 11.6)
  const gildMat = new THREE.MeshStandardMaterial({ map: ctex(gildCanvas(true), 2, 2), color: 0xe0b848, roughness: 0.35, metalness: 0.3, emissive: 0x3a2c0e });
  const gildDeep = new THREE.MeshStandardMaterial({ map: ctex(gildCanvas(true), 1, 1), color: 0xa88030, roughness: 0.45, metalness: 0.3, emissive: 0x1c1406 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.45, metalness: 0.6 });

  // sàn, trần, hai tường, chân tường ốp gỗ, gờ trần
  const floor = add(new THREE.PlaneGeometry(RW * 2, RW * 2), new THREE.MeshStandardMaterial({ map: ctex(patternTileCanvas(), 8, 8), roughness: 0.2, metalness: 0.3 }), 0, 0, 0);
  floor.rotation.x = -Math.PI / 2;
  add(new THREE.PlaneGeometry(RW * 2, RW * 2), new THREE.MeshStandardMaterial({ color: 0x0c0c0b, roughness: 1 }), 0, WH, 0).rotation.x = Math.PI / 2;
  add(new THREE.PlaneGeometry(RW * 2, WH), paperMat, 0, WH / 2, -RW);
  add(new THREE.PlaneGeometry(RW * 2, WH), paperMat, -RW, WH / 2, 0).rotation.y = Math.PI / 2;
  add(box(RW * 2, 0.6, 0.04), woodMat, 0, 0.3, -RW + 0.02); add(box(0.04, 0.6, RW * 2), woodMat, -RW + 0.02, 0.3, 0);
  add(box(RW * 2, 0.05, 0.07), darkWood, 0, 0.62, -RW + 0.035); add(box(0.07, 0.05, RW * 2), darkWood, -RW + 0.035, 0.62, 0);
  add(box(RW * 2, 0.16, 0.12), trimMat, 0, WH - 0.08, -RW + 0.06); add(box(0.12, 0.16, RW * 2), trimMat, -RW + 0.06, WH - 0.08, 0);
  add(box(RW * 2, 0.03, 0.04), gildDeep, 0, 3.12, -RW + 0.02); add(box(0.04, 0.03, RW * 2), gildDeep, -RW + 0.02, 3.12, 0); // thanh treo tranh

  // Bệ đá + bức tượng bảo tàng ở góc phòng, cạnh chân dung (đồ tải từ MuseumAsset)
  tryLoadGlb(import.meta.env.BASE_URL + 'assets/props/Pedestal.glb').then((src) => {
    if (!src) return;
    const g = src.clone(true); g.scale.setScalar(1.3); g.position.set(2.7, 0, 2.7); scene.add(g);
  });
  tryLoadGlb(import.meta.env.BASE_URL + 'assets/props/Sculpture1.glb').then((src) => {
    if (!src) return;
    const g = src.clone(true); g.scale.setScalar(1.3); g.position.set(2.7, 1.03 * 1.3, 2.7); scene.add(g);
  });
  // Thêm đồ bảo tàng tải về: cột góc, ghế dài giữa phòng, bục + tượng có dây chắn, bàn kính kim cương, kim tự tháp, bảng triển lãm
  placeProp(scene, 'Column', { x: -3.5, z: -3.5, s: 1.1, glow: 0.4 }); placeProp(scene, 'Column', { x: 3.5, z: -3.5, s: 1.1, glow: 0.4 });
  placeProp(scene, 'Bench', { x: 0.3, z: 0.2, ry: 0.2, s: 1.2, glow: 0.4 });
  placeProp(scene, 'StoneSlab', { x: -1.6, z: -1.3, s: 1, glow: 0.4 }); placeProp(scene, 'Sculpture', { x: -1.6, y: 0.12, z: -1.3, ry: 0.5, glow: 0.4 });
  placeProp(scene, 'RopeBarrierFull', { x: -1.6, z: -1.3, s: 1.05, glow: 0.4 });
  placeProp(scene, 'Table', { x: 1.1, z: -2.2, ry: 0.15, s: 1.3, glow: 0.4 });
  placeProp(scene, 'GlassBox', { x: 1.1, y: 0.75, z: -2.2, ry: 0.15, s: 1, glow: 0.4 }); placeProp(scene, 'Diamond', { x: 1.1, y: 0.75, z: -2.2, s: 0.6, glow: 0.6 });
  placeProp(scene, 'Piramid', { x: -3.3, z: 1.6, s: 0.8, glow: 0.4 });
  placeProp(scene, 'ExhibitPanel2', { x: 0.7, z: -3.6, s: 1.2, glow: 0.4 });
  const cornerLight = new THREE.SpotLight(0xd8e0d4, 16, 5, 0.55, 0.6, 1.4);
  cornerLight.position.set(2.0, 3.4, 2.0); cornerLight.target.position.set(2.7, 1.4, 2.7); scene.add(cornerLight, cornerLight.target);

  // ---- 12 chân dung, mỗi bức một canvas riêng ----
  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() ?? 4;
  const torusGeo = new THREE.TorusGeometry(0.5, 0.09, 8, 40), discGeo = new THREE.CircleGeometry(0.5, 40);
  const portraits = CAM3_LAYOUT.map(([wall, u, y, w, h, oval, kind], i) => {
    const group = new THREE.Group();
    if (wall === 'B') group.position.set(-RW + u, y, -RW + 0.04);
    else { group.position.set(-RW + 0.04, y, -RW + u); group.rotation.y = Math.PI / 2; }
    scene.add(group);
    // canvas theo đúng tỉ lệ khung, cạnh ngắn 512 (Req 11.6) để Painting_Image fit cover không bị méo
    const ar = h / w;
    const W = ar >= 1 ? 512 : Math.round(512 / ar);
    const H = ar >= 1 ? Math.round(512 * ar) : 512;
    const fig = portraitFigure(31 + i * 17, kind, W, H);
    const cv = mkCanvas(W, H), ctx = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv);
    // Không đặt colorSpace = SRGB: ColorManagement tắt + output Linear, texture SRGB8 sẽ bị giải mã gamma làm tối tranh.
    tex.anisotropy = maxAniso;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    // chỉ spotlight chiếu sáng, không emissive (Req 11.15)
    const picMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0 });
    const B = CAM3_BORDER;
    if (oval) {
      add(torusGeo, gildMat, 0, 0, 0.03, group).scale.set(w + B * 0.6, h + B * 0.6, 1);
      add(discGeo, picMat, 0, 0, 0.032, group).scale.set(w + B * 0.3, h + B * 0.3, 1);
    } else {
      add(box(w + B * 2, h + B * 2, 0.06), gildMat, 0, 0, 0, group);
      add(box(w + B * 0.8, h + B * 0.8, 0.085), gildDeep, 0, 0, 0, group); // gờ trong
      add(new THREE.PlaneGeometry(w, h), picMat, 0, 0, 0.045, group);
    }
    const home = { pos: group.position.clone(), quat: group.quaternion.clone() };
    return {
      i, group, home, w, h, oval, kind, fw: w + B * 2, fh: h + B * 2, W, H, fig, cv, ctx, tex,
      woman: null, empty: null, posed: null, mode: null,
      img: null, // Painting_Image đã nạp: { base, pose, intruder } (null = chưa có/lỗi → tranh canvas)
      eyeSkin: null, // mắt trên ảnh (px) kèm màu da lấy mẫu: [{ x, y, r, col }]
    };
  });
  // Mắt của Painting_Image (CAM3_EYES) quy ra px, lấy mẫu màu da trung bình trong vành 1,4r–2r (một lần lúc nạp).
  function sampleEyeSkin(p) {
    const list = CAM3_EYES[p.i];
    if (!list?.length || !p.img?.base) return null;
    try {
      const c = mkCanvas(p.W, p.H), x = c.getContext('2d');
      drawCover(x, p.img.base, p.W, p.H);
      const data = x.getImageData(0, 0, p.W, p.H).data, S = Math.min(p.W, p.H);
      return list.map((e) => {
        const ex = e.x * p.W, ey = e.y * p.H, r = e.r * S, R2 = 2 * r;
        let n = 0, cr = 0, cg = 0, cb = 0;
        for (let yy = Math.max(0, Math.floor(ey - R2)); yy <= Math.min(p.H - 1, Math.ceil(ey + R2)); yy++) {
          for (let xx = Math.max(0, Math.floor(ex - R2)); xx <= Math.min(p.W - 1, Math.ceil(ex + R2)); xx++) {
            const d = Math.hypot(xx - ex, yy - ey);
            if (d < 1.4 * r || d > R2) continue;
            const o = (yy * p.W + xx) * 4; cr += data[o]; cg += data[o + 1]; cb += data[o + 2]; n++;
          }
        }
        const col = n ? `rgb(${(cr / n) | 0},${(cg / n) | 0},${(cb / n) | 0})` : '#b4a690';
        return { x: ex, y: ey, r, col };
      });
    } catch { return null; }
  }
  // Nội dung bình thường của bức (ảnh gốc hoặc tranh canvas), vẽ phủ ô (dx, dy, W, H).
  function drawNormal(ctx, p, W = p.W, H = p.H, dx = 0, dy = 0) {
    if (p.img?.base) drawCover(ctx, p.img.base, W, H, dx, dy);
    else ctx.drawImage(p.fig.base, dx, dy, W, H);
  }
  // Vẽ nội dung bức tranh. Chỉ vẽ lại khi key đổi.
  // 'n' bình thường | 'w' Painting_Woman | 'b' nền cho Anomaly 'body' | 'e' mắt (look ∈ [-1; 1] lượng tử 1/8, blink)
  // 'p' đổi tư thế, 'i' nhân vật xâm nhập (q = alpha lượng tử 1/8) | src = bức nguồn cho 'i'.
  function paint(p, mode, look = 0, blink = false, q = 0, src = null) {
    const key = mode === 'e' ? `e${look}${blink ? 'b' : ''}` : mode === 'p' || mode === 'i' ? `${mode}${q}` : mode;
    if (p.mode === key) return;
    p.mode = key;
    const x = p.ctx, W = p.W, H = p.H, im = p.img;
    x.save();
    if (p.oval) { // giữ clip oval: ngoài elip tô tối, nội dung chỉ trong elip
      x.fillStyle = '#0d0b09'; x.fillRect(0, 0, W, H);
      x.beginPath(); x.ellipse(W / 2, H / 2, W / 2, H / 2, 0, 0, 7); x.clip();
    }
    if (mode === 'w') {
      const f = (p.woman ??= portraitFigure(900 + p.i * 7, 'woman', W, H, true));
      x.drawImage(f.base, 0, 0); paintCam3Eyes(x, f.eyes);
    } else if (mode === 'b') {
      if (im?.base) { // tranh mờ 50% trên nền tối khi hình nhân đã nhô ra
        x.fillStyle = '#0d0b09'; x.fillRect(0, 0, W, H);
        x.globalAlpha = 0.5; drawCover(x, im.base, W, H); x.globalAlpha = 1;
      } else {
        const f = (p.empty ??= portraitFigure(31 + p.i * 17, p.kind, W, H, false, true));
        x.drawImage(f.base, 0, 0);
      }
    } else if (mode === 'e') {
      if (im?.base && p.eyeSkin) {
        drawCover(x, im.base, W, H);
        for (const e of p.eyeSkin) { // xóa mắt gốc bằng màu da, rồi vẽ tròng trắng và đồng tử dịch ngang
          x.fillStyle = e.col; x.beginPath(); x.arc(e.x, e.y, 1.1 * e.r, 0, 7); x.fill();
          x.fillStyle = '#f2efe6'; x.beginPath(); x.arc(e.x, e.y, e.r, 0, 7); x.fill();
          x.fillStyle = '#050505'; x.beginPath(); x.arc(e.x + 0.3 * e.r * look, e.y, 0.45 * e.r, 0, 7); x.fill();
        }
      } else { x.drawImage(p.fig.base, 0, 0); paintCam3Eyes(x, p.fig.eyes, look, blink); } // chưa có CAM3_EYES / ảnh
    } else if (mode === 'p') {
      if (im?.base && im.pose) {
        drawCover(x, im.base, W, H);
        x.globalAlpha = q; drawCover(x, im.pose, W, H);
      } else { // tranh canvas đổi góc tay (Req 11.14)
        const f = (p.posed ??= portraitFigure(31 + p.i * 17, p.kind, W, H, false, false, true));
        x.drawImage(p.fig.base, 0, 0);
        x.globalAlpha = q; x.drawImage(f.base, 0, 0); x.globalAlpha = 1;
        paintCam3Eyes(x, p.fig.eyes);
      }
    } else if (mode === 'i') {
      drawNormal(x, p);
      if (!im?.base) paintCam3Eyes(x, p.fig.eyes);
      if (im?.base && im.intruder) { x.globalAlpha = q; drawCover(x, im.intruder, W, H); }
      else if (src && q > 0) { // fallback: nhân vật bức nguồn thu nhỏ 35%, mặt nạ elip, góc dưới phải
        const dw = 0.35 * W, dh = Math.min(0.6 * H, (dw * src.H) / src.W), dx = W - dw - 0.05 * W, dy = H - dh - 0.05 * H;
        x.save();
        x.beginPath(); x.ellipse(dx + dw / 2, dy + dh / 2, dw / 2, dh / 2, 0, 0, 7); x.clip();
        x.globalAlpha = q; drawNormal(x, src, dw, dh, dx, dy);
        x.restore();
      }
    } else {
      drawNormal(x, p);
      if (!im?.base) paintCam3Eyes(x, p.fig.eyes);
    }
    x.restore();
    p.tex.needsUpdate = true;
  }
  portraits.forEach((p) => paint(p, 'n'));
  // Nạp Painting_Image bất đồng bộ (Req 11.9, 11.14); lỗi ảnh gốc → giữ tranh canvas.
  portraits.forEach((p) => {
    const nn = `cam3_p${String(p.i).padStart(2, '0')}`, scene3 = CAM3_KINDS[p.i] === 'scene';
    Promise.all([loadAssetImage(nn), scene3 ? null : loadAssetImage(`${nn}_pose`), scene3 ? loadAssetImage(`${nn}_intruder`) : null])
      .then(([base, pose, intruder]) => {
        if (!base) return;
        p.img = { base, pose, intruder };
        p.eyeSkin = sampleEyeSkin(p);
        p.mode = null; // xóa cache paint
        paint(p, 'n');
        // bức nguồn của intrude đổi nội dung → buộc bức đích vẽ lại
        for (const [dst, s] of Object.entries(CAM3_INTRUDER_SRC)) if (s === p.i) portraits[dst].mode = null;
      });
  });

  // ---- Ma-nơ-canh trọc đầu, da nhợt, không áo nhô ra khỏi khung (Anomaly 'body', Req 11.7) ----
  // Dựng một lần từ createMannequin, chỉ giữ phần thân trên (bỏ chân, hông); gắn vào a.group khi cần.
  const lean = createMannequin({ tall: 1, tone: 0xeeebe2 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xeeebe2, roughness: 0.5, metalness: 0, emissive: 0x2a2924 });
  const joint = new THREE.MeshStandardMaterial({ color: 0x8c8980, roughness: 0.6 });
  const rig = new THREE.Group();
  {
    const g = lean.group;
    g.children.slice().forEach((c) => { if (c.isMesh && c.position.y < 1.0) c.removeFromParent(); }); // hông
    g.children.slice().forEach((c) => { if (!c.isMesh && c.position.y < 1.0) c.removeFromParent(); }); // hai chân
    g.traverse((o) => { if (o.isMesh) o.material = o.material.roughness === 0.7 ? joint : skin; }); // jmat có roughness 0.7
    // hốc mắt và miệng tối trên đầu trọc
    const dark = new THREE.MeshBasicMaterial({ color: 0x0a0908 });
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), dark); e.position.set(sx * 0.036, 0.1, 0.096); e.scale.z = 0.4; lean.head.add(e); }
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), dark); mouth.position.set(0, 0.035, 0.095); mouth.scale.set(1, 1.5, 0.4); lean.head.add(mouth);
    // ngón tay
    for (const side of ['L', 'R']) {
      for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(limbGeo(0.08, 0.011), skin); f.position.set((k - 1.5) * 0.02, -0.035, 0.01); f.rotation.z = (k - 1.5) * 0.14; lean.arms[side].hand.add(f); }
    }
    g.position.y = -1.0; // gốc rig = eo (y 1.0 của ma-nơ-canh)
    rig.add(g);
  }
  rig.visible = false;
  let rigHost = null;
  // Bóng ma bước ra từ bức tranh: cô gái váy trắng dính máu (rigged/Ghost_Girl.glb, có xương + clip Idle/Walk/Reach).
  // Gốc rig = eo; phần dưới eo bị cắt bằng mặt phẳng clip để không lòi ra dưới khung tranh.
  let ghostMixer = null, ghostCur = null; const ghostActs = {}; const ghostPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  renderer.localClippingEnabled = true;
  tryLoadGlb(import.meta.env.BASE_URL + 'assets/rigged/Ghost_Girl.glb').then((src) => {
    if (!src) return;
    const g0 = cloneSkinned(src);
    g0.scale.setScalar(1.7); // model rigged cao 1,0 m, chân ở y = 0
    const g = new THREE.Group(); g.add(g0); g.position.y = -0.95;
    g.traverse((o) => {
      if (o.isSkinnedMesh) o.frustumCulled = false;
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      o.material = o.material.clone(); o.material.clippingPlanes = [ghostPlane];
      if (o.material.map && o.material.isMeshStandardMaterial) { o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = 0.55; }
    });
    ghostMixer = new THREE.AnimationMixer(g0);
    for (const c of src.animations || []) ghostActs[c.name] = ghostMixer.clipAction(c);
    lean.group.visible = false;
    rig.add(g);
  });

  // ---- ray đèn hình chữ L trên trần, 4 spotlight chiếu lên hai tường + 1 đèn ở góc ----
  const TR = -2.5, TY = WH - 0.05;
  add(box(0.06, 0.05, 5.2), ironMat, TR, TY, 0.1); add(box(5.2, 0.05, 0.06), ironMat, 0.1, TY, TR);
  const canGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.22, 12); canGeo.rotateX(Math.PI / 2);
  const lights = [];
  [[TR, TR, -RW + 1.1, -RW + 1.1, false], [TR, -0.4, -RW, -0.4, true], [TR, 1.5, -RW, 1.5, true], [-0.4, TR, -0.4, -RW, true], [1.5, TR, 1.5, -RW, true]].forEach(([x, z, tx, tz, real]) => {
    const g = new THREE.Group(); g.position.set(x, TY - 0.16, z); scene.add(g);
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 6), ironMat, x, TY - 0.07, z);
    const target = new THREE.Vector3(tx, 1.8, tz);
    g.lookAt(target);
    add(canGeo, ironMat, 0, 0, 0, g);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xf2f4ee });
    add(new THREE.CircleGeometry(0.065, 12), bulbMat, 0, 0, 0.112, g);
    if (!real) return;
    const l = new THREE.SpotLight(0xe6ece2, CAM3_SPOT, 9.5, 0.62, 0.6, 1.4);
    l.position.copy(g.position); l.target.position.copy(target); scene.add(l, l.target);
    lights.push({ l, bulbMat });
  });
  scene.add(new THREE.AmbientLight(0x66706a, 1.2));

  // ---- băng ghế bọc nệm giữa phòng ----
  const bench = new THREE.Group(); bench.position.set(-0.9, 0, -0.9); bench.rotation.y = Math.PI / 4; scene.add(bench);
  add(box(1.8, 0.12, 0.55), new THREE.MeshStandardMaterial({ color: 0x2a2224, roughness: 0.9 }), 0, 0.46, 0, bench);
  add(box(1.86, 0.05, 0.6), darkWood, 0, 0.385, 0, bench);
  for (const sx of [-0.8, 0.8]) for (const sz of [-0.24, 0.24]) add(box(0.06, 0.37, 0.06), darkWood, sx, 0.18, sz, bench);

  // ---- 2 tủ kính trưng bày búp bê Victoria ở hai góc gần camera ----
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xd0d8d8, transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.1, depthWrite: false });
  const caseGeo = box(0.7, 0.64, 0.7), edgeGeo = new THREE.EdgesGeometry(caseGeo), edgeMat = new THREE.LineBasicMaterial({ color: 0x9a9a94 });
  // đặt gần camera để không che các bức tranh thấp (tia nhìn tới đáy bức 5 và 11 đi qua phía trên/ngoài tủ)
  [[-1.5, 2.7, ['lady', 'gent']], [2.7, -1.5, ['lady']]].forEach(([x, z, kinds]) => {
    add(box(0.74, 0.8, 0.74), woodMat, x, 0.4, z);
    add(box(0.8, 0.05, 0.8), darkWood, x, 0.825, z);
    kinds.forEach((kind, k) => {
      const d = createMannequin({ kind, tone: 0xe0dcd2 });
      d.group.scale.setScalar(0.3);
      d.group.position.set(x + (kinds.length > 1 ? (k - 0.5) * 0.26 : 0), 0.85, z);
      poseMannequin(d, { shL: [0, 0.15], shR: [0, -0.15], elR: -0.5, yaw: Math.PI / 4 + (k - 0.5) * 0.4 });
      scene.add(d.group);
    });
    add(caseGeo, glassMat, x, 1.17, z);
    const e = new THREE.LineSegments(edgeGeo, edgeMat); e.position.set(x, 1.17, z); scene.add(e);
  });

  const dustTick = makeDust(scene, 140, 7, 3.4, 7, -4, 9);

  const roamFigure = makeRoamFigure(scene, camera, [0.7, 0.3], 33, renderer, 'mandelaR'); // giữa phòng, giữa camera và băng ghế

  // Ô nhỏ 384x216 như các cảnh khác; Main_Feed nét dùng makeMainCctv 1280x720 (Req 21.1).
  const cctv = makeCctv(renderer, scene, camera);
  function render(v, t, active, state) {
    const roamFx = roamFigure(state?.roam ?? null);
    // bản debug cũ không truyền state: coi như Anomaly 'eyes' ở bức 0
    const vr = state === undefined ? (v > 0.01 ? { type: 'eyes', a: 0, b: 1 } : null) : (state?.variant ?? null);
    const a = vr ? portraits[vr.a] : null, b = vr ? portraits[vr.b] : null;
    const painting = !!a && state?.stage === 'painting';
    // trả mọi bức về chỗ cũ rồi mới áp biến thể (Req 11.5, 14.5)
    for (const p of portraits) {
      p.group.position.copy(p.home.pos); p.group.quaternion.copy(p.home.quat); p.group.scale.setScalar(1);
      p.group.visible = p.i !== state?.paintingGone;
      if (p !== a) paint(p, 'n');
    }
    const body = !!a && !painting && vr.type === 'body' && v > 0.01;
    if (a) {
      const q = Math.round(Math.max(0, Math.min(1, v)) * 8) / 8; // alpha lượng tử 1/8: tối đa 9 khóa cache/bức
      if (painting) paint(a, 'w'); // Painting_Woman với mọi loại Anomaly, kể cả khi a là Scene_Painting (Req 14.1)
      else if (vr.type === 'eyes') {
        // đồng tử lượng tử hóa 1/8 để không vẽ lại canvas mỗi khung; v = 0 → đứng yên, không chớp
        const k = active ? Math.min(1, v) : 0;
        const look = Math.round(Math.sin(t * 2) * k * 8) / 8;
        if (a.img?.base && a.eyeSkin && k <= 0.01) paint(a, 'n'); // v = 0: giữ nguyên Painting_Image (Req 11.8)
        else paint(a, 'e', look, !a.img?.base && k > 0.01 && t % 4.3 < 0.16);
      } else if (vr.type === 'pose') paint(a, 'p', 0, false, q);
      else if (vr.type === 'intrude') paint(a, 'i', 0, false, q, portraits[vr.b ?? CAM3_INTRUDER_SRC[vr.a]] ?? null);
      else paint(a, body ? 'b' : 'n');
      if (vr.type === 'swap' && b && v > 0.5) { // đổi chỗ, thu/phóng cho vừa ô của bức kia
        a.group.position.copy(b.home.pos); a.group.quaternion.copy(b.home.quat); a.group.scale.setScalar(Math.min(b.fw / a.fw, b.fh / a.fh));
        b.group.position.copy(a.home.pos); b.group.quaternion.copy(a.home.quat); b.group.scale.setScalar(Math.min(a.fw / b.fw, a.fh / b.fh));
      }
    }
    rig.visible = body;
    if (body) {
      if (rigHost !== a) {
        rigHost = a; a.group.add(rig);
        // thân trên (eo→đỉnh đầu ≈ 0,77 m, vai rộng ≈ 0,5 m) vừa khung
        rig.scale.setScalar(Math.min(a.w * 1.5, (a.h * 0.9) / 0.77));
      }
      const e = ease(Math.min(1, v));
      const s = active ? Math.sin(t * 2.2) : 0, c = active ? Math.sin(t * 2.2 + 1.3) : 0;
      // eo ở mép dưới khung, nhô dọc pháp tuyến tường (+z của group) và nghiêng người ra phòng
      rig.position.set(0, -a.h * (a.oval ? 0.4 : 0.48), 0.04 + 0.3 * e * rig.scale.x);
      rig.rotation.set(0.5 * e, 0, 0.08 * s * e);
      if (ghostMixer) { // Walk khi đang bước ra, Idle khi đứng; thời gian tất định theo t
        const act = ghostActs[active && e > 0.05 ? 'Walk' : 'Idle'];
        if (act) { if (ghostCur !== act) { ghostMixer.stopAllAction(); act.play(); ghostCur = act; } const d = act.getClip().duration; act.time = ((t * 0.9) % d + d) % d; ghostMixer.update(0); }
        rig.updateMatrixWorld(true); ghostPlane.set(new THREE.Vector3(0, 1, 0), 0).applyMatrix4(rig.matrixWorld);
      }
      lean.head.rotation.set(lerp(0, -0.8, e) + 0.18 * c * e, 0.45 * s * e, 0.3 * c * e); // ngẩng lên, lắc đầu
      for (const [side, sx] of [['R', 1], ['L', -1]]) {
        const { sh, el, hand } = lean.arms[side], ph = side === 'R' ? 0 : Math.PI;
        const sw = active ? Math.sin(t * 2.2 + ph) : 0;
        // thân nghiêng 0,5 rad ra phòng; cánh tay chĩa xuống-ra trước, bàn tay thò xuống dưới mép khung; lắc ±0,4 rad
        // (xoay x âm đưa tay ra trước; tổng vai + thân ≈ -0,35 rad → tay chĩa xuống, hơi ra trước)
        sh.rotation.set(lerp(0, -0.85, e) + 0.4 * sw * e, 0, sx * (lerp(0.08, 0.4, e) + 0.3 * Math.max(0, sw) * e));
        el.rotation.set(lerp(0, -0.3, e) - 0.35 * sw * e, 0, 0); // khuỷu gập ±0,35 rad
        hand.rotation.set(lerp(0, 0.5, e) + 0.35 * sw * e, 0, sx * 0.3 * c * e);
      }
    }
    if (active) {
      lights.forEach(({ l, bulbMat }, i) => {
        const f = (0.9 + Math.sin(t * (13 + i * 4) + i) * 0.05) * (Math.sin(t * 21 + i * 2) * Math.sin(t * 6.3) > 0.85 ? 0.55 : 1);
        l.intensity = CAM3_SPOT * f;
        bulbMat.color.setScalar(Math.min(1, 0.35 + 0.7 * f));
      });
      dustTick(t);
    }
    cctv.draw(active, roamFx.dark);
    return roamFx.dark; // độ tối khung, để main.js truyền cho makeMainCctv().render
  }
  return { ...cctv, ...view, scene, render };
}

// ====================== CAM 5: phòng bảo vệ nhìn từ góc trần (đêm 3) ======================
// CAM 5 phải là CÙNG một phòng bảo vệ (createRoom), chỉ nhìn từ góc trần khác — không phải phòng dựng riêng.
// Các hằng số dưới đây sao y kích thước/vị trí tường, sàn, bàn và cột CRT của createRoom để hai cảnh khớp nhau.
const ROOM_W = 6.4, ROOM_FLOOR_Z = 0.3; // createRoom: wall(W=6.4,...), floor z=0.3, tường trước z=-2.2, tường sau z=2.8
// be2: đoạn ma-nơ-canh kéo xác Minh dài thêm bấy nhiêu giây (4-7,4 thay cho 4-5,4); main.js cộng vào mốc flash và thời lượng.
export const BE2_DRAG_EXTRA = 3.6;
const DESK_POS = [0.2, 0, -1.45], DESK_RY = -0.08; // createRoom: desk.position/.rotation.y
const STACK_POS = [1.15, 0, -1.8], STACK_RY = -0.38; // createRoom: stack (cột CRT 3x2)
export function createCam5(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040404);
  scene.fog = new THREE.Fog(0x040404, 5.6, 16.8); // +40% (Req 21.9)
  // Góc trần phía sau-phải phòng, nhìn chéo bao quát ghế Minh, bàn, cột CRT và cả đường đi ma-nơ-canh (MQ_A/B/C)
  // dùng trong cảnh kết thúc be2. Vị trí/hướng đã kiểm bằng chiếu NDC (|x|,|y| < 0,95 cho mọi điểm mốc) trước khi chốt,
  // vì đây là camera "góc trần" duy nhất còn lại phục vụ cảnh bắt người — sai ở đây là mất cả cảnh kết thúc.
  const camera = new THREE.PerspectiveCamera(66, 16 / 9, 0.1, 30);
  camera.position.set(2.7, 2.65, 2.55);
  camera.lookAt(-0.4, 0.85, 0.75);
  const view = makeView(camera);

  const wallMat = new THREE.MeshStandardMaterial({ map: ctex(wallCanvas(), 3, 1), roughness: 1, color: 0xa8a0a0 });
  const mk = (w, h, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); };
  mk(ROOM_W, 2.8, 0, 1.4, -2.2, 0); mk(5, 2.8, -3.2, 1.4, 0.3, Math.PI / 2); mk(5, 2.8, 3.2, 1.4, 0.3, -Math.PI / 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W, 5), new THREE.MeshStandardMaterial({ map: ctex(floorCanvas(), 3, 2.5), roughness: 0.45 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, ROOM_FLOOR_Z); scene.add(floor);

  const wood = new THREE.MeshStandardMaterial({ map: ctex(woodCanvas('#2c1a10'), 2, 1), roughness: 0.5 });
  const desk = new THREE.Group(); desk.position.set(...DESK_POS); desk.rotation.y = DESK_RY; scene.add(desk);
  const top = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.08, 1.3), wood); top.position.set(0, 0.78, 0); desk.add(top);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.74, 0.06), wood); apron.position.set(0, 0.4, 0.6); desk.add(apron);
  // Desk.glb cùng cách dùng với createRoom: thay phần mặt bàn chính, giữ diềm code làm viền dưới.
  loadProp('Desk').then((src) => { if (src) top.visible = false; });
  placeProp(scene, 'Desk', { parent: desk, x: 0, y: 0, z: -0.1, ry: Math.PI / 2, s: 1, fit: [1.3, 0.8, 4.4] });
  // Cột CRT 3x2 cùng vị trí/góc xoay với createRoom (stack), chỉ hiển thị trạng thái sáng nhấp nháy (không cần feed riêng ở CAM 5).
  const scr = [];
  const stack = new THREE.Group(); stack.position.set(...STACK_POS); stack.rotation.y = STACK_RY; scene.add(stack);
  const stackGrid = [[-0.7, 1.12], [0, 1.12], [0.7, 1.12], [-0.7, 1.7], [0, 1.7], [0.7, 1.7]];
  for (const [x, y] of stackGrid) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.48, 0.3), new THREE.MeshStandardMaterial({ color: 0x1c1210, roughness: 0.6 }));
    body.position.set(x, y, 0); stack.add(body);
    const m = new THREE.MeshBasicMaterial({ color: 0xaecab8 });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.36), m); s.position.set(x, y + 0.02, 0.155); stack.add(s); scr.push(m);
  }
  // Retro_Tv.glb thay khung hộp CRT (cùng cách xếp 3x2 với createRoom). Kính màn hình dùng vật liệu nhấp nháy scr[i].
  const stackCode = stack.children.slice();
  loadProp('Retro_Tv').then((src) => {
    if (!src) return;
    stackCode.forEach((o) => { o.visible = false; });
    const TS = 1.15, COLX = [-0.55, 0, 0.55];
    let unitH = 0;
    stackGrid.forEach((_, i) => {
      const g = src.clone(true);
      g.traverse((o) => {
        if (!o.isMesh) return;
        o.material = o.material?.name === 'Monitor_Glass' ? scr[i] : o.material.clone();
      });
      const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3());
      g.position.set(-c.x, -b.min.y, -c.z);
      unitH = (b.max.y - b.min.y) * TS;
      const holder = new THREE.Group(); holder.rotation.y = -Math.PI / 2; holder.scale.setScalar(TS);
      holder.position.set(COLX[i % 3], 0.82 + (i >= 3 ? unitH : 0), 0);
      holder.add(g); stack.add(holder);
    });
  });
  // CAM 5 quá tối, người chơi không thấy Anomaly rồi thua vì hạn chót 10 s: nền sáng hơn + đèn trần mờ giữa phòng
  // (như đèn tuýp hắt xuống), vẫn giữ góc tối ở mép phòng.
  scene.add(new THREE.AmbientLight(0x5c5856, 3.6));
  const glow = new THREE.PointLight(0xb8d8d0, 12, 6, 1.4); glow.position.set(0.9, 1.9, -1.4); scene.add(glow);
  const ceil5 = new THREE.PointLight(0xd8e2dc, 14, 7.5, 1.3); ceil5.position.set(-0.6, 2.6, 0.6); scene.add(ceil5);
  // Sách trên bàn: cùng vị trí với createRoom (-0.55; 0.82; -1.1). Không đặt Retro_Tv riêng ở đây —
  // createRoom không có máy này trên bàn, chỉ có trong cột CRT (stack) phía trên.
  placeProp(scene, 'BookWithBookStand', { x: -0.55, y: 0.82, z: -1.1, ry: 0.3, s: 1.5, glow: 0.4 });
  // Đèn rọi góc phòng nơi Minh đứng hóa sáp sau khi bị bắt (chỉ sáng trong cảnh kết thúc)
  const cornerSpot = new THREE.SpotLight(0xe8f0e4, 0, 9, 0.5, 0.5, 1.2);
  cornerSpot.position.set(-1.8, 2.7, -0.2); cornerSpot.target.position.set(-2.75, 1.0, -1.9); scene.add(cornerSpot, cornerSpot.target);
  const red = new THREE.PointLight(0xff1010, 3, 5, 1.8); red.position.set(-2.75, 2.5, -1.9); scene.add(red);

  // Minh ngồi ở ghế bảo vệ, cùng vị trí ghế thật trong createRoom (-1.55, 0.52, 0.25), quay lưng về phía camera trần.
  const minh = new THREE.Group(); minh.position.set(-1.55, 0, 0.25); scene.add(minh);
  const chairM = new THREE.MeshStandardMaterial({ color: 0x15100f, roughness: 0.6 });
  // chair: nhóm riêng của ghế, để cảnh be2 làm ghế đổ ngửa ra sau khi Minh bị lôi khỏi ghế
  const chair = new THREE.Group(); minh.add(chair);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.5), chairM); seat.position.set(0, 0.5, 0); chair.add(seat);
  const cback = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.07), chairM); cback.position.set(0, 0.88, 0.25); chair.add(cback);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8), chairM); post.position.set(0, 0.25, 0); chair.add(post);
  // Chair.glb (phóng 1,5 lần) thay ghế code; lưng ghế phía +z như bản code
  loadProp('Chair').then((src) => { if (src) { seat.visible = false; cback.visible = false; post.visible = false; } });
  placeProp(scene, 'Chair', { parent: chair, x: 0, z: 0.05, ry: 0, s: 1.5, glow: 0.3 });
  // tip ∈ [0, 1]: 0 đứng, 1 nằm ngửa trên lưng ghế. Xoay quanh mép sau chân ghế (z = +0,28) trên sàn.
  const CHAIR_PIVOT = new THREE.Vector3(0, 0, 0.28), _cp = new THREE.Vector3();
  function tipChair(tip) {
    chair.rotation.set(1.42 * tip, 0, 0.12 * tip);
    chair.position.copy(CHAIR_PIVOT).sub(_cp.copy(CHAIR_PIVOT).applyEuler(chair.rotation));
  }
  // Minh dựng bằng code (ghế thấy luôn); khi model nhân viên bảo vệ nạp xong, ẩn khối code và thay bằng model thật.
  const jacket = new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.9 });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.62, 12), jacket); torso.position.set(0, 0.88, 0.05); torso.scale.z = 0.7; minh.add(torso);
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), jacket); shoulders.position.set(0, 1.16, 0.05); shoulders.scale.set(1.15, 0.45, 0.7); minh.add(shoulders);
  const head = new THREE.Group(); head.position.set(0, 1.32, 0.05); minh.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), new THREE.MeshStandardMaterial({ color: 0x1a120e, roughness: 1 })); hair.scale.set(0.95, 1.1, 1); head.add(hair);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 8, 0, 6.3, 0, 1.2), new THREE.MeshStandardMaterial({ color: 0x1a2030, roughness: 0.9 })); cap.position.y = 0.02; head.add(cap);
  // guardRig: phần người của Minh (tách khỏi ghế) để cảnh bị ma-nơ-canh bắt đi kéo được.
  const guardRig = new THREE.Group(); minh.add(guardRig);
  [torso, shoulders, head].forEach((o) => guardRig.add(o));
  // Vật liệu của Minh, để đổi dần sang màu tượng sáp.
  const WAX = new THREE.Color(0xeeebe2);
  const waxParts = [];
  const GUARD_FWD = 1; // model security_male nhìn về +z (đổi thành -1 nếu thấy đùi gập ra sau)
  const eyePos = new THREE.Vector3(-1.55, 1.2, 0.15); let guardG = null, guardPoseApi = null, guardPose = 'sit';
  // Sau khi bị bắt đi, Minh đứng hóa sáp ở góc phòng phía sau bàn bên trái, nhìn về phía ghế.
  // Phải nằm trong phòng thật (x ∈ [-3.2, 3.2], z ∈ [-2.2, 2.8]) — góc gần tường trái, phía sau bàn/cột CRT.
  const CORNER = new THREE.Vector3(-2.75, 0, -1.9);
  const cornerFace = Math.atan2(-(DESK_POS[0] - CORNER.x), -(DESK_POS[2] - CORNER.z)); // hướng nhìn: quay rig về phía bàn
  const cornerRig = new THREE.Vector3(CORNER.x - minh.position.x, 0, CORNER.z - minh.position.z); // vị trí rig (con của minh)
  const addWax = (m) => { if (m?.color) waxParts.push({ m, c0: m.color.clone(), map0: m.map || null, e0: m.emissive ? m.emissive.clone() : null }); };
  [jacket, hair.material, cap.material].forEach(addWax);
  function waxify(k) {
    for (const p of waxParts) {
      p.m.color.copy(p.c0).lerp(WAX, k);
      if (p.m.emissive) { p.m.emissive.copy(p.e0).lerp(new THREE.Color(0x2a2924), k); }
      const want = k > 0.5 ? null : p.map0;
      if (p.m.map !== want) { p.m.map = want; p.m.needsUpdate = true; }
      if (k > 0.5 && p.m.metalness != null) { p.m.metalness = 0; p.m.roughness = 0.5; }
    }
  }
  tryLoadGlb(import.meta.env.BASE_URL + 'assets/props/security_male.glb').then((src) => {
    if (!src) return;
    const g = cloneSkinned(src);
    g.updateMatrixWorld(true);
    // Box3 của mesh có xương bị sai (mesh xoay -90 độ), nên đo chiều cao bằng xương đầu và bàn chân
    const hy = findBone(g, 'Bip01 Head')?.getWorldPosition(new THREE.Vector3()).y ?? 1.6;
    const fy = findBone(g, 'Bip01 L Foot')?.getWorldPosition(new THREE.Vector3()).y ?? 0.1;
    const sc = 1.75 / Math.max(0.5, (hy - fy) * 1.1); // người thật cao ~1,75 m
    // Tạo dáng ngồi trên xương (model gốc đang T-pose): tay buông, đùi hướng ra trước, cẳng chân rủ xuống.
    // Làm khi g chưa đặt vào cảnh nên "thế giới" = hệ tọa độ model; model nhìn về +z.
    const FWD = GUARD_FWD;
    g.updateMatrixWorld(true);
    const X = new THREE.Vector3(1, 0, 0);
    const bones = []; g.traverse((o) => { if (o.isBone) bones.push(o); });
    const snap = () => bones.map((b) => b.quaternion.clone());
    const pel = findBone(g, 'Bip01 Pelvis');
    const pelRestY = (pel?.getWorldPosition(new THREE.Vector3()).y ?? 0.9) * sc;
    // dáng đứng: tay buông thẳng dọc thân
    ['L', 'R'].forEach((s) => {
      dropArm(findBone(g, `Bip01 ${s} UpperArm`), findBone(g, `Bip01 ${s} Hand`));
      swingBone(findBone(g, `Bip01 ${s} Forearm`), X, -0.2 * FWD);
    });
    const standQ = snap();
    // dáng ngồi: khuỷu gập, đùi ra trước, cẳng chân rủ xuống
    ['L', 'R'].forEach((s) => {
      swingBone(findBone(g, `Bip01 ${s} Forearm`), X, -0.7 * FWD);
      swingBone(findBone(g, `Bip01 ${s} Thigh`), X, -Math.PI / 2 * FWD);
      swingBone(findBone(g, `Bip01 ${s} Calf`), X, Math.PI / 2 * FWD);
    });
    swingBone(findBone(g, 'Bip01 Spine1'), X, -0.08 * FWD); // hơi gù
    const sitQ = snap();
    // dáng hoảng hốt (lúc hóa sáp): từ dáng đứng, thân ngả ra sau, gối khuỵu, tay phải che mặt, tay trái giơ chắn, đầu nghiêng
    bones.forEach((b, i) => b.quaternion.copy(standQ[i]));
    g.updateMatrixWorld(true);
    swingBone(findBone(g, 'Bip01 Spine1'), X, -0.3 * FWD);
    swingBone(findBone(g, 'Bip01 Neck'), X, 0.15 * FWD);
    swingBone(findBone(g, 'Bip01 Head'), new THREE.Vector3(0, 1, 0), 0.5);
    swingBone(findBone(g, 'Bip01 Head'), new THREE.Vector3(0, 0, 1), 0.2);
    swingBone(findBone(g, 'Bip01 R UpperArm'), X, -1.0 * FWD);
    swingBone(findBone(g, 'Bip01 R Forearm'), X, -1.9 * FWD);
    swingBone(findBone(g, 'Bip01 L UpperArm'), X, -0.6 * FWD);
    swingBone(findBone(g, 'Bip01 L Forearm'), X, -1.0 * FWD);
    ['L', 'R'].forEach((s, k) => {
      swingBone(findBone(g, `Bip01 ${s} Thigh`), X, (k ? -0.55 : -0.3) * FWD);
      swingBone(findBone(g, `Bip01 ${s} Calf`), X, (k ? 0.9 : 0.5) * FWD);
    });
    const panicQ = snap();
    // dáng xác bị kéo (lúc ma-nơ-canh lôi đi bằng cổ chân): người duỗi thẳng, hai tay quặt ra sau đầu, đầu ngoẹo, chân hơi dạng
    bones.forEach((b, i) => b.quaternion.copy(standQ[i]));
    g.updateMatrixWorld(true);
    swingBone(findBone(g, 'Bip01 Neck'), X, -0.35 * FWD);
    swingBone(findBone(g, 'Bip01 Head'), new THREE.Vector3(0, 0, 1), 0.45);
    swingBone(findBone(g, 'Bip01 Head'), new THREE.Vector3(0, 1, 0), -0.3);
    ['L', 'R'].forEach((s, k) => {
      swingBone(findBone(g, `Bip01 ${s} UpperArm`), X, (k ? -2.75 : -2.55) * FWD);
      swingBone(findBone(g, `Bip01 ${s} Forearm`), X, (k ? -0.25 : -0.45) * FWD);
      swingBone(findBone(g, `Bip01 ${s} Thigh`), new THREE.Vector3(0, 0, 1), k ? -0.07 : 0.07);
    });
    const limpQ = snap();
    const footW = () => {
      const a = findBone(g, 'Bip01 L Foot')?.getWorldPosition(new THREE.Vector3());
      const b = findBone(g, 'Bip01 R Foot')?.getWorldPosition(new THREE.Vector3());
      return a && b ? a.add(b).multiplyScalar(0.5) : null;
    };
    g.scale.setScalar(sc);
    g.rotation.y = FWD > 0 ? Math.PI : 0; // quay mặt về phía màn hình (-z), lưng về camera
    guardRig.add(g);
    // đặt dáng + đặt xương chậu ngay trên gốc guardRig (ngồi: 0,62 m; đứng: chiều cao gốc)
    guardPoseApi = {
      set(kind) {
        const q = kind === 'limp' ? limpQ : kind === 'panic' ? panicQ : kind === 'stand' ? standQ : sitQ;
        bones.forEach((b, i) => b.quaternion.copy(q[i]));
        guardRig.updateWorldMatrix(true, true);
        if (pel) {
          const pl = guardRig.worldToLocal(pel.getWorldPosition(new THREE.Vector3()));
          g.position.x += 0 - pl.x; g.position.z += 0.04 - pl.z; g.position.y += (kind === 'panic' ? pelRestY - 0.1 : kind === 'stand' || kind === 'limp' ? pelRestY : 0.62) - pl.y;
          guardRig.updateWorldMatrix(true, true);
        }
        guardPose = kind;
        if (kind === 'limp') {
          // điểm cổ chân và đầu trong hệ guardRig, để đặt xác: chân nằm trong tay ma-nơ-canh, đầu lê trên sàn
          const f = footW(), h = findBone(g, 'Bip01 Head')?.getWorldPosition(new THREE.Vector3());
          this.limpFeet = f ? guardRig.worldToLocal(f) : new THREE.Vector3(0, 0.08, 0);
          this.limpHead = h ? guardRig.worldToLocal(h) : new THREE.Vector3(0, 1.65, 0);
        }
      },
      head() { return findBone(g, 'Bip01 Head')?.getWorldPosition(new THREE.Vector3()); },
    };
    guardPoseApi.set('sit');    guardG = g;
    g.traverse((o) => { if (o.isMesh && o.material && !Array.isArray(o.material)) { o.frustumCulled = false; o.material = o.material.clone(); addWax(o.material); } });
    [torso, shoulders, hair, cap].forEach((o) => { o.visible = false; });
  });

  // Ma-nơ-canh đáng sợ đi vào bắt Minh (chỉ hiện trong kết thúc be2).
  const mq = new THREE.Group(); mq.visible = false; scene.add(mq);
  const mqFallback = createMannequin({ tall: 1.1, tone: 0xeeebe2, kind: 'gent' });
  mq.add(mqFallback.group);
  // Ma-nơ-canh đã gắn xương (rigged/creepy_mannequin.glb: Idle, Walk, Reach, Lunge, Turn). Bản tĩnh là fallback.
  // mqAnim.pose(clip, time) đặt dáng tất định theo thời gian cảnh (không update theo từng lượt render CCTV).
  let mqAnim = null;
  tryLoadGlb(import.meta.env.BASE_URL + 'assets/rigged/creepy_mannequin.glb')
    .then((r) => r || tryLoadGlb(import.meta.env.BASE_URL + 'assets/props/creepy_mannequin.glb')).then((src) => {
    if (!src) return;
    const g = cloneSkinned(src);
    const b = new THREE.Box3().setFromObject(g);
    const s = 1.75 / Math.max(0.01, b.max.y - b.min.y);
    g.scale.setScalar(s);
    g.position.set(-(b.min.x + b.max.x) / 2 * s, -b.min.y * s, -(b.min.z + b.max.z) / 2 * s);
    g.traverse((o) => {
      if (o.isSkinnedMesh) o.frustumCulled = false;
      if (o.isMesh && o.material && !Array.isArray(o.material)) { o.material = o.material.clone(); if (o.material.emissive) o.material.emissive.setRGB(0.12, 0.12, 0.11); }
    });
    const pivot = new THREE.Group(); pivot.rotation.y = MQ_YAW; pivot.add(g);
    mq.clear(); mq.add(pivot);
    const clips = src.animations || [];
    if (clips.length) {
      const mixer = new THREE.AnimationMixer(g);
      const acts = Object.fromEntries(clips.map((c) => [c.name, mixer.clipAction(c)]));
      let rig = null; g.traverse((o) => { if (o.userData?.walk_speed && !rig) rig = o; });
      // tốc độ đi của clip Walk (m/giây, theo kích thước gốc) -> theo tỉ lệ s của cảnh
      const walkSpeed = (rig?.userData.walk_speed ?? 0.8) * s, walkLen = rig?.userData.walk_cycle ?? 1; // 1 chu kỳ = 1 s (khung cuối trùng khung đầu)
      let cur = null;
      const clamp = (a, time) => { a.time = Math.max(0, Math.min(a.getClip().duration - 1e-3, time)); };
      // Kéo xác: chân lấy từ Walk, tay lấy từ Reach (hai tay chìa ra trước nắm cổ chân). Hai clip tách theo xương nên không chồng nhau.
      const ARM = /Clavicle|UpperArm|Forearm|Hand/;
      const wc = clips.find((c) => c.name === 'Walk'), rc = clips.find((c) => c.name === 'Reach');
      const dragLegs = wc && mixer.clipAction(new THREE.AnimationClip('DragLegs', wc.duration, wc.tracks.filter((k) => !ARM.test(k.name))));
      const dragArms = rc && mixer.clipAction(new THREE.AnimationClip('DragArms', rc.duration, rc.tracks.filter((k) => ARM.test(k.name))));
      const hands = ['Hand_L', 'Hand_R'].map((n) => g.getObjectByName(n)).filter(Boolean);
      mqAnim = {
        walkSpeed, walkLen,
        pose(name, time) {
          const a = acts[name]; if (!a) return;
          if (cur !== a) { mixer.stopAllAction(); a.play(); cur = a; }
          clamp(a, time); mixer.update(0);
        },
        drag(legT, armT) {
          if (!dragLegs || !dragArms) return this.pose('Walk', legT);
          if (cur !== 'drag') { mixer.stopAllAction(); dragLegs.play(); dragArms.play(); cur = 'drag'; }
          clamp(dragLegs, legT); clamp(dragArms, armT); mixer.update(0);
        },
        // điểm giữa hai bàn tay (thế giới); gọi sau khi mq đã cập nhật ma trận
        hands() {
          if (hands.length < 2) return null;
          return hands[0].getWorldPosition(new THREE.Vector3()).add(hands[1].getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
        },
      };
    }
  });
  const MQ_YAW = 0; // chỉnh nếu mặt ma-nơ-canh không hướng về phía nó đi
  // Đường đi dịch theo cùng offset với ghế Minh (Δx=-1.75, Δz=+0.35) để điểm chộp (MQ_B) vẫn đúng cạnh ghế thật.
  const MQ_A = new THREE.Vector3(1.05, 0, 2.05), MQ_B = new THREE.Vector3(-0.8, 0, 0.45), MQ_C = new THREE.Vector3(1.55, 0, 1.25);
  const mqFace = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
  // Kéo xác đi 1,7 m trong 5 giây (6 cú kéo, ~0,34 m/giây): chậm và nặng, như lôi một vật nặng.
  const DRAG_LEN = 1.7;
  const _dragDir = new THREE.Vector3(), _dragV = new THREE.Vector3(), _dragW = new THREE.Vector3(), _dragF = new THREE.Vector3();
  const _dragU = new THREE.Vector3(), _dragX = new THREE.Vector3(), _dragQ = new THREE.Quaternion(), _dragR = new THREE.Quaternion();
  function catchReset() {
    if (guardRig.parent !== minh) minh.add(guardRig);
    mq.visible = false; cornerSpot.intensity = 0; tipChair(0); guardRig.position.set(0, 0, 0); guardRig.rotation.set(0, 0, 0); waxify(0); if (guardPoseApi && guardPose !== 'sit') guardPoseApi.set('sit');
  }
  // t: giây từ lúc bắt đầu kết thúc. 0-3,2 đi tới, 3,2-4 chộp, 4-5,4 kéo đi, từ 5,4 Minh ngồi lại, hóa sáp dần.
  // Phòng tượng sáp (CAM 4) nối từ main.js; Minh sau khi bị bắt sẽ đứng yên ở WAX_SPOT trong phòng đó.
  let waxRoom = null;
  function linkWaxRoom(room) { waxRoom = room; }
  const WAX_SPOT = new THREE.Vector3(-0.8, 0, -2.1);
  const WAX_FACE = Math.atan2(-0.5, -0.86); // mặt hướng về phía camera CAM 4 (đang ở +x, +z)
  const endCam4 = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 40);
  endCam4.position.set(2.6, 4.7, 3.8); endCam4.lookAt(-0.2, 0.7, -1.7);
  // debug: #dbgmc=x,y,z,tx,ty,tz đặt camera cận cảnh Minh (dùng với end=be2&t=13&hold=1&dbgcam=1)
  const dbgMc = /dbgmc=([-\d.,]+)/.exec(location.hash);
  if (dbgMc) { const n = dbgMc[1].split(',').map(Number); endCam4.position.set(n[0], n[1], n[2]); endCam4.lookAt(n[3], n[4], n[5]); }
  const dbgLit = location.hash.includes('dbglit=1') ? new THREE.AmbientLight(0xffffff, 5) : null;
  const povCam = new THREE.PerspectiveCamera(74, 16 / 9, 0.05, 30);
  const povQ0 = new THREE.Quaternion(), povP0 = new THREE.Vector3();
  function catchUpdate(t) {
    const out = { cam: camera, eyelid: 0, caption: '', showRec: true };
    const dragEnd = 5.4 + BE2_DRAG_EXTRA;
    red.intensity = 3 * (0.6 + 0.4 * Math.sin(t * 9)) + (t < dragEnd ? Math.min(t, 5.4) * 0.8 : 0);
    tall.group.visible = false;
    mq.rotation.order = 'YXZ'; mq.rotation.x = 0;
    const pos = new THREE.Vector3();
    if (t >= 4 && t < dragEnd && guardPoseApi) {
      // 4-9: ma-nơ-canh đi lùi, hai tay nắm cổ chân Minh, lôi cái xác cứng đờ lê trên sàn.
      // 5 cú kéo nặng nề: mỗi cú ngả người ra sau, lôi chậm, rồi dừng lấy sức. Xác nặng nên mỗi cú chỉ đi ~0,3 m.
      mq.visible = true; cornerSpot.intensity = 0;
      if (guardRig.parent !== minh) minh.add(guardRig);
      if (guardPose !== 'limp') guardPoseApi.set('limp');
      // ghế bị kéo theo rồi đổ ngửa (rơi nhanh dần như trọng lực, nảy nhẹ một lần)
      const ct = (t - 4.05) / 0.45;
      tipChair(ct <= 0 ? 0 : ct < 1 ? ct * ct : 1 - 0.06 * Math.sin(Math.min(1, (ct - 1) / 0.5) * Math.PI));
      if (ct >= 1) out.chairFell = true;
      const N = 6, s = Math.min(1, (t - 4) / (dragEnd - 4)) * N, f = s - Math.floor(s);
      if (s < N && f < 0.6) out.tug = Math.floor(s); // main.js phát tiếng lê xác mỗi cú kéo
      out.tugDur = (dragEnd - 4) / N * 0.6;
      const pull = Math.min(1, f / 0.6); // 60% thời gian mỗi cú là kéo, 40% là dừng
      const prog = Math.min(1, (Math.floor(s) + ease(pull)) / N);
      _dragDir.subVectors(MQ_C, MQ_B).setY(0).normalize();
      const d = prog * DRAG_LEN;
      pos.copy(MQ_B).addScaledVector(_dragDir, d);
      mq.position.copy(pos); mq.rotation.y = Math.atan2(-_dragDir.x, -_dragDir.z); // nhìn về phía cái xác
      mq.rotation.x = -0.16 * Math.sin(Math.PI * pull); // ngả ra sau khi gồng kéo
      if (mqAnim) mqAnim.drag(mqAnim.walkLen - ((d / mqAnim.walkSpeed) % mqAnim.walkLen), 0.5); // đi lùi
      mq.updateMatrixWorld(true);
      const H = mqAnim?.hands() ?? pos.clone().addScaledVector(_dragDir, -0.45);
      H.y = Math.min(Math.max(H.y, 0.45), 0.95);
      // đặt xác: cổ chân ở H, đầu lê trên sàn phía sau (ngược hướng đi), mặt ngửa lên trần
      const vL = _dragV.subVectors(guardPoseApi.limpHead, guardPoseApi.limpFeet);
      const L = vL.length(), dy = H.y - 0.14, flat = Math.sqrt(Math.max(0.01, L * L - dy * dy));
      const w = _dragW.copy(_dragDir).multiplyScalar(-flat).setY(-dy).normalize();
      _dragQ.setFromUnitVectors(vL.normalize(), w);
      const face = _dragF.set(0, 0, -1).applyQuaternion(_dragQ).projectOnPlane(w).normalize();
      const up = _dragU.set(0, 1, 0).projectOnPlane(w).normalize();
      const roll = Math.atan2(_dragX.crossVectors(face, up).dot(w), face.dot(up));
      _dragQ.premultiply(_dragR.setFromAxisAngle(w, roll));
      guardRig.quaternion.copy(_dragQ);
      guardRig.position.copy(H).sub(_dragV.copy(guardPoseApi.limpFeet).applyQuaternion(_dragQ)).sub(minh.position);
      guardRig.position.y += Math.sin(t * 23) * 0.006 * (1 - f); // xác nảy nhẹ khi bị giật
    } else if (t < 5.4) {
      mq.visible = true; cornerSpot.intensity = 0;
      tipChair(0);
      if (guardRig.parent !== minh) minh.add(guardRig);
      if (guardPoseApi && guardPose !== 'sit') guardPoseApi.set('sit');
      if (t < 3.2) {
        const k = Math.floor(ease(t / 3.2) * 16) / 16; // chuyển động giật như tượng
        out.step = Math.round(k * 16); // main.js: tiếng khớp kêu đúng lúc chân chạm bước
        pos.lerpVectors(MQ_A, MQ_B, k); mq.rotation.y = mqFace(MQ_A, MQ_B);
        guardRig.position.set(0, 0, 0); guardRig.rotation.set(0, 0, 0);
        head.rotation.y = Math.sin(t * 0.5) * 0.25 + Math.min(1, t / 3.2) * 0.8;
      } else if (t < 4) {
        const u = ease((t - 3.2) / 0.8);
        pos.copy(MQ_B); mq.rotation.y = mqFace(MQ_B, new THREE.Vector3(0.2, 0, -0.1));
        guardRig.position.set(0.1 * u, 0.1 * u, 0); guardRig.rotation.set(0, 0, -0.25 * u);
      } else {
        const u = ease(Math.min(1, (t - 4) / 1.4));
        pos.lerpVectors(MQ_B, MQ_C, u); mq.rotation.y = mqFace(MQ_B, MQ_C);
        const w = Math.min(1, u * 3);
        guardRig.position.set(0.1 + (pos.x - 0.55 - 0.2 - 0.1) * w, 0.1 + 0.05 * w, (pos.z - 0.1 + 0.1) * w);
        guardRig.rotation.set(0, 0, -0.25 - 1.1 * Math.min(1, u * 2.5));
      }
      mq.position.copy(pos); mq.position.y = mqAnim ? 0 : Math.abs(Math.sin(t * 5)) * 0.015;
      if (mqAnim) {
        // Dáng theo QUÃNG ĐƯỜNG đã đi (không theo thời gian): vị trí giật 16 nấc thì dáng chân cũng giật đúng nấc đó,
        // nên chân luôn khớp mặt sàn (không trượt) mà vẫn giữ kiểu chuyển động giật như tượng.
        const AB = MQ_A.distanceTo(MQ_B), BC = MQ_B.distanceTo(MQ_C);
        const walkAt = (d) => mqAnim.pose('Walk', (d / mqAnim.walkSpeed) % mqAnim.walkLen);
        if (t < 3.2) walkAt(pos.distanceTo(MQ_A));
        else if (t < 4) mqAnim.pose('Reach', ease((t - 3.2) / 0.8) * 0.5); // vươn tay chộp, giữ ở đỉnh
        else walkAt(AB + pos.distanceTo(MQ_B) * (BC > 0 ? 1 : 0));
      }
    } else {
      if (t >= dragEnd) t -= BE2_DRAG_EXTRA; // phần sau giữ mốc giờ cũ (5,4 trở đi), chỉ dời lùi theo đoạn kéo dài thêm
      tipChair(1); // ghế nằm đổ
      mq.visible = false;
      // sau khi bị bắt đi: Minh bị lôi sang phòng tượng sáp (CAM 4) và đứng yên ở đó như một bức tượng
      const host = waxRoom?.scene ?? scene;
      if (guardRig.parent !== host) host.add(guardRig);
      if (guardPoseApi && guardPose !== 'panic') guardPoseApi.set('panic');
      if (waxRoom) { guardRig.position.copy(WAX_SPOT); guardRig.rotation.set(0, WAX_FACE, 0); out.scene = waxRoom.scene; out.camNo = 4; }
      else { guardRig.position.copy(cornerRig); guardRig.rotation.set(0, cornerFace, 0); }
      const fy = waxRoom ? WAX_FACE : cornerFace;
      head.rotation.y = 0;
      guardRig.updateWorldMatrix(true, true);
      const hp = guardPoseApi?.head();
      if (hp) eyePos.set(hp.x - Math.sin(fy) * 0.12, hp.y + 0.04, hp.z - Math.cos(fy) * 0.12);
      const clamp01 = (v) => Math.min(1, Math.max(0, v));
      waxify(ease(clamp01((t - 7.5) / 4.5))); // hóa sáp từ giây 7,5 đến 12
      if (t < 9.6) {
        // POV: Minh tỉnh dậy ở góc phòng, mở mắt từ từ, nhìn về chiếc ghế trống mà không nhúc nhích được
        const tp = t - 5.6;
        out.cam = povCam; out.showRec = false;
        const open = ease(clamp01(tp / 1.4));
        const blink = (c) => Math.max(0, 1 - Math.abs(tp - c) / 0.18) * 0.9;
        out.eyelid = Math.min(1, (1 - open * 0.97) + Math.max(blink(2.4), blink(3.3)));
        const tr = tp > 1.4 ? 0.0025 * Math.min(1, (tp - 1.4)) : 0; // cố cựa mà chỉ run nhẹ
        povCam.position.set(eyePos.x + Math.sin(t * 41) * tr, eyePos.y + Math.sin(t * 2) * 0.004 + Math.cos(t * 37) * tr, eyePos.z);
        povCam.lookAt(eyePos.x - Math.sin(fy) * 3 + Math.sin(t * 0.7) * 0.03, eyePos.y - 0.2, eyePos.z - Math.cos(fy) * 3);
        povCam.fov = 74; povCam.updateProjectionMatrix();
        out.caption = tp > 3.2 ? 'His body stiffens. He can no longer feel anything.' : tp > 1.2 ? 'Minh wakes up. He cannot move.' : '';
        povQ0.copy(povCam.quaternion); povP0.copy(povCam.position);
      } else {
        // kéo camera ra khỏi đầu Minh, lùi lên góc nhìn thứ ba (camera CAM 5) rồi thấy anh ta thành người sáp
        const u = ease(clamp01((t - 9.6) / 3));
        povCam.position.copy(eyePos); povCam.lookAt(eyePos.x - Math.sin(fy) * 3, eyePos.y - 0.2, eyePos.z - Math.cos(fy) * 3); povQ0.copy(povCam.quaternion); povP0.copy(eyePos);
        // đích: góc camera CAM 4 (nếu đã nối phòng tượng sáp) hoặc camera CAM 5
        const dest = waxRoom ? endCam4 : camera;
        out.cam = povCam; out.showRec = u > 0.95;
        povCam.position.lerpVectors(povP0, dest.position, u);
        povCam.quaternion.slerpQuaternions(povQ0, dest.quaternion, u);
        povCam.fov = lerp(74, dest.fov, u); povCam.updateProjectionMatrix();
        out.eyelid = 0;
        out.caption = t > 14 ? '' : t > 11 ? 'One more statue in the museum.' : '';
        // tượng Minh đứng yên, không xoay, không dịch chuyển
      }
    }
    if (location.hash.includes('dbgcam')) { out.cam = out.scene || dbgMc ? endCam4 : camera; out.eyelid = 0; out.showRec = true; }
    if (dbgLit && !dbgLit.parent) scene.add(dbgLit); // debug: #dbglit=1 thắp sáng phòng để soi dáng
    return out;
  }

  // tượng cao ngoằng đứng trong góc tối sau lưng Minh (xuất hiện khi có hiện tượng lạ)
  const tall = createMannequin({ tall: 1.45, tone: 0xb9b7ae, kind: 'gent' });
  tall.group.position.set(-1.9, 0, 1.9); tall.group.rotation.y = 0.5; scene.add(tall.group);
  swapToGlb(tall, 2.4);
  tall.group.visible = false;
  // Góc này tối, đèn phòng ở xa: thiếu đèn riêng thì tượng chìm vào nền, người chơi không thấy để báo cáo.
  // Đèn rọi lạnh từ trần chỉ sáng khi tượng hiện (theo v), và vật liệu tượng được làm tự phát sáng nhẹ.
  const tallLight = new THREE.SpotLight(0xd8e4dc, 0, 6, 0.55, 0.6, 1.2);
  tallLight.position.set(-1.2, 2.75, 1.2); tallLight.target.position.set(-1.9, 1.1, 1.9);
  scene.add(tallLight, tallLight.target);
  let tallLit = null;
  function litTall() {
    tall.group.traverse((o) => {
      if (!o.isMesh || !o.material || Array.isArray(o.material) || o.userData.lit) return;
      o.userData.lit = true;
      o.material = o.material.clone();
      if (o.material.emissive) { o.material.emissive.setRGB(0.16, 0.16, 0.15); o.material.emissiveIntensity = 1; }
    });
  }

  const roamFigure = makeRoamFigure(scene, camera, [1.4, 0.7], 55, renderer); // cạnh Minh, giữa phòng

  const cctv = makeCctv(renderer, scene, camera);
  function render(v, t, active, state) {
    const roamFx = roamFigure(state?.roam ?? null);
    if (active) {
      head.rotation.y = Math.sin(t * 0.5) * 0.25; head.rotation.x = Math.sin(t * 0.8) * 0.05;
      torso.scale.x = 1 + Math.sin(t * 1.6) * 0.012;
      scr.forEach((m, i) => { const f = 0.75 + Math.sin(t * (8 + i) + i) * 0.1 + (Math.sin(t * 31 + i * 3) > 0.9 ? 0.2 : 0); m.color.setRGB(0.55 * f, 0.8 * f, 0.7 * f); });
      red.intensity = 3 * (0.55 + 0.45 * Math.sin(t * 2.6));
      tall.group.visible = v > 0.05;
      tallLight.intensity = tall.group.visible ? 9 * Math.min(1, v * 1.5) : 0;
      if (tall.group.visible && tallLit !== tall.group.children[0]) { litTall(); tallLit = tall.group.children[0]; } // làm lại khi GLB thay bản code
      tall.group.scale.setScalar(0.96 + ease(v) * 0.04);
      if (tall.group.visible) tall.group.position.y = Math.sin(t * 7) * 0.003;
    }
    cctv.draw(active, roamFx.dark);
    return roamFx.dark; // độ tối khung, để main.js truyền cho makeMainCctv().render
  }
  return { ...cctv, ...view, scene, render, catchUpdate, catchReset, linkWaxRoom };
}



