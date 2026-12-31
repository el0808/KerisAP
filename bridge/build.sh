#!/bin/bash
set -euo pipefail
dest="${1:?Provide output path for keris-probe}"
[[ "$dest" == /* ]] || dest="$PWD/$dest"
[[ $# -le 2 ]] || exit 2
case "${2:-}" in
    "") features=""; define=KERIS_READONLY ;;
    --interactive|--validation)
        features="${2#--}"
        define=KERIS_INTERACTIVE ;;
    *) echo "Unsupported bridge build" >&2; exit 2 ;;
esac
cd "$(dirname "$0")"
export CARGO_TARGET_DIR="$PWD/target"
export MACOSX_DEPLOYMENT_TARGET=13.0
out="$CARGO_TARGET_DIR/bindings"
cargo build --locked --release --lib --features "$features"
mkdir -p "$out" "$(dirname "$dest")"
lib="$CARGO_TARGET_DIR/release/libkeris_bridge.a"
cargo run --quiet --locked --features generator --bin generate -- generate --library "$lib" --language swift --out-dir "$out"
xcrun swiftc -D "$define" -O -parse-as-library -target "$(uname -m)-apple-macosx13.0" \
   -module-cache-path "$CARGO_TARGET_DIR/modules" -I "$out" -Xcc "-fmodule-map-file=$out/keris_bridgeFFI.modulemap" \
   "$out/keris_bridge.swift" Diagnostic.swift "$lib" -framework IOKit -framework CoreFoundation -o "$dest"
