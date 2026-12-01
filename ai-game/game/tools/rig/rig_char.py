# Pipeline rig nhan vat lien khoi -> GLB co xuong + animation.
#   blender -b -P tools/rig/rig_char.py -- <id> [--no-export] [--weights auto|distance|rigid] [--shots]
# Cau hinh: tools/rig/chars.json (ghi de theo nhan vat). Ket qua: asset-src/rig/<id>/ (blend, anh, bao cao json) va
# public/assets/rigged/<id>.glb. Goc public/assets/chars/<id>.glb khong bi sua.
import bpy, bmesh, sys, json, os, math, hashlib
import numpy as np
from mathutils import Vector, Quaternion, Matrix

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
CID = argv[0]
OPT = set(a for a in argv[1:] if a.startswith('--'))
WMODE = argv[argv.index('--weights') + 1] if '--weights' in argv else None
cfgs = json.load(open(os.path.join(GAME, 'tools', 'rig', 'chars.json'), encoding='utf-8-sig'))
cfg = {**cfgs['_default'], **cfgs.get(CID, {})}
for _k in ('fit', 'walk'):  # gop sau: chi ghi de khoa duoc khai bao
    cfg[_k] = {**cfgs['_default'][_k], **cfgs.get(CID, {}).get(_k, {})}
if WMODE: cfg['weights'] = WMODE
OUT = os.path.join(GAME, 'asset-src', 'rig', CID); os.makedirs(OUT, exist_ok=True)
src_path = os.path.join(GAME, cfg['source'].format(id=CID))
report = {'id': CID, 'source': cfg['source'].format(id=CID), 'sha1': hashlib.sha1(open(src_path, 'rb').read()).hexdigest()[:12], 'class': cfg['class']}

# ---------------------------------------------------------------- 1. nap + hop mesh
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src_path)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in bpy.context.scene.objects:
    if o.type == 'MESH':
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
    else:
        o.select_set(False)
with bpy.context.temp_override(active_object=meshes[0], selected_editable_objects=meshes, selected_objects=meshes):
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw  # giu phep bien doi cua node cha (model Sketchfab xoay -90 X)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1: bpy.ops.object.join()
mesh = [o for o in bpy.context.scene.objects if o.type == 'MESH'][0]
if cfg.get('ground'):  # dat day ve z=0, tam x/y ve 0
    _zs = [v.co.z for v in mesh.data.vertices]; _xs = [v.co.x for v in mesh.data.vertices]; _ys = [v.co.y for v in mesh.data.vertices]
    _d = Vector((-(min(_xs) + max(_xs)) / 2, -(min(_ys) + max(_ys)) / 2, -min(_zs)))
    for v in mesh.data.vertices: v.co += _d
mesh.name = CID + '_mesh'
for o in list(bpy.context.scene.objects):
    if o.type not in ('MESH',): bpy.data.objects.remove(o, do_unlink=True)
bm = bmesh.new(); bm.from_mesh(mesh.data)
nv0 = len(bm.verts)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.to_mesh(mesh.data); bm.free(); mesh.data.update()
report['verts_before_merge'] = nv0; report['verts'] = len(mesh.data.vertices); report['tris'] = len(mesh.data.polygons)

# ---------------------------------------------------------------- 2. phan tich hinh hoc (BMesh, sau khi gop dinh)
bm = bmesh.new(); bm.from_mesh(mesh.data)
seen = set(); comps = []
for v in bm.verts:
    if v.index in seen: continue
    st = [v]; seen.add(v.index); n = 0
    while st:
        c = st.pop(); n += 1
        for e in c.link_edges:
            w = e.other_vert(c)
            if w.index not in seen: seen.add(w.index); st.append(w)
    comps.append(n)
report['components'] = sorted(comps, reverse=True)[:10]; report['n_components'] = len(comps)
report['nonmanifold_edges'] = sum(1 for e in bm.edges if not e.is_manifold)
edges = np.array([[e.verts[0].index, e.verts[1].index] for e in bm.edges], dtype=np.int64)
bm.free()
P = np.array([v.co[:] for v in mesh.data.vertices], dtype=np.float64)
N = len(P)

# ---------------------------------------------------------------- 3. landmark (phan tich mat cat + khung mau theo ti le)
z0, z1 = P[:, 2].min(), P[:, 2].max(); H = z1 - z0
def band(a, b): return P[(P[:, 2] > z0 + a * H) & (P[:, 2] < z0 + b * H)]
tb = band(0.50, 0.72)
xc = float(np.median(tb[:, 0])) if cfg.get('xc') is None else cfg['xc']
yc = float(np.median(tb[:, 1])) if cfg.get('yc') is None else cfg['yc']
NB = 60; zs = np.linspace(z0, z1, NB + 1)
wid = np.zeros(NB)
for i in range(NB):
    s = P[(P[:, 2] >= zs[i]) & (P[:, 2] < zs[i + 1])]
    wid[i] = (np.percentile(s[:, 0], 96) - np.percentile(s[:, 0], 4)) if len(s) > 5 else 0
