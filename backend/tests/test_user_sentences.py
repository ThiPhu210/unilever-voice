"""Câu SA nói thật (STT nghe lệch) -> đúng SKU trong catalog Excel. Dùng data/sku_catalog.csv thật."""
import os
import re
import pytest
from app.parser import Catalog, parse_transcript

REAL = os.path.join(os.path.dirname(__file__), "..", "data", "sku_catalog.csv")
CASES = [
    ("Dạ em xin cảm ơn anh chị vậy mình chốt một dầu gội lifebuoy dưỡng tóc óng ả 640 g Giá 12.000đ", "LIFEBUOY Dầu gội dưỡng tóc óng ả 640g", 12000),
    ("vậy Mình chốt một clear dầu gội mát lạnh bạc hà 6G dây giá 10.000", "CLEAR Dầu Gội Mát Lạnh Bạc Hà 6g dây", 10000),
    ("Vậy Mình chốt một dầu gội clear hoa anh đào băng lạnh 630 g Giá 63000₫", "CLEAR dầu gội hoa anh đào băng lạnh 630g", 63000),
    ("Vậy Mình chốt một dầu gội tresemme vào net mượt mà 640 g giá 640.000", "TRESEMME dầu gội vào nếp mượt mà 640g", 640000),
    ("Vậy Mình chốt một dầu gội  tresemmé vào net mượt mà 640 g giá 640.000", "TRESEMME dầu gội vào nếp mượt mà 640g", 640000),
    ("vậy Mình chốt một dầu gội Clear Men mềm sạch sau 900g giá 900.000đ", "CLEAR MEN dầu gội mềm sạch sâu 900g", 900000),
    ("một sân siêu xịt dưỡng tóc tinh dầu bưởi 100ml giá 100.000đ", "SUNSILK Xịt Dưỡng Tóc Tinh Dầu Bưởi 100ml", 100000),
    ("chốt một nước tẩy trang Pond's sáng da 235 ml giá 15.000", "PONDS Nước Tẩy Trang Sáng Da 235ML", 15000),
    ("Dạ em xin cảm ơn anh chị vì mình chốt một dầu gội đô serama phục hồi hư tổn 850 g Giá 132.000đ", "DOVE Dầu Gội CERAMIDE Phục Hồi Hư Tổn 850G", 132000),
    ("Chốt một dầu xả Sunsilk về mực diệu kỳ dây 6G Giá 5.000đ", "SUNSILK Dầu Xả Mềm Mượt Diệu Kỳ 6G dây", 5000),
]


@pytest.fixture(scope="module")
def cat():
    return Catalog(REAL)


@pytest.mark.parametrize("text,sku,price", CASES)
def test_cau_that_ghi_nhan_dung_sku(cat, text, sku, price):
    items = [i for o in parse_transcript(text, cat)["orders"] for i in o["items"]]
    assert [(i["sku_name"], i["price"]) for i in items] == [(sku, price)]


def test_quy_cach_thung_khong_vao_ten(cat):
    names = [s["name"] for s in cat.skus.values()]
    assert "P/S Bàn Chải Lông Tơ Mềm Mại Bộ 3" in names
    assert not any("24x" in n.lower() or re.search(r"\(bộ \d", n) for n in names)
    assert all("(" not in a for r in cat.rows for a in r["aliases"].split("|"))
