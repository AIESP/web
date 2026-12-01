#!/usr/bin/env python3
"""Full actual M149 CPU scene, including module closeups and both real UNKNOWN viewer focuses."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');s=path.read_text();s=s.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="    if data.get('expanded'):";assert s.count(marker)==1
s=s.replace(marker,"    views += [('module-front-detail','original',(0,0,1)),('module-back-detail','original',(0,0,-1)),('module-oblique-detail','original',(.6,-.7,1)),('selectors-expanded-detail','expanded',(0,0,-1)),('rf-centerpin-detail','original',(0,1,.1)),('dc-battery-detail','original',(0,-1,.05)),('ten-vents-detail','original',(-1,0,.1)),('name-paper-detail','original',(1,0,.01)),('antenna-868-detail','original',(.1,.2,1)),('antenna-innerhole-detail','original',(0,-1,.01)),('viewer-focus-unknown-main','viewer-focus-unknown-main',(0,0,1)),('viewer-focus-unknown-stamp','viewer-focus-unknown-stamp',(0,0,1))]\n"+marker)
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert s.count(marker)==1
s=s.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.clip_end=10
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('module-'):
            camera_data.ortho_scale=.082
            point_camera(camera,Vector((0,0,0)),direction)
        elif view=='selectors-expanded-detail':
            camera_data.ortho_scale=.065
            point_camera(camera,Vector((.003,0,-.023)),direction)
        elif view=='rf-centerpin-detail':
            camera_data.ortho_scale=.030
            point_camera(camera,Vector((-.011,.029,-.002)),direction)
        elif view=='dc-battery-detail':
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((0,-.027,-.003)),direction)
        elif view=='ten-vents-detail':
            camera_data.ortho_scale=.065
            point_camera(camera,Vector((-.027,0,-.003)),direction)
        elif view=='name-paper-detail':
            camera_data.ortho_scale=.065
            point_camera(camera,Vector((.027,.005,-.003)),direction)
        elif view=='antenna-868-detail':
            camera_data.ortho_scale=.042
            point_camera(camera,Vector((-.047,-.017,-.0038)),direction)
        elif view=='antenna-innerhole-detail':
            camera_data.ortho_scale=.025
            point_camera(camera,Vector((-.047,-.035,-.0038)),direction)
        elif view.startswith('viewer-focus-'):
            record=data['viewerFocusCameras'][view.removeprefix('viewer-focus-')]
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
"""+marker);exec(compile(s,str(path),'exec'))
