#!/usr/bin/env python3
"""
Smooth, soft painterly-realistic texture generator (256x256 seamless PNGs).
Designed for LinearMipmapLinearFilter + Anisotropy — zero harsh pixelation,
soft low-contrast natural tones matching cozy miniature realism.
"""

import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEX_DIR = ROOT / "public" / "textures"


def save_png_rgb(path: Path, width: int, height: int, rgb_bytes: bytearray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    stride = width * 3
    raw = bytearray((stride + 1) * height)
    pos = 0
    src = 0
    for _ in range(height):
        raw[pos] = 0
        pos += 1
        raw[pos : pos + stride] = rgb_bytes[src : src + stride]
        pos += stride
        src += stride

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack("!I", len(data))
            + tag
            + data
            + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 2, 0, 0, 0)  # color_type=2 (RGB)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 6))
        + chunk(b"IEND", b"")
    )
    path.write_bytes(png)


def hex_rgb(h: str) -> tuple[float, float, float]:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def clamp8(v: float) -> int:
    return 0 if v < 0.0 else (255 if v > 255.0 else int(v))


def hash_grid(ix: int, iy: int, period: int, seed: int) -> float:
    ix %= period
    iy %= period
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def smooth_noise(u: float, v: float, period: int, seed: int) -> float:
    x = u * period
    y = v * period
    ix = math.floor(x)
    iy = math.floor(y)
    fx = x - ix
    fy = y - iy
    # Quintic smoothstep
    sx = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0)
    sy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0)
    n00 = hash_grid(ix, iy, period, seed)
    n10 = hash_grid(ix + 1, iy, period, seed)
    n01 = hash_grid(ix, iy + 1, period, seed)
    n11 = hash_grid(ix + 1, iy + 1, period, seed)
    nx0 = n00 + (n10 - n00) * sx
    nx1 = n01 + (n11 - n01) * sx
    return nx0 + (nx1 - nx0) * sy


def fbm_seamless(u: float, v: float, base_period: int, seed: int) -> float:
    return (
        smooth_noise(u, v, base_period, seed) * 0.55
        + smooth_noise(u, v, base_period * 2, seed + 17) * 0.30
        + smooth_noise(u, v, base_period * 4, seed + 43) * 0.15
    )


def gen_soft_surface(filename: str, c_low: str, c_mid: str, c_high: str, seed: int, scale: int = 8) -> None:
    size = 256
    r0, g0, b0 = hex_rgb(c_low)
    r1, g1, b1 = hex_rgb(c_mid)
    r2, g2, b2 = hex_rgb(c_high)
    buf = bytearray(size * size * 3)
    idx = 0
    inv = 1.0 / size
    for y in range(size):
        v = y * inv
        for x in range(size):
            u = x * inv
            n = fbm_seamless(u, v, scale, seed)
            if n < 0.5:
                t = n * 2.0
                r = r0 + (r1 - r0) * t
                g = g0 + (g1 - g0) * t
                b = b0 + (b1 - b0) * t
            else:
                t = (n - 0.5) * 2.0
                r = r1 + (r2 - r1) * t
                g = g1 + (g2 - g1) * t
                b = b1 + (b2 - b1) * t
            buf[idx] = clamp8(r)
            buf[idx + 1] = clamp8(g)
            buf[idx + 2] = clamp8(b)
            idx += 3
    save_png_rgb(TEX_DIR / filename, size, size, buf)


