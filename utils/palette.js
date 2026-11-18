// 拼豆色卡数据：统一从网页样例（坐姿橘猫·交互拼豆图纸）DEMO_DATA.palettes 全量移植
// 25 个色板，分 4 组：MARD / 国产 / 海外 / Artkal（色卡明细见 utils/palette-data.js）
// 旧版内联 artkal/hama/perler 已废弃，由 web 同款 ARTKAL_S / HAMA / PERLER 替代；
// getPalette 保留 legacy 别名映射，旧作品 paletteId='artkal' 等仍可正常还原。
const DATA = require('./palette-data.js');

// 旧作品默认值兼容：artkal/hama/perler → web 同款色板
const LEGACY = { artkal: 'ARTKAL_S', hama: 'HAMA', perler: 'PERLER' };
const FIRST_ID = DATA.PALETTE_LIST.length ? DATA.PALETTE_LIST[0].id : null;

function hexToRgb(hex) {
    hex = (hex || '').replace('#', '');
    if (hex.length !== 6) return { r: 0, g: 0, b: 0 };
    return {
        r: parseInt(hex.substr(0, 2), 16),
        g: parseInt(hex.substr(2, 2), 16),
        b: parseInt(hex.substr(4, 2), 16),
    };
}

// 运行时给色板色补齐 r/g/b。palette-data.js 为瘦身已去掉 r/g/b 字段（省约 87KB），
// 这里按需从 hex 一次性推导并缓存（_rgbReady），保证 studio/draw 各处 c.r/c.g/c.b 访问不受影响。
function ensureRgb(pal) {
    if (!pal || pal._rgbReady || !pal.colors) return pal;
    for (const c of pal.colors) {
        if (c && c.hex && c.r === undefined) {
            const rgb = hexToRgb(c.hex);
            c.r = rgb.r; c.g = rgb.g; c.b = rgb.b;
        }
    }
    pal._rgbReady = true;
    return pal;
}

module.exports = {
    PALETTES: DATA.PALETTES,
    PALETTE_LIST: DATA.PALETTE_LIST,
    PALETTE_GROUPS: DATA.PALETTE_GROUPS,
    getPalette: function (id) {
        if (DATA.PALETTES[id]) return ensureRgb(DATA.PALETTES[id]);
        if (id && LEGACY[id]) return DATA.PALETTES[LEGACY[id]] ? ensureRgb(DATA.PALETTES[LEGACY[id]]) : null;
        // 兜底：返回首个色板，避免旧作品 / 未知 id 触发 null 崩溃
        return FIRST_ID ? ensureRgb(DATA.PALETTES[FIRST_ID]) : null;
    },
    hexToRgb: hexToRgb,
};
