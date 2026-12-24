from pathlib import Path
import subprocess
import sys
import os

import uvicorn
from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles

import board
import metrics
from guard import PORT, local, response

app = FastAPI(openapi_url=None)
board.install(app)

mac_tools = sys.platform == "darwin" and os.getenv("ERIC_MAC_TOOLS") == "1"
if mac_tools:
    import process_manager
    import desktop_video
    process_manager.install(app, local, response)
    desktop_video.install(app, local, response)


@app.get("/api/features")
def features(request: Request):
    local(request)
    return response({"mac": mac_tools, "video": mac_tools and desktop_video.PLAYER.is_file()})



@app.get("/api/metrics")
def snapshot(request: Request):
    local(request)
    data = {}
    try:
        disk = metrics.disk()
        data["存储已用"] = f'{disk["disk_used_gb"]} / {disk["disk_total_gb"]} GB'
    except (AttributeError, OSError, ValueError):
        pass
    if sys.platform == "darwin":
        for label, read, key in [
            ("内存已用", metrics.memory, "memory_pct"),
            ("电池剩余", metrics.battery, "battery_pct"),
        ]:
            try:
                data[label] = f"{read()[key]}%"
            except (OSError, ValueError, subprocess.SubprocessError):
                continue
    return response(data)


app.mount("/", StaticFiles(directory=Path(__file__).parent / "static", html=True))
if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=PORT, proxy_headers=False)
