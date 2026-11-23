// 拼豆图纸设计 · 工作室（合并「图片转图纸 + 手绘画布」，对齐网页：暗色主题 / 三站 dock /
// 三视图 / 平面·伪3D / 模拟烫豆 / 套索选区 / 进度打卡 / 海报导出抽屉 / 标题 / 版本）
const engine = require('../../utils/image-to-beads.js');
const palette = require('../../utils/palette.js');
const worksStore = require('../../utils/works-store.js');
const ICONS = require('../../utils/icons.js').ICONS;
const ironUtil = require('./iron.js');
function getIronGLMod() { return require('./iron-gl.js'); }
function getTemplates() { return require('../../utils/templates.js'); }
const contentCheck = require('../../utils/content-check.js');

/* ===== 拼豆笔光标：笔尖落在指尖左上方一点，既不被手指遮挡又紧贴跟手 ===== */
var PEN_SIZE = 76;                       // 光标绘制尺寸(px)
var PEN_GRIP_X = 0.8365, PEN_GRIP_Y = 0.0733;
var PEN_TIP_X = 0.024, PEN_TIP_Y = 0.969;
/* 笔尖相对手指的偏移（px）：落在指尖左上方约 49px，完全避开手指遮挡看清落点 */
var PEN_DX = -22;
var PEN_DY = -44;
const IRON_STYLES = ironUtil.IRON_STYLES;
const _ironHash = ironUtil.ironHash;
const ironCellMelt = ironUtil.ironCellMelt;
const ironParamsFor = ironUtil.ironParamsFor;
const ironGlitterFor = ironUtil.ironGlitterFor;
function getGL3D() { return require('./gl3d.js').GL3D; }   // 延迟加载真 3D 模块，加快首屏解析

// 板尺寸与网页一致：全为正方形（网页 D.sizes = 36/52/78/104/156，默认 52）；
// 网页里的 46×51 等是「图案实际占格」，不是板尺寸 —— 那部分由 contentW/contentH 单独给出。
const SIZE_PRESETS = [
    { label: '36×36', w: 36, h: 36 },
    { label: '52×52', w: 52, h: 52, recommend: true },
    { label: '78×78', w: 78, h: 78 },
    { label: '104×104', w: 104, h: 104 },
    { label: '156×156', w: 156, h: 156 },
];
const BOARD_MIN = 15;
const BOARD_MAX = 208;

// ===== AI 拼豆生图内置系统基准提示词与细节默认词 =====
const AI_SYSTEM_PROMPT = '严格限定为拼豆图纸专用底图：纯白干净背景、单个主体居中完整、色彩鲜艳饱满高饱和、明暗对比清晰、有限纯色块平涂、深色边缘清晰、无连续渐变、无复杂场景与写实摄影光影。';
const AI_DEFAULT_TEXT_PROMPT = '戴着红色小围巾的Q版小柴犬，开心吐舌头，圆润可爱';
const AI_DEFAULT_IMAGE_PROMPT = '保留参考图主体神态与特征，简化复杂纹理，加一点可爱腮红';
const AI_QUICK_SUBJECTS = ['Q版小柴犬', '招财小猫咪', '像素小恐龙', '草莓小蛋糕', '宇航员小熊'];
const AI_IMAGE_INSPIRATIONS = [
    { id: 'blush', label: '萌系腮红', prompt: '保留参考图主体神态与特征，简化复杂纹理，加一点可爱腮红' },
    { id: 'outline', label: '粗黑描边', prompt: '保留主体特征，外轮廓加粗深色清晰描边，色块分明更像拼豆' },
    { id: 'whitebg', label: '纯白简底', prompt: '自动去除杂乱背景改为纯白底，只保留居中主体，平涂有限色块' },
    { id: 'chibi', label: 'Q版大头', prompt: '将主体调整为可爱Q版大头比例，突出五官神态，圆润简洁' },
    { id: 'candy', label: '糖果高饱和', prompt: '提亮整体色彩并提高饱和度，采用明亮糖果配色，对比清晰' },
    { id: 'sticker', label: '卡通贴纸', prompt: '卡通贴纸风格，主体外围留出柔和白边，色块干净无渐变' },
    { id: 'pixel', label: '像素复古', prompt: '强化像素块感与复古游戏质感，减少细碎杂色与阴影' },
    { id: 'pastel', label: '柔光治愈', prompt: '柔和粉彩治愈色调，减少暗部重阴影，适合制作桌面小摆件' },
];
const AI_STYLES = [
    {
        id: 'pixel',
        name: '经典拼豆',
        desc: '方格分明',
        tag: '推荐',
        dot: '#FF6B7E',
        swatches: ['#FF6B7E', '#FFC857', '#3ED9C0', '#F5EFE4'],
        prompt: '拼豆图纸像素画风格，清晰独立像素格，高饱和鲜艳纯色，色块对比分明无渐变，纯白干净背景，居中构图',
    },
    {
        id: 'chibi',
        name: 'Q版萌系',
        desc: '圆润可爱',
        tag: '卡通',
        dot: '#FFC857',
        swatches: ['#FFC857', '#FF9FAD', '#64B5F6', '#FFF3D9'],
        prompt: 'Q版二头身可爱卡通拼豆图纸初版，圆润轮廓，高饱和糖果配色，纯白背景',
    },
    {
        id: 'retro',
        name: '8-bit复古',
        desc: '街机像素',
        tag: '游戏',
        dot: '#3ED9C0',
        swatches: ['#3ED9C0', '#FF4655', '#5C6BC0', '#1B2436'],
        prompt: '复古8-bit红白机像素游戏拼豆风格，硬朗像素边缘，高对比鲜明经典配色，纯白背景',
    },
    {
        id: 'line',
        name: '简笔描边',
        desc: '粗线大块',
        tag: '易拼',
        dot: '#B9A7FF',
        swatches: ['#1B2436', '#B9A7FF', '#F5EFE4', '#FFC857'],
        prompt: '极简扁平插画拼豆初版，粗黑外轮廓描边，高饱和大色块平涂无阴影，色彩鲜明，纯白背景，极易下豆',
    },
    {
        id: 'pastel',
        name: '糖果粉彩',
        desc: '柔和治愈',
        tag: '治愈',
        dot: '#FF9FAD',
        swatches: ['#FFB7C5', '#B5EAD7', '#E2D4FF', '#FFF1C9'],
        prompt: '马卡龙低饱和粉彩糖果拼豆风格，柔和治愈配色，圆润可爱造型，纯白干净背景',
    },
    {
        id: 'morandi',
        name: '莫兰迪',
        desc: '高级灰调',
        tag: '质感',
        dot: '#9DB4C0',
        swatches: ['#9DB4C0', '#D4A5A5', '#A8B89C', '#E8DCCB'],
        prompt: '莫兰迪低饱和高级灰调拼豆像素风，优雅柔和撞色，干净大色块平涂无渐变，纯白干净背景',
    },
    {
        id: 'dopamine',
        name: '多巴胺',
        desc: '高饱和撞色',
        tag: '热门',
        dot: '#FF4F8B',
        swatches: ['#FF4F8B', '#FFE600', '#00D2FF', '#7B61FF'],
        prompt: '多巴胺高饱和撞色拼豆风格，明亮柠檬黄、电光蓝、玫粉等鲜明对比色块平涂，活力元气，纯白背景',
    },
    {
        id: 'sticker',
        name: '卡通贴纸',
        desc: '白边立体',
        tag: '爆款',
        dot: '#FF8A65',
        swatches: ['#FF8A65', '#FFD54F', '#4DD0E1', '#FFFFFF'],
        prompt: '可爱卡通模切贴纸拼豆风格，主体外围带一圈清晰粗白边与深色细描边，色块干净无渐变，居中构图',
    },
    {
        id: 'cream',
        name: '奶油手账',
        desc: '奶呼温柔',
        tag: '少女',
        dot: '#F7C5CC',
        swatches: ['#FFF5E4', '#F7C5CC', '#F6DF9F', '#BFE6DB'],
        prompt: '韩系奶油胶手账风拼豆初版，奶白、鹅黄、樱花粉温柔低对比纯色块，软萌圆润轮廓，纯白干净背景',
    },
    {
        id: 'anime',
        name: '二次元',
        desc: '清透漫感',
        tag: '动漫',
        dot: '#64B5F6',
        swatches: ['#64B5F6', '#FF80AB', '#FFE082', '#263238'],
        prompt: '日系二次元动漫赛璐璐平涂拼豆风格，清晰五官神态与发丝分块，明暗二分平涂无渐变，纯白背景',
    },
    {
        id: 'voxel',
        name: '方块积木',
        desc: '立体潮玩',
        tag: '潮玩',
        dot: '#4DB6AC',
        swatches: ['#4DB6AC', '#FF7043', '#FFCA28', '#37474F'],
        prompt: '立体像素积木潮玩拼豆风格，几何块面分明，有限纯色平涂，边缘利落干净，纯白干净背景',
    },
    {
        id: 'guochao',
        name: '国潮萌风',
        desc: '朱砂金彩',
        tag: '国风',
        dot: '#E53935',
        swatches: ['#E53935', '#FFB300', '#26A69A', '#212121'],
        prompt: '新中式国潮Q版萌系拼豆风格，朱砂红、琉璃金、黛青等经典国风高饱和配色，大色块平涂清晰轮廓，纯白背景',
    },
];
const CONTENT_RATIO = 0.9;   // 图案按比例缩放至板边长的 80%–100%（网页 customRatio=0.8，这里取中值 90%）
const EXPORT_CELL = 28;
const DRAW_CELL = 18;   // 编辑态每格内部像素
const RULER = 18;       // 编辑态逻辑边距（像素图导出等保留）
const RULER_PX = 24;    // 标尺留白宽度
const IRON_SECONDS = 4.5;           // 模拟烫豆动画时长（对齐网页 IRON_SECONDS）
const ZOOM_STEP = 1.3;              // 缩放按钮步进（网页 ×1.3）
const ZOOM_CELL_MAX_PX = 90;        // 缩放上限：每格最多 90px（网页 ZMAX）
const ZOOM_MIN_RATIO = 1 / 3;       // 缩放下限 = 适配缩放的 1/3（网页 ZMIN_RATIO）
const SRC_ZOOM_MIN = 0.5;           // 原图/转换图缩放范围（网页 ZV_MIN / ZV_MAX）
const SRC_ZOOM_MAX = 10;
const UNDO_MAX = 1000;             // 撤销步数上限（对齐网页 ED_UNDO_MAX）
const UNDO_CELL_BUDGET = 600000;   // 内存兜底：大板每步是整张网格快照，总格数超限就丢最旧的

// 历史版本会话 id（一次 studio 编辑会话一个，用于把多次“保存版本”关联成同一份图纸的历史）
function genSessionId() {
    return 's' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
}

// ===== 真实质感渲染（对齐网页 iron-gl / view-3d 着色器，Canvas2D 复刻）=====
// 说明：微信小程序 Canvas 2D 不支持 WebGL / Three.js / Path2D，无法运行网页原版 GPU 着色器。
// 以下用「同样的数学」（逐像元法线光照、逐方向熔合、中心孔收缩、材质噪声）在 Canvas2D 内复刻等效视觉。
const IRON_TABLE_HEX = '#F5F2EA';   // 烫豆底色 = 网页 --paper（孔里透出的也是它）
const IRON_HOLE = 0.14;             // 中心孔半径占比（与网页 uHole 一致）
const LIGHT = (() => { const v = [-0.42, 0.55, 0.72]; const l = Math.hypot(v[0], v[1], v[2]); return { x: v[0] / l, y: v[1] / l, z: v[2] / l }; })();
const HALF = (() => { const v = [LIGHT.x, LIGHT.y, 1]; const l = Math.hypot(v[0], v[1], v[2]); return { x: v[0] / l, y: v[1] / l, z: v[2] / l }; })();
const MAT_PLAIN = [0.56, 0.48, 0.12, 22];   // 漫反射底 / 漫反射 / 高光强度 / 高光锐度（网页 IRON_STYLES plain.mat）
function _off(w, h) { try { return wx.createOffscreenCanvas({ type: '2d', width: w, height: h }); } catch (e) { return null; } }
// 值噪声（对齐网页 vn3 / h21）
function _hf(p) { const x = Math.sin(p * 127.1) * 43758.5453; return x - Math.floor(x); }
function _vn2(px, py) { const ix = Math.floor(px), iy = Math.floor(py); const fx = px - ix, fy = py - iy; const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy); const a = _hf(ix + iy * 57.0), b = _hf(ix + 1 + iy * 57.0), c = _hf(ix + (iy + 1) * 57.0), d = _hf(ix + 1 + (iy + 1) * 57.0); return a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy; }
// 烫豆熔化度（与网页 ironCellMelt 同式，不含编辑重烫）
// 熔豆形状：四边各自外伸、四角各自圆角的圆角矩形（对齐网页 ironCellPath）
function ironCellPath(ctx, x, y, s, m, nf) {
    const cx = x + s / 2, cy = y + s / 2, R0 = 0.43;
    const ext = f => (R0 + (f > 0 ? (0.505 - R0) * f : (0.46 - R0) * m)) * s;
    const eE = ext(nf.E), eW = ext(nf.W), eS = ext(nf.S), eN = ext(nf.N);
    const rad = (a, b) => (R0 - (R0 - 0.26) * m) * (1 - Math.max(a, b) / Math.max(m, 1e-6)) * s;
    const lim = (rr, a, b) => Math.max(0, Math.min(rr, a, b));
    const L = cx - eW, Rt = cx + eE, T = cy - eN, B = cy + eS;
    const w = Rt - L, h = B - T;
    const rNE = lim(rad(nf.N, nf.E), w / 2, h / 2), rSE = lim(rad(nf.S, nf.E), w / 2, h / 2), rSW = lim(rad(nf.S, nf.W), w / 2, h / 2), rNW = lim(rad(nf.N, nf.W), w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(L + rNW, T);
    ctx.lineTo(Rt - rNE, T); if (rNE) ctx.arcTo(Rt, T, Rt, T + rNE, rNE);
    ctx.lineTo(Rt, B - rSE); if (rSE) ctx.arcTo(Rt, B, Rt - rSE, B, rSE);
    ctx.lineTo(L + rSW, B); if (rSW) ctx.arcTo(L, B, L, B - rSW, rSW);
    ctx.lineTo(L, T + rNW); if (rNW) ctx.arcTo(L, T, L + rNW, T, rNW);
    ctx.closePath();
}
// 球体豆贴图（真法线 + Blinn-Phong 高光），按色号缓存
const _spriteCache = {};
function beadSprite(hex) {
    if (_spriteCache[hex]) return _spriteCache[hex];
    const N = 72; const cv = _off(N, N);
    if (!cv || !cv.getContext) { const o = { fb: true, hex: hex }; _spriteCache[hex] = o; return o; }
    const octx = cv.getContext('2d'); const img = octx.createImageData(N, N);
    const rgb = (palette.hexToRgb && palette.hexToRgb(hex)) || { r: 255, g: 255, b: 255 };
    const R = N / 2, mat = MAT_PLAIN, L = LIGHT, H = HALF;
    for (let yy = 0; yy < N; yy++) for (let xx = 0; xx < N; xx++) {
        const dx = (xx + 0.5 - R) / R, dy = (yy + 0.5 - R) / R, r2 = dx * dx + dy * dy;
        const i = (yy * N + xx) * 4;
        if (r2 > 1) { img.data[i + 3] = 0; continue; }
        const nz = Math.sqrt(1 - r2), nx = dx, ny = dy;
        const ndl = Math.max(nx * L.x + ny * L.y + nz * L.z, 0);
        const ndh = Math.max(nx * H.x + ny * H.y + nz * H.z, 0);
        const spec = mat[2] * Math.pow(ndh, mat[3]);
        const diff = (mat[0] + mat[1] * ndl) / (mat[0] + mat[1] * L.z);
        img.data[i] = Math.min(255, rgb.r * diff + 255 * spec);
        img.data[i + 1] = Math.min(255, rgb.g * diff + 255 * spec);
        img.data[i + 2] = Math.min(255, rgb.b * diff + 255 * spec);
        img.data[i + 3] = 255;
    }
    octx.putImageData(img, 0, 0); _spriteCache[hex] = cv; return cv;
}
// 烫豆材质贴图（澡巾/毛巾的凹凸；细闪/粗闪留白，单独画发光点）
const _matCache = {};
function ironMaterial(style, scale) {
    // scale：网页 IRON_PARAMS.scale —— 板越大纹理颗粒越大（贴图噪声频率按 1/scale 缩放）
    const key = style + '@' + (scale || 1);
    if (_matCache[key]) return _matCache[key];
    const T = 128, cv = _off(T, T); const o = { tile: null };
    const sc = 1 / Math.max(0.2, scale || 1);
    if (cv && cv.getContext) {
        const octx = cv.getContext('2d'); const img = octx.createImageData(T, T); const data = img.data;
        if (style === 'bath') {
            // 澡巾：细密均匀的小颗粒（整体平整工整）—— alpha 提高，颗粒明显可见
            for (let i = 0; i < T * T; i++) { const x = i % T, y = (i / T) | 0; const n = _vn2(x * 0.5 * sc, y * 0.5 * sc) * 0.6 + _vn2(x * 1.2 * sc, y * 1.2 * sc) * 0.4; const v = (n - 0.5) * 130; const k = i * 4; data[k] = data[k + 1] = data[k + 2] = v > 0 ? 255 : 0; data[k + 3] = Math.min(220, Math.abs(v)); }
        } else if (style === 'towel') {
            // 毛巾：毛圈凸起 + 表面绒毛，起伏更明显（与澡巾形成鲜明对比）
            for (let i = 0; i < T * T; i++) { const x = i % T, y = (i / T) | 0; const tb = Math.max(0, (_vn2(x * 0.4 * sc, y * 0.4 * sc) * 0.62 + _vn2(x * 0.9 * sc, y * 0.9 * sc) * 0.38) - 0.4) / 0.6; const fiber = Math.pow(Math.max(0, 1 - Math.abs(_vn2(x * 0.15 * sc, y * 0.15 * sc) * 2 - 1)), 3); const v = (tb - 0.5) * 120 + fiber * 60; const k = i * 4; data[k] = data[k + 1] = data[k + 2] = v > 0 ? 255 : 0; data[k + 3] = Math.min(235, Math.abs(v)); }
        } else { for (let i = 0; i < T * T * 4; i += 4) data[i + 3] = 0; }
        octx.putImageData(img, 0, 0); o.tile = cv;
    }
    _matCache[key] = o; return o;
}

const TOOL_LABELS = { pen: '画笔', eraser: '橡皮', eyedropper: '取色', fill: '填充', lasso: '套索' };
const TOOL_HINTS = {
    pen: '点按/拖动填色',
    eraser: '点按/拖动擦除',
    eyedropper: '点击取格子颜色',
    fill: '点击填充相连同色区域',
    lasso: '拖动圈选像素；选中后可拖走或填充选区',
};

function emptyGrid(w, h) {
    const g = new Array(w * h);
    for (let i = 0; i < g.length; i++) g[i] = null;
    return g;
}
/* 尺寸预览：把网格按最近邻重采样到目标规格。
   网页做法是每个尺寸各自存一份转换结果；这里没有离线转换管线，所以直接对当前网格做最近邻缩放，
   既不丢内容也让用户可以先「看」再「选」（对齐网页 thumb() 的预览语义）。 */
function resampleGrid(src, sw, sh, dw, dh) {
    const out = new Array(dw * dh);
    for (let y = 0; y < dh; y++) {
        const sy = Math.min(sh - 1, Math.floor(y * sh / dh));
        for (let x = 0; x < dw; x++) {
            const sx = Math.min(sw - 1, Math.floor(x * sw / dw));
            const c = src[sy * sw + sx];
            out[y * dw + x] = (c && !c.transparent) ? { hex: c.hex, code: c.code } : null;
        }
    }
    return out;
}
// 网页 paletteNote：tier 套装色板只用套装内的色号，其它按原图颜色匹配
function paletteNoteOf(opt) {
    return (opt && opt.group === 'MARD') ? '只用套装内的色号' : '按原图颜色匹配';
}
function hex2rgb(hex) {
    const s = String(hex || '').replace('#', '');
    if (s.length !== 3 && s.length !== 6) return [255, 255, 255];
    const f = s.length === 3 ? s.split('').map(c => c + c).join('') : s;
    const n = parseInt(f, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/* 把网格画成「1 像素 / 格」的缩略图 dataURL（复用页面上的离屏 #sampleCanvas），对齐网页 size-card 的 <img> 预览 */
function gridToThumb(canvas, grid, w, h) {
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const c = grid[y * w + x];
        const rgb = (c && !c.transparent) ? hex2rgb(c.hex) : [255, 255, 255];
        const o = (y * w + x) * 4;
        img.data[o] = rgb[0]; img.data[o + 1] = rgb[1]; img.data[o + 2] = rgb[2]; img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL('image/png');
}
function deepCopyGrid(g) {
    if (!g) return [];
    const n = new Array(g.length);
    for (let i = 0; i < g.length; i++) {
        const c = g[i];
        n[i] = c ? { code: c.code, hex: c.hex, name: c.name, transparent: !!c.transparent, r: c.r, g: c.g, b: c.b } : null;
    }
    return n;
}
function sameCell(a, b) {
    // 空格有三种表示：null、{transparent:true}、undefined —— 统一按「无豆」处理，
    // 否则「修改 N 格」会把上一版解码出的 transparent 空格全算成改动。
    const ax = (a && !a.transparent) ? a : null;
    const bx = (b && !b.transparent) ? b : null;
    if (!ax && !bx) return true;
    if (!ax || !bx) return false;
    return ax.code === bx.code;
}
function sameGrid(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameCell(a[i], b[i])) return false;
    return true;
}
function mirrorGrid(grid, w, h) {
    const out = new Array(w * h);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) out[y * w + x] = grid[y * w + (w - 1 - x)];
    return out;
}
function pointInPolygon(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
        const inter = ((yi > py) !== (yj > py)) &&
            (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi);
        if (inter) inside = !inside;
    }
    return inside;
}

