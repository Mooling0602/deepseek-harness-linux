# deepseek-harness-linux

A community package project for DeepSeek Harness desktop. For nix, npm and source code package are also provided.

## Patches

Patches in `src/` will add fixes and features especially for Linux for DeepSeek Harness desktop client.

Here are applied patches:

- Wayland compositor appearence improvements, including background blur, menu bar hide.
- I18n right click menu (for Chinese users)
- Disable update module for some packaging system
- Linux backend for the built-in Computer use plugin (use [@mooling0602/dsh-cua-linux](https://github.com/Mooling0602/dsh-cua-linux))

## Distro packaging

Packaging code for non-Nix distributions is in `package/<format>`. All formats share one portable payload, built from the pinned upstream source by `package/common/build-app.sh`; each format then packs it natively:

- deb (`package/deb`, `dpkg-deb`)
- rpm (`package/rpm`, `rpmbuild`)
- pacman (`package/pacman`, `*.pkg.tar.zst`)
- AppImage (`package/appimage`)
- tarball (`package/tarball`, `*.tar.zst` with `install.sh`)
- nix (flake at the repository root)

```console
package/common/build-app.sh   # once
package/deb/build.sh          # then per format
```

Both x86_64 and aarch64 are supported. The `.github/workflows/packages.yml` workflow builds each payload natively on the matching GitHub-hosted architecture, runs the deb and rpm builds inside Debian and Fedora containers, and builds the Arch package on the matching runner using libarchive and zstd. It runs on pushes to `main` except when the head commit uses a no-build type documented in the packaging README, and manual dispatch always builds; skipped pushes no longer cancel another build. A `release: v<version>` commit on `main` is validated by `.github/workflows/release.yml`, which waits for that commit's CI runs, collects the successfully produced final packages, creates the annotated tag and publishes the GitHub Release from the matching CHANGELOG section. Manual release dispatch only repairs missing assets and never rebuilds or overwrites an existing Release. See [the packaging README](package/README.md) and [the release conventions](AGENTS.md).

## Nix

The flake lives at the repository root; the package expressions it exposes are in `package/nix`:

```console
nix build .#deepseek-harness-desktop
```

It provides the CLI built from the upstream tag tarball (`deepseek-harness-git`), the npm-tarball variant (`deepseek-harness`) and the Linux desktop application (`deepseek-harness-desktop`). See [its README](package/nix/README.md).

The `.github/workflows/nix.yml` workflow builds all three packages natively on x86_64 and aarch64 runners, so their build-time install checks and guards run in CI. It uses the same push filters as the distro workflow and can also be dispatched manually.
