"""Test the one public metadata field; other positive-number rules stay strict."""
import copy,json
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource

root=Path(__file__).resolve().parents[1]/'web/platform'
schemas={p.name:json.loads(p.read_bytes())for p in(root/'schemas').glob('*.json')}
registry=Registry().with_resources((k,Resource.from_contents(v))for k,v in schemas.items())
accessory=Draft202012Validator({'$ref':'catalog.schema.json#/$defs/accessory'},registry=registry,format_checker=FormatChecker())
product=Draft202012Validator({'$ref':'catalog.schema.json#/$defs/product'},registry=registry,format_checker=FormatChecker())
item=json.loads((root/'catalog/accessories.json').read_bytes())['items'][0]
for value in [None,3.3,5]:
    changed=copy.deepcopy(item);changed['connector']['voltage']=value;accessory.validate(changed)
for value in [0,-1,'5',True,{},[]]:
    changed=copy.deepcopy(item);changed['connector']['voltage']=value;assert list(accessory.iter_errors(changed)),repr(value)
changed=copy.deepcopy(item);del changed['connector']['voltage'];assert list(accessory.iter_errors(changed))
p=next(p for p in json.loads((root/'catalog/products.json').read_bytes())['items']if p.get('dimensions'))
for value in [None,0,-1]:
    changed=copy.deepcopy(p);changed['dimensions']['width']=value;assert list(product.iter_errors(changed))
print('Public voltage null/3.3/5 accepted; seven invalid/missing values and three invalid product dimensions rejected.')
