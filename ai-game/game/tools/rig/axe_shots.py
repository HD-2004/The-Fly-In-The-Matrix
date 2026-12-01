import bpy, sys, os
from mathutils import Vector
out = sys.argv[sys.argv.index('--')+1]
arm = [o for o in bpy.data.objects if o.type=='ARMATURE'][0]
mesh = [o for o in bpy.data.objects if o.type=='MESH'][0]
sc = bpy.context.scene; sc.render.engine='BLENDER_WORKBENCH'; sc.display.shading.light='STUDIO'; sc.display.shading.color_type='TEXTURE'
sc.world = bpy.data.worlds.new('w'); sc.world.color=(0.55,0.55,0.55)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera=cam
cam.data.type='ORTHO'; cam.data.ortho_scale=2.6; sc.render.resolution_x=300; sc.render.resolution_y=400
bb=[mesh.matrix_world@Vector(c) for c in mesh.bound_box]; ctr=sum(bb,Vector())/8
arm.animation_data_create()
for name in ('AxeRest','AxeRaise'):
    arm.animation_data.action = bpy.data.actions[name]; sc.frame_set(1)
    for tag, d in (('f',(0,-1,0)),('s',(1,0,0))):
        cam.location = ctr + Vector(d)*8; cam.rotation_euler=(-Vector(d)).to_track_quat('-Z','Y').to_euler()
        sc.render.filepath = os.path.join(out, f'{name}_{tag}.png'); bpy.ops.render.render(write_still=True)