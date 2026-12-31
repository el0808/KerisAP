"""Pure study calculations. CPU time uses ms on a single logical core."""
import math
import statistics


def totals(sample):
    groups = sample["processes"]
    regular = sum(p["footprint"] for role, p in groups.items() if role != "gpu")
    return regular, groups.get("gpu", {}).get("footprint")


def cpu_percent(start, end):
    elapsed = end["seconds"] - start["seconds"]
    if elapsed <= 0:
        raise ValueError("no observation interval")

    def cpu(sample):
        return sum(p["cpu"] + p.get("children", 0)
                   for role, p in sample["processes"].items() if role != "gpu")

    delta = cpu(end) - cpu(start)
    if delta < 0:
        raise ValueError("process cohort changed")
    return 100 * delta / (1000 * elapsed)


def frame_stats(frames):
    if len(frames) < 2:
        return None
    intervals = sorted(b-a for a, b in zip(frames, frames[1:]))
    if intervals[0] < 0 or frames[-1] == frames[0]:
        raise ValueError("unordered frame samples")
    return {"fps": round(1000 * len(intervals) / (frames[-1] - frames[0]), 2),
            "p50ms": statistics.median(intervals),
            "p95ms": intervals[math.ceil(0.95 * len(intervals)) - 1],
            "maxms": intervals[-1], "count": len(frames),
            "missed60": sum(max(0, round(t * 0.06) - 1) for t in intervals)}
