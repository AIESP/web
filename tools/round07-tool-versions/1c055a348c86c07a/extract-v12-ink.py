import pathlib,json,hashlib,sys
from PIL import Image
photo,out=map(pathlib.Path,sys.argv[1:]);raw=photo.read_bytes();assert hashlib.sha256(raw).hexdigest()=='81b49b144266d33106b2139573f4e20de3b8eebb38ab34284b50a3be575b8d6f';im=Image.open(photo).convert('RGBA');dest=out/'payload/web/platform/assets/espressif-esp-mosaico';dest.mkdir(parents=True,exist_ok=True);regions=[('v12-baseboard-brand-gold.png',[158,35,424,111]),('v12-baseboard-emblems-gold.png',[214,234,362,300]),('v12-baseboard-revision-gold.png',[218,410,365,439]),('v12-baseboard-legend-0.png',[68,114,96,441]),('v12-baseboard-legend-1.png',[162,114,187,441]),('v12-baseboard-legend-2.png',[387,114,415,441]),('v12-baseboard-legend-3.png',[489,114,517,441])];rows=[]
for name,box in regions:
 crop=im.crop(box);px=crop.load();n=0
 for y in range(crop.height):
  for x in range(crop.width):
   r,g,b,a=px[x,y];gold=a>150 and r>100 and g>75 and r>b*1.12 and g>b*1.05
   px[x,y]=(r,g,b,a if gold else 0);n+=gold
 f=dest/name;crop.save(f);rows.append({'file':name,'sourcePixelRect':box,'sizePx':list(crop.size),'opaqueInkPixels':n,'totalPixels':crop.width*crop.height,'bytes':f.stat().st_size,'sha256':hashlib.sha256(f.read_bytes()).hexdigest()})
(out/'v12-ink-extraction.json').write_text(json.dumps({'sourceId':'base-back','sourceSha256':hashlib.sha256(raw).hexdigest(),'method':'Bounded source ink regions only. Deterministic gold-colour mask preserves originalRGB; redcallout/blacksubstrate/white solder excluded. No RGB synthesis, no OCR-redrawn hidden text, no PCBhole/metal/component image covered.','predicate':'alpha>150, R>100,G>75,R>1.12B,G>1.05B','regions':rows,'limits':'Manufacturerphoto/markrights retained, no open-photo license inferred. Crops contain printedappearance only; PCB bodies/rings/contacts are independentgeometry.'},indent=2)+'\n')
