"""Nạp danh sách nhân viên (SR, cửa hàng, SA/BA) từ file headcount Excel vào database.

Dùng chung cho API upload (app/staff.py) và script dòng lệnh (scripts/import_headcount.py).
Cố ý BỎ QUA mọi dữ liệu cá nhân: CCCD, ngày sinh, SĐT, email, địa chỉ, MST, BHXH, lương. Chỉ đọc các cột liệt kê trong g(...) bên dưới;
file Excel không được lưu lại ở đâu (đọc từ bộ nhớ). Chạy lại nhiều lần an toàn (upsert theo ESS CODE).
"""
import re
import warnings
from datetime import date, datetime
from typing import BinaryIO

from . import db

SHEET = "Danh Sách Nhân Viên"
warnings.filterwarnings("ignore")


def s(v):
    v = None if v is None else str(v).replace("\xa0", " ").strip()
    return v or None


def d(v):
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y-%m-%d")
    return None


def _key(h) -> str:
    return re.sub(r"\s+", " ", str(h or "").replace("\xa0", " ")).strip().upper()


def _find_table(wb) -> tuple[list[tuple], dict[str, int], str]:
    """Tìm sheet + dòng tiêu đề có cả "ESS CODE" và "NAME" (ưu tiên sheet "Danh Sách Nhân Viên"). Trả (các dòng dữ liệu, cột theo tên, tên sheet)."""
    names = ([SHEET] if SHEET in wb.sheetnames else []) + [n for n in wb.sheetnames if n != SHEET]
    for name in names:
        rows = []
        for i, r in enumerate(wb[name].iter_rows(values_only=True)):
            rows.append(r)
            if i >= 30 and not any(_key(c) == "ESS CODE" for row in rows for c in row):
                break                           # sheet khác (bảng tính phụ, rất rộng/dài): không phải danh sách nhân viên
        for i, r in enumerate(rows[:30]):
            keys = [_key(c) for c in r]
            if "ESS CODE" in keys and "NAME" in keys:
                col: dict[str, int] = {}
                for j in reversed(range(len(keys))):    # tiêu đề trùng tên: lấy cột đầu tiên
                    if keys[j]:
                        col[keys[j]] = j
                return rows[i + 1:], col, name
    raise ValueError('Không thấy bảng nhân viên: cần một sheet có dòng tiêu đề chứa cả cột "ESS CODE" và "NAME" '
                     f'(thường là sheet "{SHEET}")')


def import_workbook(source: str | BinaryIO) -> dict:
    """source: đường dẫn hoặc file-like (BytesIO). Trả số liệu tổng hợp, KHÔNG trả dữ liệu cá nhân."""
    import openpyxl
    try:
        wb = openpyxl.load_workbook(source, read_only=True, data_only=True)
    except Exception:
        raise ValueError("Không đọc được file: cần file Excel .xlsx hợp lệ")
    rows, col, sheet = _find_table(wb)

    def g(r, name):
        j = col.get(name)
        return r[j] if j is not None and j < len(r) else None

    db.init()
    now = db.now_str()
    before = {r["ess_code"] for r in db.query("SELECT ess_code FROM staff")}
    seen: set[str] = set()
    n_sr = n_store = skipped = 0
    for r in rows:
        ess, name = s(g(r, "ESS CODE")), s(g(r, "NAME"))
        sr, store = s(g(r, "ESS CODE SR")), s(g(r, "ESS STORE CODE"))
        region = s(g(r, "REGION"))
        if sr:
            db.execute(
                "INSERT INTO supervisors(ess_code,name,om_code,om_name,fc_name,region) VALUES(?,?,?,?,?,?) "
                "ON CONFLICT(ess_code) DO UPDATE SET name=excluded.name, om_code=excluded.om_code, "
                "om_name=excluded.om_name, fc_name=excluded.fc_name, region=excluded.region",
                (sr, s(g(r, "SR")), s(g(r, "OM CODE")), s(g(r, "OM")), s(g(r, "FC")), region))
            n_sr += 1
        if store:
            db.execute(
                "INSERT INTO stores(ess_store_code,name,region,province,key_account,customer,sr_ess_code) "
                "VALUES(?,?,?,?,?,?,?) ON CONFLICT(ess_store_code) DO UPDATE SET name=excluded.name, "
                "region=excluded.region, province=excluded.province, key_account=excluded.key_account, "
                "customer=excluded.customer, sr_ess_code=excluded.sr_ess_code",
                (store, s(g(r, "STORE NAME")), region, s(g(r, "PROVINCE")), s(g(r, "KA")),
                 s(g(r, "CUSTOMER")), sr))
            n_store += 1
        if not (ess and name):
            skipped += 1
            continue
        db.execute(
            "INSERT INTO staff(ess_code,ba_code,name,position,level,bu,category,contract_status,work_status,"
            "joined_at,left_at,store_code,sr_ess_code,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) "
            "ON CONFLICT(ess_code) DO UPDATE SET ba_code=excluded.ba_code, name=excluded.name, "
            "position=excluded.position, level=excluded.level, bu=excluded.bu, category=excluded.category, "
            "contract_status=excluded.contract_status, work_status=excluded.work_status, "
            "joined_at=excluded.joined_at, left_at=excluded.left_at, store_code=excluded.store_code, "
            "sr_ess_code=excluded.sr_ess_code, updated_at=excluded.updated_at",
            (ess, s(g(r, "BA CODE")), name, s(g(r, "POSITION")), s(g(r, "LEVEL")), s(g(r, "BU")),
             s(g(r, "CAT NAME")), s(g(r, "STATUS")), s(g(r, "TÌNH TRẠNG")),
             d(g(r, "NGÀY VÀO AN HÒA")) or d(g(r, "NGÀY VÀO UNI")), d(g(r, "NGÀY NGHỈ VIỆC")),
             store, sr, now))
        seen.add(ess)
    return {"sheet": sheet, "staff": len(seen), "added": len(seen - before), "updated": len(seen & before),
            "stores": n_store, "supervisors": n_sr, "skipped": skipped}
