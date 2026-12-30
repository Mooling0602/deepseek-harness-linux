# deepseek-harness-desktop

English · [简体中文](README_zh_CN.md) · [Nix guide](../README.md)

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) as a
**desktop application** — the Electron shell from upstream
[`apps/desktop`](https://github.com/deepseek-ai/deepseek-harness/tree/master/apps/desktop),
repacked for Linux. Upstream ships installers for Windows and macOS only; this
package produces the equivalent runtime tree for `x86_64-linux` and `aarch64-linux`.

Current version: 0.4.1-alpha.1 (follows [`deepseek-harness-git`](../git)).

From the repository root, run `nix run .#deepseek-harness-desktop`. See the [Nix guide](../README.md#run-without-installing) to run a release without a checkout.

## What this is

Upstream Desktop packaging supports `linux-x64`, `win-x64`, `win-arm64`, `mac-x64` and `mac-arm64`. This repository adds `linux-arm64` to the distribution build. Nix assembles both Linux architectures separately, without running `electron-builder`.

This package therefore **rebuilds only the assembly step**. It takes the already-built application from `deepseek-harness-git` (the same `lib/`, `renderer/` and workspace packages upstream's build produces), pairs it with nixpkgs' Electron, and writes the resource tree that `app.getAppPath()`/`process.resourcesPath` expect. No upstream source file is touched and nothing is recompiled. In addition to the Desktop-only Computer use backend and built-in plugin wiring, the bundled Desktop shell receives Linux patches applied at install time from the repository's [`src/`](../../../src) directory: five shell-patch anchors in `desktop-shell-patch.mjs` on the main process, two window-glass patches from `desktop-window-glass.mjs` and two menu-locale patches from `desktop-menu-locale.mjs` on the same file, and one titlebar anchor in each preload from `desktop-titlebar.mjs` (see below).

The app starts a local dsh server, opens the desktop window and reads skills, pnpm and the primary runtime from `resources/runtime/`. The distribution build applies upstream's [Electron focus patch](https://github.com/deepseek-ai/deepseek-harness/blob/c66d0951286d8351e85186dc50d660ae2703ba4c/apps/desktop/packaging/electron-focus-patch/patch.ts) on Linux x64 only. Nix uses a different Electron build from nixpkgs and skips that binary-specific patch. Do not assume that an embedded page receiving background input or `Page.bringToFront` will preserve keyboard focus on every desktop.

## Computer use on Linux

DSH enables the built-in **Computer use** plugin by default (`ui-cua.enabled` is `true`). You can turn it off in **Plugins → Built-in plugin settings → Computer use**. The Linux desktop package adds the [`cua-linux`](https://github.com/Mooling0602/dsh-cua-linux) provider without changing either CLI package or overriding your profile settings.

The Linux provider is a normal `@mooling0602/dsh-cua-linux` plugin installed with its `lib/`, `locale/`, `src/` and native helpers under the payload. It uses DSH's shared `installCua` registration and per-application consent.

Agent Mode calls `tools.cua` inside `run_code`. To keep that interface in a custom PTC preset after upgrading, add or update this entry in the preset's `config.plugins`:

```yaml
- id: tool-cua
  name: '@deepseek-ai/dsh-tool-cua'
  config:
    exposedTool: cua
```

Without `exposedTool: cua`, the plugin defaults to `cua_run_code`, the standalone tool used by Legacy mode. Chat and Minimal omit Computer use. If you copied Chat, also add the selected tool name to the native tool allowlist.

The provider serves only the logged-in Current Desktop. `listApps` and `findApps` return route-qualified `at-spi:` and `visual:` ids, and `getApp` accepts only those ids; there is no mode or interaction option and no Virtual Screen. AT-SPI provides accessible discovery, element actions and window-only XDG ScreenCast portal screenshots. Visual is best-effort: it matches fresh windows by title or app ID, uses one user-selected portal monitor stream per driver connection, and never proves application ownership or exact focus; desktop-entry artwork is presentation-only. Strict AT-SPI focus checks require a complete X11 EWMH session or a Wayland compositor advertising wlroots foreign-toplevel management with a matching seat; GNOME and KDE Wayland are not validated. `typeText`, `paste`, `scroll`, `drag`, `selectText`, `show`, `window.show` and `setInteraction` are not advertised. See the [provider documentation](https://github.com/Mooling0602/dsh-cua-linux/blob/main/src/cua-linux/README.md) for the full operation semantics.

The Linux provider exposes its capture preference through its own `cua-linux` config and the shared CUA client's Preferences section as **Save screen capture authorization** (`saveScreenCaptureAuthorization`, default false). Enabling it lets Portal persist the selected output through its opaque restore token in private local state; it does not bypass a prompt or grant input. Plugin defaults also supply a 30-second screenshot timeout, `indicator: true`, and no preview or virtual-screen fields. The provider registers no separate Linux skill: shared CUA delivers its guide through the shared `computer-use` skill with progressive disclosure, or inline when progressive disclosure is disabled or unavailable. System input remains explicit per call with `useSystemInput: true`; visual keyboard and pointer input is global best-effort `uinput`, and strict AT-SPI input verifies an authoritative foreground target before dispatch. `typeText` is unavailable on the Current Desktop; use AT-SPI `setValue` for editable controls.

Packaging builds the plugin and both Rust helpers (`dsh-cua-atspi` and `dsh-cua-ui`) from the backend's `src/cua-linux/` layout. The plugin resolves the shared `@deepseek-ai/dsh-cua` provider already installed by DSH; its shared CUA dependency must match that provider version. The Nix derivation links the declared peers from the shared provider's pnpm tree. A writable copy of the shared provider applies two patches: `src/cua-linux-permissions-patch.mjs` adds the Linux permission observation to the host schema and its generated host, remote and client codecs, and `src/cua-linux-ui-patch.mjs` adds the Linux status card, Linux-specific permissions introduction, readiness and setup copy and the capture preference row bound to the external plugin's config, reading its labels from all eight plugin locales. Shared application consent, action schemas, tool code and the native protocol stay upstream. The plugin itself declares the capture preference volatile. The installation checks verify `hello` and subsequent `capturePolicy` frames on a reused connection and run the plugin's original installation test without modifying its source or tests. The composition patch admits Linux to `ui-cua` and adds the `cua-linux` row to `cua-runtime` after `cua-windows`.

Before the plugin's installation check, `desktop-runtime-anchor.mjs --pack-manifest` converts `workspace:` ranges in the shared CUA copy to the versions and ranges that `pnpm pack` would publish. The check compares the plugin's Schemastery and Cordis ranges with that manifest. The original workspace and its dependency links stay unchanged.

To test an unpublished backend, pass `cuaLinuxSource = /absolute/path/to/dsh-cua-linux;` to this package. This replaces the pinned backend tarball only; the DSH pins and npm-tarball package are unchanged.

## Desktop integration (Linux)

Upstream 0.4 supplies its own Linux tray (including StatusNotifier behavior and its settings), close-to-background handling and localized Linux quit item, so this package no longer patches those surfaces. `desktop-shell-patch.mjs` applies the two remaining shell behaviours as exact, one-occurrence anchors in the bundled `lib/main.js`; a moved anchor fails the build:

- **Hidden menu bar.** On Linux the application menu appears as a menu bar in every window. `DSH_DESKTOP_HIDE_MENUBAR=1` (the default) hides it without removing the menu, so its accelerators (Edit menu, F12 dev tools) keep working; `DSH_DESKTOP_HIDE_MENUBAR=0` shows the bar again. Upstream exposes no control for this, hence the environment variable.
- **Graceful signal shutdown.** `SIGINT`/`SIGTERM` quit through the shell's own teardown, and the Host spawns in its own process group so terminal signals belong to the shell alone. This is adapted from [Moraxyc/deepseek-harness.nix `desktop-signal-shutdown.patch`](https://github.com/Moraxyc/deepseek-harness.nix/commit/c9999f47789aa77f21366571c8f05449cd671f49) and can be dropped once upstream handles Linux terminal signals.

Electron sends Linux notifications through `libnotify`, which it dlopens by soname at first use; when the library is missing it only logs `Unable to find libnotify; notifications disabled`. The launcher puts `libnotify` on `LD_LIBRARY_PATH`, and the build probes that exact resolution path from inside the shipped binary, so notifications cannot degrade silently. Delivery follows the FreeDesktop Desktop Notifications specification and needs a notification daemon (any mainstream desktop provides one).

### Tiling window captions

DSH 0.4 creates the Linux main window with `frame: false` and draws its own 40px caption in the preload: a drag strip, the Application/Edit menu and the minimise, maximise and close buttons. That supplies the window chrome on a floating desktop, but on a tiling compositor it repeats chrome the compositor already owns, costs a row of the window and switches the page to caption-specific layout (top padding, a caption-height sidebar toggle and tooltip placement). `desktop-titlebar.mjs` makes the workspace preload skip that caption, including its menu and buttons, before it marks the document root.

The decision is automatic by default (`DSH_DESKTOP_TITLEBAR=auto`): the caption is hidden when `XDG_CURRENT_DESKTOP`, `XDG_SESSION_DESKTOP` or `DESKTOP_SESSION` names a known tiling compositor — niri, Hyprland, Sway, SwayFX, i3, umbriel, river, bspwm, dwm, awesome, qtile, herbstluftwm, xmonad, spectrwm, stumpwm, LeftWM, dwl, EXWM, newm or velox — or when the matching session or socket variable (`NIRI_SOCKET`, `HYPRLAND_INSTANCE_SIGNATURE`, `SWAYSOCK`/`SWAY_SOCKET`, `I3SOCK`, `UMBRIEL_SOCKET`, `RIVER_SOCKET`, `BSPWM_SOCKET` or `AWESOME_SOCKET`) is present. `DSH_DESKTOP_TITLEBAR=hide` hides it on Linux even under an unrecognised compositor, `DSH_DESKTOP_TITLEBAR=show` keeps upstream's caption even under a recognised one, and any other value warns and falls back to `auto`. The same decision collapses the welcome window's empty 36px caption row and skips its two controls. Other systems and non-tiling desktops keep the upstream caption; no frame option is changed, so the compositor still draws its own decoration and handles closing.

### Window glass

Upstream gives the macOS window a translucent, backdrop-blurred material
(`vibrancy: "sidebar"` and a transparent `backgroundColor`), pairs it with a
packaged Web UI rule that clears the document background under
`html[data-platform=darwin]`, and has the preload mark the document root with
`process.platform`. Linux gets the same two halves from
`desktop-window-glass.mjs`, because that is what lets a compositor's blur show
through:

- The main window is created with `transparent: true` and a fully transparent
  `backgroundColor`, the counterpart of the darwin spread directly below it.
  Electron offers no vibrancy or `backgroundMaterial` on Linux, and without
  `transparent` it hands the compositor an opaque surface that no page styling
  can reveal.
- The document the bundle serves from its own `serveWebDocument()` gets an injected style sheet holding the Linux counterpart of the rules the packaged Web UI ships for darwin, plus the small mask script described below. The surfaces that have to step aside before the backdrop is visible are the `html` and `body` background, the frame element (replaced by a 72% tint of its own `--dsw-alias-bg-base`, which keeps text legible over the blurred wallpaper), the sidebar column together with the `--dsw-specific-sidebar-fill` token its inner surface consumes, and the conversation root. Missing any one of them is enough to hide the blur, since a single opaque layer covers the rest. Content keeps the backgrounds it sets for itself, so cards and panels stay legible and the glass shows around the interface.

  Upstream 0.4's AppFrame added three more full-area layers above the tinted frame: the centre column, the bottom row and the titlebar strip (`.frame::before`). The bottom row keeps an opaque `--dsw-alias-bg-base` fill in every variant; the caption variant also gives the centre column that fill and paints the strip with the sidebar token. They were not present in the layout the original Linux rules were written against, so they covered the glass across the main area and left only the sidebar blurred. This package now clears those three fills as well; the translucent tint on the frame underneath supplies the glass in the main area, and the strip stays transparent while the caption is shown under a non-tiling session or `DSH_DESKTOP_TITLEBAR=show`.

  Upstream hides the content scrolling under its pinned overlays with opaque
  `--dsw-alias-bg-base` fills: the composer seat's 36px fade to solid, the
  plugin page bar's scroll-linked `::before`, the market page's sticky head, and
  the sticky disclosure header inside an expanded think row. Over a cleared
  column those fills become the opaque strips that break the glass. The obvious
  replacement — a `backdrop-filter` on each overlay — does not work in this
  window: Chromium only applies backdrop-filter where the backdrop it samples is
  opaque, and a transparent Electron window keeps the page's background
  transparent, so the filter is a no-op and the text underneath stays crisp.
  That was measured against a real window over the live wallpaper: the same
  overlay blurs instantly as soon as the content behind it paints an opaque
  background, and none of a translucent window `backgroundColor`, a translucent
  CSS root or `isolation` brings the filter back. The treatment therefore works
  on the content rather than on the glass.

  All four overlays fade their content instead of filling. The injected script
  measures each overlay's edge in viewport space on every scroll frame and
  writes the two gradient stops in the masked element's own coordinates, so the
  band stays pinned under the overlay while the content moves. The mask image
  covers the element's whole box, so there is no image edge: only the band fades
  and everything beyond it stays untouched. The two plugin page headers fade
  over 20px: the market head masks the content behind its own lower edge, while
  the plugin page bar fades the first 20px of list content emerging below its
  compact header height (`--plugin-header-compact-height`, 52px in 0.4), so the
  boundary sits at the painted head rather than at the bar box with its
  padding. The expanded think row's disclosure header fades the prose below its
  bottom edge once it sticks, over a longer 32px band — the header itself is only 24px
  tall, so a band that ends at its edge would squeeze the transition into the
  header and leave it barely visible. The composer seat masks the transcript's
  message column, which is a sibling of the seat, against the seat's top edge:
  prose fades out over the 36px above the composer and is hidden underneath it,
  which is what the seat's own solid gradient used to do. That boundary follows
  the composer's height rather than the scroll, so a ResizeObserver re-measures
  it when the input card grows. No node is reparented, so each component's own
  scrolling layout keeps working. Under `prefers-reduced-transparency: reduce`
  the masks are dropped and the overlays take upstream's solid fill back, so
  header text never sits on the scrolling content.

  The selectors carry every rule on specificity alone, with no `!important`
  anywhere, and avoid the build's hashed class names: a hardcoded hash would not
  survive an upstream bump. On the running window the only pixels left fully
  opaque belong to content cards and to the input card itself.
  `prefers-reduced-transparency: reduce` restores an opaque frame and an opaque seat,
  the same fallback upstream ships.

Nothing in the packaged Web dist is rewritten. Those files are upstream build
output whose names carry content hashes, so patching them would be the more
fragile of the two options, and the injection point (the shell's own document
handler, which already injects its boot script into the same `<head>`) is
reached wherever the frontend is served from. What it injects is the style sheet
plus a small mask script (the two plugin page headers); both are inert elsewhere
by construction, since the script guards on `data-platform=linux` and only the
application window's preload calls `markDocumentPlatform()`. The renderer pages
served from `dsh-app://shell/*` (welcome, update dialog, mandatory update) never
match and keep their own opaque background.

The blur itself belongs to the compositor, so it needs a window rule there, and
niri leaves `blur` off unless a rule turns it on. Whether anything is left to do
depends on the configuration the session actually loads: a rule that enables the
effect for every window, or for this app id, is enough, and then this package
needs no configuration at all.

Check the file the running session reads before editing anything. niri takes it
from the `NIRI_CONFIG` environment variable, which is not necessarily
`~/.config/niri/config.kdl`:

```console
$ tr '\0' '\n' < /proc/$(pgrep -x niri)/environ | grep NIRI_CONFIG
NIRI_CONFIG=/home/user/.config/niri-some-flavour/config.kdl
```

If that file, or anything it includes, already carries a `background-effect`
block with `blur true` and no `match` (which matches every window), the window is
already frosted and nothing more is required. Otherwise add a rule to that file,
on [niri](https://github.com/YaLTeR/niri) 26.04 or newer, whose
`ext-background-effect` support and `background-effect` window rule this was
written against:

```kdl
window-rule {
    match app-id=r#"^deepseek-harness$"#
    background-effect {
        blur true
    }
}
```

The app id is the one Electron derives from upstream's application manifest,
which is exactly what `desktop-identity.mjs` enforces and what the installed
`.desktop` file carries as `StartupWMClass` (see Desktop identity below). Under
a compositor without such a rule the window is simply transparent: the
wallpaper shows through the page backdrop unblurred, and text over it can lose
contrast. To turn the effect off entirely, drop the rule, or build this package
without step 2b.

The Linux main window is created by upstream 0.4 with `frame: false`, so this package adds no frame option and no drag region of its own. On a tiling compositor the caption patch above removes the only client-drawn titlebar; niri still draws the rounded corners, border and focus ring server side through `prefer-no-csd`, `clip-to-geometry` and `draw-border-with-background false`. When the caption is kept in a non-tiling session or with `DSH_DESKTOP_TITLEBAR=show`, upstream's 40px strip remains the drag region and the glass patch only clears its painted background.

### Menu localization

The shell keeps its own `en` and `zh` message tables and drives most menu items from them. Upstream 0.4 now localizes the Linux application-menu quit item itself and registers its `Ctrl+Q` accelerator, so `desktop-menu-locale.mjs` patches the two remaining surfaces without writing a Chinese string into the patch:

- **Edit menu.** `platformMenus()` builds the Edit menu as `{ role: "editMenu" }` off macOS. On Linux Electron renders these role labels in English whatever the locale, so the Linux branch spells the items out, keeping each role and taking its `label` from `currentDesktopLocale().messages`. Keeping the roles preserves behaviour and default accelerators; only labels change.
- **Right-click menu.** The context-menu template maps an item's `role` to `messages[item.role]`, but the condition enabling that was `win32`. It now covers every non-macOS platform, so `Copy`/`Paste`/`Select All` follow the shell's locale on Linux too.

An English session resolves to the `en` table and shows `Edit`/`Undo`/`Copy` and upstream's `Quit DeepSeek Harness`; nothing is hardcoded to Chinese. The labels are read inside the functions that build the templates. `platformMenus()` rebuilds its template on every call, while `refreshApplicationMenu()` runs at startup, when the stored language preference loads and on the `localeChanged` IPC, so switching language re-labels the menus instead of leaving the previous language in place. macOS is left alone: AppKit localizes its standard menu itself, and the patches touch only non-macOS branches.

### Desktop identity

A window finds its icon in a task bar by name, and the name has four spellings that all have to agree: the Wayland `app_id`, the X11 `WM_CLASS`, the `.desktop` file name, and the entry's `StartupWMClass`. The first two are not this package's to choose — Electron derives them from the application manifest (`packageJson.desktopName`, else a slug of `app.name`).

DSH sets `"desktopName": "deepseek-harness.desktop"` in that manifest, so Electron uses `deepseek-harness` for the Wayland app id and X11 WM_CLASS. The `.desktop` entry is named `deepseek-harness.desktop`, `StartupWMClass` carries `deepseek-harness`, and the icons are installed under the same name.

`desktop-identity.mjs` re-derives the id from the shipped manifest with Electron's own algorithm and checks the file name, `StartupWMClass` and `Icon=` against it at build time, so an upstream identity change fails the build and names both sides rather than silently un-matching every window.

The icon is installed under the same identity, in both the raster form the window and tray use and the vector original upstream ships.

## Layout

```
deepseek-harness                            the Electron binary
resources/app/                              app.getAppPath()
resources/app/dsh/                          the bundled dsh runtime
resources/app/dsh/desktop-runtime.json      runtime descriptor
resources/runtime/office-skills/            boot-required skill assets
resources/runtime/bin/node                  standalone Node for skill-office
resources/runtime/primary-runtime/          interpreters + Python libraries
resources/runtime/primary-runtime/dependencies/pnpm/
                                            pnpm CLI
resources/icon.png                          window/taskbar icon
```

`desktop.nix` documents the six load-bearing details of this layout, each
verified experimentally against the unmodified upstream application. In short:
the Electron binary must not be named `electron` (that name makes Electron
report `app.isPackaged === false`); the runtime belongs at
`resources/app/dsh`, not `resources/dsh`; the descriptor is checked by the
application; `CHROME_DEVEL_SANDBOX` plus a `LD_LIBRARY_PATH` carrying
libstdc++ are required at launch; sharp's native addon needs a dynamically
linked libvips, which the package substitutes under the name the addon asks for
because the prebuilt one statically embeds its own glib and segfaults the Host;
and pnpm belongs inside the primary-runtime payload, because three readers
resolve it by absolute path and none searches.

## Versions are derived, not restated

The desktop package pins libvips 8.18.7 for sharp, independently of the
consumer's nixpkgs. The build checks that it remains in the addon's series.
The application `version` and
`pnpmVersion` come from
[`../git/hashes.json`](../git/hashes.json),
and two further release facts are **read out of the tree the build assembled**:

- `release.nodeVersion` — what the bundled Electron reports as
  `process.versions.node`.
- `release.hostProtocolVersion` — the lifecycle generation declared in
  upstream's `apps/desktop/src/host-protocol.ts`.

Both matter because the shipped reader (`readDesktopRuntime`, inlined into
`lib/main.js`) type-checks them without comparing either to anything. A stale
value would therefore be accepted silently, so the build refuses to guess.

Ten things are checked at build time rather than discovered at launch (the
checks themselves live in [`scripts/`](scripts/)):

- `desktop-coverage.mjs` checks that every bare import in the packaged shell
  resolves inside `resources/app/node_modules`, and that every dependency in
  upstream's `apps/desktop-host/package.json` is linked into the bundled
  runtime. A dependency upstream adds and this package forgets is a launch-time
  `ERR_MODULE_NOT_FOUND` today; here it names the package at build time.
- `desktop-shell-patch.mjs` refuses to patch anything but an exact match of
  each anchor, and syntax-checks the rewritten bundle, so an upstream bump that
  moves the patched code names the patch instead of shipping half of it.
- `desktop-window-glass.mjs` holds the two window-glass patches to the same
  rule: an anchor that no longer occurs exactly once fails the build by name,
  and the rewritten bundle is syntax-checked again afterwards.
- `desktop-menu-locale.mjs` does the same for the two menu-locale patches.
  Here the anchor check is also the guard that keeps an English session English:
  a label is only ever read from the shell's message table, so an anchor that
  moved fails the build rather than leaving a hardcoded string behind.
- `desktop-titlebar.mjs` does the same for the workspace and welcome preloads:
  each anchor must occur once, the decision can only hide the caption on Linux,
  and both rewritten preloads are syntax-checked afterwards.
- `desktop-identity.mjs` re-derives the desktop id from the shipped manifest
  and refuses a tree whose entry name, `StartupWMClass` or icons disagree with
  it, so a Wayland window cannot quietly stop matching its icon.
- `desktop-inspector-worker.mjs` reads the experimental Inspector's Worker spawn
  site out of the shipped runtime, requires it to carry `--expose-internals`,
  and then spawns one real Worker with exactly that `execArgv` under this
  build's Electron. The Worker's first import reaches Node's internal module
  loader through the prebuilt `node-addon-require-builtin` addon, whose Electron
  runtime fingerprint nixpkgs' Electron never carries, so a regression here is
  developer mode opening onto a plugin that fails to activate, with nothing else
  in the build noticing.
- `desktop-runtime-pnpm.mjs` reads the pnpm entry point back out of the two
  shipped bundles that resolve it, pins the Host's support directory to the
  shell's Node launcher directory, ties it to the primary-runtime payload root,
  and runs the entry through the packaged launcher. pnpm is reached only when a
  plugin is installed, updated or removed, so a move of this path surfaces as a
  `MODULE_NOT_FOUND` naming the plugin.
- The notification probe dlopens `libnotify` through the shipped binary's own
  search path — the resolution the Electron notification backend uses — so a
  silently disabled notification stack fails the build.
- The primary-runtime manifest's `node` field is checked against the binary
  that is actually linked.

Because of this, bumping the upstream version uses `package/nix/git/update.sh`; the Desktop package keeps no separate upstream source pin, and its lists are checked against the new upstream tree during the build. That script also keeps the `Current version:` line at the top of this file in sync. The CUA backend pin is independent and lives in `package/nix/desktop/package.nix`, with the matching `cuaRev` and `cuaSha256` in `package/common/version.json`; update them together with the backend checkout.

Some version numbers in this package are recorded evidence rather than pins,
and the update script deliberately leaves them alone:

- The bundle version each patch was last verified against, in the headers of `desktop-shell-patch.mjs`, `desktop-window-glass.mjs`, `desktop-menu-locale.mjs` and `desktop-titlebar.mjs` (currently all `0.4.1-alpha.1`). Those are evidence, not pins: the anchors are re-checked against every new tree by the build itself, so the recorded version says which bundle the patch was last inspected against. Rewriting it automatically would claim a re-verification that never happened.
- The Electron, Node and libvips versions in note 5 of `desktop.nix`. The sharp
  crash was measured on those exact builds; the numbers are what makes the
  note checkable, and a bump here changes none of the measurements.

Update them by hand, and only after actually re-checking the anchors or
re-running the sharp probe on the new versions.

## Usage

See [building from a checkout](../README.md#build-from-a-checkout), [NixOS and Home Manager](../README.md#nixos-and-home-manager) and [cache configuration](../README.md#optional-binary-cache).

## Notes and limitations

- **Linux x86_64 and aarch64.** Both architectures use the same assembly;
  `sharpLibvips` selects the sharp native addon of the host CPU. The distro
  package CI builds and packages arm64 payloads. The separate
  `.github/workflows/nix.yml` workflow builds all Nix packages, including the
  desktop package and its build-time probes, on native x64 and arm64 runners.
- **Closure size.** The output itself is ~384 MB (the Electron binary is
  ~258 MB of it). At runtime it reuses the `deepseek-harness-git` store tree
  for the bundled dsh payload, so the two packages share one copy of the
  application rather than duplicating it.
- **Auto-update is inert.** Upstream's Desktop build ships
  `electron-updater`, but no Nix-managed installation is ever updated by it —
  upgrades go through `nix`. The updater is present because the application
  imports it unconditionally.
- **Not affiliated with DeepSeek.** This is a downstream repackaging.
