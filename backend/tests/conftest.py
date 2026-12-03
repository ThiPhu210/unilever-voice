import os

# Bộ test parser/đơn hàng viết theo catalog cũ (Omo, Knorr, Comfort...). Dữ liệu thật (data/sku_catalog.csv) nay là danh sách BPC của team PS,
# nên các test dùng bản chụp catalog cũ; test_catalog_excel.py kiểm riêng catalog thật.
os.environ.setdefault("SKU_CATALOG", os.path.join(os.path.dirname(__file__), "fixtures", "sku_catalog_legacy.csv"))
