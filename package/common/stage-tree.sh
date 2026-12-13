#!/usr/bin/env bash
# Stage the Desktop payload as the FHS tree the deb, rpm and pacman packages
# install. One layout for all three: the self-contained application under
# /opt/deepseek-harness, a command symlink, a desktop entry and its icon.
#
# Usage: package/common/stage-tree.sh <app-dir> <stage-dir>
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
app=${1:?usage: stage-tree.sh <app-dir> <stage-dir>}
stage=${2:?usage: stage-tree.sh <app-dir> <stage-dir>}

if [ ! -x "$app/deepseek-harness" ]; then
  echo "stage-tree: $app is not a Desktop application tree (no deepseek-harness executable)" >&2
  echo "stage-tree: build it first with package/common/build-app.sh" >&2
  exit 1
fi

rm -rf "$stage"
mkdir -p "$stage/opt/deepseek-harness" "$stage/usr/bin" \
  "$stage/usr/share/applications" "$stage/usr/share/icons/hicolor/512x512/apps"

cp -a "$app/." "$stage/opt/deepseek-harness/"
ln -s /opt/deepseek-harness/deepseek-harness "$stage/usr/bin/deepseek-harness"

# Electron's setuid sandbox helper must stay setuid root; dpkg, rpm and
# libarchive all record the mode from this file.
if [ -f "$stage/opt/deepseek-harness/chrome-sandbox" ]; then
  chmod 4755 "$stage/opt/deepseek-harness/chrome-sandbox"
fi

if [ -f "$app/resources/icon.png" ]; then
  cp "$app/resources/icon.png" "$stage/usr/share/icons/hicolor/512x512/apps/deepseek-harness.png"
fi

cat > "$stage/usr/share/applications/deepseek-harness.desktop" <<'ENTRY'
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

echo "stage-tree: staged $(du -sh "$stage" | cut -f1) at $stage"
