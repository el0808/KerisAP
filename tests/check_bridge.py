"""Exercise the packaged Swift → UniFFI → Rust reader with no hardware."""
import json
from pathlib import Path
import subprocess
import sys

if not __debug__:
    raise SystemExit("Validation needs Python assertions. Unset PYTHONOPTIMIZE and omit -O.")

root = Path(__file__).resolve().parents[1]
reader = Path(sys.argv[1]) if len(sys.argv) > 1 else root / ".build/keris-probe"
fixtures = root / "device/tests/fixtures"

def read(name, *args):
    proc = subprocess.run([reader, "--replay", fixtures / name, *args],
                          check=True, capture_output=True, timeout=6)
    return json.loads(proc.stdout)

if not reader.is_file():
    raise SystemExit("Missing Swift/UniFFI diagnostic")
data = read("online.json", "--battery")
assert data["v"] == 1 and data["battery"] == 86 and data["status"] == "online", data
assert data["revision"] >= 1 and data["timestamp"] > 0, data
assert data["replay"] is True
assert read("ambiguous.json")["status"] == "ambiguous"
for args in ([], ["--replay"], ["--replay", "does-not-exist.json"], ["--replay", fixtures / "online.json", "--set"]):
    result = subprocess.run([reader, *args], capture_output=True, timeout=6)
    assert result.returncode == 2 and not result.stdout, result
print("PASS Swift/UniFFI probe, scoped battery, ambiguous and invalid input")
