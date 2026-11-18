// 生成模板预览 PNG：读 utils/templates.js 的网格 → 输出 assets/templates/*.png
// 用法：node design/gen-template-previews.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const t = require(path.join(ROOT, 'utils/templates.js'));

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = c ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const CELL = 8, PAD = 4, PAPER = [0xF8, 0xF3, 0xE9];
const OUT = path.join(ROOT, 'assets/templates');
fs.mkdirSync(OUT, { recursive: true });

function clamp(v) { return v < 0 ? 0 : (v > 255 ? 255 : (v | 0)); }

// 在缓冲区上混合像素（alpha 0..1）
function blend(buf, w, h, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= w || y >= h || a <= 0) return;
  const o = (y * w + x) * 4;
  const inv = 1 - a;
  buf[o] = clamp(buf[o] * inv + r * a);
  buf[o + 1] = clamp(buf[o + 1] * inv + g * a);
  buf[o + 2] = clamp(buf[o + 2] * inv + b * a);
  buf[o + 3] = 255;
}

// 绘制一颗立体糖果拼豆（圆润轮廓 + 柔和投影 + 左上高光 + 微孔）
function drawBead(buf, w, h, cx, cy, radius, r, g, b) {
  const x0 = Math.floor(cx - radius - 1.5);
  const x1 = Math.ceil(cx + radius + 1.5);
  const y0 = Math.floor(cy - radius - 1.5);
  const y1 = Math.ceil(cy + radius + 2.2);

  // 1. 柔和投影（向右下微偏，增强立体悬浮感）
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - (cx + 0.45);
      const dy = py + 0.5 - (cy + 0.85);
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < radius + 0.7) {
        const edge = Math.min(1, Math.max(0, (radius + 0.7 - dist) / 1.1));
        blend(buf, w, h, px, py, 35, 28, 22, edge * 0.14);
      }
    }
  }

  // 2. 豆体（径向明暗 + 左上高光 + 中心小孔）
  const holeR = radius * 0.24;
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - cx;
      const dy = py + 0.5 - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist >= radius + 0.6) continue;

      // 抗锯齿边缘 alpha
      const aa = Math.min(1, Math.max(0, (radius + 0.5 - dist) / 1.0));
      if (aa <= 0) continue;

      // 归一化向量（-1..1）
      const nx = dx / radius;
      const ny = dy / radius;

      // 光照：左上光源 (-0.45, -0.45)
      const lx = nx + 0.38;
      const ly = ny + 0.38;
      const lightDist = Math.sqrt(lx * lx + ly * ly);
      const spec = Math.max(0, 1 - lightDist / 0.85);
      const specPow = spec * spec * 0.42;

      // 边缘轻微立体暗部
      const rimShade = Math.max(0, (nx * 0.35 + ny * 0.45)) * 0.16;

      let br = r * (1 - rimShade) + (255 - r) * specPow;
      let bg = g * (1 - rimShade) + (255 - g) * specPow;
      let bb = b * (1 - rimShade) + (255 - b) * specPow;

      // 中心微孔（柔和压暗，保持可爱不生硬）
      if (dist < holeR + 0.45) {
        const holeAa = Math.min(1, Math.max(0, (holeR + 0.45 - dist) / 0.85));
        const hr = r * 0.62 + PAPER[0] * 0.12;
        const hg = g * 0.62 + PAPER[1] * 0.12;
        const hb = b * 0.62 + PAPER[2] * 0.12;
        br = br * (1 - holeAa * 0.65) + hr * (holeAa * 0.65);
        bg = bg * (1 - holeAa * 0.65) + hg * (holeAa * 0.65);
        bb = bb * (1 - holeAa * 0.65) + hb * (holeAa * 0.65);
      }

      blend(buf, w, h, px, py, br, bg, bb, aa);
    }
  }
}

const map = [];
t.TEMPLATES.forEach((tpl, idx) => {
  const dec = t.decodeTemplate(tpl);
  const w = dec.width * CELL + PAD * 2, h = dec.height * CELL + PAD * 2;
  const buf = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    buf[o] = PAPER[0]; buf[o + 1] = PAPER[1]; buf[o + 2] = PAPER[2]; buf[o + 3] = 255;
  }
  const beadR = CELL * 0.47;
  for (let gy = 0; gy < dec.height; gy++) {
    for (let gx = 0; gx < dec.width; gx++) {
      const c = dec.grid[gy * dec.width + gx];
      if (!c) continue;
      const r = parseInt(c.hex.slice(1, 3), 16);
      const g = parseInt(c.hex.slice(3, 5), 16);
      const b = parseInt(c.hex.slice(5, 7), 16);
      const cx = PAD + (gx + 0.5) * CELL;
      const cy = PAD + (gy + 0.5) * CELL;
      drawBead(buf, w, h, cx, cy, beadR, r, g, b);
    }
  }
  const file = 't' + String(idx).padStart(3, '0') + '.png';
  fs.writeFileSync(path.join(OUT, file), png(w, h, buf));
  map.push({ id: tpl.id, file: file, name: tpl.name });
});
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(map, null, 1));
// 同步生成 JS 索引
const js = '// 由 design/gen-template-previews.js 自动生成 ✓，勿手改\n' +
  'const TEMPLATE_PV = {\n' + map.map(m => "    '" + m.id + "': '/assets/templates/" + m.file + "',").join('\n') + '\n};\n\nmodule.exports = { TEMPLATE_PV };\n';
fs.writeFileSync(path.join(ROOT, 'utils/template-pv.js'), js);
console.log('生成', map.length, '张预览 PNG ✓');
