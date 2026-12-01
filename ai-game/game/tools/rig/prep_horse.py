# Warhorse_Lite.glb (Literock, ban 2K) -> public/assets/props/Warhorse.glb: texture 1024 JPEG, giu xuong + clip (idle_loop, walk_loop, canter_loop, rear).
import bpy, os, sys
GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
src = os.path.join(GAME, 'asset-src', 'downloads_raw', 'Warhorse_Lite', 'Warhorse_Lite', 'Warhorse_Lite.glb')
dst = os.path.join(GAME, 'public', 'assets', 'props', 'Warhorse.glb')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for im in bpy.data.images:
    if im.size[0] > 1024: im.scale(1024, 1024)
for a in bpy.data.actions: a.use_fake_user = True
print('ACTIONS', [a.name for a in bpy.data.actions])
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=82,
                          export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True)
print('OUT', os.path.getsize(dst))