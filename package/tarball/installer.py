"""Shared installer for the extracted Linux tarball (Python 3.8+, stdlib only)."""

import errno
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import sys
import tempfile


HERE = Path(__file__).resolve().parent
SYSTEM = Path('/opt/deepseek-harness')
NATIVE_LAUNCHER = Path('/usr/bin/deepseek-harness')
MARKER = '.install-manifest'
FORMAT = 'deepseek-harness-linux/tarball-v1'
LAUNCHER = 'bin/deepseek-harness'
DESKTOP = 'share/applications/deepseek-harness.desktop'
ICON = 'share/icons/hicolor/512x512/apps/deepseek-harness.png'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def layout(raw):
    prefix = Path(raw)
    require(prefix.is_absolute() and prefix.anchor == '/' and prefix != Path('/')
            and '..' not in prefix.parts, 'PREFIX must be an absolute, non-root path without ..')
    # Exec uses desktop-entry quoting and field codes, not shell quoting.
    require(not any(c in raw for c in '"\\$`%\n\r\t'), 'unsupported character in PREFIX')
    if prefix == SYSTEM:
        require(os.geteuid() == 0, 'use sudo for a system install, or set PREFIX as your user')
        return SYSTEM, Path('/usr/local')
    return prefix / 'lib/deepseek-harness', prefix


