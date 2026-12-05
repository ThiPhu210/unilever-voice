import csv
import os
from rapidfuzz import fuzz
from .normalize import strip_accents
from .tokens import canon_tokens, SIZE_RE
from .brands import vi_text, brand_variants, BRAND_VI
from .phonetics import fold
from .normalize import normalize
import re

BO = fold(["bo"])[0]   # token "bộ" sau khi gộp âm


def make_sku_id(name: str) -> str:
    """Tạo mã SKU ổn định từ tên: bỏ dấu, chữ thường, nối bằng dấu gạch ngang."""
    return re.sub(r"[^a-z0-9.]+", "-", strip_accents(name.lower())).strip("-")


_UNIT_GROUP = {"g": "mass", "ml": "mass", "kg": "kilo", "l": "kilo"}   # g ~ ml, kg ~ l (nước giặt/dầu gội ghi ml hay g tuỳ nhãn)


def _size_rel(a: str, b: str) -> str | None:
    """Quan hệ giữa dung tích nghe được `b` và dung tích alias `a` khi KHÔNG bằng nhau:
    'unit' = cùng con số, khác g/ml (610ml ~ 610g); 'mag' = cùng chữ số có nghĩa, lệch bậc 10 hoặc 1000 (500ml ~ 50ml, 230 lít ~ 230ml); None = khác hẳn."""
    ma, mb = SIZE_RE.match(a), SIZE_RE.match(b)
    if not (ma and mb):
        return None
    f = lambda x: float(x.replace(",", "."))
    same_group = _UNIT_GROUP.get(ma.group(2)) == _UNIT_GROUP.get(mb.group(2))
    if same_group and f(ma.group(1)) == f(mb.group(1)):
        return "unit"
    sig = lambda x: x.replace(".", "").replace(",", "").strip("0")
    # lệch bậc 10 cùng nhóm (500ml~50ml), hoặc nói "lít" cho "ml" (230 lít ~ 230ml: lệch 1000 lần) khi có >=2 chữ số có nghĩa
    if sig(ma.group(1)) == sig(mb.group(1)) and (same_group or len(sig(ma.group(1))) >= 2):
        return "mag"
    return None


