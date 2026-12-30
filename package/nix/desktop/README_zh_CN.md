# deepseek-harness-desktop

[English](README.md) · 简体中文 · [Nix 指南](../README_zh_CN.md)

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的**桌面应用**形态——
即上游
[`apps/desktop`](https://github.com/deepseek-ai/deepseek-harness/tree/master/apps/desktop)
的 Electron 外壳，重新打包以适配 Linux。上游只发布 Windows 与 macOS 安装包，
本包为 `x86_64-linux` 与 `aarch64-linux` 产出等价的运行时目录树。

当前版本：0.4.1-alpha.1（跟随 [`deepseek-harness-git`](../git/README_zh_CN.md)）。

在仓库根目录执行 `nix run .#deepseek-harness-desktop`。如果不想克隆仓库，可以按 [Nix 指南](../README_zh_CN.md#免安装运行)直接运行发布版。

## 这是什么

上游桌面打包支持 `linux-x64`、`win-x64`、`win-arm64`、`mac-x64` 和 `mac-arm64`。本仓库为发行版构建增加了 `linux-arm64` 目标。Nix 则独立装配两种 Linux 架构的桌面包，不运行 `electron-builder`。

因此本包**只重做装配这一步**。它取用 `deepseek-harness-git` 已经构建好的应用（与上游构建产出的 `lib/`、`renderer/` 及 workspace 包同一份），配上 nixpkgs 的 Electron，写出 `app.getAppPath()`/`process.resourcesPath` 期望的资源目录树。上游源码文件完全不动、也不重新编译。除桌面版专用的自动电脑操作后端及内置插件接入外，安装阶段还会给打包后的桌面外壳打上几处 Linux 补丁（脚本位于仓库的 [`src/`](../../../src) 目录）：主进程 `resources/app/lib/main.js` 上的五处 shell 锚点由 `desktop-shell-patch.mjs` 应用，两处窗口毛玻璃由 `desktop-window-glass.mjs` 应用，两处菜单本地化由 `desktop-menu-locale.mjs` 应用；两个 preload 各由 `desktop-titlebar.mjs` 应用一处标题栏锚点（见下文）。

桌面应用启动本地 dsh 服务、打开桌面窗口，并从 `resources/runtime/` 读取技能、pnpm 和主运行时。发行版构建仅在 Linux x64 上应用上游的 [Electron 焦点补丁](https://github.com/deepseek-ai/deepseek-harness/blob/c66d0951286d8351e85186dc50d660ae2703ba4c/apps/desktop/packaging/electron-focus-patch/patch.ts)。Nix 使用 nixpkgs 的另一份 Electron 构建，不套用这份针对特定二进制的补丁。后台嵌入网页接收输入或执行 `Page.bringToFront` 时，不能保证所有桌面环境都能保留原窗口的键盘焦点。

## Linux 自动电脑操作

DSH 默认启用内置的「自动电脑操作」插件（`ui-cua.enabled` 默认为 `true`）。如需关闭，可前往「插件 → 内置插件设置 → 自动电脑操作」。Linux 桌面包会添加 [`cua-linux`](https://github.com/Mooling0602/dsh-cua-linux) 后端，不会修改两个 CLI 包，也不会覆盖你的个人配置。

Linux 提供方是普通的 `@mooling0602/dsh-cua-linux` 插件，随 payload 安装其 `lib/`、`locale/`、`src/` 与原生 helper。它沿用 DSH 共享的 `installCua` 注册与逐应用授权。

智能体模式在 `run_code` 中通过 `tools.cua` 调用电脑操作。升级后要在自定义 PTC 预设中保留这一入口，请在预设的 `config.plugins` 中添加或更新以下条目：

```yaml
- id: tool-cua
  name: '@deepseek-ai/dsh-tool-cua'
  config:
    exposedTool: cua
```

如果不指定 `exposedTool: cua`，插件默认提供传统模式使用的独立工具 `cua_run_code`。聊天和极简模式不提供电脑操作。如果预设是从聊天模式复制的，还要把所选工具名加入原生工具白名单。

提供方只服务当前登录桌面。`listApps` 与 `findApps` 返回带 `at-spi:` 或 `visual:` 路由前缀的 id，`getApp` 只接受这些 id；没有 mode 或 interaction 选项，也没有虚拟屏。AT-SPI 提供可访问应用发现、元素动作以及仅限窗口的 XDG ScreenCast portal 截图。Visual 是 best-effort：按标题或应用 ID 匹配新窗口，在每次驱动连接中使用用户选择的一个 portal 显示器串流，从不证明应用归属或精确焦点；桌面条目图标仅用于展示。严格的 AT-SPI 前台核验需要完整 X11 EWMH 会话，或广告 wlroots foreign-toplevel 管理并提供匹配 seat 的 Wayland 合成器；GNOME 与 KDE Wayland 尚未验证。`typeText`、`paste`、`scroll`、`drag`、`selectText`、`show`、`window.show` 与 `setInteraction` 不在能力声明中。完整操作语义见[提供方文档](https://github.com/Mooling0602/dsh-cua-linux/blob/main/src/cua-linux/README.zh.md)。

Linux 提供方通过自己的 `cua-linux` 配置和共享 CUA 客户端的「偏好设置」区域暴露捕获偏好 **保存屏幕捕获授权**（`saveScreenCaptureAuthorization`，默认关闭）。启用后，Portal 可把所选的输出通过其不透明恢复令牌持久化到私有本地状态；它不会绕过选择器或授予输入权限。插件默认值还提供 30 秒截图超时、`indicator: true`，没有 preview 或 virtualScreen 字段。提供方不注册独立的 Linux 技能：共享 CUA 按渐进披露通过共享的 `computer-use` 技能传递指南，在渐进披露关闭或不可用时内联。系统输入仍需每次调用显式传入 `useSystemInput: true`；Visual 键盘和指针输入是全局 best-effort `uinput`，严格的 AT-SPI 输入会在派发前核验权威前台目标。当前桌面不提供 `typeText`；可编辑控件使用 AT-SPI `setValue`。

打包从后端的 `src/cua-linux/` 布局构建插件和两个 Rust helper（`dsh-cua-atspi` 与 `dsh-cua-ui`）。插件解析 DSH 已安装的共享 `@deepseek-ai/dsh-cua` 提供方，并要求其共享 CUA 依赖版本与提供方一致。Nix 派生从共享提供方的 pnpm 树链接声明的 peer。共享提供方的可写副本应用两项补丁：`src/cua-linux-permissions-patch.mjs` 把 Linux 权限观测加入 host schema 及其生成的 host、remote 与客户端编解码器；`src/cua-linux-ui-patch.mjs` 加入 Linux 状态卡片、Linux 专用权限说明、就绪与设置文案，以及绑定到外部插件配置的捕获偏好行，并从插件全部八份 locale 读取标签。应用授权、操作参数 schema、工具代码与原生协议保持上游原样。插件自身将捕获偏好声明为 volatile。安装检查会验证同一连接的 `hello` 和后续 `capturePolicy` 帧，并直接运行插件原有的安装测试，不改写其源码或测试。组合补丁允许 Linux 通过 `ui-cua`，并在 `cua-runtime` 分组中、`cua-windows` 之后加入 `cua-linux` 行。

在插件安装检查前，`desktop-runtime-anchor.mjs --pack-manifest` 会把共享 CUA 副本清单中的 `workspace:` 声明转换为 `pnpm pack` 发布时使用的版本号或版本范围。安装检查会将插件声明的 Schemastery 和 Cordis 版本范围与该清单逐一比对。原始工作区和依赖链接保持不变。

测试尚未发布的后端时，可向本包传入 `cuaLinuxSource = /绝对路径/dsh-cua-linux;`。它只替换固定的后端归档，不改变 DSH 固定值或 npm-tarball 包。

## 桌面集成（Linux）

上游 0.4 已提供 Linux 托盘（包含 StatusNotifier 行为与相关设置）、关闭到后台的处理和本地化的 Linux 退出项，因此本包不再为这些界面打补丁。`desktop-shell-patch.mjs` 在打包后的 `lib/main.js` 中为剩余两项 shell 行为应用精确且各只出现一次的锚点；锚点移动会让构建失败：

- **隐藏菜单栏。** Linux 下应用菜单会以菜单栏形式出现在每个窗口。`DSH_DESKTOP_HIDE_MENUBAR=1`（默认）把它隐藏但不移除菜单，快捷键（编辑菜单、F12 开发者工具）照常可用；`DSH_DESKTOP_HIDE_MENUBAR=0` 恢复显示。上游没有提供控制方式，故采用该环境变量。
- **信号优雅退出。** `SIGINT`/`SIGTERM` 走外壳自身的清理流程退出，且 Host 以独立进程组启动，终端信号只作用于外壳。它改编自 [Moraxyc/deepseek-harness.nix 的 `desktop-signal-shutdown.patch`](https://github.com/Moraxyc/deepseek-harness.nix/commit/c9999f47789aa77f21366571c8f05449cd671f49)，待上游处理 Linux 终端信号后即可移除。

Electron 在 Linux 上通过 `libnotify` 发通知，运行时按 soname dlopen；找不到库时只打一行 `Unable to find libnotify; notifications disabled` 就把通知静默关掉。因此启动器把 `libnotify` 放进 `LD_LIBRARY_PATH`，构建期还会以内置二进制自身的解析路径探测同样的 dlopen——通知链路不会无声退化。通知遵循 FreeDesktop 桌面通知规范，需要桌面通知守护进程（主流桌面环境均自带）。

### 平铺桌面下的标题栏

DSH 0.4 用 `frame: false` 创建 Linux 主窗口，再由 preload 自绘一条 40px 标题栏：拖拽条、`Application`/`Edit` 菜单以及最小化、最大化、关闭按钮。它在浮动桌面上承担窗口装饰，但在平铺合成器里重复了合成器已经负责的边框与控制，既浪费一行窗口高度，又让页面切换到为标题栏准备的布局（顶部留白、与标题栏等高的侧栏切换按钮、提示框位置）。`desktop-titlebar.mjs` 让工作区 preload 在标记文档根之前跳过这条标题栏，连同其菜单和按钮一起不创建。

默认自动判断（`DSH_DESKTOP_TITLEBAR=auto`）：当 `XDG_CURRENT_DESKTOP`、`XDG_SESSION_DESKTOP` 或 `DESKTOP_SESSION` 指出已知的平铺合成器——niri、Hyprland、Sway、SwayFX、i3、umbriel、river、bspwm、dwm、awesome、qtile、herbstluftwm、xmonad、spectrwm、stumpwm、LeftWM、dwl、EXWM、newm 或 velox——或存在对应的会话/套接字变量（`NIRI_SOCKET`、`HYPRLAND_INSTANCE_SIGNATURE`、`SWAYSOCK`/`SWAY_SOCKET`、`I3SOCK`、`UMBRIEL_SOCKET`、`RIVER_SOCKET`、`BSPWM_SOCKET` 或 `AWESOME_SOCKET`）时，隐藏标题栏。`DSH_DESKTOP_TITLEBAR=hide` 在 Linux 上即使遇到未识别的合成器也隐藏，`DSH_DESKTOP_TITLEBAR=show` 即使在已识别的合成器上也保留上游标题栏；其他值会警告并回退到 `auto`。同一判断还会折叠欢迎窗口空着的 36px 标题栏行，并跳过它的两个窗口按钮。其他系统与非平铺桌面保留上游标题栏；本补丁不修改任何窗口 `frame` 选项，因此合成器仍自行绘制装饰并负责关闭。

### 窗口毛玻璃

上游只为 macOS 窗口提供半透明、背景模糊的材质（`vibrancy: "sidebar"` 加一个
全透明的 `backgroundColor`），并配上前端在 `html[data-platform=darwin]` 下
清除文档背景的规则，以及 preload 用 `process.platform` 标记文档根。Linux 通过
`desktop-window-glass.mjs` 获得同样的两半，这正是让合成器的模糊得以透出来的
条件：

- 主窗口以 `transparent: true` 加全透明 `backgroundColor` 创建，是紧邻其后的
  darwin 分支在 Linux 上的对应物。Electron 在 Linux 上没有 vibrancy，也没有
  `backgroundMaterial`；而缺少 `transparent` 时它交给合成器的是不透明表面，
  页面再怎么调样式也透不出来。
- bundle 自己 `serveWebDocument()` 送出的文档会被注入一段样式表，承载前端为 darwin 发布的那批规则在 Linux 上的对应物；同一注入点还会带上下面要说的淡出脚本。要让背景透出来，得先请这些表面让开：`html` 与 `body` 的背景、frame 元素（换成它自身 `--dsw-alias-bg-base` 的 72% 着色，好让文字在模糊壁纸上依旧清晰）、侧边栏列以及其内层表面消费的 `--dsw-specific-sidebar-fill` 令牌、对话根节点。少清任何一个都足以把模糊盖住，因为一层不透明表面就能挡住其余全部。内容自身的背景保持不变，卡片与面板仍然清晰可读，毛玻璃从界面四周显现。

  上游 0.4 的 AppFrame 又在着色后的 frame 上方增加了三层铺满区域的表面：中间列、底部行与标题栏条带（`.frame::before`）。底部行在任何变体下都保留不透明的 `--dsw-alias-bg-base` 填充；带标题栏的变体还给中间列同样的填充，并用侧栏令牌绘制标题栏条带。原 Linux 规则编写时布局里还没有这几层，于是它们把主区域盖住，只有侧边栏还能看到模糊。本包现在也清空这三处填充：由下方 frame 的半透明着色提供主区域的毛玻璃，而在非平铺会话或 `DSH_DESKTOP_TITLEBAR=show` 保留标题栏时，标题栏条带保持透明。

  上游用实心 `--dsw-alias-bg-base` 填充遮住置顶控件下方滚动的内容：输入框座位
  36px 渐隐到实心、插件页页头的滚动联动 `::before`、插件市场的 sticky 头部、
  展开的「思考」行里 sticky 的展开头。在清空底色的列上，这些填充就变成打断毛玻璃
  的实心条。显然的替代方案——给每个置顶控件加 `backdrop-filter`——在这个窗口里
  不成立：Chromium 只在采样到的背景不透明时才应用 backdrop-filter，而透明的
  Electron 窗口会让页面背景保持全透明，于是滤镜等于空操作，下面的文字依旧清晰。
  这一点是在真实窗口、真实壁纸上量过的：同样的控件只要其下方内容画了不透明
  背景就立刻模糊；而窗口 `backgroundColor` 带透明度、CSS 根元素带透明度、
  `isolation` 隔离，都无法把滤镜找回来。因此这里的处理作用在内容而不是玻璃上，
  分两种形态。

  四个置顶控件都不再填充，而是让内容淡出。注入的脚本在每一帧滚动时量取控件边沿在
  视口中的位置，并把渐变的两端换算成被遮罩元素自身的坐标写回去，于是淡出带始终钉在
  控件边沿，而内容照常滚动。遮罩图覆盖元素整个盒子，没有图片边缘：只有渐变带被淡化，
  带外内容完全不受影响。两个插件页页头各提供 20px 过渡：插件市场遮住自身下沿背后的内容，
  插件页则让刚在紧凑页头高度（0.4 中为 `--plugin-header-compact-height: 52px`）下方
  露出的列表内容前 20px 逐渐显现，所以边界落在实际绘制的页头上，而不是带内边距的整块
  页头盒子。展开的「思考」行则按展开头的下沿、但用更长的 32px
  过渡带——展开头本身只有 24px 高，若过渡带收在头部边沿，就等于把过渡全塞进头部里，
  几乎看不出来。输入框座位遮的是正文的消息列（它与座位是兄弟节点），边界就是座位顶边：
  正文在输入框上方 36px 内渐隐、在输入框下方完全隐藏，这与上游那套实心渐变的职责一致。
  这条边界跟着输入框高度而不是滚动走，因此脚本另用 ResizeObserver 在输入卡片长高时
  重新量取。整个过程不移动任何节点，各组件自己的滚动联动布局照常工作。
  `prefers-reduced-transparency: reduce` 下遮罩撤掉、控件恢复上游实色填充，页头文字
  不会压在滚动内容上。

  这些规则全靠特异度生效，全程没有一处 `!important`，并避开构建产生的哈希类名：
  写死哈希经不起上游升级。运行中的窗口上，仍然完全不透明的像素只出现在内容卡片
  与输入卡片自身。`prefers-reduced-transparency: reduce` 会把 frame 与座位恢复为不透明，与上游自带的回退一致。

前端 dist 中的文件一律不改写。它们是上游构建产物、文件名带内容哈希，改它们比
注入更脆；而注入点（外壳自己的文档处理器，上游已经用同一手法往同一个
`<head>` 里注入启动脚本）无论前端从哪里加载都会被走到。注入的是样式表加一小段
淡出脚本（作用于两个插件页页头），两者在构造上都对其他页面无效：
脚本以 `data-platform=linux` 为前提，样式规则也以同一选择器起头；只有应用窗口的
preload 会调用 `markDocumentPlatform()`，因此 `dsh-app://shell/*` 提供的渲染页
（欢迎页、更新对话框、强制更新页）永不命中，继续保留各自的不透明背景。

模糊本身由合成器负责，因此需要在合成器侧有一条窗口规则，且 niri 默认不开
`blur`，必须有规则显式打开。是否还需要做什么，取决于**会话实际加载的**那份配置：
只要其中已有针对所有窗口（或针对本应用 app id）开启该效果的规则即可，这种情况下
本包无需任何额外配置。

动手改之前，先确认运行中的会话到底读的是哪个文件。niri 从环境变量 `NIRI_CONFIG`
取值，它不一定是 `~/.config/niri/config.kdl`：

```console
$ tr '\0' '\n' < /proc/$(pgrep -x niri)/environ | grep NIRI_CONFIG
NIRI_CONFIG=/home/user/.config/niri-some-flavour/config.kdl
```

若该文件（或它 include 进来的文件）已有带 `blur true` 且**不带 `match`**（即匹配
所有窗口）的 `background-effect` 块，窗口就已经是毛玻璃，无需再配置。否则向该文件
添加下面这条规则；本包针对 [niri](https://github.com/YaLTeR/niri) 26.04 及更新版本
编写（即它的 `ext-background-effect` 支持与 `background-effect` 窗口规则）：

```kdl
window-rule {
    match app-id=r#"^deepseek-harness$"#
    background-effect {
        blur true
    }
}
```

其中的 app id 就是 Electron 从上游应用清单推导出的那个，也正是
`desktop-identity.mjs` 所校验、安装的 `.desktop` 条目里 `StartupWMClass` 所携带
的值（见下节「桌面身份」）。若合成器没有该规则，窗口就只是透明：壁纸未经模糊
直接透过页面底色，其上的文字可能损失对比度。要彻底关掉该效果，去掉规则即可，
或者构建时跳过第 2b 步。

上游 0.4 已以 `frame: false` 创建 Linux 主窗口，因此本包不添加 frame 选项，也不自备拖拽区域。在平铺合成器上，上面的标题栏补丁会移除客户端唯一自绘的标题栏；niri 仍通过 `prefer-no-csd`、`clip-to-geometry` 与 `draw-border-with-background false` 在服务端绘制圆角、边框与焦点环。在非平铺会话或 `DSH_DESKTOP_TITLEBAR=show` 下保留标题栏时，上游的 40px 条带仍是拖拽区，毛玻璃补丁只清空它绘制的背景。

### 菜单本地化

外壳自带 `en` 与 `zh` 两套消息表，并把多数菜单项建在 `currentDesktopLocale().messages` 之上。上游 0.4 已自行给 Linux 的应用菜单退出项本地化并注册 `Ctrl+Q`；`desktop-menu-locale.mjs` 负责剩余两处，且补丁中不写死任何中文字符串：

- **编辑菜单。** 非 macOS 平台使用 `{ role: "editMenu" }`，Linux 上 Electron 无论系统语言都用英文渲染 role 标签。补丁为 Linux 逐条列出菜单项，保留 role 并只从消息表取 `label`；保留 role 保留行为与默认快捷键，只改变文字。
- **右键菜单。** 上下文菜单模板把 `role` 映射成 `messages[item.role]`，原本只在 `win32` 启用。现在条件覆盖所有非 macOS 平台，Linux 上的复制、粘贴、全选也随之跟随外壳语言。

英文会话解析到 `en` 表，因此显示 `Edit`、`Undo`、`Copy` 与上游的 `Quit DeepSeek Harness`，不存在显示中文的可能。标签在构建模板的函数内部读取，`platformMenus()` 每次调用都会重建模板，`refreshApplicationMenu()` 在启动、已存语言偏好加载完成以及收到 `localeChanged` IPC 时运行，所以切换语言会重新贴标签。macOS 不改动：原生菜单由 AppKit 自己本地化，补丁只动非 macOS 分支。

### 桌面身份

任务栏靠**名字**把窗口和它的图标对上，而这个名字有四种写法必须一致：Wayland 的 `app_id`、X11 的 `WM_CLASS`、`.desktop` 文件名以及该条目里的 `StartupWMClass`。前两者不由本包决定——Electron 从应用清单推导（`packageJson.desktopName`，没有则把 `app.name` 转成短横线小写 slug）。

DSH 在该清单中设置了 `"desktopName": "deepseek-harness.desktop"`，因此 Electron 将 Wayland `app_id` 和 X11 `WM_CLASS` 设为 `deepseek-harness`。安装的 `.desktop` 条目名为 `deepseek-harness.desktop`，`StartupWMClass` 与图标也都使用 `deepseek-harness`。

`desktop-identity.mjs` 会在构建期用 Electron 自身的算法从随包的应用清单重新推导该 id，并比对文件名、`StartupWMClass` 与 `Icon=`；上游若改变桌面身份，构建会直接失败并同时列出两侧的值，而不是让每个窗口静默失配。

图标也按同一身份安装，既包含窗口与托盘使用的位图，也包含上游提供的矢量原件。

## 目录结构

```plaintext
deepseek-harness                            Electron 可执行文件
resources/app/                              app.getAppPath()
resources/app/dsh/                          内置 dsh 运行时
resources/app/dsh/desktop-runtime.json      运行时描述符
resources/runtime/office-skills/            启动必需的 skill 资源
resources/runtime/bin/node                  skill-office 用的独立 Node
resources/runtime/primary-runtime/          解释器与 Python 库
resources/runtime/primary-runtime/dependencies/pnpm/
                                            pnpm CLI
resources/icon.png                          窗口/任务栏图标
```

`desktop.nix` 记录了该结构的六个关键点，每一点都针对未修改的上游应用做过实测。
简要来说：Electron 可执行文件不能命名为 `electron`（该名称会让 Electron 报告
`app.isPackaged === false`）；运行时必须位于 `resources/app/dsh` 而非
`resources/dsh`；描述符会被应用校验；启动时需要 `CHROME_DEVEL_SANDBOX`，且
`LD_LIBRARY_PATH` 必须带上 libstdc++；sharp 的原生插件需要动态链接的 libvips，
本包按插件指定的名字替换了一份——预编译的那份静态内嵌了自己的 glib，会让 Host
发生段错误；pnpm 必须位于 primary-runtime 负载**内部**，因为三个读取方都按绝对
路径解析它，且都不做查找。

## 版本靠推导，而非复述

桌面包为 sharp 固定 libvips 8.18.7，不受使用者的 nixpkgs 版本影响；构建时会
检查它与插件的版本系列是否一致。应用的 `version` 与 `pnpmVersion` 来自
[`../git/hashes.json`](../git/hashes.json)，
另外两项发布信息则**从本次构建装配出的目录树中读出**：

- `release.nodeVersion`——内置 Electron 报告的 `process.versions.node`。
- `release.hostProtocolVersion`——上游
  `apps/desktop/src/host-protocol.ts` 声明的生活周期协议代次。

这两项之所以重要，是因为实际随包发布的读取器（`readDesktopRuntime`，内联进
`lib/main.js`）只做类型检查，**不与任何值比对**。陈旧的值会被静默接受，因此
构建阶段拒绝猜测。

构建期会做十项检查，而不是留到用户的启动阶段才发现问题（检查脚本位于
[`scripts/`](scripts/)）：

- `desktop-coverage.mjs` 校验打包后外壳里的每一个裸导入都能在
  `resources/app/node_modules` 中解析，并校验上游
  `apps/desktop-host/package.json` 中的每个依赖都已链接进内置运行时。
  上游新增而本包遗漏的依赖，如今会在构建期点名报错，而不是等到启动时报
  `ERR_MODULE_NOT_FOUND`。
- `desktop-shell-patch.mjs` 只接受与锚点完全一致的替换，并对改写后的 bundle
  做语法检查；上游升级若挪动了被打补丁的代码，构建会点名是哪一处补丁失败。
- `desktop-window-glass.mjs` 让两处窗口毛玻璃补丁遵守同一套纪律：锚点不再恰好
  出现一次就点名失败，改写后的 bundle 会再被语法检查一次。
- `desktop-menu-locale.mjs` 对两处菜单本地化补丁做同样的检查。这里的锚点校验
  同时也是「英文用户不会看到中文」的保障：标签只从外壳自带的消息表里读取，
  所以锚点一旦挪位就是构建失败，而不会留下一句话写死的字符串。
- `desktop-titlebar.mjs` 对工作区与欢迎页两个 preload 做同样的检查：每个锚点
  必须只出现一次，判断逻辑只可能在 Linux 上隐藏标题栏，改写后的两个 preload
  还会再次做语法检查。
- `desktop-identity.mjs` 从随包的应用清单重新推导桌面 id，条目文件名、
  `StartupWMClass` 或图标与之不符就拒绝该产物，Wayland 窗口不会无声地失去图标。
- `desktop-inspector-worker.mjs` 从随包的运行时中读出实验性 Inspector 的 Worker
  创建点，要求它带上 `--expose-internals`，然后用这个 `execArgv` 在当前构建的
  Electron 里真拉起一个 Worker。该 Worker 的首个导入会经预编译的
  `node-addon-require-builtin` 抵达 Node 的内部模块加载器，而这个二进制的
  Electron 运行时指纹是 nixpkgs 的 Electron 永不具备的——所以这里一旦回归，
  表现就是开发者模式下插件激活失败，构建期之外没有任何地方会发现。
- `desktop-runtime-pnpm.mjs` 从两个随包 bundle 中读出 pnpm 入口路径，把 Host 的
  supportDir 钉在外壳自己的 Node 启动器目录上，并关联到 primary-runtime 负载根，
  再用打包好的 launcher 真正执行该入口。pnpm 只在安装、更新或卸载插件时才被触达，
  因此这条路径一旦被挪动，表现就是点名插件的 `MODULE_NOT_FOUND`。
- 通知探针以内置二进制自身的搜索路径 dlopen `libnotify`（即 Electron 通知
  后端使用的解析方式），通知栈被静默禁用会让构建失败。
- primary-runtime 清单中的 `node` 字段会与实际链接的二进制比对。

正因如此，升级上游版本使用 `package/nix/git/update.sh`；本包没有单独的上游源码 pin，其模块清单会在构建时针对新的上游目录树被校验。该脚本同时会同步本文件顶部那行 `当前版本：`。CUA 后端 pin 独立记录在 `package/nix/desktop/package.nix`，并在 `package/common/version.json` 中保存对应的 `cuaRev` 与 `cuaSha256`；两者需随后端检出一起更新。

本包中有一些版本号是**记录下来的证据**而非 pin，更新脚本故意不碰它们：

- 每个补丁最后一次人工核对时所在的 bundle 版本，位于 `desktop-shell-patch.mjs`、`desktop-window-glass.mjs`、`desktop-menu-locale.mjs` 与 `desktop-titlebar.mjs` 的文件头（当前均为 `0.4.1-alpha.1`）。它们是**证据**而非 pin：锚点是否仍然有效，由构建针对每一棵新目录树重新检查，所以记录的数字说明补丁最后一次针对哪个 bundle 复核。自动改写它等于声称做过一次并未发生的复核。
- `desktop.nix` 第 5 条注释里的 Electron、Node 与 libvips 版本。sharp 的崩溃是在
  那几个确切构建上测出来的；正是这些数字让这段注释可以被核对，而版本升级不会
  改变其中任何一项测量结果。

需要改动时请手动修改，并且只在真的重新核对过锚点、或在新版本上重跑过 sharp
探针之后。

## 用法

参见[从本地仓库构建](../README_zh_CN.md#从本地仓库构建)、[NixOS 与 Home Manager](../README_zh_CN.md#nixos-与-home-manager) 和[缓存配置](../README_zh_CN.md#可选的二进制缓存)。

## 说明与限制

- **Linux x86_64 与 aarch64。** 两种架构使用同一套装配流程；`sharpLibvips`
  按宿主 CPU 选择 sharp 的原生插件。发行版包的 CI 会构建并打包 arm64 payload，
  独立的 `.github/workflows/nix.yml` 工作流会在原生 x64 与 arm64 runner 上
  构建全部 Nix 包，包括桌面包及其构建期探针。
- **闭包体积。** 产物自身约 384 MB（其中 Electron 二进制约 258 MB）。运行时它会复用
  `deepseek-harness-git` 的 store 目录树来承载内置 dsh 负载，因此两个包共享同一份
  应用，而非各自复制。
- **自动更新不生效。** 上游桌面构建包含 `electron-updater`，但由 Nix 管理的安装
  永远不会被它更新——升级一律走 `nix`。该 updater 存在仅因为应用会无条件导入它。
- **与 DeepSeek 无隶属关系。** 这是下游的重新打包。
