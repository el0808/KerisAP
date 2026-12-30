#!/bin/sh
# Usage: device/build.sh path/to/keris-probe
set -eu
if [ "$#" -ne 1 ]; then
  echo "usage: $0 OUTPUT" >&2
  exit 64
fi
dir=$(cd "$(dirname "$0")" && pwd)
target=${CARGO_TARGET_DIR:-"$dir/target"}
cargo build --manifest-path "$dir/Cargo.toml" --release --locked --target-dir "$target"
mkdir -p "$(dirname "$1")"
install -m 755 "$target/release/keris-probe" "$1"
