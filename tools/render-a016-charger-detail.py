#!/usr/bin/env python3
"""Additional actual-scene port and viewer-focus CPU views; geometry unchanged."""
from pathlib import Path
import hashlib
path=Path(__file__).with_name('render-accessory-review.py')
source=path.read_text()
marker="    if data.get('expanded'):"
assert source.count(marker)==1
source=source.replace(marker,"    views += [('usb-c-mouth','original',(0,1,.12)),('pogo-mouth','original',(.15,-1,.40)),('viewer-unknown-expanded','expanded',(0,0,1))]\n"+marker)
marker="        target = args.output/(data['id']+'-'+view+'.png')"
assert source.count(marker)==1
source=source.replace(marker,"""        if view=='viewer-unknown-expanded':
            # Exact actual viewer frameAssembly camera from the independent
            # Three check: FOV32, aspect16/9, near2mm, all scene meshes retained.
            camera_data.type='PERSP'
            camera_data.sensor_fit='VERTICAL'
            camera_data.sensor_height=32
            camera_data.lens=32/(2*math.tan(math.radians(32/2)))
            camera_data.clip_start=.002
            scene.render.resolution_x=args.size
            scene.render.resolution_y=round(args.size*9/16)
            camera.location=(0,0,.01823461736543588)
            camera.rotation_euler=(0,0,0)
        else:
            camera_data.type='ORTHO'
            camera_data.clip_start=.0001
            scene.render.resolution_x=scene.render.resolution_y=args.size
"""+marker)
exec(compile(source,str(path),'exec'))
