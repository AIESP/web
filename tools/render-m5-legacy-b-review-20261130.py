#!/usr/bin/env python3
"""Actual complete legacy scene, including close ports/head and viewer focus."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('opposite-original','original',(-.6,.8,.8)),('opposite-gold','gold',(-.6,.8,.8)),('opposite-purple','purple-clear',(-.6,.8,.8)),('connector-original','original',(0,-1,.10)),('head-detail','original',(0,0,-1)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
marker='        point_camera(camera,review_center,direction)';assert source.count(marker)==1
source=source.replace(marker,"        camera.rotation_mode='XYZ'\n        camera_data.type='ORTHO'\n"+marker)
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view=='connector-original':
            camera_data.ortho_scale=.016
            point_camera(camera,Vector((0,-.024,.0014) if data['id']=='m5stack-gps-u032-v11' else (0,-.016,.00085)),direction)
        elif view=='head-detail':
            camera_data.ortho_scale=.011
            point_camera(camera,Vector((0,-.012,-.004) if data['id']=='m5stack-gps-u032-v11' else (0,-.004,-.004)),direction)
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
