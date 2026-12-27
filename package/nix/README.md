# DeepSeek Harness on Nix

English · [简体中文](README_zh_CN.md) · [Project home](../../README.md) · [Distribution packages](../README.md)

The [flake](../../flake.nix) supports `x86_64-linux` and `aarch64-linux`. Enable `nix-command` and `flakes` in Nix. For a single invocation, replace `nix run` with `nix --extra-experimental-features 'nix-command flakes' run`. NixOS is not required.

## Packages

| Flake attribute and build notes | Command | Choose this for |
|---|---|---|
| [`deepseek-harness-desktop`](desktop/README.md) | `deepseek-harness` | Electron desktop app with the Linux Computer use provider |
| [`deepseek-harness-git`](git/README.md) | `dsh` | CLI built from a pinned upstream release tag, also used by Desktop |
| [`deepseek-harness`](npm/README.md) | `dsh` | CLI built from the official npm tarball |

There is no default package. Always include `#` and the attribute, not the command name. Desktop uses the Git CLI internally but does not put `dsh` on your `PATH`. Install **one** CLI alongside Desktop if needed: both CLI variants provide the same `bin/dsh`.

## Run without installing

Pick a command below. The examples pin a [release tag](https://github.com/Mooling0602/deepseek-harness-linux/releases) without a leading `v`. Omit `/0.4.0-rc.1-2` to follow the default branch. Nix can [download cached builds](#optional-binary-cache) or build locally on a miss.

```sh
nix run github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2#deepseek-harness-desktop
nix run github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2#deepseek-harness-git -- --version
nix run github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2#deepseek-harness -- --version
```

Arguments after `--` go to `dsh`. Replace `--version` with `--help` to see the available options. For several commands in the same temporary shell:

```sh
nix shell github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2#deepseek-harness-git
dsh --help
exit
```

## Install for one user

```sh
nix profile add github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2#deepseek-harness-desktop
nix profile list
deepseek-harness
```

Older Nix versions call `nix profile add` `nix profile install`. Use the entry name from `nix profile list` with `nix profile remove NAME`. To switch release tags, remove that entry and add the new reference. For a branch-based install, use `nix profile upgrade NAME` instead.

## Build from a checkout

From the repository root, `.` selects the local flake. `nix run` launches it directly; `nix build` leaves a `result` symlink for repeated use:

```sh
nix run .#deepseek-harness-git -- --version
nix build .#deepseek-harness-desktop
./result/bin/deepseek-harness
```

For a CLI build use `nix build .#deepseek-harness-git` or `nix build .#deepseek-harness`, then run `./result/bin/dsh --version`. Without flakes, [the package set](default.nix) accepts a `pkgs` argument. For source and desktop builds, supply the [importPnpmLock.nix](https://tangled.org/scrumplex.net/importPnpmLock.nix) overlay yourself.

## NixOS and Home Manager

Add this input to your own flake:

```nix
inputs.deepseek-harness-linux.url = "github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2";
```

In `outputs = inputs@{ ... }: ...`, pass `specialArgs = { inherit inputs; };` to `nixosSystem`. In a NixOS module:

```nix
{ inputs, pkgs, ... }:
let
  dsh = inputs.deepseek-harness-linux.packages.${pkgs.system};
in {
  environment.systemPackages = [ dsh.deepseek-harness-desktop dsh.deepseek-harness-git ];
}
```

For Home Manager, pass `inputs` via `extraSpecialArgs` and use `home.packages` instead. To upgrade a pinned installation, change the tag in the input URL and rebuild your configuration. For a branch input, run `nix flake update deepseek-harness-linux` in your configuration repository before rebuilding.

## Optional binary cache

The public `mooling` Cachix cache provides release builds of Desktop and the Git CLI for both architectures, not the npm CLI. Downloads need no token. Only the most recently pinned release per architecture is protected from garbage collection. When using this flake directly, accept its cache settings only if you trust the operator. If the Nix daemon ignores an untrusted substituter, ask the administrator to configure it system-wide. A parent flake does not inherit an input's `nixConfig`. On NixOS, apply the following system settings **before** installing the package:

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

## Maintenance

See the [maintainer guide](../MAINTENANCE.md) for source updates, CI checks, upload estimates and Cachix pins.
