#!/usr/bin/env python3
"""Actual shared CPU renderer with additional fourstate sides/opposite/RGB evidence.
No mesh/material/UV hiding/replacement; only camera presets and existing exported states.
"""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');s=p.read_text();a="    shader.inputs['Alpha'].default_value = record['opacity']";b=a+"""
    # Preserve the actual exported StandardMaterial emission; default shared review
    # renders static/off assets and previously omitted this field.
    if record['type'] != 'MeshBasicMaterial':
        shader.inputs['Emission Color'].default_value = [*record.get('emissive',[0,0,0]),1]
        shader.inputs['Emission Strength'].default_value = record.get('emissiveIntensity',1)
""";assert s.count(a)==1;s=s.replace(a,b);a="    if data.get('expanded'):";b="""    views += [('side-gold','gold',(1,0,.15)),('side-purple','purple-clear',(1,0,.15)),('opposite-original','original',(1,-1,.7)),('opposite-gold','gold',(1,-1,.7)),('opposite-purple','purple-clear',(1,-1,.7))]
    if data.get('expanded'):
        views += [('side-expanded','expanded',(1,0,.15))]
    for key in ['knob-0','knob-0-5','knob-1']:
        if key in data['variants']:
            views += [(key,key,(.8,-1,.8))]
    for index in range(3):
        if 'rgb-'+str(index) in data['variants']:
            views += [('rgb-'+str(index),'rgb-'+str(index),(0,0,1))]
    if data.get('expanded'):""";assert s.count(a)==1;s=s.replace(a,b);exec(compile(s,str(p),'exec'))
