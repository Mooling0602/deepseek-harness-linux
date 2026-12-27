# Linux 版 DeepSeek Harness

[English](README.md) · 简体中文 · [下载发行版](https://github.com/Mooling0602/deepseek-harness-linux/releases) · [更新日志](CHANGELOG.md)

本项目为 **x86_64** 和 **aarch64** Linux 提供 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 桌面版社区构建，非 DeepSeek 官方发行。[Nix flake](package/nix/README_zh_CN.md) 还提供从源码和 npm 包构建的两种独立 `dsh` 命令行工具。

## 安装桌面版

运行 `uname -m` 查看系统架构，在 [Releases](https://github.com/Mooling0602/deepseek-harness-linux/releases) 下载**一个**匹配的附件，不要选 GitHub 自动生成的源码压缩包。例如，`0.4.0-rc.1-2` 是上游 `0.4.0-rc.1` 的第 2 次 Linux 打包，应用内仍显示上游版本。

进入下载目录，按所选版本设置文件名前缀，然后**只执行表中对应格式的命令**：

```sh
pkg="deepseek-harness-0.4.0-rc.1-2-linux-$(uname -m)"
```

| 系统或用途 | 附件后缀 | 命令 |
| --- | --- | --- |
| Debian / Ubuntu | `.deb` | `sudo apt install "./$pkg.deb"` |
| Fedora | `.rpm` | `sudo dnf install "./$pkg.rpm"` |
| Arch Linux | `.pkg.tar.zst` | `sudo pacman -U "./$pkg.pkg.tar.zst"` |
| 免安装运行 | `.AppImage` | `chmod +x "./$pkg.AppImage" && "./$pkg.AppImage"` |
| 自选安装位置 | `.tar.zst` | `tar --zstd -xf "$pkg.tar.zst"`，然后按[压缩包安装说明](package/README_zh_CN.md#压缩包安装)操作 |

通过系统包管理器安装后，从应用菜单打开 **DeepSeek Harness**，或以普通用户运行 `deepseek-harness`。升级时用同一包管理器安装新版文件。AppImage 可直接运行，升级时替换文件即可。其他格式的[运行依赖和卸载方式](package/README_zh_CN.md)见发行版指南。

## 用 Nix 直接运行

启用 `nix-command` 和 `flakes` 后，无需克隆仓库或安装到个人 profile，即可启动桌面版：

```sh
nix run github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2#deepseek-harness-desktop
```

如果只需要 **CLI**，可直接运行桌面版所用的源码版 `dsh`：

```sh
nix run github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2#deepseek-harness-git -- --help
```

本 flake 提供[可选的公开 Cachix 缓存](package/nix/README_zh_CN.md#可选的二进制缓存)。请仅在信任缓存维护者时接受缓存配置。npm 版 CLI、`nix shell`、个人安装、NixOS 配置与本地构建见 [Nix 指南](package/nix/README_zh_CN.md)。

## Linux 桌面设置

- **找不到标题栏或菜单栏？** 应用在已识别的平铺桌面上自动隐藏标题栏，默认也会隐藏菜单栏。完全退出应用后，运行 `DSH_DESKTOP_TITLEBAR=show DSH_DESKTOP_HIDE_MENUBAR=0 deepseek-harness` 可同时显示两者。标题栏还支持 `auto`（默认）和 `hide`。
- **窗口模糊**需要合成器支持。透明效果、模糊规则和菜单本地化详见[桌面版指南](package/nix/desktop/README_zh_CN.md#窗口毛玻璃)。
- **自动电脑操作**是 DSH 默认启用的内置插件。它操作的是当前登录的真实桌面，没有独立虚拟屏幕。你仍可决定允许访问哪些应用、共享哪台显示器。详见 [Linux 自动电脑操作](package/nix/desktop/README_zh_CN.md#linux-自动电脑操作)。

## 构建与维护

从源码打包请参阅[发行版构建](package/README_zh_CN.md#从源码构建)或 [Nix 构建](package/nix/README_zh_CN.md#从本地仓库构建)。依赖更新、CI 和发布修复流程见[维护指南（英文）](package/MAINTENANCE.md)。
