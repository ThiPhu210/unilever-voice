"""Nạp dữ liệu tổ chức (SR, cửa hàng, SA/BA) từ file headcount Excel vào database bằng dòng lệnh.

Chạy:  DATABASE_URL=postgresql://... python -m scripts.import_headcount /đường/dẫn/file.xlsx   (trong thư mục backend/)
Khuyên dùng trang "Nhân viên" trên web (tải file lên, không cần đặt file headcount vào repo). Logic nằm ở app/headcount.py.
Cố ý BỎ QUA: CCCD, ngày sinh, SĐT, email, địa chỉ, MST, BHXH, lương.
"""
import sys

from app.headcount import import_workbook


def main(path: str):
    r = import_workbook(path)
    print(f"OK: {r['staff']} nhân viên ({r['added']} mới, {r['updated']} cập nhật), {r['stores']} dòng cửa hàng, "
          f"{r['supervisors']} dòng SR (bỏ qua {r['skipped']} dòng thiếu mã/tên)")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
