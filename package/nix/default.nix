# Package set of this repository. Import it from a flake (`flake.nix`) or call
# `nix-build`/`nix-shell` directly; the only requirement is a nixpkgs that
# provides the `importPnpmLock` overlay the git package builds against.
{ pkgs ? import <nixpkgs> { config.allowUnfree = true; } }:

{
  deepseek-harness = pkgs.callPackage ./npm/package.nix { };
  deepseek-harness-git = pkgs.callPackage ./git/package.nix { };
  deepseek-harness-desktop = pkgs.callPackage ./desktop/package.nix { };
}
