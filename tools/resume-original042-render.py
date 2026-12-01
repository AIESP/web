#!/usr/bin/env python3
"""Actual exported scene CPU review:13 explicit views, no substitute geometry."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):"
assert source.count(marker)==1,'Sharedrender viewhook changed; inspect first'
source=source.replace(marker,"    views += [('original-oblique','original',(.5,-.7,1)),('opposite-original','original',(.5,.7,.65)),('opposite-gold','gold',(.5,.7,.65)),('opposite-purple','purple-clear',(.5,.7,.65))]\n"+marker)
exec(compile(source,str(path),'exec'))
