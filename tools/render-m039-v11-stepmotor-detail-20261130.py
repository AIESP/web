#!/usr/bin/env python3
"""Complete actualM039-V11 scene, sourcefeature closeups andliteralviewer camera."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');source=p.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('main-front-detail','original',(0,0,1)),('main-back-detail','original',(0,0,-1)),('motor-original','original',(-1,0,.08)),('motor-purple','purple-clear',(-1,0,.08)),('input-original','original',(0,1,.08)),('power-original','original',(0,-1,.2)),('mbus-back-detail','original',(0,0,-1)),('included-green-mates-detail','original',(.15,-1,.7)),('included-orange-mate-detail','original',(.15,-1,.7)),('side-name-inspection','original',(1,0,.55)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('main-'):
            camera_data.ortho_scale=.063
            point_camera(camera,Vector((0,0,.003)),direction)
        elif view.startswith('motor-'):
            camera_data.ortho_scale=.052
            point_camera(camera,Vector((-.027,0,.0016)),direction)
        elif view=='input-original':
            camera_data.ortho_scale=.047
            point_camera(camera,Vector((0,.027,.0016)),direction)
        elif view=='power-original':
            camera_data.ortho_scale=.055
            point_camera(camera,Vector((-.001,-.027,.0008)),direction)
        elif view=='mbus-back-detail':
            camera_data.ortho_scale=.045
            point_camera(camera,Vector((.0195,0,.002)),direction)
        elif view=='included-green-mates-detail':
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((0,-.049,-.002)),direction)
        elif view=='included-orange-mate-detail':
            camera_data.ortho_scale=.029
            point_camera(camera,Vector((.043,0,-.001)),direction)
        elif view=='side-name-inspection':
            camera_data.ortho_scale=.049
            point_camera(camera,Vector((.027,0,0)),direction)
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
exec(compile(source,str(p),'exec'))
