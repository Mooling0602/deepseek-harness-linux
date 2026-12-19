# 发行版打包

这些脚本为 Linux 发行版打包 DeepSeek Harness，不需要 Nix。产物与官方发布的桌面应用相同：Electron 以及内置的 Node.js、pnpm、Python 运行时都在包内，宿主只需要提供 Electron 链接的 X11/Wayland 库。同时支持 x86_64 与 aarch64。

打包分两步：`package/common/build-app.sh` 从固定的上游源码构建一个可移植的应用目录；各 `package/<format>/build.sh` 再把该目录打成对应格式的原生包。

## 快速开始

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

`<artifact-version>` 是受跟踪的下游发布版本，例如 `0.3.0-rc.4-1`。当 `package/common/downstream-version.json` 为 `unreleased` 时，打包使用官方版本作为开发构建的回退名称。

第一步按宿主架构构建 payload；可显式设置 `DSH_PACKAGE_ARCH=arm64`（或 `x64`）。如果宿主架构与请求的 payload 不一致会直接拒绝，因为上游流程会执行刚刚准备好的 Electron 与 Python 运行时。各打包脚本从 payload 里的 ELF 启动器读取架构，因此包元数据与发布附件名始终与其中的二进制一致。Debian 包元数据使用 `amd64` 或 `arm64`；RPM、pacman 与 AppImage 元数据使用 `x86_64` 或 `aarch64`；所有最终附件名统一使用 `x86_64` 或 `aarch64`。

第一步的构建要求：与 payload 架构一致的 Linux x86_64 或 aarch64 宿主、带 corepack 的 `package/common/version.json` 中 `nodeVersion` 精确固定的 Node.js 版本（当前为 `24.22.3`）、带 C 链接器的 Rust 工具链（`cargo` 与 `rustc`）、`curl`、`tar`，约 10 GB 空闲磁盘并联网。`build-app.sh` 与 CI 工作流都会强制校验 Node.js 版本；Cargo 会下载固定后端锁定的 crate。上游流程会从发布源下载固定版本的 Electron 与 Python/Node 运行时；源码本身由 `package/common/version.json` 中的校验和验证。

要使用尚未发布的本地 CUA 检出构建，可设置 `DSH_CUA_SOURCE=/绝对路径/dsh-cua-linux`；这会跳过固定的 CUA 归档，而 payload 的其余部分仍使用固定的上游源码。Nix 桌面包提供等价的 `cuaLinuxSource` 参数。

## 目录结构

| 路径 | 用途 |
| --- | --- |
| `package/common/build-app.sh` | 获取、构建并组装 `package/out/linux-unpacked` |
| `package/common/downstream-version.json` | 受跟踪的下游发布版本（首次 release commit 前为 `unreleased`），由 release commit 更新 |
| `package/common/arch.sh` | 从 payload 的 ELF 启动器读取架构 |
| `package/common/release.sh` | 校验发布版本并生成统一附件名与原生包修订字段 |
| `package/common/stage-tree.sh` | 把 payload 布置成 `/opt/deepseek-harness` 目录树 |
| `package/common/host-cli-patch.mjs` | 让打包后的 Host CLI 找到解包布局中的运行时 |
| `package/common/linux-target-patch.mjs` | 把固定的上游打包脚本扩展到 linux-arm64，并接入 arm64 的 sharp 后端 |
| `package/common/cua-linux.mjs` | 为安装好的 RC.4 共享 CUA provider 应用 Linux 系统权限与屏幕捕获授权偏好补丁，编译 Rust driver 与全部六个 TypeScript provider 模块，安装原生启动器，并在 dsh-web-app 的 cua-runtime 分组中注册 Linux 后端 |
| `package/deb/` | Debian/Ubuntu 的 `dpkg-deb` 配方 |
| `package/rpm/` | Fedora/RHEL 的 `rpmbuild` 配方 |
| `package/pacman/` | Arch 的 pacman 包配方 |
| `package/appimage/` | AppImage 配方，使用固定版本的 `appimagetool` |
| `package/tarball/` | 带 `install.sh`/`uninstall.sh` 的便携 `.tar.zst` |

