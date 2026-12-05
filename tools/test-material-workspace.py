#!/usr/bin/env python3
"""Round-trip real files, shared accessory roles, integrity and overwrite boundaries."""
import importlib.util
import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('material_workspace', Path(__file__).with_name('material-workspace.py'))
workspace = importlib.util.module_from_spec(spec)
spec.loader.exec_module(workspace)
audit_spec = importlib.util.spec_from_file_location('check_material_import', Path(__file__).with_name('check-material-import.py'))
import_audit = importlib.util.module_from_spec(audit_spec)
audit_spec.loader.exec_module(import_audit)


class MaterialWorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.base = Path(self.temporary.name)
        self.source = self.base / 'source'
        self.source.mkdir()
        self.put('.gitignore', 'target/\n*.png\n')
        self.put('README.md', 'fixture\n')
        self.put('docs/assets/logo.png', b'previously tracked logo')
        self.put('tools/run.sh', '#!/bin/sh\nexit 0\n')
        (self.source / 'tools/run.sh').chmod(0o755)
        product = {'id': 'waveshare-board', 'manufacturer': 'Waveshare', 'name': 'Board',
                   'model': {'url': './assets/waveshare-board/model.json'}}
        dual = {'id': 'm5stack-u202', 'manufacturer': 'M5Stack', 'name': 'Programmable unit',
                'model': {'url': './assets/m5stack-u202/model.json'}}
        accessory = {'id': 'm5stack-unit-c6l-u202', 'manufacturer': 'M5Stack', 'name': 'C6L accessory',
                     'visual': {'modelUrl': './assets/m5stack-u202/model.json'},
                     'catalogRoles': {'productId': 'm5stack-u202', 'accessoryId': 'm5stack-unit-c6l-u202'}}
        self.json('web/platform/catalog/products.json', {'items': [product, dual]})
        self.json('web/platform/catalog/accessories.json', {'items': [accessory]})
        for identity in ['waveshare-board', 'm5stack-u202']:
            self.json(f'web/platform/assets/{identity}/model.json',
                      {'binary': 'geometry.bin', 'parts': [], 'unit': 'mm', 'strideFloats': 6,
                       'referencePhotos': ['legacy descriptive reference',
                                           {'file': 'reference.png', 'sourceSha256': workspace.digest(b'original photograph')}]})
            self.put(f'web/platform/assets/{identity}/geometry.bin', b'geometry bytes')
            self.put(f'web/platform/assets/{identity}/reference.png', b'cropped photograph')
            self.json(f'web/platform/assets/{identity}/model-plan.json', {'original': True})
            self.put(f'web/platform/assets/{identity}/source.step', b'original CAD')
            self.put(f'web/platform/assets/{identity}/SOURCE-RIGHTS.txt', 'retained rights\n')
        self.put('web/platform/assets/waveshare-board/another-source.step', b'original CAD')
        self.put('web/platform/assets/waveshare-board/copied-geometry.bin', b'geometry bytes')
        self.json('web/platform/knowledge/waveshare-board.json', {'manufacturer': 'Waveshare'})
        self.put('docs/platform/evidence/result.json', '{"retained":true}\n')
        self.put('docs/research/result-copy.json', '{"retained":true}\n')
        self.put('.github/workflows/ci.yml', 'jobs:\n  checks:\n    steps:\n      - uses: actions/checkout@v4\n      - run: echo check\n')
        self.put('.github/workflows/pages.yml', 'jobs:\n  build:\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          ref: pinned\n      - run: echo stage\n')
        self.git('init', '-q')
        self.git('add', '--force', '.')
        self.git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture')
        self.put('target/private-cache.bin', b'excluded build/download cache')
        self.put('untracked-local-update.txt', b'excluded unfinished work')
        self.exported = self.base / 'exported'
        self.report = workspace.export_workspace(self.source, self.exported)
        self.core = self.exported / 'core'

    def tearDown(self):
        self.temporary.cleanup()

    def git(self, *args):
        return subprocess.check_output(['git', *args], cwd=self.source)

    def put(self, name, value):
        path = self.source / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(value.encode() if isinstance(value, str) else value)

    def json(self, name, value):
        self.put(name, json.dumps(value, indent=2) + '\n')

    def module(self, identity):
        return self.core / workspace.module_path(identity)

    def cli(self, *args):
        return json.loads(subprocess.check_output(
            [sys.executable, str(Path(__file__).with_name('material-workspace.py')), *args,
             '--root', str(self.core)], text=True))

    def change_manifest(self, identity, change):
        path = self.module(identity) / 'manifest.json'
        manifest = json.loads(path.read_text())
        change(manifest)
        workspace.write_json(path, manifest)
        lock_path = self.core / workspace.LAYOUT
        lock = json.loads(lock_path.read_text())
        next(m for m in lock['modules'] if m['id'] == identity)['manifestSha256'] = workspace.digest(path.read_bytes())
        workspace.write_json(lock_path, lock)

    def test_runtime_then_full_round_trip_and_idempotence(self):
        result = workspace.assemble(self.core, 'runtime')
        self.assertGreater(result['createdFiles'], 0)
        self.assertTrue((self.core / 'web/platform/assets/waveshare-board/geometry.bin').is_file())
        self.assertFalse((self.core / 'web/platform/assets/waveshare-board/source.step').exists())
        self.assertFalse((self.core / 'docs/research/result-copy.json').exists())
        self.assertTrue(workspace.verify(self.core, 'runtime')['allBytesAndModesVerified'])
        workspace.assemble(self.core, 'full')
        self.assertTrue(workspace.verify(self.core, 'full')['allBytesAndModesVerified'])
        self.assertEqual(workspace.assemble(self.core, 'full')['createdFiles'], 0)
        self.assertEqual((self.core / 'tools/run.sh').stat().st_mode & 0o777, 0o755)
        self.assertFalse((self.core / 'untracked-local-update.txt').exists())
        self.assertFalse((self.core / '.git').exists())
        for row in self.git('ls-files', '-z').split(b'\0'):
            if row and row.decode() not in self.report['intentionalCoreOverlays']:
                self.assertEqual((self.core / row.decode()).read_bytes(), (self.source / row.decode()).read_bytes())

    def test_accessory_and_controller_share_one_model_with_reserved_directories(self):
        runtime = self.module('m5stack-runtime')
        self.assertTrue((runtime / 'controllers/m5stack-u202/index.json').is_file())
        self.assertTrue((runtime / 'accessories/m5stack-unit-c6l-u202/index.json').is_file())
        owners = json.loads((runtime / 'shared/model-owners.json').read_text())['m5stack-u202']
        self.assertEqual({o['role'] for o in owners}, {'controllers', 'accessories'})
        self.assertTrue((self.module('lilygo-sources') / 'accessories/README.md').is_file())
        manifest = json.loads((runtime / 'manifest.json').read_text())
        self.assertEqual(sum(e['path'].endswith('/m5stack-u202/model.json') for e in manifest['files']), 1)

    def test_declared_alternate_models_expand_only_their_actual_dependency_closure(self):
        _, records = workspace.tracked_snapshot(self.source)
        products = json.loads((self.source / 'web/platform/catalog/products.json').read_bytes())
        products['items'][0]['model']['url'] = './assets/waveshare-board/model-alternate.json?v=fixture#part'
        self.json('web/platform/catalog/products.json', products)
        accessories = json.loads((self.source / 'web/platform/catalog/accessories.json').read_bytes())
        accessories['items'][0]['visual']['modelUrl'] = 'assets/m5stack-u202/visual-alternate.json'
        self.json('web/platform/catalog/accessories.json', accessories)
        for identity, filename in [('waveshare-board', 'model-alternate.json'), ('m5stack-u202', 'visual-alternate.json')]:
            for name, body in [(filename, json.dumps({'binary': 'alternate.bin', 'parts': [{'texture': {'file': 'alternate.png'}}],
                                                      'referencePhotos': [{'file': 'alternate-photo.jpg'}]})),
                               ('alternate.bin', 'declared geometry'), ('alternate.png', 'declared texture'),
                               ('alternate-photo.jpg', 'declared photograph'),
                               ('unrelated.json', '{"binary":"does-not-exist.bin"}'), ('unreferenced.bin', 'unused')]:
                path = f'web/platform/assets/{identity}/{name}'
                self.put(path, body)
                records.append({'path': path})
        info = workspace.inventory(self.source, records)
        for identity in ['waveshare-board', 'm5stack-u202']:
            for name in ['geometry.bin', 'alternate.bin', 'alternate.png', 'alternate-photo.jpg']:
                path = f'web/platform/assets/{identity}/{name}'
                self.assertIn(path, info['live'], 'Canonical closure and declared alternate closure both remain live')
                self.assertTrue(workspace.classify({'path': path}, info).endswith('-runtime'))
            self.assertNotIn(f'web/platform/assets/{identity}/does-not-exist.bin', info['live'])
            self.assertNotIn(f'web/platform/assets/{identity}/unreferenced.bin', info['live'])

    def test_declared_alternate_model_missing_or_escaping_path_is_rejected(self):
        _, records = workspace.tracked_snapshot(self.source)
        products = json.loads((self.source / 'web/platform/catalog/products.json').read_bytes())
        for url in ['./assets/waveshare-board/missing.json', './assets/../../outside.json']:
            products['items'][0]['model']['url'] = url
            self.json('web/platform/catalog/products.json', products)
            with self.assertRaises(ValueError):
                workspace.inventory(self.source, records)

    def test_identical_objects_stored_once_and_runtime_independent_of_sources(self):
        sources = json.loads((self.module('waveshare-sources') / 'manifest.json').read_text())
        steps = [e['storage'] for e in sources['files'] if e['path'].endswith('.step')]
        self.assertEqual(steps[0], steps[1])
        alias = next(e for e in sources['files'] if e['path'].endswith('copied-geometry.bin'))
        self.assertEqual(alias['storage']['module'], 'waveshare-runtime')
        self.assertGreater(self.report['identicalMaterialBytesRemoved'], 0)
        shutil_path = self.module('waveshare-sources')
        shutil_path.rename(shutil_path.with_name('temporarily-unavailable'))
        workspace.assemble(self.core, 'runtime')
        with self.assertRaisesRegex(ValueError, 'Missing material module'):
            workspace.assemble(self.core, 'full')

    def test_internal_firmware_target_joins_existing_accessory_without_duplicate_entity(self):
        override = {'schemaVersion': 1, 'products': {'m5stack-u202': {
            'roles': ['accessories'], 'accessoryId': 'm5stack-unit-c6l-u202',
            'basis': 'Fixture accessory with an internal firmware target',
            'references': ['web/platform/assets/m5stack-u202/SOURCE-RIGHTS.txt']}}}
        self.json('tools/material-role-overrides.json', override)
        self.git('add', '.')
        self.git('commit', '-qm', 'fixture accessory role')
        destination = self.base / 'accessory-only'
        report = workspace.export_workspace(self.source, destination)
        brand = next(item for item in report['brands'] if item['id'] == 'm5stack')
        self.assertEqual((brand['controllers'], brand['accessories']), (0, 1))
        index = destination / 'core/materials/m5stack/runtime/accessories/m5stack-unit-c6l-u202/index.json'
        entity = json.loads(index.read_text())
        self.assertEqual(entity['internalFirmwareTargets'][0]['id'], 'm5stack-u202')
        workspace.assemble(destination / 'core', 'full')
        self.assertTrue(workspace.verify(destination / 'core', 'full')['allBytesAndModesVerified'])
        override['products']['m5stack-u202']['accessoryId'] = 'missing-accessory'
        self.json('tools/material-role-overrides.json', override)
        records = [{'path': name.decode()} for name in self.git('ls-files', '-z').split(b'\0') if name]
        with self.assertRaisesRegex(ValueError, 'existing same-brand accessory'):
            workspace.inventory(self.source, records)

    def test_modified_existing_output_aborts_before_other_files_are_created(self):
        path = self.core / 'web/platform/assets/waveshare-board/geometry.bin'
        path.parent.mkdir(parents=True)
        path.write_bytes(b'local unfinished change')
        with self.assertRaisesRegex(ValueError, 'hash mismatch'):
            workspace.assemble(self.core, 'runtime')
        self.assertEqual(path.read_bytes(), b'local unfinished change')
        self.assertFalse((self.core / 'web/platform/assets/m5stack-u202/model.json').exists())

    def test_corrupt_object_and_manifest_are_rejected(self):
        manifest_path = self.module('waveshare-runtime') / 'manifest.json'
        manifest = json.loads(manifest_path.read_text())
        entry = next(e for e in manifest['files'] if e['path'].endswith('/geometry.bin'))
        obj = self.module(entry['storage']['module']) / entry['storage']['path']
        obj.write_bytes(b'wrong object')
        with self.assertRaisesRegex(ValueError, 'hash mismatch'):
            workspace.assemble(self.core, 'runtime')
        manifest_path.write_text('{}')
        with self.assertRaisesRegex(ValueError, 'manifest changed'):
            workspace.assemble(self.core, 'runtime')

    def test_accessory_index_is_part_of_the_locked_material_package(self):
        index = self.module('m5stack-runtime') / 'accessories/m5stack-unit-c6l-u202/index.json'
        index.write_text('{"wrongRole": true}')
        with self.assertRaisesRegex(ValueError, 'hash mismatch'):
            workspace.assemble(self.core, 'runtime')

    def test_path_traversal_and_core_overwrite_are_rejected(self):
        for name in ['../escape', '/absolute', 'objects/../../escape', 'objects\\escape', './escape', 'objects//escape']:
            with self.subTest(name=name), self.assertRaises(ValueError):
                workspace.safe_path(self.core, name)
        self.change_manifest('waveshare-runtime', lambda m: m['files'][0].update(path='tools/run.sh'))
        with self.assertRaisesRegex(ValueError, 'cannot overwrite core'):
            workspace.assemble(self.core, 'runtime')

    def test_symlink_source_and_destination_are_rejected(self):
        external = self.base / 'external'
        external.mkdir()
        (self.core / 'web/platform/assets').symlink_to(external, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, 'symlink'):
            workspace.assemble(self.core, 'runtime')
        (self.core / 'web/platform/assets').unlink()
        manifest = json.loads((self.module('waveshare-runtime') / 'manifest.json').read_text())
        entry = manifest['files'][0]
        obj = self.module(entry['storage']['module']) / entry['storage']['path']
        obj.unlink()
        obj.symlink_to(self.source / entry['path'])
        with self.assertRaisesRegex(ValueError, 'symlink'):
            workspace.assemble(self.core, 'runtime')

    def test_dirty_tracked_snapshot_and_reexport_do_not_overwrite(self):
        self.put('README.md', 'unfinished tracked change')
        with self.assertRaisesRegex(ValueError, 'differs from HEAD'):
            workspace.export_workspace(self.source, self.base / 'another-export')
        with self.assertRaisesRegex(ValueError, 'already exists'):
            workspace.export_workspace(self.source, self.exported)

    def test_future_ci_bootstrap_keeps_the_existing_ref(self):
        page = (self.core / '.github/workflows/pages.yml').read_text()
        self.assertIn('ref: pinned', page)
        self.assertEqual(page.count('submodules: recursive'), 1)
        self.assertEqual(page.count('material-workspace.py assemble --profile full'), 1)

    def test_fresh_index_preserves_tracked_png_but_excludes_material_payloads(self):
        metadata = self.base / 'fresh-index.git'
        subprocess.run(['git', 'init', '--bare', '-q', str(metadata)], check=True)
        command = ['git', '--git-dir=' + str(metadata), '--work-tree=' + str(self.core)]
        added = subprocess.check_output(command + ['ls-files', '--others', '--exclude-standard', '-z'], cwd=self.core)
        names = {name.decode() for name in added.split(b'\0') if name}
        self.assertIn('docs/assets/logo.png', names)
        self.assertIn('config/material-workspace.json', names)
        self.assertFalse(any(name.startswith(('materials/', 'archives/')) for name in names))
        self.assertEqual(self.report['freshIndexIgnoreExceptions'], ['docs/assets/logo.png'])

    def test_product_listing_can_be_an_accessory_without_changing_the_catalog(self):
        _, records = workspace.tracked_snapshot(self.source)
        overrides = {'schemaVersion': 1, 'products': {'waveshare-board': {
            'roles': ['accessories'], 'basis': 'Fixture explicitly describes an external-host module',
            'references': ['web/platform/knowledge/waveshare-board.json']}}}
        self.json('tools/material-role-overrides.json', overrides)
        info = workspace.inventory(self.source, records)
        self.assertEqual(info['entities']['waveshare']['controllers'], [])
        self.assertEqual(info['entities']['waveshare']['accessories'][0]['id'], 'waveshare-board')
        self.assertEqual(info['entities']['waveshare']['accessories'][0]['catalog'], 'web/platform/catalog/products.json')
        overrides['products']['waveshare-board']['roles'] = ['controllers', 'accessories']
        self.json('tools/material-role-overrides.json', overrides)
        info = workspace.inventory(self.source, records)
        self.assertEqual(len(info['owners']['waveshare-board']), 2)
        overrides['products']['unknown-id'] = overrides['products']['waveshare-board']
        self.json('tools/material-role-overrides.json', overrides)
        with self.assertRaisesRegex(ValueError, 'absent product'):
            workspace.inventory(self.source, records)


    def test_ten_hidden_stamp_skus_round_trip_under_canonical_controllers(self):
        pairs = {
            'm5stack-s007-pin127': 'm5stack-s007', 'm5stack-s007-pin254': 'm5stack-s007',
            'm5stack-s007-pin127-v033': 'm5stack-s007-v033',
            'm5stack-s007-pin254-v033': 'm5stack-s007-v033',
            'm5stack-s015-dip': 'm5stack-s015', 'm5stack-s016-dip': 'm5stack-s016',
            'm5stack-k051-b': 'm5stack-c050-b', 'm5stack-k051': 'm5stack-c050-b',
            'm5stack-k056': 'm5stack-c056-b', 'm5stack-k122': 'm5stack-c122-b'}
        products = json.loads((self.source / 'web/platform/catalog/products.json').read_text())
        additions = []
        for identity in sorted(set(pairs.values()) | set(pairs) | {'m5stack-c148', 'm5stack-k148'}):
            item = {'id': identity, 'manufacturer': 'M5Stack', 'name': identity,
                    'knowledgeUrl': './knowledge/' + identity + '.json',
                    'runtime': {'board': identity, 'status': 'partial'},
                    'sources': [{'url': 'https://example.invalid/' + identity, 'fetchedAt': '2026-11-04T00:00:00Z'}],
                    'model': {'url': './assets/' + identity + '/model.json'},
                    'defaultFirmwareId': identity + '-firmware', 'firmwareTargetId': identity}
            if identity in pairs:
                item.update(pickerVisible=False, visualVariantOf=pairs[identity])
            elif identity == 'm5stack-k148':
                item['visualVariantOf'] = 'm5stack-c148'
            additions.append(item)
            self.json(f'web/platform/assets/{identity}/model.json', {'binary': 'geometry.bin', 'parts': []})
            self.put(f'web/platform/assets/{identity}/geometry.bin', identity.encode())
            self.put(f'web/platform/assets/{identity}/source.step', ('source ' + identity).encode())
            self.json(f'web/platform/knowledge/{identity}.json', {'id': identity, 'sources': item['sources']})
        products['items'].extend(additions)
        self.json('web/platform/catalog/products.json', products)
        self.git('add', '.')
        self.git('commit', '-qm', 'fixture exact Stamp appearances')
        destination = self.base / 'variants'
        report = workspace.export_workspace(self.source, destination)
        core = destination / 'core'
        brand = next(item for item in report['brands'] if item['id'] == 'm5stack')
        self.assertEqual((brand['controllers'], brand['accessories'], brand['visualVariants']), (10, 1, 10))
        for kind in ('runtime', 'sources'):
            module = core / 'materials/m5stack' / kind
            owners = json.loads((module / 'shared/model-owners.json').read_text())
            for original in additions:
                identity = original['id']
                if identity not in pairs:
                    self.assertTrue((module / 'controllers' / identity / 'index.json').is_file())
                    continue
                self.assertFalse((module / 'controllers' / identity).exists())
                self.assertFalse((module / 'accessories' / identity).exists())
                parent = json.loads((module / 'controllers' / pairs[identity] / 'index.json').read_text())
                variant = next(item for item in parent['visualVariants'] if item['id'] == identity)
                for field in ('id', 'runtime', 'sources', 'model', 'knowledgeUrl', 'firmwareTargetId', 'defaultFirmwareId'):
                    self.assertEqual(variant[field], original[field])
                self.assertIn(identity, variant['assetFolders'])
                self.assertIn(identity, parent['assetFolders'])
                self.assertEqual(owners[identity], [{'brand': 'm5stack', 'role': 'controllers',
                                  'id': pairs[identity], 'sourceProductId': identity, 'variantId': identity}])
        workspace.assemble(core, 'runtime')
        self.assertTrue(workspace.verify(core, 'runtime')['allBytesAndModesVerified'])
        workspace.assemble(core, 'full')
        self.assertTrue(workspace.verify(core, 'full')['allBytesAndModesVerified'])
        self.assertEqual((core / 'web/platform/catalog/products.json').read_bytes(),
                         (self.source / 'web/platform/catalog/products.json').read_bytes())
        for identity in pairs:
            for filename in ('model.json', 'geometry.bin', 'source.step'):
                relative = f'web/platform/assets/{identity}/{filename}'
                self.assertEqual((core / relative).read_bytes(), (self.source / relative).read_bytes())

    def test_hidden_variant_requires_a_same_brand_canonical_controller(self):
        catalog = json.loads((self.source / 'web/platform/catalog/products.json').read_text())
        product = catalog['items'][0]
        product.update(pickerVisible=False, visualVariantOf='m5stack-u202')
        self.json('web/platform/catalog/products.json', catalog)
        records = [{'path': row.decode()} for row in self.git('ls-files', '-z').split(b'\0') if row]
        with self.assertRaisesRegex(ValueError, 'canonical same-brand controller'):
            workspace.inventory(self.source, records)

    def test_extensionless_rights_round_trip_without_any_source_modules(self):
        names = {'lilygo-t-beam-v1-2': 'NOTICE', 'lilygo-t-display-s3': 'LICENSE',
                 'lilygo-ttgo-t-display': 'LICENSE', 'lilygo-copying': 'COPYING',
                 'lilygo-rights': 'RIGHTS', 'lilygo-copyright': 'Copyright'}
        catalog = json.loads((self.source / 'web/platform/catalog/products.json').read_text())
        for identity, rights in names.items():
            catalog['items'].append({'id': identity, 'manufacturer': 'LILYGO', 'name': identity,
                                     'model': {'url': './assets/' + identity + '/model.json'}})
            self.json(f'web/platform/assets/{identity}/model.json', {'binary': 'geometry.bin', 'parts': []})
            self.put(f'web/platform/assets/{identity}/geometry.bin', b'rights-bearing geometry')
            self.put(f'web/platform/assets/{identity}/{rights}', 'Original rights for ' + identity + '\n')
            self.put(f'web/platform/assets/{identity}/source.step', b'optional original CAD')
        self.json('web/platform/catalog/products.json', catalog)
        self.git('add', '.')
        self.git('commit', '-qm', 'fixture extensionless rights')
        destination = self.base / 'rights'
        workspace.export_workspace(self.source, destination)
        core = destination / 'core'
        for brand in workspace.BRANDS:
            sources = core / workspace.module_path(brand + '-sources')
            sources.rename(sources.with_name('unavailable-sources'))
        workspace.assemble(core, 'runtime')
        self.assertTrue(workspace.verify(core, 'runtime')['allBytesAndModesVerified'])
        for identity, rights in names.items():
            relative = f'web/platform/assets/{identity}/{rights}'
            self.assertEqual((core / relative).read_bytes(), (self.source / relative).read_bytes())
            self.assertFalse((core / f'web/platform/assets/{identity}/source.step').exists())

    def test_explicit_core_refresh_preserves_provenance_and_strict_verification(self):
        workspace.assemble(self.core, 'full')
        lock_path = self.core / workspace.LAYOUT
        before = json.loads(lock_path.read_text())
        old = {item['path']: item for item in before['coreFiles']}
        (self.core / 'README.md').write_text('Intentional new core documentation\n')
        (self.core / '.gitignore').write_text((self.core / '.gitignore').read_text() + '\n# Intentional new rule\n')
        (self.core / 'tools/run.sh').chmod(0o644)
        with self.assertRaisesRegex(ValueError, 'hash mismatch'):
            workspace.verify(self.core, 'full')
        result = workspace.refresh_core_lock(self.core)
        self.assertEqual({item['path'] for item in result['changes']}, {'.gitignore', 'README.md', 'tools/run.sh'})
        updated = json.loads(lock_path.read_text())
        self.assertEqual(updated['modules'], before['modules'])
        self.assertEqual(updated['sourceCommit'], before['sourceCommit'])
        records = {item['path']: item for item in updated['coreFiles']}
        self.assertEqual(records['README.md']['originalSha256'], old['README.md']['sha256'])
        self.assertEqual(records['tools/run.sh']['mode'], 0o644)
        (self.core / 'README.md').write_text('Second intentional core edit\n')
        self.assertEqual(self.cli('refresh-core-lock')['changedCoreFiles'], 1)
        records = {item['path']: item for item in json.loads(lock_path.read_text())['coreFiles']}
        self.assertEqual(records['README.md']['originalSha256'], old['README.md']['sha256'])
        self.assertEqual(records['.gitignore']['originalSha256'], old['.gitignore']['originalSha256'])
        self.assertTrue(workspace.verify(self.core, 'full')['allBytesAndModesVerified'])
        before_noop = lock_path.read_bytes()
        self.assertEqual(workspace.refresh_core_lock(self.core)['changedCoreFiles'], 0)
        self.assertEqual(lock_path.read_bytes(), before_noop)

    def test_core_refresh_does_not_bless_corrupt_material_objects_manifests_or_aliases(self):
        workspace.assemble(self.core, 'full')
        (self.core / 'README.md').write_text('Pending legitimate core edit\n')
        lock_path = self.core / workspace.LAYOUT
        original_lock = lock_path.read_bytes()
        manifest_path = self.module('waveshare-sources') / 'manifest.json'
        manifest = json.loads(manifest_path.read_text())
        entry = next(item for item in manifest['files'] if item['path'].endswith('/source.step'))
        obj = self.module(entry['storage']['module']) / entry['storage']['path']
        alias = self.core / entry['path']
        index = self.module('m5stack-runtime') / 'controllers/m5stack-u202/index.json'
        for path in (obj, alias, manifest_path, index):
            with self.subTest(path=path.relative_to(self.core)):
                original = path.read_bytes()
                path.write_bytes(b'corrupt material bytes')
                with self.assertRaises(ValueError):
                    workspace.refresh_core_lock(self.core)
                self.assertEqual(lock_path.read_bytes(), original_lock)
                path.write_bytes(original)
        self.assertEqual(workspace.refresh_core_lock(self.core)['changedCoreFiles'], 1)
        self.assertTrue(workspace.verify(self.core, 'full')['allBytesAndModesVerified'])

    def test_core_refresh_explicit_additions_reject_payload_generated_and_self_paths(self):
        new_path = self.core / 'tools/new-core-helper.py'
        new_path.write_text('print("new core implementation")\n')
        result = self.cli('refresh-core-lock', '--add-core', 'tools/new-core-helper.py')
        self.assertEqual(result['changes'][0]['kind'], 'added')
        self.assertNotIn('originalSha256', result['changes'][0])
        lock_path = self.core / workspace.LAYOUT
        new_record = next(item for item in json.loads(lock_path.read_text())['coreFiles']
                          if item['path'] == 'tools/new-core-helper.py')
        self.assertTrue(new_record['addedAfterImport'])
        for name in (workspace.LAYOUT, 'materials/m5stack/runtime/README.md',
                     'archives/research-evidence/README.md', 'target/generated.bin',
                     'web/platform/assets/anything/geometry.bin', 'docs/research/new-evidence.json'):
            with self.subTest(name=name):
                previous = lock_path.read_bytes()
                with self.assertRaisesRegex(ValueError, 'material, generated, archive or self'):
                    workspace.refresh_core_lock(self.core, [name])
                self.assertEqual(lock_path.read_bytes(), previous)
        with self.assertRaisesRegex(ValueError, 'new, unique'):
            workspace.refresh_core_lock(self.core, ['tools/new-core-helper.py'])
        workspace.assemble(self.core, 'full')
        self.assertTrue(workspace.verify(self.core, 'full')['allBytesAndModesVerified'])

    def test_core_refresh_requires_all_original_material_modules(self):
        sources = self.module('waveshare-sources')
        sources.rename(sources.with_name('unavailable-sources'))
        original = (self.core / workspace.LAYOUT).read_bytes()
        with self.assertRaisesRegex(ValueError, 'Missing material module'):
            workspace.refresh_core_lock(self.core)
        self.assertEqual((self.core / workspace.LAYOUT).read_bytes(), original)


    def test_profile_board_ownership_and_shared_core_files_round_trip_without_common_modules(self):
        catalog = json.loads((self.source / 'web/platform/catalog/products.json').read_text())
        for product in catalog['items']:
            product['runtime'] = {'board': 'stackchan' if product['manufacturer'] == 'M5Stack' else 'wave-fixture'}
        self.json('web/platform/catalog/products.json', catalog)
        profiles = {'stackchan-factory-1.5.1': ('stackchan', 'm5stack'),
                    'unprefixed-wave-profile': ('wave-fixture', 'waveshare')}
        for identity, (board, _) in profiles.items():
            self.json(workspace.FIRMWARE_PROFILES + identity + '/profile.json',
                      {'schemaVersion': 1, 'id': identity, 'board': board, 'symbols': {'file': 'symbols.elf'}})
            self.json(workspace.FIRMWARE_PROFILES + identity + '/provenance.json', {'board': board})
            self.put(workspace.FIRMWARE_PROFILES + identity + '/README.md', 'Exact firmware profile\n')
            self.put(workspace.FIRMWARE_PROFILES + identity + '/symbols.elf', b'non-executable symbol table ' + identity.encode())
        self.json(workspace.KNOWLEDGE_INDEX, {'items': ['waveshare-board', 'm5stack-u202']})
        shared_path = workspace.ASSETS + 'shared-ui/nested/logo.png'
        self.put(shared_path, b'core shared visual')
        self.git('add', '--force', 'web/platform/catalog', 'web/platform/assets', 'web/platform/knowledge')
        self.git('commit', '-qm', 'fixture firmware profile ownership and core shared files')
        destination = self.base / 'profile-ownership'
        report = workspace.export_workspace(self.source, destination)
        core = destination / 'core'
        lock = json.loads((core / workspace.LAYOUT).read_text())
        self.assertFalse((core / 'materials/common').exists())
        self.assertFalse(any(item['id'].startswith('common') for item in report['brands'] + lock['modules']))
        records = {item['path']: item for item in lock['coreFiles']}
        for path in (workspace.KNOWLEDGE_INDEX, shared_path):
            self.assertIn(path, records)
            self.assertNotIn('addedAfterImport', records[path])
            self.assertEqual((core / path).read_bytes(), (self.source / path).read_bytes())
        for identity, (_, brand) in profiles.items():
            manifest = json.loads((core / workspace.module_path(brand + '-runtime') / 'manifest.json').read_text())
            profile_files = [entry for entry in manifest['files']
                             if entry['path'].startswith(workspace.FIRMWARE_PROFILES + identity + '/')]
            self.assertEqual(len(profile_files), 4)
        # A fresh Git index tracks only the explicit shared exceptions. Sibling
        # generated aliases stay ignored even inside an opened shared directory.
        (core / (workspace.ASSETS + 'shared-ui/nested/generated.bin')).write_bytes(b'local generated sibling')
        metadata = self.base / 'profile-index.git'
        subprocess.run(['git', 'init', '--bare', '-q', str(metadata)], check=True)
        command = ['git', '--git-dir=' + str(metadata), '--work-tree=' + str(core)]
        names = set(subprocess.check_output(command + ['ls-files', '--others', '--exclude-standard', '-z'],
                                            cwd=core).decode().split('\0'))
        self.assertIn(workspace.KNOWLEDGE_INDEX, names)
        self.assertIn(shared_path, names)
        self.assertNotIn(workspace.ASSETS + 'shared-ui/nested/generated.bin', names)
        self.assertFalse(any(name.startswith('materials/') for name in names))
        workspace.assemble(core, 'runtime')
        self.assertTrue(workspace.verify(core, 'runtime')['allBytesAndModesVerified'])
        for identity in profiles:
            for filename in ('README.md', 'profile.json', 'provenance.json', 'symbols.elf'):
                relative = workspace.FIRMWARE_PROFILES + identity + '/' + filename
                self.assertEqual((core / relative).read_bytes(), (self.source / relative).read_bytes())
        workspace.assemble(core, 'full')
        self.assertTrue(workspace.verify(core, 'full')['allBytesAndModesVerified'])
        self.assertEqual(workspace.refresh_core_lock(core)['changedCoreFiles'], 0)

    def test_profile_ownership_refuses_missing_unknown_or_cross_brand_board_evidence(self):
        identity = 'unowned-profile'
        prefix = workspace.FIRMWARE_PROFILES + identity + '/'
        self.put(prefix + 'symbols.elf', b'fixture symbols')
        records = [{'path': row.decode()} for row in self.git('ls-files', '-z').split(b'\0') if row]
        records.append({'path': prefix + 'symbols.elf'})
        with self.assertRaisesRegex(ValueError, 'tracked ownership metadata'):
            workspace.inventory(self.source, records)
        self.json(prefix + 'profile.json', {'schemaVersion': 1, 'id': identity, 'board': 'unknown'})
        records.append({'path': prefix + 'profile.json'})
        with self.assertRaisesRegex(ValueError, 'unambiguous catalog board brand'):
            workspace.inventory(self.source, records)
        catalog = json.loads((self.source / 'web/platform/catalog/products.json').read_text())
        for product in catalog['items']:
            product['runtime'] = {'board': 'shared-board'}
        self.json('web/platform/catalog/products.json', catalog)
        self.json(prefix + 'profile.json', {'schemaVersion': 1, 'id': identity, 'board': 'shared-board'})
        with self.assertRaisesRegex(ValueError, 'unambiguous catalog board brand'):
            workspace.inventory(self.source, records)

    def test_core_refresh_accepts_only_the_exact_shared_knowledge_index_addition(self):
        path = self.core / workspace.KNOWLEDGE_INDEX
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('{"items": []}\n')
        result = workspace.refresh_core_lock(self.core, [workspace.KNOWLEDGE_INDEX])
        self.assertEqual(result['changedCoreFiles'], 1)
        other = self.core / (workspace.KNOWLEDGE + 'other.json')
        other.write_text('{}\n')
        with self.assertRaisesRegex(ValueError, 'material, generated, archive or self'):
            workspace.refresh_core_lock(self.core, [workspace.KNOWLEDGE + 'other.json'])

    def material_plan(self, files, archive=False):
        layout, entries = workspace.load_workspace(self.core, 'full')
        prior = {entry['path']: entry for entry, _ in entries}
        updates = []
        for name, data in files.items():
            staged = self.base / 'staged' / name
            staged.parent.mkdir(parents=True, exist_ok=True)
            staged.write_bytes(data)
            staged.chmod(0o644)
            updates.append({'path': name, 'source': str(staged),
                            'expectedOld': workspace.content_receipt(prior[name]) if name in prior else None,
                            'sha256': workspace.digest(data), 'bytes': len(data), 'mode': 0o644,
                            'provenance': {'repository': 'https://example.invalid/material-source', 'revision': 'reviewed-fixture'}})
        allowed = {'m5stack-runtime', 'm5stack-sources'} | ({'research-evidence'} if archive else set())
        return {'schemaVersion': 1, 'sourceCommit': layout['sourceCommit'],
                'modules': [{'id': module['id'], 'manifestSha256': module['manifestSha256']}
                            for module in layout['modules'] if module['id'] in allowed], 'updates': updates}

    def tree_receipts(self):
        return {path.relative_to(self.core).as_posix(): (workspace.digest(path.read_bytes()), path.stat().st_mode & 0o777)
                for path in self.core.rglob('*') if path.is_file()}

    def test_material_upsert_preserves_registered_source_archive_and_metadata_dependency(self):
        workspace.assemble(self.core, 'full')
        name = 'm5stack-sources'
        location = self.module(name)
        _, entries = workspace.load_workspace(self.core, 'full')
        geometry = next(entry for entry, _ in entries
                        if entry['path'] == workspace.ASSETS + 'm5stack-u202/geometry.bin')
        self.assertEqual(geometry['storage']['module'], 'm5stack-runtime')
        archive = location / 'shared/source-archives-reviewed.json'
        archive.write_bytes(workspace.json_bytes({'aliases': [{
            'sourceId': 'original-source',
            'storage': geometry['storage'],
        }]}))
        def register(manifest):
            manifest['metadataFiles'].append({'path': archive.relative_to(location).as_posix(),
                                             'sha256': workspace.digest(archive.read_bytes()),
                                             'bytes': archive.stat().st_size})
            manifest['dependencies'] = sorted(set(manifest['dependencies']) | {'m5stack-runtime'})
        self.change_manifest(name, register)
        old = archive.read_bytes()
        model_path = workspace.ASSETS + 'm5stack-u202/model.json'
        model = json.loads((self.core / model_path).read_bytes())
        model['reviewedSource'] = True
        plan = self.material_plan({model_path: workspace.json_bytes(model)})
        before = self.tree_receipts()
        preview = workspace.update_materials(self.core, plan, dry_run=True)
        self.assertEqual(self.tree_receipts(), before)
        result = workspace.update_materials(self.core, plan)
        self.assertEqual(result['modules'], preview['modules'])
        workspace.load_workspace(self.core, 'full')
        manifest = json.loads((location / 'manifest.json').read_bytes())
        self.assertEqual(archive.read_bytes(), old)
        self.assertIn('m5stack-runtime', manifest['dependencies'])
        self.assertIn({'path': 'shared/source-archives-reviewed.json',
                       'sha256': workspace.digest(old), 'bytes': len(old)}, manifest['metadataFiles'])
        workspace.refresh_core_lock(self.core)
        self.assertTrue(workspace.verify(self.core, 'full')['allBytesAndModesVerified'])

    def test_material_upsert_rebuilds_indexes_reclassifies_deduplicates_and_preserves_import_identity(self):
        workspace.assemble(self.core, 'full')
        archive_readme = self.module('research-evidence') / 'README.md'
        archive_readme.write_bytes(b'Retained internal archive instructions\n')
        self.change_manifest('research-evidence', lambda manifest: next(
            entry for entry in manifest['metadataFiles'] if entry['path'] == 'README.md').update(
                sha256=workspace.digest(archive_readme.read_bytes()), bytes=archive_readme.stat().st_size))
        original_layout, original_entries = workspace.load_workspace(self.core, 'full')
        before = self.tree_receipts()
        model_path = workspace.ASSETS + 'm5stack-u202/model.json'
        model = json.loads((self.core / model_path).read_text())
        model['binary'] = 'source.step'
        catalog_path = self.core / 'web/platform/catalog/accessories.json'
        catalog = json.loads(catalog_path.read_text())
        catalog['items'].append({'id': 'm5stack-added', 'manufacturer': 'M5Stack', 'name': 'New reviewed unit',
                                 'visual': {'modelUrl': './assets/m5stack-added/model.json'}})
        workspace.write_json(catalog_path, catalog)
        files = {model_path: workspace.json_bytes(model),
                 workspace.ASSETS + 'm5stack-added/model.json': workspace.json_bytes({'binary': 'geometry.bin', 'parts': []}),
                 workspace.ASSETS + 'm5stack-added/geometry.bin': b'geometry bytes',
                 workspace.ASSETS + 'm5stack-added/duplicate.step': b'original CAD',
                 workspace.KNOWLEDGE + 'm5stack-added.json': b'{"reviewed":true}\n',
                 'research/new-private-evidence.json': b'{"evidence":"retained privately"}\n'}
        plan = self.material_plan(files, archive=True)
        pending = self.tree_receipts()
        preview = workspace.update_materials(self.core, plan, dry_run=True)
        self.assertEqual(self.tree_receipts(), pending)
        self.assertTrue(any(row['path'].endswith('/source.step') and row['module'] == 'm5stack-runtime'
                            for row in preview['reclassified']))
        self.assertTrue(any(row['path'] == 'accessories/m5stack-added/index.json' for row in preview['metadataChanges']))
        result = workspace.update_materials(self.core, plan)
        self.assertEqual(result['modules'], preview['modules'])
        layout, entries = workspace.load_workspace(self.core, 'full')
        records = {entry['path']: entry for entry, _ in entries}
        old = next(entry for entry, _ in original_entries if entry['path'] == model_path)
        self.assertEqual(records[model_path]['migrationSource'], workspace.content_receipt(old))
        self.assertEqual(layout['sourceCommit'], original_layout['sourceCommit'])
        self.assertEqual(layout['coreFiles'], original_layout['coreFiles'])
        self.assertTrue(records['research/new-private-evidence.json']['addedAfterImport'])
        self.assertNotIn('migrationSource', records['research/new-private-evidence.json'])
        self.assertEqual(records[workspace.ASSETS + 'm5stack-added/duplicate.step']['storage'],
                         records[workspace.ASSETS + 'm5stack-u202/source.step']['storage'])
        self.assertEqual(records[workspace.ASSETS + 'm5stack-added/geometry.bin']['storage'],
                         records[workspace.ASSETS + 'm5stack-u202/geometry.bin']['storage'])
        self.assertEqual(records[workspace.ASSETS + 'm5stack-u202/source.step']['storage']['module'], 'm5stack-runtime')
        for kind in ('runtime', 'sources'):
            module = self.module('m5stack-' + kind)
            self.assertIn('2 current catalog entries', (module / 'accessories/README.md').read_text())
            self.assertTrue((module / 'accessories/m5stack-added/index.json').is_file())
            owners = json.loads((module / 'shared/model-owners.json').read_text())
            self.assertEqual(owners['m5stack-added'][0]['id'], 'm5stack-added')
        after = self.tree_receipts()
        for name, receipt in before.items():
            if name.startswith(('materials/waveshare/', 'materials/lilygo/', 'materials/espressif/',
                                'materials/seeed/', 'materials/cloudzao/')) or name.endswith('result-copy.json') or (
                    name.startswith('archives/research-evidence/') and not name.endswith('/manifest.json')):
                self.assertEqual(after[name], receipt)
        # Audit verifies original source identities while describing overlays and
        # additions honestly. Current catalogs are intentional core edits.
        workspace.refresh_core_lock(self.core)
        workspace.assemble(self.core, 'full')
        self.assertTrue(workspace.verify(self.core, 'full')['allBytesAndModesVerified'])
        _, source_records = workspace.tracked_snapshot(self.source)
        layout, entries = workspace.load_workspace(self.core, 'full')
        _, _, overlays, added = import_audit.audit_mapping({row['path']: row for row in source_records}, layout, entries)
        self.assertEqual([row['path'] for row in overlays], [model_path])
        self.assertEqual(len(added), 5)
        # A second intentional edit preserves the first imported identity.
        second = self.material_plan({model_path: workspace.json_bytes({**model, 'review': 'second'})})
        workspace.update_materials(self.core, second)
        _, entries = workspace.load_workspace(self.core, 'full')
        revised = next(entry for entry, _ in entries if entry['path'] == model_path)
        self.assertEqual(revised['migrationSource'], workspace.content_receipt(old))
        self.assertEqual(len(revised['updateProvenance']), 2)

    def test_reviewed_upsert_rejects_tampering_before_any_write(self):
        workspace.assemble(self.core, 'full')
        path = workspace.KNOWLEDGE + 'm5stack-u202.json'
        old_model = workspace.ASSETS + 'm5stack-u202/model.json'
        plan = self.material_plan({path: b'{"new":true}\n', old_model: (self.core / old_model).read_bytes()})
        manifest = self.module('m5stack-runtime') / 'manifest.json'
        entry = next(entry for entry in json.loads(manifest.read_text())['files'] if entry['path'] == old_model)
        obj = self.module(entry['storage']['module']) / entry['storage']['path']
        metadata = self.module('m5stack-runtime') / 'controllers/m5stack-u202/index.json'
        for kind in ('expected-old', 'module-hash', 'source', 'object', 'metadata', 'alias', 'alias-mode', 'new-alias', 'collision'):
            with self.subTest(kind=kind):
                altered = copy.deepcopy(plan)
                restore = None
                if kind == 'expected-old':
                    altered['updates'][1]['expectedOld']['sha256'] = '0' * 64
                elif kind == 'module-hash':
                    altered['modules'][0]['manifestSha256'] = '0' * 64
                elif kind == 'source':
                    altered['updates'][0]['sha256'] = '0' * 64
                else:
                    changed = {'object': obj, 'metadata': metadata, 'alias': self.core / old_model,
                               'alias-mode': self.core / old_model, 'new-alias': self.core / path,
                               'collision': self.module('m5stack-runtime') / 'knowledge/m5stack-u202.json'}[kind]
                    if changed.exists():
                        restore = (changed, changed.read_bytes(), changed.stat().st_mode & 0o777)
                    else:
                        restore = (changed, None, 0o644)
                    changed.parent.mkdir(parents=True, exist_ok=True)
                    if kind == 'alias-mode': changed.chmod(0o755)
                    else: changed.write_bytes(b'unreviewed local bytes')
                before = self.tree_receipts()
                with self.assertRaises(ValueError):
                    workspace.update_materials(self.core, altered)
                self.assertEqual(self.tree_receipts(), before)
                if restore:
                    changed, data, mode = restore
                    if data is None: changed.unlink()
                    else:
                        changed.write_bytes(data)
                        changed.chmod(mode)

    def test_new_baseline_copy_retains_old_object_when_original_logical_file_changes(self):
        workspace.assemble(self.core, 'full')
        original = workspace.ASSETS + 'm5stack-u202/model.json'
        baseline = workspace.ASSETS + 'm5stack-u202/legacy-baseline-model.json'
        before = (self.core / original).read_bytes()
        model = json.loads(before)
        model['reviewedRevision'] = 'new revision'
        plan = self.material_plan({original: workspace.json_bytes(model), baseline: before})
        workspace.update_materials(self.core, plan)
        _, entries = workspace.load_workspace(self.core, 'full')
        records = {entry['path']: entry for entry, _ in entries}
        self.assertEqual(records[baseline]['storage']['path'], 'models/m5stack-u202/model.json')
        self.assertTrue(records[original]['storage']['path'].startswith('objects/'))
        self.assertEqual((self.core / baseline).read_bytes(), before)
        self.assertEqual((self.core / original).read_bytes(), workspace.json_bytes(model))
        self.assertTrue(workspace.verify(self.core, 'full')['allBytesAndModesVerified'])

    def test_import_audit_rejects_forged_original_or_unexplained_new_material(self):
        _, records = workspace.tracked_snapshot(self.source)
        original = {entry['path']: entry for entry in records}
        path = workspace.ASSETS + 'm5stack-u202/model.json'
        workspace.update_materials(self.core, self.material_plan({path: b'{"parts":[]}\n'}))
        layout, entries = workspace.load_workspace(self.core, 'full')
        # No core edits happened, so this check does not need a core refresh.
        import_audit.audit_mapping(original, layout, entries)
        for kind in ('original-hash', 'original-bytes', 'original-mode', 'new-flag'):
            altered = copy.deepcopy(entries)
            entry = next(entry for entry, _ in altered if entry['path'] == path)
            if kind == 'new-flag': entry['addedAfterImport'] = True
            else:
                field = kind.removeprefix('original-')
                field = 'sha256' if field == 'hash' else field
                entry['migrationSource'][field] = '0' * 64 if field == 'sha256' else 1
            with self.subTest(kind=kind), self.assertRaisesRegex(ValueError, 'Original material provenance'):
                import_audit.audit_mapping(original, layout, altered)
        with self.assertRaisesRegex(ValueError, 'material, generated, archive or self'):
            (self.core / 'research').mkdir(exist_ok=True)
            (self.core / 'research/new.json').write_text('{}')
            workspace.core_path(self.core, 'research/new.json')


if __name__ == '__main__':
    unittest.main()
