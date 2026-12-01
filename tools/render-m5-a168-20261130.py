#!/usr/bin/env python3
"""Actual whole A168+Charging3 and exact close-view camera overrides only."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');s=p.read_text();marker="    if data.get('expanded'):";assert s.count(marker)==1;s=s.replace(marker,"    views += [('opposite-original','original',(-.6,.8,.8)),('opposite-gold','gold',(-.6,.8,.8)),('opposite-purple','purple-clear',(-.6,.8,.8)),('main-header','original',(0,0,1)),('faces-header','original',(0,0,1)),('grove-mouths','original',(0,1,.03)),('grove-roofs','original',(0,0,-1)),('dock-usbc','original',(0,-1,0)),('dock-pogo','original',(.2,-.3,1)),('bottom3-pads','original',(0,0,-1)),('front-head','original',(0,0,1)),('rear-head','original',(0,0,-1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker);marker='        point_camera(camera,review_center,direction)';assert s.count(marker)==1;s=s.replace(marker,"        camera.rotation_mode='XYZ'\n        camera_data.type='ORTHO'\n"+marker);marker="        target = args.output/(data['id']+'-'+view+'.png')";assert s.count(marker)==1;s=s.replace(marker,"""        scene.render.resolution_x=scene.render.resolution_y=args.size
        close={'main-header':((18.47,26.18,10.2),.048),'faces-header':((0,-5.2,6.8),.035),'grove-mouths':((0,54.015,5.6),.035),'grove-roofs':((0,50.915,5.6),.035),'dock-usbc':((80,-54.015,11.5),.018),'bottom3-pads':((0,-47.2,-.1),.018),'dock-pogo':((80,-39.5,9.7),.014),'front-head':((-18.2,49.015,8.3),.008),'rear-head':((59,16.17,0),.008)}
        if view in close:
            centerMm,scale=close[view]
            camera_data.ortho_scale=scale
            point_camera(camera,Vector(tuple(v*.001 for v in centerMm)),direction)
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
"""+marker);exec(compile(s,str(p),'exec'))
