#!/usr/bin/env python3
"""Run a source-review browser expression through the tracked Playwright CLI; caller owns session cleanup."""
import argparse,json,subprocess
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--script',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--session',required=True);p.add_argument('--wrapper',type=Path,default=Path.home()/'.codex/skills/playwright/scripts/playwright_cli.sh');a=p.parse_args();r=subprocess.run([str(a.wrapper),'-s',a.session,'run-code',a.script.read_text()],capture_output=True,text=True);assert r.returncode==0,(r.stdout+r.stderr)[-4000:];assert '### Result\n'in r.stdout,r.stdout[-4000:];j=json.JSONDecoder().raw_decode(r.stdout.split('### Result\n',1)[1])[0];a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'output':str(a.out),'status':'saved'}))
