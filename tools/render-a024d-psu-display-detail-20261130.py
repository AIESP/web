#!/usr/bin/env python3
"""Own UK source features, whole public display scene and real focus camera."""
from pathlib import Path
p=Path(__file__).with_name('render-display-review.py');wrapper=p.read_text();marker="exec(compile(source,str(p),'exec'))";assert wrapper.count(marker)==1
extra=r'''
marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('body-top-detail','original',(0,0,1)),('nameplate-original','original',(0,0,-1)),('nameplate-gold','gold',(0,0,-1)),('nameplate-purple','purple-clear',(0,0,-1)),('uk-cap-detail','original',(0,0,-1)),('uk-metal-end-detail','original',(1,0,-.2)),('uk-cap-oblique','original',(1,-1,-1)),('xt30-mouth-detail','original',(0,-1,0)),('xt30-oblique-detail','original',(1,-1,1)),('lead-detail','original',(0,0,1)),('source-front-oblique','original',(1,-1,-.8)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view=='body-top-detail':
            camera_data.ortho_scale=.128
            point_camera(camera,Vector((0,0,0)),direction)
        elif view.startswith('nameplate-'):
            camera_data.ortho_scale=.066
            point_camera(camera,Vector((0,-.026,-.017)),direction)
            camera.rotation_euler.z+=math.pi
        elif view in ['uk-cap-detail','uk-cap-oblique']:
            camera_data.ortho_scale=.105
            point_camera(camera,Vector((0,.025,-.043)),direction)
        elif view=='uk-metal-end-detail':
            camera_data.ortho_scale=.048
            point_camera(camera,Vector((.015,.012,-.055)),direction)
        elif view in ['xt30-mouth-detail','xt30-oblique-detail']:
            camera_data.ortho_scale=.036
            point_camera(camera,Vector((.040,-.155,0)),direction)
        elif view=='lead-detail':
            camera_data.ortho_scale=.130
            point_camera(camera,Vector((0,-.112,-.001)),direction)
        elif view=='source-front-oblique':
            camera_data.ortho_scale=.165
            point_camera(camera,Vector((0,-.005,-.023)),direction)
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
'''
wrapper=wrapper.replace(marker,extra+'\n'+marker);exec(compile(wrapper,str(p),'exec'))
