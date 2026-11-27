#!/usr/bin/env python3
"""Camera-only closeups of actual complete U188-LITE assembly, in metres."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py')
s=p.read_text()
m="    if data.get('expanded'):";assert s.count(m)==1
s=s.replace(m,"    views += [('bearing-front-closeup','original',(0,0,1)),('bearing-oblique-closeup','original',(.8,-1,1))]\n"+m)
m="        point_camera(camera,review_center,direction)";assert s.count(m)==1
s=s.replace(m,"        if view.startswith('bearing-'):\n            review_center=Vector([0,0,.0398]);camera_data.ortho_scale=.026\n"+m)
exec(compile(s,str(p),'exec'))
