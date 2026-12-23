import contextlib
import hashlib
import importlib.util
import io
import json
import os
import signal
import tempfile
import unittest
from pathlib import Path
from unittest import mock

spec = importlib.util.spec_from_file_location('vi_installer', Path(__file__).with_name('update-install.py'))
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)


class ReleaseValidationTests(unittest.TestCase):
    def run_case(self, mutate=None, check=False, release_tag=None, releases=None, arch='x86_64'):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            config = root / 'config.json'
            config.write_text(json.dumps({'repository': 'example/private', 'service': 'test.service',
                                          'port': 1, 'gh_config_dir': str(root / 'gh'),
                                          'state_dir': str(root / 'state'), 'data_dir': str(root / 'data')}))
            binary = b'not an executable, never run by this test'
            digest = hashlib.sha256(binary).hexdigest()
            asset = '9router-go-linux-' + ('arm64' if arch == 'aarch64' else 'amd64')
            manifest = {'locale': 'vi', 'release_tag': 'vi-test-r1', 'sha256': digest,
                        'binaries': {asset: digest},
                        'checks': sorted(installer.REQUIRED_CHECKS)}
            if mutate:
                mutate(manifest)

            def download(args, **_):
                self.assertEqual(args[:3], ['gh', 'release', 'download'])
                dest = Path(args[args.index('--dir') + 1])
                (dest / 'vi-build.json').write_text(json.dumps(manifest))
                self.assertIn(asset, args)
                (dest / asset).write_bytes(binary)
                (dest / 'SHA256SUMS.txt').write_text(digest + '  ' + asset + '\n')

            if releases is None:
                releases = [{'tag_name': 'vi-test-r1', 'draft': False, 'published_at': '2026-11-19T00:00:00Z'}]
            with mock.patch.object(installer, 'CONFIG', config), \
                 mock.patch.object(installer.platform, 'machine', return_value=arch), \
                 mock.patch.object(installer, 'command', return_value=json.dumps(releases)), \
                 mock.patch.object(installer.subprocess, 'run', side_effect=download), \
                 mock.patch.object(installer, 'privileged') as privileged, \
                 mock.patch.dict(os.environ), \
                 mock.patch('sys.argv', ['update-install.py'] + (['--check'] if check else [])
                            + (['--release-tag', release_tag] if release_tag else [])), \
                 contextlib.redirect_stdout(io.StringIO()):
                try:
                    installer.main()
                finally:
                    privileged.assert_not_called()

    def test_rejects_wrong_digest_before_any_system_write(self):
        with self.assertRaisesRegex(RuntimeError, 'SHA-256'):
            self.run_case(lambda m: m['binaries'].update({'9router-go-linux-amd64': '0' * 64}))

    def test_rejects_missing_test_evidence(self):
        with self.assertRaisesRegex(RuntimeError, 'kiểm thử'):
            self.run_case(lambda m: m.update(checks=['catalogue']))

    def test_rejects_non_vietnamese_binary(self):
        with self.assertRaisesRegex(RuntimeError, 'không hợp lệ'):
            self.run_case(lambda m: m.update(locale='en'))

    def test_rejects_mismatched_release_tag(self):
        with self.assertRaisesRegex(RuntimeError, 'không hợp lệ'):
            self.run_case(lambda m: m.update(release_tag='vi-other-r2'))

    def test_check_mode_validates_without_installing(self):
        self.run_case(check=True)

    def test_arm64_uses_its_own_digest_before_any_system_write(self):
        self.run_case(check=True, arch='aarch64')
        with self.assertRaisesRegex(RuntimeError, 'SHA-256'):
            self.run_case(lambda m: m['binaries'].update({'9router-go-linux-arm64': '0' * 64}),
                          check=True, arch='aarch64')

    def test_legacy_amd64_manifest_remains_supported(self):
        self.run_case(lambda m: m.pop('binaries'), check=True)

    def test_arm64_refuses_an_amd64_only_manifest(self):
        with self.assertRaisesRegex(RuntimeError, 'SHA-256'):
            self.run_case(lambda m: m.pop('binaries'), check=True, arch='aarch64')

    def test_explicit_release_still_requires_all_checks(self):
        self.run_case(check=True, release_tag='vi-test-r1')
        with self.assertRaisesRegex(RuntimeError, 'kiểm thử'):
            self.run_case(lambda m: m.update(checks=[]), check=True, release_tag='vi-test-r1')

    def test_explicit_draft_is_selected_among_other_releases(self):
        self.run_case(check=True, release_tag='vi-test-r1', releases=[
            {'tag_name': 'vi-other-r2', 'draft': False, 'published_at': '2026-12-06T00:00:00Z'},
            {'tag_name': 'vi-test-r1', 'draft': True, 'published_at': None,
             'created_at': '2026-12-05T00:00:00Z'},
        ])

    def test_missing_explicit_release_is_rejected(self):
        with self.assertRaisesRegex(RuntimeError, 'Không tìm thấy release'):
            self.run_case(check=True, release_tag='vi-missing-r1')

    def test_stable_suffix_release_tag_is_supported(self):
        self.run_case(lambda m: m.update(release_tag='1.9-stable'), check=True,
                      release_tag='1.9-stable', releases=[
                          {'tag_name': '1.9-stable', 'draft': False,
                           'published_at': '2026-12-23T00:00:00Z'},
                      ])
        self.assertFalse(installer.valid_release_tag('1.9-beta'))


