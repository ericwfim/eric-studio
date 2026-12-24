from fastapi import HTTPException
from fastapi.responses import JSONResponse

PORT = 8793


def local(request):
    headers = request.headers
    host = headers.get("host")
    if (headers.getlist("host") != [f"127.0.0.1:{PORT}"]
            or headers.getlist("origin") not in ([], ["http://" + host])
            or headers.get("sec-fetch-site", "none") not in ("none", "same-origin")):
        raise HTTPException(403)


def response(data):
    return JSONResponse(data, headers={"Cache-Control": "no-store"})
