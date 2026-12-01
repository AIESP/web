#!/usr/bin/env python3
"""Disclosed extra normal inspection light/camera, complete unchanged scene."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('included-mate-metal-top','original',(0,0,1))]\n"+marker)
marker="        target = args.output/(data['id']+'-'+view+'.png')";assert source.count(marker)==1
source=source.replace(marker,"""        if view=='included-mate-metal-top':
            camera_data.ortho_scale=.023
            point_camera(camera,Vector((.032,.0254,.001)),direction)
            data_light=bpy.data.lights.new('Disclosed well inspection light','AREA')
            data_light.energy=.07
            data_light.shape='DISK'
            data_light.size=.025
            inspection=bpy.data.objects.new('Disclosed well inspection light',data_light)
            inspection.location=(.032,.0254,.070)
            scene.collection.objects.link(inspection)
"""+marker)
exec(compile(source,str(path),'exec'))