k = np.ones(3) / 3; widS = np.convolve(wid, k, mode='same')
lo, hi = int(0.76 * NB), int(0.90 * NB)
neck_i = lo + int(np.argmin(widS[lo:hi]))
neck_z = z0 + (neck_i + 0.5) / NB * H if cfg.get('neck') is None else z0 + cfg['neck'] * H
def width_at(zz):
    i = int(np.clip((zz - z0) / H * NB, 0, NB - 1)); return float(widS[i])
f = cfg['fit']
sh_z = neck_z - f['shoulder_below_neck'] * H
sh_half = min(f['shoulder_half'] * H, 0.5 * width_at(sh_z) * 0.85) if width_at(sh_z) > 0 else f['shoulder_half'] * H
sh_half = max(sh_half, 0.07 * H)
hip_z = z0 + f['hip_z'] * H; hip_half = f['hip_half'] * H
knee_z = z0 + f['knee_z'] * H; ank_z = z0 + f['ankle_z'] * H
el_z = sh_z - f['upper_arm'] * H; wr_z = el_z - f['forearm'] * H; hand_z = wr_z - f['hand'] * H
chest_z = hip_z + 0.62 * (sh_z - hip_z)
out_ = f['arm_out'] * H
# cot tay: o moi do cao, mep ngoai (phan vi 98 cua |x|) tru ban kinh tay ~0,028H; lay median y cua diem gan mep
def arm_col(sg, zz):
    s = P[(np.abs(P[:, 2] - zz) < 0.02 * H) & (sg * (P[:, 0] - xc) > 0)]
    if len(s) < 10: return None
    edge = np.percentile(sg * (s[:, 0] - xc), 98); near = s[sg * (s[:, 0] - xc) > edge - 0.06 * H]
    return edge - 0.028 * H, float(np.median(near[:, 1]))
ARM = {}
for s, sg in (('L', 1), ('R', -1)):
    ARM[s] = {k: arm_col(sg, zz) for k, zz in (('el', el_z), ('wr', wr_z), ('ha', hand_z))}
L = {}
def add(name, x, y, z): L[name] = np.array([x, y, z], dtype=float)
add('root', xc, yc, z0); add('pelvis', xc, yc, hip_z); add('chest', xc, yc, chest_z); add('neck', xc, yc, neck_z)
hp = P[P[:, 2] > neck_z + 0.02 * H]  # tam dau tinh rieng (dau thuong lech truoc/sau so voi than)
hx, hy = (float(np.median(hp[:, 0])), float(np.median(hp[:, 1]))) if len(hp) > 20 else (xc, yc)
add('head_base', hx, hy, neck_z + 0.03 * H); add('head_top', hx, hy, z1)
for s, sg in (('L', 1), ('R', -1)):
    add('clav_' + s, xc + sg * 0.02 * H, yc, sh_z + 0.01 * H)
    add('shoulder_' + s, xc + sg * sh_half, yc, sh_z)
    def col(k, dflt_out):
        c = ARM[s][k] if cfg.get('arm_detect', True) else None
        if c is None or c[0] < sh_half * 0.6 or c[0] > sh_half * 2.2: return xc + sg * (sh_half + dflt_out), yc
        return xc + sg * c[0], c[1]
    ex, ey = col('el', out_); wx, wy = col('wr', 1.6 * out_); hx, hy = col('ha', 1.8 * out_)
    add('elbow_' + s, ex, ey + f['elbow_back'] * H, el_z)
    add('wrist_' + s, wx, wy, wr_z)
    add('hand_' + s, hx, hy, hand_z)
    add('hip_' + s, xc + sg * hip_half, yc, hip_z)
    add('knee_' + s, xc + sg * (hip_half + 0.005 * H), yc, knee_z)
    add('ankle_' + s, xc + sg * (hip_half + 0.005 * H), yc, ank_z)
    add('toe_' + s, xc + sg * (hip_half + 0.005 * H), yc - f['foot_len'] * H, z0 + 0.012 * H)
for key, d in cfg.get('override', {}).items():  # dich theo don vi H: "wrist_L": [dx, dy, dz]
    L[key] = L[key] + np.array(d) * H
report['landmarks'] = {k: [round(float(c), 4) for c in v] for k, v in L.items()}
report['height'] = round(float(H), 4)
json.dump(report['landmarks'], open(os.path.join(OUT, 'landmarks.json'), 'w'), indent=1)

