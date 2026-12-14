#!/usr/bin/env node
// Teach the pinned upstream Desktop packaging scripts the linux-arm64 target.
//
// Upstream ships linux-x64 only: its primary-runtime lock already carries every
// linux-arm64 asset (Node, Python and the arm64 wheels) and native/system
// already publishes arm64 packages, but the desktop scripts still restrict the
// target name, the build host and one asar-unpack glob to x64. This project
// builds both Linux architectures from the same pinned source, so the target
// tables are widened here. The arm64 runtime also gets sharp's WebAssembly
// backend: the Electron-safe native sharp fork upstream uses on linux-x64 has
// no arm64 build, and the stock native backend crashes under Electron's GLib.
// The patch is idempotent and fails when an anchor moves, like the other
// upstream patches of this repository.
//
// Usage: package/common/linux-target-patch.mjs <upstream-source-dir>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const source = process.argv[2]
if (source === undefined) {
  console.error('linux-target-patch: usage: linux-target-patch.mjs <upstream-source-dir>')
  process.exit(1)
}

const patches = [
  {
    file: 'apps/desktop/scripts/desktop-build-paths.mjs',
    edits: [
      {
        label: 'supported target set',
        from: "const SUPPORTED_TARGETS = new Set(['mac-arm64', 'mac-x64', 'win-x64', 'linux-x64'])",
        to: "const SUPPORTED_TARGETS = new Set(['mac-arm64', 'mac-x64', 'win-x64', 'linux-x64', 'linux-arm64'])",
      },
      {
        label: 'linux-arm64 target platform',
        from: "    'linux-x64': { platform: 'linux', arch: 'x64' },\n    'mac-arm64': { platform: 'darwin', arch: 'arm64' },",
        to: "    'linux-x64': { platform: 'linux', arch: 'x64' },\n    'linux-arm64': { platform: 'linux', arch: 'arm64' },\n    'mac-arm64': { platform: 'darwin', arch: 'arm64' },",
      },
      {
        label: 'unpacked linux output directory',
        from: "  if (target === 'win-x64' || target === 'linux-x64') {",
        to: "  if (target === 'win-x64' || target.startsWith('linux-')) {",
      },
      {
        label: 'linux-arm64 unpacked output directory name',
        from: "    const root = join(artifacts, windows ? 'win-unpacked' : 'linux-unpacked')",
        to: "    const root = join(artifacts, windows ? 'win-unpacked' : target === 'linux-arm64' ? 'linux-arm64-unpacked' : 'linux-unpacked')",
      },
    ],
  },
  {
    file: 'apps/desktop/scripts/package-target.ts',
    edits: [
      {
        label: 'linux-arm64 package target record',
        from: "const TARGETS: Record<DesktopBuildTarget, DesktopPackageTarget> = {",
        to: "const TARGETS: Record<DesktopBuildTarget, DesktopPackageTarget> & { readonly 'linux-arm64': DesktopPackageTarget } = {",
      },
      {
        label: 'linux-arm64 package target',
        from: "  'linux-x64': { name: 'linux-x64', platform: 'linux', arch: 'x64', builderPlatform: '--linux', builderArch: '--x64' },\n",
        to: "  'linux-x64': { name: 'linux-x64', platform: 'linux', arch: 'x64', builderPlatform: '--linux', builderArch: '--x64' },\n  'linux-arm64': { name: 'linux-arm64' as unknown as DesktopBuildTarget, platform: 'linux', arch: 'arm64', builderPlatform: '--linux', builderArch: '--arm64' },\n",
      },
      {
        label: 'linux host architecture check',
        from: "  if (target.platform === 'linux' && (hostPlatform !== 'linux' || hostArch !== 'x64')) {\n    throw new Error('desktop package: linux-x64 requires a Linux x64 build host')\n  }",
        to: "  if (target.platform === 'linux' && (hostPlatform !== 'linux' || hostArch !== target.arch)) {\n    throw new Error(`desktop package: ${name} requires a Linux ${target.arch} build host`)\n  }",
      },
      {
        label: 'linux local build version restriction',
        from: "  if (invocation.target.name === 'linux-x64') throw new Error('desktop package: Linux local builds require an explicit build version for version overrides')",
        to: "  if (invocation.target.platform === 'linux') throw new Error('desktop package: Linux local builds require an explicit build version for version overrides')",
      },
    ],
  },
  {
    file: 'apps/desktop/package.json',
    edits: [
      {
        label: 'linux-arm64 local package script',
        from: '    "package:linux:x64:local": "tsx scripts/package-target.ts linux-x64 --unsigned",\n',
        to: '    "package:linux:x64:local": "tsx scripts/package-target.ts linux-x64 --unsigned",\n    "package:linux:arm64:local": "tsx scripts/package-target.ts linux-arm64 --unsigned",\n',
      },
    ],
  },
  {
    file: 'apps/desktop/scripts/electron-builder-config.mjs',
    edits: [
      {
        label: 'landlock launcher unpack glob',
        from: "  const unpack = [`${receiverBase}.json`, '**/*.{node,dylib,dll,so,exe}', '**/*.so.*', '**/spawn-helper', '**/@deepseek-ai/node-addon-system-linux-x64/bin/landlock-run', '**/@vscode/ripgrep-*/bin/rg',",
        to: "  const unpack = [`${receiverBase}.json`, '**/*.{node,dylib,dll,so,exe}', '**/*.so.*', '**/spawn-helper', `**/@deepseek-ai/node-addon-system-linux-${resolvedArch}/bin/landlock-run`, '**/@vscode/ripgrep-*/bin/rg',",
      },
    ],
  },
  {
    file: 'apps/desktop/scripts/runtime-file-policy.ts',
    edits: [
      {
        label: 'arm64 sharp backend exclusion',
        from: `  if (target.platform === 'linux' && target.arch === 'x64' && ['sharp', '@img/sharp-linux-x64', '@img/sharp-libvips-linux-x64'].includes(name)) {
    return 'replaced by the Linux Electron sharp distribution'
  }
`,
        to: `  if (target.platform === 'linux') {
    if (target.arch === 'x64' && ['sharp', '@img/sharp-linux-x64', '@img/sharp-libvips-linux-x64'].includes(name)) {
      return 'replaced by the Linux Electron sharp distribution'
    }
    if (target.arch === 'arm64' && ['@img/sharp-linux-arm64', '@img/sharp-libvips-linux-arm64'].includes(name)) {
      return 'replaced by the WebAssembly sharp backend'
    }
  }
`,
      },
    ],
  },
  {
    file: 'apps/desktop/scripts/prepare-dsh.ts',
    edits: [
      {
        label: 'arm64 WebAssembly sharp backend',
        from: `      if (targetName === 'linux-x64') {
        await downloadRuntimeNpmPackage({
          name: '@janhapke/sharp-electron', version: '0.35.4-electron.1',
          url: 'https://registry.npmjs.org/@janhapke/sharp-electron/-/sharp-electron-0.35.4-electron.1.tgz',
          integrity: 'sha512-a8G1T2Cs+SND8Be61gJspHNoUXXVQujbfnHr1+a6IxsPgDNSId58LjiL+HMPg0pCxyMY7aC8U/INRWRp7G7RXQ==',
        }, join(DSH_OUTPUT_ROOT, 'node_modules', 'sharp'), BUILD_PATHS.downloads)
      }
`,
        to: `      if (targetName === 'linux-x64') {
        await downloadRuntimeNpmPackage({
          name: '@janhapke/sharp-electron', version: '0.35.4-electron.1',
          url: 'https://registry.npmjs.org/@janhapke/sharp-electron/-/sharp-electron-0.35.4-electron.1.tgz',
          integrity: 'sha512-a8G1T2Cs+SND8Be61gJspHNoUXXVQujbfnHr1+a6IxsPgDNSId58LjiL+HMPg0pCxyMY7aC8U/INRWRp7G7RXQ==',
        }, join(DSH_OUTPUT_ROOT, 'node_modules', 'sharp'), BUILD_PATHS.downloads)
      }
      if (target.platform === 'linux' && target.arch === 'arm64') {
        // The native arm64 backend is excluded by runtime-file-policy.ts, so
        // sharp falls back to this WebAssembly build, which carries no native
        // GLib to collide with Electron's. Versions match sharp in package.json.
        for (const artifact of [
          {
            name: '@img/sharp-wasm32', version: '0.35.5',
            url: 'https://registry.npmjs.org/@img/sharp-wasm32/-/sharp-wasm32-0.35.5.tgz',
            integrity: 'sha512-Ptsga1su4tQx+LLF1ECS9U6nz5kmrXKo6XVbtR48Ke3ZRxxgaWBu7IDtEe1quo8hiupwm6WFqxVlXaSf7IINGQ==',
          },
          {
            name: '@emnapi/runtime', version: '1.11.3',
            url: 'https://registry.npmjs.org/@emnapi/runtime/-/runtime-1.11.3.tgz',
            integrity: 'sha512-Xz4Tpyki7XyrpbUK1jR1AhdAdaXyhhY4lZ3neLodmhpuWfy2PAQN5B46sAiU4liOXGLkHypn/qU+jvfWSCYYLA==',
          },
          {
            name: 'tslib', version: '2.9.1',
            url: 'https://registry.npmjs.org/tslib/-/tslib-2.9.1.tgz',
            integrity: 'sha512-a4Ux9VKuIMHsOS7ENbEq6hK2ZGYIT27Rtl0E4eD9KqwxhKiQeMZE/9xb3IdYwWaSOyIBQLExhQgXDTYoiCxnWA==',
          },
        ]) {
          await downloadRuntimeNpmPackage(artifact, join(DSH_OUTPUT_ROOT, 'node_modules', ...artifact.name.split('/')), BUILD_PATHS.downloads)
        }
      }
`,
      },
    ],
  },
]

for (const { file, edits } of patches) {
  const path = join(source, file)
  let text = readFileSync(path, 'utf8')
  for (const edit of edits) {
    if (text.includes(edit.to)) continue
    if (!text.includes(edit.from)) {
      console.error(`linux-target-patch: ${file}: anchor for ${edit.label} not found; upstream changed`)
      process.exit(1)
    }
    const occurrences = text.split(edit.from).length - 1
    if (occurrences === 0 || (edit.all !== true && occurrences !== 1)) {
      console.error(`linux-target-patch: ${file}: anchor for ${edit.label} matched ${occurrences} times`)
      process.exit(1)
    }
    text = edit.all === true ? text.split(edit.from).join(edit.to) : text.replace(edit.from, edit.to)
  }
  writeFileSync(path, text)
  console.log(`linux-target-patch: ${file} accepts linux-arm64`)
}
