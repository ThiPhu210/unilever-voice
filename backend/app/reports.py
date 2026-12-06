"""Báo cáo bán hàng của SA/BA: tổng hợp theo SA, theo SKU (kèm barcode) và chi tiết từng dòng hàng; xuất Excel.

Cách tính khớp với trang Sản phẩm / Tổng quan trên web (app/stats.py): mặc định KHÔNG tính đơn khách từ chối,
dòng chưa có giá không tính vào doanh thu. Ngày lọc theo giờ Việt Nam (TZ_OFFSET_HOURS), tính cả ngày đầu và ngày cuối.
Admin (API_KEY) xem được mọi SA; BA đăng nhập bằng token chỉ xuất được báo cáo của chính mình.
"""
import io
import json
import re
from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response

from . import db
from .auth import Principal, admin_only, principal
from .stats import TZ_HOURS

router = APIRouter(prefix="/api/reports")
MAX_DAYS = 366
REPLY = {"yes": "Khách đồng ý", "no": "Khách từ chối", "none": "Khách im lặng"}
_FMT = "%Y-%m-%d %H:%M:%S"


def _range(frm: str | None, to: str | None):
    today = (datetime.now(timezone.utc) + timedelta(hours=TZ_HOURS)).date()
    try:
        d1 = date.fromisoformat(frm) if frm else today - timedelta(days=6)
        d2 = date.fromisoformat(to) if to else today
    except ValueError:
        raise HTTPException(400, "Ngày phải có dạng YYYY-MM-DD")
    if d2 < d1:
        raise HTTPException(400, "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu")
    if (d2 - d1).days + 1 > MAX_DAYS:
        raise HTTPException(400, f"Chỉ xuất tối đa {MAX_DAYS} ngày mỗi lần")
    shift = timedelta(hours=TZ_HOURS)   # created_at lưu UTC: đổi mốc 00:00 giờ VN về UTC
    return d1, d2, (datetime.combine(d1, time.min) - shift).strftime(_FMT), (datetime.combine(d2 + timedelta(days=1), time.min) - shift).strftime(_FMT)


def _status(it: dict, o: dict) -> str:
    if it.get("manual") or o["reviewed"]:
        return "SA/BA đã xác nhận"
    return "Chờ SA xác nhận" if (o["needs_review"] or it.get("need_confirm")) else "Tự động"


def _lookups() -> tuple[dict, dict, dict]:
    """(nhân viên theo mã BA, mã cửa hàng theo tên, tên cửa hàng theo mã). Mã BA trùng: ưu tiên người chưa nghỉ, mới cập nhật nhất."""
    staff: dict[str, dict] = {}
    for r in db.query("SELECT ba_code, name, store_code, ess_code FROM staff WHERE ba_code IS NOT NULL AND ba_code<>'' "
                      "ORDER BY CASE WHEN left_at IS NULL THEN 0 ELSE 1 END, updated_at DESC"):
        staff.setdefault(r["ba_code"].strip().lower(), r)
    by_name: dict[str, list[str]] = {}
    names: dict[str, str] = {}
    for r in db.query("SELECT ess_store_code, name FROM stores ORDER BY ess_store_code"):
        names[r["ess_store_code"]] = r["name"] or ""
        by_name.setdefault((r["name"] or "").strip().lower(), []).append(r["ess_store_code"])
    return staff, by_name, names


def _store_code(store_name: str, staff_code: str, by_name: dict) -> str:
    """Mã cửa hàng: ưu tiên khớp theo tên cửa hàng ghi trong cuộc tư vấn (BA có thể đổi điểm bán); tên trùng nhiều mã thì chọn mã của BA; không khớp thì dùng mã trong headcount."""
    codes = by_name.get((store_name or "").strip().lower(), [])
    if not codes or staff_code in codes:
        return staff_code
    return codes[0]