# ---------------------------------------------------------------- 4. armature
BONES = [  # ten, cha, dau, duoi
    ('Root', None, 'root', None, (0, 0, 0.04 * H)),
    ('Pelvis', 'Root', 'pelvis', 'chest', None),
    ('Spine', 'Pelvis', 'pelvis', 'chest', None),
    ('Chest', 'Spine', 'chest', 'neck', None),
    ('Neck', 'Chest', 'neck', 'head_base', None),
    ('Head', 'Neck', 'head_base', 'head_top', None),
]
arm_data = bpy.data.armatures.new(CID + '_arm'); arm = bpy.data.objects.new(CID + '_rig', arm_data)
bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
eb = arm_data.edit_bones
def bone(name, parent, head, tail):
    b = eb.new(name); b.head = Vector(head); b.tail = Vector(tail)
    if (b.tail - b.head).length < 1e-4: b.tail = b.head + Vector((0, 0, 0.01))
    if parent: b.parent = eb[parent]
    return b
bone('Root', None, L['root'], L['root'] + np.array([0, 0, 0.05 * H]))
bone('Pelvis', 'Root', L['pelvis'] - np.array([0, 0, 0.02 * H]), L['pelvis'] + np.array([0, 0, 0.05 * H]))
bone('Spine', 'Pelvis', L['pelvis'] + np.array([0, 0, 0.05 * H]), L['chest'])
bone('Chest', 'Spine', L['chest'], L['neck'])
bone('Neck', 'Chest', L['neck'], L['head_base'])
bone('Head', 'Neck', L['head_base'], L['head_top'])
for s in 'LR':
    bone('Clavicle_' + s, 'Chest', L['clav_' + s] - np.array([0, 0, 0.0]), L['shoulder_' + s])
    bone('UpperArm_' + s, 'Clavicle_' + s, L['shoulder_' + s], L['elbow_' + s])
    bone('Forearm_' + s, 'UpperArm_' + s, L['elbow_' + s], L['wrist_' + s])
    bone('Hand_' + s, 'Forearm_' + s, L['wrist_' + s], L['hand_' + s])
    bone('Thigh_' + s, 'Pelvis', L['hip_' + s], L['knee_' + s])
    bone('Shin_' + s, 'Thigh_' + s, L['knee_' + s], L['ankle_' + s])
    bone('Foot_' + s, 'Shin_' + s, L['ankle_' + s], L['toe_' + s])
bpy.ops.object.mode_set(mode='OBJECT')
DEFORM = [b.name for b in arm_data.bones if b.name != 'Root']
for b in arm_data.bones: b.use_deform = b.name != 'Root'
arm.show_in_front = True
arm_data.display_type = 'STICK'

# ---------------------------------------------------------------- 5. skin
def seg_dist(Pp, a, b):
    ab = b - a; t = np.clip(((Pp - a) @ ab) / max(ab @ ab, 1e-12), 0, 1)
    return np.linalg.norm(Pp - (a + t[:, None] * ab), axis=1)

bone_seg = {}
for bn in DEFORM:
    b = arm_data.bones[bn]; bone_seg[bn] = (np.array(b.head_local), np.array(b.tail_local))
def comp_labels():
    par = np.arange(N)
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for a, b in edges:
        ra, rb = find(a), find(b)
        if ra != rb: par[ra] = rb
    return np.array([find(i) for i in range(N)])
def geodesic_weights():
    # Trong so theo khoang cach DOC BE MAT (Dijkstra tren canh mesh) tu cac dinh "hat giong" sat moi xuong.
    # Tay buong sat dui khong an sang dui vi duong di tren be mat phai vong qua than.
    import heapq
    sig = {'Pelvis': 0.08, 'Spine': 0.09, 'Chest': 0.10, 'Neck': 0.04, 'Head': 0.10,
           'Clavicle': 0.04, 'UpperArm': 0.05, 'Forearm': 0.045, 'Hand': 0.04, 'Thigh': 0.07, 'Shin': 0.055, 'Foot': 0.04}
    elen = np.linalg.norm(P[edges[:, 0]] - P[edges[:, 1]], axis=1)
    adj = [[] for _ in range(N)]
    for (a, b), l in zip(edges, elen): adj[a].append((b, l)); adj[b].append((a, l))
    Dseg = np.stack([seg_dist(P, *bone_seg[bn]) for bn in DEFORM], 1)
    near = Dseg.argmin(1)
    W = np.zeros((N, len(DEFORM))); G = np.full((N, len(DEFORM)), np.inf)
    for j, bn in enumerate(DEFORM):
        mine = np.where(near == j)[0]
        if not len(mine): continue
        a, b = bone_seg[bn]; ab = b - a
        tt = ((P[mine] - a) @ ab) / max(ab @ ab, 1e-12)
        mid = mine[(tt > 0.15) & (tt < 0.85)]  # chi lay hat giong o doan giua xuong: dau mut (ban tay sat hong) de lan
        if len(mid) >= 3: mine = mid
        dmin = Dseg[mine, j].min()
        seeds = mine[Dseg[mine, j] < dmin + 0.015 * H]
        dist = np.full(N, np.inf); hq = []
        for s in seeds: dist[s] = Dseg[s, j]; hq.append((dist[s], int(s)))
        heapq.heapify(hq); lim = 0.45 * H
        while hq:
            d, u = heapq.heappop(hq)
            if d > dist[u] or d > lim: continue
            for v, l in adj[u]:
                nd = d + l
                if nd < dist[v]: dist[v] = nd; heapq.heappush(hq, (nd, v))
        G[:, j] = dist
        base = bn.split('_')[0]
        W[:, j] = np.exp(-(dist / (sig[base] * H)) ** 2)
    # manh roi khong chua hat giong cua xuong nao -> dung trong so khoang cach thang
    lost = ~np.isfinite(G).any(1) | (W.sum(1) < 1e-5)
    if lost.any(): W[lost] = distance_weights()[lost]
    report['geodesic_fallback_verts'] = int(lost.sum())
    return W
