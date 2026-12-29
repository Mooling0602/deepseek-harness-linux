# DeepSeek Harness for Linux

English · [简体中文](README_zh_CN.md) · [Releases](https://github.com/Mooling0602/deepseek-harness-linux/releases) · [Changelog](CHANGELOG.md)

Community builds of the [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) desktop app for **x86_64** and **aarch64** Linux. This project is not affiliated with DeepSeek. The [Nix flake](package/nix/README.md) also packages the standalone `dsh` CLI from source and from npm.

## Install the desktop app

Run `uname -m` to check your architecture. In [Releases](https://github.com/Mooling0602/deepseek-harness-linux/releases), download **one** matching asset, not GitHub's source archive. For example, `0.4.0-rc.2-1` is Linux build 1 of upstream `0.4.0-rc.2`. The app still reports the upstream version.

From the download directory, set the filename prefix for your release, then run **only the command for your format**:

```sh
pkg="deepseek-harness-0.4.0-rc.2-1-linux-$(uname -m)"
```

| System | Asset | Command |
| --- | --- | --- |
| Debian / Ubuntu | `.deb` | `sudo apt install "./$pkg.deb"` |
| Fedora | `.rpm` | `sudo dnf install "./$pkg.rpm"` |
| Arch Linux | `.pkg.tar.zst` | `sudo pacman -U "./$pkg.pkg.tar.zst"` |
| Run without installing | `.AppImage` | `chmod +x "./$pkg.AppImage" && "./$pkg.AppImage"` |
| Custom install location | `.tar.zst` | `tar --zstd -xf "$pkg.tar.zst"` then follow the [tarball instructions](package/README.md#tarball) |

After a native package install, open **DeepSeek Harness** from your application menu or run `deepseek-harness` as your normal user. To upgrade, install the newer file with the same package manager. The AppImage runs directly; replace the file to upgrade. See [runtime requirements and removal](package/README.md) for other formats.

## Run with Nix

With `nix-command` and `flakes` enabled, run the desktop app without cloning the repository or installing it into your profile:

```sh
nix run github:Mooling0602/deepseek-harness-linux/0.4.0-rc.2-1#deepseek-harness-desktop
```

For the **CLI** instead, run `dsh` from the same source build the desktop app uses:

```sh
nix run github:Mooling0602/deepseek-harness-linux/0.4.0-rc.2-1#deepseek-harness-git -- --help
```

The flake offers an [optional public Cachix cache](package/nix/README.md#optional-binary-cache). Accept the cache settings only if you trust the operator. See the [Nix guide](package/nix/README.md) for the npm CLI, `nix shell`, profile installs, NixOS and local builds.

## Linux desktop settings

- **Missing title bar or menu?** The app hides its title bar on known tiling desktops and hides the menu bar by default. Fully quit the app, then run `DSH_DESKTOP_TITLEBAR=show DSH_DESKTOP_HIDE_MENUBAR=0 deepseek-harness` to show both. The title bar also accepts `auto` (default) and `hide`.
- **Window blur** depends on your compositor. The [desktop guide](package/nix/desktop/README.md#window-glass) explains transparency, blur rules and localized menus.
- **Computer use** is a built-in DSH plugin enabled by default. It operates on your current desktop, not a virtual screen. You still control which apps it can access and which monitor you share. See [Computer use on Linux](package/nix/desktop/README.md#computer-use-on-linux).

## Build and maintain

Start with [distribution builds](package/README.md#build-from-source) or [Nix builds](package/nix/README.md#build-from-a-checkout). For dependency updates, CI and release repairs, see the [maintainer guide](package/MAINTENANCE.md).
