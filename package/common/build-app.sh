#!/usr/bin/env bash
# Build the portable Desktop application directory shared by every distro package.
#
# The scripts under package/{deb,rpm,pacman,appimage,tarball} package one
# directory: the application tree produced here. The tree is the upstream
# Electron application with its self-contained runtime (Electron, Node, pnpm,
# Python and the dsh payload), assembled by the upstream packaging pipeline, so
# it runs on Linux x86_64 or aarch64 distributions without Nix.
#
# These changes apply on top of the upstream build:
#
#   1. `asar: false`. The Linux behaviour patches under src/ rewrite the shipped
#      main process bundle (`resources/app/lib/main.js`) and wire the Linux
#      Computer Use backend into `resources/app/dsh`; both need the application
#      tree on disk rather than inside an asar archive. The upstream build is
#      pinned by version.json, so the two substitutions below match exactly one
#      anchor each and fail the build if the source layout moves.
#
#   2. The Linux patches themselves: desktop-shell-patch.mjs,
#      desktop-window-glass.mjs, desktop-menu-locale.mjs and
#      desktop-titlebar.mjs (see their headers for what each one restores),
#      plus the Computer Use bundle wired by cua-linux.mjs.
#
#   3. The pinned upstream packaging scripts are widened from linux-x64 to
#      linux-arm64 as well by linux-target-patch.mjs. On arm64 that patch also
#      gives the runtime sharp's WebAssembly backend, because the Electron-safe
#      native sharp fork upstream uses has no arm64 build.
#
#   4. The packaging script reads the pinned upstream revision from the
#      environment because a source archive has no .git, and the bwrap profile
#      re-exposes an AppImage's /tmp mount inside the workspace-write sandbox.
#
# Requirements: a Linux host of the target architecture (x86_64 for x64,
# aarch64 for arm64), the pinned Node version (with corepack), a Rust toolchain
# (cargo and rustc) with a C linker for the CUA driver, curl, tar and network
# access. Set DSH_CUA_SOURCE to a local CUA checkout to build that checkout
# instead of the pinned backend archive.
# DSH_PACKAGE_ARCH defaults to the host architecture. The upstream pipeline
# downloads Electron and the pinned Python/Node runtimes from their release
# feeds.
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
node_version=$(json nodeVersion)
cua_rev=$(json cuaRev)
cua_sha=$(json cuaSha256)

host_node=$(node -p 'process.versions.node')
if [ "$host_node" != "$node_version" ]; then
  echo "build-app: Node.js $node_version is required (found $host_node)" >&2
  exit 1
fi

case "${DSH_PACKAGE_ARCH:-$(node -p 'process.arch')}" in
  x64 | x86_64 | amd64) arch=x64 ;;
  arm64 | aarch64) arch=arm64 ;;
  *)
    echo "build-app: unsupported DSH_PACKAGE_ARCH value; use x64 or arm64" >&2
    exit 1
    ;;
esac
host_arch=$(node -p 'process.arch')
if [ "$host_arch" != "$arch" ]; then
  echo "build-app: the $arch payload must be built on a Linux $arch host (this one is $host_arch)" >&2
  exit 1
fi
if [ "${DSH_PACKAGE_CUA:-1}" = "1" ] && ! command -v cargo > /dev/null 2>&1; then
  echo "build-app: cargo is required to build the Rust Computer Use driver" >&2
  exit 1
fi

src=$work/src
archive=$work/deepseek-harness-$rev.tar.gz

# A work tree left by an earlier pin is stale; source trees are cheap to
# re-extract and must never quietly build the previous upstream revision.
if [ ! -f "$src/.dsh-package-rev" ] || [ "$(cat "$src/.dsh-package-rev")" != "$rev" ]; then
  rm -rf "$src"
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
  printf '%s\n' "$rev" > "$src/.dsh-package-rev"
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
export DSH_DESKTOP_TARGET_ARCH=$arch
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

  # Upstream's desktop packaging accepts linux-x64 only; the primary-runtime
  # lock and native/system packages already ship arm64.
  node "$here/linux-target-patch.mjs" "$src"

  # AppImage serves the application from a read-only mount under /tmp, which
  # workspace-write Bubblewrap replaces with a private tmpfs. Preserve the
  # mount read-only when AppRun advertises it.
  node "$here/appimage-mount-patch.mjs" "$src"

  # DSH 0.4.0-rc.2 reads the build commit from .git. The pinned source archive
  # has none, so accept the explicit revision override supplied below.
  node "$here/build-commit-patch.mjs" "$src"
}

patch_source

cd "$src"
echo "build-app: installing workspace dependencies (pnpm $pnpm_version)"
pnpm install --frozen-lockfile --store-dir "$work/pnpm-store"

echo "build-app: building and assembling the Desktop payload"
DSH_DESKTOP_BUILD_COMMIT="$rev" DSH_DESKTOP_BUILD_DIRTY=0 \
  pnpm --filter @deepseek-ai/dsh-desktop run "package:linux:$arch:local" -- --dir

# electron-builder keeps the x64 directory name, but includes the architecture
# in the unpacked directory name of non-x64 Linux targets.
unpacked_dir=linux-unpacked
if [ "$arch" = arm64 ]; then
  unpacked_dir=linux-arm64-unpacked
fi
unpacked=$src/apps/desktop/.desktop-build/targets/linux-$arch/unsigned-artifacts/$unpacked_dir
if [ ! -x "$unpacked/deepseek-harness" ]; then
  echo "build-app: packaging pipeline left no unpacked tree at $unpacked" >&2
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
node "$root/src/desktop-titlebar.mjs" "$app/lib/preload-app.cjs" "$app/lib/preload-welcome.cjs"

if [ "${DSH_PACKAGE_CUA:-1}" = "1" ]; then
  echo "build-app: wiring the Linux Computer Use backend"
  if [ -n "${DSH_CUA_SOURCE:-}" ]; then
    cua_dir=$(cd "$DSH_CUA_SOURCE" && pwd)
    if [ ! -f "$cua_dir/src/cua-linux/Cargo.toml" ]; then
      echo "build-app: DSH_CUA_SOURCE does not point to the Rust CUA backend: $cua_dir" >&2
      exit 1
    fi
    echo "build-app: using local CUA backend $cua_dir"
  else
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
  fi
  tsc=$src/node_modules/typescript/bin/tsc
  if [ ! -f "$tsc" ]; then
    echo "build-app: the workspace TypeScript compiler is missing at $tsc" >&2
    exit 1
  fi
  node --expose-internals "$here/cua-linux.mjs" "$out/linux-unpacked" \
    "$cua_dir" "$src/packages/computer-use/cua" "$work/cua-work" "$tsc"
else
  echo "build-app: skipping the Linux Computer Use backend (DSH_PACKAGE_CUA=0)"
fi

printf '%s\n' "$version $rev $arch" > "$out/.build-info"

echo "build-app: assembled $out/linux-unpacked ($(du -sh "$out/linux-unpacked" | cut -f1))"
