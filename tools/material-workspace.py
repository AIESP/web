#!/usr/bin/env python3
"""Export and maintain the AIESP core with one material repository per brand.

Export never changes Git history, remotes, submodules or source files. The
explicit refresh-core-lock command only updates the reviewed core receipt.
Materialize legacy paths before using the unchanged static site/model builders.
"""
import argparse
import collections
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
ARCHIVES = ('docs/research/', 'docs/platform/research/', 'docs/platform/evidence/', 'docs/evidence/', 'research/')
BRANDS = {
    'waveshare': {'name': 'Waveshare', 'prefixes': ['waveshare-']},
    'm5stack': {'name': 'M5Stack', 'prefixes': ['m5stack-', 'm5-', 'arduino-nesso']},
    'seeed': {'name': 'Seeed Studio', 'prefixes': ['seeed-']},
    'lilygo': {'name': 'LILYGO', 'prefixes': ['lilygo-']},
    'cloudzao': {'name': 'CloudZao', 'prefixes': ['cloudzao-', 'metalio-']},
    'espressif': {'name': 'Espressif', 'prefixes': ['espressif-']},
}
ASSETS = 'web/platform/assets/'
KNOWLEDGE = 'web/platform/knowledge/'
KNOWLEDGE_INDEX = KNOWLEDGE + 'index.json'
FIRMWARE_PROFILES = ASSETS + 'firmware-profiles/'
LAYOUT = 'config/material-workspace.json'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def safe_path(root, name):
    if not isinstance(name, str) or not name or '\\' in name or '\0' in name:
        raise ValueError('Invalid relative material path')
    parts = PurePosixPath(name)
    if parts.is_absolute() or any(p in ('..', '.') for p in name.split('/')) or '' in name.split('/'):
        raise ValueError('Material path must be relative and cannot escape its root: ' + name)
    result = root.joinpath(*parts.parts)
    current = root
    if root.is_symlink():
        raise ValueError('Refusing symlink root')
    for part in parts.parts:
        current /= part
        if current.is_symlink():
            raise ValueError('Refusing symlink material path: ' + name)
    if not result.resolve().is_relative_to(root.resolve()):
        raise ValueError('Material path escapes its root')
    return result


def copy_bytes(source, destination, mode=0o644):
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open('xb') as output, source.open('rb') as stream:
        shutil.copyfileobj(stream, output, 1024 * 1024)
    destination.chmod(mode)


def tracked_snapshot(root):
    commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
    tree = subprocess.check_output(['git', 'ls-tree', '-r', '-l', '-z', 'HEAD'], cwd=root)
    records = []
    for row in tree.split(b'\0'):
        if not row:
            continue
        header, raw_name = row.split(b'\t', 1)
        mode, kind, oid, size = header.split()
        name = raw_name.decode()
        if kind != b'blob' or mode not in (b'100644', b'100755'):
            raise ValueError('Export needs a regular-file snapshot; unsupported entry: ' + name)
        path = safe_path(root, name)
        data = path.read_bytes()
        algorithm = hashlib.sha1 if len(oid) == 40 else hashlib.sha256
        actual = algorithm(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()
        if actual != oid.decode() or len(data) != int(size):
            raise ValueError('Tracked file differs from HEAD; commit or choose another snapshot: ' + name)
        records.append({'path': name, 'sha256': digest(data), 'bytes': len(data),
                        'mode': 0o755 if mode == b'100755' else 0o644})
    # Untracked and ignored downloads/builds are deliberately not exported.
    return commit, records


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, list):
        for item in value:
            yield from strings(item)
    elif isinstance(value, dict):
        for item in value.values():
            yield from strings(item)


def brand_for(name):
    for slug, brand in BRANDS.items():
        if any(name.lower().startswith(prefix) for prefix in brand['prefixes']):
            return slug
    return None


def asset_reference(value):
    if isinstance(value, str) and re.match(r'^(?:\./)?assets/', value):
        return 'web/platform/' + value.removeprefix('./').split('?')[0].split('#')[0]
    return None


def declared_model_references(value):
    """Only explicit catalog model declarations expand model dependency closure."""
    if isinstance(value, dict):
        for field, key in (('model', 'url'), ('visual', 'modelUrl')):
            declaration = value.get(field)
            reference = asset_reference(declaration.get(key)) if isinstance(declaration, dict) else None
            if reference and PurePosixPath(reference).suffix.lower() == '.json':
                yield reference
        for child in value.values():
            yield from declared_model_references(child)
    elif isinstance(value, list):
        for child in value:
            yield from declared_model_references(child)


