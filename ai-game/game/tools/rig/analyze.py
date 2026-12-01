# Phan loai mesh: chay `blender -b -P tools/rig/analyze.py -- <out.json> <glb>...`
import bpy, bmesh, sys, json, hashlib, os
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
out, files = argv[0], argv[1:]
res = {}
for f in files:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    arms = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
    info = {'sha1': hashlib.sha1(open(f, 'rb').read()).hexdigest()[:10], 'meshes': len(meshes), 'armatures': len(arms), 'anims': len(bpy.data.actions)}
    tv = tt = 0; isl = []
    mn = Vector((1e9,) * 3); mx = Vector((-1e9,) * 3)
    for o in meshes:
        bm = bmesh.new(); bm.from_mesh(o.data)
        tv += len(bm.verts); tt += len(bm.faces)
        seen = set(); n = 0
        for v in bm.verts:
            if v.index in seen: continue
            st = [v]; seen.add(v.index); cnt = 0
            while st:
                c = st.pop(); cnt += 1
                for e in c.link_edges:
                    w = e.other_vert(c)
                    if w.index not in seen: seen.add(w.index); st.append(w)
            isl.append(cnt)
        nm = sum(1 for e in bm.edges if not e.is_manifold)
        info['nonmanifold_edges'] = info.get('nonmanifold_edges', 0) + nm
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c); mn = Vector(map(min, mn, w)); mx = Vector(map(max, mx, w))
        bm.free()
    info.update(verts=tv, tris=tt, islands=len(isl), big_islands=sorted([i for i in isl if i > tv * 0.02], reverse=True)[:12],
                bbox=[round(x, 3) for x in (mx - mn)], zmin=round(mn.z, 3))
    res[os.path.basename(f)] = info
json.dump(res, open(out, 'w'), indent=1)
print('ANALYZED', len(res))
