"""Ca làm việc + báo cáo cuối ca (app An Hoà SA).

Luật nghiệp vụ kiểm ở SERVER (app chỉ hiển thị lại, không thể lách):
- tối đa 2 ca / ngày (ngày theo giờ VN); ca 2 chỉ mở được sau khi đã NỘP báo cáo ca 1; mỗi lúc chỉ 1 ca đang mở;
- nộp báo cáo: số khách >= tổng số đơn của ca; mọi đơn "cần kiểm tra" (needs_review) phải được xác nhận (reviewed) trước;
- báo cáo đã nộp thì không sửa được nữa (409).
"""
import json
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from . import db
from .auth import Principal, principal
from .stats import TZ_HOURS

router = APIRouter(prefix="/api/shifts")
MAX_SHIFTS_PER_DAY = 2


def today_vn() -> str:
    return (datetime.now(timezone.utc) + timedelta(hours=TZ_HOURS)).strftime("%Y-%m-%d")


def _me(p: Principal) -> str:
    if p.kind != "ba":
        raise HTTPException(403, "Chỉ BA/SA đăng nhập mới có ca làm việc")
    return p.sa_id


def _orders(shift_id: str) -> list[dict]:
    rows = db.query(
        "SELECT o.id, o.items_json, o.needs_review, o.reviewed, o.customer_confirm, o.created_at, "
        "s.id AS session_id, s.transcript_text, (s.audio_path IS NOT NULL AND s.audio_path<>'') AS has_audio "
        "FROM orders o JOIN sessions s ON s.id=o.session_id WHERE s.shift_id=? ORDER BY o.id", (shift_id,))
    for r in rows:
        r["items"] = json.loads(r.pop("items_json"))
    return rows


def _totals(shift_id: str) -> dict:
    """Tính từ đơn hiện có (đơn khách từ chối không tính doanh thu, dòng chưa có giá không tính)."""
    orders = _orders(shift_id)
    counted = [o for o in orders if o["customer_confirm"] != "no"]
    return {
        "orders": len(orders),
        "orders_counted": len(counted),
        "pending_review": sum(1 for o in orders if o["needs_review"] and not o["reviewed"]),
        "units": sum(i["qty"] for o in counted for i in o["items"]),
        "revenue": sum(i["qty"] * i["price"] for o in counted for i in o["items"] if i.get("price") is not None),
    }


def _view(r: dict) -> dict:
    out = {k: r[k] for k in ("id", "day", "idx", "store", "started_at", "submitted_at", "customers", "note")}
    out["status"] = "submitted" if r["submitted_at"] else "open"
    out["totals"] = _totals(r["id"])
    return out


def _mine(shift_id: str, sa_id: str) -> dict:
    rows = db.query("SELECT * FROM shifts WHERE id=? AND sa_id=?", (shift_id, sa_id))
    if not rows:
        raise HTTPException(404, "Không tìm thấy ca")
    return rows[0]


class StartIn(BaseModel):
    store: str = ""


def _mtd_before(sa_id: str) -> int:
    """Doanh số cộng dồn từ đầu tháng của các ca ĐÃ NỘP (không gồm ca đang mở)."""
    rows = db.query("SELECT report_json FROM shifts WHERE sa_id=? AND day>=? AND submitted_at IS NOT NULL",
                    (sa_id, today_vn()[:8] + "01"))
    return sum(json.loads(r["report_json"] or "{}").get("totals", {}).get("revenue", 0) for r in rows)


@router.get("/today")
def today(p: Principal = Depends(principal)):
    sa = _me(p)
    rows = db.query("SELECT * FROM shifts WHERE sa_id=? AND day=? ORDER BY idx", (sa, today_vn()))
    shifts = [_view(r) for r in rows]
    open_ = next((s for s in shifts if s["status"] == "open"), None)
    can_start, reason = True, ""
    if open_:
        can_start, reason = False, "Đang có ca chưa nộp báo cáo"
    elif len(shifts) >= MAX_SHIFTS_PER_DAY:
        can_start, reason = False, "Hôm nay đã đủ 2 ca"
    return {"day": today_vn(), "mtd_before": _mtd_before(sa), "shifts": shifts, "open": open_, "can_start": can_start, "reason": reason,
            "next_idx": len(shifts) + 1}


@router.post("")
def start(body: StartIn, p: Principal = Depends(principal)):
    sa, day = _me(p), today_vn()
    rows = db.query("SELECT * FROM shifts WHERE sa_id=? AND day=? ORDER BY idx", (sa, day))
    if any(not r["submitted_at"] for r in rows):
        raise HTTPException(409, "Đang có ca chưa nộp báo cáo")
    if len(rows) >= MAX_SHIFTS_PER_DAY:
        raise HTTPException(409, "Mỗi ngày tối đa 2 ca")
    sid = uuid.uuid4().hex[:12]
    try:
        db.execute("INSERT INTO shifts(id,sa_id,day,idx,store,started_at) VALUES(?,?,?,?,?,?)",
                   (sid, sa, day, len(rows) + 1, (body.store or p.store)[:200], db.now_str()))
    except Exception:  # noqa - hai request song song cùng (sa, day, idx)
        raise HTTPException(409, "Ca vừa được mở ở nơi khác")
    return _view(_mine(sid, sa))


@router.get("")
def history(days: int = 14, p: Principal = Depends(principal)):
    sa = _me(p)
    since = (datetime.now(timezone.utc) + timedelta(hours=TZ_HOURS) - timedelta(days=max(1, min(days, 90)))).strftime("%Y-%m-%d")
    rows = db.query("SELECT * FROM shifts WHERE sa_id=? AND day>=? ORDER BY day DESC, idx DESC", (sa, since))
    return [_view(r) for r in rows]


@router.get("/{sid}")
def detail(sid: str, p: Principal = Depends(principal)):
    r = _mine(sid, _me(p))
    out = _view(r)
    out["orders"] = [{"id": o["id"], "created_at": o["created_at"], "session_id": o["session_id"],
                      "transcript": (o["transcript_text"] or "")[:500], "has_audio": bool(o["has_audio"]), "needs_review": bool(o["needs_review"]),
                      "reviewed": bool(o["reviewed"]), "customer_confirm": o["customer_confirm"], "items": o["items"]}
                     for o in _orders(sid)]
    return out


class ReportIn(BaseModel):
    customers: int = Field(ge=0, le=100_000)
    note: str = Field("", max_length=2000)


@router.post("/{sid}/report")
def submit_report(sid: str, body: ReportIn, p: Principal = Depends(principal)):
    r = _mine(sid, _me(p))
    if r["submitted_at"]:
        raise HTTPException(409, "Báo cáo đã nộp, không thể sửa")
    t = _totals(sid)
    if t["pending_review"]:
        raise HTTPException(422, f"Còn {t['pending_review']} đơn cần kiểm tra trước khi nộp báo cáo")
    if body.customers < t["orders"]:
        raise HTTPException(422, f"Số khách ({body.customers}) không được ít hơn số đơn ({t['orders']})")
    snap = {"totals": t, "customers": body.customers, "note": body.note.strip()}
    db.execute("UPDATE shifts SET submitted_at=?, customers=?, note=?, report_json=? WHERE id=? AND submitted_at IS NULL",
               (db.now_str(), body.customers, snap["note"], json.dumps(snap, ensure_ascii=False), sid))
    return _view(_mine(sid, r["sa_id"]))
