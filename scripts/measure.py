#!/usr/bin/env python3
"""Collect anonymized release-mode macOS samples. Always uses one local replay."""
import argparse
import ctypes as c
import hashlib
import json
import os
import pathlib
import queue
import subprocess
import threading
import time

from study_metrics import frame_stats, totals

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = (ROOT / ".build/KerisAP.app/Contents").resolve()
HOST = APP / "MacOS/KerisAP"
STUDY = ROOT / ".build/keris-study"
FIXTURE = ROOT / "device/tests/fixtures/online.json"
ROLES = {"com.apple.WebKit.WebContent": "web", "com.apple.WebKit.Networking": "network",
         "com.apple.WebKit.GPU": "gpu"}
LIB = c.CDLL(None, use_errno=True)
CLOCK = (c.c_uint32 * 2)()
LIB.mach_timebase_info(c.byref(CLOCK))
MS_PER_TICK = CLOCK[0] / CLOCK[1] / 1_000_000


def usage(pid, host=False):
    # Darwin rusage_info_v1, /usr/include/sys/resource.h. No process UUIDs
    # or timestamps are emitted. On Apple silicon a tick is not a nanosecond.
    buf = (c.c_uint64 * 18)()
    if LIB.proc_pid_rusage(pid, 1, c.byref(buf)) != 0:
        return None
    result = {"cpu": round((buf[2] + buf[3]) * MS_PER_TICK, 4), "footprint": buf[9]}
    if host:
        result["children"] = round((buf[12] + buf[13]) * MS_PER_TICK, 4)
        # PROC_PIDLISTFDS returns the bytes written for proc_fdinfo[...].
        fds = (c.c_uint64 * 1024)()
        size = LIB.proc_pidinfo(pid, 1, 0, c.byref(fds), c.sizeof(fds))
        if 0 < size < c.sizeof(fds):
            result["fds"] = size // 8
    return result


def candidates():
    # Match executable names only. Never collect arguments, URLs or titles.
    rows = subprocess.check_output(["/bin/ps", "-axo", "pid=,ppid=,comm="], text=True).splitlines()
    found = {}
    for row in rows:
        fields = row.split(None, 2)
        if len(fields) != 3:
            continue
        name = os.path.basename(fields[2])
        if name in ROLES or name == "keris-probe":
            found[int(fields[0])] = (int(fields[1]), ROLES.get(name, "helper"))
    return found


def responsible(pid):
    try:
        return LIB.responsibility_get_pid_responsible_for_pid(pid)
    except AttributeError:
        return -1


class Scope:
    def __init__(self):
        self.before = set(candidates())
        self.members = {}

    def sample(self, proc, refresh=True):
        host = usage(proc.pid, host=True)
        if not host:
            return {}
        if refresh:
            # Command-line test apps and their XPC services can share a
            # launcher as responsible process. Require a *new* process,
            # a known service name and a matching responsible PID.
            owner = responsible(proc.pid)
            for pid, (parent, role) in candidates().items():
                if pid in self.before:
                    continue
                sender = responsible(pid)
                if parent == proc.pid or (role != "helper" and sender > 1 and sender in (owner, proc.pid)):
                    self.members[pid] = role
        processes = {"host": host}
        for pid, role in list(self.members.items()):
            data = usage(pid)
            if not data:
                del self.members[pid]
                continue
            group = processes.setdefault(role, {"cpu": 0, "footprint": 0, "count": 0})
            group["cpu"] += data["cpu"]
            group["footprint"] += data["footprint"]
            group["count"] += 1
        return {"processes": processes}


def command(mode, length, compare=False):
    if mode == "menu":
        return [str(HOST), "--replay", str(FIXTURE)]
    return [str(STUDY), mode, str(length)] + (["--compare"] if compare else [])


