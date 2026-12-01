#!/usr/bin/env python3
"""Exact A152-US915 hosttexts/protocol inventory; no radio/hostbinaryexecution."""
import pathlib,importlib.util,json,hashlib,argparse
ap=argparse.ArgumentParser();ap.add_argument('--cache',type=pathlib.Path,required=True);args=ap.parse_args();R=pathlib.Path(__file__).resolve().parents[1];D=args.cache;spec=importlib.util.spec_from_file_location('acq',R/'tools/accessory-batch49/acquire-official-sources.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);repo='m5stack/M5-LoRaWAN-RAK';commit='c7816a725a93ac6ac25ee08456ae39348b7c587c';receipt=m.fetch(f'https://api.github.com/repos/{repo}/git/trees/{commit}?recursive=1',D/'host-tree.json','host-library-tree','host-source-tree','Pinned exactdocumented RAK hostlibrary',attempts=1);assert receipt['status']=='fetched';tree=json.loads((D/'host-tree.json').read_text());assert tree['truncated']is False;retained=[];inventory=[]
for row in tree['tree']:
 path=row['path']
 if row['type']!='blob':continue
 if pathlib.Path(path).suffix.lower()in['.bin','.hex','.elf','.uf2','.exe']:inventory.append(row);continue
 if not(path.startswith(('src/','examples/'))or path in['README.md','LICENSE']):continue
 if pathlib.Path(path).suffix.lower()not in['.h','.hpp','.cpp','.ino','.md']and path!='LICENSE':continue
 assert row['size']<80000,(path,'Avoidencodedpayloads');p=D/'host-text'/path;r=m.fetch(f'https://raw.githubusercontent.com/{repo}/{commit}/'+path,p,'host-code','host-source','Pinned documented RAK '+path,attempts=1);assert r['status']=='fetched';b=p.read_bytes();assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==row['sha'];retained.append(dict(path=path,gitBlob=row['sha'],acquisition=r))
releaseReceipt=m.fetch(f'https://api.github.com/repos/{repo}/releases?per_page=100',D/'host-releases.json','host-release-inventory','host-release-inventory','Documented RAK library releases',attempts=1);releases=[]
if releaseReceipt['status']=='fetched':
 for row in json.loads((D/'host-releases.json').read_text()):releases.append(dict(tag=row['tag_name'],publishedAt=row.get('published_at'),assets=[dict(name=a['name'],bytes=a['size'],mediaType=a['content_type'],url=a['browser_download_url'],status='linked-not-fetched')for a in row['assets']]))
attempts=[]
for id,u in[('arduino-guide','https://docs.m5stack.com/en/arduino/projects/atom_dtu/atom_dtu_lorawan_x'),('uiflow2','https://uiflow-micropython.readthedocs.io/en/latest/base/dtu_lorawan_rui3.html')]:
 r=m.fetch(u,D/(id+'.html'),id,'software-reference',id,attempts=1)
 if r['status']=='failed':r.update(attemptedAt=m.utc(),error=json.loads((D/(id+'.html.failure.json')).read_text())['attempts'][-1]['error'])
 attempts.append(r)
protocol=m.fetch('https://m5stack.oss-cn-shenzhen.aliyuncs.com/resource/docs/products/unit/Unit%20LoRaWAN-CN470/AT%20command%20manual.pdf',D/'protocol-manual.pdf','at-command-manual','protocol-reference','ExactA152-US915 articlelinked RAK ATmanual, sharedCN470path',attempts=1);assert protocol['status']=='fetched'
m.put(D/'host-survey.json',dict(repository='https://github.com/'+repo,commit=commit,completeTreeEntries=len(tree['tree']),treeAcquisition=receipt,retainedText=retained,binaryInventory=inventory,releaseAcquisition=releaseReceipt,releases=releases,softwareAttempts=attempts,protocolAcquisition=protocol,scope='ExactUS915articlelinkedhostlibrary+sharedRAKprotocolmanual, not exactmanufacturedradiofactoryimage. STM32WLE5/RAK3172 radioperipheralfirmware andAtomhostESP32firmware separate; no binaries/encodedfirmwarearrays/credentialpayloads mirrored orexecuted.'))
