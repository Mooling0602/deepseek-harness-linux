#!/usr/bin/env bash
# Build a Fedora/RHEL .rpm from the assembled Desktop application tree.
#
# Usage: package/rpm/build.sh [app-dir] [output-dir]
# Defaults: package/out/linux-unpacked and package/out.
# The payload architecture (x64 or arm64) is read from its launcher ELF.
# Requires: rpmbuild (rpm-build on Fedora, rpm on Debian/Ubuntu).
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)
app=${1:-$root/package/out/linux-unpacked}
out=${2:-$root/package/out}
work=${DSH_PACKAGE_WORK:-$root/package/.work}

source "$root/package/common/release.sh"
resolve_release_versions "$root"
version=$RELEASE_OFFICIAL_VERSION
if ! command -v rpmbuild > /dev/null; then
  echo "rpm: rpmbuild is missing; run this on Fedora/RHEL (dnf install rpm-build) or install rpm" >&2
  exit 1
fi

source "$root/package/common/arch.sh"
arch=$(payload_arch "$app")
case "$arch" in
  x64) rpm_arch=x86_64; arch_label='x86_64' ;;
  arm64) rpm_arch=aarch64; arch_label='aarch64' ;;
esac

stage=$work/rpm/stage
bash "$root/package/common/stage-tree.sh" "$app" "$stage"

# RPM versions cannot contain '-': 0.3.0-rc.4 becomes Version 0.3.0 with the
# pre-release suffix in Release, which sorts below the final 0.3.0 package.
rpm_version=${version%%-*}
if [ "$rpm_version" = "$version" ]; then
  rpm_release=1
else
  pre=${version#*-}
  rpm_release="0.1.${pre//./}"
fi
# RPM's native Release component carries the downstream build number; Version
# remains the normalized official version and the payload is left untouched.
if [ -n "$RELEASE_BUILD_NUMBER" ]; then
  rpm_release=$rpm_release.$RELEASE_BUILD_NUMBER
fi
changelog_date=$(LC_ALL=C date '+%a %b %d %Y')

topdir=$work/rpm/topdir
rm -rf "$topdir"
mkdir -p "$topdir"/{BUILD,BUILDROOT,RPMS,SOURCES,SPECS,SRPMS} "$out"

spec=$topdir/SPECS/deepseek-harness.spec
cat > "$spec" <<SPEC
# The bundled Electron runtime and prebuilt addons keep RPATHs from their
# build machines, so the Fedora rpath check would reject them.
%global __brp_check_rpaths %{nil}
# The bundled Python runtime ships scripts with its own shebangs; Fedora's
# shebang mangling only accepts absolute /usr/bin paths.
%global __brp_mangle_shebangs %{nil}
Name: deepseek-harness
Version: $rpm_version
Release: $rpm_release
Summary: Open-source agent harness and CLI developed by DeepSeek AI
License: MIT
URL: https://github.com/deepseek-ai/deepseek-harness
BuildArch: $rpm_arch
Requires: gtk3
Requires: nss
Requires: alsa-lib
Requires: libXScrnSaver
Requires: mesa-libgbm
Requires: libdrm
Requires: at-spi2-core
Requires: libsecret
Requires: xdg-utils
Requires: libnotify
Requires: (libatk or atk)
Requires: (libcups or cups-libs)
Requires: libxkbcommon
Requires: libXcomposite
Requires: libXdamage
Requires: libXrandr
Requires: libXfixes
Requires: pango
Requires: cairo
Requires: python3
Requires: libxkbcommon-utils
Requires: fontconfig
Requires: grim
Requires: sway
Requires: dbus-daemon
Requires: at-spi2-core
Requires: gstreamer1
Requires: gstreamer1-plugins-base
Requires: gstreamer1-plugins-good
Requires: pipewire-gstreamer
Requires: librsvg2-tools
Requires: xdg-desktop-portal
Recommends: libappindicator-gtk3
AutoReqProv: no

%description
DeepSeek Harness desktop application: a self-contained Electron shell with its
own Node.js, pnpm and Python runtimes, the dsh Host and Web UI, and the Linux
Computer Use backend.

%install
mkdir -p %{buildroot}
cp -a %{stage}/. %{buildroot}/

%files
/opt/deepseek-harness
/usr/bin/deepseek-harness
/usr/share/applications/deepseek-harness.desktop
/usr/share/icons/hicolor/512x512/apps/deepseek-harness.png

%changelog
* $changelog_date Mooling0602 <mooling0602@users.noreply.github.com> - $rpm_version-$rpm_release
- Package the upstream $version Desktop application for Linux $arch_label.
SPEC

rpmbuild -bb --define "_topdir $topdir" --define "_tmppath ${TMPDIR:-/tmp}" \
  --define "stage $stage" "$spec" > /dev/null
built=$(find "$topdir/RPMS" -name 'deepseek-harness-*.rpm' -type f | head -n 1)
if [ -z "$built" ]; then
  echo "rpm: rpmbuild produced no package" >&2
  exit 1
fi
artifact=$out/$(release_artifact_name "$arch_label" rpm)
cp "$built" "$artifact"
echo "rpm: $artifact"
