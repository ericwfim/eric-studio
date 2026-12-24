"""macOS metrics. Do not retain command output or battery identifiers."""
import os
import re
import subprocess

GIB = 1 << 30
GB = 1_000_000_000
EMPTY_MEMORY = dict(memory_used_gib=None, memory_total_gib=None, memory_pct=None,
                    compressed_gib=None, pressure="unknown")
EMPTY_BATTERY = dict(power="unknown", battery_pct=None, minutes_to_full=None,
                     minutes_to_empty=None)
EMPTY_DISK = dict(disk_used_gb=None, disk_free_gb=None, disk_total_gb=None,
                  disk_pct=None)


def read(*args):
    return subprocess.check_output(args, timeout=2, text=True, stderr=subprocess.DEVNULL,
                                   env={"LC_ALL": "C", "PATH": "/usr/bin:/usr/sbin"})


def parse_memory(total, stats, level):
    numbers = [re.search(pattern, stats, re.M) for pattern in (
        r"page size of (\d+) bytes", r"^Pages free:\s+(\d+)",
        r"^Pages occupied by compressor:\s+(\d+)")]
    if not all(numbers):
        raise ValueError
    size, free, compressed = (int(x[1]) for x in numbers)
    used = total - free * size
    if not (size > 0 and total > 0 and compressed * size <= used <= total):
        raise ValueError
    return dict(memory_used_gib=round(used/GIB, 2), memory_total_gib=round(total/GIB, 2),
                memory_pct=round(100*used/total, 1), compressed_gib=round(compressed*size/GIB, 2),
                pressure={"1": "normal", "2": "warning", "4": "critical"}.get(level, "unknown"))


def memory():
    sysctl = "/usr/sbin/sysctl"
    try:
        level = read(sysctl, "-n", "kern.memorystatus_vm_pressure_level").strip()
    except (OSError, subprocess.SubprocessError):
        level = ""
    return parse_memory(int(read(sysctl, "-n", "hw.memsize")), read("/usr/bin/vm_stat"), level)


def parse_battery(raw):
    match = re.search(r"InternalBattery[^\n]*?\s(\d+)%;\s*([^;\n]+);([^\n]*)", raw)
    if not match or int(match[1]) > 100 or "present: false" in match[3]:
        raise ValueError
    mode = {"discharging": "battery", "charging": "charging", "charged": "full",
            "finishing charge": "charging", "not charging": "paused",
            "ac attached": "paused"}.get(match[2].strip().lower(), "unknown")
    if mode == "paused" and "AC Power" not in raw:
        mode = "unknown"
    data = dict(EMPTY_BATTERY, battery_pct=int(match[1]), power=mode)
    eta = re.search(r"\b(\d+):([0-5]\d) remaining", match[3])
    if eta and mode in ("charging", "battery"):
        minutes = int(eta[1])*60 + int(eta[2])
        if minutes > 0:
            data["minutes_to_full" if mode == "charging" else "minutes_to_empty"] = minutes
    return data


def battery():
    return parse_battery(read("/usr/bin/pmset", "-g", "batt"))


def parse_disk(total, free):
    if not (total > 0 and 0 <= free <= total):
        raise ValueError
    used = total - free
    return dict(disk_used_gb=round(used / GB, 2), disk_free_gb=round(free / GB, 2),
                disk_total_gb=round(total / GB, 2), disk_pct=round(100 * used / total, 1))


def disk(path="/System/Volumes/Data"):
    stat = os.statvfs(path if os.path.isdir(path) else "/")
    size = stat.f_frsize or stat.f_bsize
    return parse_disk(stat.f_blocks * size, stat.f_bavail * size)
