#!/usr/bin/env python3
"""Whole actual source scene, four local details and actual viewer focus; CPU only."""
from pathlib import Path
import hashlib
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();assert hashlib.sha256(path.read_bytes()).hexdigest()=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279'
source=source.replace('        point_camera(camera,review_center,direction)',"        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker='    if data.get(\'expanded\'):';assert source.count(marker)==1;source=source.replace(marker,"    views += [('encoder12-port-detail','original',(0,1,-.15)),('encoder34-port-detail','original',(-1,0,-.15)),('power-port-detail','original',(0,-1,-.03)),('name-paper-detail','original',(1,0,.05)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1;source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.clip_end=10
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view=='encoder12-port-detail':
            camera_data.ortho_scale=.055
            point_camera(camera,Vector((0,.026,.0034)),direction)
        elif view=='encoder34-port-detail':
            camera_data.ortho_scale=.055
            point_camera(camera,Vector((-.026,0,.0034)),direction)
        elif view=='power-port-detail':
            camera_data.ortho_scale=.055
            point_camera(camera,Vector((.002,-.027,.0035)),direction)
        elif view=='name-paper-detail':
            camera_data.ortho_scale=.055
            point_camera(camera,Vector((.027,0,.003)),direction)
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
exec(compile(source,str(path),'exec'))
