#!/usr/bin/env python3
"""Check the fresh-history material and fixed-snapshot deployment contracts."""
from pathlib import Path
import unittest
import subprocess
import yaml

ROOT = Path(__file__).resolve().parents[1]


class Workflows(unittest.TestCase):
    def workflow(self, name):
        # BaseLoader preserves GitHub's `on` key (YAML 1.1 otherwise reads it as True).
        return yaml.load((ROOT / '.github/workflows' / name).read_text(), Loader=yaml.BaseLoader)

    def test_full_jobs_check_out_private_evidence_before_assembly(self):
        archive_ref = '5df1a2ff94d96cbd00bcd86c3849b01a2507d4fc'
        for name in ['ci.yml', 'pages.yml', 'check-firmware-update.yml']:
            with self.subTest(workflow=name):
                checkouts = 0
                for job in self.workflow(name)['jobs'].values():
                    steps = job.get('steps', [])
                    public = [(i, s) for i, s in enumerate(steps) if s.get('uses', '').startswith('actions/checkout@') and 'repository' not in s.get('with', {})]
                    if not public:
                        continue
                    checkouts += 1
                    self.assertEqual(len(public), 1)
                    index, checkout = public[0]
                    self.assertEqual(checkout['with']['submodules'], 'recursive')
                    guard, archive, assembly = steps[index + 1:index + 4]
                    self.assertEqual(guard['env']['MATERIAL_ARCHIVE_KEY_PRESENT'], "${{ secrets.MATERIAL_ARCHIVE_DEPLOY_KEY != '' }}")
                    self.assertIn('exit 1', guard['run'])
                    self.assertIn('Fork pull requests do not receive', guard['run'])
                    self.assertNotIn('secrets.', guard['run'])
                    self.assertTrue(archive['uses'].startswith('actions/checkout@'))
                    self.assertEqual(archive['with'], {
                        'repository': 'AIESP/research-evidence',
                        'ref': archive_ref,
                        'path': 'archives/research-evidence',
                        'ssh-key': '${{ secrets.MATERIAL_ARCHIVE_DEPLOY_KEY }}',
                        'persist-credentials': 'false',
                    })
                    self.assertIn('material-workspace.py assemble --profile full', assembly['run'])
                self.assertGreater(checkouts, 0)

    def test_private_guard_fails_without_credentials(self):
        steps = self.workflow('pages.yml')['jobs']['build']['steps']
        guard = next(s['run'] for s in steps if 'MATERIAL_ARCHIVE_KEY_PRESENT' in s.get('env', {}))
        for value, expected in [('false', 1), ('', 1), ('true', 0)]:
            with self.subTest(credential_present=value):
                result = subprocess.run(['/bin/bash', '-c', guard], env={'MATERIAL_ARCHIVE_KEY_PRESENT': value}, capture_output=True, text=True, timeout=5)
                self.assertEqual(result.returncode, expected)
                if expected:
                    self.assertIn('::error::Full validation requires', result.stdout)
                else:
                    self.assertEqual(result.stdout, '')

    def test_runtime_release_uses_only_public_materials(self):
        workflow = self.workflow('release.yml')
        steps = workflow['jobs']['build']['steps']
        checkout = next(i for i, s in enumerate(steps) if s.get('uses', '').startswith('actions/checkout@'))
        self.assertEqual(steps[checkout]['with']['submodules'], 'recursive')
        self.assertIn('material-workspace.py assemble --profile runtime', steps[checkout + 1]['run'])
        self.assertFalse(any('research-evidence' in str(step) or 'MATERIAL_ARCHIVE_DEPLOY_KEY' in str(step) for step in steps))

    def test_pages_deploys_exact_snapshot_without_sync(self):
        workflow = self.workflow('pages.yml')
        self.assertNotIn('schedule', workflow['on'])
        self.assertNotIn('firmware-catalog', workflow['jobs'])
        steps = workflow['jobs']['build']['steps']
        checkout = next(s for s in steps if s.get('uses', '').startswith('actions/checkout@'))
        self.assertEqual(checkout['with']['ref'], '${{ github.sha }}')
        runs = '\n'.join(s.get('run', '') for s in steps)
        self.assertNotIn('sync-firmware-catalog', runs)
        self.assertIn('stage-platform-pages.mjs web', runs)
        self.assertIn('check-staged-model-assets.mjs web', runs)
        self.assertIn('check-evidence-privacy.mjs --material-manifest', runs)
        upload = next(s for s in steps if s.get('uses', '').startswith('actions/upload-pages-artifact@'))
        self.assertTrue(upload['with']['path'].startswith('${{ runner.temp }}/'))
        self.assertNotEqual(upload['with']['path'], 'web')
        stage = (ROOT / 'tools/stage-platform-pages.mjs').read_text()
        self.assertIn('publishedByteLimit:1_000_000_000', stage)

    def test_firmware_watch_preserves_manual_schedule_and_lock_refresh(self):
        workflow = self.workflow('check-firmware-update.yml')
        for trigger in ['workflow_dispatch', 'workflow_call', 'schedule']:
            self.assertIn(trigger, workflow['on'])
        steps = workflow['jobs']['sync']['steps']
        save = next(s for s in steps if s.get('id') == 'save')['run']
        refresh = save.index('material-workspace.py refresh-core-lock')
        self.assertLess(refresh, save.index('git add config/material-workspace.json'))
        self.assertLess(refresh, save.index('git push origin HEAD:main'))
        dispatch = next(s for s in steps if 'gh workflow run pages.yml' in s.get('run', ''))
        self.assertIn("github.event_name == 'schedule'", dispatch['if'])
        self.assertIn('git ls-remote origin refs/heads/main', save)
        self.assertNotIn('--force', save)


if __name__ == '__main__':
    unittest.main()
