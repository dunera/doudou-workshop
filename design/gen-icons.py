# -*- coding: utf-8 -*-
"""生成像素风图标 PNG（16×16）
   调色板：k 深描边 / w 纸白 / c 珊瑚 / C 珊瑚暗 / m 薄荷 / M 薄荷暗
            b 奶黄 / l 丁香紫 / L 丁香暗 / s 天空蓝 / t 青(液滴) / g 灰
   输出：assets/icons/*.png（小程序直接引用文件，最稳）
"""
import io, os, sys, zlib, struct

PAL = {
    'k': (0x12, 0x16, 0x1C), 'w': (0xF8, 0xF3, 0xE9), 'c': (0xFF, 0x6B, 0x7E),
    'C': (0xE8, 0x51, 0x65), 'm': (0x3E, 0xD9, 0xC0), 'M': (0x23, 0xB9, 0xA3),
    'b': (0xFF, 0xC8, 0x57), 'l': (0xB9, 0xA7, 0xFF), 'L': (0x8E, 0x7B, 0xD6),
    's': (0x7F, 0xC8, 0xF8), 't': (0x35, 0xAF, 0xA8), 'g': (0xA7, 0xB4, 0xC6),
}

ICONS = {}

# ── 图片转图纸：相机 ─────────────────────────────
ICONS['photo'] = [
    "................",
    ".....kkkkk......",
    "....k.....k.....",
    "..kkkkkkkkkkk...",
    ".kcccccccccccck.",
    "kcccccccccccccck",
    "kcwwkcccccckwwck",
    "kcwwkcckkcckwwck",
    "kcwwkckccckwwck",
    "kcwwkcckkcckwwck",
    "kcwwkcccccckwwck",
    "kcccccccccccccck",
    "kcccccccccccccck",
    "kccc..kkkk..ccck",
    ".kkk........kkk.",
    "................",
]

# ── 手绘画布：画布 + 斜放的薄荷画笔 ─────────────
ICONS['draw'] = [
    "................",
    "..........kkk...",
    ".........kmmmmk.",
    "........kmmmmkk.",
    ".......kmmmmk...",
    "......kmmmmk....",
    ".....kmmmmk.....",
    "....kmmmmk......",
    "...kmmmmk.......",
    "..kwwwwk........",
    "..kwwwwk........",
    "..kwwwk.........",
    "...kkk..........",
    "................",
    "................",
    "................",
]

# ── 作品库：三本立着的书 ─────────────────────────
ICONS['library'] = [
    "................",
    "..kk...kk...kk..",
    ".kllk.kLLk.kwwk.",
    ".kllk.kLLk.kwwk.",
    ".kllk.kLLk.kwwk.",
    ".kllk.kLLk.kwwk.",
    ".kllk.kLLk.kwwk.",
    ".kllk.kLLk.kwwk.",
    ".kllk.kLLk.kwwk.",
    ".kllk.kLLk.kwwk.",
    ".kllk.kLLk.kwwk.",
    ".kllk.kLLk.kwwk.",
    ".kllk.kLLk.kwwk.",
    ".kllk.kLLk.kwwk.",
    ".kkkk.kkkk.kkkk.",
    "................",
]

# ── 拼豆计时器：秒表 ─────────────────────────────
ICONS['timer'] = [
    ".......kk.......",
    ".......kk.......",
    ".....kkkkkk.....",
    "...kkkkkkkkkk...",
    "..kbbbbbbbbbbk..",
    ".kbbbbbbbbbbbbk.",
    ".kbbbbkkkkbbbbk.",
    ".kbbbbkbbkbbbbk.",
    ".kbbbbkbbkbbbbk.",
    ".kbbbbkkkkbbbbk.",
    ".kbbbbbbbbbbbbk.",
    "..kbbbbbbbbbbk..",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
]

# ── 模板广场：四色格子 ───────────────────────────
ICONS['templates'] = [
    "..kkkkkkkkkkkk..",
    "..kssssssssssk..",
    "..kskkkkkkkkks..",
    "..kskwwkkkkkwks..",
    "..kskwwkkkkkwks..",
    "..kskkkkkkkkks..",
    "..kskkkkkkkkks..",
    "..kskcckkkkkwks..",
    "..kskcckkkkkwks..",
    "..kskkkkkkkkks..",
    "..kskmmkkkkkwks..",
    "..kskmmkkkkkwks..",
    "..kssssssssssk..",
    "..kkkkkkkkkkkk..",
    "................",
    "................",
]

# ── 工具：画笔（珊瑚马克笔） ─────────────────────
ICONS['pen'] = [
    "................",
    "............kk..",
    "...........kcck.",
    "..........kcwwck",
    ".........kcccck.",
    "........kccckk..",
    ".......kccck....",
    "......kccck.....",
    ".....kccck......",
    "....kccck.......",
    "...kwwck........",
    "..kwwk..........",
    "..kwk...........",
    ".kkk............",
    "................",
    "................",
]

# ── 工具：填充（深描边桶 + 珊瑚漆） ─────────────────
ICONS['fill'] = [
    "................",
    ".....kk.........",
    "....k..k........",
    "....k..k........",
    "...kkkkk........",
    "..ksssssk.......",
    ".kkcccckkk......",
    ".kcccccckkk.....",
    "..kcccccckkk....",
    "...kcccccckk....",
    "....kcccckk.....",
    ".....kcckk..c...",
    "......kkk..ccc..",
    ".......k...ccc..",
    "............c...",
    "................",
]

