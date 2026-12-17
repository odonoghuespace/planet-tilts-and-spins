"""Remap the ring texture so its edges sit at Saturn's true ring radii (km)."""
import sys, numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
a = np.asarray(Image.open(src).convert("RGBA")).astype(float)
prof = a.mean(0)                      # radial profile, RGBA
al = prof[:, 3]; n = len(al)
sm = np.convolve(al, np.ones(5) / 5, "same")
def first(cond, start):
    i = start
    while not cond(i): i += 1
    return i
c_in = first(lambda i: sm[i] > 30, 0)                    # C ring inner edge
b_in = first(lambda i: sm[i] > 185, int(.28 * n))        # B ring inner edge
b_out = first(lambda i: sm[i] < 150, int(.6 * n))        # B outer edge = Cassini Division
a_in = first(lambda i: sm[i] > 123, int(.70 * n))        # A ring inner edge
a_out = first(lambda i: sm[i] < 60, int(.9 * n))         # A ring outer edge
knots_px = np.array([c_in, b_in, b_out, a_in, a_out], float)
knots_km = np.array([74658, 91975, 117507, 122340, 136775], float)
R0, R1, N = 74000.0, 137300.0, 1024                      # output covers C ring to just past the A ring
r = np.linspace(R0, R1, N)
# piecewise-linear km -> texture pixel, extended past the end knots with the neighbouring slope
u = np.interp(r, knots_km, knots_px)
lo, hi = r < knots_km[0], r > knots_km[-1]
u[lo] = knots_px[0] + (r[lo] - knots_km[0]) * (knots_px[1] - knots_px[0]) / (knots_km[1] - knots_km[0])
u[hi] = knots_px[-1] + (r[hi] - knots_km[-1]) * (knots_px[-1] - knots_px[-2]) / (knots_km[-1] - knots_km[-2])
res = np.stack([np.interp(u, np.arange(n), prof[:, k]) for k in range(4)], -1)
res[r < 74658, 3] = 0; res[r > 136775, 3] = 0
# the source draws the C ring and Cassini Division near-black, which reads as empty space;
# Cassini images show them as dim translucent grey-tan, so lift them (radii unchanged)
tan = np.array([1.0, 0.93, 0.82])
for (r_a, r_b, gain) in [(74658, 91975, 2.3), (117507, 122340, 1.5)]:
    m = (r >= r_a) & (r <= r_b)
    lum = res[m, :3].mean(1, keepdims=True)
    res[m, :3] = lum * gain * tan
    res[m, 3] = np.maximum(res[m, 3], 70)
img = np.repeat(res[None], 16, 0).clip(0, 255).astype(np.uint8)
Image.fromarray(img, "RGBA").save(out, optimize=True)
print("edges px", knots_px.astype(int).tolist(), "-> km", knots_km.astype(int).tolist(), f"texture spans {R0:.0f}-{R1:.0f} km")