def check_directory(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return
    require(stat.S_ISDIR(info.st_mode), f'not a real directory: {path}')
    if os.geteuid() == 0:
        require(info.st_uid == 0 and (not info.st_mode & 0o022 or info.st_mode & stat.S_ISVTX),
                f'unsafe directory for root; install as your normal user instead: {path}')


def fingerprint(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return None
    identity = f'{info.st_uid}:{stat.S_IMODE(info.st_mode):o}:'
    if stat.S_ISLNK(info.st_mode):
        return identity + 'link:' + os.readlink(path)
    require(stat.S_ISREG(info.st_mode), f'not a regular file or link: {path}')
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return identity + 'sha256:' + digest.hexdigest()


def record(app, files):
    body = json.dumps([FORMAT, str(app), files], sort_keys=True).encode()
    return hashlib.sha256(body).hexdigest().encode() + b'\n' + body + b'\n'


def installed(app, installing):
    marker = app / MARKER
    if not app.exists():
        require(installing, f'no tarball installation at {app}')
        return {}
    require(app.stat().st_uid == os.geteuid(), f'wrong installation owner: {app}')
    require(not marker.is_symlink() and marker.is_file() and marker.stat().st_uid == os.geteuid(),
            f'no owned manifest at {app}; do not mix native packages or legacy installations')
    data = marker.read_bytes()
    # The checksum detects accidental edits. Independently constrain every name below.
    _, _, files = json.loads(data.partition(b'\n')[2])
    require(isinstance(files, dict) and 'app/deepseek-harness' in files and LAUNCHER in files
            and record(app, files) == data, f'invalid or misplaced manifest: {marker}')
    return files


def sources(app):
    payload = HERE / 'app'
    require(not payload.is_symlink() and (payload / 'deepseek-harness').is_file()
            and os.access(payload / 'deepseek-harness', os.X_OK)
            and not (payload / 'deepseek-harness').is_symlink(), 'missing application executable')
    files = {LAUNCHER: str(app / 'deepseek-harness')}
    text = (HERE / 'deepseek-harness.desktop').read_text(encoding='utf-8')
    files[DESKTOP] = text.replace('Exec=/opt/deepseek-harness/deepseek-harness %U',
                                  f'Exec="{app}/deepseek-harness" %U').encode()
    icon = HERE / 'deepseek-harness.png'
    if icon.is_file():
        require(not icon.is_symlink(), f'unexpected icon link: {icon}')
        files[ICON] = icon

    def scan(directory):
        for path in directory.iterdir():
            name = str(path.relative_to(HERE))
            mode = path.lstat().st_mode
            if stat.S_ISDIR(mode):
                files[name] = None
                scan(path)
            elif stat.S_ISLNK(mode):
                files[name] = os.readlink(path)
            else:
                require(stat.S_ISREG(mode), f'unsupported payload entry: {path}')
                files[name] = path

    scan(payload)
    return files


def destination(name, app, prefix):
    if name in (LAUNCHER, DESKTOP, ICON):
        return prefix / name
    parts = name.split('/')
    require(len(parts) > 1 and parts[0] == 'app' and parts[1] != MARKER
            and not {'', '.', '..'}.intersection(parts), f'invalid manifest path: {name}')
    return app.joinpath(*parts[1:])


def stage(source, target, sandbox):
    if isinstance(source, str):
        target.symlink_to(source)
    elif isinstance(source, bytes):
        target.write_bytes(source)
        target.chmod(0o644)
    else:
        shutil.copyfile(source, target)
        mode = 0o755 if source.stat().st_mode & 0o111 else 0o644
        target.chmod(0o4755 if sandbox and os.geteuid() == 0 else mode)


def apply(app, prefix, installing):
    old = installed(app, installing)
    new = sources(app) if installing else {}
    targets = {n: destination(n, app, prefix) for n in old.keys() | new.keys()}
    # Check parents top-down before reading or changing any destination. In
    # particular, never follow a substituted directory link outside the tree.
    parents = {p for target in targets.values() for p in target.parents}
    for parent in sorted(parents, key=lambda p: len(p.parts)):
        check_directory(parent)

    owned = set()
    dirs = set()
    for name, path in targets.items():
        if old.get(name) == 'dir' or (name in new and new[name] is None):
            require(name.startswith('app/') and old.get(name, 'dir') == 'dir'
                    and new.get(name) is None, f'file/directory conflict: {path}')
            check_directory(path)
            require(name in old or not path.exists(), f'unmanaged directory: {path}')
            dirs.add(name)
            continue
        current = fingerprint(path)
        if current is None:
            continue
        if current == old.get(name):
            owned.add(name)
        elif name in new:
            raise ValueError(f'refusing to overwrite an unmanaged or modified file: {path}')
        else:
            print(f'keeping modified file: {path}', file=sys.stderr)

    # Stage next to the destinations (the application and /usr/local may be
    # on different filesystems). Publish the manifest last. Retain backups
    # until all renames succeed, including when removing stale upgrade files.
    marker = app / MARKER
    targets[MARKER] = marker
    if old:
        owned.add(MARKER)
    work = {}
    pending = {}
    backups = {}
    published = []
    created = []
    try:
        def workspace(name):
            base = app if name.startswith('app/') or name == MARKER else targets[name].parent
            if base not in work:
                base.mkdir(parents=True, exist_ok=True)
                work[base] = Path(tempfile.mkdtemp(prefix='.dsh-', dir=base))
            return work[base]

        if installing:
            if not old:
                app.mkdir(parents=True)
                created.append(app)
            files = {}
            for name, src in new.items():
                if src is None:
                    files[name] = 'dir'
                    if not targets[name].exists():
                        targets[name].mkdir()
                        created.append(targets[name])
                    continue
                temp = workspace(name) / f'new-{len(pending)}'
                stage(src, temp, name == 'app/chrome-sandbox')
                files[name] = fingerprint(temp)
                pending[name] = temp
            pending[MARKER] = workspace(MARKER) / 'manifest'
            pending[MARKER].write_bytes(record(app, files))

        for name in owned:
            backup = workspace(name) / f'old-{len(backups)}'
            targets[name].rename(backup)
            backups[name] = backup
        for name, temp in pending.items():
            # Unlike replace(), link() fails if a destination has reappeared.
            os.link(temp, targets[name], follow_symlinks=False)
            published.append(name)
    except BaseException:
        for name in reversed(published):
            targets[name].unlink()
        for name, backup in backups.items():
            backup.rename(targets[name])
        for folder in work.values():
            shutil.rmtree(folder)
        for directory in reversed(created):
            directory.rmdir()
        raise
    for folder in work.values():
        shutil.rmtree(folder)
    obsolete = [targets[n] for n in dirs - new.keys()]
    if not installing:
        obsolete.append(app)
    for directory in sorted(obsolete, key=lambda p: -len(p.parts)):
        try:
            directory.rmdir()
        except OSError as exc:
            if exc.errno not in (errno.ENOTEMPTY, errno.ENOENT):
                raise


def main():
    require(sys.argv[1:] in (['install'], ['uninstall']), 'expected install or uninstall; set PREFIX via the environment')
    installing = sys.argv[1] == 'install'
    app, prefix = layout(os.environ.get('PREFIX', str(SYSTEM)))
    for parent in reversed(app.parents):
        check_directory(parent)
    if app == SYSTEM:
        require(not NATIVE_LAUNCHER.is_symlink() and not NATIVE_LAUNCHER.exists(),
                'native launcher detected; check your package manager before continuing')
    else:
        legacy = prefix / 'deepseek-harness'
        require(not legacy.is_symlink() and not legacy.is_file(),
                f'possible legacy installation at {prefix}; back it up and migrate manually')
    if installing:
        app.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(app.parent, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        check_directory(app)
        apply(app, prefix, installing)
    finally:
        os.close(fd)
    print(f'{"installed" if installing else "removed"} {app}')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, TypeError) as error:
        sys.exit(f'tarball: {error}')
