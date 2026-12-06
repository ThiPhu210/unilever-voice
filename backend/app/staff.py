"""Danh sách nhân viên (chỉ quản trị viên): xem + nhập lại từ file Excel headcount tải lên.

Chỉ trả các trường công việc (mã, tên, chức danh, cửa hàng, trạng thái...). KHÔNG có CCCD / ngày sinh / SĐT / email / địa chỉ / lương: những cột đó không bao giờ được đọc vào DB.
"""
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

from . import db, headcount
from .auth import Principal, admin_only, principal

router = APIRouter(prefix="/api/staff")
MAX_BYTES = 15 * 1024 * 1024


@router.get("")
def list_staff(p: Principal = Depends(principal)):
    admin_only(p)
    rows = db.query(
        "SELECT s.ess_code, s.ba_code, s.name, s.position, s.level, s.bu, s.category, s.contract_status, s.work_status, "
        "s.joined_at, s.left_at, s.store_code, st.name AS store_name, st.province, s.sr_ess_code, sp.name AS sr_name, s.updated_at "
        "FROM staff s LEFT JOIN stores st ON st.ess_store_code=s.store_code LEFT JOIN supervisors sp ON sp.ess_code=s.sr_ess_code "
        "ORDER BY s.name, s.ess_code")
    return {"total": len(rows), "updated_at": max((r["updated_at"] or "" for r in rows), default=""), "items": rows}


@router.post("/import")
async def import_staff(file: UploadFile = File(...), p: Principal = Depends(principal)):
    """Tải file headcount (.xlsx) lên để thêm / cập nhật nhân viên (theo ESS CODE). Không xoá ai không có trong file. File không được lưu."""
    admin_only(p)
    if not (file.filename or "").lower().endswith(".xlsx"):
        raise HTTPException(400, "Chỉ nhận file Excel .xlsx")
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "File quá lớn (tối đa 15 MB)")
    if data[:2] != b"PK":
        raise HTTPException(400, "Không đọc được file: cần file Excel .xlsx hợp lệ")
    import io
    try:
        return await run_in_threadpool(headcount.import_workbook, io.BytesIO(data))
    except ValueError as e:
        raise HTTPException(422, str(e))
