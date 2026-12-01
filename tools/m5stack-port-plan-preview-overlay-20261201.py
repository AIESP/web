#!/usr/bin/env python3
"""Private review overlay: copy exact plan assets and only its in-memory catalog ops."""
import argparse,json,shutil
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);p.add_argument('--plan',required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();assert not a.out.resolve().is_relative_to(a.source_root.resolve());plan=json.loads((a.evidence/a.plan).read_text());cat=json.loads((a.source_root/'web/platform/catalog/products.json').read_text());items=plan.get('items',[plan])
for item in items:
 product=next(p for p in cat['items']if p['id']==item['itemId'])
 for op in item['catalogUpdates']:
  if 'appendInterface'in op:product['interfaces'].append(op['appendInterface'])
  else:next(p for p in product['interfaces']if p['id']==op['interfaceId']).update(op['merge'])
(a.out/'platform/catalog').mkdir(parents=True,exist_ok=True);(a.out/'platform/catalog/products.json').write_text(json.dumps(cat))
for item in items:
 for asset in item['finalAssets']:
  dest=a.out/Path(asset['path']).relative_to('web');dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(a.evidence/asset['source'],dest)
print(','.join(item['itemId']for item in items),'private overlay created; central assets/catalog untouched')
