#!/usr/bin/env python3
"""Add full-assembly top views when tall components occlude an oblique label.

This changes only the CPU review camera; no parts are hidden or substituted.
"""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text()
marker="    if data.get('expanded'):"
if source.count(marker)!=1:raise RuntimeError('Review renderer view hook changed; inspect before reuse.')
source=source.replace(marker,"    views += [('purple-top','purple-clear',(0,0,1))]\n    if data.get('expanded'):views += [('expanded-top','expanded',(0,0,1))]\n"+marker)
exec(compile(source,str(path),'exec'))
