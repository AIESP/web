#!/usr/bin/env python3
"""Capture bounded actual GPU diagnostics through the tracked Playwright wrapper."""
import json,subprocess,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'output/playwright/native-label-depth-bias';OUT.mkdir(parents=True,exist_ok=True)
SESSION='native-label-bias-20261202';CLI=str(Path.home()/'.codex/skills/playwright/scripts/playwright_cli.sh')
def run(code,name):
 p=subprocess.run([CLI,'-s',SESSION,'run-code',code],cwd=ROOT,text=True,capture_output=True);(OUT/(name+'.log')).write_text(p.stdout+p.stderr)
 if p.returncode or '### Error' in p.stdout:raise RuntimeError(p.stdout+p.stderr)
 s=p.stdout.split('### Result\n',1)[1].split('\n### Ran',1)[0];r=json.loads(s);(OUT/(name+'.json')).write_text(json.dumps(r,indent=2)+'\n');return r
if __name__=='__main__':
 rows=[]
 for mode in ['baseline','target:0','target:-8','target:-16','target:-64','target:order','target:oracle']:
  rows.append({'name':mode.replace(':','_'),'mode':mode})
 rows +=[{'name':'near-tight','mode':'baseline','near':40,'far':180},{'name':'far-wide','mode':'baseline','near':.1,'far':10000},{'name':'restore','mode':'baseline'}]
 code='async(page)=>{await page.waitForFunction(()=>!!window.review);await page.evaluate(()=>review.load("m5stack-chain-env-u234"));const out=[];for(const row of '+json.dumps(rows)+'){const data=await page.evaluate(async row=>({render:review.show(row),signature:await review.signature(),rays:review.causalSamples(),corners:[[-3.2,9.75,15.8],[3.8,9.75,15.8],[3.8,7.55,15.8],[-3.2,7.55,15.8]].map(p=>review.project(p))}),row);await page.locator("#mount > canvas").screenshot({path:'+json.dumps(str(OUT))+'+"/u234-"+row.name+".png"});out.push({...row,...data});}return out;}'
 run(code,'causal');print('captured',len(rows))
