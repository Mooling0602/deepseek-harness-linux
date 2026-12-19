# deepseek-harness-desktop

> English · [中文（简体）](README_zh_CN.md)

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) as a
**desktop application** — the Electron shell from upstream
[`apps/desktop`](https://github.com/deepseek-ai/deepseek-harness/tree/master/apps/desktop),
repacked for Linux. Upstream ships installers for Windows and macOS only; this
package produces the equivalent runtime tree for `x86_64-linux` and `aarch64-linux`.

Current version: 0.3.0-rc.4 (follows [`deepseek-harness-git`](../git)).

## What this is

Upstream's Desktop target is an Electron application whose packaging pipeline
(`apps/desktop/scripts/`, `electron-builder`) supports `win-x64`,
`mac-arm64` and `mac-x64`. The restriction is entirely in that packaging
layer: `resolveDesktopBuildTarget` rejects any other target, and the
surrounding scripts download Windows/macOS-specific signing and installer
tooling. The application's runtime code contains no platform assumption for
Linux beyond what Electron itself provides.

This package therefore **rebuilds only the assembly step**. It takes the already-built application from `deepseek-harness-git` (the same `lib/`, `renderer/` and workspace packages upstream's build produces), pairs it with nixpkgs' Electron, and writes the resource tree that `app.getAppPath()`/`process.resourcesPath` expect. No upstream source file is touched and nothing is recompiled. In addition to the Desktop-only Computer use backend and built-in plugin wiring, the bundled main process `resources/app/lib/main.js` receives Linux patches applied at install time from the repository's [`src/`](../../../src) directory: four shell behaviours from `desktop-shell-patch.mjs`, two window-glass patches from `desktop-window-glass.mjs` and three menu-locale patches from `desktop-menu-locale.mjs` (see below).

The result behaves like the official desktop build: it starts a local dsh
server, opens the desktop window, and reads the same skill, pnpm and
primary-runtime payloads from `resources/runtime/`.

## Computer use on Linux (experimental)

The built-in **Computer use** plugin includes [`cua-linux`](https://github.com/Mooling0602/dsh-cua-linux) after the Windows backend. Only Desktop gets this component; neither CLI package nor your profile is modified. The package does not enable Computer use for you: open **Plugins → Built-in plugin settings** and enable **Computer use** (the profile switch is `ui-cua.enabled`).

The Linux backend builds as a self-contained RC.4 provider and uses DSH's native `installCua` registration, per-application consent and `cua_run_code` (raw `cua` in the PTC preset). Every `getApp` and `launchApp` call must choose `mode` (`current` or `virtual`) and `interaction` (`at-spi` or `visual`) explicitly: programs use `cua.getApp(selector, { mode, interaction })`, while raw calls pass `params.mode` and `params.interaction`. Current Desktop `at-spi` discovers and operates accessible applications through AT-SPI, reads approved windows and their accessibility trees, invokes controls and edits text; its screenshots use the window-only XDG ScreenCast portal picker. Current Desktop `visual` is deliberately best-effort: it matches fresh windows by title or app ID, asks separately for one user-selected portal monitor stream as an output observation, and does not verify application ownership or exact focus; permission-card artwork resolved from desktop entries is presentation-only and never proves ownership. By default that monitor selection lasts only for the driver connection. Enabling `saveScreenCaptureAuthorization` (default false, shown as **保存屏幕捕获授权**) asks Portal to persist the selection and lets the driver store only Portal's opaque restore token in a private state file for later driver connections. A private cross-process lock serializes restore and replacement through the Portal Start response, and a replacement token is saved before stream validation; waiting counts against the screenshot deadline and an unavailable lock or state directory fails the capture. The Linux permission-page patch mounts this provider setting as a Preferences switch backed by the `cua-linux` config entry. Disabling the option stops using the token and attempts to remove the local copy on the next helper start without revoking Portal's grant; removal can fail when storage is inaccessible or another process holds the lock. On the Virtual Screen, when both interactions uniquely identify the same live process, `app.setInteraction(...)` or raw `setInteraction` switches in place without relaunching or changing environment; a repeat returns `changed: false`, and a successful change invalidates earlier observations. The Current Desktop supports both interactions only through separate explicit `getApp` selections: in-place switching in either direction returns `INTERACTION_UNAVAILABLE` (repeating `visual` returns `changed: false` without checking liveness). After application consent, `getApp` can launch an idle installed entry in the explicitly selected environment and interaction: Current Desktop starts the approved desktop entry in the logged-in graphical session and waits for a fresh accessible or best-effort visual target, while the Virtual Screen launches it in the isolated session. The normal `getApp` flow completes the approved pending launch automatically; `app.launch` or raw `launchApp` accepts only an existing pending handle for that environment and never starts an extra instance of a running app. When a task needs startup flags or environment variables that cua cannot supply, the supplemental `linux-app-launch` skill permits a user-authorized direct shell launch as a narrow Linux startup exception; it returns no handle, grants no CUA access and never bypasses an application, Portal or system-input decision, so the app must be rediscovered and granted a fresh handle before operation. When a skill registry is mounted, `offerSkill` also registers the supplemental `linux-at-spi-setup` and `linux-app-launch` skills: the first proactively offers user-authorized AT-SPI setup, uses the documented check, enable and restore commands as a baseline, and requires the agent to diagnose and resolve session-specific failures within the granted scope (the plugin itself does not enable AT-SPI), while the second explains consent-bound launches and the limited direct-shell startup exception. With `offerSkill: false` all CUA skills are withheld and the setup steps and launch policy remain inline in guidance.

Focus-dependent operations require a supported desktop backend. A complete X11 session uses EWMH window metadata and `_NET_ACTIVE_WINDOW`; on Wayland the driver requires a compositor that advertises the wlroots foreign-toplevel manager and a matching seat, then verifies that the selected accessible window is the single active window. This path is validated against headless Umbriel; other wlroots-family desktops, GNOME and KDE Wayland have not been validated. Without a supported backend, strict AT-SPI activation and input return an explicit error. The driver does not invoke an external Umbriel binary. Current Desktop system input remains off until **Allow requests to use the system mouse and keyboard** is enabled in Preferences and every supported call passes `useSystemInput: true`. AT-SPI keyboard input validates the foreground target on a supported backend; Current Desktop visual input is global best-effort: keyboard input goes to the current focus, pointer actions require a fresh selected-output screenshot and a readable X11 or wlroots output layout, and they are not confined to the hinted application. The RC.4 tool schema has no system-input option for `typeText`, so Current Desktop system text entry uses AT-SPI `setValue`; `typeText` on the Virtual Screen accepts Unicode. On the Current Desktop system keyboard path, `pressKey` and `sendKeyEvent` accept printable US-layout ASCII plus named navigation, modifier and function keys.

The Virtual Screen is independent of the desktop backend: it runs in private Sway with its own pointer, keyboard and geometry, accepts arbitrary Unicode through `typeText(text)`, and shows a preview overlay. Its screenshots and pointer actions work without system input permission. Plugin configuration controls the indicator, preview and virtual-screen geometry through `indicator`, `preview` and `virtualScreen`; `screenshotTimeoutMs` defaults to 30 seconds to include the time needed to choose a portal window. `DSH_CUA_CAPTURE` is no longer read, and the virtual screen's appearance follows the host automatically.

To test an unpublished backend, pass `cuaLinuxSource = /absolute/path/to/dsh-cua-linux;` to this package.

Packaging builds the provider and Rust wrapper from the backend's `src/cua-linux/` package layout using the expressions under `package/nix/cua-linux/`; it does not evaluate the backend repository's historical RC.2 Nix files. The compiler emits all six provider modules, including `skill.js` for the supplemental `linux-at-spi-setup` and `linux-app-launch` skills. `@deepseek-ai/schemastery` resolves through explicit links. Because the upstream RC.4 shared `@deepseek-ai/dsh-cua` provider only validates macOS and Windows permission observations, the Nix package copies its writable runtime files into `cuaShared`, keeps its original pnpm links and source tree anchored in place, and runs `src/cua-linux-permissions-patch.mjs` with the Linux provider's locale directory. That patch extends the system permission result union, generated Zod and JSON codecs, type declaration and Linux status card, and mounts the provider's opt-in `saveScreenCaptureAuthorization` setting as a Preferences switch backed by the `cua-linux` config entry; application grants, action schemas and the native protocol stay unchanged. The switch's title and description come from the provider's exported `locale/en.json` and `locale/zh.json`, with other client locales falling back to English. Because RC.4 exposes only volatile fields through settings forms, `src/cua-linux-settings-patch.mjs` also marks this provider field volatile, unwraps its live value when building native startup configuration, and adapts the upstream install check's assertions. Both the backend and the built-in plugin resolve this same `cuaShared` copy. Packaging admits Linux to the built-in `ui-cua` platform gate and adds the `cua-linux` row to the `cua-runtime` group directly after `cua-windows`, with `agentPreset: ptc`; the provider defaults supply the 30-second screenshot timeout and opt-in `saveScreenCaptureAuthorization: false`. The patch fails the build if the pinned provider version or an upstream anchor changes. The permission page reports AT-SPI and portal screenshot availability, not permanent screen-recording permission.

## Desktop integration (Linux)

Upstream gates several desktop behaviours on `win32`, and one Linux gap is
borrowed from a downstream fix. All four are small patches applied to the
bundled `lib/main.js` by `desktop-shell-patch.mjs` — each anchored on text
verified to occur exactly once in the bundle, so an upstream bump that moves
the code fails the build instead of shipping a half-patched shell:

- **Tray icon.** Closing the window already hides it (page and Host keep
  running) on every platform, but upstream creates the tray — the way back to
  that window — on Windows only. Linux now gets the same `DesktopTray`: click
  reopens the window, the context menu offers Open/Quit, and the first close
  shows the one-time "you can reopen the window from the system tray" notice
  (upstream's own Windows copy) before hiding. The icon registers over
  StatusNotifierItem like every Electron tray on Linux; no extra library is
  involved. On GNOME the AppIndicator extension is needed for the icon to
  appear, as for any SNI application.
- **Desktop notifications.** Electron sends Linux notifications through
  `libnotify`, which it dlopens by soname at first use; when the library is
  missing it only logs `Unable to find libnotify; notifications disabled`. The
  launcher therefore puts `libnotify` on `LD_LIBRARY_PATH`, and the build
  probes exactly that resolution path from inside the shipped binary, so
  notifications cannot degrade silently. Delivery follows the FreeDesktop
  Desktop Notifications specification and needs a notification daemon (any
  mainstream desktop provides one).
- **Hidden menu bar.** On Linux the application menu appears as a menu bar in
  every window. `DSH_DESKTOP_HIDE_MENUBAR=1` (the default) hides it without
  removing the menu, so its accelerators (Edit menu, F12 dev tools) keep
  working; `DSH_DESKTOP_HIDE_MENUBAR=0` shows the bar again. Upstream ships no
  control for this, hence the environment variable.
- **Graceful signal shutdown.** `SIGINT`/`SIGTERM` now quit through the
  shell's own teardown, and the Host spawns in its own process group so
  terminal signals belong to the shell alone — adapted from
  [Moraxyc/deepseek-harness.nix `desktop-signal-shutdown.patch`](https://github.com/Moraxyc/deepseek-harness.nix/commit/c9999f47789aa77f21366571c8f05449cd671f49),
  to be dropped once upstream handles Linux terminal signals.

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
- The document the bundle serves from its own `serveWebDocument()` gets an
  injected style sheet holding the Linux counterpart of the rules the packaged
  Web UI ships for darwin, plus the small mask script described below. Four
  surfaces have to step aside before the backdrop is visible: the `html` and
  `body` background, the frame element (replaced by a 72% tint of its own
  `--dsw-alias-bg-base`, which keeps text legible over the blurred wallpaper),
  the sidebar column together with the `--dsw-specific-sidebar-fill` token its
  inner surface consumes, and the conversation root. Missing any one of them is
  enough to hide the blur, since a single opaque layer covers the rest. Content
  keeps the backgrounds it sets for itself, so cards and panels stay legible and
  the glass shows around the interface.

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
  28px of content: the market head's content boxes are masked below the head's
  own bottom edge, and the plugin page bar's around the bar's compact height
  (its head clips to `--plugin-header-paint-height` while the list scrolls, so
  the boundary sits there rather than at the bar box's full height). The
  expanded think row's disclosure header does the same below its bottom edge
  once it sticks, but over a longer 48px band — the header itself is only 24px
  tall, so a band that ends at its edge would squeeze the transition into the
  header and leave it barely visible. The composer seat masks the transcript's
  message column, which is a sibling of the seat, against the seat's top edge:
  prose fades out over the 48px above the composer and is hidden underneath it,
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
    match app-id=r#"^deepseek-ai-dsh-desktop$"#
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

The window itself keeps `frame: true`: niri draws the decorations server side
(rounded corners, border and focus ring, through `prefer-no-csd`,
`clip-to-geometry` and `draw-border-with-background false`), so the client
neither draws decorations nor needs drag regions of its own. The patch adds no
frame option and no `-webkit-app-region` rule.

### Menu localization

The shell keeps its own `en` and `zh` message tables and drives most of its
menu items from them, but three menu surfaces were left to Electron:
`desktop-menu-locale.mjs` is what localizes them, and it does so without ever
writing a Chinese string into the patch:

- **Edit menu.** `platformMenus()` builds the Edit menu as `{ role: "editMenu" }`
  off macOS. On Linux Electron renders a role's label in English whatever the
  locale — the running window shows `Edit`, `Undo`, `Cut`, `Select All` on a
  `zh-CN` desktop — so the Linux branch spells the items out, each keeping its
  role and taking its `label` from `currentDesktopLocale().messages`. Keeping
  the roles is what preserves behaviour and the default accelerators; only the
  labels change.
- **Right-click menu.** The context-menu template maps an item's `role` to
  `messages[item.role]`, but the condition enabling that was `win32`. It now
  covers every non-macOS platform, so `Copy`/`Paste`/`Select All` follow the
  shell's locale on Linux too.
- **Quit item.** The application menu's quit entry read `quitApplication` on
  macOS and `exitApplication` on Windows, with an empty `{}` for Linux. Linux
  now gets `quitApplication` — "退出 DeepSeek Harness", the same item macOS
  shows — rather than the bare `quit` ("退出").

An English session resolves to the `en` table and therefore shows
`Edit`/`Undo`/`Copy`/`Quit DeepSeek Harness`; nothing is hardcoded to Chinese.
The labels are read inside the functions that build the templates, and
`platformMenus()` rebuilds its template on every call while
`refreshApplicationMenu()` runs at startup, when the stored language preference
loads and on the `localeChanged` IPC — so switching language re-labels the
menus instead of leaving the previous language in place. macOS is left alone:
AppKit localizes its standard menu itself, and the non-macOS branch is what the
patches touch.

The launcher entry is the one piece outside the shell's message table, so it is
localized in the `.desktop` file instead: `Comment[zh_CN]` carries the Chinese
blurb, and a desktop in any other language falls back to `Comment=`. `Name=`
needs no variant because the product name is not translated in the shell's own
table either.

### Desktop identity

A window finds its icon in a task bar by name, and the name has four spellings
that all have to agree: the Wayland `app_id`, the X11 `WM_CLASS`, the
`.desktop` file name, and the entry's `StartupWMClass`. The first two are not
this package's to choose — Electron derives them from the application manifest
(`packageJson.desktopName`, else a slug of `app.name`), and the window reports
what it likes regardless of what the package installs. Those two were
`deepseek-ai-dsh-desktop` (from the private package name
`@deepseek-ai/dsh-desktop`) while the entry was installed as
`deepseek-harness.desktop`, so no shell could match the pair and a Wayland task
bar fell back to its generic icon.

The entry is therefore named after the id Electron actually reports, and
`StartupWMClass` carries the same value instead of the product name.
`desktop-identity.mjs` re-derives the id from the shipped manifest with
Electron's own algorithm and checks the file name, `StartupWMClass` and `Icon=`
against it at build time, so an upstream rename of that private package fails
the build and names both sides rather than silently un-matching every window.

The icon is installed under the same identity, in both the raster form the
window and tray use and the vector original upstream ships.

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

Nine things are checked at build time rather than discovered at launch (the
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
- `desktop-menu-locale.mjs` does the same for the three menu-locale patches.
  Here the anchor check is also the guard that keeps an English session English:
  a label is only ever read from the shell's message table, so an anchor that
  moved fails the build rather than leaving a hardcoded string behind.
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

Because of this, bumping the version is
`package/nix/git/update.sh` alone — this package has no
pin of its own and needs no separate update step. Its lists are checked against
the new upstream tree during the build. That script also keeps the
`Current version:` line at the top of this file in sync, and nothing else here.

Some version numbers in this package are recorded evidence rather than pins,
and the update script deliberately leaves them alone:

- The bundle version each patch was last verified against, in the header of
  `desktop-shell-patch.mjs` (currently `0.2.2-rc.2`), of
  `desktop-window-glass.mjs` (currently `0.2.2-rc.2`) and of
  `desktop-menu-locale.mjs` (currently `0.2.2-rc.2`). Those are evidence,
  not pins: the anchors are re-checked against every new tree by the build
  itself, so a stale number is honest — it says which bundle the patch was last
  inspected by eye on. Rewriting it automatically would claim a re-verification
  that never happened.
- The Electron, Node and libvips versions in note 5 of `desktop.nix`. The sharp
  crash was measured on those exact builds; the numbers are what makes the
  note checkable, and a bump here changes none of the measurements.

Update them by hand, and only after actually re-checking the anchors or
re-running the sharp probe on the new versions.

## Usage

```console
nix build .#deepseek-harness-desktop
./result/bin/deepseek-harness
```

Or, from a NixOS configuration:

```nix
inputs.deepseek-harness-linux.url = "github:Mooling0602/deepseek-harness-linux";

environment.systemPackages = [ inputs.deepseek-harness-linux.packages.${pkgs.system}.deepseek-harness-desktop ];
```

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
