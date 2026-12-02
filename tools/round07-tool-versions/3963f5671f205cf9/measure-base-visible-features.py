import sys,pathlib,json,statistics
from PIL import Image
photo,diagnostic,out=map(pathlib.Path,sys.argv[1:]);im=Image.open(photo).convert('RGBA');d=json.loads(diagnostic.read_text());cols=d['headerGridCentresPx'];dx=statistics.mean([cols[1][i][0]-cols[0][i][0] for i in range(10)]+[cols[3][i][0]-cols[2][i][0] for i in range(10)]);sx=2.54/dx;sy=d['scaleMmPerPx'];ox,oy=d['gridMidpointPx'];world=lambda x,y:[-(x-ox)*sx,.014-(y-oy)*sy];pixels=set()
for y in range(450,483):
 for x in range(150,425):
  r,g,b,a=im.getpixel((x,y))
  if a>200 and r>155 and g>115 and b>50 and r>=g>=b:pixels.add((x,y))
components=[]
while pixels:
 first=pixels.pop();component=[first];todo=[first]
 while todo:
  x,y=todo.pop()
  for q in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]:
   if q in pixels:pixels.remove(q);todo.append(q);component.append(q)
 if len(component)>200:components.append(component)
components.sort(key=lambda c:min(x for x,y in c));assert len(components)==7
pads=[]
for i,c in enumerate(components):
 x0,y0,x1,y1=min(x for x,y in c),min(y for x,y in c),max(x for x,y in c)+1,max(y for x,y in c)+1;p=world((x0+x1)/2,(y0+y1)/2);pads.append({'sourceLeftToRightIndex':i,'sourceGoldBBoxPx':[x0,y0,x1,y1],'sourcePixels':len(c),'worldCentreXYmm':p,'sourceConditionalSizeXYmm':[(x1-x0)*sx,(y1-y0)*sy]})
outline=[[73,16],[504,16],[504,61],[552,61],[561,72],[561,485],[550,496],[504,496],[504,541],[73,541],[73,496],[28,496],[17,485],[17,72],[28,61],[73,61]];mounts=[[49,89],[528,89],[49,470],[528,470]]
result={'status':'source-photo-conditional-corrective-registration-not-manufacturer-CAD','photoToWorldXY':[-sx,0,sx*ox,0,-sy,.014+sy*oy,0,0,1],'scaleXmmPerPx':sx,'scaleYmmPerPx':sy,'scaleBasis':'Independent2.54mm same-plane grid axes. Photo planar registration, not deformation of nativeCAD; no factoryPCBthickness/absolutecamera calibration.','pads':pads,'baseOutlinePixelsManual':outline,'baseOutlineXYmm':[world(*p) for p in outline],'mountHoleCentresPixelsManual':mounts,'mountHoleCentresXYmm':[world(*p) for p in mounts],'uncertainty':{'goldMaskBoundaryPx':1.5,'manualEdgePx':3,'mountCentrePx':1.5,'absoluteRegistrationMm':.7,'mountCoincidenceAcrossCoreAndBase':'Assumed matching4assembly holes for photo registration; not manufacturer assemblyCAD.'},'invariants':'PadIDs remain geometry-order IDs, no GPIO/function/pin1 binding; source-photo imageleft is model+X for rearface.'};out.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'pads':[(p['worldCentreXYmm'],p['sourceConditionalSizeXYmm']) for p in pads],'mounts':result['mountHoleCentresXYmm'],'scaleXY':[sx,sy]},indent=2))
