#!/usr/bin/env node
/**
 * Hide the Linux workspace caption on tiling compositors.
 *
 * DSH 0.4 draws its own 40px caption on Linux: the main window is created with
 * `frame: false`, and preload-app.cjs marks the document root with
 * `data-windows-titlebar`, adding a drag strip and the minimise, maximize and
 * close controls. That is useful on a floating desktop, but on a tiling
 * compositor the compositor already owns the window frame and the caption only
 * costs vertical space. The titlebar attribute also changes the page layout
 * (top padding, a caption-height sidebar toggle, tooltip placement), so merely
 * hiding the controls would leave a blank strip and the caption-specific
 * layout behind. Returning from installWorkspaceCaption() before it marks the
 * root avoids all three: no drag strip, no caption menu and no window controls,
 * and the page takes its ordinary titlebar-free layout.
 *
 * Auto detection is by environment only, because the preload cannot talk to
 * every wayland protocol. It reads the compositor names in XDG_CURRENT_DESKTOP,
 * XDG_SESSION_DESKTOP and DESKTOP_SESSION, plus the well-known per-compositor
 * socket variables. DSH_DESKTOP_TITLEBAR overrides the decision: `hide` always
 * hides the caption on Linux (even under a compositor not recognised here),
 * `show` keeps upstream's caption, and the default `auto` hides it only under a
 * recognised tiling compositor. Other platforms and non-tiling desktops are
 * left untouched.
 *
 * The welcome window is also frameless on Linux and uses its own preload. The
 * same helper therefore hides its 36px caption row and skips its two window
 * controls when the decision is to hide. welcome.css already honours the
 * `hidden` attribute with display:none, so the row is hidden without injecting
 * a style, which the welcome document's CSP would reject. A MutationObserver
 * re-applies the attribute whenever the welcome view rerenders the row.
 *
 * Both files are compiled bundles, and the anchors below were verified against
 * 0.4.0-alpha.2. They are checked to occur exactly once, and each rewritten
 * file is parsed with `node --check` after it is rewritten.
 */
import { spawnSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"

const [, , appPreloadPath, welcomePreloadPath] = process.argv
if (appPreloadPath === undefined || welcomePreloadPath === undefined) {
  console.error("usage: desktop-titlebar.mjs <path/to/lib/preload-app.cjs> <path/to/lib/preload-welcome.cjs>")
  process.exit(2)
}

/** Plain indexOf rather than a regex, so anchors are matched literally. */
function countOccurrences(text, needle) {
  let count = 0
  let at = text.indexOf(needle)
  while (at !== -1) {
    count += 1
    at = text.indexOf(needle, at + needle.length)
  }
  return count
}

function checkSyntax(path) {
  // Both files are CommonJS preloads, so --check parses them as scripts.
  const check = spawnSync(process.execPath, ["--check", path], { encoding: "utf8" })
  if (check.status !== 0) {
    console.error(`desktop titlebar: ${path} does not parse:`)
    console.error(check.stderr || check.stdout)
    process.exit(1)
  }
}

const hideHelper = `// [dsh-desktop] Tiling compositors draw their own window chrome. Leave this
// document without the caption attribute so the shared layout uses its ordinary
// titlebar-free form; see desktop-titlebar.mjs for the override contract.
function dshHideLinuxTitlebar() {
\tif (process.platform !== "linux") return false;
\tconst choice = (process.env.DSH_DESKTOP_TITLEBAR || "auto").trim().toLowerCase();
\tif (choice === "hide") return true;
\tif (choice === "show") return false;
\tif (choice !== "auto") console.warn("[dsh-desktop] DSH_DESKTOP_TITLEBAR=" + JSON.stringify(choice) + " is not auto, show or hide; using auto.");
\tconst tiling = new Set(["niri", "hyprland", "sway", "swayfx", "i3", "umbriel", "river", "bspwm", "dwm", "awesome", "qtile", "herbstluftwm", "xmonad", "spectrwm", "stumpwm", "leftwm", "dwl", "exwm", "newm", "velox"]);
\tconst desktopNames = [process.env.XDG_CURRENT_DESKTOP, process.env.XDG_SESSION_DESKTOP, process.env.DESKTOP_SESSION]
\t\t.filter(Boolean).join(":").toLowerCase().split(/[^a-z0-9]+/);
\tif (desktopNames.some((name) => tiling.has(name))) return true;
\treturn ["NIRI_SOCKET", "HYPRLAND_INSTANCE_SIGNATURE", "SWAYSOCK", "SWAY_SOCKET", "I3SOCK", "UMBRIEL_SOCKET", "RIVER_SOCKET", "BSPWM_SOCKET", "AWESOME_SOCKET"].some((name) => Boolean(process.env[name]));
}`

const appAnchor = 'function installWorkspaceCaption() {\n\tif (process.platform !== "win32" && process.platform !== "linux") return;\n'
const appPatches = [
  {
    name: "workspace-caption-tiling",
    why: "skip the custom Linux caption and its titlebar-specific page layout on tiling compositors",
    anchor: appAnchor,
    replacement: `${hideHelper}\n\n${appAnchor}\tif (dshHideLinuxTitlebar()) return;\n`,
  },
]

const welcomeAnchor = 'if (process.platform === "linux") installLinuxCaption(locale);'
const welcomePatches = [
  {
    name: "welcome-caption-tiling",
    why: "skip the welcome window's custom Linux controls and collapse its empty caption row on tiling compositors",
    anchor: welcomeAnchor,
    replacement:
      `${hideHelper}\n\n`
      + `// [dsh-desktop] The welcome window is frameless on Linux too. Under a tiling\n`
      + `// compositor skip its controls and collapse the empty 36px drag row that\n`
      + `// welcome.css reserves for them. The stylesheet's [hidden] rule supplies the\n`
      + `// display:none, so nothing here trips the document's CSP.\n`
      + `if (process.platform === "linux") {\n`
      + `\tif (dshHideLinuxTitlebar()) {\n`
      + `\t\tconst hideCaptionRow = () => {\n`
      + `\t\t\tconst hide = () => {\n`
      + `\t\t\t\tfor (const bar of document.querySelectorAll("#root > .titlebar")) bar.hidden = true;\n`
      + `\t\t\t};\n`
      + `\t\t\tnew MutationObserver(hide).observe(document.documentElement, { childList: true, subtree: true });\n`
      + `\t\t\thide();\n`
      + `\t\t};\n`
      + `\t\tif (document.readyState === "loading") window.addEventListener("DOMContentLoaded", hideCaptionRow, { once: true });\n`
      + `\t\telse hideCaptionRow();\n`
      + `\t} else {\n`
      + `\t\tinstallLinuxCaption(locale);\n`
      + `\t}\n`
      + `}`,
  },
]

function patch(path, patches) {
  let output = readFileSync(path, "utf8")
  for (const patch of patches) {
    const count = countOccurrences(output, patch.anchor)
    if (count !== 1) {
      console.error(`desktop titlebar: anchor for ${patch.name} matches ${count} times, expected exactly once`)
      process.exit(1)
    }
    output = output.replace(patch.anchor, patch.replacement)
  }
  writeFileSync(path, output)
  checkSyntax(path)
  console.log(`desktop titlebar: applied ${patches.length} patch to ${path}`)
}

patch(appPreloadPath, appPatches)
patch(welcomePreloadPath, welcomePatches)
