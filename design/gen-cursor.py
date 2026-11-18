# -*- coding: utf-8 -*-
"""重画拼豆笔光标（镊子）：矢量绘制 + 超采样抗锯齿
   —— 旧版是像素画（16×16 放大 4 倍），边缘锯齿、尖端不锐利 ✗
   —— 新版：平滑边缘 + 明显的尖头 ✓
   坐标按 80×84 的设计空间（与旧图同比例 → utils 里的锚点归一化坐标不变 ✓）
   锚点：笔杆末端（手指抓握点）在右上 (0.875, 0.095)；笔尖在左下 (0.100, 0.9405)
"""
import io, os, math, zlib, struct

OUT = '/Users/wangle/WorkBuddy/2026-10-29-15-47-59/assets/cursor/tool.png'

# —— 设计空间（80×84）——
TIP = (8.0, 79.0)          # 笔尖（最外沿那个点）
HAND_L = (62.0, 3.0)       # 笔杆末端左上
HAND_R = (77.0, 14.0)      # 笔杆末端右下
ARM_L_W = 3.4              # 左侧臂在笔杆处的半宽
ARM_R_W = 3.0              # 右侧臂在笔杆处的半宽

RED_HI = (0xFF, 0x6B, 0x7E)
RED_LO = (0xC4, 0x2F, 0x2C)
METAL_HI = (0xFF, 0xFF, 0xFF)
METAL_LO = (0xDF, 0xE7, 0xEE)

def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))

def mul(a, k):
    return (a[0]*k, a[1]*k, a[2]*k)

def sub2(a, b):
    return (a[0]-b[0], a[1]-b[1])

def norm(a):
    l = math.hypot(a[0], a[1]) or 1
    return (a[0]/l, a[1]/l)

def point_in_poly(x, y, poly):
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i+1) % n]
        if (y1 > y) != (y2 > y):
            xin = (x2-x1) * (y-y1) / (y2-y1) + x1
            if x < xin:
                inside = not inside
    return inside

def build_shapes():
    """返回 [(多边形, 类型)]：类型 'red' / 'metal'"""
    ux, uy = norm(sub2(HAND_L, TIP))     # 轴向（笔杆 → 笔尖）
    px, py = (-uy, ux)                   # 法向

    def band(a, b, wa, wb):
        """从 a(宽 wa) 到 b(宽 wb) 的锥形带（两端各取 ±半宽）"""
        ax, ay = a; bx, by = b
        return [
            (ax + px*wa, ay + py*wa),
            (bx + px*wb, by + py*wb),
            (bx - px*wb, by - py*wb),
            (ax - px*wa, ay - py*wa),
        ]

    # 两条臂：从笔杆末端分别收到笔尖 → 汇聚成尖 ✓
    armL = band(HAND_L, TIP, ARM_L_W, 0.12)
    armR = band(HAND_R, (TIP[0]+0.5, TIP[1]-0.6), ARM_R_W, 0.10)
    # 笔杆：两端加宽的梯形（做成"捏"的部分）
    handle = [
        (HAND_L[0] - 2.2, HAND_L[1] - 1.6),
        (HAND_R[0] + 1.8, HAND_R[1] + 1.6),
        (HAND_R[0] + 0.6, HAND_R[1] + 4.2),
        (HAND_L[0] - 4.0, HAND_L[1] + 1.4),
    ]
    # 金属尖端：靠近笔尖的一段（更亮 → 视觉上"尖" ✓）
    def metal_band(a, b, wa, wb):
        # a→b 方向取靠近笔尖的 26%
        ax, ay = a; bx, by = b
        mx = ax + (bx-ax)*0.60; my = ay + (by-ay)*0.60
        na = (ax + (mx-ax)*0.50, ay + (my-ay)*0.50)
        w1 = wa + (wb-wa)*0.60
        w2 = wa + (wb-wa)*0.50
        return band(na, (mx, my), w1, w2)

    return [
        (handle, 'red'),
        (armL, 'red'),
        (armR, 'red'),
        (metal_band(HAND_L, TIP, ARM_L_W, 0.12), 'metal'),
        (metal_band(HAND_R, (TIP[0]+0.5, TIP[1]-0.6), ARM_R_W, 0.10), 'metal'),
    ]

def render(size_w):
    SS = 4                                   # 4× 超采样 → 边缘平滑 ✓
    W = size_w
    H = int(round(size_w * 84 / 80))
    W = size_w
    H = int(round(size_w * 84 / 80))
    k = size_w / 80.0
    shapes = build_shapes()
    px_shapes = [([(x*k, y*k) for (x, y) in poly], kind) for poly, kind in shapes]

    # 沿轴的渐变（笔尖 → 笔杆）：红 → 银
    def color_at(x, y):
        # t: 0=笔尖, 1=笔杆
        d = math.hypot(x - TIP[0]*k, y - TIP[1]*k)
        t = min(1.0, d / (46.0*k))
        if t < 0.30:
            return lerp(METAL_HI, METAL_LO, t/0.30)
        return lerp(RED_HI, RED_LO, (t-0.30)/0.70)

    acc = [[[0.0, 0.0, 0.0, 0.0] for _ in range(W)] for _ in range(H)]
    for sy in range(H*SS):
        for sx in range(W*SS):
            x = (sx + 0.5) / SS
            y = (sy + 0.5) / SS
            hit = None
            for poly, kind in px_shapes:
                if point_in_poly(x, y, poly):
                    hit = kind
            if hit is None:
                continue
            if hit == 'metal':
                d = math.hypot(x - TIP[0]*k, y - TIP[1]*k)
                t = min(1.0, d / (46.0*k))
                col = lerp(METAL_HI, METAL_LO, t/0.30)
            else:
                col = color_at(x, y)
            # 简单体积感：左上受光
            nx = (x - W*0.62) / (W*0.5)
            ny = (y - H*0.30) / (H*0.5)
            sh = max(0.0, min(1.0, 0.62 - 0.30*nx - 0.26*ny))
            col = lerp(mul(col, 0.72), col, sh)
            p = acc[int(y)][int(x)]
            p[0] += col[0]; p[1] += col[1]; p[2] += col[2]; p[3] += 255
    n = SS*SS
    buf = bytearray()
    for row in acc:
        for p in row:
            a = p[3]/n
            if a < 4:
                buf += bytes((0, 0, 0, 0))
            else:
                buf += bytes((max(0,min(255,int(p[0]/n))), max(0,min(255,int(p[1]/n))),
                             max(0,min(255,int(p[2]/n))), max(0,min(255,int(a)))))
    return buf, W

def write_png(path, buf, W):
    Hh = len(buf)//4//W
    raw = bytearray(); stride = W*4
    for y in range(Hh):
        raw.append(0); raw += buf[y*stride:(y+1)*stride]
    def chunk(t, d):
        c = zlib.crc32(t+d) & 0xffffffff
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', c)
    png = (b'\x89PNG\r\n\x1a\n'
           + chunk(b'IHDR', struct.pack('>IIBBBBB', W, Hh, 8, 6, 0, 0, 0))
           + chunk(b'IDAT', zlib.compress(bytes(raw), 9))
           + chunk(b'IEND', b''))
    io.open(path, 'wb').write(png)
    print('✓', path, f'{W}x{Hh}', len(png), 'bytes')

buf, W = render(160)
write_png(OUT, buf, W)
