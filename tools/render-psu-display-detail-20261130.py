#!/usr/bin/env python3
"""Complete uncalscaled ownPSU scene, relativecoordinates andsourcefeature views."""
from pathlib import Path
p=Path(__file__).with_name('render-display-review.py');wrapper=p.read_text();marker="exec(compile(source,str(p),'exec'))";assert wrapper.count(marker)==1
extra=r'''
marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('body-top-detail','original',(0,0,1)),('paper-original','original',(1,0,0)),('paper-gold','gold',(1,0,0)),('paper-purple','purple-clear',(1,0,0)),('dock-detail','original',(0,1,.03)),('cap-detail','original',(0,0,1)),('blade-hole-detail','original',(1,0,.01)),('lead-detail','original',(0,0,1)),('end-unknown-detail','original',(0,1,0)),('viewer-unknown-expanded','viewer-focus',(0,0,1))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        camera_data.type='ORTHO'
        camera_data.clip_start=.0001
        scene.render.resolution_x=scene.render.resolution_y=args.size
        if view=='body-top-detail':
            camera_data.ortho_scale=.125
            point_camera(camera,Vector((0,0,0)),direction)
        elif view.startswith('paper-'):
            camera_data.ortho_scale=.052
            point_camera(camera,Vector((.031,-.021,0)),direction)
        elif view=='dock-detail':
            camera_data.ortho_scale=.082
            point_camera(camera,Vector((0,.050,0)),direction)
        elif view=='cap-detail':
            camera_data.ortho_scale=.066
            point_camera(camera,Vector((.105,.015,.003)),direction)
        elif view=='blade-hole-detail':
            camera_data.ortho_scale=.055
            point_camera(camera,Vector((.116,.015,.006)),direction)
        elif view=='lead-detail':
            camera_data.ortho_scale=.115
            point_camera(camera,Vector((0,-.104,-.007)),direction)
        elif view=='end-unknown-detail':
            camera_data.ortho_scale=.032
            point_camera(camera,Vector((.040,-.080,-.006)),direction)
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
