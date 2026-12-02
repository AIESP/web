#!/usr/bin/env python3
"""Compare strict index errors; existing errors remain invalid."""
import argparse,json,hashlib
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
p=argparse.ArgumentParser();p.add_argument('--before',type=Path,required=True);p.add_argument('--after',type=Path,required=True);p.add_argument('--schema',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();v=Draft202012Validator(json.loads(a.schema.read_bytes()),format_checker=FormatChecker())
def errors(p):return sorted([{'path':'/'.join(map(str,e.absolute_path)),'validator':e.validator,'message':e.message} for e in v.iter_errors(json.loads(p.read_bytes()))],key=lambda e:(e['path'],e['validator'],e['message']))
b=errors(a.before);n=errors(a.after);new=[e for e in n if e not in b];d={'beforeSha256':hashlib.sha256(a.before.read_bytes()).hexdigest(),'afterSha256':hashlib.sha256(a.after.read_bytes()).hexdigest(),'beforeErrors':len(b),'afterErrors':len(n),'newErrors':len(new),'fingerprintsIdentical':b==n,'newErrorDetails':new,'scope':'Schema diagnostic delta; retained invalid records are not declared valid.'};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(d,indent=2)+'\n');print(json.dumps(d));raise SystemExit(bool(new))
