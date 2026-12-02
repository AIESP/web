#!/usr/bin/env python3
import argparse,collections,json
from pathlib import Path
from jsonschema import Draft202012Validator,FormatChecker
ap=argparse.ArgumentParser();ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();r=a.output;schema=json.loads((r/'validation/source/web/platform/schemas/knowledge.schema.json').read_text());validator=Draft202012Validator(schema,format_checker=FormatChecker());rel='web/platform/knowledge/lilygo-t-display-keyboard.json'
def check(path):return sorted([{'path':e.json_path,'validator':e.validator,'message':e.message}for e in validator.iter_errors(json.loads(path.read_text()))],key=lambda x:(x['path'],x['validator'],x['message']))
before=check(r/'before'/rel);after=check(r/'payload'/rel);key=lambda x:json.dumps(x,sort_keys=True);bc=collections.Counter(map(key,before));ac=collections.Counter(map(key,after));new=list((ac-bc).elements());out={'schemaDraft':'2020-12','formatChecker':True,'before':before,'after':after,'beforeErrorCount':len(before),'afterErrorCount':len(after),'newErrors':[json.loads(x)for x in new],'newErrorCount':len(new),'oldErrorsRetainedNotSuppressed':bc==ac};(r/'strict-before-after.json').write_text(json.dumps(out,indent=2)+'\n');assert not new and bc==ac;print('STRICT',len(before),'->',len(after),'new0; existing legacy diagnostics retained')
