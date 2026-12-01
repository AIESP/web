#!/usr/bin/env python3
"""Freeze own exact Bottom2 inputs/plan. No network, sharedcatalog or CN470 edits."""
from pathlib import Path
import json,hashlib,shutil
ROOT=Path(__file__).resolve().parents[1];ID='m5stack-base-m5go-bottom2-a014-c'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def main():
 source=ROOT/'docs/platform/evidence/m5-accessory-source045-inputs/safe/A014-C';e=ROOT/'docs/platform/evidence/m5-accessory-source045-bottom2';out=ROOT/'web/platform/assets'/ID;out.mkdir(parents=True,exist_ok=True);findings=json.loads((source/'source-findings.json').read_text());sources={};retained=[]
 for phase in ['pages','media','cad','software-discovery','software']:
  for r in json.loads((source/(phase+'-source-journal.json')).read_text())['sources']:
   s={k:v for k,v in r.items()if k in['id','url','status','fetchedAt','attemptedAt','mediaType','bytes','sha256','archiveName','error']};s.update(resolvedUrl=r.get('finalUrl',r['url']),title='A014-C officialsource '+r['id'],kind='product-photograph'if r['id'].startswith('photo-')else'source-reference',notes='OriginalHTTP identity; rawHTML/JSON/SDKbodies acquisition-cache only. HistoricalSPM1423 photos/schematic and currentLMD4737 docrevision distinguished.');sources[s['id']]=s
 for r in findings['retainedSourceInputs']:
  src=source/r['retainedPath'];assert sha(src)==r['retainedSha256'];sid=r['sourceId'];name=('reference-photo-'+sid.split('-')[-1]+src.suffix)if sid.startswith('photo-')else'reference-ambiguous-linked-dimension.jpg'if sid=='doc-image-6'else'reference-schematic.pdf';shutil.copyfile(src,out/name);retained.append({'file':name,'sha256':sha(out/name),'sourceId':sid})
 for src,name in [(source/'source-findings.json','source-findings.json'),(e/'geometry-source-notes.json','geometry-source-notes.json'),(e/'mbus-source-measurements.json','mbus-source-measurements.json')]:shutil.copyfile(src,out/name);retained.append({'file':name,'sha256':sha(out/name),'kind':'structuredsourcefacts/measurements'})
 limitations=[
 'Partial source-stock visual: sourcephotos/poster/schematic show oldSPM1423board; currentofficialdoc records2025-09-01change toLMD4737. Actualcurrent/userPCB layout/revision unknown; no newmicappearance invented.',
 'Core2-only base, not Bottom3/CoreS3. No exactA014-C CAD accepted. ModelSize link livesunderM5GO3Bottom and remainsambiguous; no A014-D CAD or global20.3 MBuscenter copied.',
 'Ownphoto30maleMBuscontact axes estimated17.7/20.2mm fromcasecenter, combined18.95; at least±0.6mmposition/±0.25mmrowspacing uncertainty and referenceZparallax unresolved. No physicalpin1/matingdepth/fit or enabledhost/cableconnection.',
 'Body54x54x15mm is publishednominal.6.6mmcase,PCB/port/headerheights,walls,blindfloor depth andcellwindow allocation are estimates. Only visible500mAhfoil/tape appearance retained; hiddenpouchextents/wires/protection/magnetdimensions not fabricated.',
 'Fouropaqueblackmagnetregions are not emptyholes. Fourrearcorneropenings are distinct fromfrontscrewheads;10otherrear tube/recess floors remain boundedunknown/blind estimates, never arbitraryfullthroughbores.',
 'GroveB is Core2ADC36/DAC26; GroveC UART13RX/14TX. PogoI2C21/22 sharesMPU6886 and3.3Vpullups, but VINchargeinput is not MBus5Vautomaticparallelrouting. Qwiiccompatibility/physicalpinorder/powerbudget unknown.',
 'LED5perleft/right sourcefeature retained; exactphysicalchainorder uncalibrated. No new RGB/PDM/IMU/charging/ADC/UART guestbehavior, thermal/magnetic or physicalassembly verification.'
 ]
 plan={'id':ID,'sku':'A014-C','title':'Base M5GO Bottom2 for Core2','dimensions':[54,54,15],'officialDimensions':[54,54,15],'dimensionsSourceId':'official-docs','front':3,'back':4,'nativeComponentCount':0,'nativeInstalled':[],'cad':'NoacceptedexactA014-C CAD; ownsource-stockphotos/specification only.','officialHardwareCommit':'98f478a296bf1cd28f1adf86e13a711c9ebe02fa','retainedSources':retained,'sources':list(sources.values()),'limitations':limitations,'generator':'tools/rebuild-expansion-source045-bottom2.py','frozenInputs':'AllretainedSources hashedlocal; no privatecache/network required.','measuredPlan':json.loads((e/'geometry-source-notes.json').read_text()),'modelCompleteness':{'status':'partial','fullIncludedProductModeled':False,'sourceRevision':'PublishedoldSPM1423whiteboardappearance; currentLMD4737layout unknown','unmodeledIncludedFunctionalComponents':[],'unmodeledHiddenComponents':['Fullpouchshape/wiring/protection','PCBoppositeface/stackup/componentheights','Magnetbulk/hiddenfasteners/clipgeometry'],'unmodeledVisibleFeatures':['Tinyrear embossedmarkings andfineLEDinternalstructure have no calibratedgeometry'],'excludedConsumables':['2M3x16screws/2M3x18screws not independentaccessorymodels; sourcevisibleinstalledheads may be represented without hiddenlength claims']}}
 write(out/'model-plan.json',plan);print(json.dumps({'id':ID,'planSha256':sha(out/'model-plan.json'),'retainedInputs':len(retained),'modelGenerated':False}))
if __name__=='__main__':main()
