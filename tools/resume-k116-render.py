#!/usr/bin/env python3
"""Own K116 wholeviewcoverage: inlet+warning and opposite ACpower+back,13views."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace("('gold-oblique','gold',(.5,-.7,1))","('gold-oblique','gold',(-.5,-.7,1))").replace("('purple-oblique','purple-clear',(.5,-.7,1))","('purple-oblique','purple-clear',(-.5,-.7,1))")
source=source.replace(marker,"    views += [('original-oblique','original',(-.5,-.7,1)),('opposite-original','original',(.5,.7,.65)),('opposite-gold','gold',(.5,.7,.65)),('opposite-purple','purple-clear',(.5,.7,.65))]\n"+marker)
exec(compile(source,str(path),'exec'))
