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
  sharedName = "@deepseek-ai/dsh-cua";
  # The plugin imports the shared CUA package and its other direct dependencies
  # or Host peers. The provider copy is the writable Linux runtime image, whose
  # node_modules link is anchored in the upstream workspace and contains those
  # packages at the versions the provider declares. Link them into this package
  # as a normal installation would, so bare imports resolve from its real store
  # path. The shared CUA package itself is linked once, directly.
  directNames = lib.unique (lib.filter (name: name != sharedName) (
    lib.attrNames (manifest.dependencies or {}) ++ lib.attrNames (manifest.peerDependencies or {})
  ));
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
    cp -r ${source}/src src
    chmod -R u+w src
    ${lib.getExe nodejs_24} ${settingsPatch} --source src
    ln -s ${provider} node_modules/@deepseek-ai/dsh-cua
    for name in ${lib.concatStringsSep " " directNames}; do
      mkdir -p "node_modules/$(dirname "$name")"
      ln -s "${provider}/node_modules/$name" "node_modules/$name"
      test -f "node_modules/$name/package.json"
    done
    tsc --project tsconfig.json
    test -f lib/index.js
    test -f lib/types/index.d.ts
    runHook postBuild
  '';
  installPhase = ''
    runHook preInstall
    mkdir -p "$out/node_modules/@deepseek-ai" "$out/bin"
    cp package.json "$out/package.json"
    cp -r lib "$out/lib"
    cp -r ${source}/locale "$out/locale"
    cp -r src "$out/src"
    ln -s ${provider} "$out/node_modules/@deepseek-ai/dsh-cua"
    for name in ${lib.concatStringsSep " " directNames}; do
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
