#!/usr/bin/env python3
"""Complete A115 assembly and sourcecomparison details; actual public focus."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');s=path.read_text()
marker='    if args.views:';assert s.count(marker)==1
s=s.replace(marker,"    views += [('hdmi-front-original','original',(0,1,0)),('hdmi-front-purple','purple-clear',(0,1,0)),('pcb-qn88-expanded-detail','expanded',(0,0,1)),('source-paper-detail','original',(0,0,1)),('din-upper-rail-detail','original',(0,0,-1)),('native-back-ring-m5-detail','original',(0,0,-1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
s=s.replace('        point_camera(camera,review_center,direction)',"        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert s.count(marker)==1
s=s.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.shift_x=camera_data.shift_y=0
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('hdmi-front'):
            camera_data.ortho_scale=.034
            point_camera(camera,Vector((0,.030,.01435)),direction)
        elif view=='pcb-qn88-expanded-detail':
            camera_data.ortho_scale=.030
            point_camera(camera,Vector((-.0005,-.008,.018)),direction)
        elif view=='source-paper-detail':
            camera_data.ortho_scale=.044
            point_camera(camera,Vector((0,.012,.0287)),direction)
        elif view=='din-upper-rail-detail':
            camera_data.ortho_scale=.040
            point_camera(camera,Vector((0,.022,.0017)),direction)
        elif view=='native-back-ring-m5-detail':
            camera_data.ortho_scale=.038
            point_camera(camera,Vector((0,-.005,.0034)),direction)
        elif view=='viewer-unknown-expanded':
            record=data['viewerFocusCamera']
            camera_data.type='PERSP'
            camera_data.sensor_fit='VERTICAL'
            camera_data.sensor_height=32
            camera_data.lens=32/(2*math.tan(math.radians(record['fov']/2)))
            camera_data.clip_start=record['near']*.001
            camera_data.clip_end=record['far']*.001
            scene.render.resolution_y=round(args.size/record['aspect'])
            camera_data.shift_x=record['projectionMatrix'][8]*record['aspect']/2
            camera_data.shift_y=record['projectionMatrix'][9]/2
            camera.location=tuple(v*.001 for v in record['position'])
            x,y,z,w=record['quaternion']
            camera.rotation_mode='QUATERNION'
            camera.rotation_quaternion=(w,x,y,z)
"""+marker)
exec(compile(s,str(path),'exec'))
