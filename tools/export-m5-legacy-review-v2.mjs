// Separate frozen exporter version adds actual production knob-presentation snapshots.
import{readFile}from'node:fs/promises';
let source=await readFile(new URL('./export-accessory-review.mjs',import.meta.url),'utf8');
const a="const {applyShellAppearance}=await import(new URL('shell-appearance.js',platform));";if(source.split(a).length!==2)throw Error('Shared exporter import hook changed');source=source.replace(a,a+"\nconst {applyRgbLedValues}=await import(new URL('rgb-led-view.js',platform));");
const b="      for(const [name,shell]of Object.entries";if(source.split(b).length!==2)throw Error('Shared exporter snapshot hook changed');const extra=String.raw`      const leds=model.group.userData.rgbLedMeshes||[];
      if(leds.length===3){for(let active=0;active<3;active++){applyRgbLedValues(leds,leds.map((_,i)=>i===active?[[255,0,0],[0,255,0],[0,0,255]][active]:[0,0,0]));variants['rgb-'+active]=snapshot();}applyRgbLedValues(leds,[]);}
      if(model.group.userData.potentiometers?.length){
        const positionSource=await readFile(new URL('scene-view.js',platform),'utf8'),positionFunction=positionSource.match(/  function updateAccessoryPositions\(values\) \{[^\n]+\n/)?.[0];
        if(!positionFunction)throw Error('Production knob function changed');
        const container=new THREE.Group();container.add(model.group);model.group.name='accessory:review-knob';
        const apply=new Function('accessoryGroup','draw','let previewOnly=false,accessoryPositions=[];'+positionFunction+'return updateAccessoryPositions;')(container,()=>{});
        for(const value of[0,.5,1]){apply([{accessoryId:'review-knob',value}]);variants['knob-'+String(value).replace('.','-')]=snapshot();}apply([]);
      }
`;source=source.replace(b,extra+b);await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
