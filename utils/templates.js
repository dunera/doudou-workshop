// 内置拼豆模板库（纯本地）
// 图案以像素矩阵表达：每行字符串，'1' = 有豆（对应 colors 映射的色值），'0'/'.' = 透明
// decodeTemplate 把像素矩阵转成 {width,height,grid:[{code,hex,name}|null]}，可直接喂给画布/导出/存档

// 新版像素模板库（动物 / 可爱 / 水果 / 潮玩 / 生活元素，约 100 张，自动生成 + 手绘）
var ART = require('./templates-art.js').ART;
var EXTRA = require('./templates-extra.js').EXTRA_TEMPLATES;
var IP = require('./templates-ip.js').IP_TEMPLATES;

// 组装模板列表：新手绘模板库（动物/可爱/水果/潮玩/生活元素）+ 扩展精选模板 + 潮玩/游戏 IP 模板
function buildTemplates() {
    var list = [];
    ART.forEach(function (t) { list.push(t); });
    EXTRA.forEach(function (t) { list.push(t); });
    IP.forEach(function (t) { list.push(t); });
    return list;
}

var TEMPLATES = buildTemplates();

var CATEGORIES = [
    { id: 'cute', name: '可爱' },
    { id: 'animal', name: '动物' },
    { id: 'fruit', name: '水果' },
    { id: 'trend', name: '潮玩' },
    { id: 'game', name: '游戏' },
    { id: 'scene', name: '生活' },
];

// 解码为画布可用网格：filled -> {code,hex,name}，empty -> null
function decodeTemplate(t) {
    var colors = t.colors || {};
    var grid = new Array(t.width * t.height);
    for (var y = 0; y < t.height; y++) {
        var row = t.pixels[y] || '';
        for (var x = 0; x < t.width; x++) {
            var ch = row[x] || '0';
            if (ch === '0' || ch === '.') {
                grid[y * t.width + x] = null;
            } else {
                var hex = colors[ch] || '#1f2329';
                grid[y * t.width + x] = { code: hex, hex: hex, name: hex };
            }
        }
    }
    return { width: t.width, height: t.height, grid: grid };
}

// 模板缩略图：像素矩阵 → SVG data URI（小程序 <image> 可直接显示）
// 注意：encodeURIComponent 不转义单引号，url(...) 里再补 %27 免得破坏 CSS
function previewSvg(t) {
    var parts = [];
    for (var y = 0; y < t.height; y++) {
        for (var x = 0; x < t.width; x++) {
            var ch = t.pixels[y][x];
            if (ch === '.') continue;
            var hex = t.colors[ch];
            if (!hex) continue;
            parts.push('<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + hex + '"/>');
        }
    }
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + t.width + ' ' + t.height +
        '" shape-rendering="crispEdges">' + parts.join('') + '</svg>';
    return 'data:image/svg+xml,' + encodeURIComponent(svg).replace(/'/g, '%27');
}

function getTemplate(id) {
    for (var i = 0; i < TEMPLATES.length; i++) {
        if (TEMPLATES[i].id === id) return TEMPLATES[i];
    }
    return null;
}

function getByCategory(catId) {
    if (!catId) return TEMPLATES;
    return TEMPLATES.filter(function (t) { return t.category === catId; });
}

module.exports = {
    TEMPLATES: TEMPLATES,
    CATEGORIES: CATEGORIES,
    decodeTemplate: decodeTemplate,
    previewSvg: previewSvg,
    getTemplate: getTemplate,
    getByCategory: getByCategory,
};
