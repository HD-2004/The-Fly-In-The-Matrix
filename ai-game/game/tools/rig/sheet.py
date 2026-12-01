# Ghep anh thanh 1 bang: blender -b -P tools/rig/sheet.py -- <out.png> <cols> <dir> <name>...
import bpy, sys, os, numpy as np
a = sys.argv[sys.argv.index('--') + 1:]; out, cols, d, names = a[0], int(a[1]), a[2], a[3:]
tiles = []
for n in names:
    p = os.path.join(d, n + '.png')
    if os.path.exists(p):
        im = bpy.data.images.load(p); w, h = im.size
        tiles.append(np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4))
    else: tiles.append(None)
h, w = next(t for t in tiles if t is not None).shape[:2]
rows = (len(tiles) + cols - 1) // cols
sheet = np.full((rows * h, cols * w, 4), 0.2, dtype=np.float32); sheet[..., 3] = 1
for i, t in enumerate(tiles):
    if t is None: continue
    r, c = divmod(i, cols); r = rows - 1 - r  # anh Blender: goc duoi-trai
    sheet[r * h:(r + 1) * h, c * w:(c + 1) * w] = t
im = bpy.data.images.new('sheet', cols * w, rows * h, alpha=True); im.pixels.foreach_set(sheet.ravel()); im.filepath_raw = out; im.file_format = 'PNG'; im.save()
print('SHEET', out)
