#!/usr/bin/env python3
"""Bounded, alternating native Pocket Tank instruction-prefix comparison.

Both arms must use frozen binaries built with identical settings. No output is
rewritten. A prefix is not the full 30-guest-second inference workload.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import statistics
import subprocess
import time

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--baseline-bin',type=Path,required=True)
parser.add_argument('--candidate-bin',type=Path,required=True)
parser.add_argument('--assets',type=Path,required=True)
parser.add_argument('--output',type=Path,required=True)
parser.add_argument('--manifest',default='pocket-tank.json')
parser.add_argument('--instructions',type=int,default=200_000_000)
parser.add_argument('--cpu',type=int,required=True)
parser.add_argument('--rounds',type=int,default=3)
args=parser.parse_args()
if args.instructions<1_000_000 or args.rounds<1:parser.error('Use at least 1M instructions and one measured pair; one pair is a preliminary check only.')
if args.cpu not in os.sched_getaffinity(0):parser.error('Selected CPU is outside the allowed affinity.')
os.sched_setaffinity(0,{args.cpu})
sha=lambda data:hashlib.sha256(data).hexdigest()
manifest=json.loads((args.assets/args.manifest).read_text())
command=['--boot','rom','--flash-mb',str(manifest['flash_mb']),'--psram-mb',str(manifest['psram_mb']),'--board',manifest['board'],'--max-insns',str(args.instructions),'--no-dump']
inputs={}
for kind,name in manifest['files'].items():
 path=(args.assets/name).resolve();data=path.read_bytes();inputs[kind]={'path':name,'sha256':sha(data),'bytes':len(data)};command+=['--'+kind,str(path)]
for offset,name in manifest.get('flash_at',{}).items():
 path=(args.assets/name).resolve();data=path.read_bytes();inputs['flash_at_'+offset]={'path':name,'sha256':sha(data),'bytes':len(data)};command+=['--flash-at',offset+'='+str(path)]
bins={'baseline':args.baseline_bin,'candidate':args.candidate_bin}
receipt={'schemaVersion':1,'startedAt':datetime.now(timezone.utc).isoformat(timespec='seconds'),'scope':args.manifest+' instruction prefix only; no full-workload throughput or no-regression claim','board':manifest['board'],'rounds':args.rounds,'instructionBudget':args.instructions,'affinity':{'cpu':args.cpu,'count':1,'conditions':'Other model lanes may use complementary CPUs; shared memory, frequency and external load remain uncontrolled'},'inputs':inputs,'command':['{arm}/esp32sim',*[value.replace(str(args.assets.resolve()),'{assets}') for value in command]],'binarySha256':{arm:sha(path.read_bytes()) for arm,path in bins.items()},'harnessSha256':sha(Path(__file__).read_bytes()),'warmups':[],'samples':[]}
stop=re.compile(r'\[emu\] stop: (.*?) — (.*?) insns .*?emulated ([\d.]+)s \((\d+) cycles\); (\d+) exceptions, (\d+) interrupts')
expected=None
save=lambda:args.output.write_text(json.dumps(receipt,indent=2)+'\n')
for round_number in range(args.rounds+1):
 for arm in (['candidate','baseline'] if round_number%2==0 else ['baseline','candidate']):
  if sha(bins[arm].read_bytes())!=receipt['binarySha256'][arm]:raise RuntimeError('Frozen binary changed')
  load=list(os.getloadavg());before=resource.getrusage(resource.RUSAGE_CHILDREN);at=time.perf_counter()
  run=subprocess.run([str(bins[arm]),*command],capture_output=True,timeout=90)
  after=resource.getrusage(resource.RUSAGE_CHILDREN);matches=stop.findall(run.stderr.decode(errors='replace'))
  sample={'round':round_number,'arm':arm,'userSeconds':after.ru_utime-before.ru_utime,'systemSeconds':after.ru_stime-before.ru_stime,'wallSeconds':time.perf_counter()-at,'aggregateLoadBefore':load,'exitCode':run.returncode,'stdoutSha256':sha(run.stdout),'stderrSha256':sha(run.stderr)}
  if len(matches)!=1:raise RuntimeError('Missing unique guest work receipt: '+run.stderr.decode(errors='replace')[-500:])
  reason,insns,seconds,cycles,exceptions,interrupts=matches[0];sample.update(stop=reason,instructions=insns,guestSeconds=seconds,cycles=int(cycles),exceptions=int(exceptions),interrupts=int(interrupts))
  receipt['warmups' if round_number==0 else 'samples'].append(sample);save()
  if run.returncode!=0 or reason!='MaxInsns':raise RuntimeError('Prefix did not stop at its instruction budget')
  work=(reason,insns,seconds,cycles,exceptions,interrupts,sample['stdoutSha256'])
  if expected is None:expected=work
  if work!=expected:raise RuntimeError('Guest work/output differs; invalid timing comparison')
  print(arm,round_number,round(sample['userSeconds'],6),flush=True)
receipt['identicalWorkAndOutput']=True
receipt['medianUserSeconds']={arm:statistics.median(x['userSeconds'] for x in receipt['samples'] if x['arm']==arm) for arm in bins}
receipt['candidatePercentChange']=100*(receipt['medianUserSeconds']['candidate']/receipt['medianUserSeconds']['baseline']-1)
receipt['finishedAt']=datetime.now(timezone.utc).isoformat(timespec='seconds');save();print(receipt['candidatePercentChange'],flush=True)
