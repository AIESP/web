#!/usr/bin/env python3
"""Own-source detail cameras and an unchanged viewer focus-camera CPU proof.

OrdinaryPython: --prepare-focus EXPORT_DIR. Blender: standard renderer CLI plus
--focus-proof PROOF_JSON. No hiddenmeshes/geometry substitution; only cameras.
"""
from pathlib import Path
import hashlib,json,sys
ROOT=Path(__file__).resolve().parents[1]
ID='m5stack-atomic-dtu-lorawan-cn470-a152'
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
if '--prepare-focus'in sys.argv:
 from PIL import Image
 import subprocess
 folder=Path(sys.argv[sys.argv.index('--prepare-focus')+1]);raw=folder/(ID+'.json');doc=json.loads(raw.read_text());imagePath=ROOT/'web/platform/assets'/ID/'project-unknown-back.png';im=Image.open(imagePath).convert('RGBA');samples=[]
 subprocess.run([sys.executable,str(ROOT/'tools/render-accessory-review.py'),'--prepare',str(folder)],check=True)
 frozen={x['file']:x['sha256']for x in doc['assets']};prepared=[]
 for t in doc['textures']:
  assert 'sourceFile'in t,'Source045CN470 usesretainedPNG/WebP, no fontsubstitute'
  src=Path(t['sourceFile']);png=folder/'textures'/(t['id']+'.png');assert digest(src)==frozen[src.name]
  original=Image.open(src).convert('RGBA');converted=Image.open(png).convert('RGBA');assert original.size==converted.size and original.tobytes()==converted.tobytes(),'Preparedtexturepixelschanged'
  prepared.append({'sourceFile':str(src),'sourceSha256':digest(src),'preparedFile':str(png.relative_to(folder)),'preparedSha256':digest(png),'sizePx':list(original.size),'decodedRGBASha256':hashlib.sha256(original.tobytes()).hexdigest()})
 (folder/'prepared-textures.json').write_text(json.dumps({'id':ID,'modelSha256':doc['modelSha256'],'sourceSceneSha256':digest(raw),'textures':prepared},indent=2)+'\n')
 for y in range(2,im.height,4):
  for x in range(2,im.width,4):
   r,g,b,a=im.getpixel((x,y))
   if a>=128:samples.append({'pixel':[x,y],'rgba':[r,g,b,a],'uv':[(x+.5)/im.width,1-(y+.5)/im.height]})
 assert len(samples)>100
 result={'id':ID,'modelSha256':doc['modelSha256'],'imageFile':'project-unknown-back.png','imageSha256':digest(imagePath),'sizePx':list(im.size),'method':'Every4pixel deterministicgridoffset2 with originalretainedRGBAalpha>=128; texelcentres. UVy=1-imageY for actualTextureLoader.flipY=true. Projectbitmapglyphs, no browserfont substitute.','samples':samples}
 (folder/'focus-alpha-samples.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'id':ID,'sampleCount':len(samples),'imageSha256':result['imageSha256']}));raise SystemExit(0)

assert '--focus-proof'in sys.argv
at=sys.argv.index('--focus-proof');proofPath=Path(sys.argv[at+1]);del sys.argv[at:at+2]
# Refuse a missing/stale preparedtexture before any rendering. SourceHTTP and
# decodedpreparedpixel identities stay distinct and can be independentlychecked.
inputDir=Path(sys.argv[sys.argv.index('--input')+1]);preflight=json.loads((inputDir/'prepared-textures.json').read_text());assert digest(inputDir/(ID+'.json'))==preflight['sourceSceneSha256']
for t in preflight['textures']:
 assert Path(t['sourceFile']).is_file()and digest(t['sourceFile'])==t['sourceSha256'],'Missing/changedsource texture'
 assert (inputDir/t['preparedFile']).is_file()and digest(inputDir/t['preparedFile'])==t['preparedSha256'],'Missing/staleprepared texture'
original=ROOT/'tools/render-accessory-review.py'
assert digest(original)=='5d41ce702db305c5d42b02a47598f2945531d3df80b5c87dab822bf38d09c279'
source=original.read_text();needle='    if args.views:\n';assert source.count(needle)==1
source=source.replace(needle,"""    views += [(f'module-{v}-{side}',v,(0,0,1 if side=='front' else -1)) for v in ['original','gold','purple-clear','expanded'] for side in ['front','back']]
    views += [('port-plus-y','original',(0,1,.03)),('port-minus-y','original',(0,-1,.03)),('rear-oblique-detail','original',(.65,.9,-.85)),('side-paper-detail','original',(-1,0,0))]
"""+needle)
needle='        point_camera(camera,review_center,direction)\n';assert source.count(needle)==1
source=source.replace(needle,"""        if view.startswith('module-') or view=='rear-oblique-detail':
            coords = [obj.matrix_world@Vector(corner) for obj in objects.values() if not obj.hide_render and not obj.name.startswith('antenna-') for corner in obj.bound_box]
            low=Vector([min(v[i] for v in coords) for i in range(3)]);high=Vector([max(v[i] for v in coords) for i in range(3)])
            review_center=(low+high)/2;camera_data.ortho_scale=max(high-low)*1.25
        elif view in ['port-plus-y','port-minus-y']:
            review_center=Vector((0,.030,.023) if view=='port-plus-y' else (0,-.029,.012));camera_data.ortho_scale=.033
        elif view=='side-paper-detail':
            review_center=Vector((-.012015,.008,.0125));camera_data.ortho_scale=.033
"""+needle)
env={'__name__':'__main__','__file__':str(original)};exec(compile(source,str(original),'exec'),env)
# The last scene retains every actual loader mesh. Set exactly the matrices
# exported from the same fullypresent Three scene and actual focuscamera.
import bpy,math
from mathutils import Matrix
args=env['args'];data=env['data'];objects=env['objects'];make_material=env['make_material'];camera=env['camera'];camera_data=env['camera_data'];scene=env['scene']
assert data['id']==ID
proof=json.loads(proofPath.read_text());assert proof['modelSha256']==data['modelSha256']
state=next(s for s in proof['unknownLocalBackViewByInspection']if s['progress']==1);assert state['cameraOutsideShellBounds']is True and state['targetIsFirst']is True
assert len(state['meshWorldMatrices'])==len(objects)==len(data['variants']['original'])
names=[]
for record,materialRecord in zip(state['meshWorldMatrices'],data['variants']['original']):
 assert record['id']==materialRecord['id'] and record['name']==materialRecord['name']
 obj=objects[record['id']];matrix=record['matrixWorld'];M=Matrix([matrix[i::4]for i in range(4)])
 for i in range(3):M[i][3]*=.001
 obj.matrix_world=M;obj.hide_render=not record['visible'] or materialRecord['material']['opacity']==0;obj.data.materials.clear();obj.data.materials.append(make_material(materialRecord['material'],record['name']+'-viewerfocus'));names.append(record['name'])
assert not any(obj.hide_render for obj in objects.values()),'This focusproof requires wholeloader meshscene, no hiding'
c=state['camera'];view=c['view'];assert abs(view['offsetX'])<1e-9 and abs(view['offsetY'])<1e-9 and abs(view['width']-view['fullWidth'])<1e-9 and abs(view['height']-view['fullHeight'])<1e-9,'Unexpectedoffcentre frustum: implement exactintrinsics instead of approximating'
camera_data.type='PERSP';camera_data.sensor_fit='VERTICAL';camera_data.sensor_height=36;camera_data.lens=36/(2*math.tan(math.radians(c['fov'])/2));camera_data.shift_x=camera_data.shift_y=0;camera_data.clip_start=c['near']*.001;camera_data.clip_end=c['far']*.001
M=Matrix([c['matrixWorld'][i::4]for i in range(4)])
for i in range(3):M[i][3]*=.001
camera.matrix_world=M;scene.render.resolution_x=800;scene.render.resolution_y=450;scene.render.resolution_percentage=100
assert abs(c['aspect']-800/450)<1e-12
path=args.output/(ID+'-viewer-focus-unknown-expanded.png');scene.render.filepath=str(path);bpy.ops.render.render(write_still=True)
record={'id':ID,'modelSha256':data['modelSha256'],'sourceSceneSha256':digest(args.input/(ID+'.json')),'proofSha256':digest(proofPath),'image':{'file':path.name,'bytes':path.stat().st_size,'sha256':digest(path)},'method':f'Exactactual frameAssembly targetcamera32deg/800x450 with fullypresentexpanded{len(objects)}meshThree orbitbackscene matrices. Millimetres convertedtometers only; no hiddenobjects/nearplane invention. BlenderCyclesCPU, not browserGPU.','camera':c,'meshNames':names,'blenderVersion':bpy.app.version_string}
(args.output/'viewer-focus-render-receipt.json').write_text(json.dumps(record,indent=2)+'\n')
