# Changelog

Release notes for the Linux desktop packages of DeepSeek Harness. Version sections are ordered newest first and use the bare downstream release version without a leading `v`.

DeepSeek Harness Linux 桌面软件包的发布说明。版本小节按从新到旧排列，标题只使用不带前导 `v` 的下游发布版本号。

## Header

> [!NOTE]
> Download the attached package for your Linux distribution and CPU architecture: Debian (`.deb`), Fedora/RHEL (`.rpm`), Arch Linux (`.pkg.tar.zst`), AppImage or portable tarball. Release files are named `deepseek-harness-<downstream-version>-linux-<x86_64|aarch64>.<extension>`; the downstream build number also appears in supported native package revisions. The bundled DSH still reports the pinned official DeepSeek Harness version.
>
> 从下面提供的软件包中，选择适合你 Linux 发行版和 CPU 架构的：Debian (`.deb`), Fedora/RHEL (`.rpm`), Arch Linux (`.pkg.tar.zst`), AppImage 或便捷归档。发布文件统一命名为 `deepseek-harness-<下游版本>-linux-<x86_64|aarch64>.<扩展名>`，下游构建号也会出现在包格式原生支持的修订字段中；内置 DSH 仍报告固定的官方 DeepSeek Harness 版本。

## Endfix

**full_changelog!**

## 0.4.1-alpha.1-1

### Updates

