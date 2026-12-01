#!/usr/bin/env python3
"""M031-Z fullsceneCPU, all3knowncarriers/functionalantenna/UNKNOWN preserved."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('white-source-original','original',(0,0,-1)),('white-source-purple','purple-clear',(0,0,-1)),('main-black-expanded','expanded',(0,0,1)),('green-source-expanded','expanded',(0,0,1)),('shield-expanded','expanded',(0,0,1)),('internal-unknown-expanded','expanded',(0,0,1)),('viewer-unknown-expanded','viewer-focus',(0,0,1)),('m5female-original','original',(0,0,1)),('m5female-purple','purple-clear',(0,0,1)),('m5male-original','original',(0,0,-1)),('m5male-purple','purple-clear',(0,0,-1)),('dc-original','original',(1,0,0)),('dc-purple','purple-clear',(1,0,0)),('sma-original','original',(0,1,0)),('sma-purple','purple-clear',(0,1,0)),('paper-original','original',(-1,0,0)),('paper-purple','purple-clear',(-1,0,0)),('antenna-original','original',(.2,-.4,1)),('empty-ports-original','original',(1,-1,-.2))]\n"+marker)
source=source.replace("        lamp_data.energy = strength","        lamp_data.energy = strength*max(1,(max(size)/.08)**2)")
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('white-source-'):
            camera_data.ortho_scale=.068
            point_camera(camera,Vector((0,0,0)),direction)
        elif view=='main-black-expanded':
            camera_data.ortho_scale=.066
            point_camera(camera,Vector((0,0,.004)),direction)
        elif view=='green-source-expanded':
            camera_data.ortho_scale=.057
            point_camera(camera,Vector((.045,0,.0204)),direction)
        elif view=='shield-expanded':
            camera_data.ortho_scale=.038
            point_camera(camera,Vector((.075,.002,.0546)),direction)
        elif view=='internal-unknown-expanded':
            camera_data.ortho_scale=.041
            point_camera(camera,Vector((.0493,.0017,.038)),direction)
        elif view.startswith('m5female-'):
            camera_data.ortho_scale=.048
            point_camera(camera,Vector((-.020,0,.0095)),direction)
        elif view.startswith('m5male-'):
            camera_data.ortho_scale=.048
            point_camera(camera,Vector((-.020,0,-.001)),direction)
        elif view.startswith('dc-'):
            camera_data.ortho_scale=.043
            point_camera(camera,Vector((.0274,-.010,.005)),direction)
        elif view.startswith('sma-'):
            camera_data.ortho_scale=.021
            point_camera(camera,Vector((-.005,.033,.0042)),direction)
        elif view.startswith('paper-'):
            camera_data.ortho_scale=.047
            point_camera(camera,Vector((-.027,0,.0064)),direction)
            camera.rotation_euler.rotate_axis('Z',math.pi)
        elif view=='antenna-original':
            camera_data.ortho_scale=.130
            point_camera(camera,Vector((.096,0,.0045)),direction)
        elif view=='empty-ports-original':
            camera_data.ortho_scale=.070
            point_camera(camera,Vector((.012,-.018,.006)),direction)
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
