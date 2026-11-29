const fs = require('fs');
for (const f of process.argv.slice(2)) {
  const b = fs.readFileSync(f);
  const len = b.readUInt32LE(12);
  const j = JSON.parse(b.slice(20, 20 + len).toString());
  const names = (j.nodes || []).map((n) => n.name);
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const m of j.meshes || []) for (const p of m.primitives) {
    const a = j.accessors[p.attributes.POSITION];
    if (!a.min) continue;
    for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], a.min[i]); mx[i] = Math.max(mx[i], a.max[i]); }
  }
  const sz = mx.map((v, i) => +(v - mn[i]).toFixed(2));
  console.log(f.split(/[\\/]/).pop(), 'skins', (j.skins || []).length, 'size xyz', sz.join(' x '), 'w/h', +(Math.max(sz[0], sz[2]) / sz[1]).toFixed(2), 'nodes', names.length);
}
