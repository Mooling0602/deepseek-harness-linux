{ lib
, stdenv
, rustPlatform
, makeWrapper
, nodejs_24
, gst_all_1
, pipewire
, grim
, libxkbcommon
, xkeyboard-config
, dbus
, sway
, at-spi2-core
, librsvg
, fontconfig
, sarasa-gothic
, cuaLinuxSrc
}:
let
  # fetchTarball returns a context-carrying string even though it names a
  # stored file tree; lib.fileset only accepts real path values. A local
  # checkout is already a path, so normalize both cases before building
  # filesets.
  sourceRoot = if builtins.isPath cuaLinuxSrc then cuaLinuxSrc
    else /. + builtins.unsafeDiscardStringContext cuaLinuxSrc;
  source = sourceRoot + "/src/cua-linux";
  plugins = with gst_all_1; [ gstreamer gst-plugins-base gst-plugins-good pipewire ];
  contract = lib.fileset.toSource {
    root = sourceRoot + "/tests";
    fileset = lib.fileset.unions [
      (sourceRoot + "/tests/native-contract.mjs")
      (sourceRoot + "/tests/fixtures/offline.json")
    ];
  };
  binPath = lib.makeBinPath [
    (lib.getBin gst_all_1.gstreamer)
    grim
    (lib.getBin libxkbcommon)
    dbus
    sway
    fontconfig
  ];
in
rustPlatform.buildRustPackage rec {
  pname = "dsh-cua-linux-driver";
  version = (builtins.fromTOML (builtins.readFile (source + "/Cargo.toml"))).package.version;
  # Only the Rust package, its declared integration-test files and their
  # fixture modules enter the source. TypeScript, documentation and a local
  # checkout's target directory cannot invalidate the native derivation. UI
  # labels are embedded from native/ui at compile time.
  src = lib.fileset.toSource {
    root = sourceRoot;
    fileset = lib.fileset.unions [
      (sourceRoot + "/src/cua-linux/Cargo.toml")
      (sourceRoot + "/src/cua-linux/Cargo.lock")
      (sourceRoot + "/src/cua-linux/native")
      (sourceRoot + "/tests")
    ];
  };
  cargoRoot = "src/cua-linux";
  buildAndTestSubdir = "src/cua-linux";
  cargoLock.lockFile = source + "/Cargo.lock";
  nativeBuildInputs = [ makeWrapper ];

  # The native driver locates its sibling dsh-cua-ui next to current_exe. Keep
  # both unwrapped executables together and give both public wrappers the same
  # runtime dependencies and environment.
  postInstall = ''
    mkdir -p "$out/libexec/dsh-cua"
    mv "$out/bin/dsh-cua-atspi" "$out/bin/dsh-cua-ui" "$out/libexec/dsh-cua/"
    for program in dsh-cua-atspi dsh-cua-ui; do
      makeWrapper "$out/libexec/dsh-cua/$program" "$out/bin/$program" \
        --prefix PATH : "${binPath}" \
        --set DSH_CUA_ATSPI_DATA "${at-spi2-core}/share" \
        --set DSH_CUA_ATSPI_SERVICES "${at-spi2-core}/share/dbus-1/accessibility-services" \
        --set DSH_CUA_RSVG_CONVERT "${lib.getExe' librsvg "rsvg-convert"}" \
        --set DSH_CUA_XKBCLI "${lib.getExe' libxkbcommon "xkbcli"}" \
        --set XKB_CONFIG_ROOT "${xkeyboard-config}/share/X11/xkb" \
        --set GST_PLUGIN_PATH_1_0 "" \
        --set GST_PLUGIN_PATH "" \
        --set GST_PLUGIN_SYSTEM_PATH_1_0 "${lib.makeSearchPath "lib/gstreamer-1.0" (map lib.getLib plugins)}" \
        --set-default DSH_CUA_PREVIEW_FONT "${sarasa-gothic}/share/fonts/truetype/Sarasa-Regular.ttc"
    done
  '';

  doInstallCheck = stdenv.buildPlatform.canExecute stdenv.hostPlatform;
  installCheckPhase = ''
    runHook preInstallCheck
    ${lib.getExe nodejs_24} ${contract}/native-contract.mjs "$out/bin/dsh-cua-atspi" --pending
    runHook postInstallCheck
  '';

  meta = {
    description = "Rust driver for the DeepSeek Harness Linux CUA backend";
    mainProgram = "dsh-cua-atspi";
    platforms = [ "x86_64-linux" "aarch64-linux" ];
  };
}
