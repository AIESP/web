#!/usr/bin/env python3
"""Complete actual target CPU scene: external details and actual viewer focus."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('main-oblique-detail', 'original', (-0.7, -0.8, 0.7)), ('main-back-detail', 'original', (0.7, -0.6, -1)), ('upper-header-detail', 'original', (0.6, -0.3, 1)), ('rear-header-detail', 'original', (0.2, 0, -1)), ('usb-extpins-detail', 'original', (-1, 0, 0.03)), ('dual-dip-expanded-detail', 'expanded', (0.3, 0, -1)), ('microphone-detail', 'original', (0, 1, 0.1)), ('blank-speaker-leads-expanded-detail', 'expanded', (0.4, -0.2, -1)), ('asr-name-paper-detail', 'original', (1, 0, 0.05)), ('extgpio-paper-detail', 'original', (-1, 0, 0.05)), ('vents-detail', 'original', (0, -1, 0.1)), ('viewer-focus-unknown', 'viewer-focus-unknown', (0, 0, 1))]\n"+marker)
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.clip_end=10
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('main-'):
            camera_data.ortho_scale=.080
            point_camera(camera,Vector((0,0,.001)),direction)
        elif view=='upper-header-detail':
            camera_data.ortho_scale=.052
            point_camera(camera,Vector((.01977,.00025,.0065)),direction)
        elif view=='rear-header-detail':
            camera_data.ortho_scale=.050
            point_camera(camera,Vector((.01887,0,0)),direction)
        elif view=='usb-extpins-detail':
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((-.026,-.004,.001)),direction)
        elif view=='dual-dip-expanded-detail':
            camera_data.ortho_scale=.037
            point_camera(camera,Vector((.0068,-.001,-.017)),direction)
        elif view=='microphone-detail':
            camera_data.ortho_scale=.028
            point_camera(camera,Vector((.0008,.0255,.001)),direction)
        elif view=='blank-speaker-leads-expanded-detail':
            camera_data.ortho_scale=.047
            point_camera(camera,Vector((.002,-.017,-.019)),direction)
        elif view=='asr-name-paper-detail':
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((.027,.0057,0)),direction)
        elif view=='extgpio-paper-detail':
            camera_data.ortho_scale=.042
            point_camera(camera,Vector((-.027,.0052,-.0017)),direction)
        elif view=='vents-detail':
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((0,-.027,0)),direction)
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
