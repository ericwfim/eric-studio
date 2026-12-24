"""Interactive process management for the local Mac only."""
import ctypes as ct
import hmac
import os
from pathlib import Path
import secrets
import signal
import struct
import subprocess
import time

from fastapi import HTTPException, Request
from pydantic import BaseModel, StrictBool, StrictInt, StrictStr

API = "/api/eric/processes"
_KEY = secrets.token_bytes(32)
_lib = ct.CDLL("/usr/lib/libproc.dylib")
_ROOTS = ("/Applications/", "/System/Applications/", str(Path.home() / "Applications") + "/",
          "/opt/homebrew/", "/usr/local/")


class Stop(BaseModel):
    pid: StrictInt
    ticket: StrictStr
    force: StrictBool = False


def identity(pid):
    # Darwin PROC_PIDTBSDINFO (sys/proc_info.h), including microsecond start time.
    info = ct.create_string_buffer(136)
    path = ct.create_string_buffer(4096)
    if _lib.proc_pidinfo(pid, 3, 0, info, len(info)) != len(info):
        return None
    if _lib.proc_pidpath(pid, path, len(path)) <= 0:
        return None
    status, _, actual, parent, uid, _, real_uid = struct.unpack_from("7I", info, 4)
    if status == 5 or actual != pid or uid != os.getuid() or real_uid != uid or not uid:
        return None
    return (pid, parent, info.raw[120:136], os.fsdecode(path.value))


def ticket_for(item):
    if not item:
        return None
    pid, parent, started, path = item
    if (pid in (0, 1, os.getpid(), os.getppid()) or parent == os.getpid()
            or not path.startswith(_ROOTS) or "/Eric Studio.app/" in path
            or (path.startswith("/System/") and ".app/Contents/MacOS/" not in path)
            or os.path.basename(path) in ("ParkStudio", "DesktopVideo")):
        return None
    return hmac.digest(_KEY, str(pid).encode() + started + os.fsencode(path), "sha256").hex()


def snapshot():
    raw = subprocess.check_output(
        ["/bin/ps", "-axww", "-o", "pid=,uid=,pcpu=,rss=,comm="],
        env={"LC_ALL": "C"}, timeout=4, text=True, encoding="utf8", errors="replace")
    rows = []
    for line in raw.splitlines():
        fields = line.split(None, 4)
        if len(fields) != 5:
            continue
        try:
            pid, uid = map(int, fields[:2])
            cpu, rss = float(fields[2]), int(fields[3])
        except ValueError:
            continue
        item = identity(pid) if uid == os.getuid() else None
        path = item[-1] if item else fields[4]
        name = os.path.basename(path)
        if ".app/" in path:
            app = os.path.basename(path.split(".app/")[0])
            if not name.lower().startswith(app.lower()):
                name = app + " · " + name
        rows.append(dict(pid=pid, name=name, cpu=cpu, memory=round(rss / 1024, 1),
                         ticket=ticket_for(item)))
    return rows


def stop(target):
    if not 1 < target.pid <= 2147483647:
        raise HTTPException(400, "无效的进程编号")
    def matches():
        ticket = ticket_for(identity(target.pid))
        return ticket and hmac.compare_digest(ticket.encode(), target.ticket.encode())

    if not matches():
        raise HTTPException(409, "进程已变化或受保护，请刷新列表")
    try:
        os.kill(target.pid, signal.SIGKILL if target.force else signal.SIGTERM)
    except ProcessLookupError:
        return True
    except PermissionError:
        raise HTTPException(403, "系统拒绝结束此进程")
    for _ in range(15):
        time.sleep(.1)
        if not matches():
            return True
    return False


def install(app, local, response):
    def check(request):
        local(request)
        headers = request.headers
        if (not request.client or request.client.host != "127.0.0.1"
                or headers.get("x-studio-process") != "1"
                or any(key in headers for key in ("forwarded", "x-forwarded-for", "x-forwarded-host"))
                or (request.method == "POST" and headers.get("origin") != "http://" + headers["host"])):
            raise HTTPException(403, "仅限在本机工作台使用")

    @app.get(API)
    def processes(request: Request):
        check(request)
        return response(snapshot())

    @app.post(API + "/stop")
    def end_process(request: Request, target: Stop):
        check(request)
        return response({"exited": stop(target)})