`.github/workflows/packages.yml` 在 GitHub Actions 上执行同样的脚本：payload 分别在 GitHub 托管的 x64（`ubuntu-24.04`）与 arm64（`ubuntu-24.04-arm`）runner 上各构建一次，随后 deb 与 rpm 在对应架构的 Debian、Fedora 容器中打包，Arch 包则在同一架构的 runner 上使用 libarchive 与 zstd 生成。官方的 `archlinux` Docker 镜像只发布 amd64，无法用于 arm64 的 pacman job。artifact 命名为 `<format>-x64` 与 `<format>-arm64`。推送的 head commit 标题使用 `chore` 或 `docs` 类型（可带 scope 或 `!` 破坏性标记），或使用 `ci(no-build)`、`ci(no-build)!` 类型时，会跳过构建；普通 `ci` 和 `ci(build)` 仍会构建，手动触发则始终构建。被跳过的推送不会取消更早的构建：工作流不再设置跨 run 取消。产物作为构建 artifact 上传，发布交给 `.github/workflows/release.yml`。

`.github/workflows/release.yml` 只消费这些 artifact，不自行构建软件包。推送到 `main` 且 head commit 标题符合 `release: v<version>` 时会触发，不再按受跟踪版本文件的变化路径过滤；提交中也可以包含其他改动，工作流校验受跟踪版本、提交标题与 CHANGELOG 小节，不检查提交改动了哪些文件。release commit 本身可以是 merge commit，但它的标题必须符合发布规范，并且被合并的分支不含其他 release commit；标题为其他信息的 merge commit 不能夹带 release commit。工作流等待该提交的其他 CI run 结束，并收集所有未过期且已成功构建并上传的最终包 artifact，即使同一 run 中另有 job 失败。它只接受与发布版本、格式和架构对应的统一命名。至少有一个最终包后，它才创建或核验附注 tag 并发布 GitHub Release。手动触发会沿 main 的第一父提交历史定位既有 release commit 并采用增量方式：已有 Release 元数据和资产保持不变，只上传缺失资产，相同资产保留，同名但内容冲突则失败。Release 绝不会从另一个 `HEAD` 发布。

## 安装内容

deb、rpm、pacman 三种包使用同一布局：应用位于 `/opt/deepseek-harness`，`/usr/bin/deepseek-harness` 指向它，桌面入口在 `/usr/share/applications`，图标在 `/usr/share/icons/hicolor/512x512/apps`。`chrome-sandbox` 保持 4755 权限，使限制非特权用户命名空间的发行版上 Electron 的 setuid 沙箱仍可用。

AppImage 内置同样的目录树，可随处运行。tarball 解压后包含 `install.sh` 与 `uninstall.sh`。默认的 root 安装使用 `/opt/deepseek-harness`，并把命令入口、桌面入口和图标注册到 `/usr/local`；设置绝对路径 `PREFIX` 后，应用位于 `$PREFIX`，命令入口与桌面文件位于 `$PREFIX/bin` 和 `$PREFIX/share`，自定义安装不需要写 `/usr/local` 的权限。卸载时使用相同的 `PREFIX`。这两种格式无法声明依赖，电脑操作功能所需的系统组件需手动安装：`at-spi2-core`、`dbus`、`sway`、`grim`、带 `xkbcli` 的 `libxkbcommon`（Debian/Ubuntu 为 `libxkbcommon-tools`，Fedora 为 `libxkbcommon-utils`，Arch 的 `libxkbcommon` 已包含）、`fontconfig`、带 PipeWire 插件的 GStreamer、`rsvg-convert` 和桌面 portal。Rust driver 本身已随包提供，不依赖 `umbriel` 或其他外部组合器适配器。

