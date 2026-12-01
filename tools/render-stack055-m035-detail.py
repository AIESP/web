#!/usr/bin/env python3
"""Complete actual target CPU scene: external details and both actual viewer focuses."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('main-oblique-detail','original',(-.7,-.8,.7)),('main-back-detail','original',(.7,-.7,-1)),('upper-bare-header-detail','original',(.5,-.4,1)),('rear-header-detail','original',(.3,0,-1)),('motor-mouths-detail','original',(-1,0,.1)),('limit-dc-detail','original',(0,-1,.1)),('name-paper-detail','original',(1,0,.05)),('heatsinks-expanded-detail','expanded',(0,0,-1)),('dip-expanded-detail','expanded',(0,0,-1)),('isp-pads-detail','original',(0,.1,1))] + [('viewer-focus-unknown','viewer-focus-unknown',(0,0,1))]\n"+marker)
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.clip_end=10
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('main-'):
            camera_data.ortho_scale=.088
            point_camera(camera,Vector((0,0,.003)),direction)
        elif view=='upper-bare-header-detail':
            camera_data.ortho_scale=.052
            point_camera(camera,Vector((.01937,-.0005,.009)),direction)
        elif view=='rear-header-detail':
            camera_data.ortho_scale=.048
            point_camera(camera,Vector((.01942,-.0005,.001)),direction)
        elif view=='motor-mouths-detail':
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((-.027,0,.002)),direction)
        elif view=='limit-dc-detail':
            camera_data.ortho_scale=.060
            point_camera(camera,Vector((.004,-.027,0)),direction)
        elif view=='name-paper-detail':
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((.027,.0054,0)),direction)
        elif view=='heatsinks-expanded-detail':
            camera_data.ortho_scale=.056
            point_camera(camera,Vector((0,0,-.025)),direction)
        elif view=='dip-expanded-detail':
            target_object=next(obj for obj in objects.values()if obj.name=='four-dip-body')
            pts=[target_object.matrix_world@Vector(c)for c in target_object.bound_box]
            center_actual=(Vector([min(v[i]for v in pts)for i in range(3)])+Vector([max(v[i]for v in pts)for i in range(3)]))/2
            camera_data.ortho_scale=.021
            point_camera(camera,center_actual,direction)
        elif view=='isp-pads-detail':
            target_object=next(obj for obj in objects.values()if obj.name=='isp-visible-unpopulated-pad-2')
            pts=[target_object.matrix_world@Vector(c)for c in target_object.bound_box]
            center_actual=(Vector([min(v[i]for v in pts)for i in range(3)])+Vector([max(v[i]for v in pts)for i in range(3)]))/2
            camera_data.ortho_scale=.025
            point_camera(camera,center_actual,direction)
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
