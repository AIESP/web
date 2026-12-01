#!/usr/bin/env python3
"""Actual vendor component check; preserve the article's mislabeled datasheet."""
import argparse,pathlib,importlib.util,json
p=argparse.ArgumentParser();p.add_argument('--cache',type=pathlib.Path,required=True);args=p.parse_args();R=pathlib.Path(__file__).resolve().parents[1];spec=importlib.util.spec_from_file_location('acq',R/'tools/accessory-batch49/acquire-official-sources.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);args.cache.mkdir(parents=True,exist_ok=True)
url='https://www.monolithicpower.com/en/documentview/productdocument/index/version/2/document_type/Datasheet/lang/en/sku/MP1584EN-LF-Z/document_id/204/'
r=m.fetch(url,args.cache/'actual-mps-mp1584.pdf','mps-mp1584','component-datasheet','ActualMP1584EN vendor document, distinctfromM5linkedSCT2430file',attempts=1)
m.put(args.cache/'vendor-attempt.json',r);print(json.dumps(dict(id=r['id'],status=r['status'],bytes=r.get('bytes'),sha256=r.get('sha256'))))
