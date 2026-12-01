#!/usr/bin/env python3
"""Complete three-resource kit plus scoped base/details and literal public focus."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');s=path.read_text();marker='    if args.views:';assert s.count(marker)==1
s=s.replace(marker,"    views += [('whole-kit-front','original',(0,0,1)),('whole-kit-oblique','original',(.4,-.7,1)),('grove-rf-front-original','original',(0,1,0)),('grove-rf-front-purple','purple-clear',(0,1,0)),('terminal-rear-original','original',(0,-1,0)),('pcb-sop8-expanded-detail','expanded',(0,0,1)),('included-plug-detail','original',(.3,-.8,1)),('antenna-mouth-detail','original',(-1,0,0)),('source-paper-detail','original',(0,0,1)),('din-back-detail','original',(0,0,-1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
s=s.replace('        point_camera(camera,review_center,direction)',"        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
s=s.replace('        lamp_data.energy = strength','        lamp_data.energy = strength * max(1,(max(size)/.07)**2)')
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert s.count(marker)==1
s=s.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.sensor_fit='VERTICAL'
        camera_data.shift_x=camera_data.shift_y=0
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view in ['original-front','original-back','original-side','gold-oblique','gold-back','purple-oblique','purple-back']:
            if view=='original-side':direction=(-1,0,0)
            scene.render.resolution_x=args.size if view=='original-side' else round(args.size*.70)
            camera_data.ortho_scale=.084
            point_camera(camera,Vector((0,0,.01435)),direction)
        elif view.startswith('whole-kit'):
            camera_data.ortho_scale=.235
            point_camera(camera,Vector((.03225,.0035,.01435)),direction)
        elif view.startswith('grove-rf-front'):
            camera_data.ortho_scale=.034
            point_camera(camera,Vector((0,.030,.01435)),direction)
        elif view=='terminal-rear-original':
            camera_data.ortho_scale=.036
            point_camera(camera,Vector((0,-.030,.013)),direction)
        elif view=='pcb-sop8-expanded-detail':
            camera_data.ortho_scale=.031
            point_camera(camera,Vector((-.003,-.014,.018)),direction)
        elif view=='included-plug-detail':
            camera_data.ortho_scale=.031
            point_camera(camera,Vector((.040,.012,.005)),direction)
        elif view=='antenna-mouth-detail':
            camera_data.ortho_scale=.017
            point_camera(camera,Vector((.048,-.080,.007)),direction)
        elif view=='source-paper-detail':
            camera_data.ortho_scale=.044
            point_camera(camera,Vector((0,.01135,.0287)),direction)
        elif view=='din-back-detail':
            camera_data.ortho_scale=.042
            point_camera(camera,Vector((0,-.004,.0034)),direction)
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
