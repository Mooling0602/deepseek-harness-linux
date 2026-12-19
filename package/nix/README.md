# DeepSeek Harness on Nix

> English · [简体中文](README_zh_CN.md)

Nix packaging for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). The Linux patches these packages apply live in [`src/`](../../src); this directory holds the Nix expressions, the pinned manifests and the build-time guards.

## Packages

| Attribute | Directory | What it builds |
|---|---|---|
| `deepseek-harness` | [`npm/`](npm) | `dsh` assembled from the official npm tarball, resolved through a pinned `package-lock.json` |
| `deepseek-harness-git` | [`git/`](git) | `dsh` built from the upstream `dsh-v*` tag tarball, resolved through a vendored `pnpm-lock.yaml`; the base the desktop package reuses |
| `deepseek-harness-desktop` | [`desktop/`](desktop) | the Electron desktop application assembled for Linux from upstream `apps/desktop` (`x86_64-linux` and `aarch64-linux`) |

Each directory has its own README with the design notes: what the build does, which invariant it enforces and why. Start with [`desktop`](desktop/README.md) if you are here for the packaged application.

## Usage

The flake at the repository root exposes these packages, so a checkout builds directly:

```console
nix build .#deepseek-harness-desktop
./result/bin/deepseek-harness
```

From another flake:

```nix
inputs.deepseek-harness-linux.url = "github:Mooling0602/deepseek-harness-linux";
```

Then use `inputs.deepseek-harness-linux.packages.${pkgs.system}.deepseek-harness-desktop` (or `-git`, or the npm package) in a NixOS configuration.

`default.nix` exposes the same attributes for non-flake use (`nix-build ./default.nix -A deepseek-harness-git`), but it expects the `importPnpmLock` overlay from [importPnpmLock.nix](https://tangled.org/scrumplex.net/importPnpmLock.nix) to be present in `pkgs` — the flake wires that up, `nix-build` does not.

## CI

The `.github/workflows/nix.yml` workflow builds all three packages with `nix build` on native x86_64 and aarch64 runners. It follows the distro workflow's push filters and supports manual dispatch. The CLI packages run their install-check version probes, and the desktop package runs its anchor, identity and runtime guards during the build.

## Updating

Each package has an `update.sh` that resolves a new upstream release and rewrites its pins: `git/update.sh` also keeps the desktop package's README version line in sync, because the desktop package derives `version` and `pnpmVersion` from `git/hashes.json` instead of restating them. The desktop package's patch anchors and measurement notes are deliberately left alone — they are evidence of a manual re-check, and the update script only touches pins.
