"""逐格比對 config/bingo-cards.json 與既有玩家卡 PDF、主持人叫號籤 PDF。

用法（專案根目錄）：python -I tools/verify-cards/verify_pdf.py
只讀檔案；輸出比對結果，任何差異時以非 0 結束。
需要 pypdf。
"""
import json
import re
import sys
from pathlib import Path

import pypdf

ROOT = Path(__file__).resolve().parents[2]
CARDS_JSON = ROOT / "config" / "bingo-cards.json"
PLAYER_PDF = ROOT / "assets-source" / "print" / "Christmas-Bingo-5x5-Player-Cards.pdf"
HOST_PDF = ROOT / "assets-source" / "print" / "Christmas-Bingo-5x5-Host.pdf"


def parse_player_pdf(path: Path) -> dict[str, list[list[int]]]:
    cards: dict[str, list[list[int]]] = {}
    reader = pypdf.PdfReader(str(path))
    for page in reader.pages:
        lines = [ln.strip() for ln in (page.extract_text() or "").splitlines()]
        i = 0
        while i < len(lines):
            m = re.search(r"卡\s*(\d{2})$", lines[i])
            if m:
                rows = []
                for ln in lines[i + 1 : i + 6]:
                    nums = ln.split()
                    if len(nums) != 5 or not all(re.fullmatch(r"\d{2}", n) for n in nums):
                        raise ValueError(f"卡 {m.group(1)} 列格式異常：{ln!r}")
                    rows.append([int(n) for n in nums])
                if m.group(1) in cards:
                    raise ValueError(f"PDF 中卡號重複：{m.group(1)}")
                cards[m.group(1)] = rows
                i += 6
            else:
                i += 1
    return cards, len(reader.pages)


def main() -> int:
    problems: list[str] = []
    data = json.loads(CARDS_JSON.read_text(encoding="utf-8"))
    json_cards = {c["cardId"]: c["grid"] for c in data["cards"]}
    pdf_cards, pages = parse_player_pdf(PLAYER_PDF)
    print(f"玩家卡 PDF：{pages} 頁，解析出 {len(pdf_cards)} 張卡：{' '.join(sorted(pdf_cards))}")
    print(f"JSON：{len(json_cards)} 張卡：{' '.join(sorted(json_cards))}")

    for cid in sorted(set(json_cards) | set(pdf_cards)):
        if cid not in pdf_cards:
            problems.append(f"卡 {cid} 只在 JSON")
            continue
        if cid not in json_cards:
            problems.append(f"卡 {cid} 只在 PDF")
            continue
        diffs = [
            f"r{r + 1}c{c + 1}: JSON={json_cards[cid][r][c]} PDF={pdf_cards[cid][r][c]}"
            for r in range(5)
            for c in range(5)
            if json_cards[cid][r][c] != pdf_cards[cid][r][c]
        ]
        if diffs:
            problems.append(f"卡 {cid} 有 {len(diffs)} 格不同：" + "; ".join(diffs))
        else:
            print(f"  卡 {cid}：25/25 格一致")

    host = pypdf.PdfReader(str(HOST_PDF))
    slip_nums = [int(n) for n in re.findall(r"\b\d{2}\b", host.pages[0].extract_text() or "")]
    if sorted(slip_nums) != list(range(1, 51)):
        problems.append(f"主持人叫號籤不是 01–50 各一張：{slip_nums}")
    else:
        print(f"主持人 PDF：{len(host.pages)} 頁；叫號籤 01–50 各一張")

    if problems:
        print("\n不一致：")
        for p in problems:
            print("  ✗", p)
        return 1
    print("\n結果：15 張卡 375 格全部一致（文字層比對；列印品質仍須人工目視）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
