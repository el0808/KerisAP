#!/usr/bin/env python3
"""Summarize a single offline study directory. Never starts a helper or reads HID."""
import argparse
import hashlib
import json
from pathlib import Path
from statistics import mean, median

from study_metrics import cpu_percent, frame_stats, totals


def checked(rows):
    for row in rows:
        if "host" not in row.get("processes", {}):
            raise ValueError("missing host sample at " + row["event"])
        row["bytes"], row["gpuBytes"] = totals(row)
    return rows


def spans(rows, start, end):
    points = [r["event"] for r in rows]
    left, right = points.index(start), points.index(end)
    if left >= right:
        raise ValueError("invalid observation order")
    return checked(rows[left:right + 1])


def mb(value):
    return None if value is None else round(value / 1_000_000, 3)


def memory(rows):
    size = [row["bytes"] for row in rows]
    gpu = [row["gpuBytes"] for row in rows if row["gpuBytes"] is not None]
    return dict(meanMB=mb(mean(size)), peakMB=mb(max(size)), endMB=mb(size[-1]),
                gpuMeanMB=mb(mean(gpu)) if gpu else None, gpuSamples=len(gpu),
                gpuPeakMB=mb(max(gpu)) if gpu else None, gpuEndMB=mb(rows[-1]["gpuBytes"]))


def check_visibility(row):
    if row.get("hidden") is not False or row.get("changes") != 0:
        raise ValueError(row["event"] + ": window visibility changed or was not recorded")


def steady(rows, label, duration):
    samples = spans(rows, label+"-start", label+"-end")
    start, end = samples[0], samples[-1]
    elapsed = end["seconds"] - start["seconds"]
    if elapsed < duration - .2:
        raise ValueError(label + " was too short")
    result = memory(samples)
    result.update(seconds=round(elapsed, 2), samples=len(samples),
                  cpuPercent=round(cpu_percent(start, end), 4),
                  roles=sorted({k for r in samples for k in r["processes"]}))
    if label == "static":
        check_visibility(end)
        if any("web" not in r["processes"] for r in samples):
            raise ValueError("stationary window missing its WebContent process")
        result["draws"] = len(end["frames"])
    return result


def summary(mode, rows, count):
    if mode == "menu":
        return steady(rows, mode, count)
    if mode == "static":
        report = {mode:steady(rows, mode, count)}
        for name in ["power", "firmware", "returned"]:
            phase = spans(rows, name+"-start", name+"-settled")
            check_visibility(phase[-1])
            if not phase[-1].get("frames"):
                raise ValueError(name + " view was not drawn")
            report[name] = memory(phase)
        return report
    if mode == "cold":
        ready = [r for r in rows if r["event"] == "ready"]
        if len(ready) != count:
            raise ValueError("missing cold run")
        checked(ready)
        times = [r["openMillis"] for r in ready]
        return dict(count=len(times), medianMs=round(median(times), 2), maxMs=round(max(times), 2),
                    medianReadyMB=mb(median(r["bytes"] for r in ready)))
    if mode == "animation":
        frames = {}
        for row in rows:
            if "frames" in row:
                check_visibility(row)
                frames[row["event"]] = frame_stats(row["frames"])
        if set(frames) != {"keys", "front", "back", "lighting", "power", "firmware", "return", "pulse"}:
            raise ValueError("incomplete animation sample")
        return frames
    if mode == "cycles":
        closed = checked([r for r in rows if r["event"] == "closed"])
        if [r["count"] for r in closed] != list(range(10, count, 10)) + [count]:
            raise ValueError("missing close sample")
        return [dict(count=r["count"], retainedViews=r["retainedViews"], totalMB=mb(r["bytes"]),
                     gpuMB=mb(r["gpuBytes"]), fds=r["processes"]["host"].get("fds"),
                     processes=sorted(r["processes"])) for r in closed]
    raise ValueError("unknown study mode")


def confirm_build(app, expected):
    files = ("MacOS/KerisAP", "MacOS/keris-probe", "Resources/Web/index.html",
             "Resources/Web/app.js", "Resources/Web/app.css")
    for relative in files:
        path = app / "Contents" / relative
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != expected.get(path.name):
            raise ValueError("packaged file differs from measurements: " + relative)


def load(directory, app=None):
    series = []
    for path in sorted(directory.glob("*.jsonl")):
        with path.open() as f:
            header = json.loads(next(f))
            if header["event"] != "meta" or header["mode"] != path.stem:
                raise ValueError("unexpected study header")
            series.append((header, [json.loads(line) for line in f]))
    if not series:
        raise ValueError("no study data")
    if any(meta["sha256"] != series[0][0]["sha256"] for meta, _ in series):
        raise ValueError("cannot combine different builds")
    if app is not None:
        confirm_build(app, series[0][0]["sha256"])
    return {meta["mode"]:summary(meta["mode"], rows, meta["count"]) for meta, rows in series}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, nargs="?",
                        default=Path(__file__).resolve().parents[1] / ".build/study-release")
    parser.add_argument("--app", type=Path, help="Check bundled executables and UI against the recording")
    args = parser.parse_args()
    try:
        print(json.dumps(load(args.directory, args.app), indent=2))
    except (ValueError, KeyError, StopIteration) as err:
        raise SystemExit("Invalid study: " + str(err))
