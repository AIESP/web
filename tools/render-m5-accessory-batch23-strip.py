#!/usr/bin/env python3
"""CPU strip oblique with scale-normalized studio irradiance.

Same exported Three meshes/materials/UVs. Lamp power is normalized to the
160mm display pose so its irradiance is comparable to a40mm Unit review.
This is an offline lighting setup, not a material, emission or LED-state edit.
"""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');s=p.read_text()
hook="    if data.get('expanded'):"
assert s.count(hook)==1 and s.count('lamp_data.energy = strength')==1
s=s.replace(hook,"    views += [('opposite-original','original',(.5,.7,.65))]\n"+hook)
s=s.replace('lamp_data.energy = strength','lamp_data.energy = strength * (max(size)/.04)**2')
exec(compile(s,str(p),'exec'))
