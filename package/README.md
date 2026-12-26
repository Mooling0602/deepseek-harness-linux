# Distribution packages

These scripts package DeepSeek Harness for Linux distributions, without Nix. They produce the same self-contained Desktop application the official release ships: Electron, plus pinned Node.js, pnpm and Python runtimes inside the payload, so nothing has to be installed into the host except the X11/Wayland libraries Electron links against. Both x86_64 and aarch64 are supported.

The work is split in two stages. `package/common/build-app.sh` builds one portable application directory from the pinned upstream source; each `package/<format>/build.sh` turns that directory into a native package.

## Quick start

```console
# 1. Build the application payload (once per version, ~15 minutes, network access)
package/common/build-app.sh

# 2. Package it (run on the distribution that consumes it)
package/deb/build.sh       # package/out/deepseek-harness-<artifact-version>-linux-<x86_64|aarch64>.deb
package/rpm/build.sh       # package/out/deepseek-harness-<artifact-version>-linux-<x86_64|aarch64>.rpm
package/pacman/build.sh    # package/out/deepseek-harness-<artifact-version>-linux-<x86_64|aarch64>.pkg.tar.zst
package/appimage/build.sh  # package/out/deepseek-harness-<artifact-version>-linux-<x86_64|aarch64>.AppImage
package/tarball/build.sh   # package/out/deepseek-harness-<artifact-version>-linux-<x86_64|aarch64>.tar.zst
```

Each packaging script takes optional `<app-dir>` and `<output-dir>` arguments and defaults to `package/out/linux-unpacked` and `package/out`.

`<artifact-version>` is the tracked downstream release version, for example `0.4.0-alpha.2-1`. While `package/common/downstream-version.json` contains `unreleased`, packaging uses the official version as a development-build fallback.

Stage 1 builds the payload for the host architecture; set `DSH_PACKAGE_ARCH=arm64` (or `x64`) to be explicit. It refuses a host whose architecture differs from the requested payload, because the upstream pipeline executes the freshly prepared Electron and Python runtimes. Each packaging script reads the architecture from the ELF launcher inside the payload, so the package metadata and release artifact names always match the binary they contain. Debian package metadata uses `amd64` or `arm64`; RPM, pacman and AppImage metadata use `x86_64` or `aarch64`; every final artifact filename uses `x86_64` or `aarch64`.

Build requirements for stage 1: a Linux x86_64 or aarch64 host matching the payload, the exact Node.js version pinned by `nodeVersion` in `package/common/version.json` (currently `24.22.3`) with corepack, a Rust toolchain (`cargo` and `rustc`) with a C linker, `curl`, `tar`, about 10 GB free disk space and network access. `build-app.sh` and the CI workflow both enforce the Node.js pin; Cargo downloads the crates locked by the pinned backend. The upstream pipeline downloads the pinned Electron and Python/Node runtime archives from their release feeds; the sources themselves are verified against `package/common/version.json`.

To build against an unpublished local CUA checkout, set `DSH_CUA_SOURCE=/absolute/path/to/dsh-cua-linux`; this bypasses the pinned CUA archive while the rest of the payload still uses the pinned upstream source. The Nix desktop package exposes the equivalent `cuaLinuxSource` argument.

## Layout

| Path | Purpose |
| --- | --- |
| `package/common/build-app.sh` | Fetch, build and assemble `package/out/linux-unpacked` |
| `package/common/downstream-version.json` | Tracked downstream release version (`unreleased` until the first release commit), updated by release commits |
| `package/common/arch.sh` | Read the payload architecture from its ELF launcher |
| `package/common/release.sh` | Validate release identities and derive canonical artifact names and native package revisions |
| `package/common/stage-tree.sh` | Lay out the payload at `/opt/deepseek-harness` for the package managers |
| `package/common/host-cli-patch.mjs` | Teach the packaged Host CLI where the unpacked runtime lives |
| `package/common/linux-target-patch.mjs` | Widen the pinned upstream packaging scripts to linux-arm64 and wire arm64's sharp backend |
| `package/common/cua-linux.mjs` | Compile the external `@mooling0602/dsh-cua-linux` plugin and its two native helpers, install it into the payload, adapt the shared CUA provider's Linux permission handling and capture preference, and add the plugin to `dsh-web-app`'s `cua-runtime` group |
| `package/deb/` | Debian/Ubuntu `dpkg-deb` recipe |
| `package/rpm/` | Fedora/RHEL `rpmbuild` recipe |
| `package/pacman/` | Arch `pacman` archive recipe |
| `package/appimage/` | AppImage recipe with a pinned `appimagetool` |
| `package/tarball/` | Portable `.tar.zst` with `install.sh`/`uninstall.sh` |

