# Nix 上的 DeepSeek Harness

> [English](README.md) · 简体中文

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 Nix 打包。这些包应用的 Linux 补丁位于 [`src/`](../../src)；本目录存放 Nix 表达式、被 pin 的清单以及构建期校验脚本。

## 包

| 属性 | 目录 | 构建内容 |
|---|---|---|
| `deepseek-harness` | [`npm/`](npm) | 从官方 npm tarball 装配的 `dsh`，通过被 pin 的 `package-lock.json` 解析依赖 |
| `deepseek-harness-git` | [`git/`](git) | 从上游 `dsh-v*` 标签 tarball 构建的 `dsh`，通过随包维护的 `pnpm-lock.yaml` 解析依赖；桌面包复用它 |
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

## CI

`.github/workflows/nix.yml` 工作流会在原生 x86_64 与 aarch64 runner 上用 `nix build` 构建全部三个包。它沿用发行版工作流的推送过滤规则，并支持手动触发。两个 CLI 包会运行安装检查中的版本探针，桌面包会在构建期间运行锚点、身份与运行时校验。

## 更新

每个包都有 `update.sh`，用于解析新的上游版本并改写自己的 pin：`git/update.sh` 还会同步桌面包 README 顶部的版本行，因为桌面包从 `git/hashes.json` 读取 `version` 与 `pnpmVersion`，而不是自己再写一遍。桌面包中的补丁锚点与测量注释被故意排除在外——它们记录的是人工复核的证据，更新脚本只动 pin。
