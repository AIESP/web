#!/usr/bin/env python3
"""Complete actual target CPU scene: external details and all four viewer focuses."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('main-oblique-detail','original',(-.7,-.8,.7)),('main-lan-note-detail','original',(.9,.4,1.2)),('upper-header-detail','original',(.5,-.3,1)),('rj45-detail','original',(.05,-1,.08)),('ht-dc-detail','original',(-1,-.05,.12)),('adapters-detail','original',(.15,-.2,1)),('included20p-detail','original',(.1,-.5,1))] + [('viewer-focus-'+name,'viewer-focus-'+name,(0,0,1)) for name in ['unknown','can-unknown','rs485-unknown','rs232-unknown']]\n"+marker)
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.clip_end=10
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('main-'):
            camera_data.ortho_scale=.084
            point_camera(camera,Vector((0,0,0)),direction)
        elif view=='upper-header-detail':
            camera_data.ortho_scale=.052
            point_camera(camera,Vector((.01907,0,.008)),direction)
        elif view=='rj45-detail':
            camera_data.ortho_scale=.027
            point_camera(camera,Vector((-.003,-.025,.00025)),direction)
        elif view=='ht-dc-detail':
            camera_data.ortho_scale=.047
            point_camera(camera,Vector((-.026,0,-.002)),direction)
        elif view=='adapters-detail':
            camera_data.ortho_scale=.080
            point_camera(camera,Vector((.061,0,.002)),direction)
        elif view=='included20p-detail':
            camera_data.ortho_scale=.065
            point_camera(camera,Vector((0,.039,0)),direction)
        elif view.startswith('viewer-focus-'):
            record=data['viewerFocusCameras'][view.removeprefix('viewer-focus-')]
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
"""+marker);exec(compile(source,str(path),'exec'))