`.github/workflows/packages.yml` runs the same scripts on GitHub Actions: the payload is built once per architecture on GitHub-hosted x64 (`ubuntu-24.04`) and arm64 (`ubuntu-24.04-arm`) runners, then the deb and rpm are built inside Debian and Fedora containers on the matching architecture, and the Arch package is built on the matching runner with libarchive and zstd. The official `archlinux` Docker image publishes amd64 only, so it cannot serve the arm64 pacman job. Artifacts are named `<format>-x64` and `<format>-arm64`. It skips pushes whose head commit subject uses the `chore` or `docs` type (with an optional scope or breaking marker), or the `ci(no-build)` or `ci(no-build)!` type; plain `ci` and `ci(build)` still build, and manual dispatch always builds. Skipped pushes do not cancel an earlier build: the workflow has no cross-run cancellation. The workflow uploads the packages as build artifacts and leaves publishing to `.github/workflows/release.yml`.

`.github/workflows/release.yml` consumes those artifacts instead of building packages itself. A push to `main` whose head commit has a `release: v<version>` subject triggers it, without a path filter on the tracked version file; the commit may include other changes, and the workflow validates the tracked version, commit subject and CHANGELOG section without checking which files changed. The release commit may itself be a merge commit, but only when its own subject follows the release convention and the merged branch contains no other release commits; a merge commit with another subject cannot wrap a release commit. The workflow waits for the other CI runs for that commit and collects every non-expired final package artifact whose build and upload succeeded, even when another job in the same run failed. It accepts only the canonical artifact name for the release version, format and architecture. Once at least one final package exists it creates or verifies the annotated tag and publishes the GitHub Release. A manual dispatch targets the existing release commit on main's first-parent history and is additive: existing Release metadata and assets stay unchanged, only missing assets are uploaded, identical assets are kept, and conflicting same-name assets fail. Releases are never published from a different `HEAD`.

## What gets installed

The deb, rpm and pacman packages share one layout: the application under `/opt/deepseek-harness`, a `/usr/bin/deepseek-harness` symlink, a desktop entry in `/usr/share/applications` and the icon in `/usr/share/icons/hicolor/512x512/apps`. `chrome-sandbox` keeps mode 4755 so Electron's setuid sandbox works on distributions that restrict unprivileged user namespaces.

The AppImage bundles the same tree and runs from anywhere. The tarball unpacks to a directory with `install.sh` and `uninstall.sh`. The default root install uses `/opt/deepseek-harness` and registers its launcher, desktop entry and icon under `/usr/local`; setting an absolute `PREFIX` places the application at `$PREFIX` and its launcher and desktop files under `$PREFIX/bin` and `$PREFIX/share`, so custom installs need no write access to `/usr/local`. Use the same `PREFIX` for `uninstall.sh`. Neither format can declare dependencies, so install the Computer Use requirements by hand: `at-spi2-core`, `dbus`, `fontconfig`, GStreamer with the PipeWire plugin, `rsvg-convert`, and a desktop portal. The Rust helpers are bundled; the driver no longer runs a private compositor and needs neither `sway`, `grim`, `libxkbcommon` nor `xkbcli`.

Computer Use serves only the logged-in Current Desktop. `listApps` and `findApps` return route-qualified `at-spi:` and `visual:` ids, and `getApp` accepts only one of those ids; there is no mode or interaction option, and no Virtual Screen. AT-SPI provides accessible discovery, element actions and window-only portal screenshots. Visual is best-effort: it matches fresh windows by title or app ID and captures one user-selected portal monitor stream per driver connection, without proving application ownership. Visual activation is a backend request, while pointer and keyboard input use global best-effort `uinput`; explicit system input requires `useSystemInput: true` on every call, and strict AT-SPI focus verification requires a supported X11 EWMH or wlroots backend. The plugin's `saveScreenCaptureAuthorization` option (default false) asks Portal to persist that output selection through its opaque restore token; the client exposes it as **Save screen capture authorization**. The provider uses the shared `computer-use` skill with progressive disclosure and registers no separate Linux skill; see the [provider README](https://github.com/Mooling0602/dsh-cua-linux/blob/main/src/cua-linux/README.md) for the detailed operation rules.

The bundled DSH payload keeps the literal official version, so `dsh --version` continues to report `0.4.0-alpha.2`. The downstream version remains `unreleased` until the next release commit sets `<official-client-version>-1` and the matching native package revisions; development builds use the official version as the fallback artifact version without appending a build number.

