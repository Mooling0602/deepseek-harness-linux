# Changelog

Release notes for the Linux desktop packages of DeepSeek Harness. Version sections are ordered newest first and use the bare downstream release version without a leading `v`.

DeepSeek Harness Linux 桌面软件包的发布说明。版本小节按从新到旧排列，标题只使用不带前导 `v` 的下游发布版本号。

## Header

> [!NOTE]
> Download the attached package for your Linux distribution and CPU architecture: Debian (`.deb`), Fedora/RHEL (`.rpm`), Arch Linux (`.pkg.tar.zst`), AppImage or portable tarball. Package metadata keeps the pinned official DeepSeek Harness version; the trailing build number identifies this downstream packaging release.
>
> 从下面提供的软件包中，选择适合你 Linux 发行版和 CPU 架构的：Debian (`.deb`), Fedora/RHEL (`.rpm`), Arch Linux (`.pkg.tar.zst`), AppImage 或便捷归档。软件包的元数据版本将和官方客户端保持一致，这里的下游打包只是附加构建次数标记。

## Endfix

**full_changelog!**

## 0.3.0-rc.4-1

### Features

- Updated the pinned DeepSeek Harness client to official `0.3.0-rc.4`, including its Bash tool description fixes, and refreshed the Nix pins, npm lockfile and package metadata for x86_64 and aarch64.
- Updated the pinned Linux Computer Use backend for RC.4 while retaining the Linux permission and screen-capture authorization patches.

### Fixes

- Updated the pinned Linux Computer Use backend (`43b7602`) to serialize Portal restore-token rotation across driver processes, save a replacement token before stream validation, and report cleanup failures when saved screen-capture authorization is disabled.

**中文：**

- 将固定的 DeepSeek Harness 客户端更新到官方 `0.3.0-rc.4`，包含上游 Bash 工具说明修复，并同步刷新 x86_64、aarch64 的 Nix 固定值、npm 锁文件与软件包元数据。
- 将固定的 Linux 电脑操作后端更新为兼容 RC.4 的版本，同时保留 Linux 权限与屏幕捕获授权补丁。

**修复：**

- 将固定的 Linux 电脑操作后端更新至 `43b7602`，在驱动进程间串行化 Portal 恢复令牌轮换，在校验串流前保存替换令牌，并在关闭屏幕捕获授权持久保存时报告本地令牌清理失败。

## 0.3.0-rc.3-1

### Features

- Updated the pinned DeepSeek Harness client to official `0.3.0-rc.3`, with refreshed Nix pins and package metadata for x86_64 and aarch64.
- Rebuilt the Linux Computer use backend for RC.3 with bundled Rust `dsh-cua-atspi` and `dsh-cua-ui` drivers and six provider modules. App discovery and launches now select the environment (`current` or `virtual`) and interaction (`at-spi` or `visual`) explicitly, the permission page reports AT-SPI and portal availability, and a new opt-in preference can persist screen-capture authorization.
- Updated the computer-use package dependencies for the native backend, dropping the Python D-Bus, GObject, Pillow and pywayland packages and declaring the driver's `xkbcli` and fontconfig requirements.

### Fixes

- Fixed distro payload assembly when the RC.3 production runtime omits TypeScript declarations and source maps: the Linux permission patch now extends declarations only when present, while keeping all runtime patches enforced.

**中文：**

- 将固定的 DeepSeek Harness 客户端更新到官方 `0.3.0-rc.3`，并同步刷新 Nix 固定值和 x86_64、aarch64 的软件包元数据。
- 为 RC.3 重构 Linux 电脑操作后端，随包提供 Rust `dsh-cua-atspi`、`dsh-cua-ui` 驱动与六个 provider 模块。应用发现与启动现在显式选择环境（`current` 或 `virtual`）和交互方式（`at-spi` 或 `visual`），权限页报告 AT-SPI 与 portal 的可用状态，并新增可选的屏幕捕获授权持久保存偏好设置。
- 适配原生后端的电脑操作依赖：移除 Python D-Bus、GObject、Pillow 与 pywayland 包依赖，并声明驱动所需的 `xkbcli` 与 fontconfig 系统依赖。

**修复：**

- 修复 RC.3 生产运行时省略 TypeScript 声明和 source map 时发行版 payload 的组装问题：Linux 权限补丁现在仅在声明存在时扩展类型，同时继续强制校验全部运行时补丁。

## 0.3.0-rc.2-1

### Features

- Initial Linux packages for DeepSeek Harness `0.3.0-rc.2`: Nix packages plus Debian, Fedora/RHEL, Arch Linux, AppImage and portable tarball packages for x86_64 and aarch64.
- Includes Linux desktop integration such as the tray icon, hidden menu bar, glass styling, localized menus and the native Linux Computer use backend.

**中文：**

- DeepSeek Harness `0.3.0-rc.2` 的首批 Linux 软件包：提供 Nix 软件包，以及适用于 x86_64 和 aarch64 的 Debian、Fedora/RHEL、Arch Linux、AppImage 和便携归档。
- 包含 Linux 桌面集成，例如托盘图标、默认隐藏的菜单栏、玻璃样式、本地化菜单，以及原生 Linux 电脑操作后端。
