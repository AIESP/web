#!/usr/bin/env python3
"""Ownsourceorange4silverheads, normal+Z actualscene/separate disclosedAREA."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');source=p.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('orange-top-metal-inspection','original',(0,0,1))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        if view=='orange-top-metal-inspection':
            camera_data.ortho_scale=.024
            point_camera(camera,Vector((.043,.0029,.002)),direction)
            light_data=bpy.data.lights.new('Disclosedorange4screwheadinspectionAREA','AREA')
            light_data.energy=.07
            light_data.shape='DISK'
            light_data.size=.025
            lamp=bpy.data.objects.new('Disclosedorange4screwheadinspectionAREA',light_data)
            lamp.location=(.043,.0029,.060)
            scene.collection.objects.link(lamp)
"""+marker)
exec(compile(source,str(p),'exec'))
