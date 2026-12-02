#!/usr/bin/env python3
from capture import run,OUT
import json
views=[{'name':'front','pos':[0,0,100]},{'name':'rear','pos':[0,0,-100]},{'name':'oblique','pos':[-35,-45,100]},{'name':'grazing','pos':[0,100,16.5]}]
rows=[{**v,'name':v['name']+'-'+str(j)+'-'+m.replace(':','_'),'jitter':j,'mode':m}for v in views for j in [0,-.0005,.0005]for m in ['baseline','target:-8','shell:-16','all:-16']]
run('async(page)=>{await page.reload();await page.waitForFunction(()=>!!window.review);await page.evaluate(()=>review.load("m5stack-chain-env-u234"));const out=[];for(const row of '+json.dumps(rows)+'){const data=await page.evaluate(row=>({render:review.show(row)}),row);await page.locator("#mount > canvas").screenshot({path:'+json.dumps(str(OUT))+'+"/u234-matrix-"+row.name+".png"});out.push({...row,...data});}return out;}','u234-matrix')
print('u234',len(rows),flush=True)
ids=['lilygo-t-display-s3-amoled-plus','lilygo-ttgo-t-display','lilygo-t-display-bar','lilygo-t-display-s3-long','m5stack-k151','m5stack-u202','espressif-esp-mosaico','m5stack-chain-buzzer-u224']
# Relative full-model cameras from fixed source bbox; no per-SKU correction or source pose changes.
code='''async(page)=>{const out=[];for(const id of IDS){await page.evaluate(id=>review.load(id),id);const b=await page.evaluate(async()=>{const T=await import('/web/platform/vendor/three.module.min.js');const box=new T.Box3().setFromObject(review.model.group);return{center:box.getCenter(new T.Vector3()).toArray(),size:box.getSize(new T.Vector3()).toArray(),signature:await review.signature()};});const span=Math.max(...b.size)*1.5;for(const v of VIEWS){const target=b.center,pos=v.pos.map((x,i)=>x*span/42+target[i]);for(const mode of ['baseline','shell:-16']){const row={id,view:v.name,mode,target,pos,span};const data=await page.evaluate(row=>({render:review.show(row)}),row);await page.locator('#mount > canvas').screenshot({path:OUT+'/'+id+'-'+v.name+'-'+mode.replace(':','_')+'.png'});out.push({...row,...data,signature:b.signature});}}}return out;}'''.replace('IDS',json.dumps(ids)).replace('VIEWS',json.dumps(views)).replace('OUT',json.dumps(str(OUT)))
run(code,'bounded-direct');print('bounded',len(ids)*8)
