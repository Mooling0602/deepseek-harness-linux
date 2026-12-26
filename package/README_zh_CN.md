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

`<artifact-version>` 是受跟踪的下游发布版本，例如 `0.4.0-alpha.2-1`。当 `package/common/downstream-version.json` 为 `unreleased` 时，打包使用官方版本作为开发构建的回退名称。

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
| `package/common/cua-linux.mjs` | 编译外部 `@mooling0602/dsh-cua-linux` 插件及其两个原生 helper，安装到 payload，适配共享 CUA 提供方的 Linux 权限校验与屏幕捕获偏好，并把该插件加入 `dsh-web-app` 的 `cua-runtime` 分组 |
| `package/deb/` | Debian/Ubuntu 的 `dpkg-deb` 配方 |
| `package/rpm/` | Fedora/RHEL 的 `rpmbuild` 配方 |
| `package/pacman/` | Arch 的 pacman 包配方 |
| `package/appimage/` | AppImage 配方，使用固定版本的 `appimagetool` |
| `package/tarball/` | 带 `install.sh`/`uninstall.sh` 的便携 `.tar.zst` |

`.github/workflows/packages.yml` 在 GitHub Actions 上执行同样的脚本：payload 分别在 GitHub 托管的 x64（`ubuntu-24.04`）与 arm64（`ubuntu-24.04-arm`）runner 上各构建一次，随后 deb 与 rpm 在对应架构的 Debian、Fedora 容器中打包，Arch 包则在同一架构的 runner 上使用 libarchive 与 zstd 生成。官方的 `archlinux` Docker 镜像只发布 amd64，无法用于 arm64 的 pacman job。artifact 命名为 `<format>-x64` 与 `<format>-arm64`。推送的 head commit 标题使用 `chore` 或 `docs` 类型（可带 scope 或 `!` 破坏性标记），或使用 `ci(no-build)`、`ci(no-build)!` 类型时，会跳过构建；普通 `ci` 和 `ci(build)` 仍会构建，手动触发则始终构建。被跳过的推送不会取消更早的构建：工作流不再设置跨 run 取消。产物作为构建 artifact 上传，发布交给 `.github/workflows/release.yml`。

`.github/workflows/release.yml` 只消费这些 artifact，不自行构建软件包。推送到 `main` 且 head commit 标题符合 `release: v<version>` 时会触发，不再按受跟踪版本文件的变化路径过滤；提交中也可以包含其他改动，工作流校验受跟踪版本、提交标题与 CHANGELOG 小节，不检查提交改动了哪些文件。release commit 本身可以是 merge commit，但它的标题必须符合发布规范，并且被合并的分支不含其他 release commit；标题为其他信息的 merge commit 不能夹带 release commit。工作流等待该提交的其他 CI run 结束，并收集所有未过期且已成功构建并上传的最终包 artifact，即使同一 run 中另有 job 失败。它只接受与发布版本、格式和架构对应的统一命名。至少有一个最终包后，它才创建或核验附注 tag 并发布 GitHub Release。手动触发会沿 main 的第一父提交历史定位既有 release commit 并采用增量方式：已有 Release 元数据和资产保持不变，只上传缺失资产，相同资产保留，同名但内容冲突则失败。Release 绝不会从另一个 `HEAD` 发布。

## 安装内容

deb、rpm、pacman 三种包使用同一布局：应用位于 `/opt/deepseek-harness`，`/usr/bin/deepseek-harness` 指向它，桌面入口在 `/usr/share/applications`，图标在 `/usr/share/icons/hicolor/512x512/apps`。`chrome-sandbox` 保持 4755 权限，使限制非特权用户命名空间的发行版上 Electron 的 setuid 沙箱仍可用。

AppImage 内置同样的目录树，可随处运行。tarball 解压后包含 `install.sh` 与 `uninstall.sh`。默认的 root 安装使用 `/opt/deepseek-harness`，并把命令入口、桌面入口和图标注册到 `/usr/local`；设置绝对路径 `PREFIX` 后，应用位于 `$PREFIX`，命令入口与桌面文件位于 `$PREFIX/bin` 和 `$PREFIX/share`，自定义安装不需要写 `/usr/local` 的权限。卸载时使用相同的 `PREFIX`。这两种格式无法声明依赖，电脑操作功能所需的系统组件需手动安装：`at-spi2-core`、`dbus`、`fontconfig`、带 PipeWire 插件的 GStreamer、`rsvg-convert` 和桌面 portal。Rust helper 已随包提供；驱动不再运行私有合成器，也不依赖 `sway`、`grim`、`libxkbcommon` 或 `xkbcli`。

