#!/bin/sh
set -eu
dir=$(cd "$(dirname "$0")" && pwd)
target=${CARGO_TARGET_DIR:-"$dir/target"}
cargo build --manifest-path "$dir/Cargo.toml" --locked --target-dir "$target"
python3 "$dir/tests/probe.py" "$target/debug/keris-probe" "$@"
