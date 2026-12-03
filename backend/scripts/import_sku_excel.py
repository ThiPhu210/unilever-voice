"""Dựng data/sku_catalog.csv từ file Excel "Danh sách Sản Phẩm" (sheet OSA của team PS).

Chạy:  cd backend && python scripts/import_sku_excel.py <file.xlsx> [--out data/sku_catalog.csv] [--keep-aliases <csv cũ>]

Cột đọc từ Excel (theo tiêu đề ở dòng có "ITEM CODE"): PS CATEGORY, BU, ITEM CODE, TÊN HÀNG ESS & AUDIT (tên SKU), BRAND, BARCODE,
premium. Cột `premium` có chữ "premium" (không phân biệt hoa thường) = SKU premium; để trống = không phải. Cột "Premium Type" (MT Focus...) KHÔNG dùng.

Tên SKU: bỏ phần quy cách thùng ("/8 chai", "/36 ống", "/84 Dây"...) vì SA bán lẻ từng chai/ống; sửa dính chữ-số ("Mịn Màng150ml"), sửa lỗi gõ tên brand.
Alias: "loại sản phẩm - brand - tên SKU - dung tích" cùng các biến thể (đổi chỗ, bỏ bớt, rút gọn), viết tắt KĐR/BCĐR/SRM/NSM... được bung ra. --keep-aliases (tuỳ chọn) giữ sku_id + alias cũ theo barcode; mặc định KHÔNG dùng.
"""
import argparse
import csv
import os
import re
import sys
import unicodedata

from rapidfuzz import fuzz

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.parser.catalog import make_sku_id  # noqa: E402

COLS = ["name", "aliases", "sku_id", "barcode", "item_code", "ps_category", "bu", "brand", "premium"]
ABBR = {"kđr": "kem đánh răng", "kdr": "kem đánh răng", "bcđr": "bàn chải đánh răng", "srm": "sữa rửa mặt", "dg": "dầu gội",
        "sdt": "sữa dưỡng thể", "nrt": "nước rửa tay", "kcn": "kem chống nắng", "nsm": "nước súc miệng"}
PACK_SUFFIX = re.compile(r"\s*/\s*\d+\s*([^\W\d_]+)\.?(?:\s*(\d+))?\s*$")
CASE_X = re.compile(r"\b\d+\s*[xX]\s*(\d+(?:[.,]\d+)?\s*(?:g|gr|ml|kg|l))\b(?:\s+[^\W\d_]+)?\s*$", re.I)
STRIP_X = re.compile(r"(\d+(?:[.,]\d+)?\s*(?:g|ml))\s*[xX]\s*\d+\s*$", re.I)
GLUED = re.compile(r"(?<=[^\W\d_])(?=\d+(?:[.,]\d+)?\s?(?:g|ml|kg|l)\b)", re.I)
SIZE = re.compile(r"\d+(?:[.,]\d+)?\s?(?:g|gr|ml|kg|l)\b", re.I)


def clean_name(raw: str, brand: str, strip_pack: bool = True) -> str:
    n = re.sub(r"\s+", " ", unicodedata.normalize("NFC", str(raw))).strip()
    unit, m = "", None
    # Quy cách thùng/vỉ không phải tên SKU: "24x(3x1pc) Bộ" = bộ 3 cái; "10x6c/ vỉ" chỉ là quy cách thùng -> bỏ hẳn (không đưa vào tên/alias).
    n = re.sub(r"\s*\d+\s*[xX]\s*\(\s*(\d+)\s*[xX]\s*\d+\s*pc\s*\)\s*b[ộo]\b", r" bộ \1", n, flags=re.I)
    n = re.sub(r"\s*\d+\s*[xX]\s*\d+\s*c\s*/\s*vỉ\b", "", n, flags=re.I)
    if strip_pack:
        m = PACK_SUFFIX.search(n)
        if m:
            unit = m.group(1).lower()
            n = n[:m.start()]
        n = CASE_X.sub(lambda m: m.group(1), n)
        n = STRIP_X.sub(lambda m: m.group(1), n)
        if unit in ("dây", "day"):
            n += " dây"
        elif unit == "bộ" and m and m.group(2):      # bàn chải bộ 3 / bộ 5: số cái trong bộ là thứ phân biệt SKU
            n += f" bộ {m.group(2)}"
    n = re.sub(r"\(\s*(bộ \d+)\s*\)", r"\1", n, flags=re.I)     # "(bộ 2)" -> "bộ 2": ngoặc không có nghĩa khi nói
    n = GLUED.sub(" ", n)
    n = re.sub(r"\bmp\d\b\s*(?=b[ộo]\s*\d)", "", n, flags=re.I)    # "MP2 Bộ 2": MP2 (multipack 2) trùng với "bộ 2"
    n = re.sub(r"anhđào", "anh đào", n, flags=re.I)
    # lỗi gõ tên brand ở từ đầu ("LFEBUOY" -> "LIFEBUOY")
    first, _, rest = n.partition(" ")
    words = {w.upper() for w in brand.replace("'", " ").split()} | {brand.upper(), brand.upper().replace(" ", ""), brand.upper().replace("'", "")}
    if first.upper().replace("'", "") not in {w.replace("'", "") for w in words} and not n.upper().startswith(brand.upper()):
        for b in (brand.replace(" ", ""), brand):
            if fuzz.ratio(first.upper(), b.upper()) >= 80:
                n = f"{b} {rest}"
                break
    if not any(c.islower() for c in re.sub(r"\bbộ \d+|\bdây$", "", n)):        # TOÀN CHỮ HOA -> viết hoa chữ đầu từ, giữ brand + dung tích
        keep = {w.upper() for w in brand.replace("'", " ").split()} | {brand.upper()}
        n = " ".join(w if (w.upper() in keep or SIZE.fullmatch(w) or re.fullmatch(r"[\W\d]+|P/S|BCĐR|KĐR|UV|SPF\d+|\dD", w)) else w.capitalize() for w in n.split())
    return re.sub(r"\s+", " ", n).strip()