# ── 工具：橡皮（深描边 + 珊瑚/奶白双色块） ───────────
ICONS['eraser'] = [
    "................",
    "................",
    "........kkkk....",
    ".......kcccck...",
    "......kcccccck..",
    ".....kcccccccck.",
    "....kcccccccck..",
    "...kcccccccck...",
    "..kcccccccck....",
    ".kcccccccck.....",
    ".kwwwwwwwk......",
    "..kwwwwwk.......",
    "...kkkkk........",
    "................",
    "................",
    "................",
]

# ── 工具：取色（深描边滴管 + 薄荷胶头 + 液滴） ────────
ICONS['eyedropper'] = [
    "................",
    "...........kkk..",
    "..........kmmmk.",
    ".........kmmmmmk",
    ".........kmmmmk.",
    "........kkkkkk..",
    ".......kssssk...",
    "......kssssk....",
    ".....kssssk.....",
    "....kssssk......",
    "...kssssk.......",
    "...ksssk........",
    "..kssk..........",
    ".m.kk...........",
    "mmm.............",
    "................",
]

# ── 工具：套索（深薄荷虚线圈 + 深色手柄） ───────────
ICONS['lasso'] = [
    "................",
    ".....MMM.MM.....",
    "...MM......MM...",
    "..MM............",
    ".............M..",
    ".MM..........MM.",
    ".M..............",
    "..............M.",
    "..M..........M..",
    "..MM............",
    "...MM.......M...",
    ".....MMM.MMM....",
    "........kk......",
    ".........kk.....",
    ".......kkk......",
    "................",
]

# ── 工具：撤销 / 重做（深墨蓝加粗弧形箭头，白底高对比） ─────
_UNDO_ROWS = [
    "................",
    "................",
    ".....kk.........",
    "....kkk.........",
    "...kkkkkkkkk....",
    "..kkkkkkkkkkk...",
    ".kkkkkk....kkk..",
    "..kkkk......kk..",
    "...kkk......kk..",
    "....kk......kk..",
    "............kk..",
    "...........kkk..",
    ".........kkkk...",
    ".....kkkkkk.....",
    "................",
    "................",
]
# 重做 = 撤销逐行镜像
ICONS['undo'] = _UNDO_ROWS
ICONS['redo'] = [r[::-1] for r in _UNDO_ROWS]

# ── 输出 PNG（4 倍放大，保持像素硬边） ─────────────
SCALE = 4
def write_png(path, rows):
    h = len(rows); w = len(rows[0])
    W, H = w * SCALE, h * SCALE
    raw = bytearray()
    for y in range(H):
        raw.append(0)
        row = rows[y // SCALE]
        for x in range(W):
            ch = row[x // SCALE]
            r, g, b = PAL.get(ch, (0, 0, 0))
            a = 255 if ch != '.' else 0
            raw += bytes((r, g, b, a))
    def chunk(typ, data):
        c = zlib.crc32(typ + data) & 0xffffffff
        return struct.pack('>I', len(data)) + typ + data + struct.pack('>I', c)
    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', W, H, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(bytes(raw), 9))
    png += chunk(b'IEND', b'')
    io.open(path, 'wb').write(png)

outdir = '/Users/wangle/WorkBuddy/2026-10-29-15-47-59/assets/icons'
os.makedirs(outdir, exist_ok=True)
requested = set(sys.argv[1:])
for name, rows in ICONS.items():
    fixed = []
    for r in rows:
        if len(r) < 16: r = r + '.' * (16 - len(r))
        else: r = r[:16]
        fixed.append(r)
    ICONS[name] = fixed
    if requested and name not in requested: continue
    write_png(os.path.join(outdir, name + '.png'), fixed)
print('已生成', len(ICONS), '个像素图标 →', outdir)

# 顺手出一张联系表，方便肉眼检查
sheet_w = (16 + 2) * len(ICONS)
SW, SH = sheet_w * SCALE, 16 * SCALE
raw = bytearray()
for y in range(SH):
    raw.append(0)
    for x in range(SW):
        raw += bytes((0x0F, 0x15, 0x23, 255))
for i, (name, rows) in enumerate(ICONS.items()):
    ox = (i * 18 + 1) * SCALE
    for y in range(16):
        for x in range(16):
            ch = rows[y][x]
            if ch == '.': continue
            r, g, b = PAL[ch]
            for dy in range(SCALE):
                for dx in range(SCALE):
                    idx = ((y * SCALE + dy) * SW + (ox + x * SCALE + dx)) * 4
                    raw[idx:idx + 4] = bytes((r, g, b, 255))
def chunk(typ, data):
    c = zlib.crc32(typ + data) & 0xffffffff
    return struct.pack('>I', len(data)) + typ + data + struct.pack('>I', c)
png = b'\x89PNG\r\n\x1a\n'
png += chunk(b'IHDR', struct.pack('>IIBBBBB', SW, SH, 8, 6, 0, 0, 0))
png += chunk(b'IDAT', zlib.compress(bytes(raw), 9))
png += chunk(b'IEND', b'')
io.open('/tmp/icon-sheet.png', 'wb').write(png)
print('联系表 → /tmp/icon-sheet.png', SW, 'x', SH)
