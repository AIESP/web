#!/usr/bin/env python3
"""Check accepted049 public bytes and lossless KB normalization without Git/network.

Later model changes require an appended proof rather than silently passing this
historical identity record. This command does not perform CPU/GPU or fit checks.
"""
import copy
import gzip
import hashlib
import json
from datetime import datetime
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource
from m5_accessory_knowledge import normalize_knowledge
from accessory_source_archives import validate_source_provenance

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / 'docs/platform/evidence/m5-delivery049-main-integration'
read = lambda p: json.loads(p.read_text())
sha = lambda b: hashlib.sha256(b).hexdigest()
report = read(EVIDENCE / 'producer-identity.json')
schemas = ROOT / 'web/platform/schemas'
registry = Registry().with_resources((p.name, Resource.from_contents(read(p))) for p in schemas.glob('*.schema.json'))
validator = Draft202012Validator(read(schemas / 'knowledge.schema.json'), registry=registry, format_checker=FormatChecker())
count = 0
for row in report['rows']:
    for item in row['files']:
        path = (ROOT / item['file']).resolve()
        assert path.is_relative_to(ROOT.resolve()), 'Unsafe identity path'
        data = path.read_bytes()
        assert len(data) == item['bytes'] and sha(data) == item['sha256'], item['file']
        count += 1
    knowledge = read(ROOT / 'web/platform/knowledge' / (row['id'] + '.json'))
    validator.validate(knowledge)
    if row['knowledgeTimestampNormalization'] is not None:
        original_bytes = gzip.decompress((EVIDENCE / (row['sku'].lower() + '-producer-knowledge.json.gz')).read_bytes())
        identity = next(item for item in row['files'] if item['file'].endswith('/knowledge/' + row['id'] + '.json'))
        assert sha(original_bytes) == identity['producerSha256'], 'Original KB snapshot changed'
        original = json.loads(original_bytes)
        normalized_sources = validate_source_provenance(original['sources'], knowledge['sources'])
        assert normalized_sources == row['knowledgeTimestampNormalization']['count']
        expected = copy.deepcopy(original)
        normalize_knowledge(expected, datetime.fromisoformat(knowledge['updatedAt']))
        assert expected == knowledge, 'Changes exceed the existing receipt/header canonicalization'
print(json.dumps({'files': count, 'knowledgeRecords': len(report['rows']), 'identityAndLosslessKnowledgeNormalization': 'passed', 'privateGitObjectsOrNetworkRequired': False}))
