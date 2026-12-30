# Linux distribution packages

English · [简体中文](README_zh_CN.md) · [Project home](../README.md) · [Nix guide](nix/README.md)

For prebuilt packages, start with the [download and install commands](../README.md#install-the-desktop-app). All five formats bundle Electron, Node.js, pnpm and Python. You still need a graphical Linux session and Electron's system libraries. The desktop launcher is `deepseek-harness`, not `dsh`.

## Update or remove

For `.tar.zst`, see [Updating a tarball](#updating-a-tarball). Install a newer native package with the same command you used to install it. To uninstall, use `sudo apt remove deepseek-harness`, `sudo dnf remove deepseek-harness` or `sudo pacman -R deepseek-harness`, depending on your distribution. For AppImage, quit the app and replace or delete the downloaded file. See [runtime dependencies](#what-gets-installed) if Computer use is unavailable.

## Tarball

Use the plain `.tar.zst`, **not** the Arch `.pkg.tar.zst`. Enter the extracted directory and check whether it contains `installer.py` alongside `install.sh`. Keep the extracted directory for removal.

> [!WARNING]
> **Legacy archives, including release `0.4.0-rc.1-1`, have no `installer.py`.** Their uninstaller deletes the entire `PREFIX`. Do not use a shared prefix or the commands below with those scripts. To try the old build, run `./app/deepseek-harness` directly from the extracted directory.

### Installers with a manifest

Both scripts require Python 3.8+ on the host. For a per-user install, run **without sudo**:

```sh
test -f ./installer.py && PREFIX="$HOME/.local" ./install.sh
"$HOME/.local/bin/deepseek-harness"
```

An absolute `PREFIX` such as `$HOME/.local` puts the app under `$PREFIX/lib/deepseek-harness`, the launcher under `$PREFIX/bin`, and the desktop entry and icon under `$PREFIX/share`. Use real directories, not symlinked parents. For a system-wide install, omit `PREFIX` and run `sudo ./install.sh`. The default uses `/opt/deepseek-harness` for the app and `/usr/local` for integration. Do not mix it with a native package.

**Remove:** Quit the app. From the extracted directory containing `installer.py`, run `test -f ./installer.py && PREFIX="$HOME/.local" ./uninstall.sh` for the example above, or `test -f ./installer.py && sudo ./uninstall.sh` for the default system install. The installer checks `.install-manifest`, removes unchanged files and leaves modified or unrelated files in place. Do not delete the manifest by hand.

### Updating a tarball

1. Quit the app completely, including the tray icon. Check your architecture with `uname -m` and download the matching new `.tar.zst` from [Releases](https://github.com/Mooling0602/deepseek-harness-linux/releases), not the `.pkg.tar.zst`.
2. Extract into a fresh directory, not over the old copy. Open a terminal in the **new** directory containing `install.sh`. If you previously ran `./app/deepseek-harness` directly, run that command here and update any custom shortcuts after the app opens. Skip the remaining steps.
3. If you used the installer, check that the new directory contains `installer.py` and that the host has Python 3.8+. If `installer.py` is missing, this archive still has the old scripts. Do not run them.
4. Choose the instructions for **how you installed the previous version**. `PREFIX` is the root directory you chose at installation, not the directory you just extracted. If unsure, run `command -v deepseek-harness && readlink -f "$(command -v deepseek-harness)"` to locate the launcher and its target. Look for the hidden `.install-manifest` next to the executable.

#### No manifest or unsure where you installed it

This includes release `0.4.0-rc.1-1`. **Do not run the old uninstaller.** Leave the previous installation in place and install a separate copy for your user. Before the first run, check that `~/.local/opt/dsh-tarball` is not in use by another program. Run without `sudo`:

```sh
test -f ./installer.py &&
  PREFIX="$HOME/.local/opt/dsh-tarball" ./install.sh &&
  "$HOME/.local/opt/dsh-tarball/bin/deepseek-harness"
```

Look for `installed` followed by a path ending in `/dsh-tarball/lib/deepseek-harness`, then check that the app opens. The old menu entry and `deepseek-harness` command may still point to the previous version. Use the last line to launch the new copy and repeat the whole block from the next archive to upgrade it. To remove this copy, run `test -f ./installer.py && PREFIX="$HOME/.local/opt/dsh-tarball" ./uninstall.sh`.

#### Existing manifest: upgrade in place

Do not uninstall first. Use the same user and location as before. Run the matching update command in the new extracted directory, then launch the app with the command on the right if the update succeeded.

| Previous installation | Update | Launch |
| --- | --- | --- |
| Per user at `~/.local` | `test -f ./installer.py && PREFIX="$HOME/.local" ./install.sh` | `"$HOME/.local/bin/deepseek-harness"` |
| System-wide at `/opt/deepseek-harness` | `test -f ./installer.py && sudo ./install.sh` | `/usr/local/bin/deepseek-harness` |

For a different `PREFIX`, replace `$HOME/.local` in the per-user example with the original absolute path, without appending `lib/deepseek-harness`. If the installer reports a modified or unrecognized file, back up and inspect that file. Do not delete the manifest or retry with `sudo` to force an overwrite.

#### No manifest, but you want to keep the old location

- **Previously installed with `sudo ./install.sh`:** First rule out a package-manager installation. Use a file manager or administrator tools to move the dedicated `/opt/deepseek-harness` directory to a backup location. Check `/usr/local/bin/deepseek-harness`, `/usr/local/share/applications/deepseek-harness.desktop` and `/usr/local/share/icons/hicolor/512x512/apps/deepseek-harness.png` separately. Move only entries you recognize as part of the old install into the backup. Then run the system-wide update and launch commands in the table.
- **Previously installed under a custom directory:** If it contained only the old app, move it aside as a backup, then use the per-user instructions in the table. If it also contains other software, as `~/.local` often does, **do not move or delete the whole directory**. Use the separate location above. Before cleaning up, compare individual files with the old archive's `app/` and check where old launchers point.

## Build from source

Run the scripts from the repository root on a matching x86_64 or aarch64 host. Build the application once, then choose the packaging script for your target format. See [maintenance](MAINTENANCE.md) for source updates and CI.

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

`<artifact-version>` is the downstream release version, for example `0.4.1-alpha.1-1`. The embedded client keeps its upstream version (`0.4.1-alpha.1` in this example). If the tracked version is `unreleased`, development builds use the upstream version without a build number.

Stage 1 builds the payload for the host architecture; set `DSH_PACKAGE_ARCH=arm64` (or `x64`) to be explicit. It refuses a host whose architecture differs from the requested payload, because the upstream pipeline executes the freshly prepared Electron and Python runtimes. Each packaging script reads the architecture from the ELF launcher inside the payload, so the package metadata and release artifact names always match the binary they contain. Debian package metadata uses `amd64` or `arm64`; RPM, pacman and AppImage metadata use `x86_64` or `aarch64`; every final artifact filename uses `x86_64` or `aarch64`.

Build requirements for stage 1: a Linux x86_64 or aarch64 host matching the payload, the exact Node.js version pinned by `nodeVersion` in `package/common/version.json` (currently `24.22.3`) with corepack, a Rust toolchain (`cargo` and `rustc`) with a C linker, `curl`, `tar`, about 10 GB free disk space and network access. `build-app.sh` and the CI workflow both enforce the Node.js pin; Cargo downloads the crates locked by the pinned backend. The upstream pipeline downloads the pinned Electron and Python/Node runtime archives from their release feeds; the sources themselves are verified against `package/common/version.json`.

To build against an unpublished local CUA checkout, set `DSH_CUA_SOURCE=/absolute/path/to/dsh-cua-linux`; this bypasses the pinned CUA archive while the rest of the payload still uses the pinned upstream source. The Nix desktop package exposes the equivalent `cuaLinuxSource` argument.

## Layout

| Path | Purpose |
| --- | --- |
| `package/common/build-app.sh` | Fetch, build and assemble `package/out/linux-unpacked` |
| `package/common/downstream-version.json` | Downstream version, reset to `unreleased` when moving to a new upstream version |
| `package/common/arch.sh` | Read the payload architecture from its ELF launcher |
| `package/common/release.sh` | Validate release identities and derive canonical artifact names and native package revisions |
| `package/common/stage-tree.sh` | Lay out the payload at `/opt/deepseek-harness` for the package managers |
| `package/common/host-cli-patch.mjs` | Point the terminal launcher at the unpacked Host CLI and the CLI at the bundled runtime |
| `package/common/linux-target-patch.mjs` | Widen the pinned upstream packaging scripts to linux-arm64 and wire arm64's sharp backend |
| `package/common/build-commit-patch.mjs` | Let the pinned upstream packaging script accept the build revision from the source archive build |
| `package/common/cua-linux.mjs` | Compile the external `@mooling0602/dsh-cua-linux` plugin and its two native helpers, install it into the payload, adapt the shared CUA provider's Linux permission handling and capture preference, and add the plugin to `dsh-web-app`'s `cua-runtime` group |
| `package/deb/` | Debian/Ubuntu `dpkg-deb` recipe |
| `package/rpm/` | Fedora/RHEL `rpmbuild` recipe |
| `package/pacman/` | Arch `pacman` archive recipe |
| `package/appimage/` | AppImage recipe with a pinned `appimagetool` |
| `package/tarball/` | Portable `.tar.zst` with `install.sh`/`uninstall.sh` |

## What gets installed

The deb, rpm and pacman packages share one layout: the application under `/opt/deepseek-harness`, a `/usr/bin/deepseek-harness` symlink, a desktop entry in `/usr/share/applications` and the icon in `/usr/share/icons/hicolor/512x512/apps`. `chrome-sandbox` keeps mode 4755 so Electron's setuid sandbox works on distributions that restrict unprivileged user namespaces.

Neither AppImage nor the [tarball](#tarball) can declare dependencies, so install the Computer Use requirements by hand: `at-spi2-core`, `dbus`, GStreamer with the PipeWire plugin, `rsvg-convert`, and a desktop portal. The Rust helpers are bundled; the driver no longer runs a private compositor and needs neither `sway`, `grim`, `libxkbcommon` nor `xkbcli`.

Computer Use serves only the logged-in Current Desktop. Custom agent presets must add `@deepseek-ai/dsh-tool-cua` to enable Computer Use; built-in presets already include it where supported. `listApps` and `findApps` return route-qualified `at-spi:` and `visual:` ids, and `getApp` accepts only one of those ids; there is no mode or interaction option, and no Virtual Screen. AT-SPI provides accessible discovery, element actions and window-only portal screenshots. Visual is best-effort: it matches fresh windows by title or app ID and captures one user-selected portal monitor stream per driver connection, without proving application ownership. Visual activation is a backend request, while pointer and keyboard input use global best-effort `uinput`; explicit system input requires `useSystemInput: true` on every call, and strict AT-SPI focus verification requires a supported X11 EWMH or wlroots backend. The plugin's `saveScreenCaptureAuthorization` option (default false) asks Portal to persist that output selection through its opaque restore token; the client exposes it as **Save screen capture authorization**. The provider uses the shared `computer-use` skill with progressive disclosure and registers no separate Linux skill; see the [provider README](https://github.com/Mooling0602/dsh-cua-linux/blob/main/src/cua-linux/README.md) for the detailed operation rules.

### Migrating custom presets

To keep using `tools.cua` inside `run_code` in a custom PTC preset, add or update this entry in `config.plugins`:

```yaml
- id: tool-cua
  name: '@deepseek-ai/dsh-tool-cua'
  config:
    exposedTool: cua
```

Installing the plugin alone exposes `cua_run_code` by default. Use `exposedTool: cua_run_code` for Legacy mode. If you copied Chat, also add the selected tool name to the native tool allowlist.

## The Linux patches

`build-app.sh` applies the behaviour patches from `src/` to the assembled payload, exactly as the Nix packages do:

- `desktop-shell-patch.mjs`: hidden-by-default menu bar and clean SIGINT/SIGTERM shutdown with a detached Host process group on Linux. Upstream 0.4 now provides the Linux tray, close-to-background handling and localized quit item, so the downstream patch no longer duplicates them.
- `desktop-window-glass.mjs`: the translucent window and glass styling the upstream shell implements for macOS only, including the 0.4 AppFrame layers that otherwise hide the blur.
- `desktop-menu-locale.mjs`: localized Edit and context menus on Linux (upstream now localizes the quit item itself).
- `desktop-titlebar.mjs`: hides the 0.4 Linux self-drawn titlebar on tiling compositors, plus the welcome window's caption row and controls. `DSH_DESKTOP_TITLEBAR=auto` detects known tiling compositors, `hide` forces hiding and `show` keeps the upstream titlebar.
- `package/common/cua-linux.mjs` (with the composition helper in `src/cua-linux-patch.mjs`, the permission schema patch in `src/cua-linux-permissions-patch.mjs` and the client UI patch in `src/cua-linux-ui-patch.mjs`; the Nix packager's `src/desktop-cua-linux.mjs` applies the same integration): builds the external [dsh-cua-linux](https://github.com/Mooling0602/dsh-cua-linux) plugin from its `src/cua-linux/` package layout. Cargo compiles the `dsh-cua-atspi` and `dsh-cua-ui` helpers directly into the plugin's `bin/`; the workspace TypeScript compiler emits the plugin's `lib/`, including `index.js`, `guidance.js` and `native-runtime.js`. The plugin is installed as `@mooling0602/dsh-cua-linux` with its locale resources and resolves the payload's single shared `@deepseek-ai/dsh-cua` instance. The build rejects a plugin pin whose shared CUA dependency does not match the installed provider version. The shared CUA provider receives two small adaptations: `src/cua-linux-permissions-patch.mjs` adds the Linux permission observation to the host's discriminated union and to the generated host, remote and client codecs, while `src/cua-linux-ui-patch.mjs` adds a Linux status card, a Linux-specific permissions introduction, readiness and setup copy in eight client locales, and the plugin's `saveScreenCaptureAuthorization` setting as a Preferences switch that writes the `cua-linux` config entry. The switch's title and description come from all eight plugin locales (`en`, `zh`, `ja`, `es`, `fr`, `de`, `ru`, `pt`); the patch fails the build if any translation is missing. The plugin itself marks this setting volatile. Packaging checks the initial `hello` value and the `capturePolicy` frame sent before the next request on an existing connection when the setting changes. It does not rewrite the plugin source or tests. Application consent, action schemas and the native protocol stay upstream. Packaging admits Linux to `ui-cua` and adds the `cua-linux` row to `cua-runtime` after `cua-windows`; plugin defaults supply the 30-second screenshot timeout and `saveScreenCaptureAuthorization: false`. The plugin registers no separate Linux skills and carries no virtual-screen modules. DSH enables the built-in Computer use plugin by default.

The scripts fail the build when the upstream package layout or bundle patch anchors no longer match what they were written against, so an upstream bump cannot silently drop a behaviour.

On aarch64 the payload uses sharp's WebAssembly backend (`@img/sharp-wasm32`) instead of a native libvips addon. The native backend's bundled GLib collides with Electron's on Linux; upstream solves that on x64 with the native `@janhapke/sharp-electron` fork, which has no arm64 build. `package/common/linux-target-patch.mjs` therefore excludes the arm64 native backend during upstream runtime preparation and installs the pinned WebAssembly packages, and upstream's own runtime smoke test exercises an image round trip through them before packaging. The patch fails loudly when upstream anchors or sharp's pinned version move.
