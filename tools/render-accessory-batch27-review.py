#!/usr/bin/env python3
"""Independent CPU review plus Grove/selector end views.

Runs the shared renderer with four extra camera directions in memory. No
production model, exported mesh, UV, material or world transform is changed.
The shared camera policy is retained for the additional ±Y end views.
The assertion stops if the shared renderer changes its injection point.
"""
from pathlib import Path

script = Path(__file__).with_name('render-accessory-review.py')
source = script.read_text()
needle = "    views = [('original-front'"
assert source.count(needle) == 1
start = source.index(needle)
end = source.index('\n', start)
source = source[:end] + "\n    views += [('end-negative-y','original',(0,-1,0)),('end-positive-y','original',(0,1,0)),('side-positive-x','original',(1,0,0)),('side-negative-x','original',(-1,0,0))]" + source[end:]
exec(compile(source, str(script), 'exec'), {'__name__': '__main__', '__file__': str(script)})