在当前桌面，`at-spi` 使用 AT-SPI 发现应用和窗口、执行元素动作，并通过 portal 截取窗口。当前桌面的 `visual` 是有明确边界的 best-effort 路径：它按标题或应用 ID 匹配新出现的窗口，截图使用每次驱动连接由用户选择的一次 portal 显示器串流作为输出画面观察，而非经过归属核验的应用窗口；从桌面条目解析的授权卡片图标仅用于展示，不证明应用归属。视觉模式的激活、指针和键盘输入都不保证局限于所指应用：指针动作需要最新的选中输出截图、可读取的输出布局，并在每次调用中传入 `useSystemInput: true`；键盘输入通过全局 `uinput` 发给当前焦点；当前桌面的 `typeText` 没有系统输入路径。AT-SPI 系统输入的前台核验依赖完整 X11 会话的 EWMH，或广告 wlroots foreign-toplevel 协议并提供匹配 seat 的 Wayland 合成器；GNOME 与 KDE Wayland 尚未验证。虚拟屏使用 `sway` 与 `grim`，自带独立的指针和键盘。每次 `getApp` 和 `launchApp` 都必须显式指定 `mode`（`current` 或 `virtual`）与 `interaction`（`at-spi` 或 `visual`）。取得应用授权后，`getApp` 可在所选环境和交互方式下启动未运行的安装项：当前桌面在登录图形会话中启动获准的桌面条目，并在出现新鲜的 AT-SPI 或 best-effort 视觉目标后才返回；虚拟屏在私有会话中启动。常规流程中获准的待启动应用会在 `getApp` 内自动完成启动；`launchApp` 与 `app.launch` 只接受属于该环境的现有待启动句柄，不能为已运行应用另起实例。若任务需要 cua 无法提供的启动参数或环境变量，`linux-app-launch` 技能允许按 Linux 启动例外经适当授权直接由 shell 启动；这条路径不返回 cua 句柄，也绝不绕过应用、Portal 或系统输入授权决定，操作前必须重新发现应用并取得新句柄。`DSH_CUA_CAPTURE` 不再被读取；截图和虚拟屏行为由插件配置中的 `indicator`、`preview`、`virtualScreen` 和 `screenshotTimeoutMs` 控制。当前桌面视觉截图默认只在对应驱动连接内保留用户的 Portal 显示器选择；启用 `saveScreenCaptureAuthorization`（默认关闭，界面显示为**保存屏幕捕获授权**）后，驱动会请求 Portal 持久保存选择，并把其不透明恢复令牌存入私有状态文件，供后续新建的驱动连接提交以尽量免去再次选择。私有跨进程锁会把令牌恢复与替换串行化到 Portal 的 Start 响应，并在校验串流之前保存替换令牌；等待计入截图时限，锁或状态目录不可用时截图会失败。Linux 权限页补丁会将该 provider 设置作为「偏好设置」中的开关展示，并写回 `cua-linux` 配置条目。关闭该选项后不再使用令牌，并在下次 helper 启动时尝试删除本地副本，但不会撤销 Portal 自己的授权；存储不可访问或其他进程持锁时可能删除失败。当前桌面 AT-SPI 不可用时，补充技能 `linux-at-spi-setup` 会要求模型主动提出经用户授权的设置流程，把文档中的检查、启用与恢复命令作为起点，并在授权范围内自行诊断和解决会话环境的具体故障，而不是把第一条 shell 报错当作最终阻塞或静默降级到视觉交互；DSH 与插件本身不负责开启 AT-SPI。`offerSkill: true` 时注册共享的 `computer-use` 技能与两个 Linux 补充技能（`linux-at-spi-setup` 和 `linux-app-launch`），并随提供方卸载而撤回；`offerSkill: false` 时均不注册，平台指引仍内联保留启用步骤和启动规范。

内置 DSH payload 保留字面官方版本，因此 `dsh --version` 仍报告 `0.3.0-rc.4`。包格式原生修订字段独立于 payload 记录下游构建号：Debian 写入 `Version: 0.3.0-rc.4-1`（上游 `0.3.0-rc.4`，Debian revision `1`），RPM 使用 `Version: 0.3.0` 与 `Release: 0.1.rc4.1`，Arch 使用 `pkgver = 0.3.0rc4-1`。尚未发布的开发构建不追加下游构建号：Debian 保留字面官方版本，RPM 保留 `Release: 0.1.rc4`，Arch 使用 `pkgrel = 1`。

## Linux 补丁

`build-app.sh` 会像 Nix 包一样，把 `src/` 下的行为补丁应用到组装好的 payload 上：

