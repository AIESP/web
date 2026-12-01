#!/usr/bin/env python3
"""Complete actual target CPU scene: external details and both actual viewer focuses."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('main-oblique-detail','original',(-.7,-.8,.7)),('main-modem-back-detail','original',(.8,-.6,-1)),('upper-bare-header-detail','original',(.5,-.4,1)),('rear-header-detail','original',(.3,0,-1)),('dc-input-detail','original',(-1,0,.1)),('audio-vent-detail','original',(0,-1,.1)),('sma-mouth-expanded-detail','expanded',(0,1,.1)),('daughter-green-expanded-detail','expanded',(0,0,1)),('sim-holder-expanded-detail','expanded',(0,0,1)),('included-antenna-detail','original',(.8,-1,.3))] + [('viewer-focus-'+name,'viewer-focus-'+name,(0,0,1)) for name in ['unknown','modem-unknown']]\n"+marker)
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
            point_camera(camera,Vector((.01907,.00025,.009)),direction)
        elif view=='rear-header-detail':
            camera_data.ortho_scale=.048
            point_camera(camera,Vector((.01977,-.0001,.001)),direction)
        elif view=='dc-input-detail':
            camera_data.ortho_scale=.030
            point_camera(camera,Vector((-.027,-.014,-.0008)),direction)
        elif view=='audio-vent-detail':
            camera_data.ortho_scale=.034
            point_camera(camera,Vector((-.001,-.027,.0033)),direction)
        elif view=='sma-mouth-expanded-detail':
            camera_data.ortho_scale=.030
            point_camera(camera,Vector((.005,.033,-.0024)),direction)
        elif view=='daughter-green-expanded-detail':
            camera_data.ortho_scale=.062
            point_camera(camera,Vector((-.040,0,-.018)),direction)
        elif view=='sim-holder-expanded-detail':
            target_object=next(obj for obj in objects.values()if obj.name=='modem-sim-visible-metal-plate')
            pts=[target_object.matrix_world@Vector(c)for c in target_object.bound_box]
            center_actual=(Vector([min(v[i]for v in pts)for i in range(3)])+Vector([max(v[i]for v in pts)for i in range(3)]))/2
            camera_data.ortho_scale=.025
            point_camera(camera,center_actual,direction)
        elif view=='included-antenna-detail':
            camera_data.ortho_scale=.145
            point_camera(camera,Vector((.005,.042,.055)),direction)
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
