#!/usr/bin/env python3
"""Refine only U024-C's source-bounded, non-CAD thumb cap and lower skirt.

No source asset, native shell, electrical fact, catalog or runtime is changed.
The retained dimensional drawing supplies the skirt silhouette; original photos
0/2/3 supply the rounded cap rim and shallow dish, whose curvature is estimated.
"""
import argparse, hashlib, json, math
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
ID = 'm5stack-unit-joystick-v11-u024c'
# Midpoints of the black outer curve in retained technical-image-12.png.
# Reading the stroke midpoint avoids treating drawing line thickness as a solid.
TRACE_XY = [[2045,321],[2007,337],[1976.5,353],[1950,369],
            [1927.5,385],[1907,401],[1888.5,417],[1871.5,433],[1857,449]]

def profile_specs():
    xy = np.array(TRACE_XY, dtype=float)
    radius = (2212.5-xy[:,0]) / 29.44
    z = (1022-xy[:,1]) / 29.59375
    coefficients = np.polyfit(radius, z, 2)
    sample = np.linspace(5,12.5,96)
    fitted = np.polyval(coefficients,sample)
    # Both absolute height and curve registration are estimates: the drawing
    # labels only whole height32 and skirt diameter25, not individual heights.
    height = 18.8+(fitted-fitted[-1])/(fitted[0]-fitted[-1])*5.2
    outer = [[float(r),float(h)]for r,h in zip(sample,height)]
    skirt = outer+[[r,h-.55]for r,h in outer[::-1]]
    # Capsule outer rim: radial centre7, radius2, full thickness4, diameter18.
    # Top dish joins the rounded rim tangentially at radius7/height32. Unlike
    # the old cylinder's small edge fillet, no long vertical cap wall remains.
    cap = [[0.,28.],[7.,28.]]
    cap += [[float(7+2*math.cos(t)),float(30+2*math.sin(t))]
            for t in np.linspace(-math.pi/2,math.pi/2,129)[1:]]
    cap += [[float(r),float(30.6+1.4*math.sin(math.pi*r/14)**2)]
            for r in np.linspace(7,0,97)[1:]]
    common = dict(role='component',basis='image-measurement',
                  sourceIds=['dimensions','photo-0','photo-2','photo-3'])
    return [dict(**common,name='joystick-lower-dome',kind='shape',
                 shape=dict(kind='revolved-profile',pointsRZ=skirt,centerMm=[0,5,0]),
                 color='#141b17',material=dict(metalness=0,roughness=.22),
                 notes='Diameter25mm from manufacturer drawing, with a curved profile fitted to9 explicit stroke-midpoint samples in technical-image-12.png. Skirt18.8–24.0mm height registration,0.55mm shell thickness and glossy appearance are source-bounded estimates, not original CAD, mechanical travel or manufacturing dimensions.'),
            dict(**common,name='joystick-thumb-cap',kind='shape',
                 shape=dict(kind='revolved-profile',pointsRZ=cap,centerMm=[0,5,0]),
                 color='#151e19',material=dict(metalness=0,roughness=.5),
                 notes='Source photos0/2/3 and rounded manufacturer side outline support a fully rounded rim and concave top. Estimated18mm diameter/4mm cap thickness,2mm capsule rim and1.4mm dish; maximum total height32mm is drawing-labeled. Curve and unobserved underside are estimates, not native CAD; fixed centred pose, no joystick input/force/travel simulation.')]

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--apply',action='store_true',required=True)
    a=ap.parse_args()
    path=ROOT/'web/platform/assets'/ID/'model-plan.json'
    plan=json.loads(path.read_text()); replacements={p['name']:p for p in profile_specs()}
    assert sum(p['name']in replacements for p in plan['geometry'])==2
    plan['geometry']=[replacements.get(p['name'],p)for p in plan['geometry']]
    note='U024-C cap/skirt revision: rounded capsule-rim/concave cap and drawing-traced curved skirt replace the previous small-fillet cylinder/parabolic approximation. Individual curve heights, thickness and gloss remain image estimates; original native shell, source drawing, knowledge facts, fixed pose and lack of guest input remain unchanged.'
    if note not in plan['limitations']:plan['limitations'].append(note)
    path.write_text(json.dumps(plan,ensure_ascii=False,indent=2)+'\n')
    print(ID,hashlib.sha256(path.read_bytes()).hexdigest())

if __name__=='__main__':main()
