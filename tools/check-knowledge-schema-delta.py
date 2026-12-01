#!/usr/bin/env python3
"""Compare knowledge-schema errors with the exact pinned baseline materials."""
import argparse
import json
import subprocess
from pathlib import Path, PurePosixPath

from jsonschema import Draft202012Validator, FormatChecker


def git(root, *args):
    return subprocess.check_output(['git', '-C', str(root), *args])


def blob(root, ref, name):
    return git(root, 'show', ref + ':' + name)


def compare(root, baseline, paths):
    layout = json.loads(blob(root, baseline, 'config/material-workspace.json'))
    modules = {item['id']: item for item in layout['modules']}
    pins = {}
    for item in layout['modules']:
        if item['id'] == 'research-evidence':
            continue
        brand = item['id'].rsplit('-', 1)[0]
        name = 'materials/' + brand
        if brand not in pins:
            row = git(root, 'ls-tree', baseline, '--', name).decode().split()
            if len(row) != 4 or row[:2] != ['160000', 'commit']:
                raise ValueError('Baseline lacks a pinned brand submodule: ' + name)
            pins[brand] = row[2]

    def material_blob(module_id, name):
        brand, section = module_id.rsplit('-', 1)
        return blob(root / 'materials' / brand, pins[brand], section + '/' + name)

    previous = {}
    wanted = set(paths)
    for module_id in modules:
        if module_id == 'research-evidence':
            continue
        manifest = json.loads(material_blob(module_id, 'manifest.json'))
        for entry in manifest['files']:
            name = entry['path']
            if name in wanted and name not in previous:
                storage = entry['storage']
                previous[name] = json.loads(material_blob(storage['module'], storage['path']))
    if set(previous) != wanted:
        raise ValueError('Baseline is missing requested knowledge records')

    schema = json.loads((root / 'web/platform/schemas/knowledge.schema.json').read_bytes())
    validator = Draft202012Validator(schema, format_checker=FormatChecker())

    def errors(record):
        result = [{'path': '/'.join(map(str, error.absolute_path)),
                   'validator': error.validator, 'message': error.message}
                  for error in validator.iter_errors(record)]
        return sorted(result, key=lambda item: (item['path'], item['validator'], item['message']))

    rows = []
    for name in paths:
        before = errors(previous[name])
        after = errors(json.loads((root / name).read_bytes()))
        rows.append({'path': name, 'baselineErrors': before, 'afterErrors': after,
                     'newErrors': [item for item in after if item not in before],
                     'removedErrors': [item for item in before if item not in after]})
    new_count = sum(len(item['newErrors']) for item in rows)
    return {'baselineCoreCommit': git(root, 'rev-parse', baseline).decode().strip(),
            'records': len(rows), 'baselineErrorCount': sum(len(item['baselineErrors']) for item in rows),
            'afterErrorCount': sum(len(item['afterErrors']) for item in rows),
            'newErrorCount': new_count, 'noNewSchemaErrors': new_count == 0,
            'scope': 'Schema-error delta only; retained baseline errors are not declared valid.',
            'rows': rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-root', required=True, type=Path)
    parser.add_argument('--baseline', required=True)
    parser.add_argument('--paths-file', required=True, type=Path,
                        help='JSON array of logical knowledge paths.')
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    paths = json.loads(args.paths_file.read_bytes())
    if (not isinstance(paths, list) or not paths or not all(isinstance(item, str) for item in paths)
            or len(set(paths)) != len(paths)):
        parser.error('paths-file must contain unique knowledge paths')
    for name in paths:
        if (not isinstance(name, str) or not name.startswith('web/platform/knowledge/')
                or not name.endswith('.json') or '..' in PurePosixPath(name).parts
                or '\\' in name or name.endswith('/index.json')):
            parser.error('Invalid logical knowledge path')
    result = compare(args.source_root.resolve(), args.baseline, paths)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({key: value for key, value in result.items() if key != 'rows'}))
    return 0 if result['noNewSchemaErrors'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
