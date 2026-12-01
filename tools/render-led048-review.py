#!/usr/bin/env python3
"""Actual-loader CPU camera wrapper for long-strip whole context and public focus.
Only view/camera logic differs from pinned generic renderer. All parts remain
present with their exported matrices/materials; no isolated or invented meshes.
"""
from pathlib import Path
import hashlib
p=Path(__file__).with_name('render-accessory-review.py')
assert hashlib.sha256(p.read_bytes()).hexdigest()=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279'
s=p.read_text();needle='    if args.views:\n';assert s.count(needle)==1
s=s.replace('lamp_data.energy = strength','lamp_data.energy = strength * 8 * (max(size) / .08) ** 2')
s=s.replace(needle,"    views += [('focus-front','original',(0,0,1)),('focus-back','original',(0,0,-1)),('focus-gold','gold',(.4,-.6,1)),('focus-purple','purple-clear',(.4,-.6,1)),('end-a-mouth','original',(-1,0,0)),('end-b-mouth','original',(1,0,0)),('end-a-detail','original',(-.7,-1,.8)),('end-b-detail','original',(.7,-1,.8))]\n"+needle)
needle='        point_camera(camera,review_center,direction)\n';assert s.count(needle)==1
s=s.replace(needle,"        if view.startswith('focus-') or view.startswith('end-'):\n            target_name = 'pcb-main' if view.startswith('focus-') else ('end-a-housing' if view.startswith('end-a') else 'end-b-housing')\n            target = next(obj for obj in objects.values() if obj.name == target_name)\n            coords = [target.matrix_world @ Vector(corner) for corner in target.bound_box]\n            low = Vector([min(v[i] for v in coords) for i in range(3)])\n            high = Vector([max(v[i] for v in coords) for i in range(3)])\n            review_center = (low+high)/2\n            camera_data.ortho_scale = max(high-low)*1.35\n        point_camera(camera,review_center,direction)\n")
exec(compile(s,str(p),'exec'),{'__name__':'__main__','__file__':str(p)})