def build(p: Principal, frm: str | None, to: str | None, sa_id: str | None, include_declined: bool) -> dict:
    d1, d2, start, end = _range(frm, to)
    if p.kind == "ba":
        sa_id = p.sa_id   # BA chỉ xuất báo cáo của mình, bỏ qua sa_id client gửi
    where, args = ["o.created_at>=?", "o.created_at<?"], [start, end]
    if sa_id:
        where.append("lower(s.sa_id)=?"); args.append(sa_id.strip().lower())
    if not include_declined:
        where.append("COALESCE(o.customer_confirm,'none')<>'no'")
    rows = db.query(
        "SELECT o.id AS order_id, o.session_id, o.customer_confirm, o.items_json, o.needs_review, o.reviewed, "
        "o.created_at, s.sa_id, s.sa_name, s.store FROM orders o JOIN sessions s ON s.id=o.session_id "
        f"WHERE {' AND '.join(where)} ORDER BY o.created_at, o.id", args)
    meta = {r["sku_id"]: r for r in db.query("SELECT sku_id, barcode, item_code, ps_category, bu, premium FROM skus")}
    info = lambda sid: {"barcode": (meta.get(sid) or {}).get("barcode") or "", "item_code": (meta.get(sid) or {}).get("item_code") or "",
                        "ps_category": (meta.get(sid) or {}).get("ps_category") or "", "bu": (meta.get(sid) or {}).get("bu") or "",
                        "premium": "Premium" if (meta.get(sid) or {}).get("premium") else ""}
    staff, by_name, store_names = _lookups()
    lines, by_sa, by_sku = [], {}, {}
    for o in rows:
        local = datetime.strptime(o["created_at"], _FMT) + timedelta(hours=TZ_HOURS)
        st = staff.get((o["sa_id"] or "").strip().lower(), {})
        store_code = _store_code(o["store"], st.get("store_code") or "", by_name)
        store_name = o["store"] or store_names.get(store_code, "")
        sa_name = o["sa_name"] or st.get("name") or ""
        sa = by_sa.setdefault((o["sa_id"] or "").lower(), {
            "sa_id": o["sa_id"], "sa_name": o["sa_name"], "ess_code": st.get("ess_code") or "", "sessions": set(), "orders": 0, "units": 0,
            "revenue": 0, "missing_price": 0, "skus": set()})
        sa["sessions"].add(o["session_id"]); sa["orders"] += 1
        for it in json.loads(o["items_json"]):
            price = it.get("price")
            amount = it["qty"] * price if price is not None else None
            lines.append({
                "timestamp": local, "date": local.date().isoformat(), "time": local.strftime("%H:%M:%S"), "sa_id": o["sa_id"], "sa_name": sa_name,
                "ess_code": st.get("ess_code") or "",
                "store_code": store_code, "store": store_name, "session_id": o["session_id"], "order_id": o["order_id"],
                "reply": REPLY.get(o["customer_confirm"], o["customer_confirm"] or ""), **info(it["sku_id"]),
                "sku_id": it["sku_id"], "sku_name": it["sku_name"], "qty": it["qty"], "price": price, "amount": amount,
                "status": _status(it, o)})
            sa["units"] += it["qty"]; sa["skus"].add(it["sku_id"])
            k = by_sku.setdefault(it["sku_id"], {"sku_id": it["sku_id"], "name": it["sku_name"], **info(it["sku_id"]),
                                                 "qty": 0, "orders": 0, "revenue": 0, "priced_qty": 0, "sas": set()})
            k["qty"] += it["qty"]; k["orders"] += 1; k["sas"].add((o["sa_id"] or "").lower())
            if amount is None:
                sa["missing_price"] += 1
            else:
                sa["revenue"] += amount; k["revenue"] += amount; k["priced_qty"] += it["qty"]
    # Khách hàng tiếp cận: số khách SA nhập khi nộp báo cáo cuối ca (chỉ ca đã nộp). Tiếp cận THÀNH CÔNG = số đơn chốt.
    sh_where, sh_args = ["day>=?", "day<=?", "submitted_at IS NOT NULL"], [d1.isoformat(), d2.isoformat()]
    if sa_id:
        sh_where.append("lower(sa_id)=?"); sh_args.append(sa_id.strip().lower())
    shifts = db.query("SELECT id, sa_id, day, idx, store, customers, submitted_at, note FROM shifts "
                      f"WHERE {' AND '.join(sh_where)} ORDER BY day, idx, sa_id", sh_args)
    ord_where = "" if include_declined else "AND COALESCE(o.customer_confirm,'none')<>'no'"
    won = {r["shift_id"]: r["n"] for r in db.query(
        "SELECT s.shift_id AS shift_id, COUNT(*) AS n FROM orders o JOIN sessions s ON s.id=o.session_id "
        f"WHERE s.shift_id IS NOT NULL {ord_where} GROUP BY s.shift_id")}
    shift_rows = []
    for h in shifts:
        key = (h["sa_id"] or "").lower()
        st = staff.get(key, {})
        sa = by_sa.setdefault(key, {"sa_id": h["sa_id"], "sa_name": st.get("name") or "", "ess_code": st.get("ess_code") or "", "sessions": set(), "orders": 0, "units": 0,
                                    "revenue": 0, "missing_price": 0, "skus": set()})
        sa["customers"] = sa.get("customers", 0) + (h["customers"] or 0)
        shift_rows.append({"day": h["day"], "idx": h["idx"], "sa_id": h["sa_id"], "ess_code": st.get("ess_code") or "", "sa_name": sa.get("sa_name") or st.get("name") or "",
                           "store": h["store"] or "", "customers": h["customers"] or 0, "success": won.get(h["id"], 0),
                           "submitted_at": h["submitted_at"], "note": h["note"] or ""})
    for a in by_sa.values():
        a.setdefault("customers", 0)
        a["success"] = a["orders"]
    sa_rows = sorted(({**a, "sessions": len(a["sessions"]), "skus": len(a["skus"])} for a in by_sa.values()), key=lambda a: -a["revenue"])
    sku_rows = sorted(({**k, "sas": len(k["sas"]), "avg_price": round(k["revenue"] / k["priced_qty"]) if k["priced_qty"] else None,
                        } for k in by_sku.values()), key=lambda k: -k["qty"])
    for k in sku_rows:
        del k["priced_qty"]
    return {
        "from": d1.isoformat(), "to": d2.isoformat(), "sa_id": sa_id or "", "include_declined": include_declined,
        "kpi": {"sessions": sum(a["sessions"] for a in sa_rows), "orders": len(rows), "customers": sum(a["customers"] for a in sa_rows), "success": len(rows), "units": sum(a["units"] for a in sa_rows),
                "revenue": sum(a["revenue"] for a in sa_rows), "skus": len(sku_rows), "missing_price": sum(a["missing_price"] for a in sa_rows)},
        "by_sa": sa_rows, "by_sku": sku_rows, "lines": lines, "shifts": shift_rows,
    }


