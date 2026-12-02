#!/usr/bin/env python3
"""Independent U209 cap/visible board/package solid checks, not hiddenPCB/manufacturing certification."""
import argparse,json,hashlib,math
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import Polygon
p=argparse.ArgumentParser();p.add_argument('--assets',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();m=json.loads((a.assets/'model.json').read_bytes());raw=(a.assets/'geometry.bin').read_bytes();parts={}
for name in ['shell-upper','shell-lower','tof-window','tof-window-aperture']:
 p=next(x for x in m['parts']if x['name']==name);v=np.frombuffer(raw[p['byteOffset']:p['byteOffset']+p['vertexCount']*24],'<f4').reshape(-1,6)[:,:3];parts[name]=trimesh.Trimesh(vertices=v,faces=np.arange(len(v)).reshape(-1,3));assert parts[name].is_watertight
rows=[]
for names in [('shell-upper','tof-window'),('shell-upper','tof-window-aperture'),('tof-window','tof-window-aperture')]:
 q=trimesh.boolean.intersection([parts[n]for n in names],engine='manifold');volume=float(q.volume)if len(q.faces)else 0;assert volume<1e-5;rows.append({'parts':names,'intersectionVolumeMm3':volume})
def rounded(w,h,r):return Polygon([[cx+r*math.cos(t),cy+r*math.sin(t)]for cx,cy,start in[(w/2-r,h/2-r,0),(-w/2+r,h/2-r,math.pi/2),(-w/2+r,-h/2+r,math.pi),(w/2-r,-h/2+r,3*math.pi/2)]for t in np.linspace(start,start+math.pi/2,65)])
uncovered=rounded(6.8,4.8,.6).difference(rounded(8,6,.6)).area;assert uncovered==0
result={'itemId':m['id'],'modelSha256':hashlib.sha256((a.assets/'model.json').read_bytes()).hexdigest(),'method':'Exactmanifold intersections and2Dvisiblepatchcoverage against source6.8x4.8aperture. Floatingpointmesh equality tolerance1e-5mm3; rawgeometry samearrayasactualbrowser.','opticalSolidChecks':rows,'uncoveredSourceApertureAreaMm2':uncovered,'packageNominalSizeMm':[4.4,2.4,1],'packageMeshSizeMm':parts['tof-window-aperture'].extents.tolist(),'visibleBoardToPackageGapMm':float(parts['tof-window-aperture'].bounds[0,2]-parts['tof-window'].bounds[1,2]),'upperOverallHeightZmm':float(parts['shell-upper'].bounds[1,2]),'existingCapLowerNominalOverlapMm3':float(trimesh.boolean.intersection([parts['shell-upper'],parts['shell-lower']],engine='manifold').volume),'physicalMatingOrFullPCBCertified':False,'limits':'EstimatedlocalvisiblePCBpatch notfullPCB/daughterboard; oldUNKNOWNboardZ8 andnativeLowerunchanged. OldcapLower13.066mm3 nominalinternaloverlapretained, not new externalpenetration proof. Grayfacehiddenstructureunknown; nativeledgecontact measuredseparatelyinactualbrowser.'};a.out.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result,indent=2))