class LongboxRestartTests(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch.object(installer, 'LOCAL_SERVICES', Path('/nonexistent-local-services'))
        patcher.start()
        self.addCleanup(patcher.stop)

    def fixture(self, root, executable=None, parent='22', service='9router-go'):
        runtime = root / 'run'
        proc = root / 'proc'
        runtime.mkdir()
        (runtime / '9router-go.pid').write_text('23')
        (runtime / '9router-go.supervisor.pid').write_text('22')
        (proc / '23').mkdir(parents=True)
        (proc / '22').mkdir()
        (proc / '23/status').write_text('PPid:\t' + parent + '\n')
        (proc / '23/exe').symlink_to(executable or str(installer.GATEWAY))
        (proc / '22/cmdline').write_bytes(b'/bin/bash\0/usr/local/bin/longbox-supervise\0'
                                         + service.encode() + b'\0/root\0'
                                         + str(installer.GATEWAY).encode() + b'\0')
        return runtime, proc

    def test_only_gateway_child_of_the_expected_supervisor_is_accepted(self):
        for executable, parent, service, valid in [
            (None, '22', '9router-go', True),
            (str(installer.GATEWAY) + ' (deleted)', '22', '9router-go', True),
            ('/usr/local/bin/opencode', '22', '9router-go', False),
            (None, '99', '9router-go', False),
            (None, '22', 'opencode', False),
        ]:
            with self.subTest(executable=executable, parent=parent, service=service), \
                    tempfile.TemporaryDirectory() as temp:
                runtime, proc = self.fixture(Path(temp), executable, parent, service)
                with mock.patch.object(installer, 'LONGBOX_RUN', runtime), \
                        mock.patch.object(installer, 'PROC', proc):
                    if valid:
                        self.assertEqual(installer.longbox_pid(), 23)
                    else:
                        with self.assertRaises(RuntimeError):
                            installer.longbox_pid()

    def test_restart_waits_for_a_different_verified_child(self):
        with mock.patch.object(installer.shutil, 'which', return_value=None), \
                mock.patch.object(installer, 'longbox_pid', side_effect=[23, 23, 23, None, 24]), \
                mock.patch.object(installer.os, 'kill') as kill, \
                mock.patch.object(installer.time, 'sleep'):
            installer.restart_gateway('9router-go.service')
            kill.assert_called_once_with(23, signal.SIGTERM)

    def test_other_services_are_never_signalled(self):
        with mock.patch.object(installer.shutil, 'which', return_value=None), \
                mock.patch.object(installer.os, 'kill') as kill:
            with self.assertRaises(RuntimeError):
                installer.restart_gateway('opencode.service')
            kill.assert_not_called()


class LocalServicesRestartTests(unittest.TestCase):
    def test_only_the_gateway_process_is_accepted(self):
        for executable, args, valid in [
            ('/usr/local/bin/9router-go', b'/usr/local/bin/9router-go\0serve\0', True),
            (str(installer.GATEWAY) + ' (deleted)', b'9router-go\0serve\0', True),
            ('/usr/local/bin/opencode', b'opencode\0serve\0', False),
            ('/usr/local/bin/9router-go', b'9router-go\0update\0', False),
        ]:
            with self.subTest(executable=executable, args=args), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                runtime = root / 'run'
                runtime.mkdir()
                (runtime / '9router-go.pid').write_text('23')
                process = root / 'proc/23'
                process.mkdir(parents=True)
                (process / 'exe').symlink_to(executable)
                (process / 'cmdline').write_bytes(args)
                with mock.patch.object(installer, 'LOCAL_RUN', runtime), \
                     mock.patch.object(installer, 'PROC', root / 'proc'):
                    if valid:
                        self.assertEqual(installer.local_services_pid(), 23)
                    else:
                        with self.assertRaises(RuntimeError):
                            installer.local_services_pid()

    def test_restart_targets_only_9router(self):
        with mock.patch.object(installer, 'LOCAL_SERVICES') as manager, \
             mock.patch.object(installer, 'local_services_pid', return_value=23), \
             mock.patch.object(installer, 'privileged') as privileged:
            manager.is_file.return_value = True
            manager.__str__.return_value = '/usr/local/bin/local-services'
            installer.restart_gateway('9router-go.service')
            privileged.assert_called_once_with(['/usr/local/bin/local-services', 'restart', '9router-go'])


if __name__ == '__main__':
    unittest.main()
