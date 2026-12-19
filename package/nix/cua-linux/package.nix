{ lib
, callPackage
, stdenvNoCC
, nodejs_24
, cuaLinuxSrc
, provider
}:
let
  sourceRoot = if builtins.isPath cuaLinuxSrc then cuaLinuxSrc
    else /. + builtins.unsafeDiscardStringContext cuaLinuxSrc;
  source = sourceRoot + "/src/cua-linux";
  manifest = lib.importJSON (source + "/package.json");
  driver = callPackage ./driver.nix { inherit cuaLinuxSrc; };
  typescript = callPackage ./typescript.nix { };
  settingsPatch = ../../../src/cua-linux-settings-patch.mjs;
  modules = [ "index" "guidance" "skill" "linux-bridge" "linux-interface" "native-runtime" ];
  # Peer dependencies are supplied by the shared CUA provider's pnpm tree. Link
  # them into this package as a normal installation would: Node resolves peers
  # from the package's real store path, and the upstream install check also
  # verifies every installed Host peer against the declared version.
  peerDependencies = lib.attrNames manifest.peerDependencies;
in
stdenvNoCC.mkDerivation {
  pname = "dsh-cua-linux";
  inherit (manifest) version;
  dontUnpack = true;
  dontConfigure = true;
  nativeBuildInputs = [ typescript ];
  buildPhase = ''
    runHook preBuild
    mkdir -p node_modules/@deepseek-ai
    cp ${source}/package.json package.json
    cp ${source}/tsconfig.json tsconfig.json
    for file in index.ts guidance.ts skill.ts linux-bridge.ts linux-interface.ts native-runtime.ts node-shims.d.ts; do
      cp ${source}/$file $file
    done
    chmod u+w index.ts native-runtime.ts
    ${lib.getExe nodejs_24} ${settingsPatch} --source .
    ln -s ${provider} node_modules/@deepseek-ai/dsh-cua
    ln -s ${provider}/node_modules/@deepseek-ai/schemastery node_modules/@deepseek-ai/schemastery
    tsc --project tsconfig.json
    for module in ${lib.concatStringsSep " " modules}; do
      test -f "dist/$module.js"
    done
    runHook postBuild
  '';
  installPhase = ''
    runHook preInstall
    mkdir -p "$out/node_modules/@deepseek-ai" "$out/bin" "$out/dist"
    cp ${source}/package.json "$out/package.json"
    cp -r dist/. "$out/dist/"
    cp -r ${source}/locale "$out/locale"
    ln -s ${provider} "$out/node_modules/@deepseek-ai/dsh-cua"
    ln -s ${provider}/node_modules/@deepseek-ai/schemastery "$out/node_modules/@deepseek-ai/schemastery"
    for name in ${lib.concatStringsSep " " peerDependencies}; do
      mkdir -p "$out/node_modules/$(dirname "$name")"
      ln -s "${provider}/node_modules/$name" "$out/node_modules/$name"
      test -f "$out/node_modules/$name/package.json"
    done
    ln -s ${driver}/bin/dsh-cua-atspi "$out/bin/dsh-cua-atspi"
    ln -s ${driver}/bin/dsh-cua-ui "$out/bin/dsh-cua-ui"
    runHook postInstall
  '';
  doInstallCheck = true;
  installCheckPhase = ''
    cp ${sourceRoot + "/tests/test.mjs"} test.mjs
    chmod u+w test.mjs
    ${lib.getExe nodejs_24} ${settingsPatch} --test test.mjs
    ${lib.getExe nodejs_24} --expose-internals test.mjs "$out"
  '';
  meta.platforms = [ "x86_64-linux" "aarch64-linux" ];
}
