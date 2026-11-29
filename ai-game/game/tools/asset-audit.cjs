// Ki?m kê asset GLB: tam giác, mesh, material, texture (kích thu?c + b? nh? gi?i nén u?c tính), skin, animation.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = process.argv[2] || 'public/assets', outFile = process.argv[3] || 'ASSET_AUDIT.csv';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
function imgSize(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  if (buf[0] === 0xff && buf[1] === 0xd8) { let i = 2; while (i < buf.length) { if (buf[i] !== 0xff) { i++; continue; } const m = buf[i + 1]; if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]; i += 2 + buf.readUInt16BE(i + 2); } }
  return [0, 0];
}
const rows = [['asset', 'bytes', 'sha1_8', 'triangles', 'vertices', 'meshes', 'primitives', 'materials', 'textures', 'max_tex', 'tex_mem_MB', 'transparent_mats', 'double_sided_mats', 'skins', 'joints', 'anim_clips', 'priority_score']];
for (const f of walk(root).filter((x) => x.endsWith('.glb'))) {
  const b = fs.readFileSync(f); const n = b.readUInt32LE(12); const j = JSON.parse(b.slice(20, 20 + n).toString());
  const binStart = 20 + n + 8;
  let tris = 0, verts = 0, prims = 0;
  for (const m of j.meshes || []) for (const p of m.primitives) { prims++; tris += (p.indices !== undefined ? j.accessors[p.indices].count : j.accessors[p.attributes.POSITION].count) / 3; verts += j.accessors[p.attributes.POSITION].count; }
  let maxTex = 0, texMem = 0;
  for (const im of j.images || []) { if (im.bufferView === undefined) continue; const bv = j.bufferViews[im.bufferView]; const [w, h] = imgSize(b.slice(binStart + (bv.byteOffset || 0), binStart + (bv.byteOffset || 0) + bv.byteLength)); maxTex = Math.max(maxTex, w, h); texMem += w * h * 4 * 1.33; }
  const mats = j.materials || [];
  const joints = (j.skins || []).reduce((s, k) => s + k.joints.length, 0);
  const score = Math.round(tris / 1000 + texMem / 1e6 * 2 + prims * 0.3);
  rows.push([path.relative(root, f).replace(/\\/g, '/'), b.length, crypto.createHash('sha1').update(b).digest('hex').slice(0, 8), Math.round(tris), verts, (j.meshes || []).length, prims, mats.length, (j.textures || []).length, maxTex, (texMem / 1e6).toFixed(1), mats.filter((m) => m.alphaMode === 'BLEND').length, mats.filter((m) => m.doubleSided).length, (j.skins || []).length, joints, (j.animations || []).length, score]);
}
rows.sort((a, b) => (b[16] || 0) - (a[16] || 0));
const hdr = rows.shift(); fs.writeFileSync(outFile, [hdr, ...rows].map((r) => r.join(',')).join('\n'));
console.log('rows', rows.length); console.log(rows.slice(0, 14).map((r) => `${r[0]} tris=${r[3]} prims=${r[6]} maxTex=${r[9]} texMB=${r[10]} score=${r[16]}`).join('\n'));
