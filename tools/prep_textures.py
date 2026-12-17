"""Build the planet textures for the app from the downloaded source maps."""
import os, sys
import numpy as np
from PIL import Image, ImageFilter
Image.MAX_IMAGE_PIXELS = None
SRC, OUT = sys.argv[1], sys.argv[2]
W, H = 2048, 1024

def save(img, name, q=88):
    img.save(os.path.join(OUT, name), quality=q, optimize=True, progressive=True)
    print(name, img.size, os.path.getsize(os.path.join(OUT, name)) // 1024, "KB")

for planet, f in [("mercury", "sss_2k_mercury.jpg"), ("venus", "sss_2k_venus_atmosphere.jpg"),
                  ("earth", "sss_2k_earth_daymap.jpg"), ("mars", "sss_2k_mars.jpg"),
                  ("jupiter", "sss_2k_jupiter.jpg"), ("saturn", "sss_2k_saturn.jpg"),
                  ("uranus", "sss_2k_uranus.jpg"), ("neptune", "sss_2k_neptune.jpg")]:
    save(Image.open(os.path.join(SRC, f)).convert("RGB").resize((W, H), Image.LANCZOS), planet + ".jpg")

# Earth cloud layer (greyscale, used as an alpha map over the day map)
save(Image.open(os.path.join(SRC, "sss_2k_earth_clouds.jpg")).convert("L").resize((W, H), Image.LANCZOS), "earth_clouds.jpg")

ring = Image.open(os.path.join(SRC, "sss_2k_saturn_ring_alpha.png")).convert("RGBA").resize((1024, 64), Image.LANCZOS)
ring.save(os.path.join(OUT, "saturn_ring.png"), optimize=True)
print("saturn_ring.png", ring.size)

# Ceres: Dawn FC clear-filter mosaic (grey). Fill the few empty polar rows from the nearest valid row.
c = np.asarray(Image.open(os.path.join(SRC, "ceres_20ppd.tif")).convert("L").resize((W, H), Image.LANCZOS)).astype(float)
valid = c > 8
for x in range(W):
    col = c[:, x]; ok = np.where(valid[:, x])[0]
    if len(ok): col[:ok[0]] = col[ok[0]]; col[ok[-1] + 1:] = col[ok[-1]]
c = np.clip((c - c.mean()) * 1.1 + 112, 0, 255)          # Ceres is a dark, neutral grey
save(Image.fromarray(np.stack([c, c, c * 0.98], -1).astype(np.uint8)), "ceres.jpg")

# Pluto: New Horizons colour map; the south was in darkness at the flyby. Fill it with a smooth neutral
# extension of each column's last imaged colour fading to the map's mean tone, so it reads as unimaged.
p = np.asarray(Image.open(os.path.join(SRC, "pluto_pia11707.jpg")).convert("RGB").resize((W, H), Image.LANCZOS)).astype(float)
dark = p.sum(-1) < 40
mean = p[~dark].reshape(-1, 3).mean(0)
fill = np.zeros_like(p); mask = np.zeros(p.shape[:2], bool)
RIM = 22                                    # the imaged edge is shadowed; start the fill above it
for x in range(W):
    rows = np.where(~dark[:, x])[0]
    last = rows[rows < H * 0.95].max() - RIM
    edge = p[max(0, last - 40):last - 10, x].mean(0)
    n = H - last - 1
    t = np.linspace(0, 1, n)[:, None] ** 0.5
    fill[last + 1:, x] = edge * (1 - t) + mean * 0.85 * t
    mask[last + 1:, x] = True
# smooth the fill strongly along longitude so it carries no streaks
f = Image.fromarray(fill.astype(np.uint8))
blur = np.asarray(f.resize((64, H), Image.BILINEAR).filter(ImageFilter.GaussianBlur(2)).resize((W, H), Image.BICUBIC)
                  .filter(ImageFilter.GaussianBlur(8))).astype(float)
soft = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(14))).astype(float)[..., None] / 255
out = p * (1 - soft) + blur * soft
save(Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)), "pluto.jpg")
