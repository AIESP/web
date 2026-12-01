#!/usr/bin/env python3
"""Whole actual M144 scene, own small feature cameras and literal viewer focus."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');s=p.read_text();marker="    if data.get('expanded'):";assert s.count(marker)==1;s=s.replace(marker,"    views += [('opposite-original','original',(-.6,.8,.8)),('opposite-gold','gold',(-.6,.8,.8)),('opposite-purple','purple-clear',(-.6,.8,.8)),('male-header','original',(0,0,1)),('female-header','original',(0,0,-1)),('jack-mouths','original',(-1,0,0)),('front-head','original',(0,0,1)),('rear-ear','original',(0,0,-1)),('single-can','original',(0,0,-1)),('i2s-ab-selector','original',(0,0,-1)),('white-oval','original',(0,1,0)),('four-vents','original',(0,-1,0)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker);marker='        point_camera(camera,review_center,direction)';assert s.count(marker)==1;s=s.replace(marker,"        camera.rotation_mode='XYZ'\n        camera_data.type='ORTHO'\n"+marker);marker="        target = args.output/(data['id']+'-'+view+'.png')";assert s.count(marker)==1;s=s.replace(marker,"""        scene.render.resolution_x=scene.render.resolution_y=args.size
        close={'male-header':((18.87,0,10),.047),'female-header':((18.87,0,3),.047),'jack-mouths':((-27,0,4.3),.036),'front-head':((-18,22,8),.008),'rear-ear':((-18,22,6),.008),'single-can':((-8.1,11,2),.013),'i2s-ab-selector':((8.9,-8.8,5),.014),'white-oval':((0,27,3.2),.026),'four-vents':((0,-27,3.2),.026)}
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
