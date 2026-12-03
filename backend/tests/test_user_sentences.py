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
    ("vậy Mình chốt hai bàn chải đánh răng trẻ em Superkids 26 tuổi giá 14.000", "BCĐR P/S trẻ em superkid 2-6 tuổi 1c", 14000),
    ("chốt một bàn chải đánh răng muối tre giá 20.000", "P/S Bàn Chải Đánh Răng Muối Tre 48 Cây", 20000),   # không nói "bộ 2" = 1 cây
    ("chốt một bàn chải đánh răng muối tre bộ 2 giá 40.000", "BCĐR P/S Muối Tre Bộ 2", 40000),
    ("chốt một bàn chải ps lông tơ mềm mại bộ 3 giá 20.000", "P/S Bàn Chải Lông Tơ Mềm Mại Bộ 3", 20000),
    ("chốt hai bàn chải đánh răng trẻ em 7+ tuổi giá 14000", "P/S Bàn chải đánh răng trẻ em 7+ tuổi", 14000),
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


@pytest.mark.parametrize("text,sku,qty", [
    ("vậy Mình chốt hai bàn chải đánh răng trẻ em Superkids 26 tuổi giá 14.000", "BCĐR P/S trẻ em superkid 2-6 tuổi 1c", 2),
    ("vậy mình chốt hai bàn chải đánh răng trẻ em superkid 2-6 tuổi giá 14.000", "BCĐR P/S trẻ em superkid 2-6 tuổi 1c", 2),
    ("chốt hai bàn chải đánh răng trẻ em superkid hai đến sáu tuổi giá 14.000", "BCĐR P/S trẻ em superkid 2-6 tuổi 1c", 2),
    ("chốt ba bàn chải đánh răng trẻ em superkid 711 tuổi giá 14.000", "BCĐR P/S trẻ em superkid 7-11 tuổi 1c", 3),
])
def test_do_tuoi_la_ten_hang_khong_phai_so_luong(cat, text, sku, qty):
    items = [i for o in parse_transcript(text, cat)["orders"] for i in o["items"]]
    assert [(i["qty"], i["sku_name"]) for i in items] == [(qty, sku)]


@pytest.mark.parametrize("text,sku,qty", [
    ("vậy Mình chốt hai bàn chải đánh răng trẻ em Superkids 26 tuổi giá 14.000", "BCĐR P/S trẻ em superkid 2-6 tuổi 1c", 2),
    ("chốt một bàn chải đánh răng muối tre giá 14000", "P/S Bàn Chải Đánh Răng Muối Tre 48 Cây", 1),
    ("chốt hai bàn chải đánh răng muối đá himalaya giá 14000", "P/S Bàn Chải Đánh Răng Muối Đá Himalaya 48 Cây", 2),
])
def test_muoi_la_chu_khong_phai_so_muoi(cat, text, sku, qty):
    items = [i for o in parse_transcript(text, cat)["orders"] for i in o["items"]]
    assert [(i["qty"], i["sku_name"]) for i in items] == [(qty, sku)]


def test_ten_khong_con_quy_cach_vi_thung(cat):
    names = [s["name"] for s in cat.skus.values()]
    assert "P/S Bàn chải đánh răng trẻ em 7+ tuổi" in names
    assert not any(re.search(r"\d+\s*x\s*\d+\s*c\s*/|\bvỉ\b|\bmp\d\b", n, re.I) for n in names)


def test_alias_bo_quy_cach_dong_thung(cat):
    """Tên giữ "48 Cây"/"12cây" nhưng alias không có (không ai nói); "10x6c/ vỉ" bỏ hẳn."""
    import re
    names = [r["name"] for r in cat.rows]
    assert not any(re.search(r"\d+\s*x\s*\d+c|/\s*vỉ", n, re.I) for n in names)
    for r in cat.rows:
        if r["name"].endswith(("48 Cây", "12cây")):
            assert all(not re.search(r"\d+\s*cây", a, re.I) for a in r["aliases"].split("|"))


def test_x2_thanh_bo_2_trong_alias(cat):
    import re
    xs = [r for r in cat.rows if re.search(r"\(x\d\)", r["name"])]
    assert len(xs) >= 6
    for r in xs:
        assert not re.search(r"\bx\d", r["aliases"]) and "bộ 2" in r["aliases"]
    items = [i for o in parse_transcript("chốt một kem đánh răng ps thảo dược 150g bộ 2 giá 40.000", cat)["orders"] for i in o["items"]]
    assert items[0]["sku_name"] == "P/S KĐR Thảo Dược 150g (x2)"
