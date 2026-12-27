"""Run with python3 -B package/tarball/test_installer.py. No root or DSH build needed."""

import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import installer


class TarballTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='dsh-tarball-')
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.prefix = self.root / 'shared prefix'
        self.prefix.mkdir()
        self.app = self.prefix / 'lib/deepseek-harness'
        self.launcher = self.prefix / installer.LAUNCHER
        self.desktop = self.prefix / installer.DESKTOP
        self.icon = self.prefix / installer.ICON
        self.marker = self.app / installer.MARKER
        self.sentinel = self.prefix / 'other program'
        self.sentinel.write_text('untouched')
        src = self.root / 'src'
        (src / 'resources').mkdir(parents=True)
        shutil.copyfile(sys.executable, src / 'deepseek-harness')
        (src / 'deepseek-harness').chmod(0o755)
        (src / 'resources/data').write_text('old')
        (src / 'resources/icon.png').write_bytes(b'icon')
        (src / 'alias').symlink_to('resources/data')
        build = Path(__file__).resolve().with_name('build.sh')
        subprocess.run(['bash', build, src, self.root], check=True, stdout=subprocess.DEVNULL,
                       env=dict(os.environ, DSH_PACKAGE_WORK=str(self.root / 'build')))
        archive, = self.root.glob('*.tar.zst')
        subprocess.run(['tar', '--zstd', '-xf', archive, '-C', self.root], check=True)
        self.tree = self.root / archive.name[:-len('.tar.zst')]

    def invoke(self, action='install', ok=True, prefix=None):
        result = subprocess.run([self.tree / (action + '.sh')], cwd=self.root,
                                env=dict(os.environ, PREFIX=str(self.prefix if prefix is None else prefix)),
                                capture_output=True, text=True)
        self.assertEqual(result.returncode == 0, ok, result.stderr)
        self.assertEqual(self.sentinel.read_text(), 'untouched')
        self.assertFalse(list(self.prefix.rglob('.dsh-*')))
        return result.stderr

    def test_lifecycle(self):
        self.invoke()
        self.assertEqual(self.launcher.resolve(), self.app / 'deepseek-harness')
        self.assertIn(f'Exec="{self.app}/deepseek-harness" %U', self.desktop.read_text())
        self.assertEqual(self.icon.read_bytes(), b'icon')
        self.assertEqual(os.readlink(self.app / 'alias'), 'resources/data')
        self.assertTrue(self.marker.is_file())
        self.invoke()
        (self.tree / 'app/resources/data').write_text('new')
        (self.tree / 'app/alias').unlink()
        (self.tree / 'deepseek-harness.png').unlink()
        self.invoke()
        self.assertFalse(self.icon.exists())
        self.assertFalse((self.app / 'alias').is_symlink())
        self.assertEqual((self.app / 'resources/data').read_text(), 'new')
        self.invoke('uninstall')
        self.assertFalse(self.app.exists())
        self.assertFalse(self.launcher.is_symlink())
        self.assertFalse(self.desktop.exists())
        self.invoke('uninstall', ok=False)

    def test_preserve_changes_and_extra_files(self):
        self.invoke()
        extra = self.app / 'resources/user-file'
        extra.write_text('keep')
        self.invoke()
        self.desktop.write_text('edited')
        self.launcher.unlink()
        self.launcher.symlink_to(self.sentinel)
        (self.tree / 'app/resources/data').write_text('update')
        self.invoke(ok=False)
        self.assertEqual((self.app / 'resources/data').read_text(), 'old')
        self.assertIn('keeping modified', self.invoke('uninstall'))
        self.assertEqual(extra.read_text(), 'keep')
        self.assertEqual(self.desktop.read_text(), 'edited')
        self.assertEqual(self.launcher.resolve(), self.sentinel)
        self.assertFalse(self.marker.exists())

    def test_refuse_unowned_install_and_conflicts(self):
        self.desktop.parent.mkdir(parents=True)
        self.desktop.write_text('foreign')
        self.invoke(ok=False)
        self.assertFalse(self.app.exists())
        self.assertEqual(self.desktop.read_text(), 'foreign')
        self.app.mkdir(parents=True, exist_ok=True)
        binary = self.app / 'deepseek-harness'
        binary.write_text('native')
        self.invoke(ok=False)
        self.invoke('uninstall', ok=False)
        self.assertEqual(binary.read_text(), 'native')

    def test_reject_bad_prefix_and_symlink_parents(self):
        for raw in ('', '/', 'relative', str(self.prefix / '..' / 'other')):
            for action in ('install', 'uninstall'):
                self.invoke(action, ok=False, prefix=raw)
        (self.prefix / 'lib').symlink_to(self.root)
        self.invoke(ok=False)
        self.assertFalse((self.root / 'deepseek-harness').exists())
        (self.prefix / 'lib').unlink()
        self.invoke()
        (self.app / 'resources').rename(self.root / 'saved')
        (self.app / 'resources').symlink_to(self.root / 'saved')
        self.invoke('uninstall', ok=False)
        self.assertEqual((self.root / 'saved/data').read_text(), 'old')
        self.assertTrue(self.marker.exists())

    def test_legacy_prefix_is_not_reused(self):
        old = self.prefix / 'deepseek-harness'
        old.write_text('legacy application')
        self.invoke(ok=False)
        self.assertEqual(old.read_text(), 'legacy application')
        self.assertFalse(self.app.exists())

    def test_no_takeover_when_native_launcher_appears(self):
        self.invoke()
        with patch.object(installer, 'SYSTEM', self.app), \
                patch.object(installer, 'NATIVE_LAUNCHER', self.launcher), \
                patch.object(os, 'geteuid', return_value=0), \
                patch.object(installer, 'check_directory'), \
                patch.dict(os.environ, PREFIX=str(self.app)), \
                patch.object(sys, 'argv', ['installer.py', 'uninstall']):
            with self.assertRaisesRegex(ValueError, 'native launcher'):
                installer.main()
        self.assertTrue(self.marker.exists())

    def test_corrupt_and_out_of_tree_manifest(self):
        self.invoke()
        self.marker.write_bytes(b'broken')
        self.invoke('uninstall', ok=False)
        for path in ['app/../../other program', 'app//absolute', 'bin/other', 'app/.install-manifest']:
            files = {'app/deepseek-harness': 'dummy', installer.LAUNCHER: 'dummy',
                     path: installer.fingerprint(self.sentinel)}
            self.marker.write_bytes(installer.record(self.app, files))
            self.invoke('uninstall', ok=False)
            self.assertTrue(self.launcher.is_symlink())

    def test_failed_upgrade_restores_old_install(self):
        self.invoke()
        original = self.marker.read_bytes()
        (self.tree / 'app/resources/data').write_text('new')
        link = os.link

        def fail_on_manifest(src, dst, **kwargs):
            if dst == self.marker:
                raise OSError('simulated failure')
            link(src, dst, **kwargs)

        with patch.object(installer, 'HERE', self.tree), patch.object(os, 'link', fail_on_manifest):
            with self.assertRaisesRegex(OSError, 'simulated failure'):
                installer.apply(self.app, self.prefix, True)
        self.assertEqual(self.marker.read_bytes(), original)
        self.assertEqual((self.app / 'resources/data').read_text(), 'old')
        self.invoke('uninstall')

    def test_system_layout_without_writing_to_it(self):
        with patch.object(os, 'geteuid', return_value=0):
            self.assertEqual(installer.layout('/opt/deepseek-harness'),
                             (Path('/opt/deepseek-harness'), Path('/usr/local')))


if __name__ == '__main__':
    unittest.main()
