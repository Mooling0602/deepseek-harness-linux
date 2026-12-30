#!/usr/bin/env bash
# Build tiny packages and check the actual metadata, filenames and upgrade
# order. Requires dpkg, dpkg-deb, vercmp (pacman), bsdtar and zstd.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
tmp=$(mktemp -d "${TMPDIR:-/tmp}/dsh-native-versions.XXXXXXXX")
trap 'rm -rf -- "${tmp:?}"' EXIT
export DSH_PACKAGE_WORK=$tmp/work
mkdir -p "$tmp/package"/{common,deb,pacman} "$tmp/app"
cp "$here"/{arch,release,stage-tree}.sh "$tmp/package/common/"
cp "$here/../deb/build.sh" "$tmp/package/deb/"
cp "$here/../pacman/build.sh" "$tmp/package/pacman/"
# Only the ELF machine byte is needed; no payload code runs during packaging.
printf '\177ELF%014d\076\000' 0 > "$tmp/app/deepseek-harness"
chmod +x "$tmp/app/deepseek-harness"

# Start with the last published versions, before the Debian encoding change.
previous_deb=0.4.0-rc.2-1
previous_arch=0.4.0rc2-1
check() {
  local official=$1 downstream=$2 expected_deb=$3 expected_arch=$4
  local artifact=$downstream deb arch
  if [[ $downstream == unreleased ]]; then artifact=$official; fi
  printf '{\n  "version": "%s"\n}\n' "$official" > "$tmp/package/common/version.json"
  printf '{\n  "version": "%s"\n}\n' "$downstream" > "$tmp/package/common/downstream-version.json"
  bash "$tmp/package/deb/build.sh" "$tmp/app" "$tmp/out" > /dev/null
  bash "$tmp/package/pacman/build.sh" "$tmp/app" "$tmp/out" > /dev/null
  local base=$tmp/out/deepseek-harness-$artifact-linux-x86_64
  deb=$(dpkg-deb -f "$base.deb" Version)
  arch=$(bsdtar -xOf "$base.pkg.tar.zst" .PKGINFO | sed -n 's/^pkgver = //p')
  printf '%s: Debian %s, Arch %s\n' "$artifact" "$deb" "$arch"
  [[ $deb == "$expected_deb" && $arch == "$expected_arch" ]]
  dpkg --compare-versions "$previous_deb" lt "$deb"
  [[ $(vercmp "$previous_arch" "$arch") == -1 ]]
  previous_deb=$deb
  previous_arch=$arch
}

check 0.4.1-alpha.1 unreleased      0.4.1~alpha.1   0.4.1alpha1-0
check 0.4.1-alpha.1 0.4.1-alpha.1-1 0.4.1~alpha.1-1 0.4.1alpha1-1
check 0.4.1-alpha.1 0.4.1-alpha.1-2 0.4.1~alpha.1-2 0.4.1alpha1-2
check 0.4.1-rc.1    0.4.1-rc.1-1    0.4.1~rc.1-1    0.4.1rc1-1
check 0.4.1         unreleased      0.4.1           0.4.1-0
check 0.4.1         0.4.1-1         0.4.1-1         0.4.1-1
