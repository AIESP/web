#!/usr/bin/env python3
"""Actual whole M146+functionalantenna and exact close-view camera overrides only."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');s=p.read_text();marker="    if data.get('expanded'):";assert s.count(marker)==1;s=s.replace(marker,"    views += [('opposite-original','original',(-.6,.8,.8)),('opposite-gold','gold',(-.6,.8,.8)),('opposite-purple','purple-clear',(-.6,.8,.8)),('male-header','original',(0,0,1)),('female-header','original',(0,0,-1)),('sma-mouth','original',(0,1,0)),('sma-head','original',(0,1,0)),('front-head','original',(0,0,1)),('rear-ear','original',(0,0,-1)),('rf-module','original',(0,0,-1)),('dip-switches','original',(0,0,-1)),('antenna-mouth','original',(0,1,0)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker);marker='        point_camera(camera,review_center,direction)';assert s.count(marker)==1;s=s.replace(marker,"        camera.rotation_mode='XYZ'\n        camera_data.type='ORTHO'\n"+marker);marker="        target = args.output/(data['id']+'-'+view+'.png')";assert s.count(marker)==1;s=s.replace(marker,"""        scene.render.resolution_x=scene.render.resolution_y=args.size
        close={'male-header':((18.97,-.22,10),.047),'female-header':((18.97,-.22,3),.047),'sma-mouth':((7,36.6,3.3),.024),'sma-head':((1,29.15,3.3),.008),'front-head':((-18,22,8),.008),'rear-ear':((-18,22,6),.008),'rf-module':((1.6,-2,4.8),.034),'dip-switches':((-15.4,-1.3,4.1),.028),'antenna-mouth':((35,76,4),.013)}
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
