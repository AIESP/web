#!/usr/bin/env python3
"""Show closed-roof Grove cavities at a low angle without changing renderer."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py')
source=path.read_text();marker="    if data.get('expanded'):"
if source.count(marker)!=1:raise RuntimeError('Review renderer hook changed; inspect before reuse.')
source=source.replace(marker,"    views += [('grove-mouth-original','original',(.2,-1,.25)),('grove-mouth-gold','gold',(.2,-1,.25))]\n"+marker)
exec(compile(source,str(path),'exec'))