# ---------- Excel ----------
def _xl():
    """openpyxl chỉ nạp khi thật sự xuất file: API (xem trước, đăng nhập, ...) khởi động được cả khi môi trường không cài openpyxl."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    return Workbook, Alignment, Font, PatternFill, get_column_letter


def _table(ws, row: int, headers: list[str], data: list[list], money: set[int] = frozenset(), text: set[int] = frozenset(), dates: set[int] = frozenset(), widths: list[int] | None = None):
    _, Alignment, Font, PatternFill, get_column_letter = _xl()
    head, fill = Font(bold=True, color="3A2316"), PatternFill("solid", fgColor="FFF1DD")
    for j, h in enumerate(headers, 1):
        c = ws.cell(row=row, column=j, value=h)
        c.font, c.fill, c.alignment = head, fill, Alignment(wrap_text=True, vertical="center")
    for i, vals in enumerate(data, row + 1):
        for j, v in enumerate(vals, 1):
            c = ws.cell(row=i, column=j, value=v)
            if isinstance(v, str):
                c.data_type = "s"   # chuỗi nào cũng là CHỮ: tên cửa hàng / SA bắt đầu bằng "=" không bị Excel hiểu là công thức
            if j in money:
                c.number_format = "#,##0"
            if j in dates:
                c.number_format = "dd/mm/yyyy hh:mm:ss"   # timestamp thật (Excel sắp xếp / lọc theo giờ được), giờ Việt Nam
            if j in text:
                c.number_format = "@"   # barcode giữ nguyên dạng chữ, không thành số khoa học 8.93E+12
    for j, w in enumerate(widths or [], 1):
        ws.column_dimensions[get_column_letter(j)].width = w
    ws.freeze_panes = ws.cell(row=row + 1, column=1)
    if data:
        ws.auto_filter.ref = f"A{row}:{get_column_letter(len(headers))}{row + len(data)}"


def to_xlsx(rep: dict) -> bytes:
    Workbook, _, Font, _, _ = _xl()
    wb = Workbook()
    ws3 = wb.active
    ws3.title = "Chi tiết"
    _table(ws3, 1, ["Timestamp", "Mã cửa hàng (Store code)", "Tên cửa hàng", "Tên nhân viên", "Mã nhân viên (BA code)", "ESS Code", "Mã đơn hàng",
                    "Mã cuộc tư vấn", "Barcode", "Mã SKU", "Sản phẩm", "Số lượng", "Đơn giá (đ)", "Thành tiền (đ)", "Phản hồi của khách", "Tình trạng",
                    "ITEM CODE", "PS CATEGORY", "BU", "Premium"],
           [[l["timestamp"], l["store_code"], l["store"], l["sa_name"], l["sa_id"], l["ess_code"], l["order_id"], l["session_id"], l["barcode"], l["sku_id"],
             l["sku_name"], l["qty"], l["price"], l["amount"], l["reply"], l["status"],
             l["item_code"], l["ps_category"], l["bu"], l["premium"]] for l in rep["lines"]],
           money={13, 14}, text={2, 6, 9, 17}, dates={1}, widths=[20, 16, 28, 22, 16, 18, 12, 15, 17, 34, 58, 10, 13, 15, 20, 20, 14, 24, 22, 10])
    ws = wb.create_sheet("Tổng hợp theo SA")
    d1, d2 = date.fromisoformat(rep["from"]), date.fromisoformat(rep["to"])
    ws["A1"] = "Báo cáo bán hàng SA/BA"; ws["A1"].font = Font(bold=True, size=14, color="3A2316")
    ws["A2"] = f"Từ {d1:%d/%m/%Y} đến {d2:%d/%m/%Y} (giờ Việt Nam)"
    ws["A3"] = f"SA/BA: {rep['sa_id'] or 'tất cả'}"
    ws["A4"] = "Gồm cả đơn khách từ chối" if rep["include_declined"] else "Không tính đơn khách từ chối"
    ws["A5"] = "Dòng chưa có giá không tính vào doanh thu. Khách hàng tiếp cận = số khách SA nhập khi nộp báo cáo cuối ca; tiếp cận thành công = số đơn chốt"
    for r in (3,):
        ws.cell(row=r, column=1).data_type = "s"
    k = rep["kpi"]
    sa = [[a["sa_id"], a["ess_code"], a["sa_name"], a["sessions"], a["customers"], a["success"], a["orders"], a["units"], a["skus"], a["revenue"], a["missing_price"]]
          for a in rep["by_sa"]]
    sa.append(["Tổng cộng", "", "", k["sessions"], k["customers"], k["success"], k["orders"], k["units"], k["skus"], k["revenue"], k["missing_price"]])
    _table(ws, 7, ["Mã SA/BA", "ESS Code", "Tên SA/BA", "Số cuộc tư vấn", "Khách hàng tiếp cận", "Khách hàng tiếp cận thành công", "Số đơn", "Số sản phẩm",
                   "Số SKU khác nhau", "Doanh thu (đ)", "Dòng thiếu giá"],
           sa, money={10}, text={2}, widths=[14, 18, 26, 14, 16, 20, 10, 14, 16, 16, 14])
    for c in ws[7 + len(sa)]:
        c.font = Font(bold=True)
    ws4 = wb.create_sheet("Theo ca")
    _table(ws4, 1, ["Ngày", "Ca", "Mã SA/BA", "ESS Code", "Tên SA/BA", "Cửa hàng", "Khách hàng tiếp cận", "Khách hàng tiếp cận thành công", "Giờ nộp báo cáo", "Ghi chú"],
           [[date.fromisoformat(h["day"]), h["idx"], h["sa_id"], h["ess_code"], h["sa_name"], h["store"], h["customers"], h["success"], h["submitted_at"], h["note"]]
            for h in rep["shifts"]],
           dates=set(), text={4}, widths=[12, 6, 14, 18, 24, 28, 16, 22, 20, 40])
    for row in ws4.iter_rows(min_row=2, max_col=1):
        row[0].number_format = "dd/mm/yyyy"
    ws2 = wb.create_sheet("Theo SKU")
    _table(ws2, 1, ["Barcode", "Mã SKU", "Tên SKU", "Số lượng", "Số đơn", "Giá TB (đ)", "Doanh thu (đ)", "Số SA/BA bán",
                     "ITEM CODE", "PS CATEGORY", "BU", "Premium"],
           [[s["barcode"], s["sku_id"], s["name"], s["qty"], s["orders"], s["avg_price"], s["revenue"], s["sas"],
             s["item_code"], s["ps_category"], s["bu"], s["premium"]] for s in rep["by_sku"]],
           money={6, 7}, text={1, 9}, widths=[17, 34, 58, 11, 10, 14, 16, 14, 14, 24, 22, 10])
    wb.move_sheet("Theo ca", offset=1)   # thứ tự sheet: Chi tiết, Tổng hợp theo SA, Theo SKU, Theo ca
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


# ---------- API ----------
@router.get("/sas")
def sas(p: Principal = Depends(principal)):
    """Danh sách SA/BA đã có cuộc tư vấn (cho ô chọn SA trên web)."""
    admin_only(p)
    return db.query("SELECT MIN(sa_id) AS sa_id, MAX(sa_name) AS sa_name FROM sessions WHERE sa_id IS NOT NULL AND sa_id<>'' "
                    "GROUP BY lower(sa_id) ORDER BY MAX(sa_name)")


@router.get("/sales")
def sales(frm: str | None = Query(None, alias="from"), to: str | None = None, sa_id: str | None = None, include_declined: bool = False,
          p: Principal = Depends(principal)):
    """Xem trước: số liệu tổng hợp theo SA và theo SKU (chi tiết từng dòng nằm trong file Excel)."""
    rep = build(p, frm, to, sa_id, include_declined)
    rep["line_count"] = len(rep.pop("lines"))
    return rep


@router.get("/sales.xlsx")
def sales_xlsx(frm: str | None = Query(None, alias="from"), to: str | None = None, sa_id: str | None = None, include_declined: bool = False,
               p: Principal = Depends(principal)):
    rep = build(p, frm, to, sa_id, include_declined)
    who = re.sub(r"[^A-Za-z0-9_-]", "", rep["sa_id"])
    name = f"report_{rep['from']}_{rep['to']}{'_' + who if who else ''}.xlsx"
    return Response(to_xlsx(rep), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})
