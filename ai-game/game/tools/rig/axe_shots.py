import bpy, sys, os, math
from mathutils import Vector
out = sys.argv[sys.argv.index('--')+1]; tag0 = sys.argv[sys.argv.index('--')+2] if len(sys.argv) > sys.argv.index('--')+2 else ''
arm = [o for o in bpy.data.objects if o.type=='ARMATURE'][0]
mesh = [o for o in bpy.data.objects if o.type=='MESH'][0]
sc = bpy.context.scene; sc.render.engine='BLENDER_WORKBENCH'; sc.display.shading.light='STUDIO'; sc.display.shading.color_type='TEXTURE'
sc.world = bpy.data.worlds.new('w'); sc.world.color=(0.55,0.55,0.55)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera=cam
cam.data.type='ORTHO'; cam.data.ortho_scale=2.6; sc.render.resolution_x=300; sc.render.resolution_y=400
bb=[mesh.matrix_world@Vector(c) for c in mesh.bound_box]; ctr=sum(bb,Vector())/8
mat = bpy.data.materials.new('s'); mat.diffuse_color=(0.9,0.7,0.1,1)
arm.animation_data_create()
for name in ('AxeRest','AxeRaise'):
    arm.animation_data.action = bpy.data.actions[name]; sc.frame_set(1); bpy.context.view_layer.update()
    pb = arm.pose.bones; hm = arm.matrix_world @ pb['Hand_R'].matrix
    gw = hm @ Vector(arm['axe_grip']); dw = (hm.to_3x3() @ Vector(arm['axe_dir'])).normalized()
    a, b = gw - dw*0.75, gw + dw*0.50
    bpy.ops.mesh.primitive_cylinder_add(radius=0.012, depth=(b-a).length, location=(a+b)/2)
    st = bpy.context.active_object; st.rotation_mode='QUATERNION'; st.rotation_quaternion = (b-a).to_track_quat('Z','Y'); st.data.materials.append(mat)
    bpy.ops.mesh.primitive_cube_add(size=1, location=b - dw*0.0); bl = bpy.context.active_object; bl.scale=(0.22,0.03,0.15); bl.rotation_mode='QUATERNION'; bl.rotation_quaternion=(b-a).to_track_quat('Z','Y'); bl.data.materials.append(mat)
    for tag, d in (('f',(0,-1,0)),('s',(1,0,0)),('q',(0.7,-0.7,0.2))):
        cam.location = ctr + Vector(d)*8; cam.rotation_euler=(-Vector(d)).to_track_quat('-Z','Y').to_euler()
        sc.render.filepath = os.path.join(out, f'{name}_{tag}.png'); bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(st, do_unlink=True); bpy.data.objects.remove(bl, do_unlink=True)