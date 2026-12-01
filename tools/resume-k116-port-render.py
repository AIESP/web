#!/usr/bin/env python3
"""Complete actual K116 payload with camera-only ACinlet closeviews."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('port-original','original',(-1,-.35,.25)),('port-purple','purple-clear',(-1,-.35,.25))]\n"+marker)
exec(compile(source,str(path),'exec'))
