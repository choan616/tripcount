#!/usr/bin/env python3
"""Regenerate all iOS startup PNGs from index.html. Requires Inkscape CLI."""
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
html = (ROOT / 'index.html').read_text()

def from_html(ident):
    return re.search(r'<svg id="' + ident + r'"[^>]*>(.*?)</svg>', html, re.S).group(1)

map_art = from_html('splash-map').replace('data-icon-map transform', 'data-icon-map="" transform')
pin = from_html('splash-pin')
wordmark = from_html('splash-wordmark')
a, b, ww, wh = map(float, re.search(r'<svg id="splash-wordmark"[^>]*viewBox="([^"]+)"', html).group(1).split())
pattern = r'device-width: (\d+)px\) and \(device-height: (\d+)px\) and \(-webkit-device-pixel-ratio: (\d)\).*?href="\./([^"]+)"'
for w, h, ratio, target in re.findall(pattern, html):
    w, h, ratio = int(w), int(h), int(ratio)
    pin_w = 128
    pin_h = pin_w * 384 / 272
    word_w = min(210, w * .65)
    word_h = word_w * wh / ww
    y = (h - pin_h - 12 - word_h) / 2
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w*ratio}" height="{h*ratio}" viewBox="0 0 {w} {h}">
    <svg width="{w}" height="{h}" viewBox="0 0 512 760" preserveAspectRatio="xMidYMid slice">{map_art}</svg>
    <svg x="{(w-pin_w)/2}" y="{y}" width="{pin_w}" height="{pin_h}" viewBox="120 80 272 384">{pin}</svg>
    <svg x="{(w-word_w)/2}" y="{y+pin_h+12}" width="{word_w}" height="{word_h}" viewBox="{a} {b} {ww} {wh}">{wordmark}</svg>
    </svg>'''
    with tempfile.TemporaryDirectory() as tmp:
        source = Path(tmp) / 'splash.svg'
        source.write_text(svg)
        subprocess.run(['inkscape', str(source), '--export-type=png', f'--export-filename={ROOT / "public" / target}'], check=True, stdout=subprocess.DEVNULL)
    print(f'{target}: {w*ratio}×{h*ratio}')
