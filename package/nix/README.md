# DeepSeek Harness on Nix

> English · [简体中文](README_zh_CN.md)

Nix packaging for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). The Linux patches these packages apply live in [`src/`](../../src); this directory holds the Nix expressions, the pinned manifests and the build-time guards.

## Packages

| Attribute | Directory | What it builds |
|---|---|---|
| `deepseek-harness` | [`npm/`](npm) | `dsh` assembled from the official npm tarball, resolved through a pinned `package-lock.json` |
| `deepseek-harness-git` | [`git/`](git) | `dsh` built from the upstream `dsh-v*` tag tarball, with `pnpm-deps.json` extracted from its lockfile; the base the desktop package reuses |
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

## Optional binary cache

The public `mooling` Cachix cache provides release builds of the desktop and Git CLI for both Linux architectures, not the npm CLI. When using this flake directly, accept its cache settings only if you trust the cache operator. When using it as an input, Nix does not inherit the input's `nixConfig`. On NixOS, add the following to your system configuration and apply it before installing the package:

```nix
nix.settings = {
  extra-substituters = [ "https://mooling.cachix.org" ];
  extra-trusted-public-keys = [
    "mooling.cachix.org-1:9XeEiZWSaN4ngXeefj2BSjXFNSmbKpfrisiUJrf9A6M="
  ];
};
```

**Nix matches store paths, not version numbers.** For the best chance of a hit, select a release tag and use `inputs.deepseek-harness-linux.packages.${pkgs.system}` as above. Your system can keep its own `nixpkgs` pin: `pkgs.system` only selects the architecture. Leave this flake's `nixpkgs` input at the revision in its lock file. Setting `inputs.deepseek-harness-linux.inputs.nixpkgs.follows = "nixpkgs";` or importing the expressions with your own `pkgs` can change dependencies and store paths, so Nix may build locally even for the same DSH version.

CI uses a locked `nixos-unstable` snapshot, not the channel tip on each build. A cache hit avoids building the application, but Nix may still download runtime dependencies that differ from those on your system. All three packages can be evaluated without import from derivation (IFD). CI accepts the flake's `allow-import-from-derivation = false` setting, so reading build outputs during evaluation fails the build.

## CI

The `.github/workflows/nix.yml` workflow builds all three packages with `nix build` on native x86_64 and aarch64 runners. It follows the distro workflow's push filters and supports manual dispatch. The CLI packages run their install-check version probes, and the desktop package runs its anchor, identity and runtime guards during the build.

All builds can read the public cache alongside the GitHub Actions store cache. Only a validated `release: v<version>` push at the tip of this repository's `main` can publish. Set the `CACHIX_AUTH_TOKEN` Actions secret to a token with write access to `mooling`. Each runner checks that the desktop closure includes the Git CLI and excludes the npm CLI, then uploads only that closure. A missing token or failed upload produces a warning without failing the build.

For ordinary builds and manual runs, see **Cachix upload estimate** in the Actions run summary. CI anonymously queries `mooling` for missing desktop closure paths and compresses only those NARs locally with zstd level 2. The summary shows each architecture and a combined total that counts shared store paths only once. This estimates the additional upload at query time, not billed storage or remaining quota. An unavailable estimate does not fail the build or count as zero. These runs never upload to Cachix or change pins.

After upload, CI updates `deepseek-harness-desktop-x86_64-linux` or `deepseek-harness-desktop-aarch64-linux` with `--keep-revisions 1`. Each pin protects the latest successful closure for its architecture. Older paths become eligible for [Cachix garbage collection](https://docs.cachix.org/garbage-collection); CI does not clear the shared cache.

## Updating

Each package has an `update.sh` that resolves a new upstream release and rewrites its pins: `git/update.sh` also keeps the desktop package's README version line in sync, because the desktop package derives `version` and `pnpmVersion` from `git/hashes.json` instead of restating them. The desktop package's patch anchors and measurement notes are deliberately left alone — they are evidence of a manual re-check, and the update script only touches pins.
