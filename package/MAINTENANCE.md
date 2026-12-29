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

Run `DSH_TEST_TMPDIR=/path/on/a/large/disk node --test package/appimage/test_mount_patch.mjs package/common/test-build-commit-patch.mjs` from the repository root. The AppImage test checks the idempotent build-time patch in [appimage-mount-patch.mjs](common/appimage-mount-patch.mjs), the generated bwrap arguments and, when `bwrap` is available, read access to an AppImage file after the tmpfs mount. [The AppImage script](appimage/build.sh) writes an `AppRun` that exports `DSH_APPIMAGE_APPDIR`; the patched `workspace-write` profile re-binds that `/tmp` directory read-only after `--tmpfs /tmp`. The build-commit test checks [build-commit-patch.mjs](common/build-commit-patch.mjs), which lets rc.2's desktop packaging accept `DSH_DESKTOP_BUILD_COMMIT` from `build-app.sh` because the pinned source archive has no `.git`. Check both anchors and test a real AppImage whenever the upstream bwrap or desktop packaging source changes. Store large build and test artifacts outside the repository.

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
4. If assets are missing, rerun the failed packaging jobs or dispatch **Linux packages** at the original release commit. Then dispatch **Release** for that version. Repair locates the original release on the first-parent history of `main`; it never rebuilds or publishes from a different commit. Existing metadata and identical assets are preserved. Conflicting tags or same-name assets fail instead of being overwritten.
