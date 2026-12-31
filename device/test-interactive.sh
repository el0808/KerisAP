#!/bin/sh
set -eu
dir=$(cd "$(dirname "$0")" && pwd)
target="${CARGO_TARGET_DIR:-"$dir/target"}/interactive"
cargo build --manifest-path "$dir/Cargo.toml" --locked --features interactive --target-dir "$target"
python3 "$dir/tests/apply.py" "$target/debug/keris-probe" "$@"
if [ "$#" -eq 0 ]; then
    for suite in receivers_apply session inspection; do
        python3 -B "$dir/tests/$suite.py" "$target/debug/keris-probe"
    done
fi