def distance_weights():
    sig = {'Pelvis': 0.08, 'Spine': 0.10, 'Chest': 0.12, 'Neck': 0.05, 'Head': 0.10,
           'Clavicle': 0.05, 'UpperArm': 0.055, 'Forearm': 0.05, 'Hand': 0.05, 'Thigh': 0.075, 'Shin': 0.06, 'Foot': 0.05}
    W = np.zeros((N, len(DEFORM)))
    x = P[:, 0] - xc
    for j, bn in enumerate(DEFORM):
        a, b = bone_seg[bn]; base = bn.split('_')[0]
        d = seg_dist(P, a, b) / (sig[base] * H)
        w = np.exp(-d * d)
        if bn.endswith('_L') or bn.endswith('_R'):
            sg = 1 if bn.endswith('_L') else -1
            ramp = 0.04 * H if base in ('Thigh', 'Shin', 'Foot') else 0.02 * H
            w = w * np.clip((sg * x + ramp) / (2 * ramp), 0, 1)
        if base in ('Thigh', 'Shin', 'Foot'): w = w * (P[:, 2] < hip_z + 0.04 * H)
        if base in ('UpperArm', 'Forearm', 'Hand', 'Clavicle'): w = w * (P[:, 2] > hand_z - 0.04 * H)
        if base in ('Head', 'Neck'): w = w * (P[:, 2] > neck_z - 0.05 * H)
        W[:, j] = w
    return W
def prox_edges(r):
    # canh 'gia' noi cac dinh o gan nhau trong khong gian nhung roi nhau ve topo (ao/tay ao long, mat cat) de trong so lan deu
    out = []
    for i0 in range(0, N, 512):
        D = np.linalg.norm(P[i0:i0 + 512, None, :] - P[None, :, :], axis=2)
        ii, jj = np.where(D < r); ii = ii + i0; m = ii < jj; out.append(np.stack([ii[m], jj[m]], 1))
    return np.concatenate(out) if out else np.zeros((0, 2), int)
def smooth(W, it, a, edges=edges):
    for _ in range(it):
        S = np.zeros_like(W); C = np.zeros(N)
        np.add.at(S, edges[:, 0], W[edges[:, 1]]); np.add.at(S, edges[:, 1], W[edges[:, 0]])
        np.add.at(C, edges[:, 0], 1); np.add.at(C, edges[:, 1], 1)
        W = (1 - a) * W + a * S / np.maximum(C, 1)[:, None]
    return W
def finalize(W, rigid=False):
    W = np.maximum(W, 0)
    dead = W.sum(1) < 1e-6
    if dead.any():  # dinh khong co anh huong: lay xuong gan nhat
        for i in np.where(dead)[0]:
            dd = [np.linalg.norm(P[i] - (bone_seg[bn][0] + bone_seg[bn][1]) / 2) for bn in DEFORM]
            W[i, int(np.argmin(dd))] = 1
    if rigid:  # moi manh roi (loose part) di nguyen khoi theo xuong chiem da so; manh lien khoi bi chia theo dinh
        lab = comp_labels(); o = np.zeros_like(W); am = W.argmax(1); rep = {'whole': 0, 'split': 0}
        for c in np.unique(lab):
            idx = np.where(lab == c)[0]; vote = np.bincount(am[idx], weights=W[idx].max(1), minlength=W.shape[1])
            if vote.max() / vote.sum() >= 0.75 or len(idx) < 40:
                o[idx, vote.argmax()] = 1; rep['whole'] += 1
            else:  # manh lien qua khop (vd ca chan): giu trong so muot de mat cat khong bi keo gian
                Ws = W[idx].copy(); cut = np.argsort(-Ws, axis=1)[:, 4:]; np.put_along_axis(Ws, cut, 0, axis=1)
                o[idx] = Ws / Ws.sum(1, keepdims=True); rep['split'] += 1
        report['rigid_components'] = rep
        return o
    idx = np.argsort(-W, axis=1)[:, 4:]
    np.put_along_axis(W, idx, 0, axis=1)
    return W / W.sum(1, keepdims=True)