def inventory(root, records, read_overrides=None):
    # Incremental imports inspect staged JSON and existing pinned objects without
    # copying or first modifying the assembled compatibility tree.
    read_overrides = read_overrides or {}
    def read(name):
        override = read_overrides.get(name)
        return override if isinstance(override, bytes) else Path(override or safe_path(root, name)).read_bytes()
    paths = {r['path'] for r in records}
    folders = {p.split('/')[3] for p in paths if p.startswith(ASSETS) and not p.startswith(FIRMWARE_PROFILES)}
    owners = collections.defaultdict(list)
    entities = {brand: {'controllers': [], 'accessories': []} for brand in BRANDS}
    name_brands = {v['name']: k for k, v in BRANDS.items()}
    overrides_path = root / 'tools/material-role-overrides.json'
    overrides = json.loads(read('tools/material-role-overrides.json')) if overrides_path.exists() else {'schemaVersion': 1, 'products': {}}
    if overrides.get('schemaVersion') != 1:
        raise ValueError('Unsupported material role overrides')
    product_ids = set()
    board_brands = collections.defaultdict(set)
    visual_variants = []
    live = set()
    for catalog, role in [('products', 'controllers'), ('accessories', 'accessories')]:
        items = json.loads(read(f'web/platform/catalog/{catalog}.json'))['items']
        for item in items:
            identity = item['id']
            if not re.fullmatch(r'[a-z0-9][a-z0-9-]*', identity):
                raise ValueError('Unsafe catalog identity: ' + identity)
            brand = name_brands.get(item.get('manufacturer'))
            if brand is None:
                raise ValueError('Unmapped manufacturer: ' + str(item.get('manufacturer')))
            if catalog == 'products':
                product_ids.add(identity)
                board = (item.get('runtime') or {}).get('board')
                if board:
                    board_brands[board].add(brand)
            override = overrides['products'].get(identity) if catalog == 'products' else None
            roles = override['roles'] if override else [role]
            if not roles or len(roles) != len(set(roles)) or not set(roles).issubset({'controllers', 'accessories'}):
                raise ValueError('Invalid material roles: ' + identity)
            if override:
                if not override.get('basis') or not override.get('references'):
                    raise ValueError('Material role override needs retained evidence: ' + identity)
                for reference in override['references']:
                    if reference not in paths:
                        raise ValueError('Missing material role evidence: ' + reference)
            owned = {identity} if identity in folders else set()
            for value in strings(item):
                reference = asset_reference(value)
                if reference:
                    live.add(reference)
                    if not reference.startswith(FIRMWARE_PROFILES):
                        owned.add(reference.split('/')[3])
            entity = {'id': identity, 'name': item.get('name'), 'sku': item.get('sku'),
                      'catalog': f'web/platform/catalog/{catalog}.json', 'assetFolders': sorted(owned),
                      'knowledgeUrl': item.get('knowledgeUrl'), 'catalogRoles': item.get('catalogRoles'),
                      'materialRoles': roles, 'roleBasis': override or {'basis': 'Existing catalog membership'}}
            # Keep exact-SKU provenance and firmware identity in nested entries as
            # well as in the canonical core catalog. These are not inherited by
            # the parent when an appearance is grouped below it.
            for field in ('pickerVisible', 'visualVariantOf', 'runtime', 'sources', 'model',
                          'firmwareTargetId', 'defaultFirmwareId', 'firmwareReferenceIds'):
                if field in item:
                    entity[field] = item[field]
            if catalog == 'products' and item.get('pickerVisible') is False and item.get('visualVariantOf'):
                if roles != ['controllers']:
                    raise ValueError('Hidden visual variant must retain its controller role: ' + identity)
                visual_variants.append((brand, entity))
            for material_role in roles:
                entities[brand][material_role].append(entity)
                for folder in owned:
                    owners[folder].append({'brand': brand, 'role': material_role, 'id': identity})
    if not set(overrides['products']).issubset(product_ids):
        raise ValueError('Material role override references an absent product')
    variant_ids = {entity['id'] for _, entity in visual_variants}
    for brand, variant in visual_variants:
        parent_id = variant['visualVariantOf']
        parents = [entity for entity in entities[brand]['controllers'] if entity['id'] == parent_id]
        if len(parents) != 1 or parent_id in variant_ids:
            raise ValueError('Hidden visual variant needs a canonical same-brand controller: ' + variant['id'])
        parent = parents[0]
        parent.setdefault('visualVariants', []).append(variant)
        parent['assetFolders'] = sorted(set(parent['assetFolders']) | set(variant['assetFolders']))
        entities[brand]['controllers'].remove(variant)
        for folder in variant['assetFolders']:
            for owner in owners[folder]:
                if owner['brand'] == brand and owner['role'] == 'controllers' and owner['id'] == variant['id']:
                    owner.update(id=parent_id, sourceProductId=variant['id'], variantId=variant['id'])
    for identity, override in overrides['products'].items():
        accessory_id = override.get('accessoryId')
        if accessory_id is None:
            continue
        if override['roles'] != ['accessories'] or not isinstance(accessory_id, str) or not re.fullmatch(r'[a-z0-9][a-z0-9-]*', accessory_id):
            raise ValueError('Accessory alias must name one accessory-only identity: ' + identity)
        matches = [(brand, entity) for brand, roles in entities.items()
                   for entity in roles['accessories'] if entity['id'] == identity]
        if len(matches) != 1:
            raise ValueError('Accessory alias needs one source product: ' + identity)
        brand, internal = matches[0]
        targets = [entity for entity in entities[brand]['accessories']
                   if entity['id'] == accessory_id and entity['catalog'].endswith('/accessories.json')]
        if len(targets) != 1 or accessory_id == identity:
            raise ValueError('Accessory alias needs an existing same-brand accessory: ' + identity)
        target = targets[0]
        if internal.get('sku') and target.get('sku') and internal['sku'].upper() != target['sku'].upper():
            raise ValueError('Accessory alias SKU mismatch: ' + identity)
        target.setdefault('internalFirmwareTargets', []).append(internal)
        target['assetFolders'] = sorted(set(target['assetFolders']) | set(internal['assetFolders']))
        entities[brand]['accessories'].remove(internal)
        for folder in internal['assetFolders']:
            for owner in owners[folder]:
                if owner['brand'] == brand and owner['role'] == 'accessories' and owner['id'] == identity:
                    owner.update(id=accessory_id, sourceProductId=identity)
    folder_brands = {}
    for folder in folders:
        brands = {owner['brand'] for owner in owners[folder]}
        if len(brands) > 1:
            raise ValueError('Cross-brand model needs an explicit common-material policy: ' + folder)
        folder_brands[folder] = next(iter(brands)) if brands else brand_for(folder)
    profile_brands = {}
    for identity in sorted({p.removeprefix(FIRMWARE_PROFILES).split('/')[0]
                            for p in paths if p.startswith(FIRMWARE_PROFILES)}):
        profile_path = FIRMWARE_PROFILES + identity + '/profile.json'
        if profile_path not in paths:
            raise ValueError('Firmware profile needs tracked ownership metadata: ' + profile_path)
        profile = json.loads(read(profile_path))
        if profile.get('schemaVersion') != 1 or profile.get('id') != identity:
            raise ValueError('Invalid firmware profile ownership metadata: ' + profile_path)
        board = profile.get('board')
        if not isinstance(board, str) or not board or len(board_brands.get(board, set())) != 1:
            raise ValueError('Firmware profile needs one unambiguous catalog board brand: ' + identity)
        profile_brands[identity] = next(iter(board_brands[board]))
        # Symbol tables are consumed by the runtime, even without an image/model
        # extension. Do not put them in the optional sources module.
        symbols = profile.get('symbols')
        if isinstance(symbols, dict) and symbols.get('file'):
            if not isinstance(symbols['file'], str):
                raise ValueError('Invalid firmware profile dependency: ' + identity)
            dependency = str(PurePosixPath(profile_path).parent / symbols['file'])
            safe_path(root, dependency)
            if dependency not in paths:
                raise ValueError('Missing tracked firmware profile dependency: ' + dependency)
            live.add(dependency)
    model_paths = {path for path in paths if path.startswith(ASSETS) and path.endswith('/model.json')}
    for path in paths:
        if path.startswith('web/platform/catalog/') and path.endswith('.json'):
            for reference in declared_model_references(json.loads(read(path))):
                safe_path(root, reference)
                if reference not in paths:
                    raise ValueError('Missing tracked catalog model: ' + reference)
                model_paths.add(reference)
    for path in model_paths:
        model = json.loads(read(path))
        parent = PurePosixPath(path).parent
        dependencies = [model.get('binary')]
        dependencies += [part['texture'].get('file') for part in model.get('parts', [])
                         if isinstance(part.get('texture'), dict)]
        dependencies += [part.get('texture') for part in model.get('derivedParts', [])
                         if part.get('kind') in ('label', 'photo-surface')]
        dependencies += [texture.get('file') for texture in model.get('textures', []) if isinstance(texture, dict)]
        for name in filter(None, dependencies):
            dependency = (parent / name).as_posix()
            safe_path(root, dependency)
            if dependency not in paths:
                raise ValueError('Missing tracked model dependency: ' + dependency)
            live.add(dependency)
        for photo in model.get('referencePhotos', []):
            if not isinstance(photo, dict) or not photo.get('file'):
                continue
            dependency = (parent / photo['file']).as_posix()
            shared = dependency not in paths and photo.get('sharedAssetProductId')
            if shared:
                dependency = ASSETS + photo['sharedAssetProductId'] + '/' + photo['file']
            safe_path(root, dependency)
            if dependency not in paths:
                raise ValueError('Missing tracked reference photograph: ' + dependency)
            # Local crops can cite their original photo hash. Only a shared-file
            # fallback uses sourceSha256 as the identity of the bytes loaded here.
            if shared and digest(read(dependency)) != photo.get('sourceSha256'):
                raise ValueError('Shared reference photograph identity mismatch: ' + dependency)
            live.add(dependency)
    # Keep existing review downloads and image galleries working.
    retained = {'m5stack-stopwatch', 'm5stack-papermono', 'm5stack-gps-u032-v11', 'm5stack-mosaico'}
    for path in paths:
        if path.startswith('web/platform/') and re.search(r'(?:model-review|review-lane-\d+)\.js$', path):
            retained.update(re.findall(r'[\'"](m5stack-[a-z0-9-]+)[\'"]', read(path).decode()))
    live.update({ASSETS + 'm5stack-stopwatch/source.stl', ASSETS + 'm5stack-papermono/source.stl'} & paths)
    return {'entities': entities, 'owners': dict(owners), 'folderBrands': folder_brands,
            'profileBrands': profile_brands,
            'live': live, 'reviewImages': retained}


