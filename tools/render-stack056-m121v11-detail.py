#!/usr/bin/env python3
"""Complete actual target CPU scene: external details and both actual viewer focuses."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('main-oblique-detail','original',(-.7,-.8,.7)),('main-back-detail','original',(.7,-.6,-1)),('upper-header-detail','original',(.6,-.3,1)),('rear-header-detail','original',(.2,0,-1)),('five-terminal-mouths-detail','original',(-1,0,.05)),('name-paper-detail','original',(1,0,.05)),('end-vents-detail','original',(0,1,.1)),('other-end-detail','original',(0,-1,.1)),('relay-bodies-expanded-detail','expanded',(0,0,-1)),('jumper-blocks-expanded-detail','expanded',(.4,0,-1)),('included-loose-mates-detail','original',(-1,-.15,.8)),('included-jumpcaps-expanded-detail','expanded',(0,0,-1)),('viewer-focus-unknown','viewer-focus-unknown',(0,0,1))]\n"+marker)
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        camera_data.clip_end=10
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view.startswith('main-'):
            camera_data.ortho_scale=.090
            point_camera(camera,Vector((0,0,.003)),direction)
        elif view=='upper-header-detail':
            camera_data.ortho_scale=.052
            point_camera(camera,Vector((.01917,0,.010)),direction)
        elif view=='rear-header-detail':
            camera_data.ortho_scale=.050
            point_camera(camera,Vector((.01997,0,0)),direction)
        elif view=='five-terminal-mouths-detail':
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((-.027,0,.001)),direction)
        elif view=='name-paper-detail':
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((.027,.0051,0)),direction)
        elif view=='end-vents-detail':
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((0,.027,0)),direction)
        elif view=='other-end-detail':
            camera_data.ortho_scale=.058
            point_camera(camera,Vector((0,-.027,0)),direction)
        elif view=='relay-bodies-expanded-detail':
            camera_data.ortho_scale=.070
            point_camera(camera,Vector((0,0,-.030)),direction)
        elif view=='jumper-blocks-expanded-detail':
            camera_data.ortho_scale=.055
            point_camera(camera,Vector((-.011,-.004,-.028)),direction)
        elif view=='included-loose-mates-detail':
            camera_data.ortho_scale=.060
            point_camera(camera,Vector((-.056,.054,0)),direction)
        elif view=='included-jumpcaps-expanded-detail':
            camera_data.ortho_scale=.060
            point_camera(camera,Vector((-.0715,.059,-.010)),direction)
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
