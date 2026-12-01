#!/usr/bin/env python3
"""Complete actualM133 scene, sourcefeature closeups andliteralviewer camera."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');source=p.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('main-front-detail','original',(0,0,1)),('main-back-detail','original',(0,0,-1)),('bank-original','original',(-1,0,.08)),('bank-purple','purple-clear',(-1,0,.08)),('dc-original','original',(0,-1,.08)),('mbus-back-detail','original',(0,0,-1)),('included-mates-detail','original',(.2,-1,.9)),('included-caps-back-detail','original',(0,0,-1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('main-'):
            camera_data.ortho_scale=.063
            point_camera(camera,Vector((0,0,.003)),direction)
        elif view.startswith('bank-'):
            camera_data.ortho_scale=.050
            point_camera(camera,Vector((-.027,0,.001)),direction)
        elif view=='dc-original':
            camera_data.ortho_scale=.036
            point_camera(camera,Vector((.003,-.027,.002)),direction)
        elif view=='mbus-back-detail':
            camera_data.ortho_scale=.045
            point_camera(camera,Vector((.0195,0,.002)),direction)
        elif view=='included-mates-detail':
            camera_data.ortho_scale=.055
            point_camera(camera,Vector((0,-.044,-.003)),direction)
        elif view=='included-caps-back-detail':
            camera_data.ortho_scale=.039
            point_camera(camera,Vector((.042,0,-.005)),direction)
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
