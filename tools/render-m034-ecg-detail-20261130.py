#!/usr/bin/env python3
"""Complete actualM034 scene, sourcefeature closeups andliteralviewer camera."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');source=p.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('main-front-detail','original',(0,0,1)),('main-back-detail','original',(0,0,-1)),('dc-original','original',(0,1,.02)),('dc-gold','gold',(0,1,.02)),('ecg-original','original',(0,-1,.10)),('ecg-purple','purple-clear',(0,-1,.10)),('harness-detail','original',(0,0,1)),('mbus-back-detail','original',(0,0,-1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('main-'):
            camera_data.ortho_scale=.066
            point_camera(camera,Vector((0,0,.004)),direction)
        elif view.startswith('dc-'):
            camera_data.ortho_scale=.059
            point_camera(camera,Vector((0,.027,-.0006)),direction)
        elif view.startswith('ecg-'):
            camera_data.ortho_scale=.059
            point_camera(camera,Vector((0,-.027,.0041)),direction)
        elif view=='harness-detail':
            camera_data.ortho_scale=.078
            point_camera(camera,Vector((-.061,.005,0)),direction)
        elif view=='mbus-back-detail':
            camera_data.ortho_scale=.046
            point_camera(camera,Vector((.0195,0,-.0021)),direction)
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
