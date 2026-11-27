#!/usr/bin/env python3
"""Give only U182-Lite's existing metal lip a finite supported rotor recess.

The chosen open bore/thin lip follows photo0; photo10 shows a different centre
appearance whose assembly/revision relationship is unresolved. No merged shape,
new bearing dimensions, kinematics, source CAD transform or knowledge edit.
"""
import argparse,hashlib,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
ID='m5stack-unit-roller485-lite-u182lite'
SEAT_NOTE='Finite source-estimated bearing seat: radius5.58mm, floorZ39.0mm, exposed rotor/lip topZ40mm; nominal1.0mm pocket, cutterextends0.25mm pasttop. ExistinglipR5.5/R4.8/thickness1.0unchanged; estimated0.08mm radialgap. LipbottomrestsontheburiedZ39ledge. No exposedcoplanarblack/metalannulus, no epsilonoverlay or supplierbearing/fit claim.'
SOURCE_NOTE='默认采用photo0的开孔细唇构型。photo10的中央金属面与孔径呈现不同外观，装配/版次关系未获核验；保留两张原图对照，不据此合成另一种结构。轴承座深度、间隙和隐藏配合为明确估计。'
def bearing_seat_cut():
    return dict(kind='cylinder',radiusMm=5.58,heightMm=1.25,centerMm=[0,0,39.625])
def refine_plan(plan):
    assert plan['id']==ID,'Exact Lite plan required'
    rotor=next(p for p in plan['geometry']if p['name']=='motor-outer-rotor')
    ring=next(p for p in plan['geometry']if p['name']=='motor-visible-bearing-ring')
    assert rotor['shape']['centerMm']==[0,0,28.75]and rotor['shape']['heightMm']==22.5
    assert ring['shape']['centerMm']==[0,0,39.5]and ring['shape']['heightMm']==1 and ring['shape']['radiusMm']==5.5
    cut=bearing_seat_cut()
    if cut not in rotor['shape']['cuts']:rotor['shape']['cuts'].append(cut)
    if SEAT_NOTE not in rotor['notes']:rotor['notes']+=' '+SEAT_NOTE
    rotor['sourceIds']=list(dict.fromkeys([*rotor['sourceIds'],'photo-0']))
    ring['sourceIds']=['photo-0','dimensions']
    ring['notes']='Chosenphoto0openbore/thinmetal-lipappearance, existingradii/heightunchanged. Photo10centralmetalface/openingdiffers, assembly/revisionunresolved; no geometryborrowedfromthatdifferentappearance. Hiddenbearing/shaftmatingdimensionsremainunknown.'
    if SOURCE_NOTE not in plan['limitations']:plan['limitations'].append(SOURCE_NOTE)
    for ref in plan['referencePhotos']:
        if ref['sourceId']=='photo-10':ref['view']='Center differs (photo10; unresolved)'
        if ref['sourceId']=='photo-0':ref['view']='Default open bore (photo0)'
    return plan
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--apply',action='store_true',required=True);ap.parse_args()
    path=ROOT/'web/platform/assets'/ID/'model-plan.json';plan=refine_plan(json.loads(path.read_text()))
    path.write_text(json.dumps(plan,ensure_ascii=False,indent=2)+'\n')
    print(ID,hashlib.sha256(path.read_bytes()).hexdigest())
if __name__=='__main__':main()
