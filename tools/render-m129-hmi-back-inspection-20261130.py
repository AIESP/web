#!/usr/bin/env python3
"""OwnM129wholebackface withseparate explicitlydisclosedAREAinspectionlight."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');source=p.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('back-light-inspection','original',(0,0,-1))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        if view=='back-light-inspection':
            camera_data.ortho_scale=.066
            point_camera(camera,Vector((0,0,0)),direction)
            light_data=bpy.data.lights.new('DisclosedM129backinspectionAREA','AREA')
            light_data.energy=.03
            light_data.shape='DISK'
            light_data.size=.065
            lamp=bpy.data.objects.new('DisclosedM129backinspectionAREA',light_data)
            lamp.location=(0,0,-.080)
            lamp.rotation_euler=(math.pi,0,0)
            scene.collection.objects.link(lamp)
"""+marker)
exec(compile(source,str(p),'exec'))
