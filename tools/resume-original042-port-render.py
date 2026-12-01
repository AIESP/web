#!/usr/bin/env python3
"""Two camera-only port views of the complete actual exported A091 scene."""
from pathlib import Path
path=Path(__file__).with_name('render-accessory-review.py');source=path.read_text();marker="    if data.get('expanded'):";assert source.count(marker)==1
source=source.replace(marker,"    views += [('port-original','original',(.5,.9,-.5)),('port-purple','purple-clear',(.5,.9,-.5))]\n"+marker)
exec(compile(source,str(path),'exec'))