- `desktop-shell-patch.mjs`：Linux 上的托盘图标、关闭到后台提示、默认隐藏菜单栏以及 SIGINT/SIGTERM 的正常退出。
- `desktop-window-glass.mjs`：上游只在 macOS 实现的半透明窗口与玻璃样式。
- `desktop-menu-locale.mjs`：Linux 上本地化的编辑菜单与右键菜单。
- `package/common/cua-linux.mjs`（使用 `src/cua-linux-patch.mjs` 中的共享组合补丁与 `src/cua-linux-permissions-patch.mjs` 中的 Linux 权限补丁；Nix 打包器的 `src/desktop-cua-linux.mjs` 应用相同改动）：按 [dsh-cua-linux](https://github.com/Mooling0602/dsh-cua-linux) 的 `src/cua-linux/` 包布局编译 Linux 电脑操作后端，并接入内置的「自动电脑操作」插件（`ui-cua`）。Cargo 编译 `dsh-cua-atspi` 与 `dsh-cua-ui` driver；工作区的 TypeScript 编译器生成 `index.js`、`guidance.js`、`skill.js`、`linux-bridge.js`、`linux-interface.js` 和 `native-runtime.js`，它们与本地化元数据、启动器一起安装在后端包中。挂载了 skill 注册表时，`offerSkill` 注册共享的 `computer-use` skill 与本后端的补充 `linux-at-spi-setup` 和 `linux-app-launch` skill，它们随提供方卸载而撤回。共享的 `@deepseek-ai/dsh-cua` RC.4 provider 会接受一个范围很窄的 Linux 兼容补丁：系统权限结果联合类型、生成的 Zod 与 JSON 编解码器及状态卡片接受驱动报告的 AT-SPI 观测结果，组装后的运行时包含类型声明时也会同步扩展声明，权限页同时把 provider 的 `saveScreenCaptureAuthorization` opt-in 设置作为「偏好设置」开关挂载并写回 `cua-linux` 配置条目，应用授权、操作参数的 schema 与原生协议保持不变。开关标题和说明来自 provider 导出的 `locale/en.json` 与 `locale/zh.json`（`settings.saveScreenCaptureAuthorization.title` 和 `description`），其他客户端语言回退到英文。由于 RC.4 的设置表单只公开标记为 volatile 的配置字段，`src/cua-linux-settings-patch.mjs` 会将该 provider 字段标记为 volatile，在生成原生启动配置时读取其当前值，并适配上游安装检查的断言。Nix 把同一个已修补的 provider 构建为 `cuaShared`，并让后端与内置插件都链接这份副本。打包会允许 Linux 通过 `ui-cua` 的平台检查，并在 `cua-runtime` 分组中、`cua-windows` 之后加入配置为 `agentPreset: ptc` 的 `cua-linux` 行；`screenshotTimeoutMs: 30000` 与 `saveScreenCaptureAuthorization: false` 来自 Linux provider 的默认值。外部的 AT-SPI、合成器、截图与渲染工具作为包依赖声明。电脑操作默认关闭，需在“插件”→“内置插件设置”中启用“自动电脑操作”。

当上游包布局或 bundle 补丁锚点不再匹配补丁脚本时构建会失败，因此上游升级不会悄悄丢失某个行为。

aarch64 的 payload 使用 sharp 的 WebAssembly 后端（`@img/sharp-wasm32`），而不是原生 libvips 插件。原生后端内嵌的 GLib 在 Linux 上会与 Electron 的 GLib 冲突；上游在 x64 上用原生的 `@janhapke/sharp-electron` 分支解决，但该分支没有 arm64 构建。因此 `package/common/linux-target-patch.mjs` 在上游准备运行时阶段排除 arm64 原生后端并安装固定版本的 WebAssembly 包，上游自己的运行时冒烟测试会在打包前通过它们完成一次图像往返。若上游补丁锚点或 sharp 固定版本变化，补丁会明确失败。

## 升级

`package/common/version.json` 固定上游 revision、源码包校验和、构建宿主的 Node.js 版本、pnpm 版本以及后端的 revision 与归档校验和。升级时修改该文件后重新构建；补丁锚点移动时构建会明确失败。用各自的更新脚本同步 `package/nix/git` 与 `package/nix/npm` 的固定值，并让 CUA 固定版本及其校验和继续匹配后端的 RC.4 provider 接口。
