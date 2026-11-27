#!/usr/bin/env python3
"""Conversation-recovered source51 CPU camera wrapper. Requires restored pinned shared renderer.
No mesh/material/UV/visibility substitution. Old CPU images/hashes were lost: run a NEW review.
"""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');s=p.read_text()
a="    center, size = (minimum+maximum)/2, maximum-minimum\n    span = max(size)*1.4"
b="""    full_center, full_size = (minimum+maximum)/2, maximum-minimum
    full_span=max(full_size)*1.4
    body={
      'm5stack-module-lora433-v11-m005':([-27,-27,0],[27,36.6,13.1]),
      'm5stack-module-display-m126':([-27,-27,0],[27,27,19.8]),
      'm5stack-module-air-quality-m134':([-27,-27,-8.3],[27,27,10.4]),
      'm5stack-module-rs232-m131':([-27,-36.234,0],[27,27,19.7]),
      'm5stack-module-4encodermotor-v11-m138':([-27,-27,0],[27,27,13.1])
    }
    minimum,maximum=[Vector(v)*.001 for v in body[data['id']]]
    center, size = (minimum+maximum)/2, maximum-minimum
    span = max(size)*1.4"""
assert s.count(a)==1;s=s.replace(a,b)
s=s.replace("('original-side','original',(1,0,0))", "('side-oblique','original',(1,0,.4))")
a="    if data.get('expanded'):";b="""    views += [('opposite-original','original',(-.5,.7,.65)),('opposite-gold','gold',(-.5,.7,.65)),('opposite-purple','purple-clear',(-.5,.7,.65)),('side-gold','gold',(1,0,.4)),('side-purple','purple-clear',(1,0,.4)),('side-expanded','expanded',(1,0,.4))]
    if data['id'] in ['m5stack-module-lora433-v11-m005','m5stack-module-rs232-m131','m5stack-module-4encodermotor-v11-m138']:
        views += [('included-layout-front','original',(0,0,1)),('included-layout-back','original',(0,0,-1))]
    if data.get('expanded'):""";assert s.count(a)==1;s=s.replace(a,b)
a="            coords = [obj.matrix_world@Vector(corner) for obj in objects.values() if not obj.hide_render for corner in obj.bound_box]";b="            coords = [obj.matrix_world@Vector(corner) for obj in objects.values() if not obj.hide_render and not obj.name.startswith(('resource-','antenna-resource-')) for corner in obj.bound_box]";assert s.count(a)==1;s=s.replace(a,b)
a="        point_camera(camera,review_center,direction)";b="""        if view.startswith('included-layout-'):
            review_center=full_center.copy()
            camera_data.ortho_scale=full_span
        point_camera(camera,review_center,direction)""";assert s.count(a)==1;s=s.replace(a,b)
exec(compile(s,str(p),'exec'))
