# 发行版打包

这些脚本为 Linux 发行版打包 DeepSeek Harness，不需要 Nix。产物与官方发布的桌面应用相同：Electron 以及内置的 Node.js、pnpm、Python 运行时都在包内，宿主只需要提供 Electron 链接的 X11/Wayland 库。同时支持 x86_64 与 aarch64。

打包分两步：`package/common/build-app.sh` 从固定的上游源码构建一个可移植的应用目录；各 `package/<format>/build.sh` 再把该目录打成对应格式的原生包。

## 快速开始

```console
# 1. 构建应用 payload（每个版本一次，约 15 分钟，需要联网）
package/common/build-app.sh

# 2. 打包（在使用该格式的发行版上执行）
package/deb/build.sh       # package/out/deepseek-harness_<version>_<amd64|arm64>.deb
package/rpm/build.sh       # package/out/deepseek-harness-<version>-<release>.<x86_64|aarch64>.rpm
package/pacman/build.sh    # package/out/deepseek-harness-<version>-1-<x86_64|aarch64>.pkg.tar.zst
package/appimage/build.sh  # package/out/DeepSeek-Harness-<version>-<x86_64|aarch64>.AppImage
package/tarball/build.sh   # package/out/deepseek-harness-<version>-linux-<x64|arm64>.tar.zst
```

各打包脚本可选传入 `<app-dir>` 与 `<output-dir>`，默认分别为 `package/out/linux-unpacked` 和 `package/out`。

第一步按宿主架构构建 payload；可显式设置 `DSH_PACKAGE_ARCH=arm64`（或 `x64`）。如果宿主架构与请求的 payload 不一致会直接拒绝，因为上游流程会执行刚刚准备好的 Electron 与 Python 运行时。各打包脚本从 payload 里的 ELF 启动器读取架构，因此包元数据与文件名始终与其中的二进制一致。格式映射为：`x64` 对应 Debian `amd64`、RPM `x86_64`、pacman `x86_64`、AppImage `x86_64`、tarball `x64`；`arm64` 对应 Debian `arm64`、RPM `aarch64`、pacman `aarch64`、AppImage `aarch64`、tarball `arm64`。

第一步的构建要求：与 payload 架构一致的 Linux x86_64 或 aarch64 宿主、带 corepack 的 `package/common/version.json` 中 `nodeVersion` 精确固定的 Node.js 版本（当前为 `24.22.3`）、`curl`、`tar`，约 10 GB 空闲磁盘并联网。`build-app.sh` 与 CI 工作流都会强制校验该版本。上游流程会从发布源下载固定版本的 Electron 与 Python/Node 运行时；源码本身由 `package/common/version.json` 中的校验和验证。

## 目录结构

| 路径 | 用途 |
| --- | --- |
| `package/common/build-app.sh` | 获取、构建并组装 `package/out/linux-unpacked` |
| `package/common/downstream-version.json` | 受跟踪的下游发布版本（首次 release commit 前为 `unreleased`），只由 release commit 修改 |
| `package/common/arch.sh` | 从 payload 的 ELF 启动器读取架构 |
| `package/common/stage-tree.sh` | 把 payload 布置成 `/opt/deepseek-harness` 目录树 |
| `package/common/host-cli-patch.mjs` | 让打包后的 Host CLI 找到解包布局中的运行时 |
| `package/common/linux-target-patch.mjs` | 把固定的上游打包脚本扩展到 linux-arm64，并接入 arm64 的 sharp 后端 |
| `package/common/cua-linux.mjs` | 修补已安装的 CUA provider，并在 dsh-web-app 的 cua-runtime 分组中注册 Linux 后端 |
| `package/deb/` | Debian/Ubuntu 的 `dpkg-deb` 配方 |
| `package/rpm/` | Fedora/RHEL 的 `rpmbuild` 配方 |
| `package/pacman/` | Arch 的 pacman 包配方 |
| `package/appimage/` | AppImage 配方，使用固定版本的 `appimagetool` |
| `package/tarball/` | 带 `install.sh`/`uninstall.sh` 的便携 `.tar.zst` |

`.github/workflows/packages.yml` 在 GitHub Actions 上执行同样的脚本：payload 分别在 GitHub 托管的 x64（`ubuntu-24.04`）与 arm64（`ubuntu-24.04-arm`）runner 上各构建一次，随后 deb 与 rpm 在对应架构的 Debian、Fedora 容器中打包，Arch 包则在同一架构的 runner 上使用 libarchive 与 zstd 生成。官方的 `archlinux` Docker 镜像只发布 amd64，无法用于 arm64 的 pacman job。artifact 命名为 `<format>-x64` 与 `<format>-arm64`。推送的 head commit 标题使用 `chore` 或 `docs` 类型（可带 scope 或 `!` 破坏性标记），或使用 `ci(no-build)`、`ci(no-build)!` 类型时，会跳过构建；普通 `ci` 和 `ci(build)` 仍会构建，手动触发则始终构建。被跳过的推送不会取消更早的构建：工作流不再设置跨 run 取消。产物作为构建 artifact 上传，发布交给 `.github/workflows/release.yml`。

