"""Eric Studio's local planner. Shared between the native window and browser."""
from datetime import date, time
from typing import Literal
from pathlib import Path
import sqlite3, uuid, os, json
from contextlib import closing
from fastapi import Request, HTTPException
from pydantic import BaseModel, Field
from typing import Optional
from guard import local, response

DB = Path(os.getenv("ERIC_DATA_DIR", Path.home()/".eric-studio"))/"board.sqlite3"

class Entry(BaseModel):
    id: Optional[uuid.UUID] = None
    kind: Literal["task","event","project","link"]
    title: str = Field(min_length=1,max_length=120)
    group: Literal["开发","工作","日常"]="日常"
    due: Optional[date] = None
    clock: Optional[time] = None
    urgent: bool = False
    done: bool = False
    progress: Optional[int] = Field(None,ge=0,le=100)
    note: str = Field("",max_length=400)
    rev: int = Field(0,ge=0)

def connect():
    DB.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    con=sqlite3.connect(DB)
    os.chmod(DB,0o600)
    con.execute("CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, rev INTEGER, payload TEXT)")
    con.execute("CREATE TABLE IF NOT EXISTS recycle (id TEXT PRIMARY KEY, rev INTEGER, payload TEXT, removed_at TEXT DEFAULT CURRENT_TIMESTAMP)")
    con.execute("CREATE TABLE IF NOT EXISTS layout (id INTEGER PRIMARY KEY, rev INTEGER, payload TEXT)")
    con.execute("CREATE TABLE IF NOT EXISTS project_details (id TEXT PRIMARY KEY, payload TEXT)")
    return con

class Layout(BaseModel):
    rev: int = Field(ge=0)
    order: dict[str,list[str]] = Field(default_factory=dict)
    hidden: list[str] = Field(default_factory=list)
    removed: dict[str,str] = Field(default_factory=dict)
    titles: dict[str,str] = Field(default_factory=dict)

def check_write(request):
    local(request)
    if not request.headers.get("origin") or "application/json" not in request.headers.get("content-type",""):
        raise HTTPException(403)

def install(app):
    @app.get("/api/eric/board")
    def read(request:Request):
        local(request)
        with closing(connect()) as db:
            return response([json.loads(r[0]) for r in db.execute("SELECT payload FROM items ORDER BY rowid DESC")])

    @app.post("/api/eric/board")
    def save(request:Request, item:Entry, remove:bool=False):
        local(request)
        if not request.headers.get("origin") or "application/json" not in request.headers.get("content-type",""):
            raise HTTPException(403)
        item.title=item.title.strip()
        if not item.title or (item.kind=="event" and not item.due):
            raise HTTPException(400)
        if item.kind=="link":
            from urllib.parse import urlsplit
            u=urlsplit(item.note)
            if u.scheme not in ("http","https") or not u.hostname or u.username or u.password:
                raise HTTPException(400)
        with closing(connect()) as db, db:
            old=item.rev
            item.rev+=1
            if remove:
                key=str(item.id)
                db.execute("INSERT INTO recycle(id,rev,payload) SELECT id,rev,payload FROM items WHERE id=? AND rev=?", (key,old))
                cur=db.execute("DELETE FROM items WHERE id=? AND rev=?", (key,old))
            elif item.id:
                cur=db.execute("UPDATE items SET rev=?,payload=? WHERE id=? AND rev=?",
                    (item.rev,item.model_dump_json(),str(item.id),old))
            else:
                item.id=uuid.uuid4()
                cur=db.execute("INSERT INTO items VALUES(?,?,?)",(str(item.id),item.rev,item.model_dump_json()))
            if not cur.rowcount:
                raise HTTPException(409)
        return response({"ok":True})

    @app.get("/api/eric/layout")
    def layout_get(request:Request):
        local(request)
        with closing(connect()) as db:
            row=db.execute("SELECT payload FROM layout WHERE id=1").fetchone()
            return response(json.loads(row[0]) if row else Layout(rev=0).model_dump())

    @app.post("/api/eric/layout")
    def layout_set(request:Request, data:Layout):
        check_write(request)
        with closing(connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row=db.execute("SELECT rev FROM layout WHERE id=1").fetchone()
            if data.rev != (row[0] if row else 0):
                raise HTTPException(409)
            data.rev+=1
            db.execute("INSERT OR REPLACE INTO layout VALUES(1,?,?)",(data.rev,data.model_dump_json()))
            return response(data.model_dump())

    @app.get("/api/eric/recycle")
    def recycle(request:Request):
        local(request)
        with closing(connect()) as db:
            results=[]
            for key,rev,payload in db.execute("SELECT id,rev,payload FROM recycle ORDER BY rowid DESC"):
                old=json.loads(payload)
                results.append(dict(id=key,rev=rev,title=old["title"],kind=old["kind"]))
            return response(results)

    @app.post("/api/eric/recycle/{key}/restore")
    def restore(request:Request,key:uuid.UUID,rev:int):
        check_write(request)
        with closing(connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row=db.execute("SELECT payload FROM recycle WHERE id=? AND rev=?",(str(key),rev)).fetchone()
            if not row:
                raise HTTPException(409)
            item=json.loads(row[0])
            item["rev"]=rev+1
            db.execute("INSERT INTO items VALUES(?,?,?)",(str(key),rev+1,json.dumps(item,ensure_ascii=False)))
            db.execute("DELETE FROM recycle WHERE id=?",(str(key),))
        return response({"ok":True})

    @app.get("/api/eric/projects")
    def project_index(request:Request):
        local(request)
        with closing(connect()) as db:
            result={}
            for key,raw in db.execute("SELECT p.id,p.payload FROM project_details p JOIN items i ON p.id=i.id"):
                data=json.loads(raw)
                counts={}
                for row in data.pop("records"):
                    name=row["section"]
                    counts[name]=counts.get(name,0)+1
                result[key]=dict(data,counts=counts)
            return response(result)

    @app.get("/api/eric/projects/{key}")
    def project_read(request:Request,key:uuid.UUID):
        local(request)
        with closing(connect()) as db:
            return response(project_pair(db,key))

    @app.post("/api/eric/projects/{key}")
    def project_write(request:Request,key:uuid.UUID,data:Project):
        check_write(request)
        with closing(connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            pair=project_pair(db,key)
            if pair['detail']['rev']!=data.rev:
                raise HTTPException(409)
            data.rev+=1
            db.execute("INSERT OR REPLACE INTO project_details VALUES(?,?)",(str(key),data.model_dump_json()))
            return response(data.model_dump(mode='json'))

class Record(BaseModel):
    id: uuid.UUID
    section: Literal['needs','tasks','bugs','log','files']
    title: str = Field(min_length=1,max_length=160)
    detail: str = Field('',max_length=8000)
    owner: str = Field('',max_length=100)
    status: Literal['','待确认','已确认','待开发','进行中','已完成','待处理','修复中','已修复']
    day: Optional[date] = None
    target: str = Field('',max_length=2048)

class Project(BaseModel):
    rev: int = Field(0,ge=0)
    stage: Literal['未设置','规划中','开发中','测试中','已完成','暂停中']='未设置'
    archived: bool=False
    records: list[Record]=Field(default_factory=list)

def project_pair(db,key):
    row=db.execute("SELECT i.payload,p.payload FROM items i LEFT JOIN project_details p ON i.id=p.id WHERE i.id=?",(str(key),)).fetchone()
    if not row or (item:=json.loads(row[0]))['kind']!='project':
        raise HTTPException(404)
    return dict(item=item,detail=json.loads(row[1]) if row[1] else Project().model_dump())
