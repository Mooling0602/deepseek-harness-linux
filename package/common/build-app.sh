#!/usr/bin/env bash
# Build the portable Desktop application directory shared by every distro package.
#
# The scripts under package/{deb,rpm,pacman,appimage,tarball} package one
# directory: the application tree produced here. The tree is the upstream
# Electron application with its self-contained runtime (Electron, Node, pnpm,
# Python and the dsh payload), assembled by the upstream packaging pipeline, so
# it runs on any Linux x86_64 distribution without Nix.
#
# Two changes apply on top of the upstream build:
#
#   1. `asar: false`. The Linux behaviour patches under src/ rewrite the shipped
#      main process bundle (`resources/app/lib/main.js`) and assemble a Linux
#      Computer Use bundle into `resources/app/dsh`; both need the application
#      tree on disk rather than inside an asar archive. The upstream build is
#      pinned by version.json, so the two substitutions below match exactly one
#      anchor each and fail the build if the source layout moves.
#
#   2. The Linux patches themselves: desktop-shell-patch.mjs,
#      desktop-window-glass.mjs and desktop-menu-locale.mjs (see their headers
#      for what each one restores), plus the Computer Use bundle wired by
#      desktop-cua-linux.mjs.
#
# Requirements: Linux x86_64, Node 24 (with corepack), curl, tar and network
# access. The upstream pipeline downloads Electron and the pinned Python/Node
# runtimes from their release feeds.
#
# Usage: package/common/build-app.sh
# Result: package/out/linux-unpacked (plus package/out/.build-info).
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)
work=${DSH_PACKAGE_WORK:-$root/package/.work}
out=${DSH_PACKAGE_OUT:-$root/package/out}
version_file=$here/version.json

json() {
  node -e 'process.stdout.write(String(require(process.argv[1])[process.argv[2]]))' "$version_file" "$1"
}

version=$(json version)
rev=$(json rev)
src_sha=$(json srcSha256)
pnpm_version=$(json pnpmVersion)
cua_rev=$(json cuaRev)
cua_sha=$(json cuaSha256)

src=$work/src
archive=$work/deepseek-harness-$rev.tar.gz

if [ ! -d "$src" ]; then
  mkdir -p "$work"
  if [ ! -f "$archive" ]; then
    echo "build-app: downloading deepseek-harness $version ($rev)"
    curl -fsSL --retry 3 -o "$archive.part" "https://codeload.github.com/deepseek-ai/deepseek-harness/tar.gz/$rev"
    mv "$archive.part" "$archive"
  fi
  actual=$(sha256sum "$archive" | cut -d' ' -f1)
  if [ "$actual" != "$src_sha" ]; then
    echo "build-app: source archive checksum mismatch: $actual != $src_sha" >&2
    exit 1
  fi
  tar -xzf "$archive" -C "$work"
  mv "$work/deepseek-harness-$rev" "$src"
fi

# Keep every cache the build writes inside the work directory, so a checkout
# never grows build state outside package/.
export COREPACK_HOME=${COREPACK_HOME:-$work/corepack}
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
export XDG_CACHE_HOME=$work/xdg/cache
export XDG_CONFIG_HOME=$work/xdg/config
export XDG_STATE_HOME=$work/xdg/state
export CI=true
export DSH_TELEMETRY_DISABLED=1
export DSH_CLIENT_COMMIT_HASH=$rev
export DSH_DESKTOP_TARGET_PLATFORM=linux
export DSH_DESKTOP_TARGET_ARCH=x64
export DSH_DESKTOP_APP_ID=com.deepseek.harness
export DSH_DESKTOP_PACKAGE_CACHE_DIR=$work/desktop-cache
mkdir -p "$XDG_CACHE_HOME" "$XDG_CONFIG_HOME" "$XDG_STATE_HOME" "$work/desktop-cache"

pnpm() {
  corepack "pnpm@$pnpm_version" "$@"
}

