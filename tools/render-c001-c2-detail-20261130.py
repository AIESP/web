#!/usr/bin/env python3
"""Whole actual source scene, four local details and actual viewer focus; CPU only."""
from pathlib import Path
import hashlib
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();assert hashlib.sha256(path.read_bytes()).hexdigest()=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279'
source=source.replace('        point_camera(camera,review_center,direction)',"        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker='    if data.get(\'expanded\'):';assert source.count(marker)==1;source=source.replace(marker,"    views += [('upper-header-detail','original',(.6,-.4,1)),('side-sockets-detail','original',(1,-.7,.3)),('rear-marks-detail','original',(0,0,-1)),('front-corner-detail','original',(.2,.15,1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1;source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.clip_end=10
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view=='upper-header-detail':
            camera_data.ortho_scale=.045
            point_camera(camera,Vector((.01927,0,.008)),direction)
        elif view=='side-sockets-detail':
            camera_data.ortho_scale=.029
            point_camera(camera,Vector((.025,-.014,.00285)),direction)
        elif view=='rear-marks-detail':
            camera_data.ortho_scale=.048
            point_camera(camera,Vector((0,.002,0)),direction)
        elif view=='front-corner-detail':
            camera_data.ortho_scale=.018
            point_camera(camera,Vector((.020,.022,.0054)),direction)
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
