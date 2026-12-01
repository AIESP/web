#!/usr/bin/env python3
"""Full78object A005-V3 CPU source/body/caps/female/SWD/privacy/UNKNOWN review."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('caps-original','original',(.5,-.7,1)),('caps-gold','gold',(.5,-.7,1)),('caps-purple','purple-clear',(.5,-.7,1)),('back-source','original',(0,0,-1)),('female22-original','original',(0,.25,-1)),('female22-purple','purple-clear',(0,.25,-1)),('open-edge-original','original',(0,1,0)),('open-edge-purple','purple-clear',(0,1,0)),('mechanics-expanded','expanded',(0,1,.5)),('privacy-paper-original','original',(0,0,-1)),('privacy-paper-purple','purple-clear',(0,0,-1)),('swd-original','original',(0,0,-1)),('swd-purple','purple-clear',(0,0,-1)),('chin-logo','original',(.1,-.7,1)),('internal-unknown-expanded','expanded',(0,0,1)),('viewer-unknown-expanded','viewer-focus',(0,0,1)),('left-original','original',(-1,0,.3)),('left-purple','purple-clear',(-1,0,.3)),('bottom-original','original',(0,-1,.1))]\n"+marker)
source=source.replace("        lamp_data.energy = strength","        lamp_data.energy = strength*1.8")
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('caps-'):
            camera_data.ortho_scale=.078
            point_camera(camera,Vector((0,0,.007)),direction)
        elif view=='back-source':
            camera_data.ortho_scale=.068
            point_camera(camera,Vector((0,-.0015,.0021)),direction)
        elif view.startswith('female22-'):
            camera_data.ortho_scale=.042
            point_camera(camera,Vector((0,.0205,.001)),direction)
        elif view.startswith('open-edge-'):
            camera_data.ortho_scale=.060
            point_camera(camera,Vector((0,.024,.006)),direction)
        elif view=='mechanics-expanded':
            camera_data.ortho_scale=.064
            point_camera(camera,Vector((0,.008,.005)),direction)
        elif view.startswith('privacy-paper-'):
            camera_data.ortho_scale=.022
            point_camera(camera,Vector((.019,.0106,.0021)),direction)
        elif view.startswith('swd-'):
            camera_data.ortho_scale=.025
            point_camera(camera,Vector((-.013,.0025,.0021)),direction)
        elif view=='chin-logo':
            camera_data.ortho_scale=.027
            point_camera(camera,Vector((0,-.0245,.0112)),direction)
        elif view=='internal-unknown-expanded':
            camera_data.ortho_scale=.062
            point_camera(camera,Vector((0,0,.007)),direction)
        elif view.startswith('left-'):
            camera_data.ortho_scale=.064
            point_camera(camera,Vector((-.026,0,.006)),direction)
        elif view=='bottom-original':
            camera_data.ortho_scale=.062
            point_camera(camera,Vector((0,-.027,.006)),direction)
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
