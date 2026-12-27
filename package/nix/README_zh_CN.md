# Nix 上的 DeepSeek Harness

[English](README.md) · 简体中文 · [项目首页](../../README_zh_CN.md) · [发行版软件包](../README_zh_CN.md)

[本仓库的 flake](../../flake.nix) 支持 `x86_64-linux` 和 `aarch64-linux`，不要求使用 NixOS。请在 Nix 中启用 `nix-command` 和 `flakes`。如果只想临时启用，可将 `nix run` 换成 `nix --extra-experimental-features 'nix-command flakes' run`。

## 选择软件包

| Flake 属性与构建说明 | 启动命令 | 用途 |
| --- | --- | --- |
| [`deepseek-harness-desktop`](desktop/README_zh_CN.md) | `deepseek-harness` | Electron 桌面版，包含 Linux 自动电脑操作后端 |
| [`deepseek-harness-git`](git/README_zh_CN.md) | `dsh` | 从固定的上游发布标签构建的 CLI，桌面版也使用它 |
| [`deepseek-harness`](npm/README_zh_CN.md) | `dsh` | 从官方 npm 压缩包构建的 CLI |

本 flake 没有默认包，必须在 `#` 后写**属性名**，而不是启动命令。桌面版在内部使用 Git 版 CLI，不会将 `dsh` 加入 `PATH`。需要时可另装**一种** CLI，两种 CLI 都提供 `bin/dsh`，不建议同时安装。

## 免安装运行

按需选择下面的一条命令。示例使用不带 `v` 前缀的[发布标签](https://github.com/Mooling0602/deepseek-harness-linux/releases)，去掉 `/0.4.0-rc.1-2` 则跟随默认分支。Nix 可以[下载缓存](#可选的二进制缓存)，未命中时会在本地构建。

```sh
nix run github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2#deepseek-harness-desktop
nix run github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2#deepseek-harness-git -- --version
nix run github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2#deepseek-harness -- --version
```

`--` 后面的参数会传给 `dsh`。把 `--version` 换成 `--help` 可以查看可用选项。若想在同一临时环境中连续执行多条命令：

```sh
nix shell github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2#deepseek-harness-git
dsh --help
exit
```

## 安装到个人环境

```sh
nix profile add github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2#deepseek-harness-desktop
nix profile list
deepseek-harness
```

旧版 Nix 使用 `nix profile install`，而非 `nix profile add`。卸载时将 `nix profile remove NAME` 中的 `NAME` 换成 `nix profile list` 显示的条目名称。切换发布标签时，先移除旧条目，再添加新标签对应的包。如果安装时跟随分支，用 `nix profile upgrade NAME` 更新。

## 从本地仓库构建

在仓库根目录中，`.` 表示本地 flake。`nix run` 会直接运行程序，`nix build` 则留下可重复使用的 `result` 符号链接：

```sh
nix run .#deepseek-harness-git -- --version
nix build .#deepseek-harness-desktop
./result/bin/deepseek-harness
```

要构建 CLI，运行 `nix build .#deepseek-harness-git` 或 `nix build .#deepseek-harness`，再执行 `./result/bin/dsh --version`。不用 flake 时，可以给[软件包集合](default.nix)传入 `pkgs`。构建源码版或桌面版需自行加入 [importPnpmLock.nix](https://tangled.org/scrumplex.net/importPnpmLock.nix) 的 overlay。

## NixOS 与 Home Manager

在自己的 flake 中添加以下输入：

```nix
inputs.deepseek-harness-linux.url = "github:Mooling0602/deepseek-harness-linux/0.4.0-rc.1-2";
```

在 `outputs = inputs@{ ... }: ...` 中给 `nixosSystem` 传入 `specialArgs = { inherit inputs; };`。然后在 NixOS 模块中使用：

```nix
{ inputs, pkgs, ... }:
let
  dsh = inputs.deepseek-harness-linux.packages.${pkgs.system};
in {
  environment.systemPackages = [ dsh.deepseek-harness-desktop dsh.deepseek-harness-git ];
}
```

使用 Home Manager 时，通过 `extraSpecialArgs` 传入 `inputs`，并改用 `home.packages`。固定标签的用户升级时需要修改输入 URL 中的标签并重新构建配置。跟随分支的用户则在自己的配置仓库中运行 `nix flake update deepseek-harness-linux` 后重新构建。

## 可选的二进制缓存

公开的 `mooling` Cachix 缓存为两种架构提供桌面版和 Git 版 CLI 的发布构建，不包含 npm 版 CLI。下载无需令牌。每个架构仅最近一次成功固定的版本受保护，旧版本可能被回收。直接使用本仓库的 flake 时，请仅在信任缓存维护者时接受缓存配置。如果 Nix 守护进程忽略了不受信任的缓存地址，请让管理员在系统层配置。其他 flake 不会继承输入的 `nixConfig`。在 NixOS 上，建议**先**应用以下系统配置，再安装软件包：

```nix
nix.settings = {
  extra-substituters = [ "https://mooling.cachix.org" ];
  extra-trusted-public-keys = [
    "mooling.cachix.org-1:9XeEiZWSaN4ngXeefj2BSjXFNSmbKpfrisiUJrf9A6M="
  ];
};
```

**Nix 按 Store Path 匹配缓存，而不是按版本号匹配。** 为提高命中率，建议选用发布标签，并按上例直接使用 `inputs.deepseek-harness-linux.packages.${pkgs.system}`。系统可以继续锁定自己的 `nixpkgs`，这里的 `pkgs.system` 只用于选择架构。请让本仓库的 flake 保留其锁文件指定的 `nixpkgs`。如果设置 `inputs.deepseek-harness-linux.inputs.nixpkgs.follows = "nixpkgs";`，或用系统的 `pkgs` 重新导入打包表达式，依赖和 Store Path 都可能改变，即使 DSH 版本相同也可能需要本地构建。

CI 使用锁定的 `nixos-unstable` 快照，不会在每次构建时追踪频道最新提交。命中缓存可以免去应用本身的构建，但与系统现有路径不同的运行时依赖仍需下载。三个包在求值时都不需要导入派生结果（IFD）。CI 接受 flake 的 `allow-import-from-derivation = false` 配置，若引入求值时读取构建产物的操作，构建就会失败。

## 维护

源码更新、CI 检查、上传量估算和 Cachix 固定策略见[维护指南（英文）](../MAINTENANCE.md)。
