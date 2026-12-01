#!/usr/bin/env python3
"""Offline exact-source knowledge/candidate reproduction; no catalog mutation."""
import argparse,pathlib,json
ROOT=pathlib.Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser();p.add_argument('--knowledge-output',type=pathlib.Path,required=True);p.add_argument('--candidate-output',type=pathlib.Path,required=True);a=p.parse_args();recipe=json.loads((ROOT/'docs/platform/research/c001-c2-source-20261130/knowledge-recipe.json').read_text())
for path,key in [(a.knowledge_output,'knowledge'),(a.candidate_output,'candidate')]:
 path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(recipe[key],ensure_ascii=False,indent=2)+'\n')
