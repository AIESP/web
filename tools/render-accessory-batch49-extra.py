#!/usr/bin/env python3
"""M135 whole-scene extra CPU views; transforms/UV unchanged from actual Three export."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');s=p.read_text();marker="    if data.get('expanded'):";assert s.count(marker)==1
s=s.replace(marker,"""    if data['id']=='m5stack-module-gnss-m135':
        views += [('gnss-sma-mouth','original',(0,1,0)),('gnss-paper-gold','gold',(1,0,0)),('gnss-lower-mbus','original',(0,0,-1))]
"""+marker)
marker='        point_camera(camera,review_center,direction)';assert s.count(marker)==1
s=s.replace(marker,"""        focuses={'gnss-sma-mouth':((.007,.0366,.0033),.024),'gnss-paper-gold':((.027,.006,.003),.045),'gnss-lower-mbus':((.0195,0,.0012),.047)}
        if view in focuses:
            focus,scale=focuses[view];review_center=Vector(focus);camera_data.ortho_scale=scale
"""+marker);exec(compile(s,str(p),'exec'))
