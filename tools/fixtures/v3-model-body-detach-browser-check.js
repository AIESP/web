// Model edits remain confined to the task-owned fixture. No controller or original project is removed.
async page=>{
  const assert=(condition,message)=>{if (!condition) throw new Error(message);};
  await page.waitForFunction(()=>window.mechanicalFixture?.ready);
  return await page.evaluate(()=>{
    const assert=(condition,message)=>{if (!condition) throw new Error(message);};
    const f=window.mechanicalFixture,model=f.project().models[0],beforeProject=JSON.stringify(f.project());
    f.moveBody('chassis',[.45,.2,-.3],[0,Math.sin(.35),0,Math.cos(.35)]);
    f.moveBody('wheel-rf',[.8,.13,-.25],[Math.sin(.2),0,0,Math.cos(.2)]);
    const ids=model.placements.filter(placement=>placement.mount).map(placement=>placement.mount.bodyId);
    const selections=model.placements.filter(placement=>placement.mount).map(placement=>({kind:'imported',modelId:model.id,nodeId:placement.nodeId}));
    const before=selections.map(selection=>({selection,pose:f.models.getAssemblyTransform(selection),bounds:f.models.getBounds(selection)}));
    const planned=structuredClone(f.project());planned.models[0].placements.push({nodeId:'core2-unit',visible:false});
    const prepared=f.models.prepareDetachBodies(ids,{project:planned,controllerId:'chassis'});
    assert(JSON.stringify(f.project())===beforeProject,'Preparing detach mutated the current project');
    assert(prepared.detached.length===ids.length,'Some body-mounted parts were omitted');
    assert(prepared.models[0].placements.find(placement=>placement.nodeId==='core2-unit').visible===false,'Preparing detach discarded a planned electronic visibility change');
    assert(prepared.models[0].placements.every(placement=>!placement.mount),'Simulation bindings remain after preparation');
    f.applyModels(prepared.models);
    const near=(actual,expected,label)=>actual.forEach((value,i)=>assert(Math.abs(value-expected[i])<1e-6,label+' moved'));
    for (const entry of before) {
      const pose=f.models.getAssemblyTransform(entry.selection),bounds=f.models.getBounds(entry.selection);
      near(pose.positionM,entry.pose.positionM,entry.selection.nodeId);
      // q and -q are equivalent; compare both branches.
      const delta=Math.min(...[1,-1].map(sign=>Math.hypot(...pose.rotation.map((value,i)=>value-sign*entry.pose.rotation[i]))));
      assert(delta<1e-6,entry.selection.nodeId+' rotated during detach');near(pose.scale,entry.pose.scale,entry.selection.nodeId+' scale');
      // The chassis may contain the intentionally hidden electronic source node;
      // compare an independent wheel collider's full geometry bounds instead.
      if (entry.selection.nodeId==='wheel-rf') {near(bounds.minM,entry.bounds.minM,'Wheel bounds');near(bounds.maxM,entry.bounds.maxM,'Wheel bounds');}
    }
    const part=f.models.addPrimitive('box'),selection=f.models.getSelection(),modelId=selection.modelId;
    f.models.select({kind:'parametric',modelId});
    const generic=structuredClone(f.project().models);generic.find(model=>model.id===modelId).mount={bodyId:'chassis'};f.applyModels(generic);
    f.moveBody('chassis',[2.5,.2,0],[0,0,0,1]);
    const paramBefore=f.models.getAssemblyTransform({kind:'parametric',modelId});
    const staticParam=f.models.prepareDetachBodies(['chassis'],{controllerId:'chassis'});
    const saved=staticParam.models.find(model=>model.id===modelId);
    assert(Math.abs(saved.positionM[0]-paramBefore.positionM[0])<1e-6 && saved.positionM[0]>2.5 && !saved.mount && !saved.productId,'Travelled generic geometry cannot retain its world position');
    f.applyModels(staticParam.models);near(f.models.getAssemblyTransform({kind:'parametric',modelId}).positionM,paramBefore.positionM,'Parametric assembly');
    const newBound=structuredClone(f.project().models);newBound.find(model=>model.id===modelId).mount={bodyId:'chassis'};f.applyModels(newBound);f.duplicateBodyOwner();
    let code=null;try {f.models.prepareDetachBodies(['chassis'],{controllerId:'chassis'});} catch(error) {code=error.code;}
    assert(code==='MODEL_BODY_OWNER_AMBIGUOUS','Cross-controller body IDs were detached without an owner check');
    assert(f.errors.length===0,'Unexpected browser errors: '+f.errors.join('; '));
    return {checks:8,detached:prepared.detached.length,genericPart:part.id,errors:f.errors};
  });
}
