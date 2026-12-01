#!/usr/bin/env python3
"""Complete actual scene, own22P/SWD detail and public whole-scene focus camera."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');s=path.read_text()
marker='    if args.views:';assert s.count(marker)==1
s=s.replace(marker,"    views += [('inputs-mouth-original','original',(0,1,0)),('inputs-mouth-purple','purple-clear',(0,1,0)),('power-output-mouths','original',(-1,0,0)),('mbus-rear-detail','original',(0,0,-1)),('module-front-detail','original',(0,0,1)),('module-back-detail','original',(0,0,-1)),('module-right-detail','original',(1,0,0)),('included-plug-detail','original',(.05,-1,.15)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
s=s.replace('        point_camera(camera,review_center,direction)',"        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert s.count(marker)==1
s=s.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.shift_x=camera_data.shift_y=0
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('inputs-mouth'):
            camera_data.ortho_scale=.040
            point_camera(camera,Vector((-.0003,.027,-.006)),direction)
        elif view=='power-output-mouths':
            camera_data.ortho_scale=.044
            point_camera(camera,Vector((-.027,.0002,-.006)),direction)
        elif view=='mbus-rear-detail':
            camera_data.ortho_scale=.044
            point_camera(camera,Vector((.020,0,-.009)),direction)
        elif view=='module-right-detail':
            camera_data.ortho_scale=.065
            # Camera occupies the real gap between module and parkedplugs;
            # complete geometry remains retained, with no hidden objects.
            target=Vector((.027,.0056,-.0064))
            camera.location=(.035,.0056,-.0064)
            camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
        elif view.startswith('module-'):
            camera_data.ortho_scale=.075
            point_camera(camera,Vector((0,0,-.003)),direction)
        elif view=='included-plug-detail':
            camera_data.ortho_scale=.020
            point_camera(camera,Vector((.042,-.022,-.0076)),direction)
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
