#!/usr/bin/env python3
"""Keep Lite's estimated Grove socket inside its unmodified native case window.

Only the independent estimated socket changes. Native shell/motor/bearing/HT396,
source files, source facts and all other accessories are unchanged.
"""
import argparse,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
ID='m5stack-unit-roller485-lite-u182lite'
NOTE='Grove插口按原生壳体约Z2.30–7.45mm的实际开窗约束，独立估计外壳高5.0mm、中心Z4.9mm；四针2mm间距不变。厂家壳体与HT3.96端子均未移动/切孔。旧HT低探针Z1.7mm落在原壳下沿之外，保留该遮挡阴性，不声称旧点通过；新增真实窗口内点另验。插合深度、pin1与供应商尺寸仍未知。'
def refine_plan(plan):
    assert plan['id']==ID
    prior=next((p for p in plan['derivedParts']if p['id']=='grove-main'),None)
    if prior:
        assert prior['kind']=='connector-visual'and prior['geometry']['centerMm']==[-20,0,7.1]
        plan['derivedParts'].remove(prior)
    plan['geometry']=[p for p in plan['geometry']if p['name']!='grove-main'and not p['name'].startswith('socket-pin-')]
    body=dict(kind='box',sizeMm=[4.8,10.2,5.0],centerMm=[-17.6,0,4.9],cuts=[dict(kind='box',sizeMm=[5.3,8.6,3.6],centerMm=[-18.3,0,4.9]),dict(kind='box',sizeMm=[2.2,4.2,1.0],centerMm=[-19.2,0,2.7])])
    plan['geometry'].append(dict(name='grove-main',kind='shape',shape=body,role='connector',color='#a4433e',material=dict(metalness=0,roughness=.65),basis='image-measurement',sourceIds=['cad-0','photo-5','official-docs'],notes='Own Lite socket estimate, source photo5 lower-half red mouth. Native case opening measured independently aboutZ2.30..7.45 atY±4/±3/0. Socket exteriorZ2.4..7.4, center4.9, height5.0; open channelZ3.1..6.7 and bottom key entry. Does not cut/resize manufacturer shell. Supplier molding/hidden depth and physical pin1/mating remain unverified.'))
    for i,y in enumerate([3,1,-1,-3]):
        plan['geometry'].append(dict(name='socket-pin-'+str(i),kind='shape',shape=dict(kind='box',sizeMm=[3.2,.4,.4],centerMm=[-16.9,y,4.75]),role='connector-contact',color='#b8a572',material=dict(metalness=.65,roughness=.35),basis='image-measurement',sourceIds=['photo-5','official-docs'],notes='Four independent pins, same source2mm pitch, lower corrected socket pose. Each pin frontX-18.5 is recessed frommouthX-20; physical signal order/insertion spring/depth unverified, no cable anchor.'))
    plan.setdefault('photoCalibration',{})['groveWindow']=dict(sourceIds=['cad-0','photo-5'],nativeWindowZMm=[2.30,7.45],method='Independent native-only actualThree grid, transverseY[-4,-3,0,3,4],0.05mm step. Excludes unrelated outside-body Z0..0.2 interval. Source photo5 confirms red socket in lower half of case.',socketOuterZMm=[2.4,7.4],socketCenterZMm=4.9,sourceEstimate='Own5.0mm molding height replaces old generic5.2mm atcenter7.1, which intersected upper native shell.',uncertainty='Mesh sampling0.05mm; drawing/photo shell view registration and hidden molding/depth +/-0.5mm, no manufacturing or mating acceptance.')
    if NOTE not in plan['limitations']:plan['limitations'].append(NOTE)
    return plan
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--apply',action='store_true',required=True);p.parse_args();path=ROOT/'web/platform/assets'/ID/'model-plan.json';path.write_text(json.dumps(refine_plan(json.loads(path.read_text())),ensure_ascii=False,indent=2)+'\n')
