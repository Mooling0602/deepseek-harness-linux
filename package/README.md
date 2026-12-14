# Distribution packages

These scripts package DeepSeek Harness for Linux distributions, without Nix. They produce the same self-contained Desktop application the official release ships: Electron, plus pinned Node.js, pnpm and Python runtimes inside the payload, so nothing has to be installed into the host except the X11/Wayland libraries Electron links against. Both x86_64 and aarch64 are supported.

The work is split in two stages. `package/common/build-app.sh` builds one portable application directory from the pinned upstream source; each `package/<format>/build.sh` turns that directory into a native package.

## Quick start

```console
# 1. Build the application payload (once per version, ~15 minutes, network access)
package/common/build-app.sh

# 2. Package it (run on the distribution that consumes it)
package/deb/build.sh       # package/out/deepseek-harness_<version>_<amd64|arm64>.deb
package/rpm/build.sh       # package/out/deepseek-harness-<version>-<release>.<x86_64|aarch64>.rpm
package/pacman/build.sh    # package/out/deepseek-harness-<version>-1-<x86_64|aarch64>.pkg.tar.zst
package/appimage/build.sh  # package/out/DeepSeek-Harness-<version>-<x86_64|aarch64>.AppImage
package/tarball/build.sh   # package/out/deepseek-harness-<version>-linux-<x64|arm64>.tar.zst
```

Each packaging script takes optional `<app-dir>` and `<output-dir>` arguments and defaults to `package/out/linux-unpacked` and `package/out`.

Stage 1 builds the payload for the host architecture; set `DSH_PACKAGE_ARCH=arm64` (or `x64`) to be explicit. It refuses a host whose architecture differs from the requested payload, because the upstream pipeline executes the freshly prepared Electron and Python runtimes. Each packaging script reads the architecture from the ELF launcher inside the payload, so the package metadata and file names always match the binary they contain. The formats map `x64` to Debian `amd64`/RPM `x86_64`/pacman `x86_64`/AppImage `x86_64`/tarball `x64`, and `arm64` to Debian `arm64`/RPM `aarch64`/pacman `aarch64`/AppImage `aarch64`/tarball `arm64`.

Build requirements for stage 1: a Linux x86_64 or aarch64 host matching the payload, the exact Node.js version pinned by `nodeVersion` in `package/common/version.json` (currently `24.22.3`) with corepack, `curl`, `tar`, about 10 GB free disk space and network access. `build-app.sh` and the CI workflow both enforce that pin. The upstream pipeline downloads the pinned Electron and Python/Node runtime archives from their release feeds; the sources themselves are verified against `package/common/version.json`.

## Layout

| Path | Purpose |
| --- | --- |
| `package/common/build-app.sh` | Fetch, build and assemble `package/out/linux-unpacked` |
| `package/common/downstream-version.json` | Tracked downstream release version (`unreleased` until the first release commit), changed only by release commits |
| `package/common/arch.sh` | Read the payload architecture from its ELF launcher |
| `package/common/stage-tree.sh` | Lay out the payload at `/opt/deepseek-harness` for the package managers |
| `package/common/host-cli-patch.mjs` | Teach the packaged Host CLI where the unpacked runtime lives |
| `package/common/linux-target-patch.mjs` | Widen the pinned upstream packaging scripts to linux-arm64 and wire arm64's sharp backend |
| `package/common/cua-linux.mjs` | Patch the installed CUA provider and register the Linux backend in dsh-web-app's cua-runtime group |
| `package/deb/` | Debian/Ubuntu `dpkg-deb` recipe |
| `package/rpm/` | Fedora/RHEL `rpmbuild` recipe |
| `package/pacman/` | Arch `pacman` archive recipe |
| `package/appimage/` | AppImage recipe with a pinned `appimagetool` |
| `package/tarball/` | Portable `.tar.zst` with `install.sh`/`uninstall.sh` |

`.github/workflows/packages.yml` runs the same scripts on GitHub Actions: the payload is built once per architecture on GitHub-hosted x64 (`ubuntu-24.04`) and arm64 (`ubuntu-24.04-arm`) runners, then the deb and rpm are built inside Debian and Fedora containers on the matching architecture, and the Arch package is built on the matching runner with libarchive and zstd. The official `archlinux` Docker image publishes amd64 only, so it cannot serve the arm64 pacman job. Artifacts are named `<format>-x64` and `<format>-arm64`. It skips pushes whose head commit subject uses the `chore` or `docs` type (with an optional scope or breaking marker), or the `ci(no-build)` or `ci(no-build)!` type; plain `ci` and `ci(build)` still build, and manual dispatch always builds. Skipped pushes do not cancel an earlier build: the workflow has no cross-run cancellation. The workflow uploads the packages as build artifacts and leaves publishing to `.github/workflows/release.yml`.

