#!/usr/bin/env python3
"""Reconstruct the historical factor0 factory dependency into a distinct output."""
import argparse,hashlib,pathlib
p=argparse.ArgumentParser();p.add_argument('--before',required=True);p.add_argument('--output',required=True);a=p.parse_args();src=pathlib.Path(a.before);out=pathlib.Path(a.output)
if src.resolve()==out.resolve():raise SystemExit('output must differ from historical input')
b=src.read_bytes();h=lambda x:hashlib.sha256(x).hexdigest()
if h(b)!='e42426b5978a6b9d21cd0c91b8f1af7ea56b5914df656b72ff659b244d637036':raise SystemExit('historical factory drift')
old=b'alphaTest:decal?.5:0,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4'
if b.count(old)!=1:raise SystemExit('literal count drift')
after=b.replace(old,old.replace(b'Factor:-2',b'Factor:0'))
if h(after)!='8cc5032e5bd4e944224d02768e3ec024a4a322ad63d4ee315ee5c3a578babe8b':raise SystemExit('historical after hash mismatch')
out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(after);print(h(after))
