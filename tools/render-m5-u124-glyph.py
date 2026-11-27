#!/usr/bin/env python3
"""Affected back/inspection/material/glyph cameras only; no geometry excluded."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('gold-back','gold',(0,0,-1)),('purple-back','purple-clear',(0,0,-1)),('glyph-back','original',(0,0,-1))]\n"+marker)
marker='        point_camera(camera,review_center,direction)';assert source.count(marker)==1
source=source.replace(marker,"        if view=='glyph-back':\n            review_center=Vector((0,.007,.000184));camera_data.ortho_scale=.020\n"+marker)
exec(compile(source,str(path),'exec'))
