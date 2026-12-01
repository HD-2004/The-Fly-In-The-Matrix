// Kiem tra GLB da rig: node tools/rig/check_glb.mjs <glb>...  (skin, xuong, clip, extras, chay thu AnimationMixer)
import fs from 'fs'; import * as T from 'three'; import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
globalThis.self = globalThis; console.warn = () => {}; console.error = () => {};
let bad = 0;
for (const f of process.argv.slice(2)) {
  const b = fs.readFileSync(f); const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const g = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));
  const sk = []; let bones = 0, head = null, rig = null;
  g.scene.traverse((o) => { if (o.isSkinnedMesh) sk.push(o); if (o.isBone) { bones++; if (o.name === 'Head') head = o; } if (o.userData?.walk_speed) rig = o; });
  const m = sk[0]; const si = m?.geometry.attributes.skinIndex, sw = m?.geometry.attributes.skinWeight;
  let maxIdx = 0, wsumBad = 0;
  for (let i = 0; si && i < si.count; i++) { for (let k = 0; k < 4; k++) maxIdx = Math.max(maxIdx, si.getComponent(i, k)); const s = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i); if (Math.abs(s - 1) > 0.02) wsumBad++; }
  // 2 ban clone phai co xuong doc lap
  const c1 = clone(g.scene), c2 = clone(g.scene); let h1, h2; c1.traverse((o) => { if (o.name === 'Head' && o.isBone) h1 = o; }); c2.traverse((o) => { if (o.name === 'Head' && o.isBone) h2 = o; });
  const mx = new T.AnimationMixer(c1); const walk = g.animations.find((a) => a.name === 'Walk');
  let moved = 0;
  if (walk) { let th = null; c1.traverse((o) => { if (o.name === 'Thigh_L') th = o; }); const q0 = th.quaternion.clone(); const a = mx.clipAction(walk); a.play(); a.time = walk.duration / 4; mx.update(0); moved = 2 * Math.acos(Math.min(1, Math.abs(q0.dot(th.quaternion)))); }
  const ok = sk.length && m.skeleton.bones.length === bones && maxIdx < bones && !wsumBad && head && h1 !== h2 && moved > 0.1;
  if (!ok) bad++;
  console.log(JSON.stringify({ file: f.split(/[\\/]/).pop(), ok: !!ok, skinned: sk.length, bones, skelBones: m?.skeleton.bones.length, maxIdx, wsumBad,
    clips: g.animations.map((a) => a.name + ':' + a.duration.toFixed(2)).join(','), walk_speed: rig?.userData.walk_speed?.toFixed(3), thighRotAtQuarter: +moved.toFixed(3), independentClones: h1 !== h2 }));
}
process.exit(bad ? 1 : 0);
