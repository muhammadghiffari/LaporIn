"""Render invented faces from the ICT FaceKit morphable model (MIT). Nobody real is in these pictures.

    uv run --no-project --with numpy --with pillow python render.py <ict-folder> <out-folder> <seeds> <yaws>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ICT, OUT = Path(sys.argv[1]), Path(sys.argv[2])
SIZE, SS = 320, 2
MODES = 12


def load(name):
    verts, faces, mats, mat = [], [], [], None
    for line in open(ICT / f"{name}.obj"):
        if line.startswith("v "):
            verts.append([float(x) for x in line.split()[1:4]])
        elif name == "generic_neutral_mesh":
            if line.startswith("usemtl"):
                mat = line.split()[1]
            elif line.startswith("f "):
                i = [int(p.split("/")[0]) - 1 for p in line.split()[1:]]
                for k in range(1, len(i) - 1):
                    faces.append([i[0], i[k], i[k + 1]])
                    mats.append(mat)
    return np.array(verts), np.array(faces), np.array(mats)


BASE, FACES, MATS = load("generic_neutral_mesh")
DELTAS = np.array([load(f"identity{i:03d}")[0] - BASE for i in range(MODES)])
SKIP = {"M_EyeOcclusion", "M_LacrimalFluid", "M_EyeBlend", "M_GumsTongue", "M_Teeth"}
KEEP = ~np.isin(MATS, list(SKIP))
FACES, MATS = FACES[KEEP], MATS[KEEP]


def person(seed, strength=2.2):
    rng = np.random.default_rng(seed)
    verts = BASE + np.tensordot(rng.normal(0, strength, MODES), DELTAS, 1)
    skin = np.array([[236, 188, 160], [198, 140, 106], [141, 92, 64], [224, 172, 138], [110, 72, 52]][seed % 5], float)
    hair = np.array([[40, 28, 22], [22, 18, 18], [96, 64, 36], [60, 40, 28], [15, 12, 12]][seed % 5], float)
    brow = (0.6 + rng.random() * 0.9, rng.random(), seed % 2)  # thickness, height, beard
    return verts, skin, hair, brow


def colours(verts, skin, hair, brow):
    c = np.tile(skin, (len(verts), 1))
    eye_l, eye_r = verts[22221:23021].mean(0), verts[23791:24591].mean(0)
    dist = np.linalg.norm(eye_l - eye_r)
    mid = (eye_l + eye_r) / 2
    y, z = (verts[:, 1] - mid[1]) / dist, (verts[:, 2] - mid[2]) / dist
    front = np.arange(len(verts)) < 9409
    for ex in (eye_l, eye_r):  # brows
        bx = (verts[:, 0] - ex[0]) / dist
        by = y - (0.33 + 0.05 * brow[1]) + 0.35 * bx**2
        c = np.where((front & (np.abs(bx) < 0.36) & (np.abs(by) < 0.055 * brow[0]))[:, None], hair, c)
    mouth = verts[11248:13294]  # the mouth socket starts at the lips
    lip = mouth[mouth[:, 2] > np.quantile(mouth[:, 2], 0.93)].mean(0)
    lx, ly = (verts[:, 0] - lip[0]) / dist, (verts[:, 1] - lip[1]) / dist
    lips = front & ((lx / 0.40) ** 2 + (ly / 0.13) ** 2 < 1)
    c = np.where(lips[:, None], skin * [0.82, 0.52, 0.52], c)
    if brow[2]:
        chin = front & ~lips & (ly < 0.30) & ((np.abs(lx) > 0.62) | (ly < -0.2) | (ly > 0.14)) & (np.abs(lx) < 1.3)
        c = np.where(chin[:, None], 0.35 * c + 0.65 * hair, c)
    return np.where(((y > 0.95 - 0.35 * brow[1]) | ((z < -1.15) & (y > -0.6)))[:, None], hair, c)


def render(who, yaw, light=0.35, background=(205, 210, 214), scale=1.0, shift=(0, 0)):
    verts, skin, hair, brow = who
    vc = colours(verts, skin, hair, brow)
    mid = verts[:9409].mean(0)
    a = np.radians(yaw)
    rot = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    p = (verts - mid) @ rot.T
    n = np.zeros_like(p)
    fn = np.cross(p[FACES[:, 1]] - p[FACES[:, 0]], p[FACES[:, 2]] - p[FACES[:, 0]])
    for k in range(3):
        np.add.at(n, FACES[:, k], fn)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    lamp = np.array([light, 0.45, 1.0]) / np.linalg.norm([light, 0.45, 1.0])
    shade = (0.38 + 0.68 * np.clip(n @ lamp, 0, None))[:, None]
    w = SIZE * SS
    f = 0.62 * w * scale / np.ptp(verts[:9409, 1])
    persp = 1 / (1 - p[:, 2] / 70)
    sx = w / 2 + shift[0] * w + p[:, 0] * f * persp
    sy = w / 2 + shift[1] * w - p[:, 1] * f * persp
    img = np.tile(np.array(background, float), (w, w, 1))
    zbuf = np.full((w, w), -1e9)
    flat = {"M_ScleraLeft": (232, 230, 228), "M_ScleraRight": (232, 230, 228), "M_EyeLashes": (30, 24, 22)}
    iris = {"M_IrisLeft": 22221, "M_IrisRight": 23791}
    for t, m in zip(FACES, MATS):
        xs, ys = sx[t], sy[t]
        area = (xs[1] - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (ys[1] - ys[0])
        if area == 0 or (area > 0 and m != "M_EyeLashes"):
            continue
        x0, x1 = max(int(xs.min()), 0), min(int(xs.max()) + 1, w - 1)
        y0, y1 = max(int(ys.min()), 0), min(int(ys.max()) + 1, w - 1)
        if x0 > x1 or y0 > y1:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        b1 = ((gx - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (gy - ys[0])) / area
        b2 = ((xs[1] - xs[0]) * (gy - ys[0]) - (gx - xs[0]) * (ys[1] - ys[0])) / area
        b0 = 1 - b1 - b2
        inside = (b0 >= -1e-6) & (b1 >= -1e-6) & (b2 >= -1e-6)
        z = b0 * p[t[0], 2] + b1 * p[t[1], 2] + b2 * p[t[2], 2]
        inside &= z > zbuf[y0:y1 + 1, x0:x1 + 1]
        if not inside.any():
            continue
        zbuf[y0:y1 + 1, x0:x1 + 1][inside] = z[inside]
        if m in flat:
            img[y0:y1 + 1, x0:x1 + 1][inside] = np.array(flat[m], float) * shade[t].mean()
        elif m in iris:
            ball = verts[iris[m]:iris[m] + 800]
            r = np.linalg.norm((verts[t].mean(0) - ball.mean(0))[:2]) / (np.ptp(ball[:, 0]) / 2)
            img[y0:y1 + 1, x0:x1 + 1][inside] = (12, 10, 10) if r < 0.42 else (74, 48, 30)
        else:
            cs = vc[t] * shade[t]
            img[y0:y1 + 1, x0:x1 + 1][inside] = (b0[..., None] * cs[0] + b1[..., None] * cs[1] + b2[..., None] * cs[2])[inside]
    im = Image.fromarray(np.clip(img, 0, 255).astype("uint8")).resize((SIZE, SIZE), Image.LANCZOS)
    return im.filter(ImageFilter.GaussianBlur(0.4))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for s in [int(v) for v in sys.argv[3].split(",")]:
        for yaw in [int(v) for v in sys.argv[4].split(",")]:
            render(person(s), yaw).save(OUT / f"p{s}_{yaw}.png")
