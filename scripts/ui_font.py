"""Check the UI font subset, optionally extending it from the local OFL source.

Usage: python3 scripts/ui_font.py [path/to/LXGW975YuanSC-700W.ttf]
Needs fontTools with WOFF2 support for regeneration and inspection only.
No dependency on the user's installed fonts at runtime.
"""
import base64
import io
from pathlib import Path
import re
import sys
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

SRC = Path(__file__).resolve().parents[1] / "frontend/src"
CSS = SRC / "design.css"
FONT = re.compile(r'(@font-face\{font-family:KerisOptE1;src:url\(data:font/woff2;base64,)([\w+/=]+)')
def required():
    texts = (p.read_text() for p in SRC.iterdir() if p.suffix in {'.ts','.js'})
    return set(map(ord,re.findall(r'[\u3001-\u9fff\uff01-\uffef\u2026]', '\n'.join(texts))))

def read_font():
    data = FONT.search(CSS.read_text())
    if not data:
        raise SystemExit("Cannot find the regular 700W font")
    return TTFont(io.BytesIO(base64.b64decode(data[2])))

def rebuild(old, source_path):
    # Preserve the approved regular weight, original advance and metrics.
    source = TTFont(source_path)
    if source['OS/2'].usWeightClass != 700 or "975 Yuan SC" not in source['name'].getDebugName(1):
        raise SystemExit("Use the same LXGW 975 Yuan SC 700W upstream font")
    target = set(old.getBestCmap()) | required()
    lookup = source.getBestCmap()
    if not target <= set(lookup):
        raise SystemExit("Source is missing " + ''.join(map(chr,sorted(target-set(lookup)))))
    units = old['head'].unitsPerEm
    scale = units/source['head'].unitsPerEm
    glyphs = source.getGlyphSet()
    cmap = {code:f'uni{code:04X}' for code in sorted(target)}
    outlines = {'.notdef':TTGlyphPen(None).glyph()}
    metrics = {'.notdef':(units,0)}
    for code,name in cmap.items():
        glyph = glyphs[lookup[code]]
        recording = DecomposingRecordingPen(glyphs)
        glyph.draw(recording)
        pen = TTGlyphPen(None)
        recording.replay(TransformPen(pen,(scale,0,0,scale,0,0)))
        result = pen.glyph()
        result.recalcBounds(None)
        if code in old.getBestCmap():
            original=old['glyf'][old.getBestCmap()[code]]
            if result.coordinates != original.coordinates:
                raise SystemExit(f"Outline drift at {name}")
        outlines[name] = result
        metrics[name] = (round(glyph.width*scale),result.xMin)
    builder=FontBuilder(units,isTTF=True)
    builder.setupGlyphOrder(list(outlines))
    builder.setupCharacterMap(cmap)
    builder.setupGlyf(outlines)
    builder.setupHorizontalMetrics(metrics)
    builder.setupHorizontalHeader(ascent=old['hhea'].ascent,descent=old['hhea'].descent)
    builder.setupOS2(**{k:getattr(old['OS/2'],k) for k in
                         ('sTypoAscender','sTypoDescender','usWinAscent','usWinDescent','usWeightClass')})
    builder.font['name'] = old['name']
    builder.setupPost()
    builder.setupMaxp()
    builder.font.recalcTimestamp=False
    builder.font['head'].created=old['head'].created
    builder.font['head'].modified=old['head'].modified
    builder.font.flavor = 'woff2'
    output = io.BytesIO()
    builder.save(output)
    encoded = base64.b64encode(output.getvalue()).decode('ascii')
    CSS.write_text(FONT.sub(lambda m:m[1]+encoded, CSS.read_text(), count=1))

if __name__=='__main__':
    if len(sys.argv)==2:
        rebuild(read_font(),sys.argv[1])
    font=read_font()
    missing=required()-set(font.getBestCmap())
    if missing:
        raise SystemExit(f"Missing {len(missing)} glyphs: "+''.join(map(chr,sorted(missing))))
    print(f"PASS {len(required())} UI glyphs in 975 Yuan regular 700W, {len(font.getBestCmap())} total")
