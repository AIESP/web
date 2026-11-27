#!/usr/bin/env python3
"""One-shot, evidence-bound visual review through Tsingfly's vision chat API.

No key is stored in the manifest/output. Dry-run validates and hashes inputs;
the POST is never retried automatically. Scores are untrusted review proposals.
"""
import argparse, base64, hashlib, json, mimetypes, os, time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen

def sha(data): return hashlib.sha256(data).hexdigest()
def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--base-url', default='https://hub.tsingfly.com')
    parser.add_argument('--model', default='Qwen/Qwen3-VL-32B-Instruct')
    args=parser.parse_args()
    base=args.base_url.rstrip('/').removesuffix('/v1')
    if urlparse(base).scheme!='https' and urlparse(base).hostname not in ('localhost','127.0.0.1'):
        raise ValueError('Use HTTPS for the gateway')
    manifest=json.loads(args.manifest.read_text())
    prompt=manifest['prompt']
    content=[{'type':'text','text':prompt}]; inputs=[]
    for item in manifest['images']:
        path=(args.manifest.parent/item['file']).resolve()
        data=path.read_bytes(); mime=mimetypes.guess_type(path.name)[0]
        if mime not in ('image/png','image/jpeg','image/webp'): raise ValueError('Unsupported image type')
        # Only the public label, never the local absolute path, leaves the machine.
        content.extend([{'type':'text','text':item['label']}, {'type':'image_url','image_url':{'url':f'data:{mime};base64,'+base64.b64encode(data).decode()}}])
        inputs.append({'label':item['label'],'sha256':sha(data),'bytes':len(data),'mimeType':mime})
    payload={'model':args.model,'messages':[{'role':'user','content':content}], 'temperature':0,'max_tokens':6000,'stream':False}
    encoded=json.dumps(payload,ensure_ascii=False).encode()
    receipt={'schemaVersion':1,'status':'dry-run' if args.dry_run else 'submitted','endpoint':base+'/v1/chat/completions','model':args.model,'createdAt':datetime.now(timezone.utc).isoformat(), 'prompt':prompt,'promptSha256':sha(prompt.encode()),'requestSha256':sha(encoded),'inputs':inputs,'assetBindings':manifest.get('assetBindings',[]),'rubricVersion':'appearance-v1','authority':'external-model-proposal','automaticAcceptance':False}
    if args.dry_run:
        write(args.out,receipt); print(json.dumps({'status':'dry-run','images':len(inputs),'requestSha256':receipt['requestSha256']})); return
    key=os.environ.get('TSINGFLY_API_KEY')
    if not key: raise ValueError('TSINGFLY_API_KEY is not set')
    # Preserve an uncertain submission rather than risk a second billed request.
    if args.out.exists(): raise ValueError('Output already exists; inspect it before starting another review')
    write(args.out,receipt); start=time.monotonic()
    request=Request(receipt['endpoint'],data=encoded,headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'},method='POST')
    try:
        with urlopen(request,timeout=300) as response: raw=response.read()
    except Exception as error:
        receipt.update(status='request-failed-or-uncertain',elapsedSeconds=round(time.monotonic()-start,3),errorType=type(error).__name__)
        write(args.out,receipt)
        raise SystemExit('Request failed or uncertain; receipt saved. Do not automatically resubmit.') from None
    result=json.loads(raw); answer=result['choices'][0]['message']['content']
    receipt.update(status='completed',elapsedSeconds=round(time.monotonic()-start,3),responseSha256=sha(raw),response=result)
    try: receipt['proposal']=json.loads(answer.strip().removeprefix('```json').removeprefix('```').removesuffix('```').strip())
    except (ValueError,AttributeError): receipt['proposalParseError']=True
    write(args.out,receipt)
    print(json.dumps({'status':receipt['status'],'images':len(inputs),'model':args.model,'elapsedSeconds':receipt['elapsedSeconds'],'structured':not receipt.get('proposalParseError',False)}))

if __name__=='__main__': main()