TYPO = [("ngănmùi", "ngăn mùi"), ("nướchoa", "nước hoa"), ("caocấp", "cao cấp"), ("kem xã", "kem xả"), ("anhđào", "anh đào")]
ABBR.update({"xbc": "xà bông cục", "dd": "dung dịch", "bccsn": "bàn chải chăm sóc nướu"})
# Loại sản phẩm (cụm dài trước). Dùng để tách "loại - brand - tên - dung tích" cho alias.
TYPES = ["bàn chải chăm sóc nướu", "bàn chải đánh răng", "kem đánh răng", "nước súc miệng", "nước rửa tay", "nước tẩy trang", "sữa rửa mặt",
         "sữa dưỡng thể", "sữa dưỡng ẩm", "kem chống nắng", "kem chống lão hóa", "kem ngăn mùi", "xịt ngăn mùi", "xịt khử mùi", "xịt dưỡng tóc",
         "xịt thơm", "lăn khử mùi", "lăn ngăn mùi", "tẩy da chết", "dung dịch", "xà bông cục", "xà phòng", "nước hoa hồng", "kem rửa mặt",
         "kem dưỡng", "kem xả", "kem ủ", "sữa tắm", "dầu gội", "dầu xả", "tinh chất", "serum", "bàn chải", "gel"]


def expand(name: str) -> str:
    out = " ".join(ABBR.get(w.lower(), w) for w in name.split())
    for a, b in TYPO:
        out = re.sub(re.escape(a), b, out, flags=re.I)
    return out


def split_parts(name: str, brand: str) -> tuple[str, str, str, str]:
    """(loại sản phẩm, brand, tên SKU, dung tích) từ tên đã bung viết tắt. Thiếu phần nào trả chuỗi rỗng."""
    toks = expand(name).split()
    norm = lambda t: t.lower().replace("'", "")
    b_words = [norm(w) for w in brand.replace("'", "").split()]
    for variant in (b_words, ["".join(b_words)]):         # "close up" hoặc "closeup"
        n = len(variant)
        k = next((i for i in range(len(toks) - n + 1) if [norm(t) for t in toks[i:i + n]] == variant), None)
        if k is not None:
            del toks[k:k + n]
            break
    size = next((t for t in reversed(toks) if SIZE.fullmatch(t)), "")
    if size:
        toks.remove(size)
    low = " ".join(toks).lower()
    typ = next((t for t in TYPES if t in low), "")
    if typ:
        i = low.index(typ)
        before, after = low[:i].split(), low[i + len(typ):].split()
        toks = toks[:len(before)] + toks[len(before) + len(typ.split()):]
    return typ, brand.replace("'", ""), " ".join(toks), size


def gen_aliases(name: str, brand: str, limit: int = 14) -> list[str]:
    """Alias theo cách SA nói: "loại sản phẩm - brand - tên SKU - dung tích" ("dầu gội CLEAR 9 thảo dược cổ truyền 630g", BẮT BUỘC có),
    kèm đổi chỗ brand/loại, bỏ loại, bỏ brand, bỏ dung tích, tên SKU rút gọn và bản đã bung viết tắt."""
    name = re.sub(r"[()]", "", name)           # alias là lời nói: không có ngoặc đơn
    name = re.sub(r"\s+[xX]\s?(\d+)\b(?!\s*[xX\d])", r" bộ \1", name)   # "(x2)" = bộ 2: SA nói "bộ 2", không nói "x2"
    # Số cây/cái trong thùng ("48 Cây", "12cây", "1c") không ai nói: không có "bộ 2" thì hiểu là 1 cây. Tên SKU vẫn giữ nguyên.
    name = re.sub(r"\s+\d+\s*(?:cây|cái|c)\b\.?", "", name, flags=re.I).strip()
    typ, b, d, z = split_parts(name, brand)
    d3 = " ".join(d.split()[:3])
    short = "bàn chải" if typ == "bàn chải đánh răng" else typ     # SA hay nói "bàn chải" thay vì "bàn chải đánh răng"
    cands = [
        [typ, b, d, z],            # loại - brand - tên - dung tích
        [b, typ, d, z],
        [short, b, d, z],
        [typ, d, b, z],
        [b, d, z],
        [typ, d, z],
        [typ, b, d],
        [b, d],
        [typ, b, d3, z],           # tên SKU rút gọn 3 từ
        [b, d3, z],
        [typ, b, z],
        [b, typ, z],
        [expand(name)],
    ]
    seen, out = {name.lower()}, []
    for c in cands:
        a = " ".join(w for w in c if w).strip()
        if a and a.lower() not in seen and (d or len(c) <= 3 or c is cands[-1]):
            seen.add(a.lower())
            out.append(a)
    return out[:limit]