def classify(record, info):
    path = record['path']
    if path.startswith(ARCHIVES):
        return 'research-evidence'
    if path == KNOWLEDGE_INDEX:
        return None
    if path.startswith(KNOWLEDGE):
        brand = brand_for(PurePosixPath(path).stem)
        return brand + '-runtime' if brand else None
    if not path.startswith(ASSETS):
        return None
    folder = path.split('/')[3]
    brand = (info['profileBrands'][path.removeprefix(FIRMWARE_PROFILES).split('/')[0]]
             if path.startswith(FIRMWARE_PROFILES) else info['folderBrands'][folder])
    if brand is None:
        return None
    name = PurePosixPath(path).name
    rights = bool(re.fullmatch(r'(?:licen[cs]e|notice|copying|copyright|rights)(?:[._-].*)?', name, re.I))
    runtime = path in info['live'] or rights or bool(re.search(r'\.(?:json(?:\.gz)?|md|txt|svg)$', name, re.I))
    if folder in info['reviewImages'] and re.search(r'\.(?:png|jpe?g|webp|svg)$', name, re.I):
        runtime = True
    if name == 'model-plan.json':
        runtime = False
    return brand + ('-runtime' if runtime else '-sources')


def module_path(module):
    if module == 'research-evidence':
        return 'archives/research-evidence'
    brand, kind = module.rsplit('-', 1)
    # Old exported snapshots may still contain common modules. New exports keep
    # unbranded shared files in core and never generate these legacy modules.
    if brand not in {*BRANDS, 'common'} or kind not in ('runtime', 'sources'):
        raise ValueError('Unknown material module: ' + module)
    return f'materials/{brand}/{kind}'


def storage_name(record, hashed=False):
    path = record['path']
    if not hashed and path.startswith(ASSETS):
        suffix = path.removeprefix(ASSETS)
        if re.search(r'\.(?:json|md|txt|svg)$', suffix, re.I):
            return 'models/' + suffix
    if not hashed and path.startswith(KNOWLEDGE):
        return 'knowledge/' + path.removeprefix(KNOWLEDGE)
    extension = ''.join(PurePosixPath(path).suffixes[-2:]) if path.endswith('.gz') else PurePosixPath(path).suffix
    return 'objects/' + record['sha256'][:2] + '/' + record['sha256'] + extension.lower()


def module_readme(module):
    if module == 'research-evidence':
        return '# Research and verification archive\n\nOptional internal research/evidence supplied by authorized maintainers or CI at a fixed private revision, not a public Git submodule or Release download. No Git history or local download caches.\nRestore logical paths with `material-workspace.py assemble --profile full`.\n'
    brand, kind = module.rsplit('-', 1)
    return (f'# {BRANDS[brand]["name"]} {kind}\n\n'
            'This module is part of the AIESP brand repository containing both `runtime/` and `sources/`.\n'
            'Controllers and accessories have separate indexes, including empty reserved directories.\n'
            'Hidden mechanical SKUs remain controller `visualVariants`; exact product and firmware IDs are preserved.\n'
            'A programmable accessory can appear in both indexes without copying its model.\n'
            '`manifest.json` maps original paths to SHA-256-pinned local objects. Identical bytes are stored once per brand; '
            'source manifests may refer to the matching runtime module. Original URLs, rights and evidence bytes are preserved.\n'
            'Use the core assembly tool; objects are not executable product plug-ins.\n')


def material_workspace_readme():
    return ('# AIESP material workspace\n\n'
            'The AIESP/web core mounts one pinned Git submodule per brand at `materials/<brand>`. '
            'Each brand repository contains `runtime/` and `sources/`; '
            'the six brands are M5Stack, Waveshare, Seeed, LILYGO, CloudZao and Espressif. '
            'Small unbranded shared files, including `web/platform/knowledge/index.json`, remain in core. '
            '`archives/research-evidence` is an optional internal archive at a pinned private revision, '
            'without a public archive gitlink or Release download lock. '
            'The module IDs and manifest paths in `config/material-workspace.json` remain stable.\n\n'
            'After cloning, run `git submodule update --init --recursive`. '
            'Before serving `web/`, run `python3 tools/material-workspace.py assemble --profile runtime`. '
            'Before rebuilding models or running the complete validation suite, obtain the authorized pinned '
            'internal archive at `archives/research-evidence` and then assemble `--profile full`. '
            'Authorized CI checks it out separately with a read-only deploy key. '
            'The runtime profile does not require the research archive. '
            'Check the result with `python3 tools/material-workspace.py verify --profile full`.\n\n'
            'Core catalogs, emulator implementations, adapters and tests remain in the core. '
            'Brand controller, accessory and shared indexes reference those catalogs; hidden mechanical SKUs '
            'are retained under their parent controller as `visualVariants`, without changing product or firmware IDs.\n\n'
            'After an intentional change to a file already listed in `coreFiles`, run '
            '`python3 tools/material-workspace.py refresh-core-lock` and review its change list and lock diff. '
            'This requires every material module, verifies its original payload, preserves `originalSha256`, '
            'and updates only current core bytes, hashes and modes. It does not accept changed material manifests '
            'or repair damaged objects. Commit the reviewed lock with the core edit; `verify` stays strict.\n\n'
            'Register a new core file explicitly with `refresh-core-lock --add-core <path>` (repeatable). '
            'New entries are marked `addedAfterImport`; they have no imported-source receipt. '
            'Material, archive, generated-output and lock-self paths are rejected.\n\n'
            'See [the repository layout and maintenance workflow](docs/platform/material-repository-layout.md) '
            'for source preservation, submodule updates and export instructions.\n')