class Catalog:
    def __init__(self, path: str | None = None):
        path = path or os.getenv(
            "SKU_CATALOG",
            os.path.join(os.path.dirname(__file__), "..", "..", "data", "sku_catalog.csv"),
        )
        self.skus: dict[str, dict] = {}
        barcodes: dict[str, str] = {}
        self.rows: list[dict] = []
        # (sku_id, alias_words, alias_size). alias_words là KHOÁ ÂM (phonetics.fold), không phải chữ gốc: "xăn nai" và "săn lai" cùng khoá.
        self.index: list[tuple[str, str, str | None]] = []
        with open(path, encoding="utf-8") as f:
            for row in csv.DictReader(f):
                # CSV chỉ cần 2 cột: name, aliases. sku_id (nếu có) được giữ; không có thì sinh từ tên. Cột barcode là tuỳ chọn.
                row["name"] = row["name"].strip()
                row["sku_id"] = (row.get("sku_id") or "").strip() or make_sku_id(row["name"])
                row["unit"] = row.get("unit") or ""
                row["aliases"] = row.get("aliases") or ""
                row["barcode"] = (row.get("barcode") or "").strip()
                if row["sku_id"] in self.skus:
                    raise ValueError(f"Trùng SKU trong catalog: {row['name']}")
                if row["barcode"]:
                    if row["barcode"] in barcodes:
                        raise ValueError(f"Trùng barcode {row['barcode']}: {barcodes[row['barcode']]} / {row['name']}")
                    barcodes[row["barcode"]] = row["name"]
                self.rows.append(row)
                self.skus[row["sku_id"]] = {
                    "sku_id": row["sku_id"], "name": row["name"], "unit": row["unit"], "barcode": row["barcode"],
                    # Cột tuỳ chọn. premium: có chữ "premium" (hoặc 1/true/x/yes/có) = SKU premium, trống = không phải.
                    "premium": (row.get("premium") or "").strip().lower() in ("1", "true", "x", "yes", "có", "premium"),
                    "item_code": (row.get("item_code") or "").strip(), "ps_category": (row.get("ps_category") or "").strip(),
                    "bu": (row.get("bu") or "").strip(), "brand": (row.get("brand") or "").strip(),
                }
                row["premium"] = int(self.skus[row["sku_id"]]["premium"])
                aliases = [a for a in row["aliases"].split("|") if a.strip()] + [row["name"]]
                seen: set[tuple[str, str | None]] = set()
                for a in aliases:
                    # Mỗi alias có tên brand Latin được nhân thêm bản theo cách đọc gốc tiếng Việt ("clear" -> "co lia"); giọng vùng miền
                    # không nhân thêm mà do fold() gộp lúc lập chỉ mục + lúc so khớp, nên nhiều bản trùng khoá và bị bỏ ở `seen`.
                    for text in [a, *brand_variants(normalize(a))]:
                        toks = canon_tokens(text)
                        size = next((t for t in toks if SIZE_RE.match(t)), None)
                        words = " ".join(fold([t for t in toks if not SIZE_RE.match(t)]))
                        # Khoá bỏ qua thứ tự từ: "dầu gội clear X" và "clear dầu gội X" chấm điểm y hệt (token_set/token_sort), giữ bản đầu cho nhỏ chỉ mục
                        key = (" ".join(sorted(words.split())), size)
                        if key not in seen:
                            seen.add(key)
                            self.index.append((row["sku_id"], words, size))

    def export_payload(self) -> dict:
        """Chỉ mục đã dựng sẵn cho app (on-device parser): app chỉ cần so khớp, không phải chạy lại brands/fold lúc nạp.
        `version` đổi khi danh mục/alias/luật phiên âm đổi -> app tải lại. `hotwords`: từ gợi ý cho bộ nhận dạng giọng nói của HĐH."""
        import hashlib, json
        skus = [{"sku_id": s["sku_id"], "name": s["name"], "unit": s["unit"], "barcode": s["barcode"], "premium": s["premium"]} for s in self.skus.values()]
        index = [[a, b, c] for a, b, c in self.index]
        brands = [v[0] for v in BRAND_VI.values()]
        phrases = ["vậy mình chốt", "nghìn đồng", "ki lô gam", "mi li lít", "gam"]
        body = {"skus": skus, "index": index, "hotwords": brands + phrases}
        version = hashlib.sha1(json.dumps(body, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:12]
        return {"version": version, **body}

    def hotwords(self) -> str:
        """Chuỗi gợi ý cho ASR (initial_prompt) để nghe đúng tên SKU, viết theo cách đọc tiếng Việt (brand theo âm, dung tích bằng chữ)."""
        return ", ".join(vi_text(s["name"]) for s in self.skus.values())

    def _rows(self) -> list:
        """Dòng chỉ mục kèm giá trị tính sẵn (sắp từ, bản dính liền, tập từ, có chữ "bộ"): dựng một lần, dùng cho mọi lần match."""
        if getattr(self, "_prep", None) is None or len(self._prep) != len(self.index):
            self._prep = []
            for sku_id, a_words, a_size in self.index:
                ws = a_words.split()
                self._prep.append((sku_id, a_words, a_size, " ".join(sorted(ws)), a_words.replace(" ", ""), set(ws), BO in ws))
        return self._prep

    def match(self, words: list[str]) -> dict:
        # Có thể có NHIỀU "size" trong một dòng khi ASR chèn rác ("1 .5Kg BS ngừa sâu răng 100g"): chỉ cần MỘT size
        # khớp với alias là đủ (không phạt); chỉ phạt khi KHÔNG size nào khớp. Trước đây chỉ lấy size đầu tiên -> rác thắng.
        sizes = [w for w in words if SIZE_RE.match(w)]
        size = sizes[-1] if sizes else None   # size "chính" = size cuối (mẫu câu: số lượng, tên, dung tích)
        plain = fold([w for w in words if not SIZE_RE.match(w)])   # cùng khoá âm với chỉ mục: bất kể giọng vùng miền
        ordered = " ".join(plain)
        sorted_ = " ".join(sorted(plain))
        compact = ordered.replace(" ", "")

        best: dict[str, float] = {}
        near: set[str] = set()   # SKU đang được chấm điểm với dung tích chỉ 'gần đúng' lệch bậc 10 (luôn cần xác nhận)
        q_set = set(plain)
        extra: dict[str, int] = {}   # số từ của alias tốt nhất MÀ CÂU NÓI KHÔNG CÓ (0 = câu nói bao trọn tên SKU)
        size_cache: dict[str, tuple[float, str | None]] = {}   # a_size -> (hệ số phạt, quan hệ): chỉ vài giá trị khác nhau trên cả chỉ mục
        for sku_id, a_words, a_size, a_sorted, a_compact, a_set, a_bo in self._rows():
            s = 0.6 * fuzz.token_set_ratio(sorted_, a_sorted) + 0.4 * fuzz.token_sort_ratio(sorted_, a_sorted)
            s = max(s, fuzz.ratio(compact, a_compact))
            if a_bo and BO not in q_set:
                s -= 6.0   # SKU "bộ 2/bộ 3" chỉ chọn khi câu nói có chữ "bộ"; không nói thì là 1 cây/1 cái (SKU lẻ)
            if sizes:
                if a_size is None:
                    s *= 0.9
                elif a_size not in sizes:
                    # ASR hay đọc lệch đúng một bậc 10 ("năm trăm" thay "năm mươi": 500ml/50ml) -> phạt nhẹ, vẫn bị đánh dấu cần xác nhận
                    if a_size not in size_cache:
                        rels = {_size_rel(a_size, z) for z in sizes}
                        rel = "unit" if "unit" in rels else "mag" if "mag" in rels else None
                        size_cache[a_size] = ({"unit": 0.92, "mag": 0.85}.get(rel, 0.6), rel)
                    s *= size_cache[a_size][0]
                    rel = size_cache[a_size][1]
            if s > best.get(sku_id, -1.0):
                best[sku_id] = s
                extra[sku_id] = len(a_set - q_set)
                (near.add if sizes and a_size is not None and a_size not in sizes and rel == "mag" else near.discard)(sku_id)

        ranked = sorted(best.items(), key=lambda x: -x[1])
        top, top_s = ranked[0]
        second_s = ranked[1][1] if len(ranked) > 1 else 0.0
        conf = top_s / 100.0
        # hai SKU quá sát nhau => mơ hồ. Trừ khi SKU đầu khớp TRỌN câu nói (không thừa từ) còn SKU kế còn thừa từ:
        # "thảo dược 630g" ⊂ "9 thảo dược cổ truyền 630g" -> câu nói là tên SKU ngắn, không phải mơ hồ.
        exact = len(ranked) > 1 and extra[top] == 0 and extra[ranked[1][0]] > 0
        if top_s - second_s < 4 and not exact:
            conf = min(conf, 0.6)
        if top in near:           # dung tích nghe lệch bậc 10 (500ml/50ml): luôn để người xác nhận
            conf = min(conf, 0.8)
        return {
            "sku_id": top,
            "sku_name": self.skus[top]["name"],
            "conf": round(conf, 3),
            "candidates": [
                {"sku_id": k, "name": self.skus[k]["name"], "score": round(v, 1)}
                for k, v in ranked[:3]
            ],
        }