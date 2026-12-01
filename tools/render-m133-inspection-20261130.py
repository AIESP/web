#!/usr/bin/env python3
"""Two disclosed inspections: sidepaper camera clearsloosekit; one extraarea light."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');source=p.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('side-name-inspection','original',(1,-.05,.55)),('component-face-light-inspection','original',(0,0,-1))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        if view=='side-name-inspection':
            camera_data.ortho_scale=.050
            point_camera(camera,Vector((.027,.0054,-.00045)),direction)
        elif view=='component-face-light-inspection':
            camera_data.ortho_scale=.063
            point_camera(camera,Vector((0,0,.003)),direction)
            light_data=bpy.data.lights.new('Disclosed M133 component inspection light','AREA')
            light_data.energy=.12
            light_data.shape='DISK'
            light_data.size=.060
            lamp=bpy.data.objects.new('Disclosed M133 component inspection light',light_data)
            lamp.location=(0,0,-.080)
            lamp.rotation_euler=(math.pi,0,0)
            scene.collection.objects.link(lamp)
"""+marker)
exec(compile(source,str(p),'exec'))