电脑操作只服务当前登录桌面。`listApps` 与 `findApps` 返回带 `at-spi:` 或 `visual:` 路由前缀的 id，`getApp` 只接受这些 id；没有 mode 或 interaction 选项，也没有虚拟屏。AT-SPI 提供可访问应用发现、元素动作以及仅限窗口的 portal 截图。Visual 是 best-effort 路径：按标题或应用 ID 匹配新窗口，并在每次驱动连接中截取由用户选择的一个 portal 显示器串流，不能证明应用归属。Visual 激活是后端 best-effort 请求，指针和键盘输入通过全局 best-effort `uinput` 发出；显式系统输入每次调用都需要 `useSystemInput: true`，严格的 AT-SPI 前台核验需要受支持的 X11 EWMH 或 wlroots 后端。插件的 `saveScreenCaptureAuthorization` 选项（默认关闭）会请求 Portal 持久保存该输出选择，并以 Portal 的不透明恢复令牌存储，客户端把它显示为「保存屏幕捕获授权」。提供方按渐进披露方式使用共享的 `computer-use` 技能，不再注册独立的 Linux 技能；详细行为见[插件 README](https://github.com/Mooling0602/dsh-cua-linux/blob/main/src/cua-linux/README.zh.md)。

内置 DSH payload 保留字面官方版本，因此 `dsh --version` 仍报告 `0.4.0-alpha.2`。下游版本在下一个 release commit 设为 `<官方客户端版本>-1` 并同步原生包修订字段之前保持 `unreleased`；开发构建使用官方版本作为附件版本回退，不附加下游构建号。

## Linux 补丁

`build-app.sh` 会像 Nix 包一样，把 `src/` 下的行为补丁应用到组装好的 payload 上：

- `desktop-shell-patch.mjs`：Linux 上默认隐藏菜单栏以及 SIGINT/SIGTERM 的正常退出，并让 Host 运行在独立进程组。上游 0.4 已提供 Linux 托盘、关闭到后台的处理和本地化的退出项，因此下游补丁不再重复这些行为。
- `desktop-window-glass.mjs`：上游只在 macOS 实现的半透明窗口与玻璃样式，并补上 0.4 AppFrame 中会挡住模糊的新增图层。
- `desktop-menu-locale.mjs`：Linux 上本地化的编辑菜单与右键菜单（上游现在自行本地化退出项）。
- `desktop-titlebar.mjs`：在平铺合成器下隐藏 0.4 Linux 自绘标题栏，以及欢迎窗口的标题栏行与窗口按钮。`DSH_DESKTOP_TITLEBAR=auto` 自动识别已知的平铺合成器，`hide` 强制隐藏，`show` 保留上游标题栏。
- `package/common/cua-linux.mjs`（使用 `src/cua-linux-patch.mjs` 中的共享组合辅助函数、`src/cua-linux-permissions-patch.mjs` 中的权限 schema 补丁与 `src/cua-linux-ui-patch.mjs` 中的客户端界面补丁；Nix 打包器的 `src/desktop-cua-linux.mjs` 应用相同集成）：按 [dsh-cua-linux](https://github.com/Mooling0602/dsh-cua-linux) 的 `src/cua-linux/` 包布局构建外部插件。Cargo 把 `dsh-cua-atspi` 与 `dsh-cua-ui` helper 直接编译到插件的 `bin/`；工作区的 TypeScript 编译器生成插件的 `lib/`，包括 `index.js`、`guidance.js` 与 `native-runtime.js`。插件以 `@mooling0602/dsh-cua-linux` 名称连同本地化资源安装，并解析 payload 中唯一的共享 `@deepseek-ai/dsh-cua` 实例。构建会拒绝共享 CUA 依赖与已安装 provider 版本不匹配的插件 pin。共享 CUA 提供方只做两处小适配：`src/cua-linux-permissions-patch.mjs` 把 Linux 权限观测加入 host 端的判别联合以及生成的 host、remote 与客户端编解码器；`src/cua-linux-ui-patch.mjs` 增加 Linux 状态卡片、Linux 专用权限说明、八种客户端语言的 Linux 就绪与设置文案，并把插件的 `saveScreenCaptureAuthorization` 设置显示为「偏好设置」开关，写入 `cua-linux` 配置条目。开关的标题和说明来自插件全部八份 locale（`en`、`zh`、`ja`、`es`、`fr`、`de`、`ru`、`pt`）；缺少任一语言的文案会使补丁失败。构建副本把该配置字段标记为 volatile，在生成原生启动配置时读取其当前值，并适配插件的安装检查。应用授权、操作参数 schema 与原生协议保持上游原样。打包允许 Linux 通过 `ui-cua` 检查，并在 `cua-runtime` 分组中、`cua-windows` 之后加入配置为 `agentPreset: ptc` 的 `cua-linux` 行；30 秒截图超时与 `saveScreenCaptureAuthorization: false` 来自插件默认值。插件不再注册独立的 Linux 技能，也不包含虚拟屏模块。电脑操作默认关闭，需在“插件”→“内置插件设置”中启用“自动电脑操作”。

当上游包布局或 bundle 补丁锚点不再匹配补丁脚本时构建会失败，因此上游升级不会悄悄丢失某个行为。

aarch64 的 payload 使用 sharp 的 WebAssembly 后端（`@img/sharp-wasm32`），而不是原生 libvips 插件。原生后端内嵌的 GLib 在 Linux 上会与 Electron 的 GLib 冲突；上游在 x64 上用原生的 `@janhapke/sharp-electron` 分支解决，但该分支没有 arm64 构建。因此 `package/common/linux-target-patch.mjs` 在上游准备运行时阶段排除 arm64 原生后端并安装固定版本的 WebAssembly 包，上游自己的运行时冒烟测试会在打包前通过它们完成一次图像往返。若上游补丁锚点或 sharp 固定版本变化，补丁会明确失败。

## 升级

`package/common/version.json` 固定上游 revision、源码包校验和、构建宿主的 Node.js 版本、pnpm 版本以及后端的 revision 与归档校验和。升级时修改该文件后重新构建；补丁锚点移动时构建会明确失败。用各自的更新脚本同步 `package/nix/git` 与 `package/nix/npm` 的固定值，并让 CUA 固定版本及其校验和继续匹配后端的 alpha.2 插件接口。由于 `0.4.0-alpha.2` 尚未发布到 npm，Nix 的 npm-tarball 包仍停留在 `0.3.0-rc.4`；Git 与 Desktop 包已跟随 `0.4.0-alpha.2`。
