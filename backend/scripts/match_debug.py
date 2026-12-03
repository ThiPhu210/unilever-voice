"""Xem app "nghe" ra SKU nào: python scripts/match_debug.py "dầu gội clear thảo dược sáu trăm ba mươi gam"
In 5 SKU giống nhất kèm điểm, độ tin cậy và alias nào khớp tốt nhất. Dán đúng câu STT (transcript) mà app hiển thị."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rapidfuzz import fuzz
from app.parser import Catalog, parse_transcript
from app.parser.normalize import normalize
from app.parser.phonetics import fold
from app.parser.tokens import canon_tokens, SIZE_RE

cat = Catalog()
for text in sys.argv[1:]:
    print(f"\n>>> {text}")
    toks = canon_tokens(normalize(text))
    print("tokens:", toks)
    plain = fold([w for w in toks if not SIZE_RE.match(w)])
    m = cat.match(toks)
    print(f"match: {m['sku_name']}  conf={m['conf']}")
    rows = {}
    for sid, a, z in cat.index:
        s = 0.6 * fuzz.token_set_ratio(" ".join(sorted(plain)), " ".join(sorted(a.split()))) + 0.4 * fuzz.token_sort_ratio(" ".join(sorted(plain)), " ".join(sorted(a.split())))
        if s > rows.get(sid, (0, ""))[0]:
            rows[sid] = (s, f"{a} [{z}]")
    for sid, (s, a) in sorted(rows.items(), key=lambda x: -x[1][0])[:5]:
        print(f"  {s:5.1f}  {cat.skus[sid]['name']}   <- alias: {a}")
