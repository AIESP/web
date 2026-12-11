// Embedded through Function#toString. Keep this runtime self-contained; no imports or project APIs.
export function projectManualRuntime(decodeArray){
  'use strict';
  const dataElement=document.getElementById('manual-data');
  let data;
  try{data=JSON.parse(dataElement.textContent);dataElement.textContent='';}catch{return;}
  const tr=(zh,en)=>data.english?en:zh;
  const byId=id=>document.getElementById(id);
  const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const status=message=>{byId('model-status').textContent=message;};
  byId('theme-button').addEventListener('click',()=>{
    const root=document.documentElement;
    const dark=root.dataset.theme?root.dataset.theme==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme=dark?'light':'dark';
    window.dispatchEvent(new Event('manual-theme-change'));
  });
  byId('print-button').addEventListener('click',()=>window.print());
  let printDetails=[];
  window.addEventListener('beforeprint',()=>{printDetails=[...document.querySelectorAll('details')].map(element=>[element,element.open]);for(const [element]of printDetails)element.open=true;});
  window.addEventListener('afterprint',()=>{for(const [element,open]of printDetails)element.open=open;printDetails=[];});
  const search=byId('manual-search');
  search.addEventListener('input',()=>{
    const terms=search.value.toLocaleLowerCase().trim().split(/\s+/u).filter(Boolean);
    const rows=[...document.querySelectorAll('[data-search]')];let visible=0;
    for(const row of rows){const matches=terms.every(term=>row.dataset.search.toLocaleLowerCase().includes(term));row.hidden=!matches;if(matches)visible++;}
    byId('search-status').textContent=terms.length?visible+' / '+rows.length+' '+tr('项匹配','matches'):'';
  });
  for(const button of document.querySelectorAll('[data-copy-source]'))button.addEventListener('click',async()=>{
    const source=byId(button.dataset.copySource)?.textContent??'';
    const output=button.parentElement.querySelector('[role=status]');
    try{
      if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(source);
      else{
        const input=document.createElement('textarea');input.value=source;input.style.cssText='position:fixed;left:-10000px;top:0';document.body.append(input);input.select();
        const copied=document.execCommand('copy');input.remove();if(!copied)throw Error('copy');
      }
      output.textContent=tr('已复制','Copied');
    }catch{output.textContent=tr('请选中下方源码后复制。','Select the source below and copy it.');}
  });
  const nav=[...document.querySelectorAll('.manual-nav nav a')];
  if(typeof IntersectionObserver==='function'){
    const observer=new IntersectionObserver(entries=>{
      const visible=entries.filter(entry=>entry.isIntersecting).sort((a,b)=>a.boundingClientRect.top-b.boundingClientRect.top)[0];
      if(visible)for(const link of nav)link.setAttribute('aria-current',String(link.hash==='#'+visible.target.id));
    },{rootMargin:'-12% 0px -62% 0px'});
    for(const section of document.querySelectorAll('main>section'))observer.observe(section);
  }
  const partButtons=[...document.querySelectorAll('[data-select-part]')];
  if(!data.visual.scene||!data.threeModule){for(const button of partButtons)button.disabled=true;return;}
  void (async()=>{
    const viewport=byId('model-viewport'),fallback=byId('model-fallback');
    let renderer,scene,model,frame=null,disposed=false,resizeObserver;
    const events=new AbortController(),eventOptions={signal:events.signal};
    const materials=new Map(),explodeParts=[];
    try{
      const THREE=await import(data.threeModule);
      data.threeModule=null;
      let decodedBytes=0;
      for(const geometry of data.visual.scene.geometries||[]){
        for(const attribute of Object.values(geometry.data?.attributes||{}))if(Object.hasOwn(attribute,'arrayBase64')){
          attribute.array=decodeArray(attribute,{maxBytes:48*1024*1024-decodedBytes});decodedBytes+=attribute.array.byteLength;delete attribute.arrayBase64;delete attribute.count;
        }
        const index=geometry.data?.index;
        if(index&&Object.hasOwn(index,'arrayBase64')){index.array=decodeArray(index,{index:true,maxBytes:48*1024*1024-decodedBytes});decodedBytes+=index.array.byteLength;delete index.arrayBase64;delete index.count;}
      }
      model=await new THREE.ObjectLoader().parseAsync(data.visual.scene);
      data.visual.scene=null;
      renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;
      const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('aria-label',tr('三维项目模型；拖动环绕，右键平移，滚轮缩放，Home恢复正面','3D project model; drag to orbit, right-drag to pan, scroll to zoom, Home to front'));
      viewport.append(canvas);if(fallback)fallback.hidden=true;
      scene=new THREE.Scene();scene.add(model);
      scene.add(new THREE.HemisphereLight(0xffffff,0x526b5b,2.2));
      const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(-3,5,4);scene.add(light);
      const fill=new THREE.DirectionalLight(0xe4f3eb,1.4);fill.position.set(3,2,-4);scene.add(fill);
      const camera=new THREE.PerspectiveCamera(34,1,.01,100000);
      const bounds=new THREE.Box3().setFromObject(model);
      if(bounds.isEmpty())throw Error('empty');
      const size=bounds.getSize(new THREE.Vector3()),initialCenter=bounds.getCenter(new THREE.Vector3());
      let diagonal=Math.max(.001,size.length()),target=initialCenter.clone(),distance=diagonal*2,yaw=0,pitch=.12;
      const grid=new THREE.GridHelper(Math.max(size.x,size.z,diagonal*.6)*2.4,20,0x6e947f,0xaac3b4);
      grid.position.copy(initialCenter);grid.position.y=bounds.min.y;
      grid.material.transparent=true;grid.material.opacity=.36;grid.material.depthWrite=false;scene.add(grid);
      const selectionBounds=new THREE.Box3(),outline=new THREE.Box3Helper(selectionBounds,0x12bd85);outline.visible=false;scene.add(outline);
      let selected=null;
      const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2(),partIds=new Set(partButtons.map(button=>button.dataset.selectPart));
      const named=new Map();
      model.updateWorldMatrix(true,true);
      model.traverse(object=>{
        if(object.name&&!named.has(object.name))named.set(object.name,object);
        if(object.isMesh){object.castShadow=false;object.receiveShadow=false;for(const material of [].concat(object.material||[]))if(!materials.has(material))materials.set(material,{transparent:material.transparent,opacity:material.opacity,depthWrite:material.depthWrite});}
      });
      const namedParts=[...named].filter(([name])=>partIds.has(name)).map(([,object])=>object);
      let movable=namedParts;
      if(!movable.length){let root=model;while(root.children.length===1&&root.children[0].children.length)root=root.children[0];movable=root.children.filter(object=>!new THREE.Box3().setFromObject(object).isEmpty());}
      movable.forEach((object,index)=>{
        if(!object.parent)return;
        if(object.matrixAutoUpdate===false){object.matrix.decompose(object.position,object.quaternion,object.scale);object.matrixAutoUpdate=true;}
        const center=new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
        const direction=center.clone().sub(initialCenter);
        if(direction.lengthSq()<diagonal*diagonal*.000001)direction.set(Math.cos(index*2.399),.5+index%3*.3,Math.sin(index*2.399));
        direction.normalize().multiplyScalar(diagonal*.7);
        const localDelta=object.parent.worldToLocal(center.clone().add(direction)).sub(object.parent.worldToLocal(center.clone()));
        explodeParts.push({object,position:object.position.clone(),delta:localDelta});
      });
      function render(){
        frame=null;if(disposed)return;
        if(selected){selectionBounds.setFromObject(selected);outline.visible=!selectionBounds.isEmpty();}else outline.visible=false;
        renderer.render(scene,camera);
      }
      function requestRender(){if(!disposed&&frame===null)frame=requestAnimationFrame(render);}
      function updateCamera(){
        const cos=Math.cos(pitch);camera.position.copy(target).add(new THREE.Vector3(Math.sin(yaw)*cos,Math.sin(pitch),Math.cos(yaw)*cos).multiplyScalar(distance));camera.up.set(0,1,0);camera.lookAt(target);
        const currentBounds=new THREE.Box3().setFromObject(model),currentDiagonal=Math.max(diagonal,currentBounds.getSize(new THREE.Vector3()).length());
        camera.near=Math.max(data.visual.unit==='mm'?.01:.00001,distance-currentDiagonal*1.5>0?(distance-currentDiagonal*1.5)*.2:currentDiagonal*.00005);camera.far=Math.max(camera.near*10,distance+currentDiagonal*4);camera.updateProjectionMatrix();requestRender();
      }
      function fit(front=false){
        const current=new THREE.Box3().setFromObject(model),extent=current.getSize(new THREE.Vector3());target.copy(current.getCenter(new THREE.Vector3()));
        distance=Math.max(extent.y,extent.x/Math.max(.1,camera.aspect),extent.z*.55)/(2*Math.tan(camera.fov*Math.PI/360))/.84+extent.z*.5;
        distance=Math.max(diagonal*.02,distance);if(front){yaw=0;pitch=.12;}updateCamera();
      }
      function resize(){const width=Math.max(1,viewport.clientWidth),height=Math.max(1,viewport.clientHeight);renderer.setSize(width,height);camera.aspect=width/height;updateCamera();}
      function select(object,fromList=false){
        selected=object;
        const selectedId=object?.name||'';
        for(const button of partButtons)button.setAttribute('aria-pressed',String(button.dataset.selectPart===selectedId));
        status(object?tr('已选部件：','Selected part: ')+(object.name||tr('未命名网格','Unnamed mesh')):tr('拖动环绕 · 右键/Shift 平移 · 滚轮缩放 · 点击选择部件','Drag to orbit · Right/Shift drag to pan · Scroll to zoom · Click to select'));
        requestRender();if(fromList)byId('overview').scrollIntoView({behavior:reduced()?'instant':'smooth',block:'start'});
      }
      for(const button of partButtons){const object=named.get(button.dataset.selectPart);button.disabled=!object;if(object)button.addEventListener('click',()=>select(object,true),eventOptions);}
      function pick(x,y){
        const rect=canvas.getBoundingClientRect();pointer.set((x-rect.left)/rect.width*2-1,-(y-rect.top)/rect.height*2+1);raycaster.setFromCamera(pointer,camera);
        const hit=raycaster.intersectObject(model,true).find(intersection=>{let object=intersection.object;while(object){if(!object.visible)return false;object=object.parent;}return true;});
        let object=hit?.object||null;
        for(let parent=object;parent&&parent!==model;parent=parent.parent)if(partIds.has(parent.name)){object=parent;break;}
        select(object);
      }
      const pointers=new Map();let gesture=null,pinchDistance=0;
      const span=()=>{const [a,b]=[...pointers.values()];return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;};
      const pan=(dx,dy)=>{const scale=2*distance*Math.tan(camera.fov*Math.PI/360)/Math.max(1,viewport.clientHeight);target.addScaledVector(new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion),-dx*scale).addScaledVector(new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion),dy*scale);updateCamera();};
      function clearGestures(){gesture=null;pointers.clear();pinchDistance=0;canvas.style.cursor='grab';}
      canvas.style.cursor='grab';
      canvas.addEventListener('pointerdown',event=>{
        if(event.button!==0&&event.button!==2)return;event.preventDefault();canvas.focus({preventScroll:true});canvas.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
        if(pointers.size===2){pinchDistance=span();gesture=null;return;}
        gesture={id:event.pointerId,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,pan:event.button===2||event.shiftKey};canvas.style.cursor='grabbing';
      },eventOptions);
      canvas.addEventListener('pointermove',event=>{
        if(!pointers.has(event.pointerId))return;event.preventDefault();
        const previous=pointers.get(event.pointerId);pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
        if(pointers.size===2){const next=span();if(next>0&&pinchDistance>0){distance=Math.max(diagonal*.005,Math.min(diagonal*1000,distance*pinchDistance/next));pan((event.clientX-previous.x)/2,(event.clientY-previous.y)/2);}pinchDistance=next;updateCamera();return;}
        if(gesture?.id!==event.pointerId)return;
        const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;gesture.x=event.clientX;gesture.y=event.clientY;
        if(gesture.pan)pan(dx,dy);else{yaw-=dx/Math.max(100,viewport.clientHeight)*5;pitch=Math.max(-1.55,Math.min(1.55,pitch+dy/Math.max(100,viewport.clientHeight)*5));updateCamera();}
      },eventOptions);
      const end=event=>{if(!pointers.has(event.pointerId))return;pointers.delete(event.pointerId);if(event.type==='pointerup'&&gesture?.id===event.pointerId&&Math.hypot(event.clientX-gesture.startX,event.clientY-gesture.startY)<4&&!gesture.pan)pick(event.clientX,event.clientY);gesture=null;pinchDistance=span();canvas.style.cursor='grab';};
      for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,end,eventOptions);
      canvas.addEventListener('blur',clearGestures,eventOptions);window.addEventListener('blur',clearGestures,eventOptions);
      canvas.addEventListener('contextmenu',event=>event.preventDefault(),eventOptions);
      canvas.addEventListener('wheel',event=>{event.preventDefault();const unit=event.deltaMode===1?16:event.deltaMode===2?viewport.clientHeight:1;distance=Math.max(diagonal*.005,Math.min(diagonal*1000,distance*Math.exp(Math.max(-1,Math.min(1,event.deltaY*unit*.0015)))));updateCamera();},{...eventOptions,passive:false});
      canvas.addEventListener('keydown',event=>{
        if(event.ctrlKey||event.metaKey||event.altKey)return;
        let changed=true;
        if(event.code==='Home')fit(true);else if(event.code==='KeyF')fit(false);else if(event.key==='+'||event.key==='=')distance*=.8;else if(event.key==='-')distance*=1.25;else if(event.code==='ArrowLeft')yaw+=.12;else if(event.code==='ArrowRight')yaw-=.12;else if(event.code==='ArrowUp')pitch=Math.min(1.55,pitch+.12);else if(event.code==='ArrowDown')pitch=Math.max(-1.55,pitch-.12);else if(event.code==='Escape')select(null);else changed=false;
        if(changed){event.preventDefault();updateCamera();}
      },eventOptions);
      byId('model-reset').addEventListener('click',()=>fit(true),eventOptions);
      byId('model-fit').addEventListener('click',()=>fit(false),eventOptions);
      byId('model-zoom-in').addEventListener('click',()=>{distance=Math.max(diagonal*.005,distance*.8);updateCamera();},eventOptions);
      byId('model-zoom-out').addEventListener('click',()=>{distance=Math.min(diagonal*1000,distance*1.25);updateCamera();},eventOptions);
      byId('model-explode').addEventListener('input',event=>{
        const amount=Number(event.target.value)/100;
        for(const entry of explodeParts)entry.object.position.copy(entry.position).addScaledVector(entry.delta,amount);
        model.updateWorldMatrix(true,true);byId('explode-value').value=Math.round(amount*100)+'%';fit(false);
      },eventOptions);
      byId('model-transparent').addEventListener('change',event=>{
        for(const [material,original]of materials){material.transparent=event.target.checked||original.transparent;material.opacity=event.target.checked?Math.min(original.opacity,.28):original.opacity;material.depthWrite=event.target.checked?false:original.depthWrite;material.needsUpdate=true;}requestRender();
      },eventOptions);
      const theme=()=>{const dark=document.documentElement.dataset.theme?document.documentElement.dataset.theme==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;grid.material.opacity=dark?.2:.36;requestRender();};
      window.addEventListener('manual-theme-change',theme,eventOptions);
      const dispose=()=>{
        if(disposed)return;disposed=true;events.abort();resizeObserver?.disconnect();if(frame!==null)cancelAnimationFrame(frame);
        const disposedGeometry=new Set(),disposedMaterial=new Set(),disposedTextures=new Set();
        scene.traverse(object=>{if(object.geometry&&!disposedGeometry.has(object.geometry)){disposedGeometry.add(object.geometry);object.geometry.dispose();}for(const material of [].concat(object.material||[]))if(!disposedMaterial.has(material)){disposedMaterial.add(material);for(const value of Object.values(material))if(value?.isTexture&&!disposedTextures.has(value)){disposedTextures.add(value);value.dispose();}material.dispose();}});renderer.dispose();
      };
      window.addEventListener('pagehide',dispose,{once:true});
      canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();if(fallback)fallback.hidden=false;canvas.hidden=true;status(tr('三维上下文已释放，显示导出时的模型图。','The 3D context was released; showing the export image.'));},{...eventOptions,once:true});
      resizeObserver=new ResizeObserver(resize);resizeObserver.observe(viewport);resize();fit(true);theme();
      document.documentElement.dataset.manual3d='ready';
      viewport.dataset.meshCount=String(data.visual.meshCount||0);viewport.dataset.vertexCount=String(data.visual.vertexCount||0);
    }catch(error){
      document.documentElement.dataset.manual3d='fallback';renderer?.dispose();if(fallback)fallback.hidden=false;
      byId('model-viewport').querySelector('canvas')?.remove();for(const button of partButtons)button.disabled=true;
      byId('model-explode').disabled=true;byId('model-transparent').disabled=true;
      status(tr('此浏览器无法打开交互三维视图，说明书内容和模型图仍可阅读。','This browser cannot open the interactive 3D view. The manual and model image remain available.'));
    }
  })();
}
