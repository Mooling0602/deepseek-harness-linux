# 发行版打包

这些脚本为 Linux 发行版打包 DeepSeek Harness，不需要 Nix。产物与官方发布的桌面应用相同：Electron 以及内置的 Node.js、pnpm、Python 运行时都在包内，宿主只需要提供 Electron 链接的 X11/Wayland 库。

打包分两步：`package/common/build-app.sh` 从固定的上游源码构建一个可移植的应用目录；各 `package/<format>/build.sh` 再把该目录打成对应格式的原生包。

## 快速开始

```console
# 1. 构建应用 payload（每个版本一次，约 15 分钟，需要联网）
package/common/build-app.sh

# 2. 打包（在使用该格式的发行版上执行）
package/deb/build.sh       # package/out/deepseek-harness_<version>_amd64.deb
package/rpm/build.sh       # package/out/deepseek-harness-<version>-<release>.x86_64.rpm
package/pacman/build.sh    # package/out/deepseek-harness-<version>-1-x86_64.pkg.tar.zst
package/appimage/build.sh  # package/out/DeepSeek-Harness-<version>-x86_64.AppImage
package/tarball/build.sh   # package/out/deepseek-harness-<version>-linux-x64.tar.zst
```

各打包脚本可选传入 `<app-dir>` 与 `<output-dir>`，默认分别为 `package/out/linux-unpacked` 和 `package/out`。

第一步的构建要求：Linux x86_64、带 corepack 的 Node.js 24、`curl`、`tar`，约 10 GB 空闲磁盘并联网。上游流程会从发布源下载固定版本的 Electron 与 Python/Node 运行时；源码本身由 `package/common/version.json` 中的校验和验证。

## 目录结构

| 路径 | 用途 |
| --- | --- |
| `package/common/build-app.sh` | 获取、构建并组装 `package/out/linux-unpacked` |
| `package/common/stage-tree.sh` | 把 payload 布置成 `/opt/deepseek-harness` 目录树 |
| `package/common/host-cli-patch.mjs` | 让打包后的 Host CLI 找到解包布局中的运行时 |
| `package/deb/` | Debian/Ubuntu 的 `dpkg-deb` 配方 |
| `package/rpm/` | Fedora/RHEL 的 `rpmbuild` 配方 |
| `package/pacman/` | Arch 的 pacman 包配方 |
| `package/appimage/` | AppImage 配方，使用固定版本的 `appimagetool` |
| `package/tarball/` | 带 `install.sh`/`uninstall.sh` 的便携 `.tar.zst` |

`.github/workflows/packages.yml` 在 GitHub Actions 上执行同样的脚本：payload 在 Ubuntu 上构建一次，随后各格式在对应发行版（Debian、Fedora、Arch 容器）中打包。每次推送到 `main` 都会自动运行，也支持手动触发；产物作为构建 artifact 上传，发布 Release 仍由人工完成。

## 安装内容

deb、rpm、pacman 三种包使用同一布局：应用位于 `/opt/deepseek-harness`，`/usr/bin/deepseek-harness` 指向它，桌面入口在 `/usr/share/applications`，图标在 `/usr/share/icons/hicolor/512x512/apps`。`chrome-sandbox` 保持 4755 权限，使限制非特权用户命名空间的发行版上 Electron 的 setuid 沙箱仍可用。

AppImage 内置同样的目录树，可随处运行。tarball 解压后包含 `install.sh` 与 `uninstall.sh`；默认安装到同样的 `/opt` 布局，设置 `PREFIX` 可改目录。这两种格式无法声明依赖，电脑操作功能所需的系统组件需手动安装：带 dbus、GObject、Pillow、pywayland 绑定的 `python3`，以及 `grim`、`sway`、`dbus`、带 PipeWire 插件的 `gst-launch-1.0`、`rsvg-convert`、`at-spi2-core` 和桌面 portal。

Debian 12 没有 `python3-pywayland`，所以 deb 把它列为 `Recommends`：包在任何 Debian 版本都能安装，只有该版本会缺少 wlroots 虚拟指针通道（虚拟屏的输入依赖它），X11 与 uinput 输入不受影响。Debian 13、Ubuntu 24.04 及以后、Fedora 和 Arch 都提供该包并会自动安装。

包版本沿用上游版本：`0.3.0-rc.1` 在 Arch 上记为 `0.3.0rc1`，在 RPM 上记为 `0.3.0` 并加预发布 `Release:` 后缀；Debian 包保留上游原始版本号。

## Linux 补丁

`build-app.sh` 会像 Nix 包一样，把 `src/` 下的行为补丁应用到组装好的 payload 上：

- `desktop-shell-patch.mjs`：Linux 上的托盘图标、关闭到后台提示、默认隐藏菜单栏以及 SIGINT/SIGTERM 的正常退出。
- `desktop-window-glass.mjs`：上游只在 macOS 实现的半透明窗口与玻璃样式。
- `desktop-menu-locale.mjs`：Linux 上本地化的编辑菜单与右键菜单。
- `desktop-cua-linux.mjs`（配合 `package/common/cua-linux.mjs`）：把 [dsh-cua-linux](https://github.com/Mooling0602/dsh-cua-linux) 的 Linux 电脑操作后端接入内置的 CUA bundle，与官方 ui-cua 插件共用同一份打过兼容补丁的 `dsh-cua`。后端的 Python 与 AT-SPI/合成器工具作为包依赖声明，不打进包内。

当上游 bundle 不再匹配补丁脚本锚点时构建会失败，因此上游升级不会悄悄丢失某个行为。

## 升级

`package/common/version.json` 固定上游 revision、源码包校验和、pnpm 版本等元数据。升级时修改该文件后重新构建；补丁锚点移动时构建会明确失败。
