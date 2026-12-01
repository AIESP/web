#!/usr/bin/env python3
"""Two whole-scene inspections: higherpowercamera andseparatebackAREA light."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');source=p.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('power-high-inspection','original',(0,-1,.6)),('side-high-inspection','original',(1,0,2)),('component-face-light-inspection','original',(0,0,-1))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        if view=='power-high-inspection':
            camera_data.ortho_scale=.055
            point_camera(camera,Vector((-.001,-.027,.0008)),direction)
        elif view=='side-high-inspection':
            camera_data.ortho_scale=.052
            point_camera(camera,Vector((.027,0,-.00015)),direction)
        elif view=='component-face-light-inspection':
            camera_data.ortho_scale=.063
            point_camera(camera,Vector((0,0,.003)),direction)
            light_data=bpy.data.lights.new('DisclosedM039backinspectionAREA','AREA')
            light_data.energy=.12
            light_data.shape='DISK'
            light_data.size=.065
            lamp=bpy.data.objects.new('DisclosedM039backinspectionAREA',light_data)
            lamp.location=(0,0,-.080)
            lamp.rotation_euler=(math.pi,0,0)
            scene.collection.objects.link(lamp)
"""+marker)
exec(compile(source,str(p),'exec'))
