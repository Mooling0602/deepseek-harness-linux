#!/usr/bin/env bash
# Build a portable .tar.zst tarball from the assembled Desktop application tree.
#
# The archive unpacks to a directory that installs itself with ./install.sh;
# the application directory inside it is the same self-contained tree the
# packages install under /opt/deepseek-harness.
#
# Usage: package/tarball/build.sh [app-dir] [output-dir]
# Defaults: package/out/linux-unpacked and package/out.
# The payload architecture (x64 or arm64) is read from its launcher ELF.
# Requires: tar with zstd support, or zstd on PATH.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)
app=${1:-$root/package/out/linux-unpacked}
out=${2:-$root/package/out}
work=${DSH_PACKAGE_WORK:-$root/package/.work}

version=$(sed -n 's/^  "version": "\([^"]*\)",$/\1/p' "$root/package/common/version.json")
if [ -z "$version" ]; then
  echo "tarball: cannot read version from package/common/version.json" >&2
  exit 1
fi
if [ ! -x "$app/deepseek-harness" ]; then
  echo "tarball: $app is not a Desktop application tree; build it with package/common/build-app.sh" >&2
  exit 1
fi

source "$root/package/common/arch.sh"
arch=$(payload_arch "$app")
case "$arch" in
  x64) arch_label=x86_64 ;;
  arm64) arch_label=aarch64 ;;
esac

name=deepseek-harness-$version-linux-$arch
tree=$work/tarball/$name
rm -rf "$tree"
mkdir -p "$tree" "$out"
cp -a "$app" "$tree/app"

cat > "$tree/install.sh" <<'INSTALL'
#!/bin/sh
# Install DeepSeek Harness for all users. Run as root.
#   ./install.sh                install under /opt/deepseek-harness
#   PREFIX=... ./install.sh     install under another prefix
set -eu

here=$(cd "$(dirname "$0")" && pwd)
prefix=${PREFIX:-/opt/deepseek-harness}
case "$prefix" in
  /*) ;;
  *) echo "install.sh: PREFIX must be an absolute path" >&2; exit 1 ;;
esac
if [ "$prefix" = /opt/deepseek-harness ]; then
  bindir=/usr/local/bin
  datadir=/usr/local/share
else
  bindir=$prefix/bin
  datadir=$prefix/share
fi
binary=$prefix/deepseek-harness

if [ "$(id -u)" -ne 0 ] && [ "$bindir" = /usr/local/bin ]; then
  echo "install.sh: installing under /opt needs root; run with sudo, or set PREFIX" >&2
  exit 1
fi

mkdir -p "$prefix" "$bindir"
cp -a "$here/app/." "$prefix/"
if [ "$(id -u)" -eq 0 ]; then
  chown root:root "$prefix/chrome-sandbox" 2>/dev/null || true
fi
chmod 4755 "$prefix/chrome-sandbox" 2>/dev/null || true

ln -sf "$binary" "$bindir/deepseek-harness"

if [ -f "$here/deepseek-harness.desktop" ]; then
  desktop=$datadir/applications/deepseek-harness.desktop
  mkdir -p "$datadir/applications"
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      Exec=*) printf 'Exec="%s" %%U\n' "$binary" ;;
      *) printf '%s\n' "$line" ;;
    esac
  done < "$here/deepseek-harness.desktop" > "$desktop"
  chmod 644 "$desktop"
fi
if [ -f "$here/deepseek-harness.png" ]; then
  install -D -m 644 "$here/deepseek-harness.png" "$datadir/icons/hicolor/512x512/apps/deepseek-harness.png"
fi

echo "installed $prefix/deepseek-harness"
INSTALL
chmod 755 "$tree/install.sh"

cat > "$tree/uninstall.sh" <<'UNINSTALL'
#!/bin/sh
# Remove an installation created by install.sh.
set -eu

prefix=${PREFIX:-/opt/deepseek-harness}
case "$prefix" in
  /*) ;;
  *) echo "uninstall.sh: PREFIX must be an absolute path" >&2; exit 1 ;;
esac
if [ "$prefix" = /opt/deepseek-harness ]; then
  bindir=/usr/local/bin
  datadir=/usr/local/share
else
  bindir=$prefix/bin
  datadir=$prefix/share
fi
rm -rf "$prefix"
rm -f "$bindir/deepseek-harness"
rm -f "$datadir/applications/deepseek-harness.desktop"
rm -f "$datadir/icons/hicolor/512x512/apps/deepseek-harness.png"
echo "removed $prefix"
UNINSTALL
chmod 755 "$tree/uninstall.sh"

cat > "$tree/deepseek-harness.desktop" <<'ENTRY'
[Desktop Entry]
Type=Application
Name=DeepSeek Harness
GenericName=AI Agent Harness
Comment=Open-source agent harness and CLI developed by DeepSeek AI
Exec=/opt/deepseek-harness/deepseek-harness %U
Icon=deepseek-harness
Terminal=false
Categories=Development;Utility;
Keywords=dsh;deepseek;agent;harness;
StartupWMClass=DeepSeek Harness
MimeType=x-scheme-handler/dsh;
ENTRY

if [ -f "$app/resources/icon.png" ]; then
  cp "$app/resources/icon.png" "$tree/deepseek-harness.png"
fi

cat > "$tree/README.txt" <<README
DeepSeek Harness $version for Linux $arch_label

Install:    sudo ./install.sh
Custom:     PREFIX=/absolute/path ./install.sh
Remove:     sudo ./uninstall.sh (or PREFIX=/absolute/path ./uninstall.sh)
Run:        deepseek-harness

The application in app/ is self-contained: Electron and the Node.js, pnpm and
Python runtimes the dsh Host uses are all bundled, so the only host
requirements are the usual Electron X11/Wayland libraries.
README

archive=$out/$name.tar.zst
rm -f "$archive"
tar --zstd -cf "$archive" -C "$work/tarball" "$name"
echo "tarball: $archive"
