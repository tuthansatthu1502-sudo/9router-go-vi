import contextlib
import hashlib
import importlib.util
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

spec = importlib.util.spec_from_file_location('vi_installer', Path(__file__).with_name('update-install.py'))
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)


class ReleaseValidationTests(unittest.TestCase):
    def run_case(self, mutate=None, check=False):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            config = root / 'config.json'
            config.write_text(json.dumps({'repository': 'example/private', 'service': 'test.service',
                                          'port': 1, 'gh_config_dir': str(root / 'gh'),
                                          'state_dir': str(root / 'state'), 'data_dir': str(root / 'data')}))
            binary = b'not an executable, never run by this test'
            digest = hashlib.sha256(binary).hexdigest()
            manifest = {'locale': 'vi', 'release_tag': 'vi-test-r1', 'sha256': digest,
                        'checks': sorted(installer.REQUIRED_CHECKS)}
            if mutate:
                mutate(manifest)

            def download(args, **_):
                self.assertEqual(args[:3], ['gh', 'release', 'download'])
                dest = Path(args[args.index('--dir') + 1])
                (dest / 'vi-build.json').write_text(json.dumps(manifest))
                (dest / '9router-go-linux-amd64').write_bytes(binary)
                (dest / 'SHA256SUMS.txt').write_text(digest + '  9router-go-linux-amd64\n')

            releases = [{'tag_name': 'vi-test-r1', 'draft': False, 'published_at': '2026-11-19T00:00:00Z'}]
            with mock.patch.object(installer, 'CONFIG', config), \
                 mock.patch.object(installer, 'command', return_value=json.dumps(releases)), \
                 mock.patch.object(installer.subprocess, 'run', side_effect=download), \
                 mock.patch.object(installer, 'privileged') as privileged, \
                 mock.patch.dict(os.environ), \
                 mock.patch('sys.argv', ['update-install.py'] + (['--check'] if check else [])), \
                 contextlib.redirect_stdout(io.StringIO()):
                try:
                    installer.main()
                finally:
                    privileged.assert_not_called()

    def test_rejects_wrong_digest_before_any_system_write(self):
        with self.assertRaisesRegex(RuntimeError, 'SHA-256'):
            self.run_case(lambda m: m.update(sha256='0' * 64))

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


if __name__ == '__main__':
    unittest.main()
