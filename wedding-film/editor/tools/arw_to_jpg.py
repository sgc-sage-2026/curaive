"""소니 ARW -> JPG. 색은 카메라가 만든 미리보기에서, 선명도는 RAW 원본에서 가져온다.
실행: python3 arw_to_jpg.py 저장폴더 002.ARW 003.ARW ...   (필요: rawpy opencv-python-headless pillow)"""
import io, re, sys
from pathlib import Path
import cv2, numpy as np, rawpy
from PIL import Image, ImageOps

for f in sys.argv[2:]:
    with rawpy.imread(f) as r:
        th = ImageOps.exif_transpose(Image.open(io.BytesIO(r.extract_thumb().data))).convert("RGB")
        im = r.postprocess(use_camera_wb=True, no_auto_bright=True)
    ih, iw = im.shape[:2]; k = round(iw * th.height / th.width)      # 16:9로 찍은 사진은 미리보기 비율에 맞춰 RAW를 자른다
    if k < ih * 0.98: im = im[(ih - k) // 2:(ih - k) // 2 + k]
    W = 2880; H = round(W * im.shape[0] / im.shape[1])
    g = cv2.resize(cv2.cvtColor(im, cv2.COLOR_RGB2GRAY), (W, H), interpolation=cv2.INTER_AREA).astype(np.float32)
    t = np.asarray(th, np.float32); ty = H / W; h = round(t.shape[1] * ty)
    y0 = max(0, (t.shape[0] - h) // 2); t = cv2.resize(t[y0:y0 + h], (W, H), interpolation=cv2.INTER_CUBIC)
    hp = g - cv2.GaussianBlur(g, (0, 0), 1.6)
    d = np.sign(hp) * np.maximum(np.abs(hp) - 1.5, 0)          # 하늘 노이즈는 버리고 윤곽만
    o = np.clip(t + np.clip(d * 0.9, -30, 30)[..., None], 0, 255).astype(np.uint8)
    n = re.findall(r"(\d+)\.ARW$", f, re.I); out = Path(sys.argv[1]) / f"{n[0] if n else Path(f).stem}.jpg"
    Image.fromarray(o).save(out, quality=93); print(out, o.shape[1::-1])