## The Linux patches

`build-app.sh` applies the behaviour patches from `src/` to the assembled payload, exactly as the Nix packages do:

- `desktop-shell-patch.mjs`: hidden-by-default menu bar and clean SIGINT/SIGTERM shutdown with a detached Host process group on Linux. Upstream 0.4 now provides the Linux tray, close-to-background handling and localized quit item, so the downstream patch no longer duplicates them.
- `desktop-window-glass.mjs`: the translucent window and glass styling the upstream shell implements for macOS only, including the 0.4 AppFrame layers that otherwise hide the blur.
- `desktop-menu-locale.mjs`: localized Edit and context menus on Linux (upstream now localizes the quit item itself).
- `desktop-titlebar.mjs`: hides the 0.4 Linux self-drawn titlebar on tiling compositors, plus the welcome window's caption row and controls. `DSH_DESKTOP_TITLEBAR=auto` detects known tiling compositors, `hide` forces hiding and `show` keeps the upstream titlebar.
- `package/common/cua-linux.mjs` (with the composition helper in `src/cua-linux-patch.mjs`, the permission schema patch in `src/cua-linux-permissions-patch.mjs` and the client UI patch in `src/cua-linux-ui-patch.mjs`; the Nix packager's `src/desktop-cua-linux.mjs` applies the same integration): builds the external [dsh-cua-linux](https://github.com/Mooling0602/dsh-cua-linux) plugin from its `src/cua-linux/` package layout. Cargo compiles the `dsh-cua-atspi` and `dsh-cua-ui` helpers directly into the plugin's `bin/`; the workspace TypeScript compiler emits the plugin's `lib/`, including `index.js`, `guidance.js` and `native-runtime.js`. The plugin is installed as `@mooling0602/dsh-cua-linux` with its locale resources and resolves the payload's single shared `@deepseek-ai/dsh-cua` instance. The build rejects a plugin pin whose shared CUA dependency does not match the installed provider version. The shared CUA provider receives two small adaptations: `src/cua-linux-permissions-patch.mjs` adds the Linux permission observation to the host's discriminated union and to the generated host, remote and client codecs, while `src/cua-linux-ui-patch.mjs` adds a Linux status card, a Linux-specific permissions introduction, readiness and setup copy in eight client locales, and the plugin's `saveScreenCaptureAuthorization` setting as a Preferences switch that writes the `cua-linux` config entry. The switch's title and description come from all eight plugin locales (`en`, `zh`, `ja`, `es`, `fr`, `de`, `ru`, `pt`); the patch fails the build if any translation is missing. The build copy marks that config field volatile, unwraps its live value for native startup, and adapts the plugin's install check. Application consent, action schemas and the native protocol stay upstream. Packaging admits Linux to `ui-cua` and adds the `cua-linux` row to `cua-runtime` after `cua-windows`, with `agentPreset: ptc`; plugin defaults supply the 30-second screenshot timeout and `saveScreenCaptureAuthorization: false`. The plugin registers no separate Linux skills and carries no virtual-screen modules. Computer use stays off until you enable it in **Plugins → Built-in plugin settings**.

The scripts fail the build when the upstream package layout or bundle patch anchors no longer match what they were written against, so an upstream bump cannot silently drop a behaviour.

On aarch64 the payload uses sharp's WebAssembly backend (`@img/sharp-wasm32`) instead of a native libvips addon. The native backend's bundled GLib collides with Electron's on Linux; upstream solves that on x64 with the native `@janhapke/sharp-electron` fork, which has no arm64 build. `package/common/linux-target-patch.mjs` therefore excludes the arm64 native backend during upstream runtime preparation and installs the pinned WebAssembly packages, and upstream's own runtime smoke test exercises an image round trip through them before packaging. The patch fails loudly when upstream anchors or sharp's pinned version move.

## Updating

`package/common/version.json` pins the upstream revision, its source archive checksum, the build-host Node.js version, the pnpm version and the backend revision and archive checksum. Update that file, then rebuild; the build fails cleanly if a patch anchor moved. Update the Nix package pins under `package/nix/git` and `package/nix/npm` with their update scripts, and keep the CUA pin and checksum aligned with the backend's alpha.2 plugin interface as well. The npm-tarball Nix package remains on `0.3.0-rc.4` because `0.4.0-alpha.2` has not been published to npm; the Git and Desktop packages follow `0.4.0-alpha.2`.
