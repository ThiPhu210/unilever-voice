"""Báo cáo: khách hàng tiếp cận (SA nhập cuối ca), tiếp cận thành công (= số đơn chốt), cột ESS Code."""
import io
import json
import os
import tempfile

os.environ.setdefault("DB_PATH", os.path.join(tempfile.mkdtemp(), "t.db"))
os.environ.setdefault("AUDIO_DIR", tempfile.mkdtemp())
import pytest
from fastapi.testclient import TestClient

from app import db
from app.main import app, catalog
from app.parser import Catalog

c = TestClient(app)
SKU = next(iter(catalog.skus))
P = {"from": "2026-04-05", "to": "2026-04-05", "sa_id": "CUS01"}


def _order(sid, confirm):
    it = json.dumps([{"sku_id": SKU, "sku_name": catalog.skus[SKU]["name"], "qty": 1, "price": 1000, "conf": 1.0, "need_confirm": False}], ensure_ascii=False)
    db.execute("INSERT INTO orders(session_id,closing_text,customer_confirm,items_json,needs_review,reviewed,created_at) VALUES(?,?,?,?,0,0,?)",
               (sid, "x", confirm, it, "2026-04-05 03:00:00"))


@pytest.fixture(scope="module", autouse=True)
def data():
    db.execute("INSERT INTO shifts(id,sa_id,day,idx,store,started_at,submitted_at,customers,note) VALUES"
               "('cs1','CUS01','2026-04-05',1,'CH A','2026-04-05 01:00:00','2026-04-05 05:00:00',20,'ok'),"
               "('cs2','CUS01','2026-04-05',2,'CH A','2026-04-05 06:00:00','2026-04-05 09:00:00',10,''),"
               "('cs3','CUS01','2026-04-06',1,'CH A','2026-04-06 01:00:00','2026-04-06 05:00:00',99,''),"      # ngoài khoảng ngày
               "('cs4','CUS02','2026-04-05',1,'CH B','2026-04-05 01:00:00',NULL,50,'')")                          # chưa nộp báo cáo + SA khác
    db.execute("INSERT INTO sessions(id,sa_id,sa_name,store,status,shift_id,created_at) VALUES('cu1','CUS01','An','CH A','done','cs1','2026-04-05 03:00:00')")
    _order("cu1", "yes"); _order("cu1", "none"); _order("cu1", "no")


def test_khach_tiep_can_va_thanh_cong():
    r = c.get("/api/reports/sales", params=P).json()
    a = r["by_sa"][0]
    assert (a["customers"], a["success"], a["orders"]) == (30, 2, 2)          # ca đã nộp trong ngày; đơn khách từ chối không tính
    assert r["kpi"]["customers"] == 30 and r["kpi"]["success"] == r["kpi"]["orders"] == 2
    assert [(h["idx"], h["customers"], h["success"]) for h in r["shifts"]] == [(1, 20, 2), (2, 10, 0)]
    r2 = c.get("/api/reports/sales", params={**P, "include_declined": True}).json()
    assert r2["kpi"]["success"] == 3


def test_sa_co_ca_nhung_khong_co_don_van_hien_khach():
    r = c.get("/api/reports/sales", params={**P, "from": "2026-04-06", "to": "2026-04-06"}).json()
    assert r["kpi"]["customers"] == 99 and r["kpi"]["success"] == 0 and r["by_sa"][0]["sa_id"] == "CUS01"


def test_excel_co_khach_tiep_can_va_ess_code():
    pytest.importorskip("openpyxl")
    from openpyxl import load_workbook
    db.execute("INSERT INTO staff(ess_code,ba_code,name,updated_at) VALUES('EMP-PPT-02810','CUS01','An','2026-01-01 00:00:00')")
    res = c.get("/api/reports/sales.xlsx", params=P)
    assert res.status_code == 200
    wb = load_workbook(io.BytesIO(res.content))
    head = lambda ws, row=1: [x.value for x in ws[row]]
    sa = head(wb["Tổng hợp theo SA"], 7)
    assert "Khách hàng tiếp cận" in sa and "Khách hàng tiếp cận thành công" in sa and "ESS Code" in sa
    total = [x.value for x in wb["Tổng hợp theo SA"][9]]
    assert total[sa.index("Khách hàng tiếp cận")] == 30 and total[sa.index("Khách hàng tiếp cận thành công")] == 2
    assert [x.value for x in wb["Tổng hợp theo SA"][8]][sa.index("ESS Code")] == "EMP-PPT-02810"
    det = wb["Chi tiết"]
    assert head(det)[5] == "ESS Code"                                              # ngay sau Mã nhân viên (BA code)
    assert {r[5] for r in det.iter_rows(min_row=2, values_only=True)} == {"EMP-PPT-02810"}
    ca = [x.value for x in wb["Theo ca"][2]]
    assert ca[3] == "EMP-PPT-02810" and ca[6:8] == [20, 2]
    assert "ESS Code" not in head(wb["Theo SKU"])                                  # ESS Code là của nhân viên, không phải của SKU


def test_khong_con_api_dang_ky_giong():
    assert c.get("/api/voiceprints/CUS01").status_code in (404, 405)
    assert not [x for x in c.get("/openapi.json").json()["paths"] if "voiceprint" in x]
