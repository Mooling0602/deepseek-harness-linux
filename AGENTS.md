# AGENTS.md

Rules for AI coding agents working in this repository. They combine this repository's release conventions with the rules from [oh-my-agents](https://github.com/Mooling0602/oh-my-agents).

## Markdown and plain text

- Do not hard-wrap lines in Markdown documents, GitHub issues, pull requests, discussions or commit messages. Write each paragraph as one complete line and let the renderer wrap it.
- Keep structural newlines intact: headings, list items, table rows, code blocks, block quotes and the blank lines between blocks each remain on their own line. Only remove line breaks that were inserted to soft-wrap a paragraph.
- Use the recommended markdownlint settings: `MD013` disabled and `MD024` limited to sibling headings (`siblings_only: true`).
- Write in English by default. Use another language only for localized user-facing content that requires it.

## Git commits and pushes

- Write commit messages in English and follow [Conventional Commits v1.0.0](https://www.conventionalcommits.org/en/v1.0.0/). Keep them concise: a short subject that tells the maintainer what changed, not documentation and not a restatement of source or documentation details.
- The Linux packages CI skips pushes whose head commit uses `chore`, `docs`, `ci(no-build)` or `ci(no-build)!` (with optional scopes, and a breaking marker where valid for that type); manual dispatch always builds. Do not use `chore` for dependency upgrades, version or toolchain pin changes, or any maintenance that can affect the packaged code or build output. Use `fix` by default for those changes and reserve `chore` for changes that cannot affect the build.
- Keep commit messages to one line. Do not add a body or trailers unless the user explicitly asks for them.
- Unless the user explicitly asks for a different split, inspect all tracked and untracked changes in the current working tree when drafting the commit message and include all of those changes in one commit. Do not split operations across multiple commits by default, and make the proposed message cover every included change so no part is accidentally omitted or left in a broken intermediate state.
- Before every commit, show the user the complete commit message and wait for approval. Approval to make a change is not approval of a commit message.
- Do not push unless the user asks or approves the push. Approval to commit is not approval to push. Prefer leaving the push to the user when they can do it easily; fix everything safely in local commits before anything is pushed.
- A release commit is the one exception to the Conventional Commits type list. Its subject is exactly `release: v<version>`, and it changes only the tracked downstream release version described below.
- Do not create, move, recreate or push release tags by hand. The Release workflow triggered by a release commit owns release tags.

## Downstream release versions

- The official client version is the upstream DeepSeek Harness release this repository packages. It must remain aligned with the official release and the official version metadata, currently recorded under `version` in `package/common/version.json`.
- The downstream release version is `<official-client-version>-<build>`, where `<build>` is a positive decimal integer without leading zeroes. For example, downstream builds for official version `0.3.0-rc.2` are `0.3.0-rc.2-1`, `0.3.0-rc.2-2` and so on.
- The first downstream build for an official client version uses build number `1`. Each later build for the same official client version increments the build number by one. When the official client version changes, the build number starts again at `1`.
- The downstream release version is the release identity used by the release commit, annotated tag, CHANGELOG heading, GitHub Release page title and optionally artifact filenames. It is not a claim that the official client version changed.
- Package metadata and embedded compatibility data must keep reporting the official client version. Never append the downstream build suffix to package version fields, control metadata, manifests, `app` metadata or any other metadata consumed to determine compatibility. Downstream builds only add packaging patches and must remain compatible with the official client version they target.
- Artifact filenames may include the downstream release version or its build suffix to distinguish multiple builds of the same official version.
- Record the downstream release version in `package/common/downstream-version.json`, tracked repository data read by the release workflow. Before the first release the file contains `unreleased`; the first release commit changes it to the first downstream release version. The version must not exist only in a tag, a GitHub Release or a CHANGELOG heading. The release workflow must verify that this tracked version, the release commit subject and the CHANGELOG section agree.

## Release commits and tags

- Cut a release with a dedicated commit on `main` whose subject is exactly `release: v<version>`, where `<version>` is the downstream release version without the leading `v`; for example, a version `0.3.0-rc.2-1` uses the subject `release: v0.3.0-rc.2-1`.
- The release commit changes only the tracked downstream release version. Prepare the CHANGELOG entry in an earlier commit. Do not include feature, fix, documentation or CHANGELOG changes in the release commit.
- Keep release history linear: create the release commit on `main` and do not merge or rebase it after it has been pushed.
- Pushing the release commit triggers the normal CI build for that exact commit. Those CI artifacts are the artifacts the release publishes.
- The release tag name is the bare downstream release version without a leading `v`, for example `0.3.0-rc.2-1`. The tag is an annotated tag pointing at the release commit, and its annotation message is `commit <hash>`, where `<hash>` is the seven-character short hash of the release commit.
- The Release workflow triggered by the release commit creates the tag automatically. Keep the tag creation and verification logic inline as shell commands in the workflow rather than adding a separate helper script for it. Validate the version format, that the checked-out `HEAD` is the release commit, and that any existing local or remote tag is an annotated tag for that same commit.
- A rerun may accept an existing tag only when it is already an annotated tag for the release commit. A tag pointing at another commit, a lightweight tag, or any attempt to retag or move an existing release tag is an error. Push only the new tag ref, then verify that the remote tag exists and resolves to the release commit.

## Release workflow

- Normal releases are triggered automatically with `push` to `main` when the pushed commit subject is exactly `release: v<version>`; an ordinary commit or a tag push does not trigger a release. Keep `workflow_dispatch` as a manual repair fallback, not as the normal release path. The automatic target is that release commit at the tip of `main`, identified by `github.sha`; a manual repair dispatch must revalidate and target the existing release commit instead of releasing from a different `HEAD`.
- The Release workflow lives in `.github/workflows/release.yml`.
- The release workflow is a consumer of existing CI artifacts, never a builder. It must not build, rebuild, repackage or run a second packaging pipeline. When a CI build fails for a transient reason, manual repair may rerun the failed jobs or dispatch the normal `Linux packages` workflow for the same release commit, and then manually dispatch the Release workflow to collect any newly available final packages. The Release workflow itself must never start, rerun or build those packages.
- Pushing the release commit starts its normal CI runs and the automatic Release workflow. The Release workflow must wait for every other workflow run triggered by that commit to finish, excluding itself. It must not require every job or every workflow to have succeeded: individual package builds may fail, and the release still publishes the other packages that succeeded. A manual repair dispatch must likewise wait for the relevant normal CI runs for the same release commit SHA, including repair runs started after the original push, before collecting artifacts.
- Once the relevant CI runs finish, gather the final distribution artifacts successfully produced across x64 and arm64 for the same commit SHA from all successful normal CI runs and job reruns for that release commit. Include each final package (deb, rpm, pacman, AppImage or tarball) whose build and upload succeeded, even when another job in the same workflow run failed; exclude packages whose build failed and do not attach the intermediate `payload-*` archives.
- Only after those CI runs finish and at least one final package artifact is available, create the annotated release tag if it does not already exist and publish the GitHub Release with all successfully produced final packages as assets. If every package build fails and no final package artifact exists, fail without tagging or publishing. On the automatic push path, also fail without tagging or publishing if another commit has landed on `main` while waiting, so a release never publishes a stale target; the manual repair path intentionally targets the existing release commit and is exempt from that main-tip check.
- Create the GitHub Release against the bare-version tag. The Release page display title is `v<version>` with the leading `v`, for example `v0.3.0-rc.2-1`. The Release body is composed from the matching CHANGELOG section as described below.
- Reruns and manual repair dispatches must be additive and idempotent: never overwrite, replace or delete an existing Release or any of its assets, and never upload a duplicate asset name. If the matching annotated tag and Release already exist, keep their metadata and existing assets unchanged and attach only available final package assets that are missing. If nothing is missing, finish successfully as a no-op. Conflicting tag, Release or same-name asset state is an error.

## CHANGELOG.md

- Keep the changelog at the repository root in `CHANGELOG.md`. Version sections are ordered newest first. The release workflow reads only the section for the version being released and never edits older release notes.
- Every release version has an H2 heading containing only the bare downstream release version, with no leading `v`, for example `## 0.3.0-rc.2-1`. A new release must have its CHANGELOG section ready before the release commit; fail the release if the section is missing.
- The file also carries shared H2 sections named `Header` and `Endfix`. Their headings are excluded from release notes. Shared `Header` content becomes the first part of the release note, the version section body becomes the middle, and shared `Endfix` content becomes the last part.
- A version section may override the shared sections with H3 subsections named `Header` or `Endfix`. The override heading is excluded from the notes and replaces the corresponding shared content for that version only. Other H3 headings and their content remain in the version body.
- Convert the `**full_changelog!**` placeholder in the composed notes into a real Full Changelog link. For a released version, compare the previous released version to the current version using `https://github.com/<owner>/<repository>/compare/<previous>...<current>`, with bare tag names. A first release with no earlier entry uses `https://github.com/<owner>/<repository>/compare/<current>`.
- Determine the previous version for that link from the next older version section in `CHANGELOG.md`, not by sorting versions with a semver library. The downstream build suffix is not used for semver precedence, and semver ordering would place a version such as `0.3.0-rc.1-1` after `0.3.0-rc.2`.
- Keep the original changelog editing convention: replace any `hash123` commit-hash placeholder with the seven-character short hash of the commit that made the change before starting a release. Record commit short hashes in entries where useful so readers can find the referenced changes.
