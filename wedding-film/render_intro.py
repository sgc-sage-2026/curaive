"""식전영상 전주(0:00-0:10): 타원 창이 열리며 푸른 꽃 속으로 들어간다.
실행: python3 wedding-film/render_intro.py [출력.mp4]   (opencv-python-headless, numpy, pillow, ffmpeg 필요)"""
import subprocess, sys
from multiprocessing import Pool
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
W, H, FPS, DUR = 1920, 1080, 30, 10.0
LINES = ["우리 둘만 알던", "정원이 있습니다"]
BROWN = np.array([60, 48, 37], np.float32)       # 표지 바탕색 (RGB)
ZOOM = (2.0, 5.2)                                # 카메라가 들어가는 구간(초). 창보다 먼저 끝나야 그림 밖이 안 보임
OPEN = (2.2, 6.2)                                # 창이 열리는 구간(초)
CAPTION = (5.6, 6.8, 9.0, 9.7)                   # 자막 등장 시작/끝, 퇴장 시작/끝
OVAL = (0.325, 0.358)                            # 그림 크기 대비 타원 반지름

cv2.setNumThreads(1)
ART = np.asarray(Image.open(HERE.parent / "표지.png").convert("RGB"))
AH, AW = ART.shape[:2]
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)


def ease(t, a, b):
    x = min(max((t - a) / (b - a), 0), 1)
    return x * x * x * (x * (6 * x - 15) + 10)


def caption_mask():
    font = ImageFont.truetype(str(HERE / "fonts/Hahmlet.ttf"), 64)
    font.set_variation_by_axes([400])
    im = Image.new("L", (W, H))
    d = ImageDraw.Draw(im)
    for i, s in enumerate(LINES):
        d.text((170, 480 + i * 104), s, font=font, fill=255)
    return np.asarray(im, np.float32)[..., None] / 255


TEXT = caption_mask()
NOISE = np.random.default_rng(1).normal(0, 1.6, (12, H, W, 1)).astype(np.float32)


def frame(n):
    t = n / FPS
    p, z = ease(t, *OPEN), ease(t, *ZOOM)
    # 카메라: 타원 안 구도 -> 윗꽃이 오른쪽에 오는 가로 화면. 전 구간 아주 느린 줌.
    s0, s1 = 1208 / AH, W * 1.05 / AW
    s = s0 * (s1 / s0) ** z * (1 + 0.004 * t)
    cy = 0.5 + (0.215 - 0.5) * z
    u = (XX - W / 2) / s + AW * 0.5
    v = (YY - H / 2) / s + AH * cy
    # 바람: 뿌리는 고정, 위로 갈수록 크게 흔들림
    h = np.clip(1 - v / AH, 0, 1) ** 1.3
    ph = u / AW * 1.6 + v / AH * 1.2
    u = u + h * (46 * np.sin(1.5 * t - ph) + 14 * np.sin(2.9 * t - 2 * ph))
    v = v + h * 12 * np.sin(1.9 * t - ph)
    img = cv2.remap(ART, u.astype(np.float32), v.astype(np.float32),
                    cv2.INTER_LINEAR if s > .6 else cv2.INTER_AREA,
                    borderMode=cv2.BORDER_REFLECT_101).astype(np.float32)
    # 타원 창
    g = s0 * (6.5 ** p)
    rx, ry = OVAL[0] * AW * g, OVAL[1] * AH * g
    d = np.sqrt(((XX - W / 2) / rx) ** 2 + ((YY - H / 2) / ry) ** 2)
    m = np.clip((1 - d) * min(rx, ry) / (1.5 + 30 * p) + .5, 0, 1)[..., None]
    img = BROWN + (img - BROWN) * m
    a = ease(t, *CAPTION[:2]) * (1 - ease(t, *CAPTION[2:]))
    if a:
        img += (BROWN - img) * TEXT * a
    img *= ease(t, 0, 1.2)
    # 약한 종이 질감(그라데이션 띠 방지)
    return np.clip(img + NOISE[n * 5 % 12], 0, 255).astype(np.uint8).tobytes()


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else str(HERE / "01-intro.mp4")
    ff = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
         "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-crf", "16",
         "-preset", "fast", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709",
         "-color_trc", "bt709", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
    with Pool(4) as pool:
        for b in pool.imap(frame, range(int(DUR * FPS)), chunksize=4):
            ff.stdin.write(b)
    ff.stdin.close()
    sys.exit(ff.wait())
