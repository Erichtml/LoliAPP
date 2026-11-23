#!/usr/bin/env python3
"""Exercise preview publication without relaxing the normal hardware gate."""
import contextlib
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('publisher', Path(__file__).resolve().parents[1] / 'scripts/publish-public.py')
publisher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(publisher)


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.package = self.root / (publisher.APPID + '.0_5_86.amr')
        files = {name: b'\x7fELFfixture' for name in (
            'assets/runtime/loli-frame-lab', 'assets/runtime/loli-frame-gpu', 'libs/libjsapi_framelab.so')}
        manifest = dict(appid=publisher.APPID, appName='计算器', version='0.5.86', cert={
            name: dict(size=len(data), md5=hashlib.md5(data).hexdigest()) for name, data in files.items()})
        with zipfile.ZipFile(self.package, 'w') as archive:
            for name, data in files.items():
                archive.writestr(name, data)
            archive.writestr('manifest.json', json.dumps(manifest))
        self.output = self.root / 'public'

    def invoke(self, *args):
        with patch.object(sys, 'argv', ['publish-public.py', str(self.package), *args]), \
                patch.object(publisher, 'ROOT', self.output), \
                contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            publisher.main()

    def test_normal_release_requires_report(self):
        with self.assertRaises(SystemExit):
            self.invoke('--verify-only')
        self.assertFalse(self.output.exists())

    def test_preview_metadata_and_immutable_package(self):
        self.invoke('--preview')
        feed = json.loads((self.output / 'framelab-update.json').read_text())
        self.assertEqual(feed['channel'], 'preview')
        self.assertIs(feed['hardwareVerified'], False)
        self.assertEqual((self.output / self.package.name).read_bytes(), self.package.read_bytes())
        self.package.write_bytes(self.package.read_bytes() + b'changed')
        with self.assertRaisesRegex(AssertionError, 'immutable'):
            self.invoke('--preview')
        self.assertEqual(json.loads((self.output / 'framelab-update.json').read_text()), feed)

    def test_report_gate_still_checks_both_devices(self):
        release = dict(version='0.5.86', sha256='fixture')
        report = dict(**release, devices=[dict(device='test', width=936, height=280,
            upgrade=True, entryVisible=True, calculatorFirstFrame=True, desktopFirstFrame=True)])
        with self.assertRaises(ValueError):
            publisher.validate_device_report(report, release)
        report['devices'].append(dict(report['devices'][0], width=966, height=260))
        publisher.validate_device_report(report, release)
        report['devices'][0]['entryVisible'] = False
        with self.assertRaises(ValueError):
            publisher.validate_device_report(report, release)

    def test_preview_does_not_allow_downgrade(self):
        self.output.mkdir()
        feed = self.output / 'framelab-update.json'
        feed.write_text(json.dumps(dict(version='0.5.87')))
        with self.assertRaisesRegex(AssertionError, 'downgrade'):
            self.invoke('--preview')
        self.assertEqual(json.loads(feed.read_text())['version'], '0.5.87')
        self.assertFalse((self.output / self.package.name).exists())


if __name__ == '__main__':
    unittest.main()