def read_excel(path: str) -> list[dict]:
    import openpyxl   # chỉ script import cần; test (CI) chỉ import clean_name/gen_aliases nên không bắt buộc cài
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.worksheets[0]
    head, out = None, []
    for r in ws.iter_rows(values_only=True):
        if head is None:
            if r and "ITEM CODE" in [str(c).strip().upper() for c in r if c]:
                head = {str(c).strip().upper(): i for i, c in enumerate(r) if c}
            continue
        g = lambda k: (r[head[k]] if k in head and head[k] < len(r) else None)
        if not g("BARCODE") or not g("TÊN HÀNG ESS & AUDIT"):
            continue
        out.append({"cat": str(g("PS CATEGORY") or "").strip(), "bu": str(g("BU") or "").strip(),
                    "item": str(g("ITEM CODE") or "").strip(), "raw": g("TÊN HÀNG ESS & AUDIT"),
                    "brand": str(g("BRAND") or "").strip(), "barcode": str(g("BARCODE")).strip(),
                    "premium": "1" if "premium" in str(g("PREMIUM") or "").lower() else ""})
    if head is None:
        raise SystemExit("Không thấy dòng tiêu đề có cột ITEM CODE")
    return out


def build(xlsx: str, keep: str | None) -> list[dict]:
    old: dict = {}
    if keep and os.path.exists(keep):   # CHỈ khi cần: sku_id/alias cũ theo barcode (mặc định không dùng: barcode có thể đã gán sang sản phẩm khác)
        old = {r["barcode"].strip(): r for r in csv.DictReader(open(keep, encoding="utf-8")) if r.get("barcode")}
    rows = read_excel(xlsx)
    names = [clean_name(r["raw"], r["brand"]) for r in rows]
    low = [n.lower() for n in names]
    dup = {n.lower() for n in names if low.count(n.lower()) > 1}
    res, used_ids = [], set()
    for r, name in zip(rows, names):
        if name.lower() in dup:      # hai dòng Excel cùng tên sau khi bỏ quy cách thùng (chai/túi...): thêm dạng đóng gói để phân biệt
            m = PACK_SUFFIX.search(re.sub(r"\s+", " ", str(r["raw"])).strip())
            name = f"{name} ({m.group(1).lower()})" if m else clean_name(r["raw"], r["brand"], strip_pack=False)
        o = old.get(r["barcode"])
        sku_id = (o or {}).get("sku_id") or make_sku_id(name)
        if sku_id in used_ids:
            sku_id = f"{sku_id}-{r['item']}"
        used_ids.add(sku_id)
        aliases = [a for a in ((o or {}).get("aliases") or "").split("|") if a] + gen_aliases(name, r["brand"])
        res.append({"name": name, "aliases": "|".join(dict.fromkeys(aliases)), "sku_id": sku_id, "barcode": r["barcode"],
                    "item_code": r["item"], "ps_category": r["cat"], "bu": r["bu"], "brand": r["brand"], "premium": r["premium"]})
    # Bỏ alias mơ hồ: tập từ của alias nằm trọn trong tên/alias bắt buộc của SKU khác -> hai SKU hoà điểm.
    # Ngoại lệ: SKU kia chỉ HƠN ở từ chỉ bộ ("bộ 2", "bộ 3"...) -> không nói "bộ" nghĩa là bản 1 cái, SKU ngắn hơn thắng.
    # Alias đầu tiên (loại - brand - tên - dung tích) luôn giữ.
    tk = lambda t: set(re.findall(r"\w+", t.lower()))
    PACK = {"bộ", "vỉ", "combo", "lố"}
    full = [tk(d["name"]) | tk(d["aliases"].split("|")[0]) for d in res]

    def tie(a: set, j: int) -> bool:
        if not a <= full[j]:
            return False
        extra = full[j] - a
        return not (extra & PACK and all(w in PACK or w.isdigit() for w in extra))

    for i, d in enumerate(res):
        al = d["aliases"].split("|") if d["aliases"] else []
        keep_ = [a for k, a in enumerate(al) if k == 0 or not any(j != i and tie(tk(a), j) for j in range(len(res)))]
        d["aliases"] = "|".join(keep_)
    return res


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("xlsx")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "data", "sku_catalog.csv"))
    ap.add_argument("--keep-aliases", help="CSV catalog cũ: SKU trùng barcode giữ sku_id + alias")
    a = ap.parse_args()
    data = build(a.xlsx, a.keep_aliases)
    with open(a.out, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, COLS)
        w.writeheader()
        w.writerows(data)
    print(f"{len(data)} SKU -> {a.out} (premium: {sum(1 for d in data if d['premium'])})")
