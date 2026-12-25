"""D12：將 assets-source/backgrounds/*.jpeg 轉為正式 WebP（原檔不動）。

輸出：
  public/assets/backgrounds/<name>.webp         1920×1080（正式使用）
  public/assets/backgrounds/full/<name>.webp    原尺寸（選用）
  public/assets/manifest.json                   邏輯鍵 → 檔案，含來源 SHA-256 與處理參數

用法（專案根目錄）：python -I tools/assets/convert_backgrounds.py
可重複執行；相同輸入產生相同設定。
"""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, __version__ as PIL_VERSION

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "assets-source" / "backgrounds"
OUT = ROOT / "public" / "assets" / "backgrounds"
MANIFEST = ROOT / "public" / "assets" / "manifest.json"
TARGET = (1920, 1080)
QUALITY = 85
METHOD = 6

SCENE_KEYS = {
    "scene01-standby-background": "bg.S01",
    "scene03-dining-background": "bg.S03",
    "scene04-bingo-stage": "bg.S04",
    "scene05-zhuyin-stage": "bg.S05",
    "scene06-quiz-stage": "bg.S06",
    "scene07-mystery-stage": "bg.S07",
    "scene08-finale-stage": "bg.S08",
    "scene09-closing-background": "bg.S09",
}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    (OUT / "full").mkdir(parents=True, exist_ok=True)
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else {}
    assets = manifest.get("assets", {})
    for src in sorted(SRC.iterdir()):
        if src.suffix.lower() not in (".jpg", ".jpeg", ".png", ".webp"):
            continue
        key = SCENE_KEYS.get(src.stem)
        if not key:
            print(f"略過未知背景 {src.name}")
            continue
        with Image.open(src) as im:
            fmt = im.format
            im = im.convert("RGB")
            w, h = im.size
            if abs(w / h - 16 / 9) > 0.01:
                raise SystemExit(f"{src.name} 不是 16:9（{w}×{h}），需人工決定裁切")
            main_out = OUT / f"{src.stem}.webp"
            full_out = OUT / "full" / f"{src.stem}.webp"
            im.resize(TARGET, Image.LANCZOS).save(main_out, "WEBP", quality=QUALITY, method=METHOD)
            im.save(full_out, "WEBP", quality=QUALITY, method=METHOD)
        assets[key] = {
            "url": f"assets/backgrounds/{main_out.name}",
            "fullUrl": f"assets/backgrounds/full/{full_out.name}",
            "source": src.relative_to(ROOT).as_posix(),
            "sourceFormat": fmt,
            "sourceSize": [w, h],
            "sourceSha256": sha256(src),
            "outputSize": list(TARGET),
            "outputSha256": sha256(main_out),
            "fullSha256": sha256(full_out),
            "process": f"Pillow {PIL_VERSION}: RGB, LANCZOS resize to {TARGET[0]}x{TARGET[1]}, WebP quality={QUALITY} method={METHOD}",
            "bytes": main_out.stat().st_size,
        }
        print(f"{key}: {src.name} {w}×{h} → {main_out.name} ({main_out.stat().st_size // 1024} KB)")
    manifest = {
        "schemaVersion": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "note": "由 tools/assets/convert_backgrounds.py 產生；缺少的鍵由程式繪製備援。",
        "assets": dict(sorted(assets.items())),
    }
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
