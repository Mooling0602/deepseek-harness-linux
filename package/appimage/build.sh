#!/usr/bin/env bash
# Build an AppImage from the assembled Desktop application tree.
#
# The AppImage embeds the whole application directory (Electron and the pinned
# Node/pnpm/Python runtimes), so it runs on any glibc Linux x86_64 distribution
# or aarch64 distribution without installing dependencies.
#
# Usage: package/appimage/build.sh [app-dir] [output-dir]
# Defaults: package/out/linux-unpacked and package/out.
# The payload architecture (x64 or arm64) is read from its launcher ELF.
# Requires: appimagetool on PATH, or network access to download the pinned
# release into package/.work.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)
app=${1:-$root/package/out/linux-unpacked}
out=${2:-$root/package/out}
work=${DSH_PACKAGE_WORK:-$root/package/.work}

version=$(sed -n 's/^  "version": "\([^"]*\)",$/\1/p' "$root/package/common/version.json")
if [ -z "$version" ]; then
  echo "appimage: cannot read version from package/common/version.json" >&2
  exit 1
fi

source "$root/package/common/arch.sh"
arch=$(payload_arch "$app")
appimagetool_version=1.9.1
case "$arch" in
  x64)
    appimage_arch=x86_64
    appimagetool_asset=appimagetool-x86_64.AppImage
    appimagetool_sha256=ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0
    ;;
  arm64)
    appimage_arch=aarch64
    appimagetool_asset=appimagetool-aarch64.AppImage
    appimagetool_sha256=f0837e7448a0c1e4e650a93bb3e85802546e60654ef287576f46c71c126a9158
    ;;
esac

if command -v appimagetool > /dev/null; then
  tool=$(command -v appimagetool)
else
  tool=$work/$appimagetool_asset
  if [ ! -x "$tool" ]; then
    mkdir -p "$work"
    curl -fsSL --retry 3 -o "$tool.part" \
      "https://github.com/AppImage/appimagetool/releases/download/$appimagetool_version/$appimagetool_asset"
    mv "$tool.part" "$tool"
    chmod +x "$tool"
  fi
  actual=$(sha256sum "$tool" | cut -d' ' -f1)
  if [ "$actual" != "$appimagetool_sha256" ]; then
    echo "appimage: appimagetool checksum mismatch: $actual != $appimagetool_sha256" >&2
    exit 1
  fi
fi

appdir=$work/appimage/DeepSeek-Harness.AppDir
rm -rf "$appdir"
mkdir -p "$appdir" "$out"
cp -a "$app/." "$appdir/"

cat > "$appdir/AppRun" <<'APPRUN'
#!/bin/sh
here=$(dirname "$(readlink -f "$0")")
exec "$here/deepseek-harness" "$@"
APPRUN
chmod 755 "$appdir/AppRun"

if [ -f "$appdir/resources/icon.png" ]; then
  cp "$appdir/resources/icon.png" "$appdir/deepseek-harness.png"
  ln -sf deepseek-harness.png "$appdir/.DirIcon"
fi

cat > "$appdir/deepseek-harness.desktop" <<'ENTRY'
[Desktop Entry]
Type=Application
Name=DeepSeek Harness
GenericName=AI Agent Harness
Comment=Open-source agent harness and CLI developed by DeepSeek AI
Exec=deepseek-harness %U
Icon=deepseek-harness
Terminal=false
Categories=Development;Utility;
Keywords=dsh;deepseek;agent;harness;
StartupWMClass=DeepSeek Harness
MimeType=x-scheme-handler/dsh;
ENTRY

# The static AppImage runtime needs no libfuse2; extract-and-run only matters
# when the build host has no FUSE for running appimagetool itself.
export APPIMAGE_EXTRACT_AND_RUN=${APPIMAGE_EXTRACT_AND_RUN:-1}
export ARCH=$appimage_arch

outfile=$out/DeepSeek-Harness-$version-$appimage_arch.AppImage
rm -f "$outfile"
"$tool" --no-appstream "$appdir" "$outfile"
echo "appimage: $outfile"
