# -*- coding: utf-8 -*-
"""生成小程序头像（豆豆工坊品牌符号）
   概念：一颗带孔的大豆（珊瑚）+ 两颗小豆（薄荷/奶黄），奶白圆角底 + 拼豆钉板点阵
   输出：assets/brand/avatar-240.png / avatar-120.png / avatar-60.png
"""
import io, os, math, zlib, struct

OUT = '/Users/wangle/WorkBuddy/2026-10-29-15-47-59/assets/brand'
os.makedirs(OUT, exist_ok=True)

PAPER_TOP = (0xFF, 0xF8, 0xEE)
PAPER_BOT = (0xF1, 0xE4, 0xCE)
DOT = (0x2A, 0x3B, 0x4D)
INK = (0x12, 0x16, 0x1C)

BEADS = [
    # (cx, cy, r, 主体色, 高光色, 暗部色)
    (120, 128, 68, (0xFF, 0x6B, 0x7E), (0xFF, 0xB4, 0xBE), (0xC4, 0x2F, 0x2C)),
    (60, 62, 34, (0x3E, 0xD9, 0xC0), (0x9B, 0xF0, 0xE3), (0x23, 0xB9, 0xA3)),
    (190, 188, 28, (0xFF, 0xC8, 0x57), (0xFF, 0xE3, 0xAC), (0xD9, 0xA0, 0x20)),
]

def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))

def render(size):
    """3× 超采样渲染，返回 RGB 像素缓冲"""
    SS = 3
    W = size
    acc = [[[0.0, 0.0, 0.0, 0.0] for _ in range(W)] for _ in range(W)]
    R = W / 240.0            # 以 240 为设计基准等比缩放
    radius = 52 * R          # 圆角
    bead_outline = 6.5 * R
    hole_r = 16 * R
    hole_cx, hole_cy = 120 * R, 128 * R

    for sy in range(W * SS):
        for sx in range(W * SS):
            x = (sx + 0.5) / SS
            y = (sy + 0.5) / SS
            # 圆角矩形底
            dx = max(radius - x, x - (W - radius), 0)
            dy = max(radius - y, y - (W - radius), 0)
            if math.hypot(dx, dy) > radius:
                continue                      # 圆角外：保持透明
            t = y / float(W)
            col = lerp(PAPER_TOP, PAPER_BOT, t)
            # 钉板点阵
            gx = (x % (24 * R)) - 12 * R
            gy = (y % (24 * R)) - 12 * R
            if math.hypot(gx, gy) < 3.0 * R:
                col = lerp(col, DOT, 0.055)
            # 豆子
            for (cx, cy, r, base, hi, dark) in BEADS:
                cx *= R; cy *= R; r *= R
                d = math.hypot(x - cx, y - cy)
                if d > r + bead_outline:
                    continue
                if d > r:
                    col = INK                     # 深色描边
                else:
                    # 球面：左上受光
                    nx = (x - cx) / r
                    ny = (y - cy) / r
                    lam = (-nx * 0.55 - ny * 0.62)
                    v = 0.42 + 0.52 * max(-1.0, min(1.0, lam)) - 0.22 * min(1.0, math.hypot(nx, ny))
                    v = max(0.0, min(1.0, v))
                    col = hi if v > 0.62 else (base if v > 0.30 else dark)
                    # 高光点
                    if math.hypot(x - (cx - r * 0.34), y - (cy - r * 0.36)) < r * 0.17:
                        col = (255, 255, 255)
                break
            # 大豆中间的孔
            if math.hypot(x - hole_cx, y - hole_cy) < hole_r:
                col = lerp(PAPER_TOP, (0xB9, 0xA9, 0x92), 0.25)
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
    raw = bytearray()
    stride = W * 4
    for y in range(W):
        raw.append(0)
        raw += buf[y * stride:(y + 1) * stride]
    def chunk(typ, data):
        c = zlib.crc32(typ + data) & 0xffffffff
        return struct.pack('>I', len(data)) + typ + data + struct.pack('>I', c)
    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', W, W, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(bytes(raw), 9))
    png += chunk(b'IEND', b'')
    io.open(path, 'wb').write(png)
    print('✓', path, f'{W}x{W}', len(png), 'bytes')

for size in (240, 120, 60):
    buf, W = render(size)
    write_png(os.path.join(OUT, f'avatar-{size}.png'), buf, W)
print('完成')
