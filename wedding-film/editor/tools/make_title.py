"""'our wedding day' 필기 획 데이터 생성 (Parisienne, OFL). 결과: src/title-data.js
글자 윤곽선 + 사람이 쓰는 순서대로 이은 펜 중심선. 필요: numpy pillow scikit-image fonttools
실행: python3 make_title.py Parisienne-Regular.ttf"""
import sys, json, heapq
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import convolve, label, gaussian_filter1d
from skimage.morphology import skeletonize
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

TTF, TEXT, SZ = sys.argv[1], "our wedding day", 400
f = ImageFont.truetype(TTF, SZ)
im = Image.new("L", (int(f.getlength(TEXT)) + 160, 620))
ImageDraw.Draw(im).text((80, 40), TEXT, font=f, fill=255)
sk = skeletonize(np.asarray(im) > 127)
nb = convolve(sk.astype(int), np.ones((3, 3)), mode="constant") - 1
lb, n = label(sk & ((nb == 1) | (nb >= 3)), np.ones((3, 3)))
N = sorted(tuple(np.argwhere(lb == i).mean(0).round().astype(int)[::-1]) for i in range(1, n + 1))
a = lambda x, y: (x / 2, y / 2)
b = lambda x, y: ((x + 1637) / 2, y / 2)
c = lambda x, y: ((x + 3314) / 2, y / 2)
STROKES = [
    [0, a(225, 816), 1, a(397, 600), a(363, 537), a(318, 600), 1, 2], [3, 2, a(495, 812), 4], [6, 4, a(665, 808), 8],
    [10, 8, a(917, 635), a(890, 820), 13], None,
    [15, a(1300, 804), 16], [17, 16, a(1455, 804), 19, 18, a(1623, 600), a(1608, 543), a(1583, 600), 18, 19, 20, 21, 23,
     b(140, 693), b(242, 590), b(205, 538), b(90, 610), 23, 22, b(115, 822), 24],
    [26, b(497, 531), 24, b(390, 800), 25], [28, 26, 25, b(560, 789), 27],
    [30, b(860, 531), 27, b(750, 800), 29], [32, 30, 29, b(920, 789), 31],
    [33, 31, b(1055, 798), b(1303, 537), 37, 35], [37, 38, b(1447, 554), b(1404, 790), b(1435, 827), 39],
    [45, c(100, 549), 39, b(1645, 819), 42, 44],
    [46, 45, 44, 43, 40, b(1640, 1030), b(1500, 1158), b(1460, 1090), b(1600, 930), 40, 43, c(150, 800), 47], [36, 34], None,
    [49, c(687, 531), c(512, 715), c(575, 800), 48], [51, 49, 48, c(750, 789), 50],
    [53, c(1045, 550), 50, c(910, 816), 52], [54, 53, 52, c(1090, 798), 55], [56, 55, c(1265, 795), 60, 62],
    [64, 62, 58, 57, c(1250, 1010), c(1120, 1158), c(1078, 1110), c(1200, 945), 57, 58, 59, 66],
]
PX = np.argwhere(sk)
def snap(p):
    x, y = N[p] if isinstance(p, int) else p
    return tuple(PX[((PX - [y, x]) ** 2).sum(1).argmin()])
def route(s, t):
    q, D, prev = [(0, s)], {s: 0}, {}
    while q:
        d, u = heapq.heappop(q)
        if u == t: break
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                v = (u[0] + dy, u[1] + dx)
                if (dy or dx) and sk[v] and d + (dy * dy + dx * dx) ** .5 < D.get(v, 1e9):
                    D[v] = d + (dy * dy + dx * dx) ** .5; prev[v] = u; heapq.heappush(q, (D[v], v))
    o = [t]
    while o[-1] != s: o.append(prev[o[-1]])
    return o[::-1]
out = []
for st in STROKES:
    if st is None: out.append(None); continue
    w = [snap(p) for p in st]; path = [w[0]]
    for s, t in zip(w, w[1:]): path += route(s, t)[1:]
    p = np.array(path, float)[:, ::-1]
    p = gaussian_filter1d(p, 3, axis=0, mode="nearest")
    out.append(np.round(np.vstack([p[::4], p[-1:]]) - [80, 40 + f.getmetrics()[0]], 1).ravel().tolist())
# 글자 윤곽선 (원점 = 글줄 기준선 왼쪽)
tt = TTFont(TTF); gs = tt.getGlyphSet(); cm = tt.getBestCmap(); k = SZ / tt["head"].unitsPerEm; d = ""
for i, ch in enumerate(TEXT):
    pen = SVGPathPen(gs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
    gs[cm[ord(ch)]].draw(TransformPen(pen, (k, 0, 0, -k, f.getlength(TEXT[:i + 1]) - f.getlength(ch), 0))); d += pen.getCommands()
j = json.dumps({"size": SZ, "width": round(f.getlength(TEXT)), "glyph": d, "strokes": out}, separators=(",", ":"))
Path(__file__).parent.parent.joinpath("src/title-data.js").write_text("const TITLE_DATA=" + j + ";\n")
if len(sys.argv) > 2:
    im = im.convert("RGB"); dr = ImageDraw.Draw(im); g = np.random.default_rng(2)
    for s in out:
        if s: dr.line([(s[i] + 80, s[i + 1] + 40 + f.getmetrics()[0]) for i in range(0, len(s), 2)], fill=tuple(int(x) for x in g.integers(30, 220, 3)), width=7)
    im.save(sys.argv[2])