def apply_weights(W):
    for g in list(mesh.vertex_groups): mesh.vertex_groups.remove(g)
    for j, bn in enumerate(DEFORM): mesh.vertex_groups.new(name=bn)
    for j, bn in enumerate(DEFORM):
        vg = mesh.vertex_groups[bn]
        for i in np.where(W[:, j] > 1e-4)[0]: vg.add([int(i)], float(W[i, j]), 'REPLACE')
def read_weights():
    W = np.zeros((N, len(DEFORM))); gi = {g.index: DEFORM.index(g.name) for g in mesh.vertex_groups if g.name in DEFORM}
    for v in mesh.data.vertices:
        for g in v.groups:
            if g.group in gi: W[v.index, gi[g.group]] = g.weight
    return W
def leak(W):
    x = P[:, 0] - xc; m = 0.03 * H; tot = 0; bad = 0
    for j, bn in enumerate(DEFORM):
        if bn.endswith('_L'): bad += W[x < -m, j].sum()
        if bn.endswith('_R'): bad += W[x > m, j].sum()
    return float(bad / N)
def legs_cross(W):  # chan trai anh huong len nua ben phai va nguoc lai (tinh theo vung duoi hong)
    x = P[:, 0] - xc; low = P[:, 2] < hip_z - 0.05 * H; m = 0.02 * H; bad = 0.0
    for j, bn in enumerate(DEFORM):
        if bn.split('_')[0] in ('Thigh', 'Shin', 'Foot'):
            if bn.endswith('_L'): bad += W[low & (x < -m), j].sum()
            else: bad += W[low & (x > m), j].sum()
    return float(bad / max(1, low.sum()))

mode = cfg['weights']; report['weights_requested'] = mode
mesh.parent = arm
arm_mod = mesh.modifiers.new('Armature', 'ARMATURE'); arm_mod.object = arm
used = None
if mode == 'auto':
    for o in bpy.context.scene.objects: o.select_set(False)
    mesh.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm
    mesh.parent = None; mesh.modifiers.clear()
    try:
        with bpy.context.temp_override(active_object=arm, selected_objects=[mesh, arm], selected_editable_objects=[mesh, arm]):
            bpy.ops.object.parent_set(type='ARMATURE_AUTO')
        Wa = read_weights(); un = int((Wa.sum(1) < 1e-4).sum())
        report['auto'] = {'unweighted_verts': un, 'leak': round(leak(Wa), 4), 'legs_cross': round(legs_cross(Wa), 4)}
        if un > 0.01 * N or leak(Wa) > 0.08 or legs_cross(Wa) > 0.12:
            report['auto']['verdict'] = 'reject -> geodesic weights'; mode = 'geodesic'
        else:
            report['auto']['verdict'] = 'accepted'; used = 'auto'; apply_weights(finalize(Wa))
    except Exception as e:
        report['auto'] = {'error': str(e)[:200], 'verdict': 'failed -> geodesic weights'}; mode = 'geodesic'
    mesh.parent = arm
    if not mesh.modifiers: mm = mesh.modifiers.new('Armature', 'ARMATURE'); mm.object = arm
if used is None:
    rigid = mode == 'rigid'
    if mode == 'segment':  # cat khuc: moi dinh thuoc dung 1 doan co the (dau/than/tay/chan...), chi lam mem 1 vong o mep cat
        Wg = smooth(geodesic_weights(), 2, 0.5); H1 = np.zeros_like(Wg); H1[np.arange(N), Wg.argmax(1)] = 1
        pe = prox_edges(cfg.get('prox', 0.012) * H); report['prox_edges'] = int(len(pe))
        Wd = smooth(H1, cfg.get('seg_soft', 1), 0.5, np.concatenate([edges, pe]))
        Wd = finalize(Wd); apply_weights(Wd); used = 'segment'; rigid = None
    if rigid is not None:
        Wd = geodesic_weights() if (mode == 'geodesic' or (rigid and cfg.get('geodesic', True))) else distance_weights()
        Wd = smooth(Wd, cfg.get('smooth', 2), 0.5)
        if cfg.get('prox'):
            pe = prox_edges(cfg['prox'] * H); report['prox_edges'] = int(len(pe))
            Wd = smooth(Wd, cfg.get('prox_it', 6), 0.5, np.concatenate([edges, pe]))
        Wd = finalize(Wd, rigid); apply_weights(Wd); used = 'rigid' if rigid else mode
Wf = read_weights()
report['weights_used'] = used
report['weight_checks'] = {'unweighted': int((Wf.sum(1) < 1e-4).sum()), 'max_influences': int(((Wf > 1e-4).sum(1)).max()),
                            'sum_min': round(float(Wf.sum(1).min()), 3), 'sum_max': round(float(Wf.sum(1).max()), 3),
                            'lr_leak': round(leak(Wf), 4), 'legs_cross': round(legs_cross(Wf), 4)}