`.github/workflows/release.yml` 只消费这些 artifact，不自行构建软件包。只修改 `package/common/downstream-version.json` 的 `release: v<version>` 提交会触发它；工作流校验受跟踪版本、提交标题、改动文件与 CHANGELOG 小节，等待该提交的其他 CI run 结束，并收集所有未过期且已成功构建并上传的最终包 artifact，即使同一 run 中另有 job 失败。至少有一个最终包后，它才创建或核验附注 tag 并发布 GitHub Release。手动触发会定位既有 release commit 并采用增量方式：已有 Release 元数据和资产保持不变，只上传缺失资产，相同资产保留，同名但内容冲突则失败。Release 绝不会从另一个 `HEAD` 发布，包元数据也继续使用官方版本而不是下游构建后缀。

## 安装内容

deb、rpm、pacman 三种包使用同一布局：应用位于 `/opt/deepseek-harness`，`/usr/bin/deepseek-harness` 指向它，桌面入口在 `/usr/share/applications`，图标在 `/usr/share/icons/hicolor/512x512/apps`。`chrome-sandbox` 保持 4755 权限，使限制非特权用户命名空间的发行版上 Electron 的 setuid 沙箱仍可用。

AppImage 内置同样的目录树，可随处运行。tarball 解压后包含 `install.sh` 与 `uninstall.sh`。默认的 root 安装使用 `/opt/deepseek-harness`，并把命令入口、桌面入口和图标注册到 `/usr/local`；设置绝对路径 `PREFIX` 后，应用位于 `$PREFIX`，命令入口与桌面文件位于 `$PREFIX/bin` 和 `$PREFIX/share`，自定义安装不需要写 `/usr/local` 的权限。卸载时使用相同的 `PREFIX`。这两种格式无法声明依赖，电脑操作功能所需的系统组件需手动安装：带 dbus、GObject、Pillow、pywayland 绑定的 `python3`，以及 `grim`、`sway`、`dbus`、带 PipeWire 插件的 `gst-launch-1.0`、`rsvg-convert`、`at-spi2-core` 和桌面 portal。

Debian 12 没有 `python3-pywayland`，所以 deb 把它列为 `Recommends`：包在任何 Debian 版本都能安装，只有该版本会缺少 wlroots 虚拟指针通道（虚拟屏的输入依赖它），X11 与 uinput 输入不受影响。Debian 13、Ubuntu 24.04 及以后、Fedora 和 Arch 都提供该包并会自动安装。

包版本沿用上游版本：`0.3.0-rc.2` 在 Arch 上记为 `0.3.0rc2`，在 RPM 上记为 `0.3.0` 并加预发布 `Release:` 后缀；Debian 包保留上游原始版本号。

## Linux 补丁

`build-app.sh` 会像 Nix 包一样，把 `src/` 下的行为补丁应用到组装好的 payload 上：

- `desktop-shell-patch.mjs`：Linux 上的托盘图标、关闭到后台提示、默认隐藏菜单栏以及 SIGINT/SIGTERM 的正常退出。
- `desktop-window-glass.mjs`：上游只在 macOS 实现的半透明窗口与玻璃样式。
- `desktop-menu-locale.mjs`：Linux 上本地化的编辑菜单与右键菜单。
- `package/common/cua-linux.mjs`（使用 `src/cua-linux-patch.mjs` 中的共享组合补丁；Nix 打包器的 `src/desktop-cua-linux.mjs` 应用相同改动）：把 [dsh-cua-linux](https://github.com/Mooling0602/dsh-cua-linux) 的 Linux 电脑操作后端接入内置的「自动电脑操作」插件（`ui-cua`），并与该插件共用同一份打过兼容补丁的 `dsh-cua`。打包会允许 Linux 通过 `ui-cua` 的平台检查，并在 `cua-runtime` 分组中、`cua-windows` 之后加入 `cua-linux` 行。后端的 Python 与 AT-SPI/合成器工具作为包依赖声明，不打进包内。电脑操作默认关闭，需在“插件”→“内置插件设置”中启用“自动电脑操作”。

当上游包布局或 bundle 补丁锚点不再匹配补丁脚本时构建会失败，因此上游升级不会悄悄丢失某个行为。

aarch64 的 payload 使用 sharp 的 WebAssembly 后端（`@img/sharp-wasm32`），而不是原生 libvips 插件。原生后端内嵌的 GLib 在 Linux 上会与 Electron 的 GLib 冲突；上游在 x64 上用原生的 `@janhapke/sharp-electron` 分支解决，但该分支没有 arm64 构建。因此 `package/common/linux-target-patch.mjs` 在上游准备运行时阶段排除 arm64 原生后端并安装固定版本的 WebAssembly 包，上游自己的运行时冒烟测试会在打包前通过它们完成一次图像往返。若上游补丁锚点或 sharp 固定版本变化，补丁会明确失败。

## 升级

`package/common/version.json` 固定上游 revision、源码包校验和、构建宿主的 Node.js 版本、pnpm 版本及 Nix 所需的元数据。升级时修改该文件后重新构建；补丁锚点移动时构建会明确失败。同步更新 CUA 固定版本及其校验和，使其继续匹配上游兼容补丁。
