# Linux 发行版软件包

[English](README.md) · 简体中文 · [项目首页](../README_zh_CN.md) · [Nix 指南](nix/README_zh_CN.md)

使用预构建包请先看[下载和安装命令](../README_zh_CN.md#安装桌面版)。五种格式均内置 Electron、Node.js、pnpm 和 Python，仍需图形桌面会话和 Electron 所依赖的系统库。桌面版的启动命令是 `deepseek-harness`，不是 `dsh`。

## 升级与卸载

使用 `.tar.zst` 请看[更新压缩包版](#更新压缩包版)。使用 deb、rpm 或 Arch 软件包时，用首次安装的命令安装新版软件包即可。卸载时按发行版选择 `sudo apt remove deepseek-harness`、`sudo dnf remove deepseek-harness` 或 `sudo pacman -R deepseek-harness`。使用 AppImage 时，退出应用后替换或删除下载的文件即可。如果自动电脑操作不可用，请检查[运行依赖](#安装内容)。

## 压缩包安装

选择普通的 `.tar.zst`，**不要选** Arch 的 `.pkg.tar.zst`。进入解压目录，先检查 `install.sh` 旁边有没有 `installer.py`。请保留解压目录，以便日后卸载。

> [!WARNING]
> **包括已发布的 `0.4.0-rc.1-1` 在内，旧压缩包没有 `installer.py`。** 旧版卸载脚本会删除整个 `PREFIX`。请勿给旧脚本指定共用目录，也不要套用下方的新版命令。想试用旧版，可直接在解压目录运行 `./app/deepseek-harness`。

### 使用安装清单的新版脚本

安装和卸载均需要系统提供 Python 3.8 或更高版本。仅安装给当前用户时，**不要用 sudo**：

```sh
test -f ./installer.py && PREFIX="$HOME/.local" ./install.sh
"$HOME/.local/bin/deepseek-harness"
```

指定 `$HOME/.local` 等绝对路径作为 `PREFIX` 时，应用放在 `$PREFIX/lib/deepseek-harness`，命令入口放在 `$PREFIX/bin`，桌面入口和图标放在 `$PREFIX/share`。请使用真实目录，路径中的父目录不能是符号链接。全系统安装请不设置 `PREFIX`，运行 `sudo ./install.sh`。默认应用目录是 `/opt/deepseek-harness`，命令入口和桌面文件安装到 `/usr/local`。请勿与发行版原生包混用。

**卸载：** 退出应用，进入带 `installer.py` 的解压目录。上例的个人安装使用 `test -f ./installer.py && PREFIX="$HOME/.local" ./uninstall.sh`；默认系统安装使用 `test -f ./installer.py && sudo ./uninstall.sh`。脚本会核对 `.install-manifest`，仅移除未改动的安装文件，保留已修改的文件和其他文件。请勿手动删除清单。

### 更新压缩包版

1. 完全退出应用，包括托盘中的后台进程。运行 `uname -m` 查看架构，从[发布页](https://github.com/Mooling0602/deepseek-harness-linux/releases)下载对应的新版 `.tar.zst`，不要选 `.pkg.tar.zst`。
2. 将新版解压到新目录，不要覆盖旧版。在包含 `install.sh` 的**新版解压目录**打开终端。如果原来是直接运行 `./app/deepseek-harness`，在这里执行同一命令，启动成功后更新自建快捷方式即可，后面的步骤都可以跳过。
3. 如果用过安装脚本，先确认新版解压目录有 `installer.py`，系统有 Python 3.8 或更高版本。缺少 `installer.py` 表示下载的仍是旧包，请勿运行其中的安装或卸载脚本。
4. 按**上一次的安装方式**选择下面一种操作。`PREFIX` 是安装时指定的根目录，不是刚才的解压目录。若不记得装在哪里，可运行 `command -v deepseek-harness && readlink -f "$(command -v deepseek-harness)"` 查看命令入口和它指向的程序。安装清单 `.install-manifest` 在程序旁边，是隐藏文件。

#### 旧版没有清单，或不确定装在哪里

包括已发布的 `0.4.0-rc.1-1`。**不要运行旧版卸载脚本。** 最稳妥的方式是保留原安装，在一个新的个人目录里安装并启动新版。首次执行前确认 `~/.local/opt/dsh-tarball` 尚未被其他软件占用。无需 `sudo`：

```sh
test -f ./installer.py &&
  PREFIX="$HOME/.local/opt/dsh-tarball" ./install.sh &&
  "$HOME/.local/opt/dsh-tarball/bin/deepseek-harness"
```

看到 `installed` 后跟以 `/dsh-tarball/lib/deepseek-harness` 结尾的路径，且应用正常打开，即已从新位置启动。原来的菜单项和 `deepseek-harness` 命令可能仍指向旧版。以后用最后一行启动，下一次升级在新的解压目录重复这组命令。要卸载这份新安装，使用 `test -f ./installer.py && PREFIX="$HOME/.local/opt/dsh-tarball" ./uninstall.sh`。

#### 已有清单，原地升级

无需先卸载。使用原来的用户和安装位置，在新版解压目录执行对应的一行。安装成功后，用右栏的命令启动。

| 原来的安装位置 | 更新命令 | 启动命令 |
| --- | --- | --- |
| 个人安装 `~/.local` | `test -f ./installer.py && PREFIX="$HOME/.local" ./install.sh` | `"$HOME/.local/bin/deepseek-harness"` |
| 默认系统安装 `/opt/deepseek-harness` | `test -f ./installer.py && sudo ./install.sh` | `/usr/local/bin/deepseek-harness` |

若原先用了其他 `PREFIX`，将个人安装示例中的 `$HOME/.local` 替换为当时的绝对路径，不要再追加 `lib/deepseek-harness`。若脚本提示文件已修改或来源不明，请先备份并核对提示的文件，不要删除清单或改用 `sudo` 强行覆盖。

#### 旧版没有清单，但想沿用原位置

- **原来用 `sudo ./install.sh` 安装：** 先确认不是由系统包管理器安装。用文件管理器或管理员工具把专用的 `/opt/deepseek-harness` 整个目录移到备份位置。另行检查 `/usr/local/bin/deepseek-harness`、`/usr/local/share/applications/deepseek-harness.desktop` 和 `/usr/local/share/icons/hicolor/512x512/apps/deepseek-harness.png`，只将确认属于旧版的入口和图标移入备份。然后执行上表的系统更新命令并启动验证。
- **原来指定了个人目录：** 如果这个目录只装了旧版，可先将它整体移到备份位置，再按上表的个人安装方式重装。如果目录还包含其他软件（例如 `~/.local`），**不要移动或删除整个目录**。请使用上面的独立目录方案；清理旧文件时对照旧压缩包的 `app/` 和旧启动器目标逐项确认。

## 从源码构建

在架构匹配的 x86_64 或 aarch64 主机上，从仓库根目录运行以下脚本。先构建一次应用目录，再按目标格式选择打包脚本。源码更新和 CI 说明见[维护指南（英文）](MAINTENANCE.md)。

```console
# 1. 构建应用 payload（每个版本一次，约 15 分钟，需要联网）
package/common/build-app.sh

# 2. 打包（在使用该格式的发行版上执行）
package/deb/build.sh       # package/out/deepseek-harness-<artifact-version>-linux-<x86_64|aarch64>.deb
package/rpm/build.sh       # package/out/deepseek-harness-<artifact-version>-linux-<x86_64|aarch64>.rpm
package/pacman/build.sh    # package/out/deepseek-harness-<artifact-version>-linux-<x86_64|aarch64>.pkg.tar.zst
package/appimage/build.sh  # package/out/deepseek-harness-<artifact-version>-linux-<x86_64|aarch64>.AppImage
package/tarball/build.sh   # package/out/deepseek-harness-<artifact-version>-linux-<x86_64|aarch64>.tar.zst
```

各打包脚本可选传入 `<app-dir>` 与 `<output-dir>`，默认分别为 `package/out/linux-unpacked` 和 `package/out`。

`<artifact-version>` 是下游发布版本，例如 `0.4.1-alpha.1-1`。内置客户端仍保留上游版本（此例为 `0.4.1-alpha.1`）。如果下游版本为 `unreleased`，开发构建直接使用上游版本，不附加构建号。

第一步按宿主架构构建 payload；可显式设置 `DSH_PACKAGE_ARCH=arm64`（或 `x64`）。如果宿主架构与请求的 payload 不一致会直接拒绝，因为上游流程会执行刚刚准备好的 Electron 与 Python 运行时。各打包脚本从 payload 里的 ELF 启动器读取架构，因此包元数据与发布附件名始终与其中的二进制一致。Debian 包元数据使用 `amd64` 或 `arm64`；RPM、pacman 与 AppImage 元数据使用 `x86_64` 或 `aarch64`；所有最终附件名统一使用 `x86_64` 或 `aarch64`。

第一步的构建要求：与 payload 架构一致的 Linux x86_64 或 aarch64 宿主、带 corepack 的 `package/common/version.json` 中 `nodeVersion` 精确固定的 Node.js 版本（当前为 `24.22.3`）、带 C 链接器的 Rust 工具链（`cargo` 与 `rustc`）、`curl`、`tar`，约 10 GB 空闲磁盘并联网。`build-app.sh` 与 CI 工作流都会强制校验 Node.js 版本；Cargo 会下载固定后端锁定的 crate。上游流程会从发布源下载固定版本的 Electron 与 Python/Node 运行时；源码本身由 `package/common/version.json` 中的校验和验证。

要使用尚未发布的本地 CUA 检出构建，可设置 `DSH_CUA_SOURCE=/绝对路径/dsh-cua-linux`；这会跳过固定的 CUA 归档，而 payload 的其余部分仍使用固定的上游源码。Nix 桌面包提供等价的 `cuaLinuxSource` 参数。

## 目录结构

| 路径 | 用途 |
| --- | --- |
| `package/common/build-app.sh` | 获取、构建并组装 `package/out/linux-unpacked` |
| `package/common/downstream-version.json` | 下游发布版本，切换上游版本时重置为 `unreleased` |
| `package/common/arch.sh` | 从 payload 的 ELF 启动器读取架构 |
| `package/common/release.sh` | 校验发布版本并生成统一附件名与原生包修订字段 |
| `package/common/stage-tree.sh` | 把 payload 布置成 `/opt/deepseek-harness` 目录树 |
| `package/common/host-cli-patch.mjs` | 让终端启动器找到解包后的 Host CLI，并让 CLI 找到内置运行时 |
| `package/common/linux-target-patch.mjs` | 把固定的上游打包脚本扩展到 linux-arm64，并接入 arm64 的 sharp 后端 |
| `package/common/build-commit-patch.mjs` | 让固定的上游打包脚本在源码归档构建中接受构建提交版本 |
| `package/common/cua-linux.mjs` | 编译外部 `@mooling0602/dsh-cua-linux` 插件及其两个原生 helper，安装到 payload，适配共享 CUA 提供方的 Linux 权限校验与屏幕捕获偏好，并把该插件加入 `dsh-web-app` 的 `cua-runtime` 分组 |
| `package/deb/` | Debian/Ubuntu 的 `dpkg-deb` 配方 |
| `package/rpm/` | Fedora/RHEL 的 `rpmbuild` 配方 |
| `package/pacman/` | Arch 的 pacman 包配方 |
| `package/appimage/` | AppImage 配方，使用固定版本的 `appimagetool` |
| `package/tarball/` | 带 `install.sh`/`uninstall.sh` 的便携 `.tar.zst` |

## 安装内容

deb、rpm、pacman 三种包使用同一布局：应用位于 `/opt/deepseek-harness`，`/usr/bin/deepseek-harness` 指向它，桌面入口在 `/usr/share/applications`，图标在 `/usr/share/icons/hicolor/512x512/apps`。`chrome-sandbox` 保持 4755 权限，使限制非特权用户命名空间的发行版上 Electron 的 setuid 沙箱仍可用。

AppImage 和[压缩包](#压缩包安装)均无法声明依赖，电脑操作功能所需的系统组件需手动安装：`at-spi2-core`、`dbus`、带 PipeWire 插件的 GStreamer、`rsvg-convert` 和桌面 portal。Rust helper 已随包提供；驱动不再运行私有合成器，也不依赖 `sway`、`grim`、`libxkbcommon` 或 `xkbcli`。

电脑操作只服务当前登录桌面。自定义智能体预设需要添加 `@deepseek-ai/dsh-tool-cua` 才能启用电脑操作；内置预设已在支持的场景中启用它。`listApps` 与 `findApps` 返回带 `at-spi:` 或 `visual:` 路由前缀的 id，`getApp` 只接受这些 id；没有 mode 或 interaction 选项，也没有虚拟屏。AT-SPI 提供可访问应用发现、元素动作以及仅限窗口的 portal 截图。Visual 是 best-effort 路径：按标题或应用 ID 匹配新窗口，并在每次驱动连接中截取由用户选择的一个 portal 显示器串流，不能证明应用归属。Visual 激活是后端 best-effort 请求，指针和键盘输入通过全局 best-effort `uinput` 发出；显式系统输入每次调用都需要 `useSystemInput: true`，严格的 AT-SPI 前台核验需要受支持的 X11 EWMH 或 wlroots 后端。插件的 `saveScreenCaptureAuthorization` 选项（默认关闭）会请求 Portal 持久保存该输出选择，并以 Portal 的不透明恢复令牌存储，客户端把它显示为「保存屏幕捕获授权」。提供方按渐进披露方式使用共享的 `computer-use` 技能，不再注册独立的 Linux 技能；详细行为见[插件 README](https://github.com/Mooling0602/dsh-cua-linux/blob/main/src/cua-linux/README.zh.md)。

### 迁移自定义预设

要在自定义 PTC 预设的 `run_code` 中继续使用 `tools.cua`，请在 `config.plugins` 中添加或更新以下条目：

```yaml
- id: tool-cua
  name: '@deepseek-ai/dsh-tool-cua'
  config:
    exposedTool: cua
```

只添加插件时，默认入口是 `cua_run_code`。传统模式可显式设置 `exposedTool: cua_run_code`。如果预设是从聊天模式复制的，还要把所选工具名加入原生工具白名单。

## Linux 补丁

`build-app.sh` 会像 Nix 包一样，把 `src/` 下的行为补丁应用到组装好的 payload 上：

- `desktop-shell-patch.mjs`：Linux 上默认隐藏菜单栏以及 SIGINT/SIGTERM 的正常退出，并让 Host 运行在独立进程组。上游 0.4 已提供 Linux 托盘、关闭到后台的处理和本地化的退出项，因此下游补丁不再重复这些行为。
- `desktop-window-glass.mjs`：上游只在 macOS 实现的半透明窗口与玻璃样式，并补上 0.4 AppFrame 中会挡住模糊的新增图层。
- `desktop-menu-locale.mjs`：Linux 上本地化的编辑菜单与右键菜单（上游现在自行本地化退出项）。
- `desktop-titlebar.mjs`：在平铺合成器下隐藏 0.4 Linux 自绘标题栏，以及欢迎窗口的标题栏行与窗口按钮。`DSH_DESKTOP_TITLEBAR=auto` 自动识别已知的平铺合成器，`hide` 强制隐藏，`show` 保留上游标题栏。
- `package/common/cua-linux.mjs`（使用 `src/cua-linux-patch.mjs` 中的共享组合辅助函数、`src/cua-linux-permissions-patch.mjs` 中的权限 schema 补丁与 `src/cua-linux-ui-patch.mjs` 中的客户端界面补丁；Nix 打包器的 `src/desktop-cua-linux.mjs` 应用相同集成）：按 [dsh-cua-linux](https://github.com/Mooling0602/dsh-cua-linux) 的 `src/cua-linux/` 包布局构建外部插件。Cargo 把 `dsh-cua-atspi` 与 `dsh-cua-ui` helper 直接编译到插件的 `bin/`；工作区的 TypeScript 编译器生成插件的 `lib/`，包括 `index.js`、`guidance.js` 与 `native-runtime.js`。插件以 `@mooling0602/dsh-cua-linux` 名称连同本地化资源安装，并解析 payload 中唯一的共享 `@deepseek-ai/dsh-cua` 实例。构建会拒绝共享 CUA 依赖与已安装 provider 版本不匹配的插件 pin。共享 CUA 提供方只做两处小适配：`src/cua-linux-permissions-patch.mjs` 把 Linux 权限观测加入 host 端的判别联合以及生成的 host、remote 与客户端编解码器；`src/cua-linux-ui-patch.mjs` 增加 Linux 状态卡片、Linux 专用权限说明、八种客户端语言的 Linux 就绪与设置文案，并把插件的 `saveScreenCaptureAuthorization` 设置显示为「偏好设置」开关，写入 `cua-linux` 配置条目。开关的标题和说明来自插件全部八份 locale（`en`、`zh`、`ja`、`es`、`fr`、`de`、`ru`、`pt`）；缺少任一语言的文案会使补丁失败。插件自身将该字段标记为 volatile。打包时校验初始 `hello` 值，以及设置变化后已有连接在下一次请求前发送的 `capturePolicy` 帧，不改写插件源码或测试。应用授权、操作参数 schema 与原生协议保持上游原样。打包允许 Linux 通过 `ui-cua` 检查，并在 `cua-runtime` 分组中、`cua-windows` 之后加入 `cua-linux` 行；30 秒截图超时与 `saveScreenCaptureAuthorization: false` 来自插件默认值。插件不再注册独立的 Linux 技能，也不包含虚拟屏模块。DSH 默认启用内置的「自动电脑操作」插件。

当上游包布局或 bundle 补丁锚点不再匹配补丁脚本时构建会失败，因此上游升级不会悄悄丢失某个行为。

aarch64 的 payload 使用 sharp 的 WebAssembly 后端（`@img/sharp-wasm32`），而不是原生 libvips 插件。原生后端内嵌的 GLib 在 Linux 上会与 Electron 的 GLib 冲突；上游在 x64 上用原生的 `@janhapke/sharp-electron` 分支解决，但该分支没有 arm64 构建。因此 `package/common/linux-target-patch.mjs` 在上游准备运行时阶段排除 arm64 原生后端并安装固定版本的 WebAssembly 包，上游自己的运行时冒烟测试会在打包前通过它们完成一次图像往返。若上游补丁锚点或 sharp 固定版本变化，补丁会明确失败。