# ---------------------------------------------------------------- 6. animation
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
pb = arm.pose.bones
for b in pb: b.rotation_mode = 'XYZ'
REST = {b.name: arm_data.bones[b.name].matrix_local.to_3x3().to_quaternion() for b in pb}
def rot(name, ax, ang):  # xoay quanh truc the gioi (he rest) ax, goc rad, -> euler cuc bo cua xuong
    q_world = Quaternion(ax, ang); r = REST[name]
    q = r.inverted() @ q_world @ r
    pb[name].rotation_euler = q.to_euler('XYZ')
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
def clear_pose():
    for b in pb: b.rotation_euler = (0, 0, 0); b.location = (0, 0, 0)
def key(frame):
    for b in pb:
        b.keyframe_insert('rotation_euler', frame=frame)
        if b.name in ('Root', 'Pelvis'): b.keyframe_insert('location', frame=frame)
dress = cfg.get('dress', False)
LEG = 0.20 if dress else cfg['walk']['leg']; KNEE = 0.30 if dress else cfg['walk']['knee']
ARMS = cfg['walk']['arm']; BOB = cfg['walk']['bob'] * H
def set_walk(ph):  # ph in [0,1)
    clear_pose(); a = 2 * math.pi * ph
    sL, sR = math.sin(a), math.sin(a + math.pi)
    for s, sw in (('L', sL), ('R', sR)):
        rot('Thigh_' + s, X, -LEG * sw)                              # truoc = goc am quanh X (huong -Y)
        kn = max(0.0, math.sin(a + (0 if s == 'L' else math.pi) + 1.2)) * KNEE  # gap goi khi chan dua ve truoc
        rot('Shin_' + s, X, kn)
        rot('Foot_' + s, X, -0.25 * kn * 0.5 + 0.1 * sw)
        rot('UpperArm_' + s, X, ARMS * sw)                          # tay doi nghich chan
        rot('Forearm_' + s, X, -0.15 - 0.2 * max(0, sw) * ARMS)
    pb['Pelvis'].location = (0, 0, -abs(math.cos(a)) * BOB + 0.5 * BOB)
    rot('Pelvis', Z, 0.10 * math.sin(a)); rot('Chest', Z, -0.12 * math.sin(a)); rot('Head', Z, 0.05 * math.sin(a))
    pb['Pelvis'].location[0] = 0.01 * H * math.sin(a)
def set_idle(ph):
    clear_pose(); a = 2 * math.pi * ph; br = math.sin(a)
    rot('Chest', X, -0.025 * br); rot('Spine', X, 0.012 * br)
    rot('Pelvis', Z, 0.012 * math.sin(a * 0.5 + 1))
    for s in 'LR':
        rot('UpperArm_' + s, Y, (0.015 if s == 'L' else -0.015) * br)
        rot('Forearm_' + s, X, -0.02 * br)
actions = {}
def record(name, n, fn, step=1):
    clear_pose(); arm.animation_data_create(); act = bpy.data.actions.new(name); arm.animation_data.action = act
    for fr in range(n + 1):
        fn(fr / n if n else 0); key(1 + fr * step)
    act.use_fake_user = True; actions[name] = act
    arm.animation_data.action = None
record('Idle', 48, set_idle)
record('Walk', 24, set_walk)
def set_reach(ph):  # voi tay phai ve phia truoc (-Y) roi ve
    clear_pose(); e = math.sin(math.pi * ph)
    rot('UpperArm_R', X, -1.45 * e); rot('Forearm_R', X, -0.35 * e); rot('Chest', X, -0.12 * e); rot('Head', X, 0.1 * e)
    rot('UpperArm_L', X, -0.25 * e)
record('Reach', 24, set_reach)
def set_lunge(ph):  # lao ve phia truoc, hai tay giang
    clear_pose(); e = math.sin(math.pi * min(1, ph * 1.0))
    rot('Spine', X, -0.45 * e); rot('Chest', X, -0.35 * e); rot('Head', X, 0.35 * e)
    for s, sg in (('L', 1), ('R', -1)):
        rot('UpperArm_' + s, X, -1.2 * e); rot('UpperArm_' + s, Y, 0.0)
        rot('Thigh_' + s, X, -0.5 * e if s == 'L' else 0.25 * e); rot('Shin_' + s, X, 0.1 * e if s == 'L' else 0.5 * e)
    pb['Pelvis'].location = (0, -0.12 * H * e, -0.05 * H * e)
record('Lunge', 12, set_lunge)
def set_turn(ph):  # quay nguoi: than xoay truoc, hong theo sau, chan buoc nhe
    clear_pose(); e = math.sin(math.pi * ph); a = 2 * math.pi * ph
    rot('Chest', Z, 0.45 * e); rot('Head', Z, 0.35 * e); rot('Pelvis', Z, 0.15 * e)
    rot('Thigh_L', X, -0.18 * math.sin(a)); rot('Thigh_R', X, 0.18 * math.sin(a))
    rot('Shin_L', X, 0.2 * max(0, math.sin(a))); rot('Shin_R', X, 0.2 * max(0, -math.sin(a)))