Page({
    data: {
        icons: ICONS,           // 工具图标（SVG data URI，见 utils/icons.js）
        mode: 'image',          // image | blank
        removeBgLevel: 0,       // 抠图去背景暂屏蔽：0 保留背景
        srcImage: '', origSrcImage: '', aiGenerated: false,
        viewState: 'empty',     // empty | ready | result
        viewTab: 'grid',        // source | pixel | grid
        viewMode: '2d',         // 2d | 3d
        camTilt: 'show',        // 3D 镜头：show(斜视) | top(俯视)
        sizePresets: SIZE_PRESETS,
        // C. 默认网格由 29×29 提到 48×48：29×29（841格）装不下照片的五官/轮廓，48×48（2304格）才谈得上神韵
        gridW: 52, gridH: 52, customN: 52, customEcho: '×52', customValid: true, customBad: false,
        paletteOptions: palette.PALETTE_LIST,
        paletteGroups: palette.PALETTE_GROUPS,
        paletteIndex: 0, paletteId: 'MARD221', paletteNote: '只用套装内的色号', contentW: 0, contentH: 0,   // 默认对齐网页 palettes[0]
        paletteCollapsed: false,
        budgetCollapsed: false,
        paletteColors: palette.getPalette('MARD221').colors,
        beadSizeMm: 5,
        budget: 16,
        // 颜色数量刻度：对齐网页 budgetTicks —— 每档显示「实际会用到的色数」，可点切换
        // 档位标签：主数字=该档色数（与滑块位置一一对应，旋钮会正好卡在上面），副数字=该档实际会用多少色
        budgetLevels: [3, 12, 16, 22, 30].map(s => ({
            step: s, colors: 0, pos: Math.round((s - 3) / 27 * 1000) / 10
        })),
        // D. 轮廓增强（非锐化掩模 + 对比度/饱和度），让同样格数下轮廓更清晰、更有「神韵」
        generating: false,
        mirror: false,
        zoom: 1, zoomPercent: 100, atFit: true, glZoomPercent: 100,
        srcZoom: 1, srcZoomPercent: 100, srcAtFit: true,
        pixelZoom: 1, pixelZoomPercent: 100, pixelAtFit: true,
        canvasPx: 0, canvasPxH: 0, containerW: 320,
        currentColor: { code: 'H6', hex: '#2F2B2F', name: '炭灰' },
        activeCode: null,        // 当前选中的“在拼色/选色反馈”，仅在用户主动点选颜色时赋值；为 null 时不发光
        activeColorInfo: null,
        tool: 'pen', toolLabel: '画笔', toolHint: TOOL_HINTS.pen,
        lassoMode: 'draw',       // draw: 圈选全部 | color: 按色圈选
        // 颜色面板
        usedColors: [], showAllPalette: false, palSearch: '', palFilter: 'all', filteredPalette: [],
        // 统计 / 孤立像素
        stats: { counts: [], totalCount: 0, colorCount: 0 },
        islandCount: 0, islandList: [], removedIslands: [], highlightIsland: null,
        // 进度打卡
        ticked: {}, progressPct: 0, placedBeads: 0, tickedCount: 0,
        // 辅助拼豆：用量/色号视图、悬停读出、正在下载提示
        progView: 'code', progCounts: [], readout: null, dlStatus: '',
        palLeft: 0, palTop: 0,          // 全部色号浮层的位置（视口坐标）
        // 注：光标的位置/显示状态放在实例字段 this._cur 上，**不走 setData** ——
        // setData 会触发整页渲染，拖动时每帧都 setData 会让主线程卡住（松手响应延迟）。
        // 标题
        title: '未命名图纸', editingTitle: false, titleDraft: '',
        // dock
        dockStage: 'plan',      // plan | edit | codes
        activePlanSection: 'budget',
        dockPos: 'bottom',      // left | bottom（小程序默认底部抽屉）
        dockCollapsed: true,
        canvasFullscreen: false,
        // 模拟烫豆
        ironOn: false, ironMelt: 0, ironStyle: 'plain', ironGlow: true, ironPlaying: false, ironGLFailed: false,
        // 套索选区
        hasSelection: false, selectionCount: 0,
        // 海报抽屉
        posterOpen: false, posterReady: false, posterPreview: '', posterBg: '#0F1923',
        posterMain: 'board', posterIronStyle: 'plain', shareMenuOpen: false, shareMainLabel: '图纸', posterGrid: true, posterPattern: true, posterGlow: true, posterRound: false,
        posterFmtOptions: ['PNG', 'JPG'], posterFmtIndex: 0,
        posterThumbs: [], thumbMenuOpen: false, thumbLabel: '无', thumbMenuItems: [],   // 底部栏：选中的烫后小图（可多选）
        fmLeft: 0, fmTop: 0, fmW: 200, fmH: 200, // 悬浮下拉的位置（相对抽屉）
        posterChipLevel: 3,          // 0=关；1~5 → CHIP_COLS[档-1]（对齐网页）
        posterChipsPerRow: 12, posterSource: true, posterIron: false, posterFmt: 'PNG',
        // 缩放滑块范围
        zoomMin: 50, zoomMax: 300,
        // 真实可用高度（px），避免 100vh 在带导航栏机型上溢出导致整页滚动
        appH: 0,
        // 原图旋转角度（0/90/180/270），用于「旋转图片」
        rotate: 0,
        // 真 3D（WebGL 画布）是否可见：仅当 3D 视图 + 拼豆图纸 + 已有图纸
        showGL: false,
        // 历史版本（下拉面板 + 当前版本名）
        showVersionPanel: false, overlaySnap: '',
        templateCats: [], templateAll: [], templateItems: [], templateCat: 'all', showTemplateLib: false,
        versions: [],
        currentVersion: null,
        // ===== AI 生图（辅助拼豆）=====
        aiPanelOpen: false,
        showShareQuotaModal: false,
        aiView: 'form',            // form | result
        aiMode: 'image',           // image | text（默认突出照片转拼豆风）
        aiPrompt: AI_DEFAULT_IMAGE_PROMPT,
        aiStyleId: 'pixel',
        aiStyles: AI_STYLES,
        aiQuickSubjects: AI_QUICK_SUBJECTS,
        aiImageInspirations: AI_IMAGE_INSPIRATIONS,
        aiInspireId: 'blush',
        aiUploadingRef: false,
        aiRefImage: '',            // 图生图参考图本地临时路径
        aiRefFileID: '',           // 图生图参考图云存储 fileID
        aiRefTempURL: '',          // 图生图参考图临时 URL（传给云函数）
        aiSize: '1024x1024',
        aiLoading: false,
        aiElapsed: 0,
        aiStageText: '',
        aiProgress: 0,
        aiReadyNotice: false,
        aiResult: null,            // {url, fileID, width, height}
        aiSizes: [
            { label: '1:1', v: '1024x1024' },
            { label: '16:9', v: '1280x720' },
            { label: '9:16', v: '720x1280' },
        ],
        quotaRemaining: 0,
        quotaTotal: 0,
        shareToday: 0,
        shareLimit: 10,
    },

    onLoad(query) {
        // 原生导航栏：与首页奶白纸面同色
        try { wx.setNavigationBarColor({ frontColor: '#000000', backgroundColor: '#F8F3E9' }); } catch (e) { }
        const mode = (query && (query.mode === 'blank' ? 'blank' : 'image'));
        this.grid = null;
        this.srcImg = null;
        this.history = [];
        this.redoStack = [];
        this._undoCells = 0; this._redoCells = 0;
        this.cr = null;
        this.wrapW = 0; this.wrapH = 0;
        this.lineStart = null;
        this.lassoPath = [];
        this.selection = [];
        this.moveSelOrigin = null;
        this.canvas = null; this.ctx = null;
        this._gl = null; this._glFailed = false;   // 真 3D 渲染器实例 / 初始化失败标记
        // 历史版本会话：复用上次会话（持久化跨页面重载），无则新建；若从画廊带 workId 进入则以其为会话
        try {
            // 历史版本按「项目」隔离：一个图片/画布 = 一个项目，各项目各有各的版本，互不串
            const last = wx.getStorageSync('last_studio_project');
            if (query && query.workId) {
                const existing = worksStore.WorksStore.get(query.workId);
                this.projectId = (existing && existing.projectId) ? existing.projectId : query.workId;
            } else {
                this.projectId = last || genSessionId();
            }
            wx.setStorageSync('last_studio_project', this.projectId);
        } catch (e) { this.projectId = genSessionId(); }
        try { this.winH = (wx.getSystemInfoSync() && wx.getSystemInfoSync().windowHeight) || 700; } catch (e) { this.winH = 700; }
        try {
            const info = wx.getSystemInfoSync();
            const w = (info && info.windowWidth) || 375;
            this.containerW = Math.round(w * (1 - 56 / 750));
            const h = (info && info.windowHeight) || 700;
            this.appHpx = Math.round(h);
        } catch (e) { this.containerW = 320; this.appHpx = 700; }
        this.setData({ mode: mode, containerW: this.containerW, appH: this.appHpx, viewTab: mode === 'image' ? 'source' : 'grid' });
        if (mode === 'blank') {
            this.grid = emptyGrid(52, 52);
            this.newProject();   // 新画布 = 新项目
            // 手绘画布直接进「图纸编辑」步：画笔、当前颜色、全部色号都在这一步，
            // 停在「规格调整」的话进来什么也画不了（没有选色入口）
            this.setData({ viewState: 'result', viewTab: 'grid', dockStage: 'edit', title: '手绘图纸 ' + this.fmtDate(new Date()) });
            // 从作品库/详情「继续编辑」进入：把已保存作品载入画布
            if (query && query.workId) {
                const wid = query.workId;
                const pidx = Number(query.plate || 0) || 0;
                setTimeout(() => this.loadWorkById(wid, pidx), 60);
            } else if (query && query.template) {
                const tid = query.template;
                setTimeout(() => this.loadTemplateById(tid, (ok) => {
                    if (ok) this.setData({ title: '模板 ' + (getTemplates().getTemplate(tid) ? (getTemplates().getTemplate(tid).name || tid) : tid) });
                }), 60);
            }
        }
        this.loadVersions();
        // AI 生图：进入页面先拉取剩余次数，并开启右上角转发
        this._pageUnloaded = false;
        this.loadQuota();
        try { wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] }); } catch (e) {}
        if (query && query.openAi === '1') {
            const initAiMode = query.aiMode === 'image' ? 'image' : (query.aiMode === 'text' ? 'text' : '');
            this._openAiTimer = setTimeout(() => {
                if (this._pageUnloaded) return;
                this.openAiPanel(initAiMode ? { currentTarget: { dataset: { mode: initAiMode } } } : undefined);
            }, 120);
        }
    },

    onReady() { this.initCanvas(); },
    onShow() {
        this._pageHidden = false;
        if (this._pendingShareReward) {
            this._pendingShareReward = false;
            clearTimeout(this._shareRewardTimer);
            this.addShareQuota();
        } else {
            // 跨天从后台切回小程序时不会走 onLoad，需刷新额度状态以同步跨天重置
            this.loadQuota();
        }
        if (this._gl && this.data.showGL) this._gl.start();
        if (this.data.ironOn && this.data.viewMode === '2d') this.startIronLoop();
        if (this._resumeIron) { this._resumeIron = false; this._ironPlaying = true; this._ironLastT = null; this._ironTick(); }
    },
    onHide() {
        this._pageHidden = true;
        if (this._gl) this._gl.stop();
        this.stopIronLoop();
        this._resumeIron = !!this._ironPlaying;
        this.ironStop();
    },
    onUnload() {
        this._pageHidden = true;
        this._pageUnloaded = true;
        clearTimeout(this._openAiTimer);
        if (this._initTimers) { this._initTimers.forEach((t) => clearTimeout(t)); this._initTimers = null; }
        clearTimeout(this._layoutTimer);
        clearTimeout(this._glPaintTimer);
        clearTimeout(this._shareRewardTimer);
        if (this._stopAiTimer) this._stopAiTimer();
        this.ironStop();
        this.stopIronLoop();
        this.disposeGL();
        this.srcImg = null;
        this.grid = null;
        this.history = [];
        this.redoStack = [];
    },
    // 屏幕旋转 / 系统尺寸变化时，舞台尺寸会变，必须重新测量并重置画布，避免画布按旧尺寸溢出
    onResize() {
        const that = this;
        this.measureWrap(() => {
            const z = that.computeFitZoom();
            that.setData({ zoom: z, zoomPercent: 100, atFit: true }, () => {
                that.applyCanvasSize();
                that.drawAll();   // applyCanvasSize 会清空画布，必须无条件重绘
                if (that._gl && that.wrapW && that.wrapH) { that._gl.resize(that.wrapW, that.wrapH); that._gl.update(that); }
                that.captureRect();
            });
        });
    },

    /* ---------- 画布初始化 ---------- */
    initCanvas() {
        const that = this;
        this._initTimers = [];
        // 先让布局稳定一帧（面板内容高度会随数据变化），再取画布节点与尺寸画第一帧：
        // 否则第一帧按旧尺寸画，纸面只覆盖一部分，之后再补一次 —— 看着就是「先画画布、背景过一会儿才补上」
        this._initTimers.push(setTimeout(() => {
            if (that._pageUnloaded) return;
            wx.createSelectorQuery().select('#viewCanvas').fields({ node: true }).exec((res) => {
                if (that._pageUnloaded || !res || !res[0] || !res[0].node) return;
                that.canvas = res[0].node;
                try { that.ctx = that.canvas.getContext('2d'); } catch (e) { console.warn('[GL3D/studio] getContext 失败', e); that.ctx = null; }
                that.measureWrap(() => {
                    if (that._pageUnloaded) return;
                    const z = that.computeFitZoom();
                    that.setData({ zoom: z, zoomPercent: 100, atFit: true }, () => {
                        that.applyCanvasSize();
                        that.drawAll();
                        that.captureRect();
                    });
                });
                // 首屏布局往往在 onReady 之后才稳定，仅在尺寸确实变化时才重新适配与重绘，避免无意义重复绘制
                const recheck = () => {
                    if (that._pageUnloaded) return;
                    that.remeasure((changed) => {
                        if (changed) that.reacquireCanvas(() => that.drawAll());
                    });
                };
                that._initTimers.push(setTimeout(recheck, 320));
                that._initTimers.push(setTimeout(recheck, 900));
            });
        }, 60));
    },
    // 重新测量画布尺寸并按需重新适配。
    // 布局一变（工具条出现/消失、面板展开收起、首屏渲染后才稳定）画布高度就变，
    // 缓存的 wrapW/wrapH 过期会导致「图缩在角上 / 留出一条黑带」。
    // 布局常在下一帧才稳定（面板内容展开/收起、切换步骤、字体加载），
    // 补量一次：尺寸变了就重新适配 + 重绘。
    // 否则画布按旧尺寸画，纸面只覆盖一部分 —— 看起来就是「先画画布、背景过一会儿才补上」。
    watchLayout() {
        const that = this;
        if (this._layoutTimer) clearTimeout(this._layoutTimer);
        this._layoutTimer = setTimeout(() => {
            wx.createSelectorQuery().select('#canvasWrap').boundingClientRect((r) => {
                if (!r || r.width < 60 || (r.height || r.width) < 60) return;
                const w = r.width, h = r.height || r.width;
                if (Math.abs((that.wrapW || 0) - w) < 1 && Math.abs((that.wrapH || 0) - h) < 1) return;
                that.wrapW = w; that.wrapH = h;
                if (that._gl) that._gl.resize(w, h);
                const redraw = () => that.reacquireCanvas(() => that.drawAll());
                if (!that._userZoomed && that.grid && that.data.viewState === 'result') {
                    const z = that.computeFitZoom();
                    that.setData({ zoom: z, zoomPercent: 100, atFit: true }, redraw);
                } else redraw();
            }).exec();
        }, 260);
    },

    remeasure(cb) {
        const that = this;
        wx.createSelectorQuery().select('#canvasWrap').boundingClientRect((r) => {
            if (!r) { if (cb) cb(false); return; }
            const w = r.width, h = r.height || r.width;
            if (w < 60 || h < 60) { if (cb) cb(false); return; }   // 布局还没撑开，这次测量作废
            const changed = Math.abs((that.wrapW || 0) - w) > 1 || Math.abs((that.wrapH || 0) - h) > 1;
            that.wrapW = w; that.wrapH = h;
            if (changed && that._gl) that._gl.resize(w, h);
            const done = () => { if (cb) cb(changed); };
            if (changed && !that._userZoomed && that.grid && that.data.viewState === 'result') {
                const z = that.computeFitZoom();
                that.setData({ zoom: z, zoomPercent: 100, atFit: true }, done);
                return;
            }
            done();
            that.watchLayout();
        }).exec();
    },
    measureWrap(cb) {
        const that = this;
        wx.createSelectorQuery().select('#canvasWrap').boundingClientRect((r) => {
            // 量到明显不合理的尺寸（首屏布局还没撑开）就丢弃，避免用 0 高度去算缩放
            if (r && r.width >= 60 && (r.height || r.width) >= 60) { that.wrapW = r.width; that.wrapH = r.height || r.width; }
            that.watchLayout();
            // 画布尺寸变了：用户没手动缩放过就自动重新适配，
            // 否则收起面板后画布变高、图纸仍是旧缩放 → 底部留出一条空白黑带
            if (!this._userZoomed && this.grid && this.data.viewState === 'result') {
                const z = that.computeFitZoom();
                that.setData({ zoom: z, zoomPercent: 100, atFit: true }, () => { if (cb) cb(); });
                return;
            }
            if (cb) cb();
        }).exec();
    },
    // assumeRuler：调用方即将切到「拼豆图纸」页签时传 true，
    // 免得在 viewTab 还是 source 的情况下按「无标尺」算出偏大的缩放（图纸会溢出画布被裁）
    computeFitZoom(assumeRuler) {
        const { gridW, gridH } = this.data;
        const wW = Math.max(40, this.wrapW || 350), wH = Math.max(40, this.wrapH || (this.wrapW || 350));
        // 标尺属于平面图纸视图；其他视图按完整舞台适配。
        const hasRuler = !!assumeRuler || (this.data.viewTab === 'grid' && this.data.viewMode === '2d' && !this.data.ironOn);
        const ruler = hasRuler ? RULER_PX : 0;
        const availW = Math.max(10, wW - ruler), availH = Math.max(10, wH - ruler);
        const gW = gridW * DRAW_CELL, gH = gridH * DRAW_CELL;
        let z = Math.min(availW / gW, availH / gH);
        // 每格像素要取整，取整后可能反而放不下（52×7=364 > 可用宽 356），
        // 那图纸右侧会被画布裁掉、画笔落到看不见的地方 → 按取整后的格数再校验一次
        let cell = Math.max(1, Math.round(DRAW_CELL * z));
        while (cell > 1 && (gridW * cell > availW || gridH * cell > availH)) cell--;
        z = cell / DRAW_CELL;
        // 不抬高下限：小屏 / 大网格也要能完整看见
        return Math.max(0.05, Math.min(4, z));
    },
    // 设备像素比：canvas 内部按 DPR 放大再缩放绘制，避免高清屏发虚
    dpr() {
        if (!this._dpr) {
            try { this._dpr = (wx.getSystemInfoSync() && wx.getSystemInfoSync().pixelRatio) || 2; } catch (e) { this._dpr = 2; }
            this._dpr = Math.min(2, Math.max(1, this._dpr));
        }
        return this._dpr;
    },
    // 画布元素固定为舞台(view)尺寸，内部按 DPR 放大；缩放/居中改为绘制变换，元素永不溢出 → 不再悬浮
    sizeCanvasToView() {
        if (!this.canvas || !this.ctx) return;
        const dpr = this.dpr();
        const w = Math.max(1, Math.round(this.wrapW || 350));
        const h = Math.max(1, Math.round(this.wrapH || 350));
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.scale(dpr, dpr);
        this.setData({ canvasPx: w, canvasPxH: h, canvasHalf: Math.round(w / 2), canvasHalfH: Math.round(h / 2) });
    },
    // 计算「网格 → 视图」的绘制度量：缩放后逻辑尺寸 + 居中偏移（供绘制与触摸换算共用）
    viewMetrics() {
        const { gridW, gridH, zoom } = this.data;
        const cell = Math.max(1, Math.round(DRAW_CELL * zoom));
        const gW = gridW * cell, gH = gridH * cell;
        const hasRuler = this.data.viewTab === 'grid' && this.data.viewMode === '2d' && !this.data.ironOn;
        const ruler = hasRuler ? RULER_PX : 0;
        // 标尺带贴画布外框（左上角），图纸在「去掉标尺带后的可用区」里居中
        // （对齐网页：标尺画布外框、图纸独立居中，刻度数字再按图纸位置对齐）
        const availW = Math.max(10, this.wrapW - ruler), availH = Math.max(10, this.wrapH - ruler);
        const ox = Math.round(ruler + Math.max(0, (availW - gW) / 2) + (this.viewPanX || 0));
        const oy = Math.round(ruler + Math.max(0, (availH - gH) / 2) + (this.viewPanY || 0));
        // 关键：每格视图尺寸必须取整，否则 fillRect/strokeRect 落在小数坐标上会被抗锯齿虚化（图纸发糊的主因）
        const W = gW, H = gH;
        this.viewOx = ox; this.viewOy = oy; this.viewZoom = zoom; this.viewW = W; this.viewH = H;
        return { W: W, H: H, ox: ox, oy: oy, cell: cell, zoom: zoom };
    },
    // 网格坐标 → 画布整数坐标：所有 fillRect/strokeRect 都走这里，保证像素落在整数边界上（锐利不发虚）
    cellPos(m, x, y) {
        // 统一用取整后的 m.cell：网格线、色块、标尺、触摸命中必须同一套坐标，
        // 否则浮点 spacing 会逐列累积错位（色块漂移、点到的格子不是看到的那格）
        return {
            px: Math.round(m.ox + x * m.cell),
            py: Math.round(m.oy + y * m.cell)
        };
    },
    applyCanvasSize() { this.sizeCanvasToView(); },
    captureRect() {
        const that = this;
        wx.createSelectorQuery().select('#viewCanvas').boundingClientRect((r) => { if (r) that.cr = r; }).exec();
    },

    /* ---------- 选图 / 生成（图片转图纸） ---------- */
    // 精确区域平均下采样（box filter，alpha 加权）：把 src(sw×sh) 缩小到 dw×dh。
    // 每个输出格取其覆盖的所有源像素按 alpha 加权求均值，避免透明边缘黑/灰边；
    // 同时保证「覆盖区内全部像素都参与」，彻底解决点采样丢细节的问题。
    boxAverage(src, sw, sh, dw, dh) {
        const out = new Uint8ClampedArray(dw * dh * 4);
        for (let y = 0; y < dh; y++) {
            const sy0 = Math.floor(y * sh / dh);
            const sy1 = Math.max(sy0 + 1, Math.ceil((y + 1) * sh / dh));
            for (let x = 0; x < dw; x++) {
                const sx0 = Math.floor(x * sw / dw);
                const sx1 = Math.max(sx0 + 1, Math.ceil((x + 1) * sw / dw));
                let r = 0, g = 0, b = 0, aSum = 0, wSum = 0;
                for (let sy = sy0; sy < sy1; sy++) {
                    const rowOff = sy * sw * 4;
                    for (let sx = sx0; sx < sx1; sx++) {
                        const o = rowOff + sx * 4;
                        const a = src[o + 3] / 255;
                        r += src[o] * a; g += src[o + 1] * a; b += src[o + 2] * a;
                        aSum += src[o + 3]; wSum += a;
                    }
                }
                const denom = wSum || 1;
                const oi = (y * dw + x) * 4;
                out[oi] = r / denom; out[oi + 1] = g / denom; out[oi + 2] = b / denom;
                out[oi + 3] = aSum / ((sx1 - sx0) * (sy1 - sy0) || 1);
            }
        }
        return out;
    },
    // 轮廓增强：非锐化掩模（unsharp mask）+ 对比度/饱和度提升。
    // 在中间分辨率(16×)上做，只动不透明区域，避免透明边缘产生黑/灰边。
    chooseImage(e) {
        const that = this;
        // 「相册」「拍照」分开：sourceType 只给一个来源，相册不会先弹「拍照/相册」选择框
        const isCamera = !!(e && e.currentTarget && e.currentTarget.dataset.src === 'camera');
        const src = isCamera ? 'camera' : 'album';
        if (isCamera) {
            // 开发者工具没有摄像头：sourceType:['camera'] 会被静默退回成「选图片」，
            // 这里提前说明，避免以为功能没生效
            let platform = '';
            try { platform = (wx.getSystemInfoSync() && wx.getSystemInfoSync().platform) || ''; } catch (e2) { }
            if (platform === 'devtools') {
                wx.showToast({ title: '开发者工具没有摄像头，请用真机拍照', icon: 'none', duration: 2500 });
                return;
            }
        }
        wx.chooseMedia({
            count: 1, mediaType: ['image'], sourceType: [src],
            // 允许选原图或压缩图：内容安全送检前会自动压缩到 ≤1MB，原图可用于高精度转换
            sizeType: ['original', 'compressed'],
            success(res) {
                const file = res.tempFiles[0];
                // 先做内容安全校验：违规图片直接拦截，不进入转换流程（审核要求：任意发布场景都需经内容安全 API）
                that.checkAndLoad(file);
            },
            fail(err) {
                const msg = (err && err.errMsg) || '';
                if (msg.indexOf('cancel') >= 0) return;
                wx.showToast({ title: isCamera ? '无法调用相机，请检查相机权限' : '选择图片失败', icon: 'none' });
            },
        });
    },
    // 内容安全校验通过后才加载图片（含相机拍摄的图片）
    checkAndLoad(file) {
        const that = this;
        wx.showLoading({ title: '内容安全检查中' });
        contentCheck.checkImage(file.tempFilePath).then((r) => {
            wx.hideLoading();
            if (!r.pass) {
                // 违规 → 提示「含违规信息」；图片过大 → 提示换小图；检测失败 → 提示重试
                let title = '内容安全检查失败', content = '图片校验未通过，请稍后重试';
                if (r.reason === 'violation') { title = '发布失败'; content = '您发布的内容含违规信息，请更换图片'; }
                else if (r.reason === 'oversize') { title = '图片过大'; content = '请选择不超过1MB的图片'; }
                wx.showModal({ title: title, content: content, showCancel: false });
                return;
            }
            // 选了图就必须切到 image 模式：否则「生成图纸」按钮（要求 mode==='image'）不显示，generate() 也会因 mode!=='image' 提前 return
            that.newProject();   // 换了一张图 = 新项目，历史版本重来
            that.origSrcImg = null;
            that.setData({
                srcImage: file.tempFilePath, origSrcImage: '', aiGenerated: false, mode: 'image', viewState: 'ready', viewTab: 'source',
                aiRefImage: '', aiRefFileID: '', aiRefTempURL: '',
            }, () => {
                // 工具条出现了 → 画布变矮，必须重新测量再画（否则原图会缩在角上）
                that.remeasure(() => that.reacquireCanvas(() => that.drawAll()));
                that.loadSourceImage(file.tempFilePath);
            });
        });
    },
    // 回到之前选的那张图：点过「空白画布」之后也能切回来
    // （备份里有过生成的图纸就还原图纸，否则显示原图；原图本身 srcImg 一直留着）
    backToSource() {
        if (!this.data.srcImage) return;
        const b = this._imgGridBackup;
        if (b && b.grid && b.grid.length) {
            this.grid = b.grid;
            this.history = []; this.redoStack = []; this._undoCells = 0; this._redoCells = 0;
            this.setData({
                mode: 'image', viewState: b.viewState || 'result', viewTab: b.viewTab || 'grid',
                gridW: b.gridW, gridH: b.gridH, paletteId: b.paletteId,
                contentW: b.contentW, contentH: b.contentH, mirror: false
            }, () => {
                const that = this;
                // 先重新测量再算适配：否则用旧画布尺寸算出的缩放会让图纸出界、图案看不见
                that.remeasure(() => {
                    const z = that.computeFitZoom(true);
                    that.setData({ zoom: z, zoomPercent: 100, atFit: true }, () => {
                        that.reacquireCanvas(() => { that.drawAll(); that.computeStats(); that.updateShowGL(); });
                    });
                });
            });
            return;
        }
        this.setData({ mode: 'image', viewState: 'ready', viewTab: 'source' }, () => {
            this.remeasure(() => this.reacquireCanvas(() => this.drawAll()));
        });
    },
    /* ---------- 项目（历史版本的归属单位） ---------- */
    // 开一个新项目（换图片 / 新建画布 / 载入模板）：换 projectId，版本列表随之清空
    newProject() {
        this.projectId = genSessionId();
        try { wx.setStorageSync('last_studio_project', this.projectId); } catch (e) {}
        this.setData({ versions: [], currentVersion: null });
        this.loadVersions();
        this.syncUnloadAlert(false);
    },

    /* ---------- 模板库（内置像素模板：字母/数字/图形/空白板） ---------- */
    openTemplateLib() {
        const that = this;
        const templates = getTemplates();
        const TEMPLATE_PV = require('../../utils/template-pv.js').TEMPLATE_PV;
        const cats = [{ id: 'all', name: '全部' }].concat(templates.CATEGORIES || []);
        // 预览直接用预生成的 PNG 素材 ✓（utils/template-pv.js 索引 ✓）：
        // 之前在这里拼 SVG data URI ✗ → 105 张 × 576 个 rect ✗ → 打开抽屉卡顿 ✓
        const items = (templates.TEMPLATES || []).map(t => ({
            id: t.id, name: t.name || t.id, w: t.width, h: t.height, cat: t.category,
            pv: TEMPLATE_PV[t.id] || '',
        }));
        // 打开模板库抽屉：画布要退场（原生层会盖住抽屉），用图案快照顶替
        this.patternSnapshot((svg) => {
            that.setData({ showTemplateLib: true, overlaySnap: svg || '', templateCats: cats, templateAll: items, templateCat: 'all', templateItems: items }, () => {
                setTimeout(() => that.renderTemplatePreviews(), 60);
            });
        });
    },
    closeTemplateLib() {
        try { wx.pageScrollTo({ scrollTop: 0, duration: 0 }); } catch (e) {}
        this.setData({ showTemplateLib: false, overlaySnap: '' }, () => this.restoreCanvas());
    },
    setTemplateCat(e) {
        const cat = e.currentTarget.dataset.cat;
        const all = this.data.templateAll || [];
        this.setData({ templateCat: cat, templateItems: (cat === 'all') ? all : all.filter(t => t.cat === cat) }, () => {
            setTimeout(() => this.renderTemplatePreviews(), 60);
        });
    },
    // 模板库缩略图：逐个 canvas 绘制（和模板广场同一套做法；用 data URI 的话 105 张要 1MB+，setData 扛不住）
    // 模板预览改用 <image> + PNG 素材 ✓
    // （canvas 是原生层 ✗：会「比页面先上屏」造成闪烁 ✓，而且离开页面后原生层残留 ✗ → 浮在别的页面上 ✓）
    renderTemplatePreviews() { },

    // 用 CIE Lab + CIEDE2000 匹配当前色板最近色号（与新生成引擎一致）
    nearestPaletteColor(hex) {
        return engine.matchHex(hex, this.data.paletteId);
    },
    useTemplate(e) { this.loadTemplateById(e.currentTarget.dataset.id); },
    // 从作品库载入已保存作品到画布继续编辑
    loadWorkById(workId, plateIdx) {
        const w = worksStore.WorksStore.get(workId);
        if (!w || !Array.isArray(w.plates) || !w.plates.length) {
            wx.showToast({ title: '作品数据不存在', icon: 'none' });
            return;
        }
        const plate = w.plates[plateIdx || 0] || w.plates[0];
        if (!plate || typeof plate.grid !== 'string') return;
        const palId = w.paletteId || this.data.paletteId;
        const pal = palette.getPalette(palId) || { colors: [] };
        const colorMap = {};
        (pal.colors || []).forEach(c => { colorMap[c.code] = c; });
        const decoded = worksStore.decodeGrid(plate.grid).map(c => {
            if (!c || c.transparent) return null;
            let col = colorMap[c.code];
            if (!col) {
                const hex = /^#[0-9a-fA-F]{6}$/.test(c.code) ? c.code : '#000000';
                const rgb = (palette.hexToRgb && palette.hexToRgb(hex)) || { r: 0, g: 0, b: 0 };
                col = { code: c.code, hex: hex, name: c.code, r: rgb.r, g: rgb.g, b: rgb.b };
            }
            return { code: col.code, hex: col.hex, name: col.name, r: col.r, g: col.g, b: col.b };
        });
        this.projectId = w.projectId || w.id;
        try { wx.setStorageSync('last_studio_project', this.projectId); } catch (e) {}
        this.grid = decoded;
        this.history = []; this.redoStack = []; this._undoCells = 0; this._redoCells = 0;
        this._paintCount = (this._paintCount || 0) + 1;
        this._userZoomed = false;
        this.loadVersions();
        const idx = this.data.paletteOptions.findIndex(p => p.id === palId);
        const that = this;
        this.setData({
            mode: 'blank', viewState: 'result', viewTab: 'grid', viewMode: '2d', dockStage: 'edit', mirror: false,
            gridW: plate.width, gridH: plate.height, contentW: plate.width, contentH: plate.height,
            paletteId: palId, paletteIndex: idx >= 0 ? idx : 0, paletteColors: pal.colors,
            beadSizeMm: w.beadSizeMm || this.data.beadSizeMm,
            title: w.name || '我的图纸',
        }, () => {
            that.syncUnloadAlert(false);
            that.remeasure(() => {
                const z = that.computeFitZoom(true);
                that.setData({ zoom: z, zoomPercent: 100, atFit: true }, () => {
                    that.restoreCanvas();
                    that.computeStats(); that.captureRect();
                    that.updateShowGL();
                    that.updateSizePreviews();
                });
            });
        });
    },
    // 按模板 id 载入到画布（模板库抽屉 + 模板广场「载入到画布编辑」共用）
    loadTemplateById(id, cb) {
        const templates = getTemplates();
        const t = templates.getTemplate(id);
        if (!t) { if (cb) cb(false); return; }
        const that = this;
        const dec = templates.decodeTemplate(t);
        const gridW = Math.max(this.data.gridW, dec.width), gridH = Math.max(this.data.gridH, dec.height);
        const g = emptyGrid(gridW, gridH);
        const ox = Math.floor((gridW - dec.width) / 2), oy = Math.floor((gridH - dec.height) / 2);
        const palCache = {};
        for (let y = 0; y < dec.height; y++) for (let x = 0; x < dec.width; x++) {
            const c = dec.grid[y * dec.width + x];
            if (!c) continue;
            let near = palCache[c.hex];
            if (!near) {
                near = this.nearestPaletteColor(c.hex);
                if (near) palCache[c.hex] = near;
            }
            if (near) g[(oy + y) * gridW + (ox + x)] = { code: near.code, hex: near.hex, name: near.name, r: near.r, g: near.g, b: near.b };
        }
        this.grid = g;
        this.newProject();          // 载入模板 = 新项目，历史版本重来
        this.history = []; this.redoStack = []; this._undoCells = 0; this._redoCells = 0;
        this._userZoomed = false;    // 新图纸：丢掉之前的手动缩放，重新按画布适配
        this.setData({
            mode: 'blank', viewState: 'result', viewTab: 'grid', viewMode: '2d', mirror: false,
            showTemplateLib: false, overlaySnap: '',
            gridW: gridW, gridH: gridH, contentW: gridW, contentH: gridH,
            title: (this.data.title === '未命名图纸' ? '' : this.data.title) + (t.name || t.id)
        }, () => {
            try { wx.pageScrollTo({ scrollTop: 0, duration: 0 }); } catch (e) {}
            // 等模板抽屉卸载、空态切为结果态完成布局后再测量，避免画布高度错位
            wx.nextTick(() => setTimeout(() => {
                that.remeasure(() => {
                    const z = that.computeFitZoom(true);
                    that.setData({ zoom: z, zoomPercent: 100, atFit: true }, () => {
                        that.reacquireCanvas(() => { that.drawAll(); that.computeStats(); that.updateShowGL(); });
                    });
                });
            }, 60));
        });
        if (cb) cb(true); else wx.showToast({ title: '已载入模板 ' + (t.name || t.id), icon: 'none' });
    },
    loadSourceImage(path) {
        const that = this;
        wx.createSelectorQuery().select('#sampleCanvas').fields({ node: true }).exec((res) => {
            if (!res || !res[0] || !res[0].node) return;
            const canvas = res[0].node;
            const img = canvas.createImage();
            img.onload = function () {
                that.srcImg = img; that.srcImgW = img.width; that.srcImgH = img.height;
                // 画布节点是「有图片/有图纸」时才创建的，这里要重新量一次尺寸再取上下文画原图
                if (that.data.viewTab === 'source') that.remeasure(() => that.reacquireCanvas(() => that.drawAll()));
                // 选图完成 → 直接生成图纸（不再让用户点「生成图纸」）
                setTimeout(() => { if (that.data.mode === 'image') that.generate(); }, 60);
            };
            img.onerror = function () { wx.showToast({ title: '图片加载失败', icon: 'none' }); };
            img.src = path;
        });
    },
    // 旋转原图（每次 90°，0→90→180→270→0）；已生成则同步重算网格
    rotateImage() {
        const r = ((this.data.rotate || 0) + 90) % 360;
        const that = this;

        // 已有图纸时：**直接旋转网格**（保留用户手画的笔触，支持图片与手绘/模板图纸），并按当前视图重绘
        if (this.data.viewState === 'result' && this.grid) {
            const w = this.data.gridW, h = this.data.gridH;
            const ng = new Array(w * h);
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                ng[x * h + (h - 1 - y)] = this.grid[y * w + x];   // 顺时针 90° ✓
            }
            this.pushUndo();
            this.grid = ng;
            this._paintCount = (this._paintCount || 0) + 1;
            this._ironSnap = null;
            this.resetSelection();
            // 旋转 90° 后「图案实际占格」也要跟着互换，否则转换图/拼豆图纸里的背景框仍按旧宽高定位
            const oldCw = this.data.contentW, oldCh = this.data.contentH;
            this.setData({ rotate: r, gridW: h, gridH: w, contentW: oldCh, contentH: oldCw, highlightIsland: null }, () => {
                that.drawAll(); that.computeStats(); that.updateSizePreviews();
            });
            return;
        }

        // 尚未生成网格：只旋转「原图」显示（source 页签），并按当前视图重绘
        this.setData({ rotate: r }, () => {
            that.drawAll();
        });
    },
    generate(cb) {
        if (this.data.mode !== 'image' || !this.data.srcImage || this.data.generating) return;
        // 注意：generate 也被 wxml 的 bindtap="generate" 直接调用，第一个参数会是 tap 事件对象，
        // 不是回调函数 —— 必须做类型判断，否则生成完成时 f() 会报 "f is not a function"
        this._afterGenerate = (typeof cb === 'function') ? cb : null;
        if (!this.srcImg) { this._afterGenerate = null; wx.showToast({ title: '图片未就绪', icon: 'none' }); return; }
        this.setData({ generating: true, dlStatus: this.data.gridW + '×' + this.data.gridH });
        const that = this;
        const { gridW, gridH, paletteId, budget } = this.data;
        wx.createSelectorQuery().select('#sampleCanvas').fields({ node: true }).exec((res) => {
            if (!res || !res[0] || !res[0].node) { that._afterGenerate = null; that.setData({ generating: false, dlStatus: '' }); return; }
            const canvas = res[0].node;
            const ctx = canvas.getContext('2d');
            const img = that.srcImg;
            const iw = img.width, ih = img.height;
            // 图案按比例缩放到板边长的 CONTENT_RATIO（网页规则 80%–100%），居中留白。
            // 注意：旋转 90/270 时图片在画布上的占位宽高是**互换**的，
            // 缩放与留白矩形都必须跟着换，否则留白会按未旋转的尺寸去裁 → 图案被切掉一块。
            const rot = ((that.data.rotate || 0) % 360 + 360) % 360;
            const rot90 = (rot === 90 || rot === 270);
            const scale = Math.min(gridW / (rot90 ? ih : iw), gridH / (rot90 ? iw : ih)) * CONTENT_RATIO;
            const dw = iw * scale, dh = ih * scale;               // 旋转前的尺寸
            const cw = Math.max(1, Math.min(gridW, Math.round(rot90 ? dh : dw)));   // 画布上的宽
            const ch = Math.max(1, Math.min(gridH, Math.round(rot90 ? dw : dh)));   // 画布上的高
            const cx0 = Math.floor((gridW - cw) / 2), cy0 = Math.floor((gridH - ch) / 2);
            // A. 精确区域平均下采样（box filter，alpha 加权）
            //    原方案直接把大图 drawImage 到几十格 = 点采样，只用了约 0.08% 的像素，眼睛/轮廓极易被跳过。
            //    这里先渲染到 16× 中间分辨率（双线性粗缩，平滑已开），再用 JS 对中间图做逐格「覆盖区全部像素求均值」，
            //    等价于真正的 box filter，且对透明边缘按 alpha 加权，避免黑边/灰边。无需依赖离屏画布 API，确定性强。
            //    中间倍数 8→16：大图(如 4000px)缩到 768px 时每像素仅覆盖约 5 原像素，远小于原先的 10+，欠采样进一步减轻。
            const mScale = 16;
            const mw = gridW * mScale, mh = gridH * mScale;
            canvas.width = mw; canvas.height = mh;
            ctx.clearRect(0, 0, mw, mh);
            ctx.save();
            ctx.translate(mw / 2, mh / 2);
            ctx.rotate((that.data.rotate || 0) * Math.PI / 180);
            const isPixelLike = iw <= gridW * 4 && ih <= gridH * 4;
            ctx.imageSmoothingEnabled = !isPixelLike;
            if (!isPixelLike) { try { ctx.imageSmoothingQuality = 'high'; } catch (e) { } }
            ctx.drawImage(img, -dw * mScale / 2, -dh * mScale / 2, dw * mScale, dh * mScale);
            ctx.restore();
            // 云端底图转拼豆图纸时，过滤右下角极小边缘的角标杂点，避免浪费色数预算或生成角落杂豆
            if (that.data.aiGenerated && rot === 0) {
                const imgRight = (mw + dw * mScale) / 2;
                const imgBottom = (mh + dh * mScale) / 2;
                const rw = Math.ceil(dw * mScale * 0.20) + 2;
                const rh = Math.ceil(dh * mScale * 0.08) + 2;
                const rx = Math.max(0, Math.floor(imgRight - rw));
                const ry = Math.max(0, Math.floor(imgBottom - rh));
                const probeX = Math.max(0, rx - 4), probeY = Math.max(0, ry - 4);
                const probe = ctx.getImageData(probeX, probeY, 1, 1).data;
                if (probe[0] >= 230 && probe[1] >= 230 && probe[2] >= 230) {
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(rx, ry, rw + 2, rh + 2);
                }
            }
            let mid = ctx.getImageData(0, 0, mw, mh).data;
            // 释放离屏采样画布内存（最大 156×16 = 2496px，约 25MB）
            canvas.width = 1; canvas.height = 1;
            // 完全对齐参考 HTML：超采样面积投票 + 加权 Lab 聚类 + CIEDE2000 + 高光修正 + 描边补齐 + 自动去纯色底
            let prep, grid;
            try {
                prep = engine.prepareOversampled(mid, mw, mh, gridW, gridH, { autoRemoveBg: false, bgTol: 0 });
                mid = null;
                grid = engine.resolveOversampled(prep, paletteId, budget);
            } catch (err) { mid = null; that._afterGenerate = null; that.setData({ generating: false, dlStatus: '' }); wx.showToast({ title: '生成失败', icon: 'none' }); return; }
            that.grid = grid.grid;
            // 留白区不摆豆（网页板边留白是空格子，不是白豆）
            for (let yy = 0; yy < gridH; yy++) for (let xx = 0; xx < gridW; xx++) {
                if (xx < cx0 || xx >= cx0 + cw || yy < cy0 || yy >= cy0 + ch) that.grid[yy * gridW + xx] = null;
            }
            // 先用已有刻度展示主图纸，再异步分片计算各档位色数，避免大板同步阻塞主线程
            const genSeq = (that._genSeq = (that._genSeq || 0) + 1);
            const baseLevels = (that.data.budgetLevels || []).map(lv => ({ step: lv.step, pos: lv.pos, colors: 0 }));
            that.resetSelection();
            that.history = []; that.redoStack = []; that._undoCells = 0; that._redoCells = 0;
            that.setData({
                viewState: 'result', viewTab: 'grid', generating: false, dlStatus: '',
                budgetLevels: baseLevels,
                mirror: false, zoomPercent: 100, atFit: true,
                contentW: cw, contentH: ch,
                title: (that.data.title === '未命名图纸' ? '图片图纸 ' : that.data.title),
            }, () => {
                // 先重新测量画布，再算适配（马上切到 grid 页签 → 按有标尺算）
                that.remeasure(() => {
                    const z = that.computeFitZoom(true);
                    that.setData({ zoom: z }, () => {
                        that.reacquireCanvas(() => { that.updateShowGL(); that.computeStats(); that.captureRect(); that.updateSizePreviews(); if (that._afterGenerate) { const f = that._afterGenerate; that._afterGenerate = null; f(); } });
                    });
                });
                // 异步分批统计各档位色数（每次 1 档，不卡主线程）
                const outLevels = baseLevels.slice();
                let li = 0;
                const stepLevel = () => {
                    if (that._pageUnloaded || that._genSeq !== genSeq || li >= outLevels.length) return;
                    const lv = outLevels[li];
                    try {
                        const g2 = engine.resolveOversampled(prep, paletteId, lv.step);
                        outLevels[li] = { step: lv.step, pos: lv.pos, colors: g2.colorCount || 0 };
                    } catch (e2) { }
                    li++;
                    if (li >= outLevels.length) {
                        that.setData({ budgetLevels: outLevels });
                    } else {
                        setTimeout(stepLevel, 16);
                    }
                };
                setTimeout(stepLevel, 40);
            });
        });
    },
    startBlank() {
        // 备份当前（图片模式）的图纸：点「空白画布」后还能一键回到之前那张图
        if (this.data.mode === 'image' && this.grid) {
            this._imgGridBackup = {
                grid: deepCopyGrid(this.grid), gridW: this.data.gridW, gridH: this.data.gridH,
                paletteId: this.data.paletteId, contentW: this.data.contentW, contentH: this.data.contentH,
                viewState: this.data.viewState, viewTab: this.data.viewTab
            };
        }
        this.grid = emptyGrid(this.data.gridW, this.data.gridH);
        this.history = []; this.redoStack = []; this._undoCells = 0; this._redoCells = 0;
        const that = this;
        this.setData({ mode: 'blank', viewState: 'result', viewTab: 'grid', viewMode: '2d', mirror: false, zoomPercent: 100, atFit: true, title: '手绘图纸 ' + this.fmtDate(new Date()) }, () => {
            // fit 依赖 viewTab（决定要不要留标尺带），必须先切到 grid 再算
            const z = that.computeFitZoom();
            that.setData({ zoom: z }, () => { that.reacquireCanvas(() => { that.updateShowGL(); that.computeStats(); }); });
        });
    },

    /* ---------- 规格 ---------- */
    selectSize(e) {
        const w = Number(e.currentTarget.dataset.w), h = Number(e.currentTarget.dataset.h);
        this.changeSize(w, h);
    },
    onCustomInput(e) {
        const val = e.detail.value;
        const raw = String(val === undefined ? '' : val).trim();
        const n = Number(raw);
        const good = raw !== '' && Number.isInteger(n) && n >= BOARD_MIN && n <= BOARD_MAX;
        this.setData({ customN: val, customEcho: '×' + (good ? n : 'N'), customValid: good, customBad: false });
    },
    applyCustom() {
        const raw = String(this.data.customN === undefined ? '' : this.data.customN).trim();
        const n = Number(raw);
        if (raw === '' || !Number.isInteger(n) || n < BOARD_MIN || n > BOARD_MAX) {
            this.setData({ customBad: true, customEcho: '×N', customValid: false });
            wx.showToast({ title: '边长须是 ' + BOARD_MIN + '–' + BOARD_MAX + ' 之间的整数', icon: 'none' });
            return;
        }
        this.setData({ customN: n, customEcho: '×' + n, customValid: true, customBad: false });
        this.changeSize(n, n);
    },
    changeSize(w, h) {
        if (w === this.data.gridW && h === this.data.gridH) return;
        const that = this;
        const pw = this.data.gridW, ph = this.data.gridH, prev = this.grid;
        const hasContent = !!(prev && prev.some(c => c && !c.transparent));
        // 对齐网页：切换尺寸不再弹「重置画布」确认框。已填内容的按最近邻重采样到新规格（保留画面），
        // 空白的才走“重建空网格”；这样点尺寸卡 = 换一个规格看同一张图，而不是清空重来。
        this.grid = hasContent ? resampleGrid(prev, pw, ph, w, h) : emptyGrid(w, h);
        this.resetSelection();
        this.history = []; this.redoStack = []; this._undoCells = 0; this._redoCells = 0;
        const isImage = this.data.mode === 'image';
        // 图案实际占格随尺寸等比缩放（换尺寸后卡片仍贴着图案）
        const ow = this.data.contentW || pw, oh = this.data.contentH || ph;
        const patch = { gridW: w, gridH: h, mirror: false,
            customN: w, customEcho: '×' + w, customValid: true, customBad: false,
            contentW: Math.max(1, Math.min(w, Math.round(ow * w / pw))),
            contentH: Math.max(1, Math.min(h, Math.round(oh * h / ph))) };
        if (hasContent) { patch.viewState = 'result'; patch.viewTab = 'grid'; }
        else if (isImage && this.data.srcImage) {
            // 有图但还没生成：保留 image 模式回到“待生成”，按新尺寸重新生成（避免被误改成 blank 导致「生成图纸」消失）
            patch.mode = 'image'; patch.viewState = 'ready'; patch.viewTab = 'source';
        } else {
            // 压根没有图（用户还没选照片）：直接开一张该尺寸的空白画布去手绘，
            // 否则改完尺寸画面毫无变化，等于按钮没生效
            patch.mode = 'blank'; patch.viewState = 'result'; patch.viewTab = 'grid'; patch.dockStage = 'edit';
        }
        that.setData(patch, () => {
            // 先重新测量画布再算适配，否则尺寸变了但缩放还是旧的 → 图纸出界/图案看不见
            that.remeasure(() => {
                const z = that.computeFitZoom();
                that.setData({ zoom: z, zoomPercent: 100, atFit: true }, () => {
                    that.applyCanvasSize(); that.drawAll(); that.computeStats(); that.captureRect(); that.updateSizePreviews();
                });
            });
        });
    },
    /* 「拼豆板尺寸」卡片预览：给每个预设画一张当前图案在该规格下的缩略图 + 颗数（对齐网页 size-card） */
    // 尺寸预览（缩略图）：网格没就绪时会算出一堆空 thumb ✗，
    // 所以在「图纸生成完」和「切到规格调整步」这两个时机各重算一次 ✓
    updateSizePreviews() {
        const that = this;
        wx.createSelectorQuery().select('#sampleCanvas').fields({ node: true }).exec((res) => {
            if (!res || !res[0] || !res[0].node) return;
            const canvas = res[0].node;
            const g = that.grid, gw = that.data.gridW, gh = that.data.gridH;
            const ready = !!(g && g.length === gw * gh && g.some(c => c && !c.transparent));
            const iw = this.srcImgW || 0, ih = this.srcImgH || 0;
            const presets = SIZE_PRESETS.map(p => {
                // 图案实际占格：按原图长宽比缩到该板尺寸的 CONTENT_RATIO（网页 imgSizeOf）
                let cw = p.w, ch = p.h;
                if (iw && ih) {
                    const rot = ((this.data.rotate || 0) % 360 + 360) % 360;
                    const rot90 = (rot === 90 || rot === 270);
                    const sc = Math.min(p.w / (rot90 ? ih : iw), p.h / (rot90 ? iw : ih)) * CONTENT_RATIO;
                    const dw = iw * sc, dh = ih * sc;
                    cw = Math.max(1, Math.min(p.w, Math.round(rot90 ? dh : dw)));
                    ch = Math.max(1, Math.min(p.h, Math.round(rot90 ? dw : dh)));
                }
                if (!ready) return { label: p.label, w: p.w, h: p.h, recommend: !!p.recommend, thumb: '', beads: 0, cw: cw, ch: ch };
                const same = (p.w === gw && p.h === gh);
                const ng = same ? g : resampleGrid(g, gw, gh, p.w, p.h);
                let beads = 0;
                for (let i = 0; i < ng.length; i++) if (ng[i] && !ng[i].transparent) beads++;
                return { label: p.label, w: p.w, h: p.h, recommend: !!p.recommend, thumb: gridToThumb(canvas, ng, p.w, p.h), beads: beads, cw: cw, ch: ch };
            });
            that.setData({ sizePresets: presets });
        });
    },
    selectPalette(e) {
        const idx = Number(e.detail.value);
        this.setData({ paletteIndex: idx, paletteId: this.data.paletteOptions[idx].id, paletteColors: palette.getPalette(this.data.paletteOptions[idx].id).colors }, () => {
            if (this.data.showAllPalette) this.setData({ filteredPalette: this.filterPaletteList(this.data.palSearch, this.data.palFilter) });
        });
        this.drawAll();
    },
    // 「颜色数量」折叠面板：点击标题栏展开/收起（默认收起，对齐网页）
    toggleBudgetSpec() { this.setData({ budgetCollapsed: !this.data.budgetCollapsed }); },
    // 「色号规格」折叠面板：点击标题栏展开/收起
    togglePaletteSpec() { this.setData({ paletteCollapsed: !this.data.paletteCollapsed }); },
    // 「色号规格」网格：点卡片即切换色板（替代原下拉，对齐网页网格选择）
    selectPaletteCard(e) {
        const idx = Number(e.currentTarget.dataset.idx);
        const opt = this.data.paletteOptions[idx];
        if (!opt || idx === this.data.paletteIndex) return;
        const pal = palette.getPalette(opt.id);
        this.setData({ paletteIndex: idx, paletteId: opt.id, paletteColors: pal.colors, paletteNote: paletteNoteOf(opt) });
        // 对齐网页：切换色板立刻按新色板重新量化（网页为「色板×色数×规格」各存一份解析结果）
        if (this.data.mode === 'image' && this.data.srcImage && this.srcImg) {
            this.generate(() => this.toastPalette(opt));
        } else if (this.grid) {
            this.remapToPalette(pal.colors);
            this.toastPalette(opt);
        }
    },
    // 网页 toast 文案：「已切换至 MARD 24 · 7 色 · 1458 颗」
    toastPalette(opt) {
        const st = this.data.stats || {};
        wx.showToast({ title: '已切换至 ' + (opt.name || opt.id) + ' · ' + (st.colorCount || 0) + ' 色 · ' + (st.totalCount || 0) + ' 颗', icon: 'none' });
    },
    // 空白画布换色板：每颗豆就近映射到新色板（图片模式走重新转换）
    remapToPalette(colors) {
        if (!this.grid || !colors || !colors.length) return;
        const g = this.grid;
        const cache = {};
        const palId = this.data.paletteId;
        for (let i = 0; i < g.length; i++) {
            const c = g[i]; if (!c || c.transparent) continue;
            let best = cache[c.hex];
            if (!best) {
                best = engine.matchHex(c.hex, palId) || colors[0];
                cache[c.hex] = best;
            }
            if (best) g[i] = { code: best.code, hex: best.hex, name: best.name, r: best.r, g: best.g, b: best.b };
        }
        this.history = []; this.redoStack = []; this._undoCells = 0; this._redoCells = 0;
        this.computeStats(); this.drawAll();
    },
    setBudget(e) { this.setData({ budget: Number(e.detail.value), budgetUnlimited: false }); },
    setBudgetFinal() {
        if (this.data.viewState === 'result' && this.data.mode === 'image') {
            this.generate(() => {
                const st = this.data.stats || {};
                wx.showToast({ title: '已调整为 ' + (st.colorCount || 0) + ' 色 · ' + (st.totalCount || 0) + ' 颗', icon: 'none' });
            });
        }
    },
    cycleRemoveBg() {
        const next = (this.data.removeBgLevel + 1) % 3;
        this.applyRemoveBgLevel(next);
    },
    setRemoveBgLevel(e) {
        const lv = Number(e.currentTarget.dataset.lv);
        if (isNaN(lv) || lv === this.data.removeBgLevel) return;
        this.applyRemoveBgLevel(lv);
    },
    applyRemoveBgLevel(lv) {
        const labels = ['已保留背景', '已开启标准去背景', '已开启强力去背景'];
        this.setData({ removeBgLevel: lv }, () => {
            if (this.data.mode === 'image' && this.srcImg) {
                this.generate(() => wx.showToast({ title: labels[lv] || '', icon: 'none' }));
            } else {
                wx.showToast({ title: labels[lv] || '', icon: 'none' });
            }
        });
    },
    // 直接填色数（3–30 之间的整数）：输入框里敲数字 → 立即按该色数出图
    applyBudgetInput(e) {
        const n = Math.round(Number(e.detail.value));
        if (!n || n < 3 || n > 30) {
            this.setData({ budget: this.data.budget });
            wx.showToast({ title: '色数填 3-30 之间的整数', icon: 'none' });
            return;
        }
        if (n === this.data.budget) return;
        this.setData({ budget: n }, () => this.setBudgetFinal());
    },
    // 点刻度切换到该档（对齐网页 budgetTicks 的点击切换）
    setBudgetLevel(e) {
        const step = Number(e.currentTarget.dataset.step);
        if (!step || step === this.data.budget) return;
        this.setData({ budget: step }, () => this.setBudgetFinal());
    },

    // 占位：避免点击输入框冒泡触发外层折叠
    noopTap() { },

    /* ---------- 视图切换 ---------- */
    setViewTab(e) {
        const tab = e.currentTarget.dataset.tab;
        if (tab === this.data.viewTab) return;
        this.setData({ viewTab: tab }, () => {
            // 切页签后必须确保画布上下文有效再重绘：
            // 2D/3D 来回切会重建 <canvas> 节点，旧 ctx 画到已销毁节点上 →
            // 画布保留上一屏内容（切过去还是旧内容/旧大小）。
            const showGL = this.data.viewMode === '3d' && tab === 'grid' && this.data.viewState === 'result';
            if (showGL === this.data.showGL) this.reacquireCanvas(() => this.drawAll());
            else this.updateShowGL();
        });
    },
    setViewMode(e) {
        const m = e.currentTarget.dataset.mode;
        if (m === this.data.viewMode) return;
        if (m === '3d' && this.data.tool === 'lasso') {
            this.setData({ tool: 'pen', toolLabel: TOOL_LABELS.pen, toolHint: TOOL_HINTS.pen });
            wx.showToast({ title: '3D 视角已切换为画笔', icon: 'none' });
        }
        if (m === '3d') { this.stopIronLoop(); this._ironGL = null; this._ironCanvas = null; }
        this.setData({ viewMode: m }, () => this.measureWrap(() => {
            const z = this.computeFitZoom();
            this.setData({ zoom: z, zoomPercent: 100, atFit: true }, () => this.updateShowGL());
        }));
    },
    setCamTilt(e) { this.setData({ camTilt: e.currentTarget.dataset.tilt }, () => this.drawAll()); },

    /* ---------- 缩放 / 镜像 / 震动 ---------- */
    zoomIn() { this._userZoomed = true; this.changeZoom(this.data.zoom * ZOOM_STEP); },
    zoomOut() { this._userZoomed = true; this.changeZoom(this.data.zoom / ZOOM_STEP); },
    // 恢复：重新测量舞台并按 fit 缩放还原到「整图可见」，而不是固定 100%
    resetView() {
        const that = this;
        this._userZoomed = false;
        this.measureWrap(() => {
            const z = that.computeFitZoom();
            that.changeZoom(z);
        });
    },
    /* ---------- 3D 缩放（对齐网页：3D 也能缩放，这里补上按钮入口，双指缩放仍可用） ---------- */
    glZoomIn() { this._glZoom(1 / ZOOM_STEP); },
    glZoomOut() { this._glZoom(ZOOM_STEP); },
    glResetView() {
        if (!this._gl) return;
        this._gl.resetCamera();
        this.setData({ glZoomPercent: 100 });
    },
    _glZoom(factor) {
        if (!this._gl) return;
        const r = this._gl.zoomBy(factor);
        const fit = this._gl.fitRadius || r;
        this.setData({ glZoomPercent: Math.round(fit / r * 100) });
    },
    changeZoom(z) {
        const fit = this.computeFitZoom();
        this.viewPanX = 0; this.viewPanY = 0;   // 缩放时回到居中
        const maxZ = Math.max(fit, ZOOM_CELL_MAX_PX / DRAW_CELL);
        z = Math.max(fit * ZOOM_MIN_RATIO, Math.min(maxZ, z));
        // 百分比相对「适配」算：适配时显示 100%（网页口径），「恢复」在适配态置灰
        this.setData({ zoom: z, zoomPercent: Math.round(z / fit * 100), atFit: Math.abs(z - fit) < 0.005 }, () => this.drawAll());
    },
    onZoomSlider(e) { this.changeZoom(Number(e.detail.value) / 100); this.vibrateTick(); },
    vibrateTick() {
        const now = Date.now();
        if (this._lastVib && now - this._lastVib < 60) return;
        this._lastVib = now;
        try { if (wx.canIUse('vibrateShort.object.type')) wx.vibrateShort({ type: 'light' }); else if (wx.canIUse('vibrateShort')) wx.vibrateShort(); } catch (e) {}
    },
    toggleMirror() { this.resetSelection(); this.setData({ mirror: !this.data.mirror }, () => this.drawAll()); },

    /* ---------- 模拟烫豆 ---------- */
    /* ---------- 模拟烫豆（对齐网页 ironEnter / ironExit / ironPlay / ironSetProgress） ---------- */
    toggleIron() {
        if (this.data.ironOn) { this.ironExit(); return; }
        this.ironEnter();
    },
    // 网页行为：强制回到图纸页 → 进度归零 → 自动播放 4.5 秒动画
    ironEnter() {
        this.ironStop();
        this._ironMelt = 0; this._ironLastT = null;
        const patch = { ironOn: true, ironMelt: 0, ironPlaying: true, ironGLFailed: false };
        if (this.data.viewTab !== 'grid') patch.viewTab = 'grid';
        this.setData(patch, () => {
            this.updateShowGL();
            // 烫豆条出现后画布变矮 → 重新测量并适配，否则画布后备尺寸还是旧的
            // 真机上 type="webgl" 叠在 2D 画布上方不支持透明合成会黑屏，统一走 #viewCanvas 的 Canvas2D 烫豆渲染
            this.measureWrap(() => {
                this._ironGL = null; this._ironCanvas = null;
                this.reacquireCanvas(() => {
                    this.drawAll();
                    this._ironPlaying = true; this._ironTick();
                    this.startIronLoop();
                });
            });
        });
    },
    ironExit() {
        this.ironStop();
        this.stopIronLoop();
        this._ironGL = null; this._ironCanvas = null; this._ironSnap = null;   // 画布节点将被移除，GL 上下文与缓存失效
        this._ironMelt = 0;
        this.setData({ ironOn: false, ironMelt: 0, ironPlaying: false }, () => {
            this.updateShowGL();
            this.measureWrap(() => this.reacquireCanvas(() => this.drawAll()));
        });
    },
    // 播放 / 暂停：已播完再点则从头再来（网页 ironPlay）
    ironPlay() {
        if (this._ironPlaying) { this.ironStop(); this.setData({ ironPlaying: false }); this.drawAll(); return; }
        if (this._ironMelt >= 1) { this._ironMelt = 0; this.setData({ ironMelt: 0 }); }
        this._ironPlaying = true; this._ironLastT = null;
        this.setData({ ironPlaying: true });
        this._ironTick();
    },
    ironStop() {
        this._ironPlaying = false;
        if (this._ironTimer) { clearTimeout(this._ironTimer); this._ironTimer = null; }
    },
    // 动画帧：单帧最多推进 0.1 秒（网页同款，慢设备上不会两三帧就跳到结尾）
    _ironTick() {
        if (!this._ironPlaying) return;
        const now = Date.now();
        if (this._ironLastT === null) this._ironLastT = now;
        const dt = Math.min(Math.max(now - this._ironLastT, 0), 100);
        this._ironLastT = now;
        this._ironT = (this._ironT || 0) + dt / 1000;   // 移动光源相位
        let p = this._ironMelt + dt / 1000 / IRON_SECONDS;
        if (p >= 1) { p = 1; this._ironPlaying = false; }
        this._ironMelt = p;
        this.drawAll();                       // 用实例值绘制，不走 setData（60fps 全量 setData 会卡）
        if (this._ironGL) this.renderIronGL(); // WebGL 烫豆：进度在变，要同步刷一帧
        if (now - (this._ironLastSync || 0) > 100) {   // 滑块节流同步
            this._ironLastSync = now;
            this.setData({ ironMelt: p, ironPlaying: this._ironPlaying });
        }
        if (this._ironPlaying) this._ironTimer = setTimeout(() => this._ironTick(), 33);
    },
    // 拖动进度条：停播并跳到该进度（网页 ironMeltIn.oninput）
    onIronMelt(e) {
        this.ironStop();
        const p = Number(e.detail.value) / 1000;
        this._ironMelt = p;
        this.setData({ ironMelt: p, ironPlaying: false }, () => { if (this.data.viewTab === 'grid') this.drawAll(); });
    },
    // 换烫法 = 换一块布重新烫：进度归零从头播；再点当前烫法 = 跳过动画直接看成品（网页同款）
    setIronStyle(e) {
        const style = e.currentTarget.dataset.style;
        if (style === this.data.ironStyle) {
            if (this._ironMelt < 1) {
                this.ironStop();
                this._ironMelt = 1;
                this.setData({ ironMelt: 1, ironPlaying: false }, () => this.drawAll());
            }
            return;
        }
        this.setData({ ironStyle: style }, () => {
            this._ironMelt = 0;
            this.setData({ ironMelt: 0 }, () => {
                this.ironStop();
                this._ironPlaying = true; this._ironLastT = null;
                this.setData({ ironPlaying: true });
                this._ironTick();
                this.startIronLoop();
            });
        });
    },

    /* ---------- 绘制调度 ---------- */
    drawAll() {
        const tab = this.data.viewTab;
        // 原图页签不依赖网格：刚选完图、还没生成图纸时也要能显示原图
        if (tab === 'source') { this.drawSource(); return; }
        if (!this.grid) return;
        if (tab === 'pixel') { this.paintPixel(); return; }
        // 真 3D（WebGL）接管拼豆图纸视图
        if (this.data.showGL) { this.renderGL(); return; }
        // grid 视图：模拟烫豆优先（成品融合视角），其次 3D 球体豆（降级），否则普通图纸
        if (this.data.ironOn) this.paintIron();
        else if (this.data.viewMode === '3d') this.paint3D();
        else this.paintGrid();
    },
    // 真 3D：驱动 WebGL 渲染
    renderGL() {
        if (!this._gl) { this.ensureGL(); return; }
        this._gl.update(this);
        if (!this._pageHidden) this._gl.start();
    },
    // 根据视图状态决定是否显示 WebGL 画布，并懒初始化 / 释放渲染器
    updateShowGL() {
        // 3D 初始化失败过一次就锁死平面：showGL=true 会把 2D 画布 wx:if 隐藏，而 GL 又没有 → 永久白屏
        const showGL = !this._glFailed && this.data.viewMode === '3d' && this.data.viewTab === 'grid' && this.data.viewState === 'result';
        if (showGL === this.data.showGL) { this.drawAll(); return; }
        this.setData({ showGL: showGL }, () => {
            if (showGL) { this.ensureGL(); this.drawAll(); return; }
            this.disposeGL();
            // 切回平面：2D 画布节点刚被 wx:if 重建，旧的 canvas/ctx 已失效，必须重新获取再绘制
            this.canvas = null; this.ctx = null;
            this.reacquireCanvas(() => this.drawAll());
        });
    },
    // 重新获取 2D 画布节点与上下文（画布被 wx:if 重建后调用，否则会画到已销毁的游离节点上 → 画布空白）
    reacquireCanvas(cb) {
        const that = this;
        wx.createSelectorQuery().select('#viewCanvas').fields({ node: true }).exec((res) => {
            if (!res || !res[0] || !res[0].node) { if (cb) cb(); return; }
            that.canvas = res[0].node;
            try { that.ctx = that.canvas.getContext('2d'); } catch (e) { console.warn('[studio] getContext 失败', e); that.ctx = null; }
            that.applyCanvasSize();
            that.captureRect();
            if (cb) cb();
        });
    },
    ensureGL() {
        if (this._gl || this._glFailed) return;
        const that = this;
        // 3D 不可用时回退平面：同样会重建 2D 画布节点，必须重新获取上下文并重绘，否则白屏
        const fallback2D = () => {
            that._glFailed = true;
            that.canvas = null; that.ctx = null;
            that.setData({ showGL: false }, () => that.reacquireCanvas(() => that.drawAll()));
        };
        wx.createSelectorQuery().select('#glCanvas').fields({ node: true }).exec((res) => {
            if (!res || !res[0] || !res[0].node) { fallback2D(); return; }
            const GL3D = getGL3D();
            const g = new GL3D().init(res[0].node, { dpr: that.dpr(), width: that.wrapW, height: that.wrapH });
            if (!g || !g.ready) { fallback2D(); return; }
            that._gl = g; g._firstFit = true; g.update(that); if (!that._pageHidden) g.start();
        });
    },
    disposeGL() {
        if (this._gl) { this._gl.dispose(); this._gl = null; }
        this._glFailed = false;
    },
    // 取（按需镜像的）当前网格
    workingGrid() {
        const { gridW, gridH, mirror } = this.data;
        return mirror ? mirrorGrid(this.grid, gridW, gridH) : this.grid;
    },
    paintGrid() {
        const ctx = this.ctx;
        if (!ctx) { this.reacquireCanvas(() => this.drawAll()); return; }
        const { gridW, gridH } = this.data;
        const m = this.viewMetrics();
        this.sizeCanvasToView();
        // 画布就是一张铺满整幅的图纸（贴合外围边框的固定态）：四周不再画深色底，因此不会有黑带
        ctx.fillStyle = '#F8F3E9'; ctx.fillRect(0, 0, this.wrapW, this.wrapH);   // --paper 拼豆垫板暖白
        ctx.fillRect(m.ox - 1, m.oy - 1, gridW * m.cell + 2, gridH * m.cell + 2);
        const g = this.workingGrid();
        const cell = m.cell;
        const inCodes = this.data.dockStage === 'codes';
        const ticked = this.data.ticked || {};
        const cc = this.data.currentColor;
        const glowCode = this.data.activeCode;
        const showCode = cell >= 14;
        const beadView = cell >= 7;
        const beadR = cell * 0.44;
        const glowCells = glowCode ? [] : null;
        // 视口裁剪：放大时只绘制可见范围内的格子，避免屏幕外格子空耗渲染时间
        const x0 = Math.max(0, Math.floor((0 - m.ox) / cell));
        const x1 = Math.min(gridW - 1, Math.ceil((this.wrapW - m.ox) / cell));
        const y0 = Math.max(0, Math.floor((0 - m.oy) / cell));
        const y1 = Math.min(gridH - 1, Math.ceil((this.wrapH - m.oy) / cell));

        const pegPts = cell >= 7 ? [] : null;
        const shadPts = (beadView && cell >= 9) ? [] : null;
        const hiPts = (beadView && cell >= 9) ? [] : null;
        const holeRingPts = (beadView && !showCode && cell >= 11) ? [] : null;
        const holePts = (beadView && !showCode && cell >= 7) ? [] : null;

        // Pass 1：先收集并批量绘制空位钉柱与豆底投影（投影必须画在豆体之下，避免盖在豆面上发灰）
        if (pegPts || shadPts) {
            for (let y = y0; y <= y1; y++) {
                for (let x = x0; x <= x1; x++) {
                    const c = g[y * gridW + x];
                    const { px, py } = this.cellPos(m, x, y);
                    const cx = px + cell * 0.5, cy = py + cell * 0.5;
                    if (!c || c.transparent) {
                        if (pegPts) pegPts.push(cx, cy);
                        continue;
                    }
                    const done = !inCodes || ticked[c.code];
                    if (shadPts && done) shadPts.push(cx, cy + Math.max(0.8, cell * 0.05));
                }
            }
            if (pegPts && pegPts.length) {
                const pr = Math.max(1, cell * 0.10);
                ctx.fillStyle = 'rgba(110,96,76,.18)';
                ctx.beginPath();
                for (let i = 0; i < pegPts.length; i += 2) { const px0 = pegPts[i], py0 = pegPts[i + 1]; ctx.moveTo(px0 + pr, py0); ctx.arc(px0, py0, pr, 0, 7); }
                ctx.fill();
            }
            if (shadPts && shadPts.length) {
                ctx.fillStyle = 'rgba(27,36,54,.12)';
                ctx.beginPath();
                for (let i = 0; i < shadPts.length; i += 2) { const sx0 = shadPts[i], sy0 = shadPts[i + 1]; ctx.moveTo(sx0 + beadR, sy0); ctx.arc(sx0, sy0, beadR, 0, 7); }
                ctx.fill();
            }
        }

        // Pass 2：绘制豆体本体（并收集高光与中心孔，最后合并批量绘制）
        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                const c = g[y * gridW + x];
                if (!c || c.transparent) continue;
                const { px, py } = this.cellPos(m, x, y);
                const cx = px + cell * 0.5, cy = py + cell * 0.5;
                const done = !inCodes || ticked[c.code];
                ctx.globalAlpha = done ? 1 : 0.16;
                if (beadView) {
                    ctx.fillStyle = c.hex;
                    ctx.beginPath();
                    ctx.arc(cx, cy, beadR, 0, 7);
                    ctx.fill();
                    if (hiPts && done) hiPts.push(cx - beadR * 0.28, cy - beadR * 0.28);
                    if (holeRingPts && done) holeRingPts.push(cx, cy);
                    if (holePts && done) holePts.push(cx, cy);
                } else {
                    ctx.fillStyle = c.hex; ctx.fillRect(px, py, cell, cell);
                }
                ctx.globalAlpha = 1;
                if (!done && cell >= 6) this.drawHatch(ctx, px, py, cell);
                if (glowCode && c.code === glowCode) glowCells.push(x, y);
                if (showCode) { ctx.fillStyle = this.txtOn(c.hex); ctx.font = '600 ' + Math.floor(Math.min(cell * 0.28, 14)) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(c.code, cx, cy + 0.5); }
            }
        }
        if (hiPts && hiPts.length) {
            const hr = Math.max(1, beadR * 0.22);
            ctx.fillStyle = 'rgba(255,255,255,.32)';
            ctx.beginPath();
            for (let i = 0; i < hiPts.length; i += 2) { const hx0 = hiPts[i], hy0 = hiPts[i + 1]; ctx.moveTo(hx0 + hr, hy0); ctx.arc(hx0, hy0, hr, 0, 7); }
            ctx.fill();
        }
        if (holeRingPts && holeRingPts.length) {
            const krr = Math.max(1.5, beadR * 0.34);
            ctx.fillStyle = 'rgba(27,36,54,.14)';
            ctx.beginPath();
            for (let i = 0; i < holeRingPts.length; i += 2) { const kx0 = holeRingPts[i], ky0 = holeRingPts[i + 1]; ctx.moveTo(kx0 + krr, ky0); ctx.arc(kx0, ky0, krr, 0, 7); }
            ctx.fill();
        }
        if (holePts && holePts.length) {
            const kr = Math.max(1.1, beadR * 0.27);
            ctx.fillStyle = '#F8F3E9';
            ctx.beginPath();
            for (let i = 0; i < holePts.length; i += 2) { const kx0 = holePts[i], ky0 = holePts[i + 1]; ctx.moveTo(kx0 + kr, ky0); ctx.arc(kx0, ky0, kr, 0, 7); }
            ctx.fill();
        }
        // 网格线（缩得很小时跳过，避免发雾）；外框
        if (cell >= 5) {
            ctx.strokeStyle = 'rgba(138,130,114,.14)'; ctx.lineWidth = 1; ctx.beginPath();
            for (let x = x0; x <= x1 + 1; x++) { const lx = m.ox + x * cell; ctx.moveTo(lx, m.oy + y0 * cell); ctx.lineTo(lx, m.oy + (y1 + 1) * cell); }
            for (let y = y0; y <= y1 + 1; y++) { const ly = m.oy + y * cell; ctx.moveTo(m.ox + x0 * cell, ly); ctx.lineTo(m.ox + (x1 + 1) * cell, ly); }
            ctx.stroke();
            ctx.strokeStyle = '#B8AE9C'; ctx.lineWidth = 1.5; ctx.strokeRect(m.ox, m.oy, gridW * cell, gridH * cell);
        }
        if (glowCells && glowCells.length) this.drawGlowEdge(ctx, glowCells, m);
        if (this.data.highlightIsland && this.data.viewTab === 'grid' && this.data.viewMode === '2d') {
            const hi = this.data.highlightIsland;
            const sx = this.srcX(hi.x);
            if (sx >= 0 && sx < gridW && hi.y >= 0 && hi.y < gridH) {
                const { px, py } = this.cellPos(m, sx, hi.y);
                const cx = px + cell * 0.5, cy = py + cell * 0.5;
                const r = Math.max(6, cell * 0.72);
                ctx.save();
                ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 4;
                ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
                ctx.strokeStyle = '#FF5C72'; ctx.lineWidth = 2.2;
                ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
                ctx.restore();
            }
        }
        if (this.data.viewTab === 'grid' && this.data.viewMode === '2d' && !this.data.ironOn) this.drawRuler(ctx, m);
        this.drawSelectionOverlay(ctx, m);
        this.drawCursorOn(ctx);   // 拼豆笔光标画在画布上（原生层之上的浮层会被挡）
    },
    // 带框卡片（对齐网页 .src-card .frame）：切角矩形 + 描边 + 10px 内衬
    drawCard(ctx, x, y, w, h, cut) {
        const c = cut === undefined ? 10 : cut;
        ctx.beginPath();
        ctx.moveTo(x + c, y);
        ctx.lineTo(x + w, y);
        ctx.lineTo(x + w, y + h - c);
        ctx.lineTo(x + w - c, y + h);
        ctx.lineTo(x, y + h);
        ctx.lineTo(x, y + c);
        ctx.closePath();
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#D6CBB8'; ctx.lineWidth = 1.5; ctx.stroke();
    },
    // 转换图自己的缩放（与原图、拼豆图纸各存一份，网页 ZV 同款）
    pixelZoomIn() { this.changePixelZoom(this.data.pixelZoom * ZOOM_STEP); },
    pixelZoomOut() { this.changePixelZoom(this.data.pixelZoom / ZOOM_STEP); },
    pixelResetView() { this.setData({ pixelZoom: 1, pixelZoomPercent: 100, pixelAtFit: true }, () => this.drawAll()); },
    changePixelZoom(z) {
        z = Math.max(SRC_ZOOM_MIN, Math.min(SRC_ZOOM_MAX, z));
        this.setData({ pixelZoom: z, pixelZoomPercent: Math.round(z * 100), pixelAtFit: Math.abs(z - 1) < 0.005 }, () => this.drawAll());
    },
    // 原图 / 转换图的缩放（网页 ZV：0.5~10，100% = 适配大小，每个看法各存一份）
    srcZoomIn() { this.changeSrcZoom(this.data.srcZoom * ZOOM_STEP); },
    srcZoomOut() { this.changeSrcZoom(this.data.srcZoom / ZOOM_STEP); },
    srcResetView() { this.setData({ srcZoom: 1, srcZoomPercent: 100, srcAtFit: true }, () => this.drawAll()); },
    changeSrcZoom(z) {
        z = Math.max(SRC_ZOOM_MIN, Math.min(SRC_ZOOM_MAX, z));
        this.setData({ srcZoom: z, srcZoomPercent: Math.round(z * 100), srcAtFit: Math.abs(z - 1) < 0.005 }, () => this.drawAll());
    },
    paintPixel() {
        // AI 生图/图生图模式：转换图直接展示 AI 处理后的图
        if ((this.data.aiGenerated || this.origSrcImg) && this.srcImg) {
            this.drawImageCard(this.srcImg, this.data.pixelZoom || 1);
            return;
        }
        const ctx = this.ctx;
        if (!ctx) { this.reacquireCanvas(() => this.drawAll()); return; }
        const { gridW, gridH } = this.data;
        this.sizeCanvasToView();
        // 对齐网页：转换图是「深色页面底 + 带框卡片」，不是满幅白底（原来太刺眼）
        ctx.fillStyle = '#F8F3E9'; ctx.fillRect(0, 0, this.wrapW, this.wrapH);
        const g = this.workingGrid();
        const z = this.data.pixelZoom || 1;
        const availW = Math.max(120, (this.wrapW || 0) - 56), availH = Math.max(120, (this.wrapH || 0) - 56);
        // 取整规则与拼豆图纸页一致（round）：原来用 floor，内容会被缩掉近一半
        const cell = Math.max(1, Math.round(Math.min(availW / gridW, availH / gridH) * z));
        const w = gridW * cell, h = gridH * cell;
        const x0 = Math.round((this.wrapW - w) / 2), y0 = Math.round((this.wrapH - h) / 2);
        // 卡片贴住「图案实际占格」而不是整块板：板边有 10% 留白，卡片包着留白就很难看
        const cw = (this.data.contentW && this.data.contentW < gridW) ? this.data.contentW : gridW;
        const ch = (this.data.contentH && this.data.contentH < gridH) ? this.data.contentH : gridH;
        const gx = Math.floor((gridW - cw) / 2), gy = Math.floor((gridH - ch) / 2);
        this.drawCard(ctx, x0 + gx * cell - 10, y0 + gy * cell - 10, cw * cell + 20, ch * cell + 20);
        const showCode = cell >= 14;
        for (let y = 0; y < gridH; y++)
            for (let x = 0; x < gridW; x++) {
                const c = g[y * gridW + x];
                if (c && !c.transparent) {
                    const px = x0 + x * cell, py = y0 + y * cell;
                    ctx.fillStyle = c.hex; ctx.fillRect(px, py, cell, cell);
                    if (showCode) { ctx.fillStyle = this.txtOn(c.hex); ctx.font = '600 ' + Math.floor(Math.min(cell * 0.30, 15)) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(c.code, px + cell / 2, py + cell / 2 + 0.5); }
                }
            }
    },
    drawImageCard(img, z) {
        const ctx = this.ctx;
        if (!ctx) { this.reacquireCanvas(() => this.drawAll()); return; }
        this.sizeCanvasToView();
        ctx.imageSmoothingEnabled = false;
        // 对齐网页：原图/转换图也是「米白页面底 + 带框卡片」
        ctx.fillStyle = '#F8F3E9'; ctx.fillRect(0, 0, this.wrapW, this.wrapH);
        if (!img) return;
        const iw = img.width, ih = img.height;
        const rot = ((this.data.rotate || 0) % 180 + 180) % 180;
        const rot90 = rot === 90;
        // 先按未旋转的比例算缩放，再按旋转后的外接框居中
        const availW = Math.max(120, (this.wrapW || 0) - 56), availH = Math.max(120, (this.wrapH || 0) - 56);
        const fit = Math.min(availW / (rot90 ? ih : iw), availH / (rot90 ? iw : ih));
        const scale = fit * (z || 1);
        const dw = iw * scale, dh = ih * scale;
        const bw = rot90 ? dh : dw, bh = rot90 ? dw : dh;
        this.drawCard(ctx, Math.round((this.wrapW - bw) / 2) - 10, Math.round((this.wrapH - bh) / 2) - 10, bw + 20, bh + 20);
        ctx.save();
        ctx.translate(this.wrapW / 2, this.wrapH / 2);
        ctx.rotate(this.data.rotate * Math.PI / 180);
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
    },
    drawSource() {
        this.drawImageCard(this.origSrcImg || this.srcImg, this.data.srcZoom || 1);
    },
    // 标尺：带子贴在画布外框（左上角，跨满整幅画布），刻度数字按图纸位置对齐
    // （对齐网页 drawRulers：ctx.fillRect(0,0,W,RULER) + 数字用 state.ox/oy 定位）
    drawRuler(ctx, m) {
        const { gridW, gridH } = this.data;
        const band = RULER_PX;
        const W = this.wrapW, H = this.wrapH;
        // 整幅画布已是米白纸，标尺带必须比纸更深一档才看得出来
        ctx.fillStyle = '#D4CDBA';
        ctx.fillRect(0, 0, W, band);
        ctx.fillRect(0, 0, band, H);
        ctx.strokeStyle = '#B3AA96'; ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, band + 0.5); ctx.lineTo(W, band + 0.5);
        ctx.moveTo(band + 0.5, 0); ctx.lineTo(band + 0.5, H);
        ctx.stroke();
        ctx.fillStyle = '#46586A'; ctx.font = '600 10px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const cellPx = m.cell;
        const labelStep = [1, 5, 10, 20, 50, 100].find(k => k * cellPx >= 22) || 100;
        for (let i = 0; i < gridW; i++) {
            const n = i + 1;
            if (n % labelStep !== 0 && n !== 1 && n !== gridW) continue;
            if (n !== gridW && n !== 1 && (gridW - n) * cellPx < 22) continue;
            const ci = this.data.mirror ? (gridW - 1 - i) : i;   // 镜像时列号跟着画面翻
            const x = m.ox + ci * cellPx + cellPx / 2;
            if (x < band + 8 || x > W - 8) continue;
            ctx.fillText(String(n), x, band / 2);
        }
        for (let j = 0; j < gridH; j++) {
            const n = j + 1;
            if (n % labelStep !== 0 && n !== 1 && n !== gridH) continue;
            if (n !== gridH && n !== 1 && (gridH - n) * cellPx < 22) continue;
            const y = m.oy + j * cellPx + cellPx / 2;
            if (y < band + 8 || y > H - 8) continue;
            ctx.fillText(String(n), band / 2, y);
        }
    },
    // 真实球体豆：逐像元法线 + Blinn-Phong 高光 + 落影（对齐网页 view-3d 着色器打光，Canvas2D 复刻）
    paint3D() {
        const ctx = this.ctx;
        if (!ctx) { this.reacquireCanvas(() => this.drawAll()); return; }
        const { gridW, gridH, zoom, camTilt } = this.data;
        const m = this.viewMetrics();
        this.sizeCanvasToView();
        ctx.fillStyle = '#F8F3E9'; ctx.fillRect(0, 0, this.wrapW, this.wrapH);
        const g = this.workingGrid();
        const sy = (camTilt === 'top') ? 1 : 0.62; // 斜视压扁
        const R = m.cell * 0.46;
        for (let y = 0; y < gridH; y++) {
            for (let x = 0; x < gridW; x++) {
                const c = g[y * gridW + x];
                if (!c || c.transparent) continue;
                const cx = m.ox + (x + 0.5) * m.cell;
                const cy = m.oy + (y + 0.5) * m.cell;
                // 落影：豆底偏下的柔影
                ctx.beginPath(); ctx.fillStyle = 'rgba(0,0,0,0.34)';
                ctx.ellipse(cx, cy + R * sy * 0.52, R * 1.04, R * sy * 1.04, 0, 0, Math.PI * 2); ctx.fill();
                // 球体豆（真法线光照贴图）
                const sp = beadSprite(c.hex);
                if (sp && sp.width) ctx.drawImage(sp, cx - R, cy - R * sy, R * 2, R * 2 * sy);
                else { ctx.beginPath(); ctx.fillStyle = c.hex; ctx.ellipse(cx, cy, R, R * sy, 0, 0, Math.PI * 2); ctx.fill(); }
            }
        }
        this.drawSelectionOverlay(ctx, m);
    },
    /* ---------- 烫豆 WebGL（移植网页 iron-gl.js，与网页同款着色器） ---------- */
    // 初始化：拿 #ironCanvas 节点创建 webgl 上下文；失败则卸载 #ironCanvas 并退回 Canvas2D 画法
    ensureIronGL(cb) {
        if (this._ironGL) { cb(true); return; }
        const that = this;
        wx.createSelectorQuery().select('#ironCanvas').fields({ node: true }).exec((res) => {
            if (!res || !res[0] || !res[0].node) {
                that.setData({ ironGLFailed: true }, () => cb(false));
                return;
            }
            try {
                const gl = getIronGLMod().create(res[0].node);
                that._ironGL = gl; that._ironCanvas = res[0].node;
                if (!gl) { that.setData({ ironGLFailed: true }, () => cb(false)); return; }
                cb(true);
            } catch (e) {
                console.warn('[IRON] WebGL 烫豆初始化失败，退回平面画法', e);
                that.setData({ ironGLFailed: true }, () => cb(false));
            }
        });
    },
    // 每帧渲染：网格 → 纹理，视图参数 → uniform
    renderIronGL() {
        const gl = this._ironGL;
        if (!gl) return;
        const { gridW, gridH, ironStyle } = this.data;
        const g = this.workingGrid();
        const m = this.viewMetrics();
        const side = Math.max(gridW, gridH);
        const ip = ironParamsFor(side, ironStyle);
        const st = IRON_STYLES[ironStyle] || IRON_STYLES.plain;
        const glit = ironGlitterFor(side, ironStyle);
        // 仅在网格数据变化时才重新上传 GPU 纹理，避免动画期间每帧重复 hexToRgb 与 texImage2D
        if (this._ironGridRef !== g || this._ironPaintCount !== (this._paintCount || 0) || this._ironGW !== gridW || this._ironGH !== gridH) {
            gl.setGrid(gridW, gridH, g, (c) => {
                const rgb = (palette.hexToRgb && palette.hexToRgb(c.hex)) || { r: 0, g: 0, b: 0 };
                return [rgb.r, rgb.g, rgb.b];
            });
            this._ironGridRef = g;
            this._ironPaintCount = this._paintCount || 0;
            this._ironGW = gridW;
            this._ironGH = gridH;
        }
        // 熨斗位置：仅沿熔化前沿对角线附近扫描（O(N) 替代 O(N²)）
        const prog = (typeof this._ironMelt === 'number') ? this._ironMelt : 0;
        let ironX = 0, ironY = 0, best = -1;
        if (prog > 0 && prog < 1) {
            const diag = gridW + gridH - 2;
            const front = Math.max(0, Math.min(diag, Math.round((prog * 0.35 / 0.55) * diag)));
            for (let k = -4; k <= 4; k++) {
                const sIdx = front + k;
                if (sIdx < 0 || sIdx > diag) continue;
                const y0 = Math.max(0, sIdx - (gridW - 1)), y1 = Math.min(gridH - 1, sIdx);
                for (let y = y0; y <= y1; y++) {
                    const x = sIdx - y;
                    const c = g[y * gridW + x]; if (!c || c.transparent) continue;
                    const mm = ironCellMelt(y, x, prog, gridW, gridH);
                    if (mm > best) { best = mm; ironX = x + 0.5; ironY = y + 0.5; }
                }
            }
        }
        gl.render({
            // 像素比上限 2（网页同样把 pixelRatio 限到 2）：着色器是逐像素重计算的，
            // dpr=3 会让帧率掉一半，手机上尤其明显
            w: this.wrapW, h: this.wrapH, dpr: Math.min(2, this.dpr()),
            ox: m.ox, oy: m.oy, s: m.cell, mirror: this.data.mirror, ruler: RULER_PX,
            progress: prog,
            melt: ip.melt, style: st.sh, mat: st.mat,
            amp: ip.amp, scale: ip.scale, p: ip.p, glit: glit,
            sep: (that.data.ironStyle === 'sep'),          // 分隔线烫法
            ironX: ironX, ironY: ironY, ironOn: (best > 0 && best < 1),   // 熨斗 + 蒸汽
            time: this._ironT || 0, paper: [245, 242, 234]   // 网页 IRON_TABLE（--paper）
        });
    },
    // 渲染循环：细闪/粗闪静止态以 ~12fps 轻轻闪烁流光
    startIronLoop() {
        this.stopIronLoop();
        if (this._pageHidden) return;
        const style = this.data.ironStyle;
        if (!this._ironGL && style !== 'fine' && style !== 'coarse') return;
        const needAnim = this._ironPlaying || style === 'fine' || style === 'coarse';
        if (!needAnim) {
            if (this._ironGL) this.renderIronGL();
            return;
        }
        const that = this;
        this._ironTimer2 = setInterval(() => {
            if (!that.data.ironOn || that.data.viewMode !== '2d') { that.stopIronLoop(); return; }
            if (!that._ironPlaying && that.data.ironStyle !== 'fine' && that.data.ironStyle !== 'coarse') {
                that.stopIronLoop(); return;
            }
            if (that._ironPlaying && !that._ironGL) return; // 播放中由 _ironTick 驱动重绘，避免双倍绘制
            if (that._pan || that._pinch) return;            // 拖动/缩放期间不抢主线程重绘
            that._ironT = (that._ironT || 0) + 0.08;
            if (that._ironGL) that.renderIronGL();
            else that.drawAll();
        }, 80);
    },
    stopIronLoop() {
        if (this._ironTimer2) { clearInterval(this._ironTimer2); this._ironTimer2 = null; }
    },
    // 模拟烫豆（成品视角）：熔豆放大融为一体 + 中心孔收缩闭合 + 质感层（拖动/缩放时复用离屏位图缓存保证 60fps 流畅）
    paintIron() {
        const ctx = this.ctx;
        if (!ctx) { this.reacquireCanvas(() => this.drawAll()); return; }
        const { gridW, gridH, ironGlow, ironMelt, ironStyle } = this.data;
        const m = this.viewMetrics();
        this.sizeCanvasToView();
        ctx.fillStyle = IRON_TABLE_HEX; ctx.fillRect(0, 0, this.wrapW, this.wrapH); // 成品底：烫板（网页 --paper）
        // WebGL 烫豆可用时：豆面由着色器逐像素画（与网页一致），2D 只负责纸面与标尺
        if (this._ironGL) {
            this.renderIronGL();
            this.drawRuler(ctx, m);
            this.drawSelectionOverlay(ctx, m);
            return;
        }
        const cell = m.cell, melt = (typeof this._ironMelt === 'number') ? this._ironMelt : ironMelt;
        const isMovingLight = !this._ironPlaying && (ironStyle === 'fine' || ironStyle === 'coarse');
        const gridKey = gridW + 'x' + gridH + ':' + (this._paintCount || 0) + ':' + (this.data.mirror ? 1 : 0) + ':' + ironStyle + ':' + (ironGlow ? 1 : 0) + ':' + melt.toFixed(4);
        const snapKey = gridKey + ':' + cell.toFixed(2) + ':' + (isMovingLight ? (this._ironT || 0).toFixed(2) : '0');
        const snap = this._ironSnap;
        if (snap && snap.canvas && (snap.key === snapKey || ((this._pan || this._pinch) && snap.gridKey === gridKey))) {
            const sc = cell / (snap.cell || cell);
            ctx.drawImage(snap.canvas, m.ox - snap.pad * sc, m.oy - snap.pad * sc, snap.cssW * sc, snap.cssH * sc);
            this.drawSelectionOverlay(ctx, m);
            return;
        }
        if (!this._ironPlaying && !this._pan && !this._pinch) {
            const pad = Math.ceil(Math.max(18, cell * 2.2));
            const cssW = Math.ceil(gridW * cell + pad * 2);
            const cssH = Math.ceil(gridH * cell + pad * 2);
            const scaleDpr = Math.min(2, this.dpr(), 1800 / Math.max(1, cssW, cssH));
            const offW = Math.max(1, Math.round(cssW * scaleDpr));
            const offH = Math.max(1, Math.round(cssH * scaleDpr));
            const offCv = (snap && snap.canvas && snap.canvas.width === offW && snap.canvas.height === offH) ? snap.canvas : _off(offW, offH);
            if (offCv) {
                const sctx = offCv.getContext('2d');
                sctx.setTransform(scaleDpr, 0, 0, scaleDpr, 0, 0);
                sctx.clearRect(0, 0, cssW, cssH);
                this._renderIronBoard(sctx, pad, pad, cell, cssW, cssH, melt);
                this._ironSnap = { canvas: offCv, key: snapKey, gridKey: gridKey, pad: pad, cell: cell, cssW: cssW, cssH: cssH };
                ctx.drawImage(offCv, m.ox - pad, m.oy - pad, cssW, cssH);
                this.drawSelectionOverlay(ctx, m);
                return;
            }
        }
        this._renderIronBoard(ctx, m.ox, m.oy, cell, this.wrapW, this.wrapH, melt);
        this.drawSelectionOverlay(ctx, m);
    },
    _renderIronBoard(ctx, ox, oy, cell, areaW, areaH, melt) {
        const { gridW, gridH, ironGlow, ironStyle } = this.data;
        const g = this.workingGrid();
        const occ = (r, c) => r >= 0 && c >= 0 && r < gridH && c < gridW && !!(g[r * gridW + c] && !g[r * gridW + c].transparent);
        // 第一遍：所有格的豆形（熔合边外伸 / 自由边压扁 / 外凸角留圆角）
        const items = [];
        for (let y = 0; y < gridH; y++) for (let x = 0; x < gridW; x++) {
            const c = g[y * gridW + x]; if (!c || c.transparent) continue;
            const px = ox + x * cell, py = oy + y * cell;
            const mm = ironCellMelt(y, x, melt, gridW, gridH);
            const nb = (dr, dc) => occ(y + dr, x + dc) ? Math.min(mm, ironCellMelt(y + dr, x + dc, melt, gridW, gridH)) : 0;
            const nE = nb(0, 1), nW = nb(0, -1), nS = nb(1, 0), nN = nb(-1, 0);
            const nf = { E: nE, W: nW, S: nS, N: nN, m: mm };
            if (ironGlow) { const gl = ctx.createRadialGradient(px + cell / 2, py + cell / 2, cell * 0.1, px + cell / 2, py + cell / 2, cell * 1.5); gl.addColorStop(0, c.hex); gl.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(px + cell / 2, py + cell / 2, cell * 1.5, 0, 7); ctx.fill(); }
            if (mm <= 0.02) {
                // 未熔：画成独立的一颗豆（留缝 + 深描边 + 顶部高光）→ 熔化时「连成一片」才看得出来
                const inset = Math.max(0.5, cell * 0.09);
                ctx.fillStyle = c.hex;
                ctx.beginPath();
                if (ctx.roundRect) ctx.roundRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2, cell * 0.24);
                else ctx.rect(px + inset, py + inset, cell - inset * 2, cell - inset * 2);
                ctx.fill();
                ctx.strokeStyle = 'rgba(0,0,0,.30)'; ctx.lineWidth = Math.max(0.6, cell * 0.07); ctx.stroke();
                ctx.fillStyle = 'rgba(255,255,255,.30)';
                ctx.fillRect(px + inset * 1.5, py + inset * 1.3, cell * 0.40, Math.max(0.8, cell * 0.10));
            } else {
                // 熔化后增加微弱底板投影（仅外缘或右下空邻处）
                if (!occ(y + 1, x) || !occ(y, x + 1)) {
                    ctx.save();
                    ctx.translate(cell * 0.08, cell * 0.12);
                    ironCellPath(ctx, px, py, cell, mm, nf);
                    ctx.fillStyle = 'rgba(27,36,54,0.10)';
                    ctx.fill();
                    ctx.restore();
                }
                ironCellPath(ctx, px, py, cell, mm, nf);
                ctx.fillStyle = c.hex; ctx.fill();
                ctx.strokeStyle = c.hex; ctx.lineWidth = 1; ctx.stroke(); // 补抗锯齿缝
            }
            items.push({ px, py, c, nf, mm, x, y });
        }
        // 第二遍：本格重铺盖缝 + 立体边沿倒角 + 质感层 + 中心孔
        // 网页 IRON_PARAMS：板越大，质感层越弱（amp）、纹理颗粒越大（scale）
        const side = Math.max(gridW, gridH);
        const ip = ironParamsFor(side, ironStyle);
        const matObj = (ironStyle === 'towel' || ironStyle === 'bath' || ironStyle === 'fine' || ironStyle === 'coarse') ? ironMaterial(ironStyle, ip.scale) : null;
        let pat = null;
        if (matObj && matObj.tile) { try { pat = ctx.createPattern(matObj.tile, 'repeat'); } catch (e) { pat = null; } }
        const ironPhase = this._ironT || 0;
        for (let k = 0; k < items.length; k++) {
            const it = items[k], px = it.px, py = it.py, c = it.c, nf = it.nf, mm = it.mm, x = it.x, y = it.y;
            // 邻豆补缝描边伸进本格：重铺本色盖住，色块交界保持干净硬边
            if (mm > 0.01) {
                ctx.save();
                ctx.beginPath(); ctx.rect(px, py, cell, cell); ctx.clip();
                ironCellPath(ctx, px, py, cell, mm, nf);
                ctx.fillStyle = c.hex; ctx.fill();
                // 半熔过渡期保留柔和圆润高光点，完全熔融后无缝融合为一体（不再出现一格格方块条纹）
                if (cell >= 7 && mm < 0.85) {
                    const shineA = 0.16 * (1 - mm / 0.85);
                    ctx.fillStyle = 'rgba(255,255,255,' + shineA.toFixed(3) + ')';
                    ctx.beginPath();
                    ctx.ellipse(px + cell * 0.38, py + cell * 0.34, cell * 0.18, cell * 0.11, -0.35, 0, 7);
                    ctx.fill();
                }
                ctx.restore();
            }
            // 质感层（澡巾 / 毛巾）：随熔化进度渐显，按板坐标对齐、相邻豆纹理连续
            const meltVis = Math.min(1, mm / 0.5);
            if (pat && meltVis > 0.02) {
                ctx.save();
                ctx.globalAlpha = (ironStyle === 'bath' ? 0.85 : 1.0) * ip.amp * meltVis;
                ironCellPath(ctx, px, py, cell, mm, nf); ctx.clip();
                ctx.fillStyle = pat; ctx.fillRect(px, py, cell, cell);
                ctx.restore();
            }
            // 细闪 / 粗闪：随光源相位闪烁 + 珠光色彩（lighter 叠加）
            if ((ironStyle === 'fine' || ironStyle === 'coarse') && mm > 0.05) {
                const gl = ironGlitterFor(side, ironStyle);
                const ratio = gl[1], sz = gl[0] * cell, sharp = Math.max(1, gl[3]);
                if (_ironHash(x * 1.7 + 0.3, y * 1.7 + 0.7) < ratio) {
                    const gx = px + cell * (0.3 + 0.4 * _ironHash(x + 1.1, y + 2.2)), gy = py + cell * (0.3 + 0.4 * _ironHash(x + 3.3, y + 0.9));
                    const ph = _ironHash(x * 2.3 + 0.5, y * 3.1 + 1.2) * 6.283;
                    const tw = Math.pow(Math.max(0, Math.cos(ironPhase * 2.4 + ph)), 2.2);
                    const gAlpha = (0.22 + 0.78 * tw) * Math.min(1, 0.5 + 0.5 * gl[2]) * Math.min(1, mm / 0.35);
                    let tint = '255,255,255';
                    if (ironStyle === 'coarse') {
                        const h3 = _ironHash(x * 4.1, y * 5.7);
                        tint = h3 < 0.33 ? '255,244,208' : (h3 < 0.66 ? '255,222,244' : '220,246,255');
                    }
                    const grd = ctx.createRadialGradient(gx, gy, 0, gx, gy, sz);
                    grd.addColorStop(0, 'rgba(' + tint + ',' + gAlpha.toFixed(2) + ')');
                    grd.addColorStop(Math.min(0.9, 1 / sharp), 'rgba(' + tint + ',0)');
                    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(gx, gy, sz, 0, 7); ctx.fill();
                    if (tw > 0.55 && sz >= 2.2) {
                        const arm = sz * (0.75 + 0.35 * tw);
                        ctx.strokeStyle = 'rgba(' + tint + ',' + (gAlpha * 0.75).toFixed(2) + ')';
                        ctx.lineWidth = Math.max(0.7, sz * 0.14);
                        ctx.beginPath();
                        ctx.moveTo(gx - arm, gy); ctx.lineTo(gx + arm, gy);
                        ctx.moveTo(gx, gy - arm); ctx.lineTo(gx, gy + arm);
                        ctx.stroke();
                    }
                    ctx.restore();
                }
            }
            // 中心孔：随熔化收缩直至闭合（透出桌面色 + 内壁阴影环）
            const ri = IRON_HOLE * (1 - Math.pow(mm, 0.7)) * cell;
            if (ri > 0.4) {
                ctx.fillStyle = IRON_TABLE_HEX;
                ctx.beginPath(); ctx.arc(px + cell / 2, py + cell / 2, ri, 0, 7); ctx.fill();
                ctx.strokeStyle = 'rgba(0,0,0,0.24)';
                ctx.lineWidth = Math.max(0.6, ri * 0.28);
                ctx.stroke();
            }
            // 分隔线：与相邻不同色的格子之间画一条细线（拼豆图纸的常见画法 ✓）
            if (ironStyle === 'sep') {
                const cR = (x + 1 < gridW) ? g[y * gridW + x + 1] : null;
                const cD = (y + 1 < gridH) ? g[(y + 1) * gridW + x] : null;
                const diff = (nb2) => nb2 && !nb2.transparent && c && !c.transparent && nb2.code !== c.code;
                ctx.strokeStyle = 'rgba(16,20,26,.62)';
                ctx.lineWidth = Math.max(1, cell * 0.09);
                ctx.beginPath();
                if (diff(cR)) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
                if (diff(cD)) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
                ctx.stroke();
            }
        }
        // —— 让「正在烫」这件事被看见 ——
        if (melt > 0.001) {
            // ① 刚熔化完的格子（0 < mm < 0.35）留一道热区：暖橙高光，像刚被熨过
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            for (let k = 0; k < items.length; k++) {
                const it = items[k];
                if (it.mm <= 0.001 || it.mm >= 0.35) continue;
                const heat = (1 - it.mm / 0.35);
                ctx.fillStyle = 'rgba(255,150,60,' + (0.42 * heat).toFixed(3) + ')';
                ctx.fillRect(it.px, it.py, cell, cell);
            }
            ctx.restore();

            // ② 熨斗指示器：沿着熔化前沿（对角扫描）走，底下带投影
            let fx = 0, fy = 0, best = -1;
            for (let k = 0; k < items.length; k++) {
                if (items[k].mm > best) { best = items[k].mm; fx = items[k].px; fy = items[k].py; }
            }
            if (best > 0 && best < 1) {
                const cx = fx + cell / 2, cy = fy + cell / 2;
                const t = this._ironT || 0;
                const iw = Math.max(cell * 7.5, 84), ih = Math.max(cell * 5.5, 62);
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(-0.62);
                const traceIron = (ox, oy, rx, ry) => {
                    ctx.beginPath();
                    ctx.moveTo(ox + rx, oy);
                    ctx.bezierCurveTo(ox + rx * 0.45, oy - ry * 0.72, ox - rx * 0.45, oy - ry, ox - rx * 0.92, oy - ry * 0.62);
                    ctx.bezierCurveTo(ox - rx * 1.06, oy - ry * 0.25, ox - rx * 1.06, oy + ry * 0.25, ox - rx * 0.92, oy + ry * 0.62);
                    ctx.bezierCurveTo(ox - rx * 0.45, oy + ry, ox + rx * 0.45, oy + ry * 0.72, ox + rx, oy);
                    ctx.closePath();
                };
                // 投影
                ctx.fillStyle = 'rgba(0,0,0,.30)';
                traceIron(2, 4, iw * 0.56, ih * 0.50); ctx.fill();
                // 金属尖头底板
                const grd = ctx.createLinearGradient(0, -ih / 2, 0, ih / 2);
                grd.addColorStop(0, '#F3F6F9'); grd.addColorStop(1, '#AEB9C4');
                ctx.fillStyle = grd;
                traceIron(0, 0, iw * 0.55, ih * 0.48); ctx.fill();
                ctx.strokeStyle = 'rgba(20,26,34,.55)'; ctx.lineWidth = 1; ctx.stroke();
                // 珊瑚粉装饰边 + 奶白机身
                ctx.fillStyle = '#FF6B7E';
                traceIron(-iw * 0.04, -ih * 0.06, iw * 0.46, ih * 0.39); ctx.fill();
                ctx.fillStyle = '#FAF6F0';
                traceIron(-iw * 0.04, -ih * 0.07, iw * 0.43, ih * 0.35); ctx.fill();
                // 深灰弧形握把 + 高光 + 加热指示灯
                ctx.strokeStyle = '#2B3748'; ctx.lineWidth = Math.max(4, ih * 0.22); ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(-iw * 0.28, -ih * 0.14); ctx.quadraticCurveTo(-iw * 0.06, -ih * 0.28, iw * 0.14, -ih * 0.14); ctx.stroke();
                ctx.strokeStyle = 'rgba(255,255,255,.32)'; ctx.lineWidth = Math.max(1.5, ih * 0.06);
                ctx.beginPath(); ctx.moveTo(-iw * 0.22, -ih * 0.17); ctx.quadraticCurveTo(-iw * 0.06, -ih * 0.28, iw * 0.10, -ih * 0.17); ctx.stroke();
                ctx.fillStyle = '#FF5A36';
                ctx.beginPath(); ctx.arc(-iw * 0.26, -ih * 0.13, Math.max(1.8, ih * 0.07), 0, 7); ctx.fill();
                ctx.restore();
                // ③ 蒸汽：几团上升的半透明圈
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                for (let v = 0; v < 4; v++) {
                    const ph = (t * 0.6 + v * 0.25) % 1;
                    const sx = cx + Math.sin(t * 1.7 + v * 1.9) * iw * 0.45;
                    const sy = cy - ph * ih * 1.8;
                    const sr = ih * (0.22 + ph * 0.40);
                    const a = 0.26 * (1 - ph);
                    ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
                    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 7); ctx.fill();
                }
                ctx.restore();
            }
        }

        // 移动光源：网页 ironGLFrame 用 time 让光缓慢摆动，表面会随光流动；
        // Canvas2D 用一条横扫的柔和高光近似（动画期间推进 _ironT）
        if (melt > 0.02) {
            const t = this._ironT || 0;
            const lx = areaW * (0.5 + 0.40 * Math.sin(t * 0.6));
            const ly = areaH * (0.34 + 0.20 * Math.cos(t * 0.45));
            const rad = Math.max(areaW, areaH) * 0.6;
            const grd = ctx.createRadialGradient(lx, ly, 0, lx, ly, rad);
            grd.addColorStop(0, 'rgba(255,255,255,0.17)');
            grd.addColorStop(0.45, 'rgba(255,255,255,0.06)');
            grd.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = grd;
            ctx.fillRect(0, 0, areaW, areaH); ctx.restore();
        }
    },
    drawSelectionOverlay(ctx, m) {
        const cell = m.cell;
        if (this._lassoing && this.lassoPath && this.lassoPath.length) {
            ctx.save();
            ctx.strokeStyle = '#00C8C8';
            ctx.fillStyle = 'rgba(0, 200, 200, 0.12)';
            ctx.lineWidth = 2;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            for (let i = 0; i < this.lassoPath.length; i++) {
                const p = this.lassoPath[i];
                const { px, py } = this.cellPos(m, p.x, p.y);
                const cx = px + cell / 2, cy = py + cell / 2;
                if (i === 0) ctx.moveTo(cx, cy);
                else ctx.lineTo(cx, cy);
            }
            if (this.lassoPath.length >= 3) {
                ctx.closePath();
                ctx.fill();
            }
            ctx.stroke();
            ctx.restore();
        }
        if (!this.selection || !this.selection.length) return;
        ctx.strokeStyle = '#00C8C8'; ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < this.selection.length; i++) {
            const s = this.selection[i];
            const { px, py } = this.cellPos(m, s.x, s.y);
            ctx.rect(px + 1, py + 1, cell - 2, cell - 2);
        }
        ctx.stroke();
    },
    // 豆面上色号文字的对比色：浅色豆用深字、深色豆用白字
    txtOn(hex) {
        const rgb = (palette.hexToRgb && palette.hexToRgb(hex)) || { r: 255, g: 255, b: 255 };
        const L = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
        return L > 0.6 ? 'rgba(15,25,35,.85)' : 'rgba(255,255,255,.92)';
    },
    // 未打卡豆格叠的铅笔稿斜线（只在淡化的格子上画）
    drawHatch(ctx, x, y, s) {
        ctx.save();
        ctx.beginPath(); ctx.rect(x, y, s, s); ctx.clip();
        ctx.strokeStyle = 'rgba(15,25,35,.28)'; ctx.lineWidth = 1; ctx.beginPath();
        for (let o = -s; o < s; o += 5) { ctx.moveTo(x + o, y); ctx.lineTo(x + o + s, y + s); }
        ctx.stroke();
        ctx.restore();
    },
    // 选色/在拼色：在本色区域外轮廓描荧光边（只描轮廓、光落在豆外侧，豆面不改色）
    drawGlowEdge(ctx, cells, m) {
        const cell = m.cell;
        const c = this.data.currentColor || {};
        const rgb = (palette.hexToRgb && palette.hexToRgb(c.hex)) || { r: 0, g: 200, b: 200 };
        const isNeutral = Math.abs(rgb.r - rgb.g) < 18 && Math.abs(rgb.g - rgb.b) < 18;
        const gc = isNeutral ? [0, 200, 200] : [Math.min(255, rgb.r + 70), Math.min(255, rgb.g + 70), Math.min(255, rgb.b + 70)];
        const on = new Set();
        for (let k = 0; k < cells.length; k += 2) on.add(cells[k] + ',' + cells[k + 1]);
        const lw = Math.max(1.5, cell * 0.1);
        ctx.save();
        ctx.lineCap = 'square'; ctx.lineJoin = 'miter';
        ctx.strokeStyle = `rgba(${gc[0]},${gc[1]},${gc[2]},0.55)`;
        ctx.shadowColor = `rgba(${gc[0]},${gc[1]},${gc[2]},1)`;
        ctx.shadowBlur = Math.max(6, cell * 0.6) * 1.1; ctx.lineWidth = lw * 1.8;
        ctx.beginPath();
        for (let k = 0; k < cells.length; k += 2) {
            const x = cells[k], y = cells[k + 1];
            const { px, py } = this.cellPos(m, x, y);
            if (!on.has((x - 1) + ',' + y)) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
            if (!on.has((x + 1) + ',' + y)) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
            if (!on.has(x + ',' + (y - 1))) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
            if (!on.has(x + ',' + (y + 1))) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
        }
        ctx.stroke();
        ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = Math.max(1, lw * 0.5);
        ctx.stroke();
        ctx.restore();
    },

    /* ---------- 触摸坐标换算 ---------- */
    getTouchCell(e, offX, offY) {
        const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
        if (!t) return null;
        const px = t.x + (offX || 0), py = t.y + (offY || 0);
        // 与绘制共用同一套度量（取整后的每格尺寸），保证「看到的格子」= 「点到的格子」
        if (this.wrapW && this.wrapH) {
            const m = this.viewMetrics();
            return { col: Math.floor((px - m.ox) / m.cell), row: Math.floor((py - m.oy) / m.cell) };
        }
        const zoom = this.viewZoom || this.data.zoom || 1;
        const ox = this.viewOx || 0, oy = this.viewOy || 0;
        const col = Math.floor(((px - ox) / zoom) / DRAW_CELL);
        const row = Math.floor(((py - oy) / zoom) / DRAW_CELL);
        return { col: col, row: row };
    },
    updateReadout(e) {
        if (this.data.viewTab !== 'grid' || !this.grid) return;
        const cell = this.getTouchCell(e, PEN_DX, PEN_DY); if (!cell) { this.setData({ readout: null }); return; }
        const { col, row } = cell;
        if (col < 0 || col >= this.data.gridW || row < 0 || row >= this.data.gridH) { this.setData({ readout: null }); return; }
        const c = this.workingGrid()[row * this.data.gridW + col];   // 读出的是「屏幕上看到的」那颗豆
        if (!c || c.transparent) { this.setData({ readout: null }); return; }
        // 读数只在**换了格子**时才更新 ✓（同一个格子内容不变 ✓ → 不必 setData ✓）
        // → 避免拖动时反复触发整页重渲染 ✓（那是「闪」的元凶 ✓）
        const rk = col + '_' + row;
        if (rk === this._readoutKey) return;
        this._readoutKey = rk;
        const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
        const w = this.wrapW || 350, h = this.wrapH || 350;
        const tx = t ? t.x : 0, ty = t ? t.y : 0;
        const left = Math.max(4, Math.min(tx + 16, w - 150));
        const top = Math.max(4, Math.min(ty - 38, h - 30));
        this.setData({ readout: { code: c.code, name: c.name, col: col, row: row, left: Math.round(left), top: Math.round(top) } });
    },
    // 两指距离 / 中点（双指缩放用）
    touchDist(touches) {
        const a = touches[0], b = touches[1];
        return Math.hypot((a.clientX - b.clientX), (a.clientY - b.clientY)) || 1;
    },
    touchMid(touches) {
        const a = touches[0], b = touches[1];
        return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
    },
    // 光标跟随手指（单指绘制时像鼠标箭头）
    // ===== 拼豆笔光标（像真笔：手指抓笔杆，笔尖在左下方出豆）=====
    // 高清素材与画布比例一致；笔尖和抓握点使用上面的归一化坐标。
    // 想让笔尖正好落在手指下（不偏移），把 PEN_DX / PEN_DY 调成 0 即可 ✓
    cursorImage(cb) {
        if (this._cursorImg) { cb(this._cursorImg); return; }
        if (!this.canvas || !this.canvas.createImage) { cb(null); return; }
        const img = this.canvas.createImage();
        img.onload = () => { this._cursorImg = img; cb(img); };
        img.onerror = () => cb(null);
        img.src = '/pages/studio/tool-hd.png';
    },
    // 在画布上画拼豆笔光标 + 目标格高亮框 + 2D 局部放大镜（解决触控屏手指遮挡笔尖与小格子的问题）
    drawCursorOn(ctx) {
        const cur = this._cur;
        if (!cur || !cur.show || !ctx) return;
        const tipX = cur.x + PEN_DX, tipY = cur.y + PEN_DY;
        const m = this.viewMetrics();
        const cell = m.cell;
        const col = Math.floor((tipX - m.ox) / cell);
        const row = Math.floor((tipY - m.oy) / cell);
        const inBoard = col >= 0 && col < this.data.gridW && row >= 0 && row < this.data.gridH;
        let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
        if (inBoard) {
            const cx = m.ox + col * cell, cy = m.oy + row * cell;
            ctx.save();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2.6;
            ctx.strokeRect(cx - 0.5, cy - 0.5, cell + 1, cell + 1);
            ctx.strokeStyle = '#FF6B7E';
            ctx.lineWidth = 1.6;
            ctx.strokeRect(cx - 0.5, cy - 0.5, cell + 1, cell + 1);
            ctx.restore();
            bx0 = cx - 3; by0 = cy - 3; bx1 = cx + cell + 3; by1 = cy + cell + 3;
        }
        const img = this._cursorImg;
        if (img) {
            const w = cur.size || PEN_SIZE;
            const h = w * 84 / 80;
            const dx = tipX - w * PEN_TIP_X;
            const dy = tipY - h * PEN_TIP_Y;
            try {
                ctx.save();
                ctx.globalAlpha = 0.96;
                ctx.drawImage(img, dx, dy, w, h);
                ctx.restore();
                bx0 = Math.min(bx0, dx - 4); by0 = Math.min(by0, dy - 4);
                bx1 = Math.max(bx1, dx + w + 6); by1 = Math.max(by1, dy + h + 6);
            } catch (e) { }
        }
        if (bx1 > bx0 && by1 > by0) {
            this._prevCurBox = { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 };
        }
        if (inBoard && this._painting && this.data.viewMode === '2d' && this.data.viewTab === 'grid' && !this.data.ironOn && !this.data.mirror) {
            this.drawLoupeOn(ctx, col, row, tipX, tipY);
        }
    },
    // 2D 落笔局部放大镜：固定在远离笔尖的画布上角，3× 放大展示周围 7×7 拼豆格与中心落点准星
    drawLoupeOn(ctx, col, row, tipX, tipY) {
        const W = this.wrapW || 350, H = this.wrapH || 350;
        const R = 44;
        const margin = RULER_PX + 10 + R;
        const nearTopLeft = tipX < margin + R + 24 && tipY < margin + R + 24;
        const lx = nearTopLeft ? Math.max(margin, W - 12 - R) : margin;
        const ly = margin;
        if (lx + R > W - 4 || ly + R > H - 4) return;
        const n = 3; // 半径 3 → 7×7 格
        const lCell = (R * 2) / (n * 2 + 1);
        const ox = lx - (n + 0.5) * lCell, oy = ly - (n + 0.5) * lCell;
        const g = this.workingGrid();
        const { gridW, gridH } = this.data;

        ctx.save();
        ctx.beginPath();
        ctx.arc(lx, ly, R, 0, Math.PI * 2);
        ctx.fillStyle = '#F8F3E9';
        ctx.fill();
        ctx.clip();

        for (let dy = -n; dy <= n; dy++) {
            const gy = row + dy;
            for (let dx = -n; dx <= n; dx++) {
                const gx = col + dx;
                const px = ox + (dx + n) * lCell, py = oy + (dy + n) * lCell;
                if (gx < 0 || gx >= gridW || gy < 0 || gy >= gridH) {
                    ctx.fillStyle = '#EFE6D5';
                    ctx.fillRect(px, py, lCell, lCell);
                    continue;
                }
                ctx.strokeStyle = 'rgba(0,0,0,0.08)';
                ctx.lineWidth = 0.6;
                ctx.strokeRect(px, py, lCell, lCell);
                const c = g[gy * gridW + gx];
                if (!c || c.transparent) {
                    ctx.fillStyle = 'rgba(139,129,112,0.28)';
                    ctx.beginPath();
                    ctx.arc(px + lCell * 0.5, py + lCell * 0.5, lCell * 0.14, 0, Math.PI * 2);
                    ctx.fill();
                } else {
                    ctx.fillStyle = c.hex;
                    ctx.beginPath();
                    ctx.arc(px + lCell * 0.5, py + lCell * 0.5, lCell * 0.43, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = '#F8F3E9';
                    ctx.beginPath();
                    ctx.arc(px + lCell * 0.5, py + lCell * 0.5, lCell * 0.14, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        }
        // 中心目标格准星框
        const cx = ox + n * lCell, cy = oy + n * lCell;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.6;
        ctx.strokeRect(cx + 0.5, cy + 0.5, lCell - 1, lCell - 1);
        ctx.strokeStyle = '#FF6B7E';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(cx + 0.5, cy + 0.5, lCell - 1, lCell - 1);
        ctx.restore();

        // 放大镜外框与阴影环
        ctx.save();
        ctx.beginPath();
        ctx.arc(lx, ly, R, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(27,36,54,0.16)';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();

        this._prevLoupeBox = { x: lx - R - 5, y: ly - R - 5, w: R * 2 + 10, h: R * 2 + 10 };
    },
    // 局部重绘矩形区域（对齐整数格边界 + 与 paintGrid 完全一致的两遍批处理渲染，杜绝真机接缝与色差）
    redrawRegion(box) {
        const ctx = this.ctx;
        if (!ctx || !box || !this.grid) return;
        const { gridW, gridH } = this.data;
        const m = this.viewMetrics();
        const cell = m.cell;
        const x0 = Math.max(0, Math.floor((box.x - m.ox) / cell));
        const x1 = Math.min(gridW - 1, Math.floor((box.x + box.w - m.ox) / cell));
        const y0 = Math.max(0, Math.floor((box.y - m.oy) / cell));
        const y1 = Math.min(gridH - 1, Math.floor((box.y + box.h - m.oy) / cell));
        // 将重绘区对齐到完整格边界（避免真机分数像素 clip 导致网格线/投影半像素叠画发暗）
        const cx0 = (x1 >= x0) ? Math.min(Math.floor(box.x), Math.floor(m.ox + x0 * cell)) : Math.floor(box.x);
        const cy0 = (y1 >= y0) ? Math.min(Math.floor(box.y), Math.floor(m.oy + y0 * cell)) : Math.floor(box.y);
        const cx1 = (x1 >= x0) ? Math.max(Math.ceil(box.x + box.w), Math.ceil(m.ox + (x1 + 1) * cell)) : Math.ceil(box.x + box.w);
        const cy1 = (y1 >= y0) ? Math.max(Math.ceil(box.y + box.h), Math.ceil(m.oy + (y1 + 1) * cell)) : Math.ceil(box.y + box.h);

        ctx.save();
        ctx.beginPath();
        ctx.rect(cx0, cy0, cx1 - cx0, cy1 - cy0);
        ctx.clip();
        ctx.fillStyle = '#F8F3E9';
        ctx.fillRect(cx0, cy0, cx1 - cx0, cy1 - cy0);

        if (x1 >= x0 && y1 >= y0) {
            const g = this.workingGrid();
            const inCodes = this.data.dockStage === 'codes';
            const ticked = this.data.ticked || {};
            const showCode = cell >= 14;
            const beadView = cell >= 7;
            const beadR = cell * 0.44;
            const pegPts = cell >= 7 ? [] : null;
            const shadPts = (beadView && cell >= 9) ? [] : null;
            const hiPts = (beadView && cell >= 9) ? [] : null;
            const holeRingPts = (beadView && !showCode && cell >= 11) ? [] : null;
            const holePts = (beadView && !showCode && cell >= 7) ? [] : null;

            // Pass 1：先画空位钉柱与豆底投影
            if (pegPts || shadPts) {
                for (let y = y0; y <= y1; y++) {
                    for (let x = x0; x <= x1; x++) {
                        const c = g[y * gridW + x];
                        const { px, py } = this.cellPos(m, x, y);
                        const cx = px + cell * 0.5, cy = py + cell * 0.5;
                        if (!c || c.transparent) { if (pegPts) pegPts.push(cx, cy); continue; }
                        const done = !inCodes || ticked[c.code];
                        if (shadPts && done) shadPts.push(cx, cy + Math.max(0.8, cell * 0.05));
                    }
                }
                if (pegPts && pegPts.length) {
                    const pr = Math.max(1, cell * 0.10);
                    ctx.fillStyle = 'rgba(110,96,76,.18)';
                    ctx.beginPath();
                    for (let i = 0; i < pegPts.length; i += 2) { const px0 = pegPts[i], py0 = pegPts[i + 1]; ctx.moveTo(px0 + pr, py0); ctx.arc(px0, py0, pr, 0, 7); }
                    ctx.fill();
                }
                if (shadPts && shadPts.length) {
                    ctx.fillStyle = 'rgba(27,36,54,.12)';
                    ctx.beginPath();
                    for (let i = 0; i < shadPts.length; i += 2) { const sx0 = shadPts[i], sy0 = shadPts[i + 1]; ctx.moveTo(sx0 + beadR, sy0); ctx.arc(sx0, sy0, beadR, 0, 7); }
                    ctx.fill();
                }
            }

            // Pass 2：再画豆体本体，收集高光与中心孔
            for (let y = y0; y <= y1; y++) {
                for (let x = x0; x <= x1; x++) {
                    const c = g[y * gridW + x];
                    if (!c || c.transparent) continue;
                    const { px, py } = this.cellPos(m, x, y);
                    const cx = px + cell * 0.5, cy = py + cell * 0.5;
                    const done = !inCodes || ticked[c.code];
                    ctx.globalAlpha = done ? 1 : 0.16;
                    if (beadView) {
                        ctx.fillStyle = c.hex;
                        ctx.beginPath(); ctx.arc(cx, cy, beadR, 0, 7); ctx.fill();
                        if (hiPts && done) hiPts.push(cx - beadR * 0.28, cy - beadR * 0.28);
                        if (holeRingPts && done) holeRingPts.push(cx, cy);
                        if (holePts && done) holePts.push(cx, cy);
                    } else {
                        ctx.fillStyle = c.hex; ctx.fillRect(px, py, cell, cell);
                    }
                    ctx.globalAlpha = 1;
                    if (!done && cell >= 6) this.drawHatch(ctx, px, py, cell);
                    if (showCode) { ctx.fillStyle = this.txtOn(c.hex); ctx.font = '600 ' + Math.floor(Math.min(cell * 0.28, 14)) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(c.code, cx, cy + 0.5); }
                }
            }
            if (hiPts && hiPts.length) {
                const hr = Math.max(1, beadR * 0.22);
                ctx.fillStyle = 'rgba(255,255,255,.32)';
                ctx.beginPath();
                for (let i = 0; i < hiPts.length; i += 2) { const hx0 = hiPts[i], hy0 = hiPts[i + 1]; ctx.moveTo(hx0 + hr, hy0); ctx.arc(hx0, hy0, hr, 0, 7); }
                ctx.fill();
            }
            if (holeRingPts && holeRingPts.length) {
                const krr = Math.max(1.5, beadR * 0.34);
                ctx.fillStyle = 'rgba(27,36,54,.14)';
                ctx.beginPath();
                for (let i = 0; i < holeRingPts.length; i += 2) { const kx0 = holeRingPts[i], ky0 = holeRingPts[i + 1]; ctx.moveTo(kx0 + krr, ky0); ctx.arc(kx0, ky0, krr, 0, 7); }
                ctx.fill();
            }
            if (holePts && holePts.length) {
                const kr = Math.max(1.1, beadR * 0.27);
                ctx.fillStyle = '#F8F3E9';
                ctx.beginPath();
                for (let i = 0; i < holePts.length; i += 2) { const kx0 = holePts[i], ky0 = holePts[i + 1]; ctx.moveTo(kx0 + kr, ky0); ctx.arc(kx0, ky0, kr, 0, 7); }
                ctx.fill();
            }

            // 网格线与外框（与 paintGrid 完全一致）
            if (cell >= 5) {
                ctx.strokeStyle = 'rgba(138,130,114,.14)'; ctx.lineWidth = 1; ctx.beginPath();
                for (let x = x0 + 1; x <= x1; x++) { const lx = m.ox + x * cell; ctx.moveTo(lx, m.oy + y0 * cell); ctx.lineTo(lx, m.oy + (y1 + 1) * cell); }
                for (let y = y0 + 1; y <= y1; y++) { const ly = m.oy + y * cell; ctx.moveTo(m.ox + x0 * cell, ly); ctx.lineTo(m.ox + (x1 + 1) * cell, ly); }
                ctx.stroke();
                ctx.strokeStyle = '#B8AE9C'; ctx.lineWidth = 1.5; ctx.strokeRect(m.ox, m.oy, gridW * cell, gridH * cell);
            }
        }
        if (cx0 < RULER_PX || cy0 < RULER_PX) {
            this.drawRuler(ctx, m);
        }
        ctx.restore();
    },

    moveCursor(e) {
        const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
        if (!t) return;
        const x = (t.x != null ? t.x : t.clientX), y = (t.y != null ? t.y : t.clientY);
        const cur = this._cur || (this._cur = { show: false, x: 0, y: 0 });
        if (cur.show && cur.x === x && cur.y === y) return;
        cur.show = true; cur.x = x; cur.y = y;
        // 2D 落笔拖动期间：由 rAF 帧合并器统一擦除旧光标、画新豆与重绘光标，避免高频 touchmove 堆积卡顿
        if (this._painting && this.data.viewMode === '2d' && this.data.viewTab === 'grid' && !this.data.ironOn && !this.data.mirror && this.ctx) {
            this._schedulePaintFlush();
            if (!this._cursorImg) this.cursorImage(() => {
                if (this.data.viewMode === '2d' && this.ctx) this.drawCursorOn(this.ctx);
            });
            return;
        }
        const now = Date.now();
        if (now - (this._cursorDrawT || 0) > 33) {
            this._cursorDrawT = now;
            if (this.data.viewMode === '2d') this.drawAll();
        }
        if (!this._cursorImg) this.cursorImage(() => {
            if (this.data.viewMode === '2d') this.drawAll();
            if (this._gl && this._cursorImg) this._gl.setCursorImage(this._cursorImg);
        });
    },
    hideCursor() {
        const cur = this._cur;
        if (!cur || !cur.show) return;
        cur.show = false;
        if (this.data.viewMode === '2d') {
            if ((this._prevCurBox || this._prevLoupeBox) && this.data.viewTab === 'grid' && !this.data.ironOn && !this.data.mirror && this.ctx) {
                if (this._prevLoupeBox) { this.redrawRegion(this._prevLoupeBox); this._prevLoupeBox = null; }
                if (this._prevCurBox) { this.redrawRegion(this._prevCurBox); this._prevCurBox = null; }
            } else {
                this._prevLoupeBox = null;
                this._prevCurBox = null;
                this.drawAll();
            }
        }
    },

    _schedulePaintFlush() {
        if (this._paintRafPending) return;
        this._paintRafPending = true;
        const run = () => {
            this._paintRafPending = false;
            this._flushPaintFrame();
        };
        if (this.canvas && typeof this.canvas.requestAnimationFrame === 'function') {
            this.canvas.requestAnimationFrame(run);
        } else {
            setTimeout(run, 16);
        }
    },
    _flushPaintFrame() {
        const cells = this._pendingCells;
        this._pendingCells = null;
        if (this.data.viewMode === '2d' && this.data.viewTab === 'grid' && !this.data.ironOn && !this.data.mirror && this.ctx) {
            if (this._prevLoupeBox) { this.redrawRegion(this._prevLoupeBox); this._prevLoupeBox = null; }
            if (this._prevCurBox) this.redrawRegion(this._prevCurBox);
            if (cells && cells.length) {
                for (let i = 0; i < cells.length; i += 2) {
                    this.drawCell(cells[i], cells[i + 1]);
                }
            }
            if (this._cur && this._cur.show) this.drawCursorOn(this.ctx);
            return;
        }
        if (cells && cells.length) this.drawAll();
    },

    onTouchStart(e) {
        if (this.data.viewTab !== 'grid') return;
        // 双指：进入缩放 + 平移（不落笔）
        if (e.touches && e.touches.length >= 2) {
            this._strokePending = false;
            this._painting = false;
            this._pan = null;
            this._pinchCooldown = true;
            this._pinch = {
                d: this.touchDist(e.touches),
                zoom: this.data.zoom,
                mid: this.touchMid(e.touches),
                panX: this.viewPanX || 0,
                panY: this.viewPanY || 0,
            };
            this.hideCursor();
            return;
        }
        if (!this.grid) { this.hintNoGrid(); return; }
        if (this.data.ironOn) {
            // 模拟烫豆时图纸只读：单指拖动平移画布，禁止落笔/擦除/填充/套索等编辑操作
            const tt = (e.touches && e.touches[0]) || null;
            if (tt) this._pan = { x: tt.x, y: tt.y, ox: this.viewPanX || 0, oy: this.viewPanY || 0 };
            return;
        }
        // 以手指实际落点判断是否落在板外空白区（避免笔尖偏移把板边误判成平移）
        const rawCell = this.getTouchCell(e, 0, 0);
        if (!rawCell) return;
        if (rawCell.col < 0 || rawCell.col >= this.data.gridW || rawCell.row < 0 || rawCell.row >= this.data.gridH) {
            const tt = (e.touches && e.touches[0]) || null;
            if (tt) this._pan = { x: tt.x, y: tt.y, ox: this.viewPanX || 0, oy: this.viewPanY || 0 };
            return;
        }
        const cell = this.getTouchCell(e, PEN_DX, PEN_DY) || rawCell;
        const col = Math.max(0, Math.min(this.data.gridW - 1, cell.col));
        const row = Math.max(0, Math.min(this.data.gridH - 1, cell.row));
        const tool = this.data.tool;
        const isBrush = (this.data.dockStage !== 'codes') && (tool === 'pen' || tool === 'eraser');
        if (!isBrush) {
            this.moveCursor(e);
            this.updateReadout(e);
        }
        // 辅助拼豆站：只读浏览 + 双击进入编辑，不落笔
        if (this.data.dockStage === 'codes') {
            const now = Date.now();
            if (this._lastTap && (now - this._lastTap.t) < 320 && this._lastTap.col === col && this._lastTap.row === row) {
                this._lastTap = null;
                this.setDockStage({ currentTarget: { dataset: { st: 'edit' } } });
            } else {
                this._lastTap = { t: now, col: col, row: row };
            }
            return;
        }
        this._lastTap = null;
        if (tool === 'lasso' && this.data.viewMode === '3d') { wx.showToast({ title: '套索请在平面视角使用', icon: 'none' }); return; }
        if (tool === 'lasso') {
            if (this.selection.length) { // 已选区 → 进入移动（实际发生位移时再压入撤销栈）
                this._moveUndoPending = true;
                this.moveSelOrigin = deepCopyGrid(this.grid);
                this.moveSelectionBase = this.selection.map(s => ({ x: s.x, y: s.y }));
                this.moveStart = { col: col, row: row };
            } else {
                this.lassoPath = [{ x: col, y: row }];
                this._lassoing = true;
            }
            return;
        }
        switch (tool) {
            case 'pen': case 'eraser':
                this._strokePending = true;
                this._painting = true;
                this._lastPaintCell = { col: col, row: row };
                if (this.data.activeCode || this.data.highlightIsland) {
                    this.setData({ activeCode: null, activeColorInfo: null, highlightIsland: null }, () => { this.drawAll(); });
                }
                this.paintAt(col, row, true);
                this.moveCursor(e);
                break;
            case 'eyedropper': this.eyedropperAt(col, row); break;
            case 'fill':
                if (this.selection.length) { this.fillSelection(); break; }
                this.confirmFill(col, row); break;
        }
    },
    _scheduleViewRedraw() {
        if (this._viewRafPending) return;
        this._viewRafPending = true;
        const run = () => {
            this._viewRafPending = false;
            this.drawAll();
        };
        if (this.canvas && typeof this.canvas.requestAnimationFrame === 'function') {
            this.canvas.requestAnimationFrame(run);
        } else {
            setTimeout(run, 16);
        }
    },
    onTouchMove(e) {
        if (this.data.viewTab !== 'grid') return;
        // 单指拖动（空白处起手）→ 平移画布（帧合并 60fps 顺滑响应）
        if (this._pan) {
            const tt = (e.touches && e.touches[0]) || null;
            if (tt) {
                this.viewPanX = this._pan.ox + (tt.x - this._pan.x);
                this.viewPanY = this._pan.oy + (tt.y - this._pan.y);
                this._scheduleViewRedraw();
            }
            return;
        }
        // 双指：缩放 + 拖动平移（拖动中不走每帧 setData，松手再同步百分比，彻底消除缩放卡顿）
        if (this._pinch && e.touches && e.touches.length >= 2) {
            const d = this.touchDist(e.touches);
            const mid = this.touchMid(e.touches);
            const k = d / (this._pinch.d || 1);
            const fit = this.computeFitZoom();
            const maxZ = Math.max(fit, ZOOM_CELL_MAX_PX / DRAW_CELL);
            const z = Math.max(fit * ZOOM_MIN_RATIO, Math.min(maxZ, this._pinch.zoom * k));
            this.viewPanX = this._pinch.panX + (mid.x - this._pinch.mid.x);
            this.viewPanY = this._pinch.panY + (mid.y - this._pinch.mid.y);
            this._userZoomed = true;
            this.data.zoom = z;
            this._pinchLastZ = z;
            this._pinchFit = fit;
            this._scheduleViewRedraw();
            return;
        }
        if (this._pinchCooldown) return; // 双指松开其中一指时防止剩余手指误触落笔
        if (!this.grid || this.data.ironOn) return;
        if (!this._painting) {
            this.moveCursor(e);
            this.updateReadout(e);
        }
        if (this.data.dockStage === 'codes') return;   // 辅助拼豆站只读，不涂抹
        const cell = this.getTouchCell(e, PEN_DX, PEN_DY);
        const tool = this.data.tool;
        if (tool === 'lasso') {
            if (!cell) return;
            const { col, row } = cell;
            if (this._lassoing) {
                const last = this.lassoPath[this.lassoPath.length - 1];
                if (!last || last.x !== col || last.y !== row) {
                    this.lassoPath.push({ x: col, y: row });
                    this.drawAll();
                }
                return;
            }
            if (this.selection.length && this.moveSelOrigin && this.moveStart) {
                const dx = col - this.moveStart.col, dy = row - this.moveStart.row;
                this.applyMoveSelection(dx, dy);
            }
            return;
        }
        if (tool === 'pen' || tool === 'eraser') {
            if (cell && cell.col >= 0 && cell.col < this.data.gridW && cell.row >= 0 && cell.row < this.data.gridH) {
                const last = this._lastPaintCell;
                if (last && (last.col !== cell.col || last.row !== cell.row)) {
                    this.paintLine(last.col, last.row, cell.col, cell.row, true);
                } else {
                    this.paintAt(cell.col, cell.row, true);
                }
                this._lastPaintCell = { col: cell.col, row: cell.row };
            }
            if (this._painting) this.moveCursor(e);
        }
    },
    onTouchEnd(e) {
        this._pan = null;
        this._strokePending = false;
        const wasPainting = !!this._painting;
        if (this._pendingCells && this._pendingCells.length) this._flushPaintFrame();
        this._painting = false;
        this._lastPaintCell = null;
        if (!e || !e.touches || e.touches.length === 0) this._pinchCooldown = false;
        if (this._pinch) {
            // 还剩一根手指 → 结束双指模式并同步缩放百分比
            if (!e || !e.touches || e.touches.length < 2) {
                this._pinch = null;
                if (this._pinchLastZ !== undefined) {
                    const z = this._pinchLastZ, fit = this._pinchFit || this.computeFitZoom();
                    this._pinchLastZ = undefined;
                    this.setData({ zoom: z, zoomPercent: Math.round(z / fit * 100), atFit: false });
                }
                if (this.data.ironOn) { this._ironSnap = null; this.drawAll(); }
            }
            return;
        }
        this.hideCursor();
        if (!this.grid || this.data.ironOn) return;
        // 辅助拼豆站保留读出，方便对照下豆；其它站随手清除
        if (this.data.dockStage !== 'codes' && this.data.readout) this.setData({ readout: null });
        const tool = this.data.tool;
        if (tool === 'lasso' && this._lassoing) {
            this._lassoing = false;
            this.buildSelectionFromPath();
            return;
        }
        if (tool === 'lasso') { this.moveSelOrigin = null; this.moveSelectionBase = null; this.moveStart = null; this._moveUndoPending = false; this._movedOnce = false; }
        if (wasPainting || tool === 'fill' || tool === 'lasso') this.computeStats();
    },
    // 真 3D 画布的触摸轨道（单指旋转 / 双指缩放），转发给 GL 渲染器
    // 3D 画布：画笔/橡皮时点按即涂豆（单指不旋转，双指仍可缩放）
    glTouchStart(e) {
        const touches = e.touches || [];
        const two = touches.length >= 2;
        if (this._gl) {
            if (two) {
                // 双指 → 缩放 + 拧转旋转 + 双指平移（不落笔）
                this._glPan = null;
                this._glPinchCooldown = true;
                this._gl._noRotate = false;
                this._gl.onTouchStart(e);
                return;
            }
            this.glMoveCursor(e);
            const t = touches[0] || null;
            const painting = (this.data.tool === 'pen' || this.data.tool === 'eraser');
            if (this.data.dockStage === 'codes' || this.data.ironOn) {
                // 辅助拼豆/模拟烫豆：单指拖动平移视角，不落笔
                this._gl._noRotate = true;
                if (t) this._glPan = { x: t.x, y: t.y };
                this._gl.onTouchStart(e);
                return;
            }
            if (t && (this.data.tool === 'fill' || this.data.tool === 'eyedropper')) {
                const hit = this._gl.pickCell(t.x + PEN_DX, t.y + PEN_DY);
                if (hit) {
                    if (this.data.tool === 'fill') this.confirmFill(hit.col, hit.row);
                    else this.eyedropperAt(hit.col, hit.row);
                }
                this._gl._noRotate = true;
                this._gl.onTouchStart(e);
                return;
            }
            if (painting && t) {
                const hit = this._gl.pickCell(t.x + PEN_DX, t.y + PEN_DY);
                if (hit) {
                    // 落在图纸上 → 放豆 ✓
                    if (this.data.activeCode || this.data.highlightIsland) {
                        this.setData({ activeCode: null, activeColorInfo: null, highlightIsland: null });
                    }
                    this._glStrokeStart = true;
                    this.glPaintAt(t.x, t.y);
                    this._gl._noRotate = true;
                } else {
                    // 落在**图纸外的空白**上 → 拖动平移视角 ✓（不旋转 ✓）
                    this._gl._noRotate = true;
                    this._glPan = { x: t.x, y: t.y };
                }
            }
            this._gl.onTouchStart(e);
        }
    },
    glTouchMove(e) {
        const touches = e.touches || [];
        const two = touches.length >= 2;
        if (this._gl) {
            if (two) {
                // 双指：缩放 + 拧转旋转 + 双指平移 ✓
                this._glPan = null;
                this._gl._noRotate = false;
                this._gl.onTouchMove(e);
                return;
            }
            if (this._glPinchCooldown) return; // 双指松开一指时防止剩余手指误触落笔
            this.glMoveCursor(e);
            const t = touches[0] || null;
            const painting = this.data.dockStage !== 'codes' && !this.data.ironOn && (this.data.tool === 'pen' || this.data.tool === 'eraser');
            if (this._glPan && t) {
                // 空白处/只读模式单指拖动 → 平移视角
                const dx = t.x - this._glPan.x, dy = t.y - this._glPan.y;
                this._glPan.x = t.x; this._glPan.y = t.y;
                this.glPanBy(dx, dy);
                return;
            }
            this._gl._noRotate = painting || this.data.tool === 'fill' || this.data.tool === 'eyedropper' || this.data.dockStage === 'codes' || this.data.ironOn;
            if (painting && t) this.glPaintAt(t.x, t.y);
            this._gl.onTouchMove(e);
        }
    },
    glTouchEnd(e) {
        this.flushGLPaint();
        this.hideCursor();
        this._glPan = null;
        this._glStrokeStart = false;
        this._glLastCell = null;
        if (!e || !e.touches || e.touches.length === 0) this._glPinchCooldown = false;
        if (this._gl) { this._gl.setCursor(null); this._gl.onTouchEnd(e); }
        if (this.grid) this.computeStats();   // 3D 落笔的统计统一在触摸结束时做一次
    },
    // 3D 光标：把手指位置换算成板格 → 场景里的拼豆笔指示环
    glMoveCursor(e) {
        if (!this._gl) return;
        const t = (e.touches && e.touches[0]) || null;
        if (!t) return;
        // 3D 光标：笔尖落在哪一格（与落豆位置一致 ✓）
        const cell = this._gl.pickCell(t.x + PEN_DX, t.y + PEN_DY);
        this._gl.setCursor(cell);
        if (this._cursorImg) this._gl.setCursorImage(this._cursorImg);
        // 光标格也**不走 setData** ✓ —— 每换一格就整页重渲染 ✗ → 拖动画笔时闪烁 ✓
        // 3D 由 GL 自己记住这一格（_cursorCell ✓），重绘时继续用 ✓
    },

    // 3D 空白处拖动 → 按当前相机水平旋转角 theta 换算屏幕方向平移，保证任意视角下画布严格跟随手指方向移动
    glPanBy(dx, dy) {
        if (this._gl && typeof this._gl.panBy === 'function') this._gl.panBy(dx, dy);
    },

    // 3D 画布按屏幕坐标涂豆：GL 负责把坐标换算成板格
    glPaintAt(px, py) {
        if (!this._gl) return;
        const cell = this._gl.pickCell(px + PEN_DX, py + PEN_DY);
        if (!cell) return;
        const { col, row } = cell;
        if (col < 0 || row < 0 || col >= this.data.gridW || row >= this.data.gridH) return;
        if (this._glLastCell && this._glLastCell.col === col && this._glLastCell.row === row) return;
        this._glLastCell = { col: col, row: col >= 0 ? row : row };
        if (this._glStrokeStart) { this.pushUndo(); this._glStrokeStart = false; }   // 一笔只压一次撤销
        this.paintAt(col, row, true);
        if (!this._glPaintTimer) this._glPaintTimer = setTimeout(() => this.flushGLPaint(), 48);
    },
    flushGLPaint() {
        if (!this._glPaintTimer) return;
        clearTimeout(this._glPaintTimer); this._glPaintTimer = null;
        if (this._gl && this.data.showGL) this._gl.update(this);
    },
    buildSelectionFromPath() {
        if (this.lassoPath.length < 3) { this.lassoPath = []; this.drawAll(); return; }
        const { gridW, gridH, lassoMode, currentColor } = this.data;
        const byColor = lassoMode === 'color' && currentColor && currentColor.code;
        const sel = [];
        for (let y = 0; y < gridH; y++) {
            for (let x = 0; x < gridW; x++) {
                if (!pointInPolygon(x + 0.5, y + 0.5, this.lassoPath)) continue;
                if (byColor) {
                    const c = this.grid[y * gridW + this.srcX(x)];
                    if (!c || c.transparent || c.code !== currentColor.code) continue;
                }
                sel.push({ x: x, y: y });
            }
        }
        this.selection = sel;
        this.setData({ hasSelection: sel.length > 0, selectionCount: sel.length });
        if (byColor && sel.length === 0) wx.showToast({ title: '圈内没有 ' + currentColor.code + ' 像素', icon: 'none' });
        this.drawAll();
    },
    applyMoveSelection(dx, dy) {
        const { gridW, gridH } = this.data;
        const orig = this.moveSelOrigin;
        const selected = this.moveSelectionBase;
        if (!orig || !selected || (dx === 0 && dy === 0 && !this._movedOnce) || selected.some(s => s.x + dx < 0 || s.x + dx >= gridW || s.y + dy < 0 || s.y + dy >= gridH)) return;
        if (this._moveUndoPending) { this.pushUndo(); this._moveUndoPending = false; this._movedOnce = true; }
        // 还原
        for (let i = 0; i < this.grid.length; i++) this.grid[i] = orig[i] || null;
        // 所有选区坐标均为屏幕坐标，镜像模式下换算到原始网格。
        selected.forEach(s => { this.grid[s.y * gridW + this.srcX(s.x)] = null; });
        const newSel = [];
        for (let i = 0; i < selected.length; i++) {
            const s = selected[i];
            const c = orig[s.y * gridW + this.srcX(s.x)];
            const nx = s.x + dx, ny = s.y + dy;
            if (c && !c.transparent) this.grid[ny * gridW + this.srcX(nx)] = c;
            newSel.push({ x: nx, y: ny });
        }
        this._paintCount = (this._paintCount || 0) + 1;
        this.selection = newSel;
        this.setData({ selectionCount: newSel.length });
        this.drawAll();
    },
    fillSelection() {
        const { gridW, gridH } = this.data;
        this.pushUndo();
        const col = this.data.currentColor;
        for (let i = 0; i < this.selection.length; i++) {
            const s = this.selection[i];
            this.grid[s.y * gridW + this.srcX(s.x)] = col;
        }
        this._paintCount = (this._paintCount || 0) + 1;
        this.selection = [];
        this.setData({ hasSelection: false, selectionCount: 0 });
        this.drawAll(); this.computeStats();
    },
    eraseSelection() {
        if (!this.selection || !this.selection.length) return;
        const { gridW } = this.data;
        this.pushUndo();
        for (let i = 0; i < this.selection.length; i++) {
            const s = this.selection[i];
            this.grid[s.y * gridW + this.srcX(s.x)] = null;
        }
        this._paintCount = (this._paintCount || 0) + 1;
        this.selection = [];
        this.setData({ hasSelection: false, selectionCount: 0 });
        this.drawAll(); this.computeStats();
    },
    clearSelection() {
        this.selection = []; this.lassoPath = [];
        this.setData({ hasSelection: false, selectionCount: 0 }); this.drawAll();
    },
    // 只清状态不重绘（换尺寸/重新生成时用，避免中途重绘到半成品）
    resetSelection() {
        this.selection = []; this.lassoPath = [];
        this.setData({ hasSelection: false, selectionCount: 0 });
    },
    // 镜像开启时屏幕上显示的是左右翻转的网格：屏幕列 → 原始网格列
    srcX(col) { return this.data.mirror ? (this.data.gridW - 1 - col) : col; },
    paintAt(col, row, deferDraw) {
        if (this.data.ironOn) return;
        const { gridW, gridH, currentColor, tool } = this.data;
        const g = this.grid;
        const sx = this.srcX(col);                       // 镜像下要画到原始网格的对应列
        const val = tool === 'eraser' ? null : currentColor;
        if (!sameCell(g[row * gridW + sx], val)) {
            if (this._strokePending) { this.pushUndo(); this._strokePending = false; }
            g[row * gridW + sx] = val;
            this._paintCount = (this._paintCount || 0) + 1;   // 3D 快路径靠它判断「网格变了」✓
            if (deferDraw) {
                if (!this._pendingCells) this._pendingCells = [];
                this._pendingCells.push(col, row);
            } else {
                this.drawCell(col, row);
            }
        }
    },
    // 快速滑动时的连续插值连线（Bresenham），避免跳格断笔
    paintLine(x0, y0, x1, y1, deferDraw) {
        const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
        const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
        let err = dx - dy, x = x0, y = y0;
        while (true) {
            if (x >= 0 && x < this.data.gridW && y >= 0 && y < this.data.gridH) {
                this.paintAt(x, y, deferDraw);
            }
            if (x === x1 && y === y1) break;
            const e2 = 2 * err;
            if (e2 > -dy) { err -= dy; x += sx; }
            if (e2 < dx) { err += dx; y += sy; }
        }
    },
    drawCell(x, y, skipBg, skipGrid) {
        const ctx = this.ctx; if (!ctx) return;
        if (this.data.viewMode === '3d' || this.data.ironOn || this.data.mirror) { this.drawAll(); return; }
        const m = this.viewMetrics();
        const cell = m.cell;
        const { px, py } = this.cellPos(m, x, y);
        const cx = px + cell * 0.5, cy = py + cell * 0.5;
        const c = this.grid[y * this.data.gridW + x];
        // 清空该格底色并补回柔和网格线
        if (!skipBg) {
            ctx.fillStyle = '#F8F3E9';
            ctx.fillRect(px + 0.5, py + 0.5, cell - 1, cell - 1);
        }
        if (!skipGrid && cell >= 5) {
            // 仅在必要时补绘当前格内边距，避免重复叠画共享网格线导致边缘变深
        }
        if (c && !c.transparent) {
            const beadR = cell * 0.44;
            if (cell >= 7) {
                if (cell >= 9) {
                    ctx.fillStyle = 'rgba(27,36,54,.12)';
                    ctx.beginPath(); ctx.arc(cx, cy + Math.max(0.8, cell * 0.05), beadR, 0, 7); ctx.fill();
                }
                ctx.fillStyle = c.hex;
                ctx.beginPath(); ctx.arc(cx, cy, beadR, 0, 7); ctx.fill();
                if (cell >= 9) {
                    ctx.fillStyle = 'rgba(255,255,255,.32)';
                    ctx.beginPath(); ctx.arc(cx - beadR * 0.28, cy - beadR * 0.28, Math.max(1, beadR * 0.22), 0, 7); ctx.fill();
                }
                if (cell >= 14) {
                    ctx.fillStyle = this.txtOn(c.hex);
                    ctx.font = '600 ' + Math.floor(Math.min(cell * 0.28, 14)) + 'px sans-serif';
                    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                    ctx.fillText(c.code, cx, cy + 0.5);
                } else {
                    if (cell >= 11) {
                        ctx.fillStyle = 'rgba(27,36,54,.14)';
                        ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.5, beadR * 0.34), 0, 7); ctx.fill();
                    }
                    ctx.fillStyle = '#F8F3E9';
                    ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.1, beadR * 0.27), 0, 7); ctx.fill();
                }
            } else {
                ctx.fillStyle = c.hex; ctx.fillRect(px, py, cell, cell);
            }
        } else if (cell >= 7) {
            ctx.fillStyle = 'rgba(110,96,76,.18)';
            ctx.beginPath(); ctx.arc(cx, cy, Math.max(1, cell * 0.10), 0, 7); ctx.fill();
        }
    },
    // 对齐网页：填充影响超过 1/4 格数才二次确认（标题「确定要填充吗？」，正文带起止色号与名称，按钮 取消 / 填充）
    confirmFill(col, row) {
        const { gridW, gridH, currentColor } = this.data;
        const g = this.grid;
        const sx = this.srcX(col);
        const target = g[row * gridW + sx];
        if (sameCell(target, currentColor)) return;
        const n = this.countFillArea(sx, row);
        if (n * 4 <= gridW * gridH) {          // 不超过 1/4 格数：直接填
            this.pushUndo(); this.floodFill(col, row); this.drawAll(); this.computeStats(); return;
        }
        const fromTxt = target ? (target.code + '（' + (target.name || '') + '）') : '空白';
        const toTxt = currentColor ? ((currentColor.code || '') + '（' + (currentColor.name || '') + '）') : '空白';
        wx.showModal({
            title: '确定要填充吗？', content: '将把 ' + n + ' 个格子从 ' + fromTxt + '填成 ' + toTxt + '。',
            confirmText: '填充', cancelText: '取消',
            success: (m) => {
                if (!m.confirm) return;
                this.pushUndo(); this.floodFill(col, row); this.drawAll(); this.computeStats();
            },
        });
    },
    // 统计连通同色区域大小（与 floodFill 同一套四邻接规则）；col 是「原始网格列」（不是屏幕列）
    countFillArea(col, row) {
        const { gridW, gridH } = this.data;
        const g = this.grid;
        const target = g[row * gridW + col];
        const stack = [[col, row]]; const seen = {}; let n = 0;
        while (stack.length) {
            const p = stack.pop(); const x = p[0], y = p[1];
            if (x < 0 || x >= gridW || y < 0 || y >= gridH) continue;
            const idx = y * gridW + x;
            if (seen[idx]) continue;
            if (!sameCell(g[idx], target)) continue;
            seen[idx] = 1; n++;
            stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
        }
        return n;
    },
    floodFill(col, row) {
        const { gridW, gridH, currentColor } = this.data;
        const g = this.grid;
        const sx = this.srcX(col);
        const target = g[row * gridW + sx];
        if (sameCell(target, currentColor)) return;
        const stack = [[sx, row]]; const seen = {};
        while (stack.length) {
            const p = stack.pop(); const x = p[0], y = p[1];
            if (x < 0 || x >= gridW || y < 0 || y >= gridH) continue;
            const idx = y * gridW + x;
            if (seen[idx]) continue;
            if (!sameCell(g[idx], target)) continue;
            seen[idx] = 1; g[idx] = currentColor;
            stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
        }
        this._paintCount = (this._paintCount || 0) + 1;
    },
    eyedropperAt(col, row) {
        const c = this.grid[row * this.data.gridW + this.srcX(col)];
        const back = this._prevTool || 'pen';            // 取色后回到上一个工具（对齐网页）
        if (c && !c.transparent) {
            const info = (this.data.stats && this.data.stats.counts || []).find(it => it.code === c.code);
            this.setData({ currentColor: { code: c.code, hex: c.hex, name: c.name }, activeCode: c.code, activeColorInfo: info || { code: c.code, hex: c.hex, name: c.name, count: 0 }, tool: back, toolLabel: TOOL_LABELS[back], toolHint: TOOL_HINTS[back] }, () => this.drawAll());
            wx.showToast({ title: `已吸取 ${c.code}`, icon: 'none', duration: 900 });
        } else {
            this.setData({ tool: 'eraser', toolLabel: TOOL_LABELS.eraser, toolHint: TOOL_HINTS.eraser }, () => this.drawAll());
            wx.showToast({ title: '空格已切到橡皮', icon: 'none', duration: 900 });
        }
    },

    /* ---------- 工具 / 颜色 ---------- */
    setLassoMode(e) {
        const m = e.currentTarget.dataset.m === 'color' ? 'color' : 'draw';
        const cc = this.data.currentColor;
        const hint = m === 'color'
            ? ('按色圈选：只选中圈内的 ' + (cc && cc.code ? cc.code : '当前色') + ' 像素')
            : TOOL_HINTS.lasso;
        this.setData({ lassoMode: m, tool: 'lasso', toolLabel: TOOL_LABELS.lasso, toolHint: hint });
    },
    highlightCode(e) {
        const code = e.currentTarget.dataset.code;
        if (!code || this.data.activeCode === code) {
            this.clearHighlight();
            return;
        }
        const info = (this.data.stats && this.data.stats.counts || []).find(it => it.code === code) || { code: code, name: '', hex: '#FF6B7E', count: 0 };
        this.setData({ activeCode: code, activeColorInfo: info, highlightIsland: null }, () => this.drawAll());
    },
    clearHighlight() {
        if (!this.data.activeCode && !this.data.highlightIsland) return;
        this.setData({ activeCode: null, activeColorInfo: null, highlightIsland: null }, () => this.drawAll());
    },
    selectTool(e) {
        const tool = e.currentTarget.dataset.tool;
        if (tool === 'lasso' && this.data.viewMode === '3d') {
            this.setData({ tool: tool, toolLabel: TOOL_LABELS[tool], toolHint: TOOL_HINTS[tool] }, () => {
                this.setViewMode({ currentTarget: { dataset: { mode: '2d' } } });
                wx.showToast({ title: '套索已切换到平面视角', icon: 'none' });
            });
            return;
        }
        if (tool !== 'eyedropper') this._prevTool = tool;   // 取色完成后回到它
        this.setData({ tool: tool, toolLabel: TOOL_LABELS[tool] || '', toolHint: TOOL_HINTS[tool] || '' });
    },
    selectColor(e) {
        const ds = e.currentTarget.dataset;
        const wasOpen = !!this.data.showAllPalette;
        const info = (this.data.stats && this.data.stats.counts || []).find(it => it.code === ds.code);
        const patch = { currentColor: { code: ds.code, hex: ds.hex, name: ds.name }, activeCode: ds.code, activeColorInfo: info || { code: ds.code, hex: ds.hex, name: ds.name, count: 0 }, showAllPalette: false };
        if (wasOpen) patch.overlaySnap = '';
        if (this.data.tool === 'eraser') { patch.tool = 'pen'; patch.toolLabel = TOOL_LABELS.pen; patch.toolHint = TOOL_HINTS.pen; }
        this.setData(patch, () => (wasOpen ? this.restoreCanvas() : this.drawAll()));
    },
    selectEraser() {
        this._prevTool = 'eraser';
        this.setData({ tool: 'eraser', toolLabel: TOOL_LABELS.eraser, toolHint: TOOL_HINTS.eraser }, () => this.drawAll());
    },
    // 色板列表 + 每色「图纸在用颗数」（网页：色块角标 = 图纸在用颗数）
    paletteWithUsed() {
        const used = {};
        (this.data.stats.counts || []).forEach(c => { used[c.code] = c.count; });
        return (this.data.paletteColors || []).map(c => Object.assign({}, c, { used: used[c.code] || 0 }));
    },
    filterPaletteList(q, filter) {
        const query = (q !== undefined ? q : (this.data.palSearch || '')).trim().toLowerCase();
        const mode = filter || this.data.palFilter || 'all';
        let list = this.paletteWithUsed();
        if (mode === 'used') list = list.filter(c => c.used > 0);
        if (query) {
            list = list.filter((c) => c.code.toLowerCase().indexOf(query) >= 0 || (c.name && c.name.toLowerCase().indexOf(query) >= 0) || (c.hex && c.hex.toLowerCase().indexOf(query) >= 0));
        }
        return list;
    },
    toggleAllPalette() {
        const on = !this.data.showAllPalette;
        if (!on) {
            this.setData({ showAllPalette: false, overlaySnap: '', filteredPalette: [] }, () => this.restoreCanvas());
            return;
        }
        this.openPaletteFromSlim();
    },
    setPalFilter(e) {
        const f = (e.currentTarget.dataset && e.currentTarget.dataset.f) || 'all';
        this.setData({ palFilter: f, filteredPalette: this.filterPaletteList(this.data.palSearch, f) });
    },
    searchPalette(e) {
        const q = (e.detail.value || '');
        this.setData({ palSearch: q, filteredPalette: this.filterPaletteList(q, this.data.palFilter) });
    },
    clearPalSearch() {
        this.setData({ palSearch: '', filteredPalette: this.filterPaletteList('', this.data.palFilter) });
    },

    /* ---------- 撤销 / 重做 ---------- */
    // 还没有图纸（图片模式未生成）时提示一次，避免每帧弹窗
    hintNoGrid() {
        if (this._noGridWarned) return;
        this._noGridWarned = true;
        wx.showToast({ title: this.data.mode === 'image' ? '请先点「生成图纸」' : '请先新建画布', icon: 'none' });
    },
    syncUnloadAlert(dirty) {
        const next = !!dirty;
        if (this._unloadAlertOn === next) return;
        this._unloadAlertOn = next;
        try {
            if (next && typeof wx.enableAlertBeforeUnload === 'function') {
                wx.enableAlertBeforeUnload({ message: '当前图纸尚未保存，建议先点击「保存」，确定直接离开吗？' });
            } else if (!next && typeof wx.disableAlertBeforeUnload === 'function') {
                wx.disableAlertBeforeUnload();
            }
        } catch (e) {}
    },
    pushUndo() {
        if (!this.grid) return;
        this.history = this.history || []; this.redoStack = this.redoStack || [];
        const snap = deepCopyGrid(this.grid);
        const last = this.history[this.history.length - 1];
        if (last && sameGrid(last.grid, snap)) return;   // 与上一步完全相同（没真改动）就不压栈
        this.redoStack.length = 0; this._redoCells = 0;
        this.history.push({ grid: snap });
        this.syncUnloadAlert(true);
        this._undoCells = (this._undoCells || 0) + snap.length;
        // 对齐网页 1000 步上限；但大板每步是一整张网格快照，用总格数做内存兜底，防止 OOM
        while (this.history.length > UNDO_MAX || (this._undoCells > UNDO_CELL_BUDGET && this.history.length > 1)) {
            const dropped = this.history.shift();
            this._undoCells -= (dropped && dropped.grid ? dropped.grid.length : 0);
        }
    },
    undo() {
        if (!this.history || !this.history.length) { wx.showToast({ title: '无可撤销', icon: 'none' }); return; }
        const last = this.history.pop();
        this.redoStack = this.redoStack || [];
        this._undoCells = Math.max(0, (this._undoCells || 0) - (last && last.grid ? last.grid.length : 0));
        this.redoStack.push({ grid: deepCopyGrid(this.grid) });
        this._redoCells = (this._redoCells || 0) + (this.grid ? this.grid.length : 0);
        this.grid = last.grid; this.resetSelection(); this._paintCount = (this._paintCount || 0) + 1; this.drawAll(); this.computeStats();
    },
    redo() {
        if (!this.redoStack || !this.redoStack.length) { wx.showToast({ title: '无可重做', icon: 'none' }); return; }
        const next = this.redoStack.pop();
        this._redoCells = Math.max(0, (this._redoCells || 0) - (next && next.grid ? next.grid.length : 0));
        this.history = this.history || [];
        this.history.push({ grid: deepCopyGrid(this.grid) });
        this._undoCells = (this._undoCells || 0) + (this.grid ? this.grid.length : 0);
        while (this.history.length > UNDO_MAX || (this._undoCells > UNDO_CELL_BUDGET && this.history.length > 1)) {
            const dropped = this.history.shift();
            this._undoCells -= (dropped && dropped.grid ? dropped.grid.length : 0);
        }
        this.grid = next.grid; this.resetSelection(); this._paintCount = (this._paintCount || 0) + 1; this.drawAll(); this.computeStats();
    },

    /* ---------- 镜像 / 孤立像素 ---------- */
    mirrorAction() { this.toggleMirror(); },
    computeStats() {
        const { paletteId, gridW, gridH } = this.data;
        const pal = palette.getPalette(paletteId);
        const g = this.grid; if (!g) return;
        const map = {}; let total = 0; const colorName = {};
        for (let i = 0; i < pal.colors.length; i++) colorName[pal.colors[i].code] = pal.colors[i];
        for (let i = 0; i < g.length; i++) {
            const c = g[i];
            if (c && !c.transparent) {
                total++;
                if (!map[c.code]) map[c.code] = { code: c.code, name: colorName[c.code] ? colorName[c.code].name : c.name, hex: c.hex, count: 0 };
                map[c.code].count++;
            }
        }
        const counts = Object.keys(map).map((k) => map[k]);
        counts.sort((a, b) => b.count - a.count);
        counts.forEach((c) => { c.percent = total ? Math.round((c.count / total) * 1000) / 10 : 0; });
        let island = 0;
        const islandList = [];
        for (let y = 0; y < gridH; y++)
            for (let x = 0; x < gridW; x++) {
                const c = g[y * gridW + x]; if (!c || c.transparent) continue;
                if (this._isIsolatedCell(g, gridW, gridH, x, y)) {
                    island++;
                    if (islandList.length < 40) {
                        islandList.push({
                            key: y * gridW + x, x: x, y: y, col: x + 1, row: y + 1,
                            code: c.code, name: colorName[c.code] ? colorName[c.code].name : c.name, hex: c.hex,
                        });
                    }
                }
            }
        // 进度（保留 ticked 状态）：以「已拼豆粒数 / 总粒数」为口径
        const ticked = this.data.ticked || {};
        let done = 0, placed = 0;
        for (let i = 0; i < counts.length; i++) {
            if (ticked[counts[i].code]) { done++; placed += counts[i].count; }
        }
        const pct = total ? Math.round((placed / total) * 100) : 0;
        // 辅助拼豆色列表：按 用量/色号 排序（不改 stats.counts 的默认顺序）
        const progCounts = counts.slice();
        if (this.data.progView === 'code') progCounts.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
        else progCounts.sort((a, b) => b.count - a.count);
        const curAc = this.data.activeCode;
        const acInfo = curAc ? (map[curAc] || { code: curAc, name: colorName[curAc] ? colorName[curAc].name : '', hex: colorName[curAc] ? colorName[curAc].hex : '#FF6B7E', count: 0 }) : null;
        this.setData({ stats: { counts: counts, totalCount: total, colorCount: counts.length }, islandCount: island, islandList: islandList, activeColorInfo: acInfo, progressPct: pct, placedBeads: placed, tickedCount: done, progCounts: progCounts, usedColors: counts });
    },
    _isIsolatedCell(g, gridW, gridH, x, y) {
        const nb = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
        for (let n = 0; n < nb.length; n++) {
            const nx = nb[n][0], ny = nb[n][1];
            if (nx < 0 || ny < 0 || nx >= gridW || ny >= gridH) continue;
            const nc = g[ny * gridW + nx];
            if (nc && !nc.transparent) return false;
        }
        return true;
    },
    locateIsland(e) {
        const x = Number(e.currentTarget.dataset.x);
        const y = Number(e.currentTarget.dataset.y);
        const code = e.currentTarget.dataset.code;
        if (isNaN(x) || isNaN(y)) return;
        const info = (this.data.stats && this.data.stats.counts || []).find(it => it.code === code) || { code: code, name: '', hex: '#FF5C72', count: 0 };
        const apply = () => {
            this.setData({ highlightIsland: { x: x, y: y }, activeCode: code || null, activeColorInfo: code ? info : null }, () => this.drawAll());
        };
        if (this.data.viewMode === '3d') {
            this.setViewMode({ currentTarget: { dataset: { mode: '2d' } } });
        }
        apply();
    },
    removeOneIsland(e) {
        const x = Number(e.currentTarget.dataset.x);
        const y = Number(e.currentTarget.dataset.y);
        const { gridW } = this.data;
        const g = this.grid;
        if (!g || isNaN(x) || isNaN(y)) return;
        const idx = y * gridW + x;
        const c = g[idx];
        if (!c || c.transparent) return;
        this.pushUndo();
        g[idx] = null;
        const removed = (this.data.removedIslands || []).slice(0, 39);
        removed.unshift({ key: idx, x: x, y: y, col: x + 1, row: y + 1, code: c.code, name: c.name, hex: c.hex, cell: Object.assign({}, c) });
        const hi = this.data.highlightIsland;
        const patch = { removedIslands: removed };
        if (hi && hi.x === x && hi.y === y) patch.highlightIsland = null;
        this.setData(patch, () => { this.drawAll(); this.computeStats(); });
    },
    restoreOneIsland(e) {
        const x = Number(e.currentTarget.dataset.x);
        const y = Number(e.currentTarget.dataset.y);
        const { gridW } = this.data;
        const g = this.grid;
        const list = this.data.removedIslands || [];
        const pos = list.findIndex(it => it.x === x && it.y === y);
        if (!g || pos < 0) return;
        this.pushUndo();
        const item = list[pos];
        g[y * gridW + x] = Object.assign({}, item.cell);
        const nextRemoved = list.filter((_, i) => i !== pos);
        this.setData({ removedIslands: nextRemoved, highlightIsland: { x: x, y: y } }, () => { this.drawAll(); this.computeStats(); });
    },
    restoreAllIslands() {
        const list = this.data.removedIslands || [];
        const g = this.grid;
        if (!g || !list.length) return;
        this.pushUndo();
        const { gridW } = this.data;
        for (let i = 0; i < list.length; i++) {
            const it = list[i];
            g[it.y * gridW + it.x] = Object.assign({}, it.cell);
        }
        this.setData({ removedIslands: [], highlightIsland: null }, () => { this.drawAll(); this.computeStats(); });
    },
    removeIslands() {
        const { gridW, gridH, islandCount } = this.data;
        if (!islandCount) { wx.showToast({ title: '没有孤立像素', icon: 'none' }); return; }
        this.pushUndo();
        const g = this.grid;
        const batch = [];
        for (let y = 0; y < gridH; y++)
            for (let x = 0; x < gridW; x++) {
                const c = g[y * gridW + x]; if (!c || c.transparent) continue;
                if (this._isIsolatedCell(g, gridW, gridH, x, y)) {
                    if (batch.length < 40) batch.push({ key: y * gridW + x, x: x, y: y, col: x + 1, row: y + 1, code: c.code, name: c.name, hex: c.hex, cell: Object.assign({}, c) });
                    g[y * gridW + x] = null;
                }
            }
        const merged = batch.concat(this.data.removedIslands || []).slice(0, 40);
        this.setData({ removedIslands: merged, highlightIsland: null }, () => { this.drawAll(); this.computeStats(); });
    },

    /* ---------- 进度打卡 ---------- */
    toggleTick(e) {
        const code = e.currentTarget.dataset.code;
        const ticked = Object.assign({}, this.data.ticked || {});
        if (ticked[code]) delete ticked[code]; else ticked[code] = true;
        this.setData({ ticked: ticked }, () => { this.computeStats(); this.drawAll(); });
    },
    tickAll() { const ticked = {}; const counts = this.data.stats.counts; for (let i = 0; i < counts.length; i++) ticked[counts[i].code] = true; this.setData({ ticked: ticked }, () => { this.computeStats(); this.drawAll(); }); },
    clearProgress() { this.setData({ ticked: {} }, () => { this.computeStats(); this.drawAll(); }); },
    setProgView(e) { this.setData({ progView: e.currentTarget.dataset.v }, () => this.computeStats()); },

    /* ---------- 标题 ---------- */
    editTitle() { this.setData({ editingTitle: true, titleDraft: this.data.title }); },
    onTitleInput(e) { this.setData({ titleDraft: e.detail.value }); },
    commitTitle() { this.setData({ editingTitle: false, title: this.data.titleDraft || '未命名图纸' }); },

    /* ---------- dock ---------- */
    setDockStage(e) {
        const st = e.currentTarget.dataset.st;
        if (st === this.data.dockStage) {
            this.toggleDockCollapse();
            return;
        }
        const patch = { dockStage: st };
        if (st !== 'edit' && this.data.canvasFullscreen) patch.canvasFullscreen = false;
        this.setData(patch, () => {
            // 各步骤的面板高度不同 → 画布区大小变了，立刻重新测量并重绘
            this.remeasure(() => this.reacquireCanvas(() => this.drawAll()));
            // 切到「规格调整」时补算尺寸缩略图：首次进入时网格可能还没就绪 ✗ → 缩略图是空的 ✓
            if (st === 'plan') this.updateSizePreviews();
        });
    },
    togglePlanSection(e) {
        const section = e.currentTarget.dataset.section;
        const next = this.data.activePlanSection === section ? '' : section;
        this.setData({ activePlanSection: next }, () => {
            // 展开/收起分区同样会改变画布区高度 → 重新测量并重绘
            this.remeasure(() => this.reacquireCanvas(() => this.drawAll()));
            // 展开「拼豆板尺寸」时才算缩略图：此时画板宽高已定，且避免每次生成都白算 5 张预览
            if (next === 'size') this.updateSizePreviews();
        });
    },
    openPlanSection(e) {
        const section = (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.section) || 'size';
        this.setData({ dockCollapsed: false, activePlanSection: section }, () => {
            this._relayoutCanvas();
            if (section === 'size') this.updateSizePreviews();
        });
    },
    // 布局变化（折叠/展开面板、进入/退出全屏）后重新测量画布并适配重绘
    _relayoutCanvas() {
        wx.nextTick(() => setTimeout(() => {
            this.measureWrap(() => {
                const z = this.computeFitZoom();
                this.setData({ zoom: z, zoomPercent: 100, atFit: true }, () => {
                    if (this.data.showGL) {
                        if (this._gl) { this._gl.resize(this.wrapW, this.wrapH); this._gl.update(this); }
                    } else {
                        // reacquireCanvas 会重设 canvas.width（清空画布），必须无条件重绘，
                        // 否则刚选图还没生成图纸时 → 画布被清空又不重画，图片消失
                        this.reacquireCanvas(() => this.drawAll());
                    }
                    this.captureRect();
                    if (!this.data.dockCollapsed && !this.data.canvasFullscreen && this.data.dockStage === 'plan') {
                        this.updateSizePreviews();
                    }
                });
            });
        }, 80));
    },
    toggleDockCollapse() {
        // 全屏状态下点「展开更多」时，同时退出全屏并展开底部面板
        const patch = this.data.canvasFullscreen
            ? { canvasFullscreen: false, dockCollapsed: false }
            : { dockCollapsed: !this.data.dockCollapsed };
        this.setData(patch, () => this._relayoutCanvas());
    },
    toggleCanvasFullscreen() {
        const next = !this.data.canvasFullscreen;
        const patch = { canvasFullscreen: next };
        if (next) patch.dockCollapsed = true;
        this.setData(patch, () => this._relayoutCanvas());
    },
    // 折叠态工具栏点「颜色」：直接弹出底部选色抽屉，选完即关、不打断当前画布视野
    openPaletteFromSlim() {
        this.patternSnapshot((svg) => {
            this.setData({
                showAllPalette: true,
                overlaySnap: svg || '',
                palSearch: '',
                palFilter: 'all',
                filteredPalette: this.filterPaletteList('', 'all'),
            });
        });
    },

    /* ---------- 海报导出抽屉 ---------- */
    // 覆盖层（历史版本面板 / 导出抽屉）打开时画布节点会退场（wx:if 移除）：
    // 小程序 canvas 是原生渲染层，浮在它上面的普通 view 会被整层吃掉（面板下半截看不见）。
    // 关闭后画布节点是新建的，必须重新接管并重绘。
    // 图案快照：canvas 是原生层，浮层一打开就会被盖住 → 画布退场时用这张图顶替，
    // 用户看到的是「被蒙板盖住的图案」而不是空白。
    // 直接用网格数据生成 SVG，不依赖 canvas 后端（开发者工具里 toTempFilePath 可能静默失败）
    patternSnapshot(cb) {
        // 优先用 canvas 导出 PNG（<image> 兼容性最好）；
        // 新版 canvas 要用 wx.canvasToTempFilePath 传节点，老的用节点自身的 toTempFilePath
        const canvasId = this.data.showGL ? '#glCanvas' : '#viewCanvas';
        wx.createSelectorQuery().select(canvasId).fields({ node: true }).exec((res) => {
            const node = res && res[0] && res[0].node;
            if (!node) { this.svgSnapshot(cb); return; }
            try {
                if (typeof wx.canvasToTempFilePath === 'function') {
                    wx.canvasToTempFilePath({ canvas: node, success: (r) => cb(r.tempFilePath || ''), fail: () => this.svgSnapshot(cb) });
                } else if (typeof node.toTempFilePath === 'function') {
                    node.toTempFilePath({ success: (r) => cb(r.tempFilePath || ''), fail: () => this.svgSnapshot(cb) });
                } else { this.svgSnapshot(cb); }
            } catch (e) { this.svgSnapshot(cb); }
        });
    },
    // SVG 兜底快照：直接用网格数据生成，不依赖 canvas 后端
    svgSnapshot(cb) {
        const g = this.grid;
        const { gridW, gridH } = this.data;
        if (!g || !g.length || !gridW || !gridH) { cb(''); return; }
        // 大网格按步长抽样，控制 SVG 体积（矩形数上限 ~2500）
        const step = Math.max(1, Math.ceil(Math.sqrt((gridW * gridH) / 2500)));
        let svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + gridW + " " + gridH + "' shape-rendering='crispEdges'>";
        for (let y = 0; y < gridH; y += step) for (let x = 0; x < gridW; x += step) {
            const c = g[y * gridW + x];
            if (!c || c.transparent) continue;
            svg += "<rect x='" + x + "' y='" + y + "' width='" + step + "' height='" + step + "' fill='" + (c.hex || '#000000') + "'/>";
        }
        svg += '</svg>';
        cb(encodeURIComponent(svg));
    },
    restoreCanvas() {
        if (this.data.showGL) { this.disposeGL(); this.ensureGL(); return; }
        this.reacquireCanvas(() => this.drawAll());
    },
    openPoster() {
        // 没有图纸就不让导出：提示一句，别打开空面板
        if (!this.grid || !this.data.gridW) {
            wx.showToast({ title: '暂无图纸', icon: 'none' });
            return;
        }
        const that = this;
        this.patternSnapshot((svg) => {
            that.setData({
                posterOpen: true, overlaySnap: svg || '', posterReady: false, posterPreview: '', posterRendering: false,
                shareMenuOpen: false, thumbMenuOpen: false,
                thumbMenuItems: that.thumbMenuItemsOf(that.data.posterThumbs),
            }, () => {
                // 画布已退场（原生层会盖住抽屉），预览画在抽屉里的 posterCanvas 上
                setTimeout(() => that.refreshPosterPreview(), 60);
            });
        });
    },
    closePoster() {
        this._posterPreviewToken = (this._posterPreviewToken || 0) + 1;
        this._posterRenderedKey = '';
        this._posterRenderedPath = '';
        this.setData({ posterOpen: false, overlaySnap: '', posterPreview: '', posterRendering: false, shareMenuOpen: false, thumbMenuOpen: false }, () => this.restoreCanvas());
    },
    previewPosterImage() {
        const src = this.data.posterPreview;
        if (!src) return;
        wx.previewImage({ current: src, urls: [src] });
    },
    // 悬浮下拉：按按钮位置算坐标（相对抽屉 ✓），不参与布局 ✓
    openFloatMenu(btnId, state) {
        const that = this;
        const q = wx.createSelectorQuery().in(this);
        q.select(btnId).boundingClientRect();
        q.select('#psDrawer').boundingClientRect();
        q.exec((res) => {
            const b = res && res[0], d = res && res[1];
            if (!b || !d) { that.setData(state); return; }
            let windowWidth = 375;
            try { windowWidth = wx.getSystemInfoSync().windowWidth || 375; } catch (e) {}
            const menuHeight = Math.min(520 * windowWidth / 750, Math.max(80, d.height - 24));
            const below = b.bottom - d.top + 8;
            const top = below + menuHeight <= d.height - 8 ? below : Math.max(8, b.top - d.top - menuHeight - 8);
            that.setData(Object.assign({}, state, {
                fmLeft: Math.max(8, Math.min(b.left - d.left, d.width - Math.max(160, b.width) - 8)),
                fmTop: top,
                fmW: Math.min(d.width - 16, Math.max(160, b.width)),
                fmH: menuHeight,
            }));
        });
    },
    closeFloatMenus() { this.setData({ shareMenuOpen: false, thumbMenuOpen: false }); },

    // 分享图下拉（对齐网页：图纸 / 烫豆效果 两组）
    toggleShareMenu() {
        if (this.data.shareMenuOpen) { this.setData({ shareMenuOpen: false }); return; }
        this.openFloatMenu('#psShareDd', { shareMenuOpen: true, thumbMenuOpen: false });
    },
    pickShareMain(e) {
        const v = e.currentTarget.dataset.v || 'board';
        if (v === 'board') {
            this.setData({ posterMain: 'board', shareMenuOpen: false, shareMainLabel: '图纸' }, () => {
                this.setData({ thumbLabel: this.thumbLabelOf(this.data.posterThumbs), thumbMenuItems: this.thumbMenuItemsOf(this.data.posterThumbs) });
                this.refreshPosterPreview();
            });
            return;
        }
        const style = v.split(':')[1] || 'plain';
        const name = { plain: '无孔烫', towel: '毛巾烫', bath: '澡巾烫', fine: '细闪烫', coarse: '粗闪烫', sep: '分隔线' }[style] || '无孔烫';
        const thumbs = (this.data.posterThumbs || []).filter(k => k !== style);
        this.setData({
            posterMain: 'iron', posterIronStyle: style, shareMenuOpen: false, shareMainLabel: name + '效果',
            posterThumbs: thumbs,
        }, () => { this.setData({ thumbLabel: this.thumbLabelOf(thumbs), thumbMenuItems: this.thumbMenuItemsOf(thumbs) }); this.refreshPosterPreview(); });
    },
    setPosterBg(e) { this.setData({ posterBg: e.currentTarget.dataset.bg }, () => this.refreshPosterPreview()); },
    togglePosterOpt(e) {
        const k = e.currentTarget.dataset.k;
        if (k === 'grid') this.setData({ posterGrid: !this.data.posterGrid }, () => this.refreshPosterPreview());
        else if (k === 'glow') this.setData({ posterGlow: !this.data.posterGlow }, () => this.refreshPosterPreview());
        else if (k === 'source') this.setData({ posterSource: !this.data.posterSource }, () => this.refreshPosterPreview());
        else if (k === 'pattern') this.setData({ posterPattern: !this.data.posterPattern }, () => this.refreshPosterPreview());
        else if (k === 'iron') this.setData({ posterIron: !this.data.posterIron }, () => this.refreshPosterPreview());
        else if (k === 'round') this.setData({ posterRound: !this.data.posterRound }, () => this.refreshPosterPreview());
        else if (k === 'flat') this.setData({ posterRound: false }, () => this.refreshPosterPreview());
    },
    // 色号表大小：分档滑块。0 档 = 关；1~5 档 = 每行 6/8/12/16/24 个。
    // 方向：往右拖 = 每行色号越多（数字变大 ✓），色块相应变小 —— 和「往右 = 更多」的直觉一致。
    pickPosterChipLevel(e) {
        const lv = Math.max(0, Math.min(5, Math.round(Number(e.currentTarget.dataset.lv))));
        if (lv === this.data.posterChipLevel) return;
        const COLS = [6, 8, 12, 16, 24];
        this.setData({ posterChipLevel: lv, posterChipsPerRow: lv ? COLS[lv - 1] : 0 }, () => this.refreshPosterPreview());
    },
    // 底部栏「烫后小图」多选菜单（对齐网页 P.thumbs）
    toggleThumbMenu() {
        if (this.data.thumbMenuOpen) { this.setData({ thumbMenuOpen: false }); return; }
        this.openFloatMenu('#psThumbDd', {
            thumbMenuOpen: true, shareMenuOpen: false,
            thumbMenuItems: this.thumbMenuItemsOf(this.data.posterThumbs),
        });
    },
    // 菜单项状态（WXML 不能调数组方法 → 在 JS 里算好 ✓）
    thumbMenuItemsOf(list) {
        const names = { plain: '无孔烫', towel: '毛巾烫', bath: '澡巾烫', fine: '细闪烫', coarse: '粗闪烫', sep: '分隔线' };
        const sel = list || [];
        return Object.keys(names).map(k => ({
            key: k,
            name: names[k],
            on: sel.indexOf(k) >= 0,
            used: this.data.posterMain === 'iron' && this.data.posterIronStyle === k,
            dis: this.data.posterMain === 'iron' && this.data.posterIronStyle === k,
        }));
    },
    clearPosterThumbs() {
        this.setData({
            posterSource: false,
            posterThumbs: [],
            thumbLabel: '无',
            thumbMenuItems: this.thumbMenuItemsOf([]),
        }, () => this.refreshPosterPreview());
    },
    toggleThumb(e) {
        const v = e.currentTarget.dataset.v || '';
        if (v && this.data.posterMain === 'iron' && v === this.data.posterIronStyle) return;
        const list = this.data.posterThumbs || [];
        let next;
        if (!v) next = [];                                   // 「无」= 清空
        else if (list.indexOf(v) >= 0) next = list.filter(x => x !== v);   // 再点一次取消
        else next = list.concat([v]);                        // 多选
        this.setData({
            posterThumbs: next,
            thumbLabel: this.thumbLabelOf(next),
            thumbMenuItems: this.thumbMenuItemsOf(next),
        }, () => this.refreshPosterPreview());
    },
    // 底栏下拉标题：无 / 单一烫法名 / 「N 种」
    thumbLabelOf(list) {
        const names = { plain: '无孔烫', towel: '毛巾烫', bath: '澡巾烫', fine: '细闪烫', coarse: '粗闪烫', sep: '分隔线' };
        const shown = (list || []).filter(k => !(this.data.posterMain === 'iron' && k === this.data.posterIronStyle));
        if (!shown.length) return '无';
        if (shown.length === 1) return names[shown[0]] || '烫后效果';
        return shown.length + ' 种';
    },

    // 导出格式选择（picker）：PNG / JPG（JPG 无透明通道，海报底色已整幅填充 ✓）
    onPosterFmtChange(e) {
        const i = Math.max(0, Math.min(1, Number(e.detail.value)));
        this.setData({ posterFmtIndex: i, posterFmt: this.data.posterFmtOptions[i] }, () => this.refreshPosterPreview());
    },
    togglePosterFmt() {
        const i = this.data.posterFmt === 'PNG' ? 1 : 0;
        this.setData({ posterFmtIndex: i, posterFmt: this.data.posterFmtOptions[i] }, () => this.refreshPosterPreview());
    },
    // 导出参数：JPG 走 fileType=jpg + quality
    posterFileOpts() {
        if (this.data.posterFmt === 'JPG') return { fileType: 'jpg', quality: 0.92 };
        return { fileType: 'png' };
    },
    posterExport() {
        this.renderPoster((path) => this.saveToAlbum(path));
    },
    // 分享到微信好友：同一张海报走 showShareImageMenu
    posterShare() {
        this.renderPoster((path) => {
            if (typeof wx.showShareImageMenu === 'function') {
                wx.showShareImageMenu({
                    path: path,
                    fail: (err) => {
                        const msg = (err && err.errMsg) || '';
                        if (msg.indexOf('cancel') >= 0) return;
                        wx.showModal({ title: '分享未完成', content: '可长按上方的成品图保存到相册，再手动分享给好友', showCancel: false });
                    }
                });
            } else {
                wx.showToast({ title: '当前微信版本不支持分享图片，请长按预览图保存', icon: 'none' });
            }
        });
    },
    // 底部栏的一张烫后小图：复用画布的烫豆渲染，只裁「图纸区」（网页 ironThumb 同款 ✓）
    drawIronThumb(ctx, sx, sy, side, style, glow) {
        const w = this.data.gridW, h = this.data.gridH;
        const cell = side / Math.max(w, h);
        this.drawPosterIronBoard(ctx, this.workingGrid(), w, h, sx + (side - w * cell) / 2, sy + (side - h * cell) / 2, cell, style, glow);
    },

    // 海报主图的「烫豆成品」：熔合成一体的豆 + 烫法质感层（与画布的烫豆同一套形状/材质参数）
    drawPosterIronBoard(ctx, g, gridW, gridH, ox, oy, cell, style, glow) {
        const occ = (r, c) => r >= 0 && c >= 0 && r < gridH && c < gridW && !!(g[r * gridW + c] && !g[r * gridW + c].transparent);
        const items = [];
        for (let y = 0; y < gridH; y++) for (let x = 0; x < gridW; x++) {
            const c = g[y * gridW + x]; if (!c || c.transparent) continue;
            const px = ox + x * cell, py = oy + y * cell;
            const m = 1;   // 海报是成品（已完全烫好）
            const nb = (dr, dc) => (occ(y + dr, x + dc) ? m : 0);
            const nf = { E: nb(0, 1), W: nb(0, -1), S: nb(1, 0), N: nb(-1, 0), m: m };
            // 发光（网页：烫后效果主图只有「发光」这一个二级开关 ✓）
            if (glow) {
                const gl = ctx.createRadialGradient(px + cell / 2, py + cell / 2, 2, px + cell / 2, py + cell / 2, cell);
                gl.addColorStop(0, c.hex); gl.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = gl; ctx.fillRect(px - cell / 2, py - cell / 2, cell * 2, cell * 2);
            }
            ironCellPath(ctx, px, py, cell, m, nf);
            ctx.fillStyle = c.hex; ctx.fill();
            ctx.strokeStyle = c.hex; ctx.lineWidth = 1; ctx.stroke();   // 补抗锯齿缝
            items.push({ px: px, py: py, nf: nf, mm: m, x: x, y: y });
        }
        const side = Math.max(gridW, gridH);
        const ip = ironParamsFor(side, style);
        const matObj = (style === 'towel' || style === 'bath' || style === 'fine' || style === 'coarse') ? ironMaterial(style, ip.scale) : null;
        let pat = null;
        if (matObj && matObj.tile) { try { pat = ctx.createPattern(matObj.tile, 'repeat'); } catch (e) { pat = null; } }
        for (let k = 0; k < items.length; k++) {
            const it = items[k];
            if (pat) {
                ctx.save(); ctx.globalAlpha = (style === 'bath' ? 0.5 : 0.7) * ip.amp;
                ironCellPath(ctx, it.px, it.py, cell, it.mm, it.nf); ctx.clip();
                ctx.fillStyle = pat; ctx.fillRect(it.px, it.py, cell, cell);
                ctx.restore();
            }
            if (style === 'fine' || style === 'coarse') {
                const gl = ironGlitterFor(side, style);
                if (_ironHash(it.x * 1.7 + 0.3, it.y * 1.7 + 0.7) < gl[1]) {
                    const gx = it.px + cell * (0.3 + 0.4 * _ironHash(it.x + 1.1, it.y + 2.2));
                    const gy = it.py + cell * (0.3 + 0.4 * _ironHash(it.x + 3.3, it.y + 0.9));
                    const sz = gl[0] * cell;
                    const grd = ctx.createRadialGradient(gx, gy, 0, gx, gy, sz);
                    grd.addColorStop(0, 'rgba(255,255,255,' + (0.55 + 0.4 * gl[2]) + ')');
                    grd.addColorStop(1, 'rgba(255,255,255,0)');
                    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = grd;
                    ctx.beginPath(); ctx.arc(gx, gy, sz, 0, 7); ctx.fill(); ctx.restore();
                }
            }
        }
    },
    // 渲染海报到 #posterCanvas（预览与导出共用），cb(canvas)
    renderPosterCanvas(cb) {
        if (!this.grid) { cb(null); return; }
        const that = this;
        wx.createSelectorQuery().select('#posterCanvas').fields({ node: true }).exec((res) => {
            if (!res || !res[0] || !res[0].node) { cb(null); return; }
            const canvas = res[0].node;
            try {
            const ctx = canvas.getContext('2d');
            const { gridW, gridH, posterBg, posterGrid, posterPattern, posterGlow, posterRound, posterChipsPerRow, posterSource, posterIron, posterMain, posterIronStyle, title } = that.data;
            const g = that.workingGrid();
            const cell = 18;
            const boardW = gridW * cell, boardH = gridH * cell;
            const pad = 40, topH = 70, chipH = posterChipsPerRow > 0 ? Math.ceil(that.data.stats.counts.length / posterChipsPerRow) * 70 + 30 : 0;
            const _thumbCount = (posterSource && that.srcImg ? 1 : 0) + (that.data.posterThumbs || []).filter(k => !(posterMain === 'iron' && k === posterIronStyle)).length;
            const W = boardW + pad * 2;
            const footSide = Math.min(160, Math.max(1, W - pad * 2));
            const footGap = 16;
            const footPerRow = Math.max(1, Math.floor((W - pad * 2 + footGap) / (footSide + footGap)));
            const srcH = _thumbCount ? Math.ceil(_thumbCount / footPerRow) * (footSide + footGap) + 24 : 0;
            const H = topH + boardH + chipH + srcH + pad * 2;
            // 限制离屏画布像素，避免大网格和多色号表耗尽低端机内存。
            const pd = Math.min(that.dpr(), 4096 / W, 4096 / H, Math.sqrt(12000000 / (W * H)));
            canvas.width = Math.round(W * pd); canvas.height = Math.round(H * pd);
            ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.scale(pd, pd);
            ctx.fillStyle = posterBg; ctx.fillRect(0, 0, W, H);
            // 标题
            const bgRgb = palette.hexToRgb(posterBg);
            const textColor = (bgRgb.r * 0.299 + bgRgb.g * 0.587 + bgRgb.b * 0.114) > 150 ? '#172432' : '#ECE8E1';
            ctx.fillStyle = textColor; ctx.font = 'bold 28px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            ctx.fillText(title || '拼豆图纸', pad, topH / 2, W - pad * 2);
            // 图纸（带色号/网格/发光；圆豆模式用顶部球面贴图）
            const ox = pad, oy = topH + pad;
            if (posterMain === 'iron') {
                // 分享图选了「烫豆效果」：主图画成熔合后的成品（网页同款：主图 = 烫后效果）
                that.drawPosterIronBoard(ctx, g, gridW, gridH, ox, oy, cell, posterIronStyle, posterGlow);
            } else {
            for (let y = 0; y < gridH; y++)
                for (let x = 0; x < gridW; x++) {
                    const c = g[y * gridW + x]; if (!c || c.transparent) continue;
                    const px = ox + x * cell, py = oy + y * cell;
                    if (posterGlow) { const gl = ctx.createRadialGradient(px + cell / 2, py + cell / 2, 2, px + cell / 2, py + cell / 2, cell); gl.addColorStop(0, c.hex); gl.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gl; ctx.fillRect(px - cell / 2, py - cell / 2, cell * 2, cell * 2); }
                    if (posterRound) {
                        const rcx = px + cell / 2, rcy = py + cell / 2, r = cell * 0.46;
                        const sp = beadSprite(c.hex);
                        if (sp && sp.width) ctx.drawImage(sp, rcx - r, rcy - r, r * 2, r * 2);
                        else { ctx.beginPath(); ctx.fillStyle = c.hex; ctx.arc(rcx, rcy, r, 0, 7); ctx.fill(); }
                    } else {
                        ctx.fillStyle = c.hex; ctx.fillRect(px, py, cell, cell);
                        if (posterPattern) { ctx.fillStyle = ((palette.hexToRgb && palette.hexToRgb(c.hex)) || { r: 0, g: 0, b: 0 }).r * 0.299 + ((palette.hexToRgb && palette.hexToRgb(c.hex)) || { g: 0 }).g * 0.587 + ((palette.hexToRgb && palette.hexToRgb(c.hex)) || { b: 0 }).b * 0.114 > 150 ? '#111111' : '#FFFFFF'; ctx.font = '8px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(c.code || '', px + cell / 2, py + cell / 2); }
                    }
                }
            }
            if (posterMain !== 'iron' && posterGrid) { ctx.strokeStyle = textColor === '#172432' ? 'rgba(23,36,50,0.25)' : 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1; for (let y = 0; y <= gridH; y++) { ctx.beginPath(); ctx.moveTo(ox, oy + y * cell); ctx.lineTo(ox + boardW, oy + y * cell); ctx.stroke(); } for (let x = 0; x <= gridW; x++) { ctx.beginPath(); ctx.moveTo(ox + x * cell, oy); ctx.lineTo(ox + x * cell, oy + boardH); ctx.stroke(); } }
            // 色号表
            if (posterChipsPerRow > 0) {
                const counts = that.data.stats.counts; const perRow = posterChipsPerRow; const chipW = Math.min(90, (W - pad * 2) / perRow);
                let cx = pad, cy = oy + boardH + 20;
                for (let i = 0; i < counts.length; i++) {
                    const cc = counts[i];
                    ctx.fillStyle = cc.hex; ctx.fillRect(cx, cy, chipW - 10, 40);
                    ctx.fillStyle = textColor; ctx.font = '12px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
                    ctx.fillText(cc.code + ' ×' + cc.count, cx, cy + 44, Math.max(1, chipW - 4));
                    cx += chipW; if ((i + 1) % perRow === 0) { cx = pad; cy += 70; }
                }
            }
            // 底部栏：原图 + 按选择顺序依次排开的烫后小图（对齐网页 corners() ✓）
            const thumbKeys = (that.data.posterThumbs || []).filter(k => !(posterMain === 'iron' && k === posterIronStyle));
            const footItems = [];
            if (posterSource && that.srcImg) footItems.push('source');
            for (const k of thumbKeys) footItems.push(k);
            if (footItems.length) {
                const sy = H - pad - srcH + 12, side = footSide, gap = footGap;
                for (let i = 0; i < footItems.length; i++) {
                    const it = footItems[i];
                    const sx = pad + (i % footPerRow) * (side + gap);
                    const iy = sy + Math.floor(i / footPerRow) * (side + gap);
                    if (it === 'source') {
                        const img = that.origSrcImg || that.srcImg; const sc = Math.min(side / img.width, side / img.height);
                        ctx.drawImage(img, sx, iy, img.width * sc, img.height * sc);
                    } else {
                        that.drawIronThumb(ctx, sx, iy, side, it, posterGlow);
                    }
                }
            }
            } catch (e) { console.warn('[poster] 渲染失败', e); cb(null); return; }
            cb(canvas);
        });
    },
    // 预览与导出共用画布，排队避免异步导出时被下一次绘制覆盖。
    requestPosterImage(kind, cb) {
        const queue = this._posterJobs || (this._posterJobs = []);
        if (kind === 'preview') {
            for (let i = queue.length - 1; i >= 0; i--) if (queue[i].kind === 'preview') queue.splice(i, 1);
        }
        queue.push({ kind: kind, cb: cb });
        this.runPosterJobs();
    },
    runPosterJobs() {
        if (this._posterJobActive || !this._posterJobs || !this._posterJobs.length) return;
        const job = this._posterJobs.shift();
        this._posterJobActive = true;
        const finish = (path) => {
            this._posterJobActive = false;
            try { job.cb(path); } finally { this.runPosterJobs(); }
        };
        this.renderPosterCanvas((canvas) => {
            if (!canvas) { finish(''); return; }
            try {
                wx.canvasToTempFilePath({ canvas: canvas, width: canvas.width, height: canvas.height,
                    destWidth: canvas.width, destHeight: canvas.height, ...this.posterFileOpts(),
                    success: (r) => finish(r.tempFilePath || ''), fail: () => finish('') });
            } catch (e) { finish(''); }
        });
    },
    posterCacheKey() {
        const d = this.data;
        return [
            d.posterMain, d.posterIronStyle, d.posterBg, d.posterPattern ? 1 : 0, d.posterGrid ? 1 : 0,
            d.posterGlow ? 1 : 0, d.posterSource ? 1 : 0, d.posterChipsPerRow, (d.posterThumbs || []).join(','),
            d.posterFmt, d.gridW, d.gridH, d.mirror ? 1 : 0, this._paintCount || 0,
        ].join('|');
    },
    // 导出 / 分享：优先复用当前已渲染好的同参数海报临时文件，避免重复画一遍
    renderPoster(cb) {
        if (!this.grid) { wx.showToast({ title: '暂无图纸', icon: 'none' }); return; }
        const key = this.posterCacheKey();
        if (this._posterRenderedPath && this._posterRenderedKey === key) {
            cb(this._posterRenderedPath);
            return;
        }
        if (this._posterExportBusy) return;
        this._posterExportBusy = true;
        const that = this;
        wx.showLoading({ title: '生成中' }); that.setData({ dlStatus: '图纸' });
        this.requestPosterImage('export', (path) => {
            that._posterExportBusy = false; wx.hideLoading(); that.setData({ dlStatus: '' });
            if (!path) { wx.showToast({ title: '导出失败', icon: 'none' }); return; }
            that._posterRenderedKey = key;
            that._posterRenderedPath = path;
            cb(path);
        });
    },
    // 预览刷新：选项一变就重画一次海报。
    // 注意：海报画布必须留在离屏区域（放在抽屉/滚动视图里渲染会变形、导出文件也会损坏），
    // 预览改用导出的临时文件以 <image> 展示，并开启长按菜单（可长按保存到相册）。
    refreshPosterPreview() {
        if (!this.data.posterOpen) return;
        const key = this.posterCacheKey();
        const token = this._posterPreviewToken = (this._posterPreviewToken || 0) + 1;
        this.setData({ posterRendering: true });
        this.requestPosterImage('preview', (path) => {
            if (this.data.posterOpen && token === this._posterPreviewToken) {
                if (path) {
                    this._posterRenderedKey = key;
                    this._posterRenderedPath = path;
                }
                this.setData({ posterPreview: path, posterReady: true, posterRendering: false });
            }
        });
    },
    saveToAlbum(filePath) {
        wx.saveImageToPhotosAlbum({
            filePath: filePath, success() { wx.showToast({ title: '已保存到相册' }); },
            fail(err) {
                const msg = (err && err.errMsg) || '';
                if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) wx.showModal({ title: '需要相册权限', content: '请在设置中允许保存到相册后重试', confirmText: '去设置', success(m) { if (m.confirm) wx.openSetting(); } });
                else if (msg.indexOf('cancel') >= 0) { }
                else wx.showModal({ title: '保存失败', content: '开发者工具里相册保存常失败。可长按上方的成品图保存到相册，或截图保存。', showCancel: false });
            },
        });
    },

    /* ---------- 保存（版本） ---------- */
    fmtDate(d) { const p = (n) => (n < 10 ? '0' : '') + n; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); },
    saveWork() {
        if (!this.grid) { wx.showToast({ title: '暂无图纸', icon: 'none' }); return; }
        const { gridW, gridH, paletteId, beadSizeMm, title } = this.data;
        const gridStr = worksStore.encodeGrid(this.grid);
        // 与上一版本的差异（修改 N 格）
        const prev = this.data.versions.length ? this.data.versions[0] : null; // 最新在前
        let diff = 0;
        if (prev && prev.plates && prev.plates[0] && typeof prev.plates[0].grid === 'string') {
            const prevGrid = worksStore.decodeGrid(prev.plates[0].grid);
            const n = Math.max(prevGrid.length, this.grid.length);
            for (let i = 0; i < n; i++) { if (!sameCell(prevGrid[i], this.grid[i])) diff++; }
        } else {
            for (let i = 0; i < this.grid.length; i++) { const c = this.grid[i]; if (c && !c.transparent) diff++; }
        }
        // 同时同步到“我的图纸”画廊（同项目更新覆盖，避免多次保存版本产生重复作品）
        const work = {
            type: 'studio', name: title || ('图纸 ' + this.fmtDate(new Date())),
            paletteId: paletteId, beadSizeMm: beadSizeMm,
            projectId: this.projectId,      // 该作品的历史版本挂在哪个项目下
            plates: [{ name: '图纸', width: gridW, height: gridH, grid: gridStr }],
        };
        const wr = worksStore.WorksStore.upsertByProject(this.projectId, work);

        // 校验1：无任何修改时不重复创建历史版本
        const specSame = prev && prev.gridW === gridW && prev.gridH === gridH && prev.paletteId === paletteId && prev.beadSizeMm === beadSizeMm;
        if (prev && diff === 0 && specSame) {
            this.syncUnloadAlert(false);
            wx.showToast({ title: '图纸无修改，未新增版本', icon: 'none' });
            return;
        }
        // 校验2：每个图纸最多保存 10 个历史版本
        if (this.data.versions.length >= 10) {
            wx.showModal({
                title: '历史版本已达上限',
                content: '每个图纸最多保存 10 个历史版本，请先在「历史」中删除不需要的旧版本后再保存。',
                showCancel: false,
            });
            return;
        }

        const maxVersion = this.data.versions.reduce((max, v) => {
            const match = /^v(\d+)$/.exec(v.name || '');
            return match ? Math.max(max, Number(match[1])) : max;
        }, 0);
        const vname = this.data.versions.length === 0 ? '初始版本' : ('v' + (maxVersion + 1));
        const version = {
            name: vname, timeLabel: this.fmtDate(new Date()),
            timeShort: this.fmtDate(new Date()).split(' ')[1],
            isInit: (vname === '初始版本'),
            gridW: gridW, gridH: gridH, paletteId: paletteId, beadSizeMm: beadSizeMm,
            contentW: this.data.contentW, contentH: this.data.contentH,
            plates: [{ name: '图纸', width: gridW, height: gridH, grid: gridStr }],
            diff: diff,
        };
        const vr = worksStore.VersionStore.create(this.projectId, version);
        if (!vr.error) {
            this.syncUnloadAlert(false);
            this.setData({ versions: this.normVersions(worksStore.VersionStore.list(this.projectId).slice().reverse()), currentVersion: vname });
        }
        if (vr.error && wr.error) wx.showToast({ title: '保存失败', icon: 'none' });
        else if (vr.error) wx.showToast({ title: '作品已保存，版本保存失败', icon: 'none' });
        else if (wr.error) wx.showToast({ title: '版本已保存，作品保存失败', icon: 'none' });
        else wx.showToast({ title: '已存为 ' + vname, icon: 'success' });
    },

    /* ---------- 历史版本面板 ---------- */
    // 版本列表归一化：旧版本没有 timeShort / isInit，这里补上（时间从 timeLabel 取，初始版本按名字判断）
    normVersions(list) {
        return (list || []).map(v => {
            const o = Object.assign({}, v);
            if (!o.timeShort && o.timeLabel) { const parts = String(o.timeLabel).split(' '); o.timeShort = parts[1] || ''; }
            if (o.isInit === undefined) o.isInit = (o.name === '初始版本');
            // 副标在 JS 里拼好：网页是「时间 · 修改 N 格」，初始版本是「初始图纸」
            o.note = o.isInit ? '初始图纸' : ((o.timeShort || '') + ' · 修改 ' + (o.diff || 0) + ' 格');
            return o;
        });
    },
    loadVersions() {
        const list = this.normVersions(worksStore.VersionStore.list(this.projectId).slice().reverse()); // 最新在前
        this.setData({ versions: list, currentVersion: list.length ? list[0].name : null });
    },
    toggleVersionPanel() {
        if (this.data.showVersionPanel) { this.closeVersionPanel(); return; }
        // 先取图案快照（浮层打开时画布要退场，否则原生层会盖住面板）
        this.patternSnapshot((svg) => this.setData({ showVersionPanel: true, overlaySnap: svg || '' }));
    },
    closeVersionPanel() {
        this.setData({ showVersionPanel: false, overlaySnap: '' }, () => this.restoreCanvas());
    },
    // 恢复某历史版本到画布
    selectVersion(e) {
        const id = e.currentTarget.dataset.id;
        const v = worksStore.VersionStore.get(this.projectId, id);
        if (!v || !v.plates || !v.plates[0] || typeof v.plates[0].grid !== 'string') {
            wx.showToast({ title: '版本数据不完整', icon: 'none' }); return;
        }
        const plate = v.plates[0];
        const pal = palette.getPalette(v.paletteId) || { colors: [] };
        const colorMap = {};
        (pal.colors || []).forEach(c => { colorMap[c.code] = c; });
        // 解码并补全 hex/name（支持调色板色号与模板自带 #RRGGBB 色值）
        const decoded = worksStore.decodeGrid(plate.grid).map(c => {
            if (!c || c.transparent) return null; // 与 emptyGrid 一致：空格为 null
            let col = colorMap[c.code];
            if (!col) {
                const hex = /^#[0-9a-fA-F]{6}$/.test(c.code) ? c.code : '#000000';
                const rgb = (palette.hexToRgb && palette.hexToRgb(hex)) || { r: 0, g: 0, b: 0 };
                col = { code: c.code, hex: hex, name: c.code, r: rgb.r, g: rgb.g, b: rgb.b };
            }
            return { code: col.code, hex: col.hex, name: col.name, r: col.r, g: col.g, b: col.b };
        });
        // 网页做法：恢复版本算「一步可撤销的操作」（撤销栈不清空），而不是整张图覆盖
        this.pushUndo();
        this.ironStop();
        this.selection = [];
        this.lassoPath = [];
        this._paintCount = (this._paintCount || 0) + 1;
        this.grid = decoded;
        this.updateSizePreviews();   // 图纸好了 → 尺寸缩略图这时才有内容 ✓
        const idx = this.data.paletteOptions.findIndex(p => p.id === v.paletteId);
        const that = this;
        this.setData({
            gridW: plate.width, gridH: plate.height,
            paletteId: v.paletteId, paletteIndex: idx >= 0 ? idx : 0,
            paletteColors: pal.colors, beadSizeMm: v.beadSizeMm,
            contentW: (v.contentW || plate.width), contentH: (v.contentH || plate.height),
            viewState: 'result', viewTab: 'grid', showVersionPanel: false, overlaySnap: '', currentVersion: v.name,
            ironOn: false, ironPlaying: false, selectionCount: 0,
        }, () => {
            that.remeasure(() => {
                const z = that.computeFitZoom();
                that.setData({ zoom: z, zoomPercent: 100, atFit: true }, () => {
                    that.restoreCanvas();   // 面板刚关，画布节点是重建过的
                    that.computeStats(); that.captureRect();
                    that.updateShowGL();
                });
            });
        });
        wx.showToast({ title: '已恢复 ' + v.name, icon: 'none' });
    },
    deleteVersion(e) {
        const id = e.currentTarget.dataset.id;
        const that = this;
        wx.showModal({
            title: '删除版本', content: '确定删除该历史版本？', success(m) {
                if (!m.confirm) return;
                const result = worksStore.VersionStore.remove(that.projectId, id);
                if (result.error) { wx.showToast({ title: '删除失败', icon: 'none' }); return; }
                const list = that.normVersions(worksStore.VersionStore.list(that.projectId).slice().reverse());
                that.setData({ versions: list, currentVersion: list.length ? list[0].name : null });
            }
        });
    },

    // ===================== AI 生图（辅助拼豆） =====================
    noop() {},

    _localTodayStr() {
        const d = new Date();
        const p = (n) => (n < 10 ? '0' + n : '' + n);
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    },
    _syncLocalQuotaDay() {
        const today = this._localTodayStr();
        if (this._quotaDate && this._quotaDate !== today && this.data.shareToday > 0) {
            this._quotaDate = today;
            this.setData({ shareToday: 0 });
            this.loadQuota();
        }
    },

    // 拉取当前用户的生图额度
    loadQuota() {
        const that = this;
        contentCheck.getCloud().then((cloud) => {
            cloud.callFunction({
                name: 'quota', data: { action: 'get' },
                success(res) {
                    const r = (res && res.result) || {};
                    if (r.error) { console.warn('[quota] loadQuota error:', r); return; }
                    that._quotaDate = that._localTodayStr();
                    that._quotaDate = that._localTodayStr();
                    that.setData({
                        quotaRemaining: r.remaining || 0,
                        quotaTotal: r.total || 0,
                        shareToday: r.shareToday || 0,
                        shareLimit: r.todayLimit || 10,
                    });
                },
                fail(err) { console.warn('[quota] loadQuota fail:', err); },
            });
        }).catch(() => {});
    },

    closeShareQuotaModal() { this.setData({ showShareQuotaModal: false }); },

    // 右上角 / 原生 open-type="share" 按钮转发内容（直接拉起微信分享页）
    onShareAppMessage() {
        const that = this;
        if (this.data.showShareQuotaModal) this.setData({ showShareQuotaModal: false });
        // 仅当当前可用次数为 0 时，分享才发放助力次数；仍有次数时仅做分享，不额外加次数
        if ((this.data.quotaRemaining || 0) <= 0 && this.data.shareToday < this.data.shareLimit) {
            this._pendingShareReward = true;
            clearTimeout(this._shareRewardTimer);
            // 真实手机会在分享返回时触发 onShow 发放；开发者工具若未触发 onHide/onShow，则由兜底定时器发放
            this._shareRewardTimer = setTimeout(() => {
                if (that._pendingShareReward && !that._pageHidden) {
                    that._pendingShareReward = false;
                    that.addShareQuota();
                }
            }, 1200);
        }
        return {
            title: '云端一键照片转拼豆图纸，还能 3D 预览和模拟烫豆！',
            path: '/pages/index/index',
            imageUrl: '/assets/brand/share-cover.jpg',
        };
    },
    onShareTimeline() {
        return {
            title: '拼豆图纸设计 · 自动照片转图 / 3D 预览 / 模拟烫豆',
            imageUrl: '/assets/brand/share-cover.jpg',
        };
    },

    // 点击「分享得次数」：当前次数为 0 且未达上限时，分享成功 +1；仍有次数时仅分享
    shareForQuota() {
        const that = this;
        this._syncLocalQuotaDay();
        const needQuota = (this.data.quotaRemaining || 0) <= 0;
        if (needQuota && this.data.shareToday >= this.data.shareLimit) {
            wx.showToast({ title: '今日次数已达上限，明日再来', icon: 'none' });
            return;
        }
        const shareObj = {
            title: '我用拼豆做了超可爱的图纸，来一起玩拼豆吧！',
            path: '/pages/index/index',
            success: () => { if (needQuota) that.addShareQuota(); },
            fail: () => {},
        };
        try {
            wx.shareAppMessage(shareObj);
        } catch (e) {
            // 极少数基础库不支持主动调起时，提示用右上角转发（此时拿不到 success，仅转发）
            wx.showToast({ title: '请点右上角「···」转发', icon: 'none' });
        }
    },

    // 分享成功后 +1 次（调云函数 quota addByShare）
    addShareQuota() {
        const that = this;
        contentCheck.getCloud().then((cloud) => {
            cloud.callFunction({
                name: 'quota', data: { action: 'addByShare' },
                success(res) {
                    const r = (res && res.result) || {};
                    if (r.limited) { wx.showToast({ title: '今日次数已达上限，明日再来', icon: 'none' }); that.loadQuota(); return; }
                    if (r.error || !r.ok) {
                        console.warn('[quota] addByShare failed:', res);
                        wx.showToast({ title: r.msg || '次数发放失败，请确认已部署 quota 云函数', icon: 'none' });
                        return;
                    }
                    that._quotaDate = that._localTodayStr();
                    that.setData({
                        quotaRemaining: r.remaining || 0,
                        quotaTotal: r.total || 0,
                        shareToday: r.shareToday || 0,
                        shareLimit: r.todayLimit || that.data.shareLimit,
                    });
                    wx.showToast({ title: '生图次数 +1', icon: 'success' });
                },
                fail(err) {
                    console.warn('[quota] addByShare fail:', err);
                    wx.showToast({ title: '分享记录同步失败，请稍后重试', icon: 'none', duration: 2200 });
                },
            });
        }).catch(() => {
            wx.showToast({ title: '云环境初始化失败', icon: 'none' });
        });
    },

    openAiPanel() {
        this.loadQuota();
        const updates = { aiPanelOpen: true, aiView: 'form', aiMode: 'image' };
        if (!this.data.aiPrompt || this.data.aiPrompt === AI_DEFAULT_TEXT_PROMPT) {
            updates.aiPrompt = AI_DEFAULT_IMAGE_PROMPT;
        }
        const openWithSnap = (svg) => {
            updates.overlaySnap = svg || '';
            this.setData(updates, () => {
                if (!this.data.aiRefTempURL && this.data.srcImage) {
                    this.uploadAiRefPath(this.data.srcImage, true);
                }
            });
        };
        if (this.data.viewState === 'result' || this.data.srcImage) {
            this.patternSnapshot(openWithSnap);
        } else {
            openWithSnap('');
        }
    },
    closeAiPanel() {
        try { wx.pageScrollTo({ scrollTop: 0, duration: 0 }); } catch (e) {}
        this.setData({ aiPanelOpen: false, overlaySnap: '' }, () => {
            if (this.data.viewState === 'result' || this.data.srcImage) {
                wx.nextTick(() => setTimeout(() => this.remeasure(() => this.restoreCanvas()), 60));
            }
        });
    },

    setAiMode(e) {
        const m = e.currentTarget.dataset.m;
        const updates = { aiMode: m };
        const cur = (this.data.aiPrompt || '').trim();
        if (!cur || cur === AI_DEFAULT_TEXT_PROMPT || cur === AI_DEFAULT_IMAGE_PROMPT) {
            updates.aiPrompt = m === 'image' ? AI_DEFAULT_IMAGE_PROMPT : AI_DEFAULT_TEXT_PROMPT;
        }
        this.setData(updates, () => {
            if (m === 'image' && !this.data.aiRefTempURL && this.data.srcImage) {
                this.uploadAiRefPath(this.data.srcImage, true);
            }
        });
    },
    setAiSize(e) { this.setData({ aiSize: e.currentTarget.dataset.v }); },
    setAiView(e) { this.setData({ aiView: e.currentTarget.dataset.v }); },
    clearAiRef() { this.setData({ aiRefImage: '', aiRefFileID: '', aiRefTempURL: '' }); },
    selectAiStyle(e) { this.setData({ aiStyleId: e.currentTarget.dataset.id }); },
    useAiImageInspiration(e) {
        const id = e.currentTarget.dataset.id;
        const item = (this.data.aiImageInspirations || []).find((it) => it.id === id);
        if (!item) return;
        this.setData({ aiInspireId: item.id, aiPrompt: item.prompt });
    },
    useAiQuickSubject(e) {
        const sub = e.currentTarget.dataset.sub;
        if (!sub) return;
        this.setData({
            aiMode: 'text',
            aiPrompt: sub + '，正面居中，表情可爱，配色鲜明',
        });
    },
    resetAiPrompt() {
        const def = this.data.aiMode === 'image' ? AI_DEFAULT_IMAGE_PROMPT : AI_DEFAULT_TEXT_PROMPT;
        this.setData({ aiPrompt: def });
    },
    onAiPromptInput(e) { this.setData({ aiPrompt: e.detail.value }); },

    // 上传参考图到云存储并获取临时 URL（支持本地选图或直接复用当前画布原图）
    uploadAiRefPath(localPath, skipCheck) {
        if (!localPath) return;
        const that = this;
        const failUpload = (msg) => {
            if (that._pageUnloaded) return;
            that.setData({ aiUploadingRef: false, aiRefImage: '', aiRefFileID: '', aiRefTempURL: '' });
            wx.showToast({ title: msg || '参考图上传失败，请重试', icon: 'none' });
        };
        const doUpload = () => {
            that.setData({ aiUploadingRef: true, aiRefImage: localPath, aiRefFileID: '', aiRefTempURL: '' });
            const rawExt = (localPath.split('.').pop() || '').toLowerCase();
            const ext = /^[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : 'jpg';
            contentCheck.getCloud().then((cloud) => {
                cloud.uploadFile({
                    cloudPath: 'ai-ref/' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.' + ext,
                    filePath: localPath,
                    success(up) {
                        cloud.getTempFileURL({
                            fileList: [up.fileID],
                            success(t) {
                                if (that._pageUnloaded) return;
                                const url = (t.fileList && t.fileList[0]) ? t.fileList[0].tempFileURL : '';
                                if (!url) { failUpload('获取参考图地址失败，请重试'); return; }
                                that.setData({
                                    aiUploadingRef: false,
                                    aiRefImage: localPath,
                                    aiRefFileID: up.fileID,
                                    aiRefTempURL: url,
                                });
                            },
                            fail() { failUpload('参考图处理失败，请重试'); },
                        });
                    },
                    fail() { failUpload('参考图上传失败，请检查网络'); },
                });
            }).catch(() => failUpload('云环境初始化失败'));
        };
        if (skipCheck) {
            doUpload();
            return;
        }
        wx.showLoading({ title: '安全检测中' });
        contentCheck.checkImage(localPath).then((r) => {
            wx.hideLoading();
            if (!r || !r.pass) {
                console.warn('[contentCheck] blocked:', r);
                let title = '图片检测失败', content = '图片安全检测暂时不可用，请检查网络或稍后重试';
                if (r && r.reason === 'violation') { title = '图片不合规'; content = '当前图片未通过安全检测，请更换一张图片再试'; }
                else if (r && r.reason === 'oversize') { title = '图片过大'; content = '请选择不超过 1MB 的图片后再试'; }
                wx.showModal({ title: title, content: content, showCancel: false });
                return;
            }
            doUpload();
        }).catch(() => {
            wx.hideLoading();
            wx.showToast({ title: '图片安全检测异常，请重试', icon: 'none' });
        });
    },

    aiUseCurrentSrc() {
        const p = this.data.origSrcImage || this.data.srcImage;
        if (!p) {
            wx.showToast({ title: '当前画布还没有原图', icon: 'none' });
            return;
        }
        this.uploadAiRefPath(p, true);
    },

    // 图生图：选参考图 -> 内容安全 -> 上传云存储 -> 取临时 URL
    aiChooseRef() {
        const that = this;
        const fallbackChooseImage = () => {
            if (typeof wx.chooseImage !== 'function') {
                wx.showToast({ title: '当前版本不支持选图', icon: 'none' });
                return;
            }
            wx.chooseImage({
                count: 1,
                sizeType: ['compressed'],
                sourceType: ['album', 'camera'],
                success(res) {
                    const p = res && res.tempFilePaths && res.tempFilePaths[0];
                    if (p) that.uploadAiRefPath(p, false);
                },
                fail(err) {
                    const msg = (err && err.errMsg) || '';
                    if (msg.indexOf('cancel') >= 0) return;
                    wx.showToast({ title: '选择照片失败，请检查相册/相机权限', icon: 'none' });
                },
            });
        };
        if (typeof wx.chooseMedia !== 'function') {
            fallbackChooseImage();
            return;
        }
        wx.chooseMedia({
            count: 1, mediaType: ['image'], sourceType: ['album', 'camera'], sizeType: ['compressed'],
            success(res) {
                const file = res && res.tempFiles && res.tempFiles[0];
                if (!file || !file.tempFilePath) {
                    wx.showToast({ title: '未获取到图片，请重试', icon: 'none' });
                    return;
                }
                that.uploadAiRefPath(file.tempFilePath, false);
            },
            fail(err) {
                const msg = (err && err.errMsg) || '';
                if (msg.indexOf('cancel') >= 0) return;
                console.warn('[aiChooseRef] chooseMedia fail:', err);
                fallbackChooseImage();
            },
        });
    },

    _startAiTimer() {
        this._stopAiTimer();
        const startAt = Date.now();
        this._aiTimer = setInterval(() => {
            if (this._pageUnloaded || !this.data.aiLoading) { this._stopAiTimer(); return; }
            const s = Math.max(1, Math.floor((Date.now() - startAt) / 1000));
            const stage = s < 5 ? '正在解析照片特征…' : (s < 13 ? '云端正在计算拼豆底图…' : '正在精修边缘与色彩…');
            const pct = Math.min(92, Math.max(8, Math.round(92 * (1 - Math.exp(-s / 14)))));
            this.setData({ aiElapsed: s, aiStageText: stage, aiProgress: pct });
        }, 1000);
    },
    _stopAiTimer() {
        if (this._aiTimer) { clearInterval(this._aiTimer); this._aiTimer = null; }
    },
    openAiResultPreview() {
        if (!this.data.aiResult) { this.openAiPanel(); return; }
        this.patternSnapshot((svg) => {
            this.setData({ aiPanelOpen: true, aiView: 'result', aiReadyNotice: false, overlaySnap: svg || '' });
        });
    },

    // 调用生图云函数（云函数内已原子扣减额度）
    aiGenerate() {
        const that = this;
        if (this.data.aiLoading) return;
        if (this.data.aiUploadingRef) {
            wx.showToast({ title: '参考图上传中，请稍候', icon: 'none' });
            return;
        }
        this._syncLocalQuotaDay();
        if (this.data.quotaRemaining <= 0) {
            if (this.data.shareToday >= this.data.shareLimit) {
                wx.showToast({ title: '今日次数已达上限，明日再来', icon: 'none' });
            } else {
                this.setData({ showShareQuotaModal: true });
            }
            return;
        }
        const rawPrompt = (this.data.aiPrompt || '').trim();
        if (!rawPrompt) { wx.showToast({ title: '请输入主体或细节描述', icon: 'none' }); return; }
        if (this.data.aiMode === 'image' && !this.data.aiRefTempURL) {
            wx.showToast({ title: '请先选择参考图', icon: 'none' }); return;
        }
        // 系统基准提示词 + 所选拼豆画风由内置约束锁定，用户提示词只负责主体与细节调整
        const styleObj = (this.data.aiStyles || []).find((s) => s.id === this.data.aiStyleId);
        const stylePrompt = (styleObj && styleObj.prompt) ? styleObj.prompt : '';
        this.setData({ aiLoading: true, aiElapsed: 0, aiStageText: '正在提交生成请求…', aiProgress: 8, aiReadyNotice: false });
        this._startAiTimer();
        wx.showToast({ title: '已提交后台生成，可收起先看图纸', icon: 'none', duration: 1600 });
        contentCheck.getCloud().then((cloud) => {
            cloud.callFunction({
                name: 'generateImage',
                data: {
                    mode: this.data.aiMode,
                    prompt: rawPrompt,
                    stylePrompt: stylePrompt,
                    systemPrompt: AI_SYSTEM_PROMPT,
                    size: this.data.aiSize,
                    imageUrl: this.data.aiMode === 'image' ? this.data.aiRefTempURL : undefined,
                },
                success(res) {
                    if (that._pageUnloaded) return;
                    that._stopAiTimer();
                    const r = (res && res.result) || {};
                    if (r.error) {
                        console.warn('[aiGenerate] error:', r);
                        that.setData({ aiLoading: false, aiProgress: 0, aiStageText: '' });
                        if (r.error === 'NO_QUOTA') {
                            if (that.data.quotaRemaining > 0) {
                                wx.showModal({
                                    title: '额度同步中',
                                    content: '生图次数状态有更新，已为你刷新最新剩余次数，请稍后重试',
                                    showCancel: false,
                                });
                            } else {
                                that.setData({ showShareQuotaModal: true });
                            }
                        } else {
                            wx.showModal({ title: '生成未完成', content: r.msg || '图片生成未能完成，请稍后重试', showCancel: false });
                        }
                        that.loadQuota();
                        return;
                    }
                    that.setData({ aiStageText: '正在优化预览图…', aiProgress: 94 });
                    that._stripBottomRightWatermark(r, (cleanRes) => {
                        if (that._pageUnloaded) return;
                        that.setData({
                            aiLoading: false,
                            aiProgress: 100,
                            aiStageText: '',
                            aiView: 'result',
                            aiReadyNotice: !that.data.aiPanelOpen,
                            aiResult: cleanRes,
                        }, () => {
                            that.loadQuota();
                            if (!that.data.aiPanelOpen) {
                                wx.showToast({ title: '云端底图已生成，点击上方提示预览', icon: 'none', duration: 2200 });
                            }
                        });
                    });
                },
                fail(err) {
                    if (that._pageUnloaded) return;
                    that._stopAiTimer();
                    console.warn('[aiGenerate] fail:', err);
                    that.setData({ aiLoading: false, aiProgress: 0, aiStageText: '' });
                    that.loadQuota();
                    const msg = (err && (err.errMsg || err.message)) || '';
                    const isTimeout = msg.indexOf('timeout') >= 0 || msg.indexOf('-504003') >= 0 || msg.indexOf('TIME_OUT') >= 0;
                    wx.showModal({
                        title: isTimeout ? '生成超时了' : '生成未完成',
                        content: isTimeout ? '自动渲染耗时较长，请稍后重试' : '网络开小差了，请检查网络后重试',
                        showCancel: false,
                    });
                },
            });
        }).catch(() => {
            if (that._pageUnloaded) return;
            that._stopAiTimer();
            that.setData({ aiLoading: false, aiProgress: 0, aiStageText: '' });
            wx.showToast({ title: '云环境初始化失败', icon: 'none' });
        });
    },

    // 前端自动去除云端返回图片右下角的「AI生成」水印，返回干净的本地预览图
    _stripBottomRightWatermark(r, cb) {
        const that = this;
        const fallback = () => cb({ url: r.url, rawUrl: r.url, fileID: r.fileID, width: r.width, height: r.height });
        const processLocal = (localPath) => {
            if (!localPath || that._pageUnloaded) { fallback(); return; }
            wx.createSelectorQuery().select('#sampleCanvas').fields({ node: true }).exec((res) => {
                if (that._pageUnloaded || !res || !res[0] || !res[0].node) { fallback(); return; }
                const canvas = res[0].node;
                const ctx = canvas.getContext('2d');
                const img = canvas.createImage();
                img.onload = () => {
                    try {
                        const w = img.width || r.width || 1024;
                        const h = img.height || r.height || 1024;
                        canvas.width = w;
                        canvas.height = h;
                        ctx.clearRect(0, 0, w, h);
                        ctx.drawImage(img, 0, 0, w, h);

                        // 右下角「AI生成」水印典型区域：右侧 22% × 底部 8%
                        const rw = Math.max(40, Math.ceil(w * 0.22));
                        const rh = Math.max(24, Math.ceil(h * 0.08));
                        const rx = Math.max(0, w - rw);
                        const ry = Math.max(0, h - rh);

                        // 采样紧邻水印框上方与左侧的干净背景像素
                        const topY = Math.max(0, ry - 4);
                        const leftX = Math.max(0, rx - 4);
                        const topData = ctx.getImageData(rx, topY, rw, 1).data;
                        const leftData = ctx.getImageData(leftX, ry, 1, rh).data;
                        let sumR = 0, sumG = 0, sumB = 0, cnt = 0;
                        let minL = 255, maxL = 0;
                        const samplePx = (d, idx) => {
                            const pr = d[idx], pg = d[idx + 1], pb = d[idx + 2];
                            const lum = (pr + pg + pb) / 3;
                            if (lum < minL) minL = lum;
                            if (lum > maxL) maxL = lum;
                            sumR += pr; sumG += pg; sumB += pb; cnt++;
                        };
                        for (let i = 0; i < rw; i += 4) samplePx(topData, i * 4);
                        for (let j = 0; j < rh; j += 3) samplePx(leftData, j * 4);

                        const avgR = Math.round(sumR / Math.max(1, cnt));
                        const avgG = Math.round(sumG / Math.max(1, cnt));
                        const avgB = Math.round(sumB / Math.max(1, cnt));
                        const spread = maxL - minL;

                        if (spread <= 36 || (avgR >= 230 && avgG >= 230 && avgB >= 230)) {
                            ctx.fillStyle = (avgR >= 242 && avgG >= 242 && avgB >= 242)
                                ? '#FFFFFF'
                                : ('rgb(' + avgR + ',' + avgG + ',' + avgB + ')');
                            ctx.fillRect(rx, ry, rw, rh);
                        } else {
                            // 若角落恰好有渐变或色块，使用紧邻上方干净条带向下延展覆盖
                            const stripH = Math.min(6, ry);
                            if (stripH > 0) {
                                ctx.drawImage(canvas, rx, ry - stripH, rw, stripH, rx, ry, rw, rh);
                            }
                        }

                        wx.canvasToTempFilePath({
                            canvas,
                            fileType: 'png',
                            quality: 1,
                            success(out) {
                                canvas.width = 1; canvas.height = 1;
                                const cleanPath = out && out.tempFilePath;
                                if (cleanPath) {
                                    cb({ url: cleanPath, cleanPath: cleanPath, rawUrl: r.url, fileID: r.fileID, width: w, height: h });
                                } else {
                                    fallback();
                                }
                            },
                            fail() { canvas.width = 1; canvas.height = 1; fallback(); },
                        });
                    } catch (e) {
                        try { canvas.width = 1; canvas.height = 1; } catch (_) {}
                        fallback();
                    }
                };
                img.onerror = fallback;
                img.src = localPath;
            });
        };

        if (r.fileID) {
            contentCheck.getCloud().then((cloud) => {
                cloud.downloadFile({
                    fileID: r.fileID,
                    success(d) { processLocal(d.tempFilePath); },
                    fail() {
                        if (r.url) wx.downloadFile({ url: r.url, success(d2) { processLocal(d2.tempFilePath); }, fail: fallback });
                        else fallback();
                    },
                });
            }).catch(fallback);
        } else if (r.url) {
            wx.downloadFile({ url: r.url, success(d) { processLocal(d.tempFilePath); }, fail: fallback });
        } else {
            fallback();
        }
    },

    // 把生成结果图设为新的图生图参考图
    aiUseAsRef() {
        const r = this.data.aiResult;
        if (!r || (!r.fileID && !r.url)) { wx.showToast({ title: '请先生成图片', icon: 'none' }); return; }
        const that = this;
        const applyRef = (url) => {
            const updates = { aiView: 'form', aiMode: 'image', aiRefImage: r.url || url, aiRefFileID: r.fileID || '', aiRefTempURL: url };
            if ((this.data.aiPrompt || '').trim() === AI_DEFAULT_TEXT_PROMPT) {
                updates.aiPrompt = AI_DEFAULT_IMAGE_PROMPT;
            }
            that.setData(updates);
            wx.showToast({ title: '已设为参考图，可继续微调', icon: 'none' });
        };
        if (r.fileID) {
            contentCheck.getCloud().then((cloud) => {
                cloud.getTempFileURL({
                    fileList: [r.fileID],
                    success(t) {
                        const url = (t.fileList && t.fileList[0]) ? t.fileList[0].tempFileURL : r.url;
                        applyRef(url);
                    },
                    fail() { applyRef(r.url); },
                });
            }).catch(() => applyRef(r.url));
        } else {
            applyRef(r.url);
        }
    },

    // 一键转拼豆图纸：图生图时原图保留用户上传图、转换图展示 AI 处理图，再基于 AI 图生成拼豆图纸
    aiToBeads() {
        const r = this.data.aiResult;
        if (!r || (!r.fileID && !r.url)) { wx.showToast({ title: '请先生成图片', icon: 'none' }); return; }
        const that = this;
        const origPath = (this.data.aiMode === 'image' && this.data.aiRefImage) ? this.data.aiRefImage : '';
        wx.showLoading({ title: '转为拼豆图纸中' });
        const onDownloaded = (path) => {
            if (that._pageUnloaded) { wx.hideLoading(); return; }
            that.newProject();
            that.origSrcImg = null;
            that.setData({ mode: 'image', srcImage: path, origSrcImage: origPath, aiGenerated: true, viewState: 'ready' }, () => {
                wx.createSelectorQuery().select('#sampleCanvas').fields({ node: true }).exec((res) => {
                    if (that._pageUnloaded) { wx.hideLoading(); return; }
                    if (!res || !res[0] || !res[0].node) {
                        wx.hideLoading(); wx.showToast({ title: '画布初始化失败', icon: 'none' }); return;
                    }
                    const canvas = res[0].node;
                    if (origPath) {
                        const origImg = canvas.createImage();
                        origImg.onload = function () {
                            if (that._pageUnloaded) return;
                            that.origSrcImg = origImg;
                            if (that.data.viewTab === 'source' || that.data.viewTab === 'pixel') that.drawAll();
                        };
                        origImg.src = origPath;
                    }
                    const img = canvas.createImage();
                    img.onload = function () {
                        if (that._pageUnloaded) { wx.hideLoading(); return; }
                        that.srcImg = img; that.srcImgW = img.width; that.srcImgH = img.height;
                        that.generate(() => {
                            that.setData({ aiPanelOpen: false, aiReadyNotice: false, overlaySnap: '', dockStage: 'edit', canvasFullscreen: false }, () => {
                                try { wx.pageScrollTo({ scrollTop: 0, duration: 0 }); } catch (e) {}
                                wx.nextTick(() => setTimeout(() => that.remeasure(() => {
                                    const z = that.computeFitZoom(true);
                                    that.setData({ zoom: z }, () => that.restoreCanvas());
                                }), 60));
                                wx.hideLoading();
                                wx.showToast({ title: '已生成拼豆图纸', icon: 'success' });
                            });
                        });
                    };
                    img.onerror = function () { wx.hideLoading(); wx.showToast({ title: '图片加载失败', icon: 'none' }); };
                    img.src = path;
                });
            });
        };
        if (r.cleanPath) {
            onDownloaded(r.cleanPath);
        } else if (r.fileID) {
            contentCheck.getCloud().then((cloud) => {
                cloud.downloadFile({
                    fileID: r.fileID,
                    success(d) { onDownloaded(d.tempFilePath); },
                    fail() { wx.hideLoading(); wx.showToast({ title: '下载图片失败', icon: 'none' }); },
                });
            }).catch(() => { wx.hideLoading(); wx.showToast({ title: '云环境初始化失败', icon: 'none' }); });
        } else {
            wx.downloadFile({
                url: r.url,
                success(d) { onDownloaded(d.tempFilePath); },
                fail() { wx.hideLoading(); wx.showToast({ title: '下载图片失败', icon: 'none' }); },
            });
        }
    },
});
