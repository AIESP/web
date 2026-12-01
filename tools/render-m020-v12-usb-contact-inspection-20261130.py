#!/usr/bin/env python3
"""One complete-scene USBcontactinspection; disclosedadditionalfrontlight."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');source=p.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('usb-contact-inspection','original',(.1,-1,-.18))]\n"+marker)
source=source.replace("        point_camera(camera,review_center,direction)","        camera.rotation_mode='XYZ'\n        point_camera(camera,review_center,direction)")
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        if view=='usb-contact-inspection':
            camera_data.ortho_scale=.026
            point_camera(camera,Vector((0,-.027,.0002)),direction)
            light_data=bpy.data.lights.new('DisclosedUSBcontactinspectionAREA','AREA')
            light_data.energy=.08
            light_data.shape='DISK'
            light_data.size=.035
            lamp=bpy.data.objects.new('DisclosedUSBcontactinspectionAREA',light_data)
            lamp.location=(0,-.070,-.015)
            lamp.rotation_euler=(Vector((0,-.022,0))-lamp.location).to_track_quat('-Z','Y').to_euler()
            scene.collection.objects.link(lamp)
"""+marker)
exec(compile(source,str(p),'exec'))