record('Turn', 24, set_turn)
if cfg.get('axe'):  # tuong cam riu: 2 dang tinh, runtime tron theo e (0 = chong riu tren goc cay, 1 = gio bo)
    A = cfg['axe']
    # Diem nam (grip) = co tay + 0,08 m theo huong cang tay o dang bind; huong can rieu = thang dung o dang AxeRest.
    # Giong het runtime (world3d.js, tuong 0). Tay trai duoc giai IK de nam can rieu thap hon tay phai `low` m.
    clear_pose(); bpy.context.view_layer.update()
    def bm(n): return arm.matrix_world @ pb[n].matrix
    hp = bm('Hand_R').translation; fd = (hp - bm('Forearm_R').translation).normalized()
    grip_local = bm('Hand_R').inverted() @ (hp + fd * 0.08)
    def set_axe(p):
        clear_pose()
        for bn, ang in p.items():
            if bn.endswith('_L'): continue
            rot(bn, X, ang)
    set_axe(A['rest']); bpy.context.view_layer.update()
    dir_local = bm('Hand_R').to_3x3().inverted() @ Vector((0, 0, 1))
    arm['axe_grip'] = list(grip_local); arm['axe_dir'] = list(dir_local)
    tgt = bpy.data.objects.new('ik_t', None); bpy.context.scene.collection.objects.link(tgt)
    def two_hand(p):
        set_axe(p); bpy.context.view_layer.update()
        gw = bm('Hand_R') @ grip_local; dw = (bm('Hand_R').to_3x3() @ dir_local).normalized()
        tgt.location = gw - dw * A.get('low', 0.32) + Vector(A.get('left_off', (0, 0, 0)))
        ik = pb['Forearm_L'].constraints.new('IK'); ik.target = tgt; ik.chain_count = 2
        bpy.context.view_layer.update()
        mats = {n: pb[n].matrix.copy() for n in ('UpperArm_L', 'Forearm_L')}
        pb['Forearm_L'].constraints.remove(ik)
        for n in ('UpperArm_L', 'Forearm_L'):
            pb[n].matrix = mats[n]; bpy.context.view_layer.update()
            pb[n].rotation_euler = pb[n].matrix_basis.to_euler('XYZ')
        if 'hand_L' in A: rot('Hand_L', X, A['hand_L'])
    record('AxeRest', 1, lambda ph: two_hand(A['rest']))
    record('AxeRaise', 1, lambda ph: two_hand(A['raise']))
    bpy.data.objects.remove(tgt, do_unlink=True)
if cfg.get('pose'):  # dang dung rieng cho tuong sap (contrapposto, nghieng dau...): clip 'Pose' 1 khung, runtime ap 1 lan
    def set_pose(ph):
        clear_pose()
        for bn, ax, ang in cfg['pose']: rot(bn, {'X': X, 'Y': Y, 'Z': Z}[ax], ang)
    record('Pose', 1, set_pose)
clear_pose(); bpy.ops.object.mode_set(mode='OBJECT')
stride = 2 * (L['hip_L'][2] - L['ankle_L'][2]) * math.sin(LEG)  # do dai buoc (m) moi nua chu ky ~ 2*L*sin
report['walk'] = {'cycle_s': 1.0, 'stride_m': round(stride * 2, 3), 'speed_mps': round(stride * 2 / 1.0, 3), 'leg_swing': LEG, 'knee': KNEE}
arm['walk_speed'] = float(stride * 2 / 1.0)
arm['walk_cycle'] = 1.0

# ---------------------------------------------------------------- 7. kiem tra bien dang + anh
def eval_pts():
    dg = bpy.context.evaluated_depsgraph_get(); ev = mesh.evaluated_get(dg)
    return np.array([v.co[:] for v in ev.data.vertices])
POSES = {
    'head_turn': [('Head', Z, 0.7)], 'shoulder_up': [('UpperArm_L', Y, -1.2)], 'elbow_flex': [('UpperArm_R', X, -0.6), ('Forearm_R', X, -1.6)],
    'hip_flex': [('Thigh_L', X, -0.9)], 'knee_bend': [('Thigh_R', X, -0.7), ('Shin_R', X, 1.3)], 'ankle_rot': [('Foot_L', X, -0.5)],
}
rest = eval_pts(); el = lambda Q: np.linalg.norm(Q[edges[:, 0]] - Q[edges[:, 1]], axis=1)
rest_len = el(rest); defo = {}
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='POSE')
for name, ops in POSES.items():
    clear_pose()
    for bn, ax, ang in ops: rot(bn, ax, ang)
    bpy.context.view_layer.update()
    Q = eval_pts(); r = el(Q) / np.maximum(rest_len, 1e-6)
    defo[name] = {'max_edge_stretch': round(float(np.percentile(r, 99.9)), 2), 'max_edge_squash': round(float(np.percentile(r, 0.1)), 2),
                  'max_disp_m': round(float(np.linalg.norm(Q - rest, axis=1).max()), 3)}
