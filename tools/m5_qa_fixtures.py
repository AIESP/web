"""Read fixed historical QA bytes without Git history or network access."""
import base64
import gzip
import hashlib
import json
from pathlib import Path, PurePosixPath
import re

ROOT = Path(__file__).resolve().parents[1]
BUNDLE = 'docs/platform/evidence/m5-accessory-batch38/portable-qa-fixtures.json.gz'
BUNDLE_SHA256 = 'cb61377270bfc8759ff6245eca732b67867d3dee2c245601931852ffd8425cb8'


def relative_path(value):
    if not isinstance(value, str) or not value or '\\' in value:
        raise ValueError('Invalid QA fixture relative path')
    path = PurePosixPath(value)
    if path.is_absolute() or any(p in ('.', '..') for p in value.split('/')) or str(path) != value:
        raise ValueError('Invalid QA fixture relative path')
    return value


class FixtureStore:
    def __init__(self, root=ROOT):
        self.root = Path(root).resolve()
        raw = (self.root / BUNDLE).read_bytes()
        if hashlib.sha256(raw).hexdigest() != BUNDLE_SHA256:
            raise ValueError('Historical QA fixture bundle SHA-256 mismatch')
        document = json.loads(gzip.decompress(raw))
        if document.get('schemaVersion') != '1' or not isinstance(document.get('entries'), dict):
            raise ValueError('Invalid historical QA fixture bundle')
        self.entries = document['entries']

    def blob(self, commit, path):
        relative_path(path)
        if not isinstance(commit, str) or not re.fullmatch('[0-9a-f]{40}', commit):
            raise ValueError('Invalid QA fixture provenance commit')
        key = commit + ':' + path
        if key not in self.entries:
            raise ValueError('Historical QA bytes were not retained for ' + key)
        row = self.entries[key]
        if row.get('commit') != commit or row.get('path') != path:
            raise ValueError('Historical QA fixture identity mismatch')
        if ('retainedPath' in row) == ('base64' in row):
            raise ValueError('Historical QA fixture requires exactly one byte source')
        if 'retainedPath' in row:
            file = (self.root / relative_path(row['retainedPath'])).resolve()
            if not file.is_relative_to(self.root):
                raise ValueError('Historical QA fixture escapes source root')
            data = file.read_bytes()
        else:
            data = base64.b64decode(row['base64'], validate=True)
        if len(data) != row['bytes'] or hashlib.sha256(data).hexdigest() != row['sha256']:
            raise ValueError('Historical QA fixture byte/SHA-256 mismatch: ' + key)
        return data


_store = None


def historical_blob(commit, path):
    global _store
    if _store is None:
        _store = FixtureStore()
    return _store.blob(commit, path)
