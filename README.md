# deepseek-harness-linux

A community package project for DeepSeek Harness desktop. For nix, npm and source code package are also provided.

## Patches

Patches in `src/` will add fixes and features especially for Linux for DeepSeek Harness desktop client.

Here are applied patches:

- Wayland compositor appearence improvements, including background blur, menu bar hide.
- I18n right click menu (for Chinese users)
- Disable update module for some packaging system
- Linux backend for @deepseek-ai/dsh-cua-bundle (use [@mooling0602/dsh-cua-linux](https://github.com/Mooling0602/dsh-cua-linux))

## Distro packaging

Packaging codes is in `package/<format>`. Here are supported formats:

- pacman (`*.pkg.tar.gz` or `*.pkg.tar.xz`)
- deb (*.deb)
- rpm (*.rpm)
- AppImage (*.AppImage)
- tarball (*.tar.gz, portable)
- nix (flake.nix)
- and more...
