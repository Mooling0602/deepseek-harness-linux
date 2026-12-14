#!/usr/bin/env bash
# Architecture of an assembled Desktop payload, read from the ELF header of
# its launcher. Every package format uses it so the package metadata and file
# names always match the binary inside.
#
# Usage: source package/common/arch.sh; arch=$(payload_arch "$app")
# Prints: x64 or arm64
payload_arch() {
  local app=${1:?payload_arch: usage: payload_arch <app-dir>} exe machine
  exe=$app/deepseek-harness
  if [ ! -f "$exe" ]; then
    echo "arch: $app is not a Desktop application tree (no deepseek-harness executable)" >&2
    return 1
  fi
  # ELF e_machine is a little-endian 16-bit value at offset 18. The low byte
  # alone separates the two targets: 0x3e (62, EM_X86_64) and 0xb7 (183,
  # EM_AARCH64).
  machine=$(od -An -tx1 -j18 -N1 "$exe" | tr -d '[:space:]')
  case "$machine" in
    3e) echo x64 ;;
    b7) echo arm64 ;;
    *)
      echo "arch: $exe has unsupported ELF machine 0x$machine" >&2
      return 1
      ;;
  esac
}
