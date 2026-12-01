#!/usr/bin/env python3
"""Current complete-scene A167 own ports/dock/focus CPU views."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('opposite-original','original',(.5,.7,1)),('opposite-gold','gold',(.5,.7,1)),('opposite-purple','purple-clear',(.5,.7,1)),('ports-original','original',(0,-1,.05)),('ports-purple','purple-clear',(0,-1,.05)),('dock-original','original',(.12,-.25,1)),('dock-purple','purple-clear',(.12,-.25,1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('ports-'):
            camera_data.ortho_scale=.027
            point_camera(camera,Vector((0,-.0362,.0125)),direction)
        elif view.startswith('dock-'):
            camera_data.ortho_scale=.036
            point_camera(camera,Vector((0,0,.052)),direction)
        elif view=='viewer-unknown-expanded':
            record=data['viewerFocusCamera']
            camera_data.type='PERSP'
            camera_data.sensor_fit='VERTICAL'
            camera_data.sensor_height=32
            camera_data.lens=32/(2*math.tan(math.radians(record['fov']/2)))
            camera_data.clip_start=record['near']*.001
            camera_data.clip_end=record['far']*.001
            scene.render.resolution_y=round(args.size/record['aspect'])
            camera.location=tuple(v*.001 for v in record['position'])
            x,y,z,w=record['quaternion']
            camera.rotation_mode='QUATERNION'
            camera.rotation_quaternion=(w,x,y,z)
"""+marker)
exec(compile(source,str(path),'exec'))