def gen_limestone_plaza(filename: str) -> None:
    """Soft cream-sandstone travertine slabs (matching video 0:02-0:04 plaza!)."""
    size = 256
    base = hex_rgb("#e6dac6")
    joint = hex_rgb("#cbbca4")
    buf = bytearray(size * size * 3)
    rows = 8
    row_h = size // rows
    idx = 0
    inv = 1.0 / size
    for y in range(size):
        v = y * inv
        ry = y // row_h
        dy = y % row_h
        x_off = (ry % 2) * 24
        for x in range(size):
            u = x * inv
            sx = (x + x_off) % size
            slab_w = 48 if (ry % 3 != 0) else 64
            dx = sx % slab_w
            slab_id = (sx // slab_w) * 13 + ry * 31
            slab_tint = (hash_grid(slab_id, ry, 64, 77) - 0.5) * 12.0
            grain = (fbm_seamless(u, v, 10, 81) - 0.5) * 14.0

            # Soft beveled mortar seam
            edge_y = min(dy, row_h - 1 - dy)
            edge_x = min(dx, slab_w - 1 - dx)
            edge = min(edge_x, edge_y)
            seam_f = max(0.0, 1.0 - edge / 2.6)

            r = base[0] + slab_tint + grain
            g = base[1] + slab_tint + grain
            b = base[2] + slab_tint + grain
            r = r + (joint[0] - r) * seam_f * 0.72
            g = g + (joint[1] - g) * seam_f * 0.72
            b = b + (joint[2] - b) * seam_f * 0.72

            buf[idx] = clamp8(r)
            buf[idx + 1] = clamp8(g)
            buf[idx + 2] = clamp8(b)
            idx += 3
    save_png_rgb(TEX_DIR / filename, size, size, buf)


def gen_smooth_roof(filename: str, base_hex: str, hi_hex: str, sh_hex: str, seed: int) -> None:
    """Smooth, softly shaded architectural roof shingles."""
    size = 256
    c_base = hex_rgb(base_hex)
    c_hi = hex_rgb(hi_hex)
    c_sh = hex_rgb(sh_hex)
    buf = bytearray(size * size * 3)
    rows = 12
    cols = 12
    rh = size / rows
    cw = size / cols
    idx = 0
    inv = 1.0 / size
    for y in range(size):
        v = y * inv
        ry = int(y / rh)
        fy = (y % rh) / rh
        x_off = (ry % 2) * (cw * 0.5)
        for x in range(size):
            u = x * inv
            sx = (x + x_off) % size
            cx = int(sx / cw)
            fx = (sx % cw) / cw

            tile_var = (hash_grid(cx, ry, cols, seed) - 0.5) * 16.0
            weath = (fbm_seamless(u, v, 8, seed + 9) - 0.5) * 14.0

            # Soft smooth vertical gradient per shingle + gentle side groove
            r = c_base[0] + tile_var + weath
            g = c_base[1] + tile_var + weath
            b = c_base[2] + tile_var + weath

            # Soft overlap shadow at bottom of shingle
            overlap = math.pow(max(0.0, (fy - 0.72) / 0.28), 1.6)
            seam_x = math.pow(max(0.0, 1.0 - min(fx, 1.0 - fx) / 0.10), 1.8) * 0.45
            sh_amt = min(1.0, overlap * 0.75 + seam_x)
            hi_amt = max(0.0, 1.0 - abs(fy - 0.22) / 0.18) * 0.28

            r = r * (1.0 - sh_amt) + c_sh[0] * sh_amt + (c_hi[0] - r) * hi_amt
            g = g * (1.0 - sh_amt) + c_sh[1] * sh_amt + (c_hi[1] - g) * hi_amt
            b = b * (1.0 - sh_amt) + c_sh[2] * sh_amt + (c_hi[2] - b) * hi_amt

            buf[idx] = clamp8(r)
            buf[idx + 1] = clamp8(g)
            buf[idx + 2] = clamp8(b)
            idx += 3
    save_png_rgb(TEX_DIR / filename, size, size, buf)


def gen_masonry(filename: str, stone_hex: str, mortar_hex: str, warm_var: float, seed: int) -> None:
    size = 256
    c_stone = hex_rgb(stone_hex)
    c_mortar = hex_rgb(mortar_hex)
    buf = bytearray(size * size * 3)
    rows = 10
    rh = size / rows
    idx = 0
    inv = 1.0 / size
    for y in range(size):
        v = y * inv
        ry = int(y / rh)
        fy = (y % rh) / rh
        bw = 42.0 if (ry % 2 == 0) else 51.2
        x_off = (ry * 29.0) % size
        for x in range(size):
            u = x * inv
            sx = (x + x_off) % size
            bx = int(sx / bw)
            fx = (sx % bw) / bw
            hv = hash_grid(bx, ry, 16, seed) - 0.5
            n = (fbm_seamless(u, v, 12, seed + 5) - 0.5) * 14.0

            ey = min(fy, 1.0 - fy) * rh
            ex = min(fx, 1.0 - fx) * bw
            edge = min(ex, ey)
            mortar_w = max(0.0, 1.0 - edge / 2.8)

            r = c_stone[0] + hv * warm_var + n
            g = c_stone[1] + hv * (warm_var * 0.85) + n
            b = c_stone[2] + hv * (warm_var * 0.65) + n

            r = r + (c_mortar[0] - r) * mortar_w * 0.82
            g = g + (c_mortar[1] - g) * mortar_w * 0.82
            b = b + (c_mortar[2] - b) * mortar_w * 0.82

            buf[idx] = clamp8(r)
            buf[idx + 1] = clamp8(g)
            buf[idx + 2] = clamp8(b)
            idx += 3
    save_png_rgb(TEX_DIR / filename, size, size, buf)


def gen_wood(filename: str, base_hex: str, seam_hex: str, seed: int) -> None:
    size = 256
    c_base = hex_rgb(base_hex)
    c_seam = hex_rgb(seam_hex)
    buf = bytearray(size * size * 3)
    planks = 8
    ph = size / planks
    idx = 0
    inv = 1.0 / size
    for y in range(size):
        v = y * inv
        py = int(y / ph)
        fy = (y % ph) / ph
        p_tint = (hash_grid(py, 3, 16, seed) - 0.5) * 16.0
        for x in range(size):
            u = x * inv
            # Stretched horizontal wood grain
            grain = (smooth_noise(u, v * 5.0, 6, seed + 11) - 0.5) * 18.0
            fine = (smooth_noise(u * 0.5, v * 12.0, 8, seed + 23) - 0.5) * 8.0
            ey = min(fy, 1.0 - fy) * ph
            seam = max(0.0, 1.0 - ey / 2.0)

            r = c_base[0] + p_tint + grain + fine
            g = c_base[1] + p_tint * 0.85 + grain * 0.85 + fine
            b = c_base[2] + p_tint * 0.70 + grain * 0.70 + fine

            r = r + (c_seam[0] - r) * seam * 0.78
            g = g + (c_seam[1] - g) * seam * 0.78
            b = b * (1.0 - seam * 0.78) + c_seam[2] * seam * 0.78

            buf[idx] = clamp8(r)
            buf[idx + 1] = clamp8(g)
            buf[idx + 2] = clamp8(b)
            idx += 3
    save_png_rgb(TEX_DIR / filename, size, size, buf)


def gen_awning(filename: str, stripe_hex: str, cream_hex: str) -> None:
    size = 256
    c1 = hex_rgb(stripe_hex)
    c2 = hex_rgb(cream_hex)
    buf = bytearray(size * size * 3)
    idx = 0
    inv = 1.0 / size
    for y in range(size):
        v = y * inv
        shade = -12.0 * math.pow(v, 1.6)
        for x in range(size):
            u = x * inv
            # Smooth anti-aliased fabric stripe transition
            s = math.sin(u * math.tau * 4.0)
            t = max(0.0, min(1.0, s * 6.0 + 0.5))
            weave = (smooth_noise(u * 4.0, v * 4.0, 16, 401) - 0.5) * 7.0
            r = c1[0] + (c2[0] - c1[0]) * t + shade + weave
            g = c1[1] + (c2[1] - c1[1]) * t + shade + weave
            b = c1[2] + (c2[2] - c1[2]) * t + shade + weave
            buf[idx] = clamp8(r)
            buf[idx + 1] = clamp8(g)
            buf[idx + 2] = clamp8(b)
            idx += 3
    save_png_rgb(TEX_DIR / filename, size, size, buf)


def gen_smooth_window() -> None:
    size = 128
    frame = hex_rgb("#4a382b")
    glass_core = hex_rgb("#fff3cf")
    glass_warm = hex_rgb("#f7c873")
    glass_day = hex_rgb("#8faec4")
    buf = bytearray(size * size * 3)
    em_buf = bytearray(size * size * 3)
    idx = 0
    for y in range(size):
        vy = y / size
        for x in range(size):
            vx = x / size
            bx = min(vx, 1.0 - vx)
            by = min(vy, 1.0 - vy)
            mullion_x = abs(vx - 0.5) < 0.042
            mullion_y = abs(vy - 0.48) < 0.042
            if bx < 0.09 or by < 0.09 or mullion_x or mullion_y:
                buf[idx], buf[idx + 1], buf[idx + 2] = int(frame[0]), int(frame[1]), int(frame[2])
                em_buf[idx], em_buf[idx + 1], em_buf[idx + 2] = 0, 0, 0
            else:
                d = math.hypot(vx - 0.5, vy - 0.48) / 0.55
                t = max(0.0, min(1.0, d))
                # Soft warm interior reflection blend
                r = glass_core[0] * (1.0 - t) + glass_warm[0] * t
                g = glass_core[1] * (1.0 - t) + glass_warm[1] * t
                b = glass_core[2] * (1.0 - t) + glass_warm[2] * t
                # Subtle daytime sky reflection mix so daytime windows look soft & natural
                buf[idx] = clamp8(r * 0.78 + glass_day[0] * 0.22)
                buf[idx + 1] = clamp8(g * 0.78 + glass_day[1] * 0.22)
                buf[idx + 2] = clamp8(b * 0.78 + glass_day[2] * 0.22)

                em_buf[idx] = clamp8(r)
                em_buf[idx + 1] = clamp8(g * 0.92)
                em_buf[idx + 2] = clamp8(b * 0.78)
            idx += 3
    save_png_rgb(TEX_DIR / "window_lit.png", size, size, buf)
    save_png_rgb(TEX_DIR / "window_emissive.png", size, size, em_buf)


def main() -> None:
    TEX_DIR.mkdir(parents=True, exist_ok=True)

    # Terrain & Plaza smooth high-res textures
    gen_soft_surface("grass_meadow.png", "#5e8554", "#739962", "#8aad72", seed=11, scale=8)
    gen_soft_surface("sand_beach.png", "#d6c5a5", "#e4d5b7", "#efe3ca", seed=23, scale=8)
    gen_soft_surface("earth_path.png", "#b59f82", "#c7b295", "#d5c2a7", seed=37, scale=10)
    gen_limestone_plaza("limestone_plaza.png")

    # Architectural Walls
    gen_soft_surface("plaster_cream.png", "#ded3c1", "#eae0cf", "#f3eadb", seed=51, scale=8)
    gen_soft_surface("plaster_blush.png", "#dcc2bc", "#e8d0ca", "#f1dcd7", seed=61, scale=8)
    gen_masonry("stone_dressed.png", "#b5ada2", "#948c82", warm_var=18.0, seed=71)
    gen_masonry("brick_warm.png", "#a8624d", "#cbbba8", warm_var=22.0, seed=83)
    gen_wood("wood_cedar.png", "#8a6245", "#593c28", seed=97)
    gen_wood("wood_dark.png", "#543b2b", "#362419", seed=109)

    # Smooth Roof Shingles (4 harmonious coastal palettes matching video 0:04!)
    gen_smooth_roof("roof_terracotta.png", "#a84c3d", "#bf6252", "#783126", seed=131)
    gen_smooth_roof("roof_ochre.png", "#b88248", "#cfa063", "#875b2d", seed=149)
    gen_smooth_roof("roof_slate.png", "#526375", "#697d91", "#384554", seed=163)
    gen_smooth_roof("roof_sage.png", "#58735c", "#6f8c73", "#3d5240", seed=179)

    # Awnings & Sails & Windows
    gen_awning("awning_red.png", "#bf5246", "#f2eadc")
    gen_awning("awning_blue.png", "#4c789c", "#f2eadc")
    gen_awning("awning_ochre.png", "#c99642", "#f2eadc")
    gen_soft_surface("sail_linen.png", "#e6dcc8", "#f0e8d8", "#f7f2e6", seed=191, scale=6)
    gen_smooth_window()

    print(f"Generated 19 smooth 256x256 PBR textures in {TEX_DIR}")


if __name__ == "__main__":
    main()
