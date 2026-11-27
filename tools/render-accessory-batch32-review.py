#!/usr/bin/env python3
"""CPU camera review with all four source connector side directions."""
from pathlib import Path
script=Path(__file__).with_name('render-accessory-review.py');source=script.read_text();needle="    views = [('original-front'";assert source.count(needle)==1;start=source.index(needle);end=source.index('\n',start)
source=source[:end]+"\n    views += [('end-negative-y','original',(0,-1,0)),('end-positive-y','original',(0,1,0)),('side-positive-x','original',(1,0,0)),('side-negative-x','original',(-1,0,0))]"+source[end:]
exec(compile(source,str(script),'exec'),{'__name__':'__main__','__file__':str(script)})
