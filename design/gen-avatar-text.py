# -*- coding: utf-8 -*-
"""生成「拼豆」文字版头像（每个笔画像素 = 一颗豆）
   竖排印章式：拼 在上、豆 在下
   输出：assets/brand/avatar-text-240.png（+ 512 高清源图）
"""
import io, os, math, zlib, struct

OUT = '/Users/wangle/WorkBuddy/2026-10-29-15-47-59/assets/brand'
os.makedirs(OUT, exist_ok=True)

PAPER_TOP = (0xFF, 0xF8, 0xEE)
PAPER_BOT = (0xF1, 0xE4, 0xCE)
DOT = (0x2A, 0x3B, 0x4D)
INK = (0x12, 0x16, 0x1C)

# 豆子配色（按字符分色：拼=珊瑚、豆=薄荷，笔画区分度更好）
BEAD_MAIN = ((0xFF, 0x6B, 0x7E), (0xFF, 0xB4, 0xBE), (0xC4, 0x2F, 0x2C))   # 珊瑚
BEAD_SUB = ((0xFF, 0xC8, 0x57), (0xFF, 0xE3, 0xAC), (0xD9, 0xA0, 0x20))   # 奶黄
BEAD_ACC = ((0x3E, 0xD9, 0xC0), (0x9B, 0xF0, 0xE3), (0x23, 0xB9, 0xA3))   # 薄荷

# ── 字模（12×10 与 11×12，'1' = 一颗豆） ──────────────────────────
GLYPH_PIN = [
    "............",
    "..1....1...1.",
    "..1.....1.1..",
    "1111.........",
    "..1....1111111",
    "..1.........",
    "..1....1111111",
    "..1.....1...1.",
    "..11....1...1.",
    "......1...1..",
]
GLYPH_DOU = [
    "...........",
    "...........",
    ".111111111.",
    "...........",
    "..1111111..",
    "..1.....1..",
    "..1.....1..",
    "..1.....1..",
    "..1111111..",
    "...........",
    ".11...11...",
    "11111111111",
]

def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))

def render(size):
    SS = 3
    W = size
    R = size / 512.0          # 以 512 为设计基准
    margin = 40 * R
    radius = 52 * (size / 240.0)
    gap_cells = 2
    gap_w = max(12 * R, 20 * R)
    total_w_cells = 12
    total_h_cells = len(GLYPH_PIN) + gap_cells + len(GLYPH_DOU)
    avail_w = W - 2 * margin
    avail_h = W - 2 * margin
    cell = min(avail_w / total_w_cells, avail_h / total_h_cells)
    bead = max(3.0, cell - max(1.5, cell * 0.18))
    outline = max(1.2, cell * 0.12)

    # 字符左上角（居中）
    art_w = 12 * cell
    art_h = total_h_cells * cell
    ox = (W - art_w) / 2.0
    oy = (W - art_h) / 2.0

    # 收集豆子位置
    beads = []          # (cx, cy, 色组)
    def put_glyph(glyph, gx, gy, palette):
        for r, row in enumerate(glyph):
            for c, ch in enumerate(row):
                if ch == '1':
                    beads.append((gx + c * cell + cell / 2, gy + r * cell + cell / 2, palette))
    put_glyph(GLYPH_PIN, ox, oy, BEAD_MAIN)
    put_glyph(GLYPH_DOU, ox + (12 * cell - 11 * cell) / 2, oy + (len(GLYPH_PIN) + gap_cells) * cell, BEAD_SUB)

    acc = [[[0.0, 0.0, 0.0, 0.0] for _ in range(W)] for _ in range(W)]
    for sy in range(W * SS):
        for sx in range(W * SS):
            x = (sx + 0.5) / SS
            y = (sy + 0.5) / SS
            dx = max(radius - x, x - (W - radius), 0)
            dy = max(radius - y, y - (W - radius), 0)
            if math.hypot(dx, dy) > radius:
                continue
            t = y / float(W)
            col = lerp(PAPER_TOP, PAPER_BOT, t)
            gx = (x % (24 * R)) - 12 * R
            gy = (y % (24 * R)) - 12 * R
            if math.hypot(gx, gy) < 3.0 * R:
                col = lerp(col, DOT, 0.055)
            for (bx, by, pal) in beads:
                d = math.hypot(x - bx, y - by)
                if d > bead / 2 + outline:
                    continue
                if d > bead / 2:
                    col = INK
                else:
                    base, hi, dark = pal
                    nx = (x - bx) / (bead / 2)
                    ny = (y - by) / (bead / 2)
                    lam = (-nx * 0.55 - ny * 0.62)
                    v = 0.42 + 0.52 * max(-1.0, min(1.0, lam)) - 0.20 * min(1.0, math.hypot(nx, ny))
                    v = max(0.0, min(1.0, v))
                    col = hi if v > 0.62 else (base if v > 0.30 else dark)
                    if math.hypot(x - (bx - bead * 0.2), y - (by - bead * 0.22)) < bead * 0.13:
                        col = (255, 255, 255)
                break
            p = acc[int(y)][int(x)]
            p[0] += col[0]; p[1] += col[1]; p[2] += col[2]; p[3] += 255

    n = SS * SS
    out = bytearray()
    for row in acc:
        for p in row:
            a = int(p[3] / n)
            if a == 0:
                out += bytes((0, 0, 0, 0))
            else:
                out += bytes((max(0, min(255, int(p[0] / n))),
                             max(0, min(255, int(p[1] / n))),
                             max(0, min(255, int(p[2] / n))), a))
    return out, W

def write_png(path, buf, W):
    raw = bytearray(); stride = W * 4
    for y in range(W):
        raw.append(0); raw += buf[y * stride:(y + 1) * stride]
    def chunk(typ, data):
        c = zlib.crc32(typ + data) & 0xffffffff
        return struct.pack('>I', len(data)) + typ + data + struct.pack('>I', c)
    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', W, W, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(bytes(raw), 9))
    png += chunk(b'IEND', b'')
    io.open(path, 'wb').write(png)
    print('✓', path, f'{W}x{W}', len(png), 'bytes')

for size in (512, 240):
    buf, W = render(size)
    name = 'avatar-text-512.png' if size == 512 else 'avatar-text-240.png'
    write_png(os.path.join(OUT, name), buf, W)
print('完成')
