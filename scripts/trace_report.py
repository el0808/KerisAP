"""Parse only the opt-in, identity-free transport records, never raw HID data."""
from pathlib import Path
import re
import sys

QUERIES = ["battery","profile","settings","dpi_xy","dpi_colors","led_logo"]

def observe(log):
    operations = []
    for line in log.splitlines():
        if not line.startswith("keris-probe "):
            continue
        request = re.fullmatch(r"keris-probe read=(\w+) size=(64|65) allowed=true", line)
        if not request or request[1] not in QUERIES:
            raise SystemExit("Unexpected diagnostic. Review transport before acceptance.")
        operations.append([request[1],int(request[2])])
    if not operations:
        raise SystemExit("Missing transport trace")
    return operations

def verify_sequence(ops, stage=False):
    names = [name for name,_ in ops]
    # Profile-only requests can appear between complete snapshots, not
    # inside a cycle. Do not drop them indiscriminately or mask a missing read.
    if names[:1] != ["battery"]:
        raise SystemExit("Missing menu observation")
    cursor, cycles, samples = 1, 0, 0
    while cursor < len(names):
        if names[cursor:cursor+len(QUERIES)] == QUERIES:
            cycles += 1
            cursor += len(QUERIES)
        elif cycles and names[cursor] == "profile":
            samples += 1
            cursor += 1
        else:
            raise SystemExit(f"Unexpected request at report {cursor+1}")
    # Stage acceptance used to require a manual refresh. Keep old logs valid.
    expected = 4 if stage and not samples else 3
    if cycles != expected:
        raise SystemExit(f"Expected {expected} complete readings, found {cycles}")
    return samples

if __name__ == "__main__":
    ops = observe(Path(sys.argv[1]).read_text())
    samples = verify_sequence(ops, sys.argv[2:] == ["--stage"])
    print(f"PASS {len(ops)} allowed query reports ({samples} independent profile reads). No configuration or save report.")
    for index,(name,size) in enumerate(ops,1):
        print(f"{index:02} {name:12} {size} bytes")