def observe(mode, length, output, attempt=1, compare=False):
    scope = Scope()
    start = time.monotonic()
    proc = subprocess.Popen(command(mode, length, compare), cwd=ROOT, stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, text=True)
    events = queue.Queue()

    def receive():
        for line in proc.stdout:
            events.put(json.loads(line))

    def record(event, data=None, sample=True, refresh=True):
        item = {"event": event, "seconds": round(time.monotonic()-start, 5), "attempt": attempt}
        if data:
            item.update(data)
        if sample:
            item.update(scope.sample(proc, refresh=refresh))
        if "processes" in item:
            item["bytes"], item["gpuBytes"] = totals(item)
        if "frames" in item:
            item["stats"] = frame_stats(item["frames"])
        print(json.dumps(item, separators=(",", ":")), file=output, flush=True)

    try:
        if mode == "menu":
            time.sleep(4)
            if proc.poll() is not None:
                raise RuntimeError("menu app exited while warming up")
            record("menu-start")
            finish = time.monotonic()+length
            while True:
                time.sleep(min(5, max(0, finish-time.monotonic())))
                if proc.poll() is not None:
                    raise RuntimeError("menu app ended prematurely")
                if time.monotonic() >= finish:
                    break
                record("menu-sample")
            record("menu-end")
            return
        threading.Thread(target=receive, daemon=True).start()
        deadline = start + (length*9 if mode == "cycles" else length) + (160 if mode == "static" else 50)
        period = None
        next_sample = deadline
        while time.monotonic() < deadline:
            try:
                data = events.get(timeout=max(.002, min(.25, next_sample-time.monotonic())))
            except queue.Empty:
                if proc.poll() is not None and events.empty():
                    if proc.returncode:
                        raise RuntimeError(f"study exit {proc.returncode}")
                    return
                if period and time.monotonic() >= next_sample:
                    record("sample", refresh=period > 1)
                    next_sample = time.monotonic() + period
                continue
            name = data.pop("event")
            data.pop("time", None)
            if name == "static-start":
                period = 5
            elif name.endswith("-start"):
                period = .2
            elif name.endswith("-rest"):
                period = 3
            elif name.endswith("-settled") or name == "static-end":
                period = None
            next_sample = time.monotonic()+period if period else deadline
            record(name, data, sample=name not in ("menu", "menu-loaded"))
            if name == "view" and data.get("hidden"):
                raise RuntimeError("window is hidden; repeat the foreground study when it is visible")
        raise RuntimeError("study deadline exceeded")
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
        proc.stdout.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    defaults = {"menu": 600, "static": 300, "animation": 1, "cycles": 100, "cold": 10}
    parser.add_argument("mode", choices=defaults)
    parser.add_argument("--count", type=int)
    parser.add_argument("--series", default="release")
    parser.add_argument("--compare", action="store_true", help="Use an isolated .build/study-compare-ui frontend")
    args = parser.parse_args()
    count = args.count or defaults[args.mode]
    if not 1 <= count <= 600 or not args.series.replace("-", "").isalnum():
        parser.error("invalid count or series")
    folder = ROOT / ".build" / ("study-" + args.series)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / (args.mode + ".jsonl")
    if not HOST.is_file() or not FIXTURE.is_file() or not STUDY.is_file():
        parser.error("Run scripts/build.sh --interactive and scripts/build-study.sh first")
    ui = ROOT / ".build/study-compare-ui" if args.compare else APP / "Resources/Web"
    if args.compare and args.mode == "menu":
        parser.error("the menu study does not load the frontend")
    files = [HOST, APP / "MacOS/keris-probe", ui / "app.js", ui / "app.css", ui / "index.html", STUDY, FIXTURE]
    header = {"mode": args.mode, "count": count, "event": "meta", "clock": list(CLOCK),
              "sha256": {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in files}}
    print(f"Collecting {args.mode} replay, {count}, to {path.name}", flush=True)
    with path.open("w") as out:
        print(json.dumps(header), file=out, flush=True)
        if args.mode == "cold":
            for attempt in range(1, count+1):
                observe("cold", 1, out, attempt, args.compare)
        else:
            observe(args.mode, count, out, compare=args.compare)
    print(f"Completed {args.mode}, {len(path.read_text().splitlines())-1} events")


if __name__ == "__main__":
    main()
