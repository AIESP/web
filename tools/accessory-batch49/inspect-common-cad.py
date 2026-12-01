#!/usr/bin/env python3
"""Read-only complete reference STEP topology/units/bounds; not targetSKU acceptance."""
import argparse,hashlib,json,re
from pathlib import Path
import cadquery as cq
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--folder',type=Path,required=True);a=ap.parse_args();rows=[]
for name in ['module-type-a.step','module-type-b.step']:
 p=a.folder/name;receipt=json.loads(p.with_name(name+'.receipt.json').read_text());raw=p.read_bytes();assert hashlib.sha256(raw).hexdigest()==receipt['sha256'];q=cq.importers.importStep(str(p)).val();box=q.BoundingBox();solids=q.Solids();shells=q.Shells();solid_shells={s.hashCode()for solid in solids for s in solid.Shells()};shell_faces={f.hashCode()for s in shells for f in s.Faces()};standalone=[s for s in shells if s.hashCode()not in solid_shells]
 rows.append(dict(file=name,sourceId=receipt['id'],sourceSha256=receipt['sha256'],repository=receipt['repository'],revision=receipt['revision'],path=receipt['path'],rawBoundsMm=dict(min=[box.xmin,box.ymin,box.zmin],max=[box.xmax,box.ymax,box.zmax],size=[box.xlen,box.ylen,box.zlen]),solids=len(solids),allShells=len(shells),standaloneShells=len(standalone),openStandaloneShells=sum(not s.isClosed()for s in standalone),standaloneFaces=sum(f.hashCode()not in shell_faces for f in q.Faces()),valid=bool(q.isValid()),declaredMillimetres=bool(re.search(r'SI_UNIT\s*\(\s*\.MILLI\.\s*,\s*\.METRE\.\s*\)',raw.decode('ascii',errors='strict'))),disposition='Generic Common Module_Type reference only; exact targetSKU board outline/notch/population/assembly and electricalPCB equivalence unproved. Not used as production geometry.'))
(a.folder/'common-cad-inspection.json').write_text(json.dumps(dict(schemaVersion='1',method=__doc__,results=rows),indent=2)+'\n');print([(r['file'],r['rawBoundsMm']['size'],r['solids'],r['standaloneShells'])for r in rows])
