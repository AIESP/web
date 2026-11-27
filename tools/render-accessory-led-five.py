#!/usr/bin/env python3
"""Whole-strip CPU review with size-compensated studio lighting."""
from pathlib import Path
import hashlib
src=Path(__file__).with_name('render-accessory-review.py').read_bytes()
assert hashlib.sha256(src).hexdigest()=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279','Audit restored base renderer before changing this guard'
s=src.decode();a='        lamp_data.energy = strength';b='        lamp_data.energy = strength*(max(size)/.054)**2'
assert s.count(a)==1;s=s.replace(a,b)
exec(compile(s,str(Path(__file__).with_name('render-accessory-review.py')),'exec'))
