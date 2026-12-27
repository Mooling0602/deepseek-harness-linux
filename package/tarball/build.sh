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

source "$root/package/common/release.sh"
resolve_release_versions "$root"
version=$RELEASE_OFFICIAL_VERSION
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

archive=$(release_artifact_name "$arch_label" tar.zst)
name=${archive%.tar.zst}
mkdir -p "$work/tarball" "$out"
stage=$(mktemp -d "$work/tarball/build.XXXXXXXX")
trap 'rm -rf -- "${stage:?}"' EXIT
tree=$stage/$name
mkdir "$tree"
cp -a "$app" "$tree/app"

install -m 644 "$here/installer.py" "$tree/installer.py"
for action in install uninstall; do
  cat > "$tree/$action.sh" <<SCRIPT
#!/bin/sh
set -eu
exec python3 -I -B "\$(dirname -- "\$0")/installer.py" $action "\$@"
SCRIPT
  chmod 755 "$tree/$action.sh"
done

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

Keep this extracted directory for removal. Both scripts require Python 3.8+ on the host. Quit the app before upgrading or removing it.

Per user:   PREFIX="\$HOME/.local" ./install.sh
Run:        "\$HOME/.local/bin/deepseek-harness"
Remove:     PREFIX="\$HOME/.local" ./uninstall.sh

System:     sudo ./install.sh
Run:        deepseek-harness
Remove:     sudo ./uninstall.sh

The default install uses /opt/deepseek-harness and /usr/local. Do not mix it with a native package. A custom absolute PREFIX uses lib/deepseek-harness, bin and share below that prefix.

Updating from a previous tarball:
1. Quit the old app and open a terminal in the newly extracted directory.
2. If the old executable has a .install-manifest next to it, repeat the original install command above with the same user and PREFIX. No uninstall is needed.
3. If there is no manifest (including release 0.4.0-rc.1-1), do NOT run the old uninstaller: it deletes the entire prefix. Leave the old copy in place and use a fresh location without sudo:

   PREFIX="\$HOME/.local/opt/dsh-tarball" ./install.sh && "\$HOME/.local/opt/dsh-tarball/bin/deepseek-harness"

Use this full launcher path instead of an old shortcut. Repeat that command in the next archive to upgrade this copy. For other layouts see https://github.com/Mooling0602/deepseek-harness-linux/blob/main/package/README.md#updating-a-tarball

The application bundles Electron, Node.js, pnpm and Python. It still needs a graphical desktop and Electron's system libraries.
README

tar --zstd -cf "$stage/$archive" -C "$stage" "$name"
mv -fT -- "$stage/$archive" "$out/$archive"
echo "tarball: $out/$archive"
