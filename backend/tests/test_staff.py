"""Trang Nhân viên: xem danh sách + import Excel (chỉ admin), không lưu dữ liệu cá nhân."""
import io
import os
import tempfile

os.environ.setdefault("DB_PATH", os.path.join(tempfile.mkdtemp(), "t.db"))
os.environ.setdefault("AUDIO_DIR", tempfile.mkdtemp())
import pytest
from fastapi.testclient import TestClient

from app import db
from app.main import app

openpyxl = pytest.importorskip("openpyxl")
c = TestClient(app)
HDR = ["ESS CODE", "BA CODE", "NAME", "POSITION", "STATUS", "TÌNH TRẠNG", "ESS STORE CODE", "STORE NAME", "ESS CODE SR", "SR", "CCCD", "SĐT"]


def _xlsx(rows, lead=3):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Danh Sách Nhân Viên"
    for _ in range(lead):
        ws.append(["tiêu đề"])
    ws.append(HDR)
    for r in rows:
        ws.append(r)
    b = io.BytesIO()
    wb.save(b)
    return b.getvalue()


def _post(data, name="h.xlsx", headers=None):
    return c.post("/api/staff/import", files={"file": (name, data, "application/octet-stream")}, headers=headers or {})


def test_import_then_list_and_update():
    r = _post(_xlsx([["EMP-T-1", "BA901", "Lan", "BA", "Active", "Đang làm", "ST9", "Coop Q1", "SR-1", "Hùng", "079123456789", "0909000111"],
                     ["EMP-T-2", "BA902", "Mai", "BA", "Active", "Đang làm", "ST9", "Coop Q1", "SR-1", "Hùng", "079000000000", "0909000222"],
                     [None, None, None]]))
    assert r.status_code == 200, r.text
    j = r.json()
    assert (j["staff"], j["added"], j["updated"]) == (2, 2, 0) and j["skipped"] == 1
    lst = c.get("/api/staff").json()
    by = {x["ess_code"]: x for x in lst["items"]}
    assert by["EMP-T-1"]["name"] == "Lan" and by["EMP-T-1"]["store_name"] == "Coop Q1" and by["EMP-T-1"]["sr_name"] == "Hùng"
    blob = str(lst)
    assert "079123456789" not in blob and "0909000111" not in blob     # không lưu / không trả dữ liệu cá nhân
    r2 = _post(_xlsx([["EMP-T-1", "BA901", "Lan Nguyễn", "BA", "Active", "Đã nghỉ", "ST9", "Coop Q1", "SR-1", "Hùng"]], lead=0)).json()
    assert (r2["added"], r2["updated"]) == (0, 1)
    assert {x["ess_code"]: x for x in c.get("/api/staff").json()["items"]}["EMP-T-1"]["name"] == "Lan Nguyễn"
    assert "EMP-T-2" in {x["ess_code"] for x in c.get("/api/staff").json()["items"]}     # không xoá người vắng mặt


def test_bad_files():
    assert _post(b"abc", "x.csv").status_code == 400
    assert _post(b"not zip", "x.xlsx").status_code == 400
    wb = openpyxl.Workbook(); wb.active.append(["a", "b"]); b = io.BytesIO(); wb.save(b)
    assert _post(b.getvalue()).status_code == 422
    assert _post(b"PKxxxx").status_code == 422


def test_ba_forbidden(monkeypatch):
    monkeypatch.setenv("API_KEY", "secret")
    assert c.get("/api/staff", headers={"x-api-key": "secret"}).status_code == 200
    assert c.get("/api/staff").status_code in (401, 403)
    assert _post(b"PK", headers={}).status_code in (401, 403)
