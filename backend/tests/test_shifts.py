"""Ca làm việc + báo cáo cuối ca: luật nghiệp vụ kiểm ở server."""
import os
import tempfile

os.environ.setdefault("DB_PATH", os.path.join(tempfile.mkdtemp(), "t.db"))
os.environ.setdefault("AUDIO_DIR", tempfile.mkdtemp())
import pytest
from fastapi.testclient import TestClient

from app import db
from app.main import app

c = TestClient(app)
TEXT = "dạ em xin cảm ơn chị, vậy mình chốt 2 omo bột giặt đỏ 9kg 65 nghìn. dạ ok em"
OMO = "omo-bg-do-9kg"


def _login(ba):
    db.execute("INSERT INTO staff(ess_code,ba_code,name,updated_at) VALUES(?,?,?,?)", ("ES_" + ba, ba, "Test " + ba, "2026-01-01 00:00:00"))
    assert c.post("/api/auth/set-password", json={"sa_id": ba, "password": "matkhau-test-1"}).status_code == 200
    r = c.post("/api/auth/login", json={"sa_id": ba, "password": "matkhau-test-1"})
    return {"Authorization": "Bearer " + r.json()["token"]}


@pytest.fixture()
def h(request):
    return _login("BA9" + str(abs(hash(request.node.name)) % 10**6))


def _sync(h, shift, cid, price=65000, original=65000):
    body = {"client_id": cid, "transcript": TEXT, "shift_id": shift, "orders": [{
        "customer_confirm": "yes", "items": [{"sku_id": OMO, "qty": 2, "price": price, "original_price": original}]}]}
    r = c.post("/api/sessions/sync", json=body, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def test_two_shifts_per_day_and_sequence(h):
    s1 = c.post("/api/shifts", json={}, headers=h).json()
    assert s1["idx"] == 1 and s1["status"] == "open"
    assert c.post("/api/shifts", json={}, headers=h).status_code == 409      # ca 1 chưa nộp báo cáo
    assert c.get("/api/shifts/today", headers=h).json()["can_start"] is False
    assert c.post(f"/api/shifts/{s1['id']}/report", json={"customers": 0}, headers=h).status_code == 200
    s2 = c.post("/api/shifts", json={}, headers=h).json()
    assert s2["idx"] == 2
    assert c.post(f"/api/shifts/{s2['id']}/report", json={"customers": 0}, headers=h).status_code == 200
    assert c.post("/api/shifts", json={}, headers=h).status_code == 409      # quá 2 ca
    assert [s["idx"] for s in c.get("/api/shifts/today", headers=h).json()["shifts"]] == [1, 2]


def test_report_rules(h):
    s = c.post("/api/shifts", json={}, headers=h).json()["id"]
    _sync(h, s, "client-0000001")
    _sync(h, s, "client-0000002")
    r = c.post(f"/api/shifts/{s}/report", json={"customers": 1}, headers=h)
    assert r.status_code == 422 and "ít hơn" in r.json()["detail"]           # khách < đơn
    ok = c.post(f"/api/shifts/{s}/report", json={"customers": 5, "note": "ổn"}, headers=h)
    assert ok.status_code == 200 and ok.json()["totals"]["revenue"] == 260000 and ok.json()["status"] == "submitted"
    assert c.post(f"/api/shifts/{s}/report", json={"customers": 9}, headers=h).status_code == 409   # đã nộp: không sửa


def test_price_edit_needs_review_blocks_report(h):
    s = c.post("/api/shifts", json={}, headers=h).json()["id"]
    sid = _sync(h, s, "client-0000003", price=60000, original=65000)["id"]
    d = c.get(f"/api/shifts/{s}", headers=h).json()
    assert d["orders"][0]["needs_review"] and d["totals"]["pending_review"] == 1
    assert c.post(f"/api/shifts/{s}/report", json={"customers": 5}, headers=h).status_code == 422
    oid = d["orders"][0]["id"]
    fix = c.put(f"/api/orders/{oid}/items", json=[{"sku_id": OMO, "qty": 2, "price": 60000}], headers=h)
    assert fix.status_code == 200, fix.text
    assert c.post(f"/api/shifts/{s}/report", json={"customers": 5}, headers=h).status_code == 200


def test_isolation_between_users(h):
    s = c.post("/api/shifts", json={}, headers=h).json()["id"]
    other = _login("BA9777777")
    assert c.get(f"/api/shifts/{s}", headers=other).status_code == 404
    assert c.post(f"/api/shifts/{s}/report", json={"customers": 1}, headers=other).status_code == 404
    # shift_id của người khác bị bỏ qua khi sync
    sid = _sync(other, s, "client-0000004")["id"]
    assert db.query("SELECT shift_id FROM sessions WHERE id=?", (sid,))[0]["shift_id"] is None


def test_review_toggle_and_lock(h):
    s = c.post("/api/shifts", json={}, headers=h).json()["id"]
    _sync(h, s, "client-0000005", price=60000, original=65000)
    oid = c.get(f"/api/shifts/{s}", headers=h).json()["orders"][0]["id"]
    assert c.post(f"/api/orders/{oid}/review", json={"reviewed": True}, headers=h).status_code == 200
    assert c.get(f"/api/shifts/{s}", headers=h).json()["totals"]["pending_review"] == 0
    assert c.post(f"/api/shifts/{s}/report", json={"customers": 3}, headers=h).status_code == 200
    assert c.post(f"/api/orders/{oid}/review", json={"reviewed": False}, headers=h).status_code == 409   # đã nộp: khoá
    t = c.get("/api/shifts/today", headers=h).json()
    assert t["mtd_before"] == 120000 and t["shifts"][0]["totals"]["revenue"] == 120000
