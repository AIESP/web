#!/usr/bin/env python3
"""Actual whole M136+fourincludedpieces and exact close-view camera overrides only."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');s=p.read_text();marker="    if data.get('expanded'):";assert s.count(marker)==1;s=s.replace(marker,"    views += [('opposite-original','original',(-.6,.8,.8)),('opposite-gold','gold',(-.6,.8,.8)),('opposite-purple','purple-clear',(-.6,.8,.8)),('male-header','original',(0,0,1)),('female-header','original',(0,0,-1)),('front-mouths','original',(0,-1,0)),('opposite-vents','original',(0,1,0)),('side-paper','original',(1,0,0)),('loose-terminals','original',(.3,-.6,1)),('loose-sockets','original',(.3,-.6,1)),('front-head','original',(0,0,1)),('rear-head','original',(0,0,-1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker);marker='        point_camera(camera,review_center,direction)';assert s.count(marker)==1;s=s.replace(marker,"        camera.rotation_mode='XYZ'\n        camera_data.type='ORTHO'\n"+marker);marker="        target = args.output/(data['id']+'-'+view+'.png')";assert s.count(marker)==1;s=s.replace(marker,"""        scene.render.resolution_x=scene.render.resolution_y=args.size
        close={'male-header':((18.97,-.22,17),.047),'female-header':((18.97,-.22,8),.047),'front-mouths':((0,-27,7.7),.057),'opposite-vents':((0,27,7),.058),'side-paper':((27,0,7),.058),'loose-terminals':((51,58,5),.048),'loose-sockets':((75,58,5),.048),'front-head':((-18,22,14.4),.008),'rear-head':((-18,22,12.8),.008)}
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
