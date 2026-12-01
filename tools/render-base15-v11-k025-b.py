#!/usr/bin/env python3
"""Complete K025-B kit, body/details and literal public whole-scene UNKNOWN camera."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');s=path.read_text();marker='    if args.views:';assert s.count(marker)==1
s=s.replace(marker,"    views += [('whole-kit-front','original',(0,0,1)),('whole-kit-oblique','original',(.4,-.7,1)),('dc-side-original','original',(-1,0,0)),('dc-side-purple','purple-clear',(-1,0,0)),('proto-hole-detail','original',(0,0,1)),('mbus-detail','original',(.4,-.5,1)),('buck-expanded-detail','expanded',(0,1,-.75)),('loose-hy1-detail','original',(.15,-1,.3)),('loose-hy2-detail','original',(.15,-1,.3)),('case-inside-expanded-detail','expanded',(.5,-.6,1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
s=s.replace('        point_camera(camera,review_center,direction)',"        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
s=s.replace('        lamp_data.energy = strength','        lamp_data.energy = strength * max(1,(max(size)/.07)**2)')
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert s.count(marker)==1
s=s.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.sensor_fit='VERTICAL'
        camera_data.shift_x=camera_data.shift_y=0
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view in ['original-front','original-back','original-side','gold-oblique','gold-back','purple-oblique','purple-back']:
            camera_data.ortho_scale=.068
            point_camera(camera,Vector((0,0,.0104)),direction)
        elif view.startswith('whole-kit'):
            camera_data.ortho_scale=.108
            point_camera(camera,Vector((.0098,0,.0097)),direction)
        elif view.startswith('dc-side'):
            camera_data.ortho_scale=.059
            scene.render.resolution_y=round(args.size*.6)
            point_camera(camera,Vector((-.025,0,.008)),direction)
        elif view=='proto-hole-detail':
            camera_data.ortho_scale=.042
            point_camera(camera,Vector((-.003,-.004,.015)),direction)
        elif view=='mbus-detail':
            camera_data.ortho_scale=.049
            point_camera(camera,Vector((.018,0,.0174)),direction)
        elif view=='buck-expanded-detail':
            camera_data.ortho_scale=.052
            point_camera(camera,Vector((-.004,.015,.037)),direction)
        elif view in ['loose-hy1-detail','loose-hy2-detail']:
            camera_data.ortho_scale=.022
            point_camera(camera,Vector((.042,.010 if view=='loose-hy1-detail' else -.008,.002)),direction)
        elif view=='case-inside-expanded-detail':
            camera_data.ortho_scale=.074
            point_camera(camera,Vector((0,0,-.007)),direction)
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