# The application tree must stay on disk for the patches below.
patch_source() {
  local config=$src/apps/desktop/scripts/electron-builder-config.mjs
  if grep -q '    asar: true,' "$config"; then
    sed -i 's/^    asar: true,$/    asar: false,/' "$config"
  fi
  grep -q '    asar: false,' "$config" || {
    echo "build-app: no asar setting in electron-builder-config.mjs to patch" >&2
    exit 1
  }

  local smoke=$src/apps/desktop/scripts/smoke-packaged-runtime.ts
  if grep -q "join(resources, 'app.asar', 'dsh')" "$smoke"; then
    sed -i "s|join(resources, 'app.asar', 'dsh')|join(resources, 'app', 'dsh')|" "$smoke"
  fi
  grep -q "join(resources, 'app', 'dsh')" "$smoke" || {
    echo "build-app: smoke runtime path does not address resources/app/dsh" >&2
    exit 1
  }

  # The Host CLI locates the bundled runtime beside the archive that holds the
  # dsh tree: an app.asar archive in the upstream layout, the application
  # directory itself in this unpacked layout. Accept both so the packaged CLI
  # keeps finding resources/runtime.
  node "$here/host-cli-patch.mjs" "$src/apps/desktop-host/src/cli.ts"
}

patch_source

cd "$src"
echo "build-app: installing workspace dependencies (pnpm $pnpm_version)"
pnpm install --frozen-lockfile --store-dir "$work/pnpm-store"

echo "build-app: building and assembling the Desktop payload"
pnpm --filter @deepseek-ai/dsh-desktop run package:linux:x64:local -- --dir

unpacked=$src/apps/desktop/.desktop-build/targets/linux-x64/unsigned-artifacts/linux-unpacked
if [ ! -x "$unpacked/deepseek-harness" ]; then
  echo "build-app: packaging pipeline left no linux-unpacked tree at $unpacked" >&2
  exit 1
fi

rm -rf "$out/linux-unpacked"
mkdir -p "$out"
cp -a "$unpacked" "$out/linux-unpacked"

app=$out/linux-unpacked/resources/app
if [ ! -f "$app/lib/main.js" ]; then
  echo "build-app: expected $app/lib/main.js; upstream changed the shell layout" >&2
  exit 1
fi

echo "build-app: applying Linux shell patches"
node "$root/src/desktop-shell-patch.mjs" "$app/lib/main.js"
node "$root/src/desktop-window-glass.mjs" "$app/lib/main.js"
node "$root/src/desktop-menu-locale.mjs" "$app/lib/main.js"

if [ "${DSH_PACKAGE_CUA:-1}" = "1" ]; then
  echo "build-app: wiring the Linux Computer Use backend"
  cua_dir=$work/dsh-cua-linux-$cua_rev
  cua_archive=$work/dsh-cua-linux-$cua_rev.tar.gz
  if [ ! -d "$cua_dir" ]; then
    if [ ! -f "$cua_archive" ]; then
      curl -fsSL --retry 3 -o "$cua_archive.part" \
        "https://codeload.github.com/Mooling0602/dsh-cua-linux/tar.gz/$cua_rev"
      mv "$cua_archive.part" "$cua_archive"
    fi
    actual=$(sha256sum "$cua_archive" | cut -d' ' -f1)
    if [ "$actual" != "$cua_sha" ]; then
      echo "build-app: CUA backend archive checksum mismatch: $actual != $cua_sha" >&2
      exit 1
    fi
    tar -xzf "$cua_archive" -C "$work"
  fi
  node --expose-internals "$here/cua-linux.mjs" "$out/linux-unpacked" \
    "$cua_dir" "$src/packages/experimental/cua" "$work/cua-work"
else
  echo "build-app: skipping the Linux Computer Use backend (DSH_PACKAGE_CUA=0)"
fi

printf '%s\n' "$version $rev" > "$out/.build-info"

echo "build-app: assembled $out/linux-unpacked ($(du -sh "$out/linux-unpacked" | cut -f1))"
