"""Catalog thật (data/sku_catalog.csv, dựng từ Excel của team PS bằng scripts/import_sku_excel.py)."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import pytest

from app.parser import Catalog
from app.parser.normalize import normalize
from app.parser.tokens import canon_tokens
from import_sku_excel import clean_name, expand, gen_aliases

REAL = os.path.join(os.path.dirname(__file__), "..", "data", "sku_catalog.csv")


@pytest.fixture(scope="module")
def cat():
    return Catalog(REAL)


def test_so_luong_va_truong_moi(cat):
    assert len(cat.skus) == 446
    s = list(cat.skus.values())
    assert all(x["barcode"] and x["item_code"] and x["ps_category"] and x["bu"] and x["brand"] for x in s)
    assert len({x["barcode"] for x in s}) == len({x["item_code"] for x in s}) == 446
    assert {x["bu"] for x in s} == {"PERSONAL CARE", "BEAUTY & WELL BEING"}


def test_premium_chi_khi_cot_premium_co_chu_premium(cat):
    s = list(cat.skus.values())
    assert sum(x["premium"] for x in s) == 250
    lux = next(x for x in s if x["barcode"] == "8934868503903")          # LUX Sparkling Phong Lan & Nho 400G: cột premium = "Premium"
    assert lux["premium"] is True and lux["item_code"] == "65692924" and lux["ps_category"] == "BODY WASH"
    not_prem = next(x for x in s if x["barcode"] == "8934868153238")      # LIFEBUOY dầu gội 640g: cột premium trống
    assert not_prem["premium"] is False


def test_moi_sku_tu_nhan_ra_chinh_no(cat):
    miss = [s["name"] for sid, s in cat.skus.items() if cat.match(canon_tokens(normalize(s["name"])))["sku_id"] != sid]
    assert miss == []


def test_ten_khong_con_quy_cach_thung(cat):
    assert not any("/" in s["name"] and "P/S" not in s["name"].replace("P/S", "P/S") and s["name"].rstrip().endswith(("Chai", "chai", "ống", "Ống")) for s in cat.skus.values())
    assert len({s["name"].lower() for s in cat.skus.values()}) == 446


@pytest.mark.parametrize("raw,brand,want", [
    ("LIFEBUOY Dầu gội mềm mượt kháng khuẩn 640g/8 chai", "LIFEBUOY", "LIFEBUOY Dầu gội mềm mượt kháng khuẩn 640g"),
    ("CLEAR DẦU GỘI BOTANIQUE TINH DẦU630G/8 CHAI", "CLEAR", "CLEAR Dầu Gội Botanique Tinh Dầu 630G"),
    ("LFEBUOY Nước Rửa Tay Vitamin Bảo Vệ Vượt Trội 4kg/3 chai", "LIFEBUOY", "LIFEBUOY Nước Rửa Tay Vitamin Bảo Vệ Vượt Trội 4kg"),
    ("HAZELINE Sữa Tắm yến mạch dâu tằm 6gx12/84Dây", "HAZELINE", "HAZELINE Sữa Tắm yến mạch dâu tằm 6g dây"),
    ("CLOSE UP KDR Kim Cương 36X100G ỐNG", "CLOSE UP", "CLOSE UP KDR Kim Cương 100G"),
    ("P/S BCĐR Than Hoạt Tính/24 bộ 5", "P/S", "P/S BCĐR Than Hoạt Tính bộ 5"),
])
def test_clean_name(raw, brand, want):
    assert clean_name(raw, brand) == want


def test_viet_tat_duoc_bung_trong_alias():
    assert expand("P/S KĐR Muối Hồng 230g") == "P/S kem đánh răng Muối Hồng 230g"
    al = gen_aliases("P/S KĐR Muối Hồng 230g", "P/S")
    assert al[0] == "kem đánh răng P/S Muối Hồng 230g"
    assert "P/S kem đánh răng Muối Hồng 230g" in al
    assert gen_aliases("CLEAR Dầu Gội 9 Thảo Dược Cổ Truyền 630g", "CLEAR")[0] == "dầu gội CLEAR 9 Thảo Dược Cổ Truyền 630g"


def test_noi_kem_danh_rang_ra_dung_sku(cat):
    from app.parser import parse_transcript
    t = parse_transcript("chị lấy 1 kem đánh răng ps muối hồng và hoa cúc 230g giá 40 nghìn, vậy mình chốt nha. dạ ok em", cat)
    it = t["orders"][0]["items"][0]
    assert it["sku_name"] == "P/S KĐR Muối Hồng & Hoa Cúc 230g" and it["price"] == 40000


def test_db_nhan_truong_moi(tmp_path):
    """Chạy trong tiến trình riêng + DB riêng để không đụng DB dùng chung của các test khác."""
    import subprocess
    code = (
        "import sys; sys.path.insert(0, '.')\n"
        "from app import db\nfrom app.parser import Catalog\n"
        "db.init(); c = Catalog(sys.argv[1]); db.sync_skus(c.skus, c.rows)\n"
        "r = db.query('SELECT item_code, ps_category, bu, premium, brand, active FROM skus WHERE barcode=?', ('8934868503903',))[0]\n"
        "print(r['item_code'], r['ps_category'], r['bu'], r['premium'], r['brand'], r['active'])\n"
        "print(db.query('SELECT COUNT(*) AS n FROM skus WHERE premium=1')[0]['n'])\n"
    )
    root = os.path.join(os.path.dirname(__file__), "..")
    out = subprocess.run([sys.executable, "-c", code, REAL], cwd=root, capture_output=True, text=True, check=True,
                         env={**os.environ, "DB_PATH": str(tmp_path / "t.db"), "DATABASE_URL": ""}).stdout.split("\n")
    assert out[0] == "65692924 BODY WASH PERSONAL CARE 1 LUX 1" and out[1] == "250"


def test_alias_bat_buoc_loai_brand_ten_dung_tich(cat):
    import csv
    rows = list(csv.DictReader(open(os.path.join(os.path.dirname(__file__), "..", "data", "sku_catalog.csv"), encoding="utf-8")))
    assert all(r["aliases"] for r in rows)
    clear = next(r for r in rows if r["brand"] == "CLEAR" and "630" in r["name"] and "Dầu Gội" in r["name"])
    assert clear["aliases"].split("|")[0].lower().startswith("dầu gội clear ") and clear["aliases"].split("|")[0].lower().endswith("630g")
    assert sum(len(r["aliases"].split("|")) for r in rows) / len(rows) >= 5


def test_alias_bat_buoc_nhan_ra_dung_sku(cat):
    import csv
    rows = list(csv.DictReader(open(os.path.join(os.path.dirname(__file__), "..", "data", "sku_catalog.csv"), encoding="utf-8")))
    miss = [r["name"] for r in rows if cat.match(canon_tokens(normalize(r["aliases"].split("|")[0])))["sku_id"] != r["sku_id"]]
    assert miss == []


def test_ten_ngan_khong_hoa_voi_ten_dai(cat):
    """"thảo dược 630g" là tập con của "9 thảo dược cổ truyền 630g": SKU tên sát câu nói nhất phải thắng, không bị hạ conf vì hoà."""
    m = cat.match(canon_tokens(normalize("dầu gội clear thảo dược 630g")))
    assert m["sku_name"] == "CLEAR Dầu Gội Thảo Dược 630G" and m["conf"] >= 0.8
