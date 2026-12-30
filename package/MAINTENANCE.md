# Maintaining DeepSeek Harness for Linux

[Distribution builds](README.md#build-from-source) · [Nix builds](nix/README.md#build-from-a-checkout) · [Release conventions](../AGENTS.md#downstream-release-versions)

## Update the upstream sources

1. Update the official client version, revision, source archive checksum, Node.js and pnpm pins in [the distribution manifest](common/version.json). When the client version changes, reset [the downstream version](common/downstream-version.json) to `unreleased` until the first release for that client.
2. Run the [Git updater](nix/git/README.md#update) and the [npm updater](nix/npm/README.md#update) from their respective directories. Review the generated manifests and dependency locks together. The Git updater needs `yq-go` v4 and also updates the version lines in both desktop READMEs. Desktop derives its version and pnpm pin from [the Git manifest](nix/git/hashes.json); it has no separate updater.
3. Keep `cuaRev` and `cuaSha256` in the distribution manifest aligned with the source in [the Nix desktop package](nix/desktop/package.nix). Use the same provider commit but different hashes: the archive digest for the distribution build and the unpacked source hash for Nix. The provider must match the shared CUA version bundled by DSH.
4. Rebuild both packaging paths. Check the [Linux patches](../src/) and [desktop probes](nix/desktop/README.md#versions-are-derived-not-restated) if an anchor moves. Update historical verification notes only after repeating those checks, not as part of a version substitution.

## Test tarball changes

Run `python3 -B package/tarball/test_installer.py -v` from the repository root with GNU tar and zstd available. The [tests](tarball/test_installer.py) package a small native ELF fixture, extract it and exercise the shipped scripts in temporary directories. They do not require root. The [shared installer](tarball/installer.py) treats an absent or mismatched manifest as an ownership conflict. Never migrate an old install by guessing ownership from filenames.

## Test packaging patches

Run `DSH_TEST_TMPDIR=/path/on/a/large/disk node --test package/common/test-build-commit-patch.mjs` from the repository root. The test checks [build-commit-patch.mjs](common/build-commit-patch.mjs), which lets upstream's desktop packaging accept `DSH_DESKTOP_BUILD_COMMIT` from `build-app.sh` because the pinned source archive has no `.git`. DSH 0.4.1-alpha.1 already re-binds its packaged runtime read-only inside the workspace-write Bubblewrap profile, so this repository no longer carries an AppImage mount patch. Test a real AppImage whenever the upstream bwrap or desktop packaging source changes. Store large build and test artifacts outside the repository.

Use exactly one native AppImage in the output directory and run the following checks as a non-root user:

- **Extracted (CI):** `TMPDIR=/tmp APPIMAGE_EXTRACT_AND_RUN=1 ELECTRON_RUN_AS_NODE=1 package/out/*.AppImage "$PWD/package/appimage/test-runtime.mjs" --extracted` checks `dsh --version` and the packaged Bubblewrap argument builder. The workspace-write profile must create a private `/tmp`, rebind the application at its original path read-only, then bind the workspace read-write. No FUSE or sandbox execution is required.
- **FUSE:** Unset `TMPDIR` and `APPIMAGE_EXTRACT_AND_RUN`, then run `ELECTRON_RUN_AS_NODE=1 package/out/*.AppImage "$PWD/package/appimage/test-runtime.mjs"` with FUSE and `bwrap` available. This repeats the argument checks, requires a real FUSE mount and runs the bundled Node and Python inside Bubblewrap, checking the read-only runtime and writable workspace. Neither invocation starts Desktop Host.
- **Desktop Host:** Launch the AppImage normally with a disposable profile and workspace. Run a workspace-write shell command through the Host and check `/proc/self/mountinfo` for a private `/tmp`, the read-only AppImage mount and the writable workspace. Run both binaries under the mounted `resources/runtime/primary-runtime/dependencies` (`node/bin/node` and `python/bin/python3`) by absolute path, write a file from one and read it from the other. Check the file from outside the sandbox. Separately, install the command from Desktop and run `~/.local/bin/dsh --version` to check user registration and the mount wrapper.

Run `bash package/common/test-native-versions.sh` with `dpkg`, `vercmp`, `bsdtar` and `zstd` installed to verify Debian and Arch upgrade order and artifact names using miniature packages.

CUA-enabled distribution builds run `node package/common/test-cua-permissions.mjs` against the patched shared provider. Pass the installed `@deepseek-ai/dsh-cua` directory as the first argument for a non-default output path. The test uses synthetic permission responses with real packaged codecs and the status component. It checks both capture sources independently, older drivers without source details and invalid field types, without requesting desktop access.

Both packaging paths require the Linux plugin to own its volatile capture preference. Run `node src/check-cua-linux-settings.mjs <installed-plugin-dir>` to check the initial policy and a disable/re-enable sequence on one connection. The plugin's own offline installation test runs unchanged. Disabling persistence asks the driver to clear the local record at startup or when the next request observes the change. It does not revoke system permission, close an active stream or cancel a pending request.

## Build workflows

Both build workflows run on pushes to `main` and on manual dispatch. Pushes with a `docs` or `chore` subject (including scoped or breaking forms), `ci(no-build):` or `ci(no-build)!:` skip builds without cancelling earlier runs. Plain `ci:` and `ci(build):` still build. Manual builds ignore the subject filters.

- [Linux packages](../.github/workflows/packages.yml) builds one portable application per architecture on `ubuntu-24.04` and `ubuntu-24.04-arm`. Debian and Fedora containers package the deb and rpm on matching runners. Arch packages use libarchive and zstd directly because the official Arch image is amd64-only. Final artifacts use `<format>-x64` and `<format>-arm64`; `payload-*` archives are intermediate inputs.
- [Nix packages](../.github/workflows/nix.yml) builds all three flake packages natively on both architectures with import from derivation disabled. CLI install checks probe the version. Desktop checks patch anchors, application identity and runtime behavior. Builds can use both the GitHub Actions store cache and the [public binary cache](nix/README.md#optional-binary-cache).

## Cachix publishing

Ordinary builds and manual runs **never publish**. See **Cachix upload estimate** in the Actions summary. The [estimator](../.github/scripts/cachix-size.mjs) anonymously queries `mooling` for missing desktop closure paths and locally compresses those NARs with zstd level 2. The combined estimate counts shared paths only once. It measures potential new uploads, not billed usage or remaining quota. An unavailable estimate is not zero.

Only a validated release push at the tip of this repository's `main` publishes. For Cachix-managed signing, set the repository Actions secret `CACHIX_AUTH_TOKEN` to a per-cache **Read and write** token for `mooling`. The Cachix Action installs the CLI without automatic uploads. Only the explicit publish step receives the token. Never put it in the flake or in user installation instructions.

Each runner checks that the desktop runtime closure includes the Git CLI and excludes the npm CLI. It checks the branch tip before upload and again before pinning. The pins `deepseek-harness-desktop-x86_64-linux` and `deepseek-harness-desktop-aarch64-linux` use `--keep-revisions 1`. Older paths become eligible for [garbage collection](https://docs.cachix.org/garbage-collection); CI does not clear the shared cache.

Missing credentials or a failed publish produce warnings rather than failing the build. Check **Push and pin the desktop closure** on both runners and compare the published pins to the release outputs. A green build alone is not proof of publication.

## Release and repair

1. Choose `<upstream-version>-<build>` (start at `1`, increment for another build of the same client). Keep the embedded client version unchanged. Update the downstream version and add a matching bare-version heading to the [changelog](../CHANGELOG.md). Check the release references in both language versions of the project and Nix guides.
2. Follow the [release commit rules](../AGENTS.md#release-commits-and-tags). The exact `release: v<version>` subject on `main` triggers [Release](../.github/workflows/release.yml), not a changed path or a tag push. Do not create a tag manually. Keep `main` at that commit until publication finishes.
3. Release waits for the other workflows on that SHA. It collects non-expired, successfully uploaded final packages with canonical filenames, even if another job failed. At least one final package is required. The workflow creates or verifies the annotated bare-version tag and publishes the matching changelog section. Check the actual assets for each architecture.
4. If assets are missing, rerun only the failed packaging jobs first. If a full rebuild is necessary, dispatch **Linux packages** at the original release commit. Check that the missing artifacts were uploaded for that SHA. A full rebuild can produce different bytes for packages that were already published.
5. Dispatch **Release** from `main` with the original downstream `version`. For an existing published release, set `artifacts` to the missing CI artifact names, for example `rpm-x64,rpm-arm64`. Use `deb`, `rpm`, `pacman`, `appimage` or `tarball` followed by `-x64` or `-arm64`. Leave the field empty for normal full collection, including recovery when the release does not exist yet.

Repair locates the original release commit on the first-parent history of `main` and never builds packages. Targeted repair ignores unrelated artifacts but checks every unexpired copy of each selected name across all runs for that SHA. If a requested artifact is unavailable or copies disagree, collection stops before publication. Existing metadata and identical assets are preserved; conflicting tags and selected assets are never overwritten.

Run `node --test .github/scripts/test-collect-release-assets.mjs` with `zip` and `unzip` installed to test targeted and full collection against a local mock API.
