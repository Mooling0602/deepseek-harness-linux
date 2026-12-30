#!/usr/bin/env bash
# Build a Debian/Ubuntu .deb from the assembled Desktop application tree.
#
# Usage: package/deb/build.sh [app-dir] [output-dir]
# Defaults: package/out/linux-unpacked and package/out.
# The payload architecture (x64 or arm64) is read from its launcher ELF.
# Requires: dpkg-deb (dpkg-dev on Debian/Ubuntu).
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)
app=${1:-$root/package/out/linux-unpacked}
out=${2:-$root/package/out}
work=${DSH_PACKAGE_WORK:-$root/package/.work}

source "$root/package/common/release.sh"
resolve_release_versions "$root"
version=$RELEASE_OFFICIAL_VERSION
if ! command -v dpkg-deb > /dev/null; then
  echo "deb: dpkg-deb is missing; run this on Debian/Ubuntu (apt install dpkg-dev)" >&2
  exit 1
fi

source "$root/package/common/arch.sh"
arch=$(payload_arch "$app")
case "$arch" in
  x64) deb_arch=amd64; arch_label=x86_64 ;;
  arm64) deb_arch=arm64; arch_label=aarch64 ;;
esac

# Debian sorts '~' before the end of a version, so 0.4.1~alpha.1-1 upgrades
# to 0.4.1-1. Only translate the first prerelease separator in control data;
# the artifact name and payload still use the official spelling.
deb_version=${version/-/\~}
if [ -n "$RELEASE_BUILD_NUMBER" ]; then
  deb_version=$deb_version-$RELEASE_BUILD_NUMBER
fi

stage=$work/deb/deepseek-harness_${version}_${deb_arch}
bash "$root/package/common/stage-tree.sh" "$app" "$stage"

mkdir -p "$stage/DEBIAN" "$out"
installed_kb=$(du -sk --exclude=DEBIAN "$stage" | cut -f1)

cat > "$stage/DEBIAN/control" <<CONTROL
Package: deepseek-harness
Version: $deb_version
Section: devel
Priority: optional
Architecture: $deb_arch
Installed-Size: $installed_kb
Depends: libgtk-3-0 | libgtk-3-0t64, libnotify4, libnss3, libxss1, libxtst6, libgbm1, libdrm2, libcups2, libxkbcommon0, libxcomposite1, libxdamage1, libxrandr2, libxfixes3, libatk1.0-0 | libatk1.0-0t64, libatk-bridge2.0-0 | libatk-bridge2.0-0t64, libpango-1.0-0, libcairo2, libatspi2.0-0, libsecret-1-0, xdg-utils,
 at-spi2-core, dbus, gstreamer1.0-tools, gstreamer1.0-plugins-base, gstreamer1.0-plugins-good, gstreamer1.0-pipewire, librsvg2-bin, xdg-desktop-portal
Recommends: libayatana-appindicator3-1 | libappindicator3-1
Maintainer: Mooling0602 <mooling0602@users.noreply.github.com>
Homepage: https://github.com/deepseek-ai/deepseek-harness
Description: Open-source agent harness and CLI developed by DeepSeek AI
 DeepSeek Harness desktop application: a self-contained Electron shell with
 its own Node.js, pnpm and Python runtimes, the dsh Host and Web UI, and the
 Linux Computer Use backend.
CONTROL

deb=$out/$(release_artifact_name "$arch_label" deb)
dpkg-deb --root-owner-group -Zxz --build "$stage" "$deb"
echo "deb: $deb"
