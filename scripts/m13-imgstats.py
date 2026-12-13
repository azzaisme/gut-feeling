"""M13 image statistics for A/B evidence: clipped/near-white share, mean saturation, mean luma,
and an edge-aliasing score (share of strong 1-px luma steps on high-contrast edges).
Usage: python3 scripts/m13-imgstats.py a.png [b.png ...]  (HUD rows top/bottom 70 px excluded)."""
import sys
import numpy as np
from PIL import Image

def stats(path):
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.float32) / 255.0
    h = im.shape[0]
    m = max(1, h // 10)
    im = im[m:h - m]
    mx = im.max(axis=2)
    mn = im.min(axis=2)
    luma = im @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    sat = np.where(mx > 1e-4, (mx - mn) / np.maximum(mx, 1e-4), 0)
    clipped = float(((im >= 0.98).any(axis=2)).mean())
    white = float(((mn >= 0.9)).mean())
    gx = np.abs(np.diff(luma, axis=1))
    gy = np.abs(np.diff(luma, axis=0))
    # Aliasing proxy: fraction of edge pixels whose step happens in a single pixel (no ramp).
    edges = gx[:, 1:-1] > 0.12
    single = edges & (gx[:, :-2] < 0.03) & (gx[:, 2:] < 0.03)
    alias = float(single.sum() / max(1, edges.sum()))
    return dict(file=path.split('/')[-1], luma=round(float(luma.mean()), 3), sat=round(float(sat.mean()), 3), clipped=round(clipped, 4), nearWhite=round(white, 4), hardEdgeShare=round(alias, 3))

for p in sys.argv[1:]:
    print(stats(p))