clear_pose(); bpy.ops.object.mode_set(mode='OBJECT')
report['deformation'] = defo

if '--shots' in OPT:
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
    sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.55, 0.55, 0.55)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = H * 1.35
    sc.render.resolution_x, sc.render.resolution_y = 360, 480
    zc = z0 + H / 2
    def shot(fn, direction):
        cam.location = Vector((xc, yc, zc)) + Vector(direction) * 8
        cam.rotation_euler = (Vector((0, 0, 0)) - Vector(direction)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(OUT, fn); bpy.ops.render.render(write_still=True)
    # anh xuong: que noi cac khop (tru tron) + khop (cau do), mesh xuyen thau
    red = bpy.data.materials.new('lm'); red.diffuse_color = (1, 0.05, 0.05, 1)
    yel = bpy.data.materials.new('bn'); yel.diffuse_color = (1, 0.85, 0.1, 1)
    marks = []
    for b in arm_data.bones:
        if b.name == 'Root': continue
        h, t = b.head_local, b.tail_local
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.012 * H, location=h, segments=10, ring_count=6)
        o = bpy.context.active_object; o.data.materials.append(red); marks.append(o)
        d = t - h
        if d.length > 1e-4:
            bpy.ops.mesh.primitive_cylinder_add(radius=0.004 * H, depth=d.length, location=(h + t) / 2, vertices=6)
            o = bpy.context.active_object; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = d.to_track_quat('Z', 'Y')
            o.data.materials.append(yel); marks.append(o)
    sc.display.shading.show_xray = True; sc.display.shading.xray_alpha = 0.35; sc.display.shading.color_type = 'MATERIAL'
    shot('skeleton_front.png', (0, -1, 0)); shot('skeleton_side.png', (1, 0, 0))
    sc.display.shading.show_xray = False; sc.display.shading.color_type = 'TEXTURE'
    for o in marks: bpy.data.objects.remove(o, do_unlink=True)
    # anh trong so: mau theo xuong chiem uu the (vertex color)
    Wv = read_weights(); dom = Wv.argmax(1)
    pal = np.array([[np.sin(k * 2.4) * 0.5 + 0.5, np.sin(k * 2.4 + 2) * 0.5 + 0.5, np.sin(k * 2.4 + 4) * 0.5 + 0.5] for k in range(len(DEFORM))])
    ca = mesh.data.color_attributes.new('wdom', 'FLOAT_COLOR', 'POINT')
    for i in range(N): ca.data[i].color = (*pal[dom[i]], 1)
    sc.display.shading.color_type = 'VERTEX'
    shot('weights_front.png', (0, -1, 0)); shot('weights_side.png', (1, 0, 0))
    sc.display.shading.color_type = 'TEXTURE'
    mesh.data.color_attributes.remove(ca)
    mesh.select_set(True)
    shot('front.png', (0, -1, 0)); shot('back.png', (0, 1, 0))
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='POSE')
    for name, ops in POSES.items():
        clear_pose()
        for bn, ax, ang in ops: rot(bn, ax, ang)
        bpy.context.view_layer.update()
        shot('pose_' + name + '.png', (0, -1, 0) if name != 'hip_flex' and name != 'knee_bend' else (1, -0.3, 0))
    clear_pose()
    # khung hinh buoc di: 4 pha
    for ph in (0.0, 0.25, 0.5, 0.75):
        set_walk(ph); bpy.context.view_layer.update(); shot('walk_%02d.png' % int(ph * 100), (1, 0, 0))
    clear_pose(); bpy.ops.object.mode_set(mode='OBJECT'); arm.hide_render = False

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, CID + '.blend'))
json.dump(report, open(os.path.join(OUT, 'report.json'), 'w'), indent=1)

# ---------------------------------------------------------------- 8. xuat GLB
if '--no-export' not in OPT:
    dst = os.path.join(GAME, cfg['export'].format(id=CID)); os.makedirs(os.path.dirname(dst), exist_ok=True)
    for o in bpy.context.scene.objects: o.select_set(o in (mesh, arm))
    bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', use_selection=True, export_animations=True,
                              export_animation_mode='ACTIONS', export_skins=True, export_def_bones=True, export_force_sampling=True,
                              export_optimize_animation_size=True, export_yup=True, export_image_format='AUTO', export_extras=True)
    report['export'] = {'path': cfg['export'].format(id=CID), 'bytes': os.path.getsize(dst)}
    json.dump(report, open(os.path.join(OUT, 'report.json'), 'w'), indent=1)
print('RIGDONE', CID, json.dumps({k: report[k] for k in ('weights_used', 'weight_checks')}))
