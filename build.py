"""Собирает один офлайн-файл из src/ и vendor/. Запуск: py -I -X utf8 build.py"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "Prezentatsiya-sebestoimost.html"


def read(rel):
    return (SRC / rel).resolve().read_text(encoding="utf-8")


def inline_script(match):
    code = read(match.group(1))
    if "</script" in code.lower():
        raise SystemExit(f"'</script' inside {match.group(1)} would break the page")
    return "<script>\n" + code + "\n</script>"


html = read("index.html")
html = html.replace('<link rel="stylesheet" href="style.css">', "<style>\n" + read("style.css") + "</style>")
html = re.sub(r'<script src="([^"]+)"></script>', inline_script, html)
OUT.write_text(html, encoding="utf-8", newline="\n")
(ROOT / "index.html").write_text(html, encoding="utf-8", newline="\n")  # тот же файл, его отдаёт GitHub Pages
print(f"{OUT.name}: {OUT.stat().st_size / 1024:.0f} KB")