def bootstrap_workflow(data):
    text = data.decode()
    lines = text.splitlines(keepends=True)
    output = []
    i = 0
    while i < len(lines):
        line = lines[i]
        match = re.match(r'^(\s*)- uses: actions/checkout@', line)
        if not match:
            output.append(line)
            i += 1
            continue
        indent = match[1]
        block = [line]
        i += 1
        while i < len(lines) and (not lines[i].strip() or len(lines[i]) - len(lines[i].lstrip()) > len(indent)):
            block.append(lines[i])
            i += 1
        if not any(re.match(r'^\s*with:\s*$', value) for value in block):
            block += [indent + '  with:\n', indent + '    submodules: recursive\n']
        elif not any(re.match(r'^\s*submodules:', value) for value in block):
            at = next(n for n, value in enumerate(block) if re.match(r'^\s*with:\s*$', value))
            block.insert(at + 1, indent + '    submodules: recursive\n')
        output.extend(block)
        output += [indent + '- name: Assemble pinned material repositories\n',
                   indent + '  run: python3 tools/material-workspace.py assemble --profile full\n']
    return ''.join(output).encode()


def core_ignore_rules(root, core_records):
    extra = ('\n# Material module payloads and assembled compatibility paths\n/materials/\n/archives/research-evidence/\n'
             '/web/platform/assets/*\n/web/platform/knowledge/*\n' + ''.join('/' + p + '\n' for p in ARCHIVES))
    # A fresh index does not inherit the old repository's already-tracked
    # exceptions (for example the documentation PNG logos).
    ignored = subprocess.run(['git', 'check-ignore', '--no-index', '--stdin', '-z'], cwd=root,
                             input=b'\0'.join(row['path'].encode() for row in core_records) + b'\0',
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if ignored.returncode not in (0, 1):
        raise ValueError('Cannot inspect fresh-index ignore rules')
    exceptions = sorted({name.decode() for name in ignored.stdout.split(b'\0') if name} |
                        {row['path'] for row in core_records if row['path'].startswith((ASSETS, KNOWLEDGE))})
    if exceptions:
        extra += '\n# Preserve explicitly tracked inputs in the new initial index.\n'
        opened = set()
        for name in exceptions:
            # Open only the directories leading to a retained core shared file,
            # while keeping other assembled files in those directories ignored.
            parents = list(reversed(PurePosixPath(name).parents))
            for parent in parents:
                directory = parent.as_posix() + '/'
                if (directory.startswith((ASSETS, KNOWLEDGE)) and directory not in (ASSETS, KNOWLEDGE)
                        and directory not in opened):
                    opened.add(directory)
                    for character in '*?[] ':
                        directory = directory.replace(character, '\\' + character)
                    extra += '!/' + directory + '\n/' + directory + '*\n'
            for character in '*?[] ':
                name = name.replace(character, '\\' + character)
            extra += '!/' + name + '\n'
    return extra.encode(), exceptions


def export_workspace(root, destination):
    if destination.exists():
        raise ValueError('Export destination already exists; choose a new directory')
    if destination.is_relative_to(root / 'web') or destination == root:
        raise ValueError('Export destination cannot overwrite the live project')
    commit, records = tracked_snapshot(root)
    info = inventory(root, records)
    destination.mkdir(parents=True)
    core = destination / 'core'
    core.mkdir()
    modules = {f'{brand}-{kind}': {'schemaVersion': 1, 'id': f'{brand}-{kind}', 'files': []}
               for brand in BRANDS for kind in ('runtime', 'sources')}
    modules['research-evidence'] = {'schemaVersion': 1, 'id': 'research-evidence', 'files': []}
    grouped = collections.defaultdict(list)
    core_records = []
    for record in records:
        module = classify(record, info)
        if module:
            brand = module.rsplit('-', 1)[0] if module != 'research-evidence' else module
            grouped[(brand, record['sha256'])].append((module, record))
        else:
            copy_bytes(root / record['path'], core / record['path'], record['mode'])
            core_records.append(dict(record))
    stored_bytes = collections.Counter()
    for group in grouped.values():
        # Runtime never depends on an optional source checkout.
        group.sort(key=lambda pair: (not pair[0].endswith('-runtime'), pair[1]['path']))
        owner, original = group[0]
        stored = storage_name(original)
        copy_bytes(root / original['path'], core / module_path(owner) / stored)
        stored_bytes[owner] += original['bytes']
        for module, record in group:
            modules[module]['files'].append({**record, 'storage': {'module': owner, 'path': stored}})
    report = {'schemaVersion': 1, 'sourceCommit': commit, 'sourceFiles': len(records),
              'sourceBytes': sum(r['bytes'] for r in records), 'brands': [], 'modules': []}
    for brand, roles in info['entities'].items():
        brand_root = core / 'materials' / brand
        brand_root.mkdir(parents=True, exist_ok=True)
        (brand_root / 'README.md').write_text(
            f'# AIESP {BRANDS[brand]["name"]} materials\n\n'
            'One brand repository contains the `runtime/` and `sources/` modules. '
            'AIESP/web pins this repository at `materials/' + brand + '`. '
            'Keep module IDs and manifests stable; use the core assembly tool to restore logical paths.\n')
        for kind in ('runtime', 'sources'):
            location = core / module_path(brand + '-' + kind)
            for role, entities in roles.items():
                for entity in entities:
                    write_json(location / role / entity['id'] / 'index.json', entity)
                (location / role).mkdir(parents=True, exist_ok=True)
                (location / role / 'README.md').write_text(
                    f'# {BRANDS[brand]["name"]} {role}\n\n'
                    f'{len(entities)} current catalog entries. This directory is reserved even when empty.\n'
                    'Catalog role is preserved; presence here does not establish firmware or physical compatibility.\n')
            shared = {folder: info['owners'].get(folder, []) for folder, owner in sorted(info['folderBrands'].items()) if owner == brand}
            write_json(location / 'shared' / 'model-owners.json', shared)
        report['brands'].append({'id': brand, 'name': BRANDS[brand]['name'],
                                 'controllers': len(roles['controllers']), 'accessories': len(roles['accessories']),
                                 'visualVariants': sum(len(entity.get('visualVariants', [])) for entity in roles['controllers']),
                                 'internalFirmwareTargets': sum(len(entity.get('internalFirmwareTargets', [])) for entity in roles['accessories']),
                                 'assetFolders': sum(owner == brand for owner in info['folderBrands'].values())})
    module_config = []
    for module, manifest in modules.items():
        manifest['files'].sort(key=lambda entry: entry['path'])
        dependencies = sorted({entry['storage']['module'] for entry in manifest['files']} - {module})
        manifest['dependencies'] = dependencies
        location = core / module_path(module)
        location.mkdir(parents=True, exist_ok=True)
        (location / 'README.md').write_text(module_readme(module))
        generated = [location / 'README.md']
        for section in ('controllers', 'accessories', 'shared'):
            if (location / section).exists():
                generated.extend(path for path in (location / section).rglob('*') if path.is_file())
        manifest['metadataFiles'] = [{'path': path.relative_to(location).as_posix(),
                                      'sha256': digest(path.read_bytes()), 'bytes': path.stat().st_size}
                                     for path in sorted(generated)]
        write_json(location / 'manifest.json', manifest)
        module_config.append({'id': module, 'path': module_path(module),
                              'profile': 'runtime' if module.endswith('-runtime') else 'full',
                              'manifestSha256': digest((location / 'manifest.json').read_bytes())})
        report['modules'].append({'id': module, 'logicalFiles': len(manifest['files']),
                                  'logicalBytes': sum(entry['bytes'] for entry in manifest['files']),
                                  'uniquePayloadBytes': stored_bytes[module],
                                  'packageBytes': sum(path.stat().st_size for path in location.rglob('*') if path.is_file()),
                                  'dependencies': dependencies})
    # Only the prospective new core receives bootstrap changes; the input checkout stays untouched.
    overlays = []
    ignore = core / '.gitignore'
    extra, exceptions = core_ignore_rules(root, core_records)
    ignore.write_bytes(ignore.read_bytes() + extra)
    overlays.append('.gitignore')
    for name in ['.github/workflows/ci.yml', '.github/workflows/pages.yml']:
        path = core / name
        if path.exists():
            path.write_bytes(bootstrap_workflow(path.read_bytes()))
            overlays.append(name)
    for record in core_records:
        if record['path'] in overlays:
            record['originalSha256'] = record['sha256']
            record['sha256'] = digest((core / record['path']).read_bytes())
            record['bytes'] = (core / record['path']).stat().st_size
    write_json(core / LAYOUT, {'schemaVersion': 1, 'sourceCommit': commit, 'modules': module_config,
                              'coreFiles': core_records, 'catalogOwnership': 'Core catalogs remain canonical; entity indexes are references, not duplicate catalog definitions.'})
    report['coreTrackedPayloadBytes'] = sum(r['bytes'] for r in core_records)
    report['materialPayloadBytes'] = sum(stored_bytes.values())
    report['identicalMaterialBytesRemoved'] = sum(r['bytes'] for r in records) - sum(
        r['bytes'] for r in records if classify(r, info) is None) - report['materialPayloadBytes']
    report['intentionalCoreOverlays'] = overlays
    report['freshIndexIgnoreExceptions'] = exceptions
    report['preservation'] = 'All tracked source bytes and modes are mapped. Root ignore/CI overlays are explicit. No history, ignored cache, firmware download or untracked work is exported.'
    (core / 'MATERIAL-WORKSPACE.md').write_text(material_workspace_readme())
    generated = [core / LAYOUT, core / 'MATERIAL-WORKSPACE.md']
    report['generatedCoreBytes'] = sum(path.stat().st_size for path in generated)
    report['coreCandidateBytes'] = report['coreTrackedPayloadBytes'] + report['generatedCoreBytes']
    write_json(destination / 'split-report.json', report)
    return report


def load_workspace(root, profile):
    layout = json.loads(safe_path(root, LAYOUT).read_text())
    if layout.get('schemaVersion') != 1 or profile not in ('runtime', 'full'):
        raise ValueError('Unsupported material layout/profile')
    registry = {module['id']: module for module in layout['modules']}
    if len(registry) != len(layout['modules']):
        raise ValueError('Duplicate material module IDs')
    chosen = {name for name, module in registry.items() if profile == 'full' or module['profile'] == 'runtime'}
    entries = []
    targets = set()
    for name in sorted(chosen):
        module = registry[name]
        if module['path'] != module_path(name):
            raise ValueError('Unexpected material mount path')
        location = safe_path(root, module['path'])
        manifest_path = safe_path(location, 'manifest.json')
        if not manifest_path.is_file():
            raise ValueError(f'Missing material module {name}; initialize its pinned submodule before assembling')
        raw = manifest_path.read_bytes()
        if digest(raw) != module['manifestSha256']:
            raise ValueError('Material manifest changed; update the reviewed core lock: ' + name)
        manifest = json.loads(raw)
        if manifest.get('id') != name or manifest.get('schemaVersion') != 1:
            raise ValueError('Invalid material manifest identity')
        for metadata in manifest['metadataFiles']:
            if metadata['path'] != 'README.md' and not metadata['path'].startswith(('controllers/', 'accessories/', 'shared/')):
                raise ValueError('Unexpected material index path')
            checked_file(safe_path(location, metadata['path']), metadata)
            if safe_path(location, metadata['path']).stat().st_mode & 0o777 != 0o644:
                raise ValueError('Material metadata mode mismatch: ' + metadata['path'])
        if not set(manifest.get('dependencies', [])).issubset(chosen):
            raise ValueError('Missing required material dependency: ' + name)
        for entry in manifest['files']:
            target = entry['path']
            safe_path(root, target)
            if target in targets:
                raise ValueError('Duplicate assembled material path: ' + target)
            targets.add(target)
            allowed = target.startswith(ARCHIVES) if name == 'research-evidence' else target.startswith((ASSETS, KNOWLEDGE))
            if not allowed or entry['mode'] not in (0o644, 0o755):
                raise ValueError('Material module cannot overwrite core code/configuration: ' + target)
            storage = entry['storage']
            if storage['module'] not in chosen:
                raise ValueError('Object belongs to an unavailable material module')
            source = safe_path(safe_path(root, registry[storage['module']]['path']), storage['path'])
            if not re.fullmatch(r'[a-f0-9]{64}', entry['sha256']) or not isinstance(entry['bytes'], int) or entry['bytes'] < 0:
                raise ValueError('Invalid material content receipt')
            entries.append((entry, source))
    return layout, entries


def checked_file(path, entry):
    if not path.is_file() or path.stat().st_size != entry['bytes'] or digest(path.read_bytes()) != entry['sha256']:
        raise ValueError('Material bytes/hash mismatch: ' + entry['path'])


def check_material_state(root, entries):
    """Check pinned payload and every existing alias without accepting core edits."""
    checked = set()
    for entry, source in entries:
        identity = (source, entry['sha256'], entry['bytes'])
        if identity not in checked:
            checked_file(source, entry)
            if source.stat().st_mode & 0o777 != 0o644:
                raise ValueError('Stored material mode mismatch: ' + entry['path'])
            checked.add(identity)
        target = safe_path(root, entry['path'])
        if target.exists():
            checked_file(target, entry)
            if target.stat().st_mode & 0o777 != entry['mode']:
                raise ValueError('Assembled executable mode mismatch: ' + entry['path'])


def content_receipt(entry):
    return {key: entry[key] for key in ('sha256', 'bytes', 'mode')}


def validate_receipt(entry):
    if (not isinstance(entry, dict) or not isinstance(entry.get('sha256'), str) or
            not re.fullmatch(r'[a-f0-9]{64}', entry['sha256']) or
            type(entry.get('bytes')) is not int or entry['bytes'] < 0 or
            type(entry.get('mode')) is not int or entry['mode'] not in (0o644, 0o755)):
        raise ValueError('Invalid reviewed material receipt')


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode()


def entity_metadata(module, info):
    brand, _ = module.rsplit('-', 1)
    generated = {'README.md': module_readme(module).encode()}
    for role, entities in info['entities'][brand].items():
        generated[role + '/README.md'] = (
            f'# {BRANDS[brand]["name"]} {role}\n\n'
            f'{len(entities)} current catalog entries. This directory is reserved even when empty.\n'
            'Catalog role is preserved; presence here does not establish firmware or physical compatibility.\n').encode()
        for entity in entities:
            generated[role + '/' + entity['id'] + '/index.json'] = json_bytes(entity)
    shared = {folder: info['owners'].get(folder, []) for folder, owner in sorted(info['folderBrands'].items()) if owner == brand}
    generated['shared/model-owners.json'] = json_bytes(shared)
    return generated


def update_materials(root, plan, source_base=None, dry_run=False):
    """Apply an explicit upsert plan after validating the entire pinned workspace.

    Core catalogs are read in their current form; coreFiles are deliberately not
    refreshed. Every write, including metadata and module hashes, is prepared and
    collision-checked before the first destination is changed. No garbage
    collection, deletion, Git operation or remote access is performed.
    """
    layout, entries = load_workspace(root, 'full')
    check_material_state(root, entries)
    if plan.get('schemaVersion') != 1 or plan.get('sourceCommit') != layout['sourceCommit']:
        raise ValueError('Reviewed plan must retain the original sourceCommit')
    registry = {module['id']: module for module in layout['modules']}
    reviewed = plan.get('modules', [])
    allowed = {module['id'] for module in reviewed}
    if not allowed or len(allowed) != len(reviewed):
        raise ValueError('Reviewed plan needs unique, explicit modules')
    for module in reviewed:
        if module['id'] not in registry or module.get('manifestSha256') != registry[module['id']]['manifestSha256']:
            raise ValueError('Reviewed prior module hash mismatch: ' + module['id'])
        if module['id'] != 'research-evidence':
            brand, _ = module['id'].rsplit('-', 1)
            if brand not in BRANDS or not {brand + '-runtime', brand + '-sources'}.issubset(allowed):
                raise ValueError('Review both runtime and sources modules for each affected brand')
    manifests = {name: json.loads((safe_path(root, registry[name]['path']) / 'manifest.json').read_bytes())
                 for name in registry}
    previous = {entry['path']: (entry, source, name)
                for name, manifest in manifests.items() for entry in manifest['files']
                for source in [safe_path(safe_path(root, registry[entry['storage']['module']]['path']), entry['storage']['path'])]}
    current = {name: dict(row[0]) for name, row in previous.items()}
    sources = {name: row[1] for name, row in previous.items()}
    payloads = {}
    changes = []
    seen = set()
    if plan.get('deletes'):
        raise ValueError('Material deletions need a separately reviewed policy')
    for update in plan.get('updates', []):
        name = update['path']
        safe_path(root, name)
        if name in seen:
            raise ValueError('Duplicate reviewed material update: ' + name)
        seen.add(name)
        try:
            validate_receipt(update)
        except ValueError as error:
            raise ValueError(str(error) + ': ' + name) from error
        if not isinstance(update.get('provenance'), dict) or not update['provenance']:
            raise ValueError('Reviewed update needs explicit provenance: ' + name)
        # Also reject non-JSON values before any payload write.
        json_bytes(update['provenance'])
        if 'expectedOld' not in update:
            raise ValueError('Reviewed update needs expectedOld (null for additions): ' + name)
        old = previous.get(name)
        if old:
            if old[2] not in allowed or update['expectedOld'] != content_receipt(old[0]):
                raise ValueError('Reviewed prior material receipt mismatch: ' + name)
        elif update['expectedOld'] is not None or safe_path(root, name).exists():
            raise ValueError('New material needs a new logical path and null expectedOld: ' + name)
        source_name = update.get('source')
        if not isinstance(source_name, str) or not source_name:
            raise ValueError('Reviewed update needs an explicit source file: ' + name)
        source = Path(source_name)
        if not source.is_absolute():
            if source_base is None:
                raise ValueError('Relative source needs an explicit source_base: ' + name)
            source = Path(source_base) / source
        if source.is_symlink():
            raise ValueError('Refusing symlink update source: ' + name)
        data = source.read_bytes()
        if len(data) != update['bytes'] or digest(data) != update['sha256']:
            raise ValueError('Reviewed source bytes/hash mismatch: ' + name)
        if source.stat().st_mode & 0o777 != update['mode']:
            raise ValueError('Reviewed source mode mismatch: ' + name)
        record = dict(old[0]) if old else {'path': name, 'addedAfterImport': True}
        if old and not record.get('addedAfterImport'):
            record.setdefault('migrationSource', content_receipt(old[0]))
        record.update(content_receipt(update))
        record.setdefault('updateProvenance', [])
        record['updateProvenance'] = [*record['updateProvenance'], update['provenance']]
        current[name] = record
        sources[name] = source
        payloads[name] = data
        changes.append({'path': name, 'kind': 'updated' if old else 'added',
                        'previous': content_receipt(old[0]) if old else None,
                        'current': content_receipt(update)})
    # Inventory gets real current catalogs but staged material JSON through read
    # overrides, so dependency checks do not depend on assembled old aliases.
    info = inventory(root, [*layout['coreFiles'], *current.values()], {**sources, **payloads})
    destinations = {}
    reclassified = []
    for name, entry in current.items():
        module = classify(entry, info)
        prior = previous.get(name)
        if module not in registry:
            raise ValueError('Updated logical file is not a registered material: ' + name)
        if prior and module != prior[2]:
            if module not in allowed or prior[2] not in allowed:
                raise ValueError('Classification would change an unreviewed module: ' + name)
            if module.rsplit('-', 1)[0] != prior[2].rsplit('-', 1)[0]:
                raise ValueError('Cross-brand material reclassification: ' + name)
            reclassified.append({'path': name, 'previousModule': prior[2], 'module': module})
        if not prior and module not in allowed:
            raise ValueError('New material belongs to an unreviewed module: ' + name)
        destinations[name] = module
    grouped = collections.defaultdict(list)
    for name, entry in current.items():
        module = destinations[name]
        if module in allowed:
            brand = module.rsplit('-', 1)[0] if module != 'research-evidence' else module
            grouped[(brand, entry['sha256'])].append(name)
    writes = {}
    original_paths = {source for _, source in entries}
    metadata_changes = []
    def prepare(path, data, mode=0o644, replace=False):
        if path in writes and writes[path] != (data, mode):
            raise ValueError('Conflicting planned material storage: ' + str(path))
        if path.exists():
            if path.read_bytes() == data and path.stat().st_mode & 0o777 == mode:
                return
            if not replace:
                raise ValueError('Unreviewed material destination collision: ' + str(path))
        writes[path] = (data, mode)
    storage_claims = {}
    def payload(name):
        data = payloads.get(name)
        if data is None:
            data = sources[name].read_bytes()
        if len(data) != current[name]['bytes'] or digest(data) != current[name]['sha256']:
            raise ValueError('Prepared material bytes/hash mismatch: ' + name)
        return data
    existing_storage = collections.defaultdict(set)
    for entry, _, _ in previous.values():
        existing_storage[(entry['storage']['module'], entry['sha256'])].add(entry['storage']['path'])
    storage_groups = []
    for names in grouped.values():
        names.sort(key=lambda name: (not destinations[name].endswith('-runtime'), name))
        owner = destinations[names[0]]
        # Reuse an existing matching object in its permitted owner module. A
        # newly live dependency promotes sources bytes into runtime as needed.
        candidates = sorted(existing_storage[(owner, current[names[0]]['sha256'])])
        storage_groups.append((owner, names, candidates))
    # Reserve surviving existing identities first. An added baseline copy can
    # still need the old bytes at a changed logical file's conventional path.
    storage_groups.sort(key=lambda group: not bool(group[2]))
    for owner, names, candidates in storage_groups:
        stored = candidates[0] if candidates else storage_name(current[names[0]])
        identity = (owner, stored)
        receipt = (current[names[0]]['sha256'], current[names[0]]['bytes'])
        if not candidates and identity in storage_claims and storage_claims[identity] != receipt:
            stored = storage_name(current[names[0]], hashed=True)
            identity = (owner, stored)
        if identity in storage_claims and storage_claims[identity] != receipt:
            raise ValueError('Conflicting planned material storage: ' + stored)
        storage_claims[identity] = receipt
        path = safe_path(safe_path(root, registry[owner]['path']), stored)
        prepare(path, payload(names[0]), replace=path in original_paths)
        for name in names:
            current[name]['storage'] = {'module': owner, 'path': stored}
    for name in sorted(allowed):
        manifest = manifests[name]
        location = safe_path(root, registry[name]['path'])
        generated = ({entry['path']: safe_path(location, entry['path']).read_bytes() for entry in manifest['metadataFiles']}
                     if name == 'research-evidence'
                     else entity_metadata(name, info))
        old_metadata = {entry['path'] for entry in manifest['metadataFiles']}
        # Supplemental shared indexes are reviewed opaque metadata, not outputs
        # of entity_metadata. Keep their exact bodies while rebuilding indexes.
        for relative in sorted(old_metadata - set(generated)):
            if relative.startswith('shared/'):
                generated[relative] = safe_path(location, relative).read_bytes()
        if old_metadata - set(generated):
            raise ValueError('Metadata deletions need a separately reviewed policy: ' + name)
        found = {path.relative_to(location).as_posix() for section in ('controllers', 'accessories', 'shared')
                 for path in (location / section).rglob('*') if path.is_file()}
        if found - old_metadata:
            raise ValueError('Unreviewed material metadata files: ' + name)
        metadata = []
        for relative, data in sorted(generated.items()):
            target = safe_path(location, relative)
            if not target.exists() or target.read_bytes() != data:
                metadata_changes.append({'module': name, 'path': relative, 'sha256': digest(data), 'bytes': len(data)})
            prepare(target, data, replace=relative in old_metadata)
            metadata.append({'path': relative, 'sha256': digest(data), 'bytes': len(data)})
        manifest['files'] = sorted([entry for path, entry in current.items() if destinations[path] == name], key=lambda entry: entry['path'])
        # Shared metadata may refer to a module without a logical file alias.
        # Dependency removal, like metadata removal, needs a separate policy.
        manifest['dependencies'] = sorted((set(manifest.get('dependencies', [])) |
                                           {entry['storage']['module'] for entry in manifest['files']}) - {name})
        if name.endswith('-runtime') and any(dependency.endswith('-sources') for dependency in manifest['dependencies']):
            raise ValueError('Runtime cannot depend on optional source modules')
        manifest['metadataFiles'] = metadata
        data = json_bytes(manifest)
        prepare(safe_path(location, 'manifest.json'), data, replace=True)
        registry[name]['manifestSha256'] = digest(data)
    for change in changes:
        name = change['path']
        change.update(module=destinations[name], storage=current[name]['storage'])
        prepare(safe_path(root, name), payload(name), current[name]['mode'], replace=name in previous)
    prepare(safe_path(root, LAYOUT), json_bytes(layout), replace=True)
    result = {'sourceCommit': layout['sourceCommit'], 'dryRun': dry_run, 'verifiedMaterialFiles': len(entries),
              'changes': changes, 'reclassified': reclassified, 'metadataChanges': metadata_changes,
              'modules': [registry[name] for name in sorted(allowed)], 'writeFiles': len(writes),
              'coreReceiptRefreshed': False}
    if not dry_run:
        # Source bytes and every collision have already been checked. Keep old
        # objects which are no longer referenced; this command has no delete policy.
        for path, (data, mode) in writes.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            path.chmod(mode)
    return result


def assemble(root, profile):
    layout, entries = load_workspace(root, profile)
    # Preflight all objects and all existing outputs before writing any alias.
    checked = set()
    for entry, source in entries:
        identity = (source, entry['sha256'], entry['bytes'])
        if identity not in checked:
            checked_file(source, entry)
            checked.add(identity)
        target = safe_path(root, entry['path'])
        if target.exists():
            checked_file(target, entry)
    created = 0
    for entry, source in entries:
        target = safe_path(root, entry['path'])
        if not target.exists():
            copy_bytes(source, target, entry['mode'])
            created += 1
    return {'profile': profile, 'materialFiles': len(entries), 'createdFiles': created,
            'materialBytes': sum(entry['bytes'] for entry, _ in entries),
            'sourceCommit': layout['sourceCommit'], 'geometryAndSources': 'Original bytes; no model regeneration or lossy transformation.'}


def verify(root, profile):
    layout, entries = load_workspace(root, profile)
    for entry in layout['coreFiles']:
        target = safe_path(root, entry['path'])
        checked_file(target, entry)
        if target.stat().st_mode & 0o777 != entry['mode']:
            raise ValueError('Core executable mode mismatch: ' + entry['path'])
    for entry, source in entries:
        checked_file(source, entry)
        target = safe_path(root, entry['path'])
        checked_file(target, entry)
        if target.stat().st_mode & 0o777 != entry['mode']:
            raise ValueError('Assembled executable mode mismatch: ' + entry['path'])
    return {'profile': profile, 'coreFiles': len(layout['coreFiles']), 'materialFiles': len(entries),
            'allBytesAndModesVerified': True, 'sourceCommit': layout['sourceCommit']}


def core_path(root, name, retained_shared=False):
    path = safe_path(root, name)
    shared_file = retained_shared and (
        (name.startswith(ASSETS) and not name.startswith(FIRMWARE_PROFILES) and
         brand_for(name.split('/')[3]) is None) or
        (name.startswith(KNOWLEDGE) and brand_for(PurePosixPath(name).stem) is None))
    if (name == LAYOUT or name.startswith(ARCHIVES) or
            (name.startswith((ASSETS, KNOWLEDGE)) and name != KNOWLEDGE_INDEX and not shared_file) or
            PurePosixPath(name).parts[0] in ('.git', '.butler', 'materials', 'archives',
                                           'target', 'output', 'dist', 'node_modules')):
        raise ValueError('Core lock cannot include material, generated, archive or self paths: ' + name)
    if not path.is_file():
        raise ValueError('Core lock needs an existing regular file: ' + name)
    return path


def refresh_core_lock(root, add_core=()):
    # A core edit must not bless changes to manufacturer bytes, module manifests,
    # indexes or any already-assembled alias. Missing aliases can be assembled
    # afterwards; all original objects are required even for this core-only edit.
    layout, entries = load_workspace(root, 'full')
    check_material_state(root, entries)
    names = [entry['path'] for entry in layout['coreFiles']]
    if len(names) != len(set(names)):
        raise ValueError('Duplicate core lock paths')
    if len(add_core) != len(set(add_core)) or set(names) & set(add_core):
        raise ValueError('--add-core needs new, unique core paths')
    changes = []
    refreshed = []
    for entry in layout['coreFiles']:
        path = core_path(root, entry['path'], retained_shared=True)
        current = {'sha256': digest(path.read_bytes()), 'bytes': path.stat().st_size,
                   'mode': path.stat().st_mode & 0o777}
        previous = {key: entry[key] for key in current}
        updated = dict(entry)
        if current != previous:
            updated.setdefault('originalSha256', entry['sha256'])
            updated.update(current)
            changes.append({'path': entry['path'], 'kind': 'updated', 'previous': previous,
                            'current': current, 'originalSha256': updated['originalSha256']})
        refreshed.append(updated)
    for name in add_core:
        path = core_path(root, name)
        current = {'sha256': digest(path.read_bytes()), 'bytes': path.stat().st_size,
                   'mode': path.stat().st_mode & 0o777}
        refreshed.append({'path': name, **current, 'addedAfterImport': True})
        # New core files have no receipt in the imported source snapshot.
        changes.append({'path': name, 'kind': 'added', 'current': current})
    if changes:
        layout['coreFiles'] = sorted(refreshed, key=lambda entry: entry['path'])
        write_json(safe_path(root, LAYOUT), layout)
    return {'sourceCommit': layout['sourceCommit'], 'profile': 'full',
            'verifiedMaterialFiles': len(entries), 'changedCoreFiles': len(changes), 'changes': changes}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['export', 'assemble', 'verify', 'refresh-core-lock', 'update-materials'])
    parser.add_argument('--root', type=Path, default=ROOT)
    parser.add_argument('--destination', type=Path)
    parser.add_argument('--profile', choices=['runtime', 'full'], default='runtime',
                        help='assemble/verify profile; refresh-core-lock always checks full')
    parser.add_argument('--add-core', action='append', default=[], metavar='PATH',
                        help='explicitly register a new core file with refresh-core-lock (repeatable)')
    parser.add_argument('--plan', type=Path, help='reviewed JSON upsert plan for update-materials')
    parser.add_argument('--dry-run', action='store_true', help='validate and report update-materials without writing')
    args = parser.parse_args()
    root = args.root.resolve()
    if args.add_core and args.command != 'refresh-core-lock':
        parser.error('--add-core is only supported by refresh-core-lock')
    if (args.plan or args.dry_run) and args.command != 'update-materials':
        parser.error('--plan/--dry-run are only supported by update-materials')
    if args.command == 'export':
        if args.destination is None:
            parser.error('export requires --destination (a new, non-existing directory)')
        result = export_workspace(root, args.destination.resolve())
    elif args.command == 'assemble':
        result = assemble(root, args.profile)
    elif args.command == 'refresh-core-lock':
        result = refresh_core_lock(root, args.add_core)
    elif args.command == 'update-materials':
        if args.plan is None:
            parser.error('update-materials requires --plan')
        result = update_materials(root, json.loads(args.plan.read_bytes()), args.plan.resolve().parent, args.dry_run)
    else:
        result = verify(root, args.profile)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, AssertionError) as error:
        print('ERROR: ' + str(error), file=sys.stderr)
        raise SystemExit(1)
