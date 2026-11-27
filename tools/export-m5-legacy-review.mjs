// Keep the actual shared exporter geometry/material path; add explicit existing RGB presentation states.
import{readFile}from'node:fs/promises';
let source=await readFile(new URL('./export-accessory-review.mjs',import.meta.url),'utf8');
const a="const {applyShellAppearance}=await import(new URL('shell-appearance.js',platform));",b=a+"\nconst {applyRgbLedValues}=await import(new URL('rgb-led-view.js',platform));";if(source.split(a).length!==2)throw Error('Shared exporter hook changed');source=source.replace(a,b);
const c="const assembled=snapshot(),bounds=new THREE.Box3().setFromObject(model.group),variants={original:assembled};",d=c+"\n      const leds=model.group.userData.rgbLedMeshes||[];if(leds.length===3){for(let active=0;active<3;active++){applyRgbLedValues(leds,leds.map((_,i)=>i===active?[[255,0,0],[0,255,0],[0,0,255]][active]:[0,0,0]));variants['rgb-'+active]=snapshot();}applyRgbLedValues(leds,[]);}";if(source.split(c).length!==2)throw Error('Shared exporter RGB hook changed');source=source.replace(c,d);
await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
