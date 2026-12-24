import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from starlette.requests import Request

import board
from app import app

HOST = b"127.0.0.1:8793"


def request(origin=b"http://" + HOST):
    return Request({"type": "http", "method": "POST", "headers": [
        (b"host", HOST), (b"origin", origin), (b"content-type", b"application/json")]})


class Planner(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        db = patch.object(board, "DB", Path(temp.name) / "test.sqlite3")
        db.start()
        self.addCleanup(db.stop)
        self.api = {route.name: route.endpoint for route in app.routes if hasattr(route, "endpoint")}
        self.req = request()

    def test_restore_and_conflict(self):
        self.api["save"](self.req, board.Entry(kind="task", title="草稿"))
        item = board.Entry.model_validate_json(self.api["read"](self.req).body[1:-1])
        old = item.model_copy()
        self.api["save"](self.req, item, True)
        self.assertEqual(self.api["read"](self.req).body, b"[]")
        self.api["restore"](self.req, old.id, old.rev)
        with self.assertRaises(HTTPException) as err:
            self.api["save"](self.req, old)
        self.assertEqual(err.exception.status_code, 409)

    def test_origin(self):
        with self.assertRaises(HTTPException) as err:
            self.api["read"](request(b"https://example.org"))
        self.assertEqual(err.exception.status_code, 403)

    def test_layout_conflict(self):
        self.api["layout_set"](self.req, board.Layout(rev=0, hidden=["mac"]))
        with self.assertRaises(HTTPException) as err:
            self.api["layout_set"](self.req, board.Layout(rev=0))
        self.assertEqual(err.exception.status_code, 409)

    def test_invalid_link(self):
        with self.assertRaises(HTTPException) as err:
            self.api["save"](self.req, board.Entry(kind="link", title="示例", note="file:///"))
        self.assertEqual(err.exception.status_code, 400)
