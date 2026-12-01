#!/usr/bin/env python3
"""Complete A166 assembly and sourcecomparison details; actual public focus."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');s=path.read_text()
marker='    if args.views:';assert s.count(marker)==1
s=s.replace(marker,"    views += [('audio-front-original','original',(0,1,0)),('audio-front-purple','purple-clear',(0,1,0)),('dock-nine-detail','original',(0,0,1)),('grille-sixtyone-detail','original',(0,0,1)),('source-left-paper-side','original',(-1,0,0)),('rear-hook-detail','original',(0,0,-1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
s=s.replace('        point_camera(camera,review_center,direction)',"        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert s.count(marker)==1
s=s.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.shift_x=camera_data.shift_y=0
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('audio-front'):
            camera_data.ortho_scale=.034
            point_camera(camera,Vector((0,.024,.00875)),direction)
        elif view=='dock-nine-detail':
            camera_data.ortho_scale=.030
            point_camera(camera,Vector((0,-.012,.008)),direction)
        elif view=='grille-sixtyone-detail':
            camera_data.ortho_scale=.031
            point_camera(camera,Vector((0,.012,.0175)),direction)
        elif view=='source-left-paper-side':
            camera_data.ortho_scale=.065
            point_camera(camera,Vector((-.012,0,.00875)),direction)
        elif view=='rear-hook-detail':
            camera_data.ortho_scale=.029
            point_camera(camera,Vector((0,.011,0)),direction)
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
