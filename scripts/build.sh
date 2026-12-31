#!/bin/bash
# Isolated build. All diagnostics here use file replay, never a real device.
set -euo pipefail
unset PYTHONOPTIMIZE
cd "$(dirname "$0")/.."
root="$PWD"
[[ $# -le 1 ]] || exit 2
case "${1:-}" in
    ""|--interactive) mode=--interactive ;;
    --readonly) mode="" ;;
    *) echo "Usage: scripts/build.sh [--interactive|--readonly]" >&2; exit 2 ;;
esac
mkdir -p .build
out="$(mktemp -d "$root/.build/candidate.XXXXXXXX")"
if [[ ! -d frontend/node_modules ]]; then
  npm --prefix frontend ci --ignore-scripts --no-audit --no-fund
fi
npm --prefix frontend run build
./bridge/build.sh "$out/keris-probe" ${mode:+"$mode"}
python3 tests/check_bridge.py "$out/keris-probe"
python3 tests/stage_stream.py "$out/keris-probe"
python3 device/tests/inspection.py "$out/keris-probe"
if [[ -n "$mode" ]]; then
  python3 tests/trace_contract.py
  python3 tests/evidence_contract.py
  python3 tests/verify_evidence.py
  python3 tests/check_apply_bridge.py "$out/keris-probe"
  python3 device/tests/apply.py "$out/keris-probe"
  python3 device/tests/session.py "$out/keris-probe"
  python3 device/tests/receivers_apply.py "$out/keris-probe"
else
  python3 tests/check_apply_bridge.py "$out/keris-probe" --readonly
fi
python3 scripts/notices.py
./macos/build.sh "$out/KerisAP.app" "$root/frontend/dist" "$out/keris-probe" ${mode:+"$mode"}
python3 tests/verify_package.py "$out/KerisAP.app"
for test in probe buttons receivers; do
  python3 "device/tests/$test.py" "$out/KerisAP.app/Contents/MacOS/keris-probe"
done
ln -sfn "$(basename "$out")/KerisAP.app" "$root/.build/KerisAP.app"
printf 'Built %s\n' "$out/KerisAP.app"
