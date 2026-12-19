#!/usr/bin/env bash
# Resolve the official and downstream release identities used by packaging.
# These values only name release artifacts and native package revisions; the
# assembled application payload and its own version metadata are never edited.
#
# Usage:
#   source package/common/release.sh
#   resolve_release_versions "$root"
#   name=$(release_artifact_name x86_64 tar.zst)
resolve_release_versions() {
  local root=${1:?resolve_release_versions: usage: resolve_release_versions <repository-root>}
  local official_file downstream_file downstream prefix
  official_file=$root/package/common/version.json
  downstream_file=$root/package/common/downstream-version.json

  RELEASE_OFFICIAL_VERSION=$(sed -n 's/^  "version": "\([^"]*\)".*$/\1/p' "$official_file")
  if [ -z "$RELEASE_OFFICIAL_VERSION" ]; then
    echo "release: cannot read the official version from package/common/version.json" >&2
    return 1
  fi
  downstream=$(sed -n 's/^  "version": "\([^"]*\)".*$/\1/p' "$downstream_file")
  if [ -z "$downstream" ]; then
    echo "release: cannot read the downstream version from package/common/downstream-version.json" >&2
    return 1
  fi

  if [ "$downstream" = unreleased ]; then
    # Development builds before the first release of a new official version
    # have no downstream build number yet.
    RELEASE_ARTIFACT_VERSION=$RELEASE_OFFICIAL_VERSION
    RELEASE_BUILD_NUMBER=
    return 0
  fi

  prefix="$RELEASE_OFFICIAL_VERSION-"
  case "$downstream" in
    "$prefix"*) ;;
    *)
      echo "release: downstream version $downstream does not start with official version $RELEASE_OFFICIAL_VERSION and a build suffix" >&2
      return 1
      ;;
  esac
  RELEASE_BUILD_NUMBER=${downstream#"$prefix"}
  if ! [[ "$RELEASE_BUILD_NUMBER" =~ ^[1-9][0-9]*$ ]]; then
    echo "release: downstream version $downstream must end with a positive decimal build number without leading zeroes" >&2
    return 1
  fi
  RELEASE_ARTIFACT_VERSION=$downstream
}

release_artifact_name() {
  local arch=${1:?release_artifact_name: usage: release_artifact_name <x86_64|aarch64> <extension>}
  local extension=${2:?release_artifact_name: usage: release_artifact_name <x86_64|aarch64> <extension>}
  printf 'deepseek-harness-%s-linux-%s.%s\n' \
    "${RELEASE_ARTIFACT_VERSION:?call resolve_release_versions first}" "$arch" "$extension"
}
