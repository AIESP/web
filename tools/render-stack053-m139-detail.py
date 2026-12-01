#!/usr/bin/env python3
"""Complete actual target CPU scene: external details and both actual viewer focuses."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('main-oblique-detail','original',(-.7,-.8,.7)),('main-routing-back-detail','original',(.8,-.6,-1)),('upper-header-detail','original',(.5,-.3,1)),('rear-header-detail','original',(.4,0,-1)),('xt30-pair-detail','original',(-1,0,.15)),('ht-dc-detail','original',(0,-1,.12)),('name-paper-detail','original',(1,0,.1)),('routing-board-detail','original',(0,0,-1))] + [('viewer-focus-'+name,'viewer-focus-'+name,(0,0,1)) for name in ['unknown','routing-unknown']]\n"+marker)
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.clip_end=10
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('main-'):
            camera_data.ortho_scale=.084
            point_camera(camera,Vector((0,0,0)),direction)
        elif view=='upper-header-detail':
            camera_data.ortho_scale=.050
            point_camera(camera,Vector((.01918,-.0004,.005)),direction)
        elif view=='rear-header-detail':
            camera_data.ortho_scale=.048
            point_camera(camera,Vector((.01911,-.0004,-.003)),direction)
        elif view=='xt30-pair-detail':
            camera_data.ortho_scale=.050
            point_camera(camera,Vector((-.027,0,.0002)),direction)
        elif view=='ht-dc-detail':
            camera_data.ortho_scale=.056
            point_camera(camera,Vector((0,-.027,-.003)),direction)
        elif view=='name-paper-detail':
            camera_data.ortho_scale=.062
            point_camera(camera,Vector((.027,.004,-.003)),direction)
        elif view=='routing-board-detail':
            camera_data.ortho_scale=.046
            point_camera(camera,Vector((0,.002,-.004)),direction)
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