`.github/workflows/release.yml` consumes those artifacts instead of building packages itself. A `release: v<version>` commit triggers it after changing only `package/common/downstream-version.json`; the workflow validates the tracked version, commit subject, changed file and CHANGELOG section, waits for the other CI runs for that commit, and collects every non-expired final package artifact whose build and upload succeeded, even when another job in the same run failed. Once at least one final package exists it creates or verifies the annotated tag and publishes the GitHub Release. A manual dispatch targets the existing release commit and is additive: existing Release metadata and assets stay unchanged, only missing assets are uploaded, identical assets are kept, and conflicting same-name assets fail. Releases are never published from a different `HEAD`, and package metadata keeps the official version rather than the downstream build suffix.

## What gets installed

The deb, rpm and pacman packages share one layout: the application under `/opt/deepseek-harness`, a `/usr/bin/deepseek-harness` symlink, a desktop entry in `/usr/share/applications` and the icon in `/usr/share/icons/hicolor/512x512/apps`. `chrome-sandbox` keeps mode 4755 so Electron's setuid sandbox works on distributions that restrict unprivileged user namespaces.

The AppImage bundles the same tree and runs from anywhere. The tarball unpacks to a directory with `install.sh` and `uninstall.sh`. The default root install uses `/opt/deepseek-harness` and registers its launcher, desktop entry and icon under `/usr/local`; setting an absolute `PREFIX` places the application at `$PREFIX` and its launcher and desktop files under `$PREFIX/bin` and `$PREFIX/share`, so custom installs need no write access to `/usr/local`. Use the same `PREFIX` for `uninstall.sh`. Neither format can declare dependencies, so install the Computer Use requirements by hand: `python3` with dbus, GObject, Pillow and pywayland bindings, plus `grim`, `sway`, `dbus`, `gst-launch-1.0` with the PipeWire plugin, `rsvg-convert`, `at-spi2-core` and a desktop portal.

Debian 12 does not ship `python3-pywayland`, so the deb treats it as a `Recommends`: the package installs everywhere, and the wlroots virtual-pointer channel (used by the virtual screen's input) reports itself unavailable only on that release. Debian 13, Ubuntu 24.04 and later, Fedora and Arch provide it and pull it in automatically. X11 and uinput input keep working without it.

Package versions follow the upstream version: `0.3.0-rc.2` becomes `0.3.0rc2` for Arch and `0.3.0` with a pre-release `Release:` suffix for RPM; the Debian package keeps the literal upstream version.

## The Linux patches

`build-app.sh` applies the behaviour patches from `src/` to the assembled payload, exactly as the Nix packages do:

- `desktop-shell-patch.mjs`: tray icon, background-close notice, hidden-by-default menu bar and clean signal shutdown on Linux.
- `desktop-window-glass.mjs`: the translucent window and glass styling the upstream shell implements for macOS only.
- `desktop-menu-locale.mjs`: localized Edit and context menus on Linux.
- `package/common/cua-linux.mjs` (using the shared composition patch in `src/cua-linux-patch.mjs`; the Nix packager's `src/desktop-cua-linux.mjs` applies the same changes): the Linux Computer Use backend from [dsh-cua-linux](https://github.com/Mooling0602/dsh-cua-linux) is wired into the built-in Computer use plugin (`ui-cua`), sharing one compatibility-patched `dsh-cua` provider with it. Packaging admits Linux to the `ui-cua` platform gate and adds a `cua-linux` row to the `cua-runtime` group, directly after `cua-windows`. The backend's Python and AT-SPI/compositor tools are declared as package dependencies instead of being bundled. Computer use stays off until you enable it in **Plugins → Built-in plugin settings**.

The scripts fail the build when the upstream package layout or bundle patch anchors no longer match what they were written against, so an upstream bump cannot silently drop a behaviour.

On aarch64 the payload uses sharp's WebAssembly backend (`@img/sharp-wasm32`) instead of a native libvips addon. The native backend's bundled GLib collides with Electron's on Linux; upstream solves that on x64 with the native `@janhapke/sharp-electron` fork, which has no arm64 build. `package/common/linux-target-patch.mjs` therefore excludes the arm64 native backend during upstream runtime preparation and installs the pinned WebAssembly packages, and upstream's own runtime smoke test exercises an image round trip through them before packaging. The patch fails loudly when upstream anchors or sharp's pinned version move.

## Updating

`package/common/version.json` pins the upstream revision, its source archive checksum, the build-host Node.js version, the pnpm version and (for the Nix packages) the revision metadata. Update that file, then rebuild; the build fails cleanly if a patch anchor moved. Keep the CUA pin and its checksum aligned with the upstream compatibility patches as well.
