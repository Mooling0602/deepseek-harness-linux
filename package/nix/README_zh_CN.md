# Nix 上的 DeepSeek Harness

> [English](README.md) · 简体中文

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 Nix 打包。这些包应用的 Linux 补丁位于 [`src/`](../../src)；本目录存放 Nix 表达式、被 pin 的清单以及构建期校验脚本。

## 包

| 属性 | 目录 | 构建内容 |
|---|---|---|
| `deepseek-harness` | [`npm/`](npm) | 从官方 npm tarball 装配的 `dsh`，通过被 pin 的 `package-lock.json` 解析依赖 |
| `deepseek-harness-git` | [`git/`](git) | 从上游 `dsh-v*` 标签 tarball 构建的 `dsh`，用从上游锁文件提取的 `pnpm-deps.json` 解析依赖；桌面包复用它 |
| `deepseek-harness-desktop` | [`desktop/`](desktop) | 从上游 `apps/desktop` 装配的 Linux Electron 桌面应用（`x86_64-linux` 与 `aarch64-linux`） |

每个目录都有自己的 README 说明设计：构建做了什么、守住了哪条不变量、为什么。若你是为打包好的应用而来，先看 [`desktop`](desktop/README_zh_CN.md)。

## 用法

仓库根目录的 flake 暴露这些包，因此在检出中直接构建：

```console
nix build .#deepseek-harness-desktop
./result/bin/deepseek-harness
```

在其他 flake 中：

```nix
inputs.deepseek-harness-linux.url = "github:Mooling0602/deepseek-harness-linux";
```

然后在 NixOS 配置里使用 `inputs.deepseek-harness-linux.packages.${pkgs.system}.deepseek-harness-desktop`（或 `-git`、或 npm 版）。

`default.nix` 提供同样的属性供非 flake 方式使用（`nix-build ./default.nix -A deepseek-harness-git`），但它要求 `pkgs` 中已有 [importPnpmLock.nix](https://tangled.org/scrumplex.net/importPnpmLock.nix) 的 overlay——flake 会自动接上，`nix-build` 不会。

## 可选的二进制缓存

公开的 `mooling` Cachix 缓存为两种 Linux 架构提供桌面版和 Git 版 CLI 的发布构建，不包含 npm 版 CLI。直接使用本仓库的 flake 时，请仅在信任缓存维护者的前提下接受缓存配置。将它作为其他 flake 的输入时，Nix 不会继承输入的 `nixConfig`。在 NixOS 上，可以先将以下内容加入系统配置并使其生效，再安装软件包：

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

## CI

`.github/workflows/nix.yml` 工作流会在原生 x86_64 与 aarch64 runner 上用 `nix build` 构建全部三个包。它沿用发行版工作流的推送过滤规则，并支持手动触发。两个 CLI 包会运行安装检查中的版本探针，桌面包会在构建期间运行锚点、身份与运行时校验。

所有构建都可同时读取公开缓存和 GitHub Actions 的 Nix Store 缓存。只有推送到本仓库 `main`、通过校验且仍位于分支顶端的 `release: v<version>` 提交才能发布缓存。请将有权写入 `mooling` 的令牌配置为 Actions 密钥 `CACHIX_AUTH_TOKEN`。每个架构的任务都会检查桌面版的运行时闭包包含 Git 版 CLI 且不含 npm 版 CLI，发布时只上传这一闭包。缺少令牌或上传失败时会给出警告，不影响构建结果。

普通提交和手动构建可在 Actions 运行摘要的 **Cachix upload estimate** 中查看预计上传量。CI 匿名查询 `mooling` 中缺失的桌面闭包路径，只在本地用 zstd 级别 2 压缩缺失的 NAR。摘要按架构列出结果，合计时共享的 Store Path 只计一次。这个数值估算的是查询时需要新增的上传量，不是实际计费占用或剩余配额。估算失败不影响构建，也不会按零计算。这些构建不会向 Cachix 上传数据或修改 Pin。

上传成功后，CI 用 `--keep-revisions 1` 更新 `deepseek-harness-desktop-x86_64-linux` 或 `deepseek-harness-desktop-aarch64-linux`。每个 Pin 只保护对应架构最近一次成功固定的闭包。旧路径可由 [Cachix 自动回收](https://docs.cachix.org/garbage-collection)，不会立即删除，CI 也不会清空共享缓存。

## 更新

每个包都有 `update.sh`，用于解析新的上游版本并改写自己的 pin：`git/update.sh` 还会同步桌面包 README 顶部的版本行，因为桌面包从 `git/hashes.json` 读取 `version` 与 `pnpmVersion`，而不是自己再写一遍。桌面包中的补丁锚点与测量注释被故意排除在外——它们记录的是人工复核的证据，更新脚本只动 pin。
