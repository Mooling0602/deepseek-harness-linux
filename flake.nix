{
  description = "DeepSeek Harness for Linux: distro packaging and Linux patches";

  nixConfig = {
    allow-import-from-derivation = false;
    extra-substituters = [ "https://mooling.cachix.org" ];
    extra-trusted-public-keys = [
      "mooling.cachix.org-1:9XeEiZWSaN4ngXeefj2BSjXFNSmbKpfrisiUJrf9A6M="
    ];
  };

  inputs = {
    # zstd flavored nixexprs tarball, ~10x faster to decompress than .tar.xz.
    # The .tar.xz flavor is discontinued after 2027-12-31.
    # https://github.com/NixOS/nixpkgs/pull/535272
    nixpkgs.url = "https://channels.nixos.org/nixos-unstable/nixexprs.tar.zst";
    importPnpmLock = {
      url = "git+https://tangled.org/scrumplex.net/importPnpmLock.nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = { self, nixpkgs, importPnpmLock }: let
    # Every package in this repository is assembled for Linux only (the desktop
    # package's Electron shell and the CLI's bwrap sandbox are the constraints),
    # so the set is not widened to platforms that cannot build it. Both Linux
    # architectures the distro packages support are declared here as well.
    forAllSystems = nixpkgs.lib.genAttrs [ "x86_64-linux" "aarch64-linux" ];
    pkgsFor = system: import nixpkgs {
      inherit system;
      config.allowUnfree = true;
      overlays = [ importPnpmLock.overlays.default ];
    };
    packagesFor = system: import ./package/nix/default.nix { pkgs = pkgsFor system; };
  in {
    packages = forAllSystems packagesFor;

    legacyPackages = forAllSystems packagesFor;
  };
}
