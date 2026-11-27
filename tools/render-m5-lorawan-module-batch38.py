#!/usr/bin/env python3
"""Focused cameras on exact module in the unchanged complete packet38 scene.

The separate195mm antenna remains present. Bounds for these explicit views only
exclude antenna-* objects, making paper and SMA inspection legible. No mesh/UV/
worldtransform or wholekit dimensions are changed by this camera-only wrapper.
"""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text()
marker="    if data.get('expanded'):"
if source.count(marker)!=1:raise RuntimeError('Inspect changed renderer views hook')
source=source.replace(marker,"    views += [('module-front','original',(0,0,1)),('module-back','original',(0,0,-1)),('module-side','original',(1,0,0)),('module-gold','gold',(.5,-.7,1)),('module-purple','purple-clear',(.5,-.7,1)),('module-opposite','original',(.5,.7,.65))]\n"+marker)
marker='        point_camera(camera,review_center,direction)'
if source.count(marker)!=1:raise RuntimeError('Inspect changed camera hook')
source=source.replace(marker,"""        if view.startswith('module-'):
            coords=[obj.matrix_world@Vector(corner) for obj in objects.values() if not obj.hide_render and not obj.name.startswith('antenna-') for corner in obj.bound_box]
            low=Vector([min(p[i] for p in coords) for i in range(3)]);high=Vector([max(p[i] for p in coords) for i in range(3)])
            review_center=(low+high)/2;camera_data.ortho_scale=max(high-low)*1.4
"""+marker)
exec(compile(source,str(path),'exec'))
