#!/usr/bin/env python3
"""Unit/schema boundaries, validlegacycatalog and explicit unknown real sizes."""
from pathlib import Path
import json,copy,argparse,hashlib
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
R=Path(__file__).resolve().parents[1];P=R/'web/platform';schemas={p.name:json.loads(p.read_text())for p in(P/'schemas').glob('*.json')};registry=Registry().with_resources((n,Resource.from_contents(v))for n,v in schemas.items());v=Draft202012Validator({'$ref':'catalog.schema.json#/$defs/accessory'},registry=registry,format_checker=FormatChecker());old=json.loads((P/'catalog/accessories.json').read_text())['items']
for item in old:v.validate(item)
fixture=copy.deepcopy(old[0]);fixture.update(dimensions=None,parameters={},model={'id':'visual-only','status':'visual-only'});fixture['connector']['allowConnections']=False;fixture['visual']=dict(unit='displayUnits',scaleCalibration=dict(status='uncalibrated',scope='isolated-preview-only',physicalDimensionsMm=None,leadLengthMm=None,normalization='Synthetic schema fixture only, not product geometry.'));v.validate(fixture);checks=[]
def rejected(label,change):
 x=copy.deepcopy(fixture);change(x);assert list(v.iter_errors(x)),label;checks.append(label)
rejected('physical dimensions cannot be invented',lambda x:x.update(dimensions={'width':100,'height':60,'depth':30,'unit':'mm'}))
rejected('physical dimensions must explicitly remain null',lambda x:x.pop('dimensions'))
rejected('enabled connector rejected',lambda x:x['connector'].update(allowConnections=True))
rejected('missing explicit connector disable rejected',lambda x:x['connector'].pop('allowConnections'))
rejected('active parameters rejected',lambda x:x.update(parameters={'voltage':12}))
rejected('verified behavior claim rejected',lambda x:x['model'].update(status='verified'))
rejected('unknown unit rejected',lambda x:x['visual'].update(unit='cm'))
rejected('calibration cannot be dropped',lambda x:x['visual'].pop('scaleCalibration'))
rejected('calibration cannot masquerade as mm',lambda x:x['visual'].update(unit='mm'))
rejected('calibration requires explicit unit',lambda x:x['visual'].pop('unit'))
for key,value in [('physicalDimensionsMm',[1,2,3]),('leadLengthMm',100),('status','calibrated'),('scope','assembly'),('normalization','   '),('other',True)]:rejected('invalid calibration '+key,lambda x,key=key,value=value:x['visual']['scaleCalibration'].update({key:value}))
report=dict(scope='Strict production catalog schema; one in-memory synthetic fixture, no A024 models or livecatalog mutation.',legacyAccessoriesValidated=len(old),validExplicitDisplayContract=True,invalidContractsRejected=len(checks),negativeCases=checks,catalogSchemaSha256=hashlib.sha256((P/'schemas/catalog.schema.json').read_bytes()).hexdigest());p=argparse.ArgumentParser();p.add_argument('--report',type=Path);a=p.parse_args()
if a.report:a.report.parent.mkdir(parents=True,exist_ok=True);a.report.write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({k:report[k]for k in['legacyAccessoriesValidated','validExplicitDisplayContract','invalidContractsRejected']}))