- Updated the Linux desktop packages and the Nix Git and Desktop packages to DeepSeek Harness `0.4.1-alpha.1`. The bundled client upgrades Auto Review, simplifies session modes to Agent Mode and Chat Mode, lets Computer Use be toggled per agent preset, and opens plain-text sidebar previews in the code viewer. The npm-based Nix package follows `latest` (`0.4.0-rc.2` at the time of this update); `0.4.1-alpha.1` was published under `alpha`.
- Updated the Linux Computer Use plugin and its native helpers to [38f7b71](https://github.com/Mooling0602/dsh-cua-linux/commit/38f7b716ac0c2747c1dc10d4268eb26f2a6daaf9), matching the shared CUA provider in `0.4.1-alpha.1`. DSH still accepts `agentPreset` in existing configurations but no longer uses it to select an agent preset. To keep `tools.cua` in a custom PTC preset, add `@deepseek-ai/dsh-tool-cua` with `config.exposedTool: cua`.

### Fixes

- Existing Linux Computer Use connections now apply changes to **Save screen capture authorization** before the next request. Turning it off does not revoke system permission or stop an active stream. The permissions panel now distinguishes single-window capture from full-monitor capture ([dsh-cua-linux#2](https://github.com/Mooling0602/dsh-cua-linux/issues/2)).
- Upstream `0.4.1-alpha.1` mounts the packaged runtime read-only inside the workspace-write Bubblewrap profile, fixing tool subprocesses in Linux AppImages. The Linux packaging now relies on that upstream fix and no longer carries a separate AppImage mount patch or `DSH_APPIMAGE_APPDIR` marker.
- Fixed the `dsh` command installed by the AppImage so it loads the unpacked CLI instead of looking for a missing ASAR archive.
- Debian prereleases now sort below the corresponding stable version, and Arch development builds sort below the first release. Only users who installed an earlier development build of this same alpha may need to explicitly install the lower Debian version or reinstall the Arch package.

**中文：**

- Linux 桌面包、Nix Git 与 Desktop 包更新至 DeepSeek Harness `0.4.1-alpha.1`。内置客户端改进自动审查、将会话模式简化为智能体模式与聊天模式、支持按 Agent 预设开关自动电脑操作，并让侧栏纯文本预览在代码查看器中打开。npm 版 Nix 包沿用本次更新时 `latest` 对应的 `0.4.0-rc.2`，`0.4.1-alpha.1` 已发布在 `alpha` 标签下。
- Linux 电脑操作插件及其原生辅助程序更新至 [38f7b71](https://github.com/Mooling0602/dsh-cua-linux/commit/38f7b716ac0c2747c1dc10d4268eb26f2a6daaf9)，与 `0.4.1-alpha.1` 内置的共享 CUA 提供方版本一致。现有配置中的 `agentPreset` 字段仍受支持，但不再用于选择 Agent 预设。要在自定义 PTC 预设中保留 `tools.cua`，请添加 `@deepseek-ai/dsh-tool-cua` 并将 `config.exposedTool` 设为 `cua`。
- 更改「保存屏幕捕获授权」后，Linux 电脑操作的已有连接会在下一次请求前应用新设置。关闭此选项不会撤销系统授权或中断正在进行的捕获。权限面板现在会区分单窗口截图和整屏捕获（[dsh-cua-linux#2](https://github.com/Mooling0602/dsh-cua-linux/issues/2)）。
- 上游 `0.4.1-alpha.1` 在 workspace-write 的 Bubblewrap 配置中以只读方式挂载打包后的运行时目录，修复 Linux AppImage 中工具子进程无法启动的问题。本仓库现直接依赖上游修复，不再维护独立的 AppImage 挂载补丁或 `DSH_APPIMAGE_APPDIR` 标记。
- 修复 AppImage 安装的 `dsh` 命令误查不存在的 ASAR 归档的问题，改为加载解包后的 CLI。
- Debian 预发布包现在排在同版本正式包之前，Arch 开发包也低于首发包。只有此前安装过同一 alpha 旧开发包的用户，才可能需要在 Debian 上显式安装较低版本，或在 Arch 上重装同版本软件包。

## 0.4.0-rc.2-1

### Updates

- Updated the Linux desktop packages and all three Nix packages to DeepSeek Harness `0.4.0-rc.2`. The bundled client restores normal `0644` permissions for new files created by tools and shows the fork button for completed or manually stopped turns that previously lacked it.
- Updated the Linux Computer Use plugin and its native helpers to [68c8f86](https://github.com/Mooling0602/dsh-cua-linux/commit/68c8f86748854a442d97a1f04dbbe659dc66ba8c), matching the shared CUA provider in `0.4.0-rc.2`.

### Fixes

- Fixed the AppImage so workspace-write sandbox commands can still reach the bundled runtimes and helpers. AppRun passes the AppImage mount path and the packaged bwrap profile restores that read-only mount after replacing `/tmp` with a private tmpfs.

**中文：**

- Linux 桌面包和三个 Nix 包均更新至 DeepSeek Harness `0.4.0-rc.2`。内置客户端恢复工具新建文件的常规 `0644` 权限，并为此前缺失分叉按钮的已结束或手动停止轮次补上该按钮。
- Linux 电脑操作插件及其原生辅助程序更新至 [68c8f86](https://github.com/Mooling0602/dsh-cua-linux/commit/68c8f86748854a442d97a1f04dbbe659dc66ba8c)，与 `0.4.0-rc.2` 内置的共享 CUA 提供方版本一致。
- 修复 AppImage 中 workspace-write 沙箱命令无法访问内置运行时和辅助程序的问题。AppRun 传递 AppImage 挂载路径，打包后的 bwrap 配置在用私有 tmpfs 替换 `/tmp` 后重新以只读方式挂载该目录。

## 0.4.0-rc.1-2

This Linux packaging update fixes unsafe tarball removal and expands the [installation and Nix guides](https://github.com/Mooling0602/deepseek-harness-linux/blob/0.4.0-rc.1-2/README.md). The bundled DeepSeek Harness version is still `0.4.0-rc.1`.

本次 Linux 打包更新修复了压缩包卸载时可能误删其他文件的问题，并补充了[安装与 Nix 使用指南](https://github.com/Mooling0602/deepseek-harness-linux/blob/0.4.0-rc.1-2/README_zh_CN.md)。内置 DeepSeek Harness 版本仍为 `0.4.0-rc.1`。

### Updating the Linux tarball (`.tar.zst`)

The new uninstaller removes only unchanged files listed in its installation manifest. This change does not update previously downloaded scripts. It does not affect native packages, AppImage or Nix.

**Updating from `0.4.0-rc.1-1` or another tarball without a manifest?** Do not run the old `uninstall.sh`: it deletes the entire installation directory, including unrelated files. Follow these steps instead:

1. Quit the app, including the tray icon. Download the new `.tar.zst` for your CPU (not `.pkg.tar.zst`) and extract it into a fresh directory.
2. Open a terminal in the **new** directory containing `install.sh` and `installer.py`. With Python 3.8+ installed, run the following without `sudo`. This installs a separate copy for your user and launches it only if installation succeeds:

```sh
test -f ./installer.py &&
  PREFIX="$HOME/.local/opt/dsh-tarball" ./install.sh &&
  "$HOME/.local/opt/dsh-tarball/bin/deepseek-harness"
```

3. Use that full launcher path; existing shortcuts may still start the old copy. For future updates, repeat the command from the next archive. To keep your original install location or update an installation that already has a manifest, see the [upgrade guide](https://github.com/Mooling0602/deepseek-harness-linux/blob/0.4.0-rc.1-2/package/README.md#updating-a-tarball).

### 如何更新 Linux 压缩包版（`.tar.zst`）

新版卸载脚本只移除安装清单中未被修改的文件。**已经下载的旧脚本不会自动修复。** 使用 deb、rpm、Arch 软件包、AppImage 或 Nix 的用户无需执行以下步骤。

**从 `0.4.0-rc.1-1` 或其他没有安装清单的压缩包升级时，不要运行旧版 `uninstall.sh`。** 它会删除整个安装目录，包括其中的其他文件。建议先保留旧版，按以下步骤安装新版：

1. 完全退出应用，包括托盘中的后台进程。下载适合当前架构的新版 `.tar.zst`（不是 `.pkg.tar.zst`），解压到新目录，不要覆盖旧目录。
2. 在**新版**解压目录中找到 `install.sh` 和 `installer.py`，在这里打开终端。确认系统有 Python 3.8 或更高版本后，复制执行以下命令，**不用 sudo**。安装成功后会自动启动新版：

```sh
test -f ./installer.py &&
  PREFIX="$HOME/.local/opt/dsh-tarball" ./install.sh &&
  "$HOME/.local/opt/dsh-tarball/bin/deepseek-harness"
```

3. 以后用上面最后一行启动，原来的快捷方式可能仍指向旧版。下次升级时，在新的解压目录重复执行这组命令即可。想沿用原安装位置，或已经使用带清单的安装器，请看[压缩包升级指南](https://github.com/Mooling0602/deepseek-harness-linux/blob/0.4.0-rc.1-2/package/README_zh_CN.md#更新压缩包版)。

## 0.4.0-rc.1-1

### Updates

- Updated the Linux desktop packages and all three Nix packages to DeepSeek Harness `0.4.0-rc.1`. The npm CLI now uses Node.js 24 like the source build.
- Updated the Linux Computer Use plugin and its native helpers to [a7f8175](https://github.com/Mooling0602/dsh-cua-linux/commit/a7f81753cd2f1a9c3dde1ab2213738577b0597e1). The Nix desktop package now resolves the shared CUA provider’s dependency versions so the plugin can check compatibility with `0.4.0-rc.1` (2911549).
- Removed the unused preview font and font lookup tools from the CUA driver’s dependencies. Dropping the full Sarasa Gothic family and `fontconfig` tools reduced the x86_64 Nix desktop runtime closure by about 819 MiB (9be0462).
- Added an [optional Cachix binary cache](https://github.com/Mooling0602/deepseek-harness-linux/blob/0.4.0-rc.1-1/package/nix/README.md#optional-binary-cache) for Desktop and Git CLI releases on x86_64 and aarch64. All three Nix packages now evaluate with import from derivation (IFD) disabled (9be0462).

**中文：**

- Linux 桌面包和三个 Nix 包均更新至 DeepSeek Harness `0.4.0-rc.1`。npm 版 CLI 与源码版统一使用 Node.js 24。
- Linux 电脑操作插件及其原生辅助程序更新至 [a7f8175](https://github.com/Mooling0602/dsh-cua-linux/commit/a7f81753cd2f1a9c3dde1ab2213738577b0597e1)。Nix 桌面包现在会解析共享 CUA 提供方的依赖版本，让插件能正确检查与 `0.4.0-rc.1` 的兼容性（2911549）。
- 移除 CUA 驱动不再使用的预览字体和字体查找工具。去掉整套更纱黑体和 `fontconfig` 命令行工具后，x86_64 上的 Nix 桌面包运行时闭包缩小约 819 MiB（9be0462）。
- 为 x86_64 和 aarch64 上的 Nix 桌面版与 Git 版 CLI 发布构建提供[可选的 Cachix 二进制缓存](https://github.com/Mooling0602/deepseek-harness-linux/blob/0.4.0-rc.1-1/package/nix/README_zh_CN.md#可选的二进制缓存)。三个 Nix 包均可在禁用导入派生结果（IFD）的情况下求值（9be0462）。

## 0.4.0-alpha.2-1

### Features

- Updated the pinned DeepSeek Harness client to official `0.4.0-alpha.2` and refreshed the Git and Desktop Nix source pins, pnpm lockfile and downstream version metadata. The npm-tarball Nix package remains at `0.3.0-rc.4` until upstream publishes `0.4.0-alpha.2` to npm.
- Updated the Desktop menu bar hide, signal shutdown, window glass and Edit/context-menu localization patches to `0.4.0-alpha.2`. Removed the downstream tray, close-notice and quit-label patches because upstream 0.4 provides those Linux behaviors.
- Reworked Linux Computer Use as a plugin: packaging compiles the pinned `@mooling0602/dsh-cua-linux` provider and its `dsh-cua-atspi` and `dsh-cua-ui` helpers, installs it as an external plugin and admits it to the shared `cua-runtime` group. The provider serves only the logged-in Current Desktop and uses the shared `computer-use` skill; virtual-screen modules, drivers and dependencies (`sway`, `grim`, `libxkbcommon` CLI tools and their Nix inputs) were removed.
- The shared CUA Preferences section now includes the Linux provider's **Save screen capture authorization** switch backed by the plugin's `cua-linux` config and its localized labels. The build keeps that config field volatile for DSH settings and adapts the plugin installation check.
- Completed Linux CUA localization across all eight client languages (`en`, `zh`, `ja`, `es`, `fr`, `de`, `ru`, `pt`). Plugin metadata and capture-authorization copy now come from provider-owned locale files, and the shared-client patch selects a Linux-specific permissions introduction without changing the shared macOS/Windows wording.
- On tiling compositors (including umbriel, niri, Hyprland, Sway and i3), the Desktop hides DSH 0.4's self-drawn Linux titlebar, its Application/Edit menu and its window buttons, along with the welcome window's empty caption row and controls. `DSH_DESKTOP_TITLEBAR=show` keeps the upstream titlebar and `DSH_DESKTOP_TITLEBAR=hide` forces it away elsewhere.
- Window-glass styling covers the 0.4 AppFrame layout: the centre and bottom columns and caption strip stay transparent above the translucent frame so compositor blur spans the main area.
- Added Linux permission handling to the shared 0.4 CUA provider: the host permission schema, generated host, remote and client codecs, and the client's status card, readiness check and setup copy accept Linux's AT-SPI and screen-capture observation, so the **System permissions** page can display the Linux status card.
- The pinned Linux CUA backend probes AT-SPI, Portal capture and system-input availability independently, so available screen capture or system input is reported even when the accessibility registry is missing.

**中文：**

- 将固定的 DeepSeek Harness 客户端更新到官方 `0.4.0-alpha.2`，并同步刷新 Git 与 Desktop 的 Nix 源码固定值、pnpm 锁文件及下游版本元数据。由于上游尚未把 `0.4.0-alpha.2` 发布到 npm，npm-tarball Nix 包仍停留在 `0.3.0-rc.4`。
- 将桌面端隐藏菜单栏、信号退出、窗口毛玻璃及编辑/右键菜单本地化补丁适配到 `0.4.0-alpha.2`。上游 0.4 已提供 Linux 托盘、关闭提示处理和退出项标签，因此移除了对应的下游补丁。
- 将 Linux 电脑操作重构为插件：打包编译固定的 `@mooling0602/dsh-cua-linux` 提供方及其 `dsh-cua-atspi`、`dsh-cua-ui` helper，把它作为外部插件安装并接入共享 `cua-runtime` 分组。提供方只服务当前登录桌面并使用共享 `computer-use` 技能；移除了虚拟屏模块、驱动与依赖（`sway`、`grim`、`libxkbcommon` 命令行工具及对应的 Nix 输入）。
- 共享 CUA 的「偏好设置」区域现在包含 Linux 提供方的**保存屏幕捕获授权**开关，写入插件的 `cua-linux` 配置并使用其本地化标签。构建副本对该配置字段保留 volatile 语义以适配 DSH 设置，并适配插件的安装检查。
- 补齐 Linux CUA 在全部八种客户端语言（`en`、`zh`、`ja`、`es`、`fr`、`de`、`ru`、`pt`）下的本地化。插件元数据与捕获授权文案现在来自提供方自己的 locale 文件；共享客户端补丁按平台选择 Linux 专用权限说明，不再改写 macOS 与 Windows 的共享文案。
- 在平铺合成器下（包括 umbriel、niri、Hyprland、Sway 与 i3），桌面端会隐藏 DSH 0.4 自绘的 Linux 标题栏、其 Application/Edit 菜单及窗口按钮，并隐藏欢迎窗口的空标题栏行与窗口按钮。`DSH_DESKTOP_TITLEBAR=show` 保留上游标题栏，`DSH_DESKTOP_TITLEBAR=hide` 可在其他环境强制隐藏。
- 窗口毛玻璃样式覆盖 0.4 的 AppFrame 布局：中间列、底部行与标题栏条带保持在半透明 frame 之上透明，使合成器的模糊覆盖整个主区域。
- 为共享 0.4 CUA 提供方增加 Linux 权限处理：host 权限 schema、生成的 host、remote 与客户端 codec，以及客户端状态卡片、就绪判断与设置弹窗文案接受 Linux 的 AT-SPI 与屏幕捕获观测，使「系统权限」页能够显示 Linux 状态卡片。
- 固定的 Linux CUA 后端分别探测 AT-SPI、Portal 捕获与系统输入能力；缺少无障碍注册表时，仍会报告可用的屏幕捕获或系统输入能力。

## 0.3.0-rc.4-1

### Features

- Updated the pinned DeepSeek Harness client to official `0.3.0-rc.4`, including its Bash tool description fixes, and refreshed the Nix pins, npm lockfile and package metadata for x86_64 and aarch64.
- Updated the pinned Linux Computer Use backend for RC.4 while retaining the Linux permission and screen-capture authorization patches.

### Fixes

- Updated the pinned Linux Computer Use backend (`43b7602`) to serialize Portal restore-token rotation across driver processes, save a replacement token before stream validation, and report cleanup failures when saved screen-capture authorization is disabled.
- Aligned Debian, RPM, Arch Linux, AppImage and tarball release assets to `deepseek-harness-<downstream-version>-linux-<x86_64|aarch64>.<extension>`. Packaging scripts emit the final names directly; Debian revisions, RPM `Release` values and Arch `pkgrel` values carry the downstream build number while the bundled DSH continues to report the official client version. The Release workflow triggers from the release commit without a path filter and rejects non-canonical asset names.

**中文：**

- 将固定的 DeepSeek Harness 客户端更新到官方 `0.3.0-rc.4`，包含上游 Bash 工具说明修复，并同步刷新 x86_64、aarch64 的 Nix 固定值、npm 锁文件与软件包元数据。
- 将固定的 Linux 电脑操作后端更新为兼容 RC.4 的版本，同时保留 Linux 权限与屏幕捕获授权补丁。

**修复：**

- 将固定的 Linux 电脑操作后端更新至 `43b7602`，在驱动进程间串行化 Portal 恢复令牌轮换，在校验串流前保存替换令牌，并在关闭屏幕捕获授权持久保存时报告本地令牌清理失败。
- 将 Debian、RPM、Arch Linux、AppImage 与 tarball 的发布附件统一为 `deepseek-harness-<下游版本>-linux-<x86_64|aarch64>.<扩展名>`。打包脚本直接生成最终文件名；Debian revision、RPM `Release` 与 Arch `pkgrel` 记录下游构建号，同时内置 DSH 继续报告官方客户端版本。Release 工作流不再依赖路径过滤，而是由 release 提交标题触发，并拒绝不符合统一命名的附件。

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
