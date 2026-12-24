"""Local desktop video. Publish a new session only once its first frame is ready."""
import asyncio
import fcntl
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import unquote

from fastapi import HTTPException, Request

ROOT = Path(os.getenv("ERIC_DATA_DIR", Path.home()/".eric-studio")) / "desktop-video"
PLAYER = Path(__file__).resolve().parent / "DesktopVideo"
LIMIT = 1024 ** 3


def running(folder):
    try:
        with (folder / "lock").open("rb") as handle:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return True
    except FileNotFoundError:
        pass
    return False


def current():
    try:
        return ROOT / (ROOT / "current").read_text()
    except FileNotFoundError:
        return None


def status():
    folder = current()
    if not folder:
        return {"name": "", "state": "off"}
    name = json.loads((folder / "info").read_text())["name"]
    active = running(folder) and not (folder / "stop").exists()
    state = ("paused" if (folder / "pause").exists() else "playing") if active else "off"
    return {"name": name, "state": state}


async def start(request, old):
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(dir=ROOT, prefix="session-"))
    proc = None
    try:
        if request is None:
            video = next(old.glob("video.*"))
            os.link(video, folder / video.name)
            shutil.copyfile(old / "info", folder / "info")
            video = folder / video.name
        else:
            name = Path(unquote(request.headers.get("x-video-name", ""))).name
            suffix = Path(name).suffix.lower()
            if suffix not in (".mp4", ".mov", ".m4v"):
                raise HTTPException(415, "请选择 MP4、MOV 或 M4V 视频。")
            video = folder / ("video" + suffix)
            with video.open("xb") as out:
                async for chunk in request.stream():
                    if out.tell() + len(chunk) > LIMIT:
                        raise HTTPException(413, "请选择不超过 1 GB 的视频。")
                    await asyncio.to_thread(out.write, chunk)
            with video.open("rb") as source:
                if source.read(8)[4:] not in (b"ftyp", b"moov", b"wide", b"mdat", b"free"):
                    raise HTTPException(415, "视频格式无效，请尝试 H.264 MP4。")
            (folder / "info").write_text(json.dumps({"name": name}))
        proc = subprocess.Popen([PLAYER, folder, video], stdin=subprocess.DEVNULL,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                start_new_session=True)
        asyncio.create_task(reap(proc))
        for _ in range(120):
            await asyncio.sleep(.1)
            if proc.poll() is not None:
                raise HTTPException(422, "无法播放这个视频，请尝试 H.264 MP4。")
            if (folder / "ready").exists():
                break
        else:
            raise HTTPException(422, "视频加载超时，请换一个文件。")
        (ROOT / "pending").write_text(folder.name)
        (ROOT / "pending").replace(ROOT / "current")
    except BaseException:
        if proc is not None and proc.poll() is None:
            proc.terminate()
        shutil.rmtree(folder, ignore_errors=True)
        raise
    if old:
        (old / "stop").touch()
        for _ in range(20):
            if not running(old):
                shutil.rmtree(old, ignore_errors=True)
                break
            await asyncio.sleep(.1)


async def reap(proc):
    while proc.poll() is None:
        await asyncio.sleep(3)


def install(app, local, response):
    lock = asyncio.Lock()

    @app.get("/api/eric/desktop-video")
    async def read(request: Request):
        local(request)
        return response(status())

    @app.post("/api/eric/desktop-video/{action}")
    async def control(action: str, request: Request):
        local(request)
        if not request.headers.get("origin") or request.headers.get("x-eric-action") != "desktop-video":
            raise HTTPException(403)
        if lock.locked():
            raise HTTPException(409, "正在切换壁纸，请稍后再试。")
        async with lock:
            old = current()
            try:
                if action == "upload":
                    await start(request, old)
                elif not old:
                    raise HTTPException(404, "请先选择视频。")
                elif action == "stop":
                    (old / "stop").touch()
                elif action == "resume":
                    if status()["state"] == "off":
                        await start(None, old)
                    else:
                        (old / "pause").unlink(missing_ok=True)
                elif action == "pause" and running(old):
                    (old / "pause").touch()
                else:
                    raise HTTPException(400, "请重新打开动态壁纸面板。")
            except OSError:
                raise HTTPException(500, "无法保存或启动壁纸，请检查本机存储和播放器。") from None
            return response(status())
