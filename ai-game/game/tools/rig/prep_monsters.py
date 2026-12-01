# Chuẩn bị 3 model quái tải về: Rake (rig, có anim), Ghost girl (giảm mặt), Mandela (tách trái/phải).
# Chạy: blender -b -P prep_monsters.py -- <rake|ghost|mandela>
import bpy, sys, os, bmesh
from mathutils import Vector
mode = sys.argv[sys.argv.index('--') + 1]
SRC = os.path.expanduser('~/Downloads/')
OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'assets', 'props')) + os.sep

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def imp(name):
    bpy.ops.import_scene.gltf(filepath=SRC + name)
def meshes():
    return [o for o in bpy.context.scene.objects if o.type == 'MESH']
def shrink_images(px):
    for im in bpy.data.images:
        if im.size[0] > px or im.size[1] > px:
            w, h = im.size; k = px / max(w, h); im.scale(max(1, int(w * k)), max(1, int(h * k)))
def decimate(o, tris):
    bpy.context.view_layer.objects.active = o
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n > tris:
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n
        bpy.ops.object.modifier_apply(modifier=m.name)
    print('tris', o.name, n, '->', sum(len(p.vertices) - 2 for p in o.data.polygons))
def export(path, anims=False):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=anims, export_apply=not anims,
                              export_image_format='JPEG', export_jpeg_quality=80, use_selection=True)
    print('wrote', path, os.path.getsize(path) // 1024, 'KB')

reset()
if mode == 'rake':
    imp('the_rake.glb')
    keep = {'idle', 'walk', 'run', 'screech', 'search', 'standing run'}
    for a in list(bpy.data.actions):
        short = a.name.split('|')[-1].split('.')[0].strip()
        if short not in keep: bpy.data.actions.remove(a)
        else: a.name = short.replace(' ', '_')
    for o in bpy.context.scene.objects:
        if o.animation_data: o.animation_data.action = None  # clip nào cũng nằm trong NLA / kho action
    shrink_images(512)
    for o in meshes(): decimate(o, 7000)
    # đẩy mọi action thành NLA track để exporter xuất đủ clip
    arm = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE'][0]
    arm.animation_data_create()
    for a in bpy.data.actions:
        t = arm.animation_data.nla_tracks.new(); t.name = a.name; t.strips.new(a.name, 0, a)
    print('actions', [a.name for a in bpy.data.actions])
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=OUT + 'Rake.glb', export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS',
                              export_image_format='JPEG', export_jpeg_quality=80, use_selection=True)
    print('wrote Rake.glb', os.path.getsize(OUT + 'Rake.glb') // 1024, 'KB')
elif mode == 'ghost':
    imp('horror_ghost_character_-_blood_stained_spirit.glb')
    shrink_images(1024)
    for o in meshes(): decimate(o, 14000)
    export(OUT + 'Ghost_Girl.glb')
else:
    imp('intruder_and_alternate_-_mandela_catalogue.glb')
    shrink_images(512)
    bpy.ops.object.select_all(action='DESELECT')
    objs = {o.name: o for o in meshes()}
    print([ (n, len(o.data.vertices)) for n, o in objs.items()])
    alt = [o for n, o in objs.items() if 'Alternate' in n][0]
    bpy.context.view_layer.objects.active = alt; alt.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
    groups = {'L': [], 'R': []}
    for o in meshes():
        if 'Intruder' in o.name: continue
        mw = o.matrix_world; ws = [mw @ v.co for v in o.data.vertices]
        cx = sum(w.x for w in ws) / len(ws)
        groups['L' if cx < -40 else 'R' if cx > 15 else 'L'].append(o)
    for k, lst in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in lst: o.select_set(True)
        bpy.context.view_layer.objects.active = lst[0]
        bpy.ops.object.join()
        j = bpy.context.view_layer.objects.active; j.name = 'Mandela_' + k
        bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        ws = [j.matrix_world @ v.co for v in j.data.vertices]
        mn = Vector((min(w.x for w in ws), min(w.y for w in ws), min(w.z for w in ws)))
        mx = Vector((max(w.x for w in ws), max(w.y for w in ws), max(w.z for w in ws)))
        s = 1.8 / (mx.z - mn.z)
        for v in j.data.vertices:
            v.co = Vector(((v.co.x - (mn.x + mx.x) / 2) * s, (v.co.y - (mn.y + mx.y) / 2) * s, (v.co.z - mn.z) * s))
        j.data.update()
        decimate(j, 6000)
        bpy.ops.object.select_all(action='DESELECT'); j.select_set(True)
        p = OUT + 'Mandela_' + k + '.glb'
        bpy.ops.export_scene.gltf(filepath=p, export_format='GLB', export_image_format='JPEG', use_selection=True)
        print('wrote', p, os.path.getsize(p) // 1024, 'KB', 'verts', len(j.data.vertices), 'size', (mx - mn) * s)

