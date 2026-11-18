// 拼豆图纸设计 · 手绘画布（支持多分片立体拆分 + 完整绘图工具）
const palette = require('../../utils/palette.js');
const worksStore = require('../../utils/works-store.js');
const templates = require('../../utils/templates.js');

const DRAW_CELL = 18;   // 绘制每格像素
const EXPORT_CELL = 28; // 导出每格像素
const RULER = 18;       // 顶部/左侧刻度框内边距（内部像素）

const SIZE_PRESETS = [
    { label: '15×15', w: 15, h: 15 },
    { label: '20×20', w: 20, h: 20 },
    { label: '29×29', w: 29, h: 29 },
    { label: '40×40', w: 40, h: 40 },
    { label: '48×48', w: 48, h: 48 },
    { label: '58×58', w: 58, h: 58 },
];

const TOOL_LABELS = {
    pen: '画笔', eraser: '橡皮', eyedropper: '取色', fill: '填充',
    'erase-color': '消除', replace: '换色', move: '移动', line: '直线',
    rect: '矩形', text: '文字',
};

const TOOL_HINTS = {
    pen: '点按/拖动填色',
    eraser: '点按/拖动擦除',
    eyedropper: '点击取格子颜色',
    fill: '点击填充相连同色区域',
    'erase-color': '点击消除整片同色',
    replace: '点击把该色换成当前色',
    move: '拖动整体平移图案',
    line: '点起点再点终点连线',
    rect: '点对角两点画矩形',
    text: '选好字后点格子落字',
};

const DRAW_TOOLS = [
    { id: 'pen', name: '画笔' },
    { id: 'eraser', name: '橡皮' },
    { id: 'eyedropper', name: '取色' },
    { id: 'fill', name: '填充' },
    { id: 'erase-color', name: '消除' },
    { id: 'replace', name: '换色' },
    { id: 'move', name: '移动' },
    { id: 'line', name: '直线' },
    { id: 'rect', name: '矩形' },
    { id: 'text', name: '文字' },
];

// 右侧竖排工具栏（图标 + 名称，选中高亮）
const V_TOOLS = [
    { id: 'pan', name: '拖动', icon: '✋', type: 'action' },
    { id: 'pen', name: '画笔', icon: '✏️', type: 'tool' },
    { id: 'eyedropper', name: '取色', icon: '🎯', type: 'tool' },
    { id: 'eraser', name: '橡皮', icon: '🧽', type: 'tool' },
    { id: 'fill', name: '填充', icon: '🪣', type: 'tool' },
    { id: 'erase-color', name: '消除', icon: '❌', type: 'tool' },
    { id: 'replace', name: '换色', icon: '🔄', type: 'tool' },
    { id: 'move', name: '移动', icon: '↔', type: 'tool' },
    { id: 'shape', name: '形状', icon: '▱', type: 'tool' },
    { id: 'text', name: '文字', icon: '🔤', type: 'tool' },
    { id: 'sep', name: '', icon: '', type: 'sep' },
    { id: 'undo', name: '撤销', icon: '↩', type: 'action' },
    { id: 'redo', name: '重做', icon: '↪', type: 'action' },
    { id: 'ruler', name: '标尺', icon: '📏', type: 'action' },
    { id: 'mirror', name: '镜像', icon: '⇄', type: 'action' },
    { id: 'clear', name: '清空', icon: '🗑', type: 'action' },
];

function emptyGrid(w, h) {
    const g = new Array(w * h);
    for (let i = 0; i < g.length; i++) g[i] = null;
    return g;
}
function deepCopyGrid(g) {
    const n = new Array(g.length);
    for (let i = 0; i < g.length; i++) {
        const c = g[i];
        n[i] = c ? { code: c.code, hex: c.hex, name: c.name, transparent: !!c.transparent } : null;
    }
    return n;
}
// 两个格子是否“同色”（都空 / 同 code）
function sameCell(a, b) {
    if (!a && !b) return true;
    if (!a || !b) return false;
    if (a.transparent && b.transparent) return true;
    if (a.transparent || b.transparent) return false;
    return a.code === b.code;
}

Page({
    data: {
        sizePresets: SIZE_PRESETS,
        drawTools: DRAW_TOOLS,
        vTools: V_TOOLS,
        showShapeMenu: false,
        gridW: 29,
        gridH: 29,
        paletteOptions: palette.PALETTE_LIST,
        paletteIndex: 0,
        paletteId: 'MARD221',
        paletteColors: palette.getPalette('MARD221').colors,
        beadSizeMm: 5,
        plates: [],
        plateTabs: [],
        currentPlate: 0,
        currentColor: { code: 'A1', hex: '#FAF4C8', name: '奶油米黄' },
        tool: 'pen',
        toolLabel: '画笔',
        toolHint: TOOL_HINTS.pen,
        panMode: false,
        // 视图
        zoom: 1,
        zoomPercent: 100,
        brushSize: 1,
        showRuler: true,
        rulerStep: 5,
        fullscreen: false,
        toolbarCollapsed: false,
        // 文字工具
        glyph: 'A',
        glyphLetters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
        glyphNumbers: '0123456789'.split(''),
        // 画布尺寸（内部像素 / 显示像素）
        canvasPx: 0,
        canvasPxH: 0,
        displayW: 0,
        displayH: 0,
        canvasWrapH: 0,
        panX: 0,
        panY: 0,
        stats: { counts: [], totalCount: 0, colorCount: 0 },
        islandCount: 0,
    },

    onLoad(query) {
        this.history = [];
        this.redoStack = [];
        this.cr = null;
        this.lineStart = null;
        this.wrapW = 0;
        this.wrapH = 0;
        try { this.winH = (wx.getSystemInfoSync && wx.getSystemInfoSync().windowHeight) || 700; } catch (e) { this.winH = 700; }
        // 从模板广场载入模板作为初始画布
        if (query && query.template) {
            const t = templates.getTemplate(query.template);
            if (t) {
                const dec = templates.decodeTemplate(t);
                const plate = { name: t.name, width: dec.width, height: dec.height, grid: dec.grid };
                this.setData({
                    gridW: dec.width,
                    gridH: dec.height,
                    plates: [plate],
                    plateTabs: [t.name],
                    currentPlate: 0,
                    paletteId: 'MARD221',
                    paletteColors: palette.getPalette('MARD221').colors,
                }, () => {
                    this.applyCanvasSize();
                    this.drawAll();
                    this.computeStats();
                });
                return;
            }
        }
        const plates = [{ name: '片1', width: 29, height: 29, grid: emptyGrid(29, 29) }];
        this.setData({
            plates: plates,
            plateTabs: ['片1'],
        });
        this.computeStats();
    },

    onReady() {
        this.initCanvas();
    },

    // 页面滚动后重新记录画布位置，保证触摸坐标换算准确
    onPageScroll() {
        this.captureRect();
    },

    initCanvas() {
        const that = this;
        wx.createSelectorQuery()
            .select('#drawCanvas')
            .fields({ node: true })
            .exec((res) => {
                if (!res || !res[0] || !res[0].node) return;
                that.canvas = res[0].node;
                that.ctx = that.canvas.getContext('2d');
                // 先量出画布容器尺寸，再按“自适应屏宽”计算默认缩放
                that.measureWrap(() => {
                    const z = that.computeFitZoom();
                    that.setData({ zoom: z, zoomPercent: Math.round(z * 100) }, () => {
                        that.applyCanvasSize();
                        that.drawAll();
                        that.captureRect();
                    });
                });
            });
    },

    // 记录画布相对视口的位置（用于把触摸坐标换算成格子）
    captureRect() {
        const that = this;
        wx.createSelectorQuery()
            .select('#drawCanvas')
            .boundingClientRect((r) => { if (r) that.cr = r; })
            .exec();
    },

    // 测量画布容器（#canvasWrap）的像素尺寸，顺便把容器设成正方形以自适应屏幕
    measureWrap(cb) {
        const that = this;
        wx.createSelectorQuery()
            .select('#canvasWrap')
            .boundingClientRect((r) => {
                if (r) {
                    that.wrapW = r.width;
                    that.wrapH = that.data.fullscreen ? (that.winH || r.height) : r.width;
                    if (!that.data.fullscreen) that.setData({ canvasWrapH: Math.round(r.width) });
                }
                if (cb) cb();
            })
            .exec();
    },

    // 自适应缩放：让网格填满整个画布面板（工具栏改为 cover-view 悬浮在画布之上，
    // 不再预留右侧空间；需要画到最右列时可收起工具栏）
    computeFitZoom() {
        const { gridW, gridH } = this.data;
        const iW = gridW * DRAW_CELL + RULER;
        const iH = gridH * DRAW_CELL + RULER;
        const wW = Math.max(120, this.wrapW || 350);
        const wH = this.wrapH || (this.wrapW || 350);
        let z = Math.min(wW / iW, wH / iH);
        return Math.max(0.5, Math.min(3, z));
    },

    // 内部画布分辨率 = 网格 + 刻度框；显示尺寸 = 内部 × 缩放
    applyCanvasSize() {
        const { gridW, gridH, zoom } = this.data;
        if (!this.canvas) return;
        const iW = gridW * DRAW_CELL + RULER;
        const iH = gridH * DRAW_CELL + RULER;
        this.canvas.width = iW;
        this.canvas.height = iH;
        this.setData({
            canvasPx: iW,
            canvasPxH: iH,
            displayW: Math.round(iW * zoom),
            displayH: Math.round(iH * zoom),
        });
    },

    drawAll() {
        const ctx = this.ctx;
        if (!ctx) return;
        const { gridW, gridH, plates, currentPlate, showRuler } = this.data;
        const g = plates[currentPlate].grid;
        const iW = gridW * DRAW_CELL + RULER;
        const iH = gridH * DRAW_CELL + RULER;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, iW, iH);
        if (showRuler) {
            ctx.fillStyle = '#f0f2f5';
            ctx.fillRect(0, 0, iW, RULER);
            ctx.fillRect(0, 0, RULER, iH);
        }
        for (let y = 0; y < gridH; y++) {
            for (let x = 0; x < gridW; x++) {
                this.drawCell(x, y, g[y * gridW + x]);
            }
        }
        if (showRuler) this.drawRuler();
    },

    drawCell(x, y, c) {
        const ctx = this.ctx;
        if (!ctx) return;
        const px = RULER + x * DRAW_CELL;
        const py = RULER + y * DRAW_CELL;
        if (c && !c.transparent) {
            ctx.fillStyle = c.hex;
            ctx.fillRect(px, py, DRAW_CELL, DRAW_CELL);
        } else {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(px, py, DRAW_CELL, DRAW_CELL);
        }
        ctx.strokeStyle = 'rgba(0,0,0,0.12)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, DRAW_CELL - 1, DRAW_CELL - 1);
    },

    drawRuler() {
        const ctx = this.ctx;
        if (!ctx) return;
        const { gridW, gridH, rulerStep } = this.data;
        ctx.fillStyle = '#8a9099';
        ctx.strokeStyle = '#c8ccd2';
        ctx.lineWidth = 1;
        ctx.font = Math.floor(RULER * 0.55) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i <= gridW; i++) {
            const x = RULER + i * DRAW_CELL;
            ctx.beginPath();
            ctx.moveTo(x + 0.5, RULER - 4);
            ctx.lineTo(x + 0.5, RULER);
            ctx.stroke();
            if (i % rulerStep === 0) ctx.fillText(String(i), Math.min(x, RULER + gridW * DRAW_CELL - 4), RULER / 2);
        }
        for (let j = 0; j <= gridH; j++) {
            const y = RULER + j * DRAW_CELL;
            ctx.beginPath();
            ctx.moveTo(RULER - 4, y + 0.5);
            ctx.lineTo(RULER, y + 0.5);
            ctx.stroke();
            if (j % rulerStep === 0) {
                ctx.save();
                ctx.translate(RULER / 2, Math.min(y, RULER + gridH * DRAW_CELL - 4));
                ctx.rotate(-Math.PI / 2);
                ctx.fillText(String(j), 0, 0);
                ctx.restore();
            }
        }
    },

    drawMarker(col, row) {
        const ctx = this.ctx;
        if (!ctx) return;
        const px = RULER + col * DRAW_CELL;
        const py = RULER + row * DRAW_CELL;
        ctx.strokeStyle = '#ee2737';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 1, py + 1, DRAW_CELL - 2, DRAW_CELL - 2);
    },

    /* ---------- 触摸坐标换算 ----------
       注意：微信 <canvas> 的触摸坐标 t.x / t.y 是“相对画布左上角”的，
       与页面滚动/布局无关，直接按缩放还原即可，不要再减画布偏移（会重复偏移导致算错格子）。 */
    getTouchCell(e) {
        const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
        if (!t) return null;
        const zoom = this.data.zoom || 1;
        const col = Math.floor((t.x / zoom - RULER) / DRAW_CELL);
        const row = Math.floor((t.y / zoom - RULER) / DRAW_CELL);
        return { col: col, row: row };
    },

    /* ---------- 绘制交互 ---------- */
    onTouchStart(e) {
        if (this.data.panMode) return;
        this.handleTouchStart(e);
    },
    handleTouchStart(e) {
        const cell = this.getTouchCell(e);
        if (!cell) return;
        const { col, row } = cell;
        if (col < 0 || col >= this.data.gridW || row < 0 || row >= this.data.gridH) return;
        const tool = this.data.tool;
        switch (tool) {
            case 'pen':
            case 'eraser':
                this.pushUndo();
                this.paintAt(col, row);
                this.computeStats();
                break;
            case 'eyedropper':
                this.eyedropperAt(col, row);
                break;
            case 'fill':
                this.pushUndo();
                this.floodFill(col, row);
                this.drawAll();
                this.computeStats();
                break;
            case 'erase-color':
                this.pushUndo();
                this.eraseColor(col, row);
                this.drawAll();
                this.computeStats();
                break;
            case 'replace':
                this.pushUndo();
                this.replaceColor(col, row);
                this.drawAll();
                this.computeStats();
                break;
            case 'move':
                this.pushUndo();
                this.moveOrigin = deepCopyGrid(this.data.plates[this.data.currentPlate].grid);
                this.moveStart = { col: col, row: row };
                break;
            case 'line':
            case 'rect':
                if (!this.lineStart) {
                    this.lineStart = { col: col, row: row };
                    this.drawAll();
                    this.drawMarker(col, row);
                    wx.showToast({ title: '再点终点', icon: 'none' });
                } else {
                    this.pushUndo();
                    this.drawShape(this.lineStart, { col: col, row: row }, tool);
                    this.lineStart = null;
                    this.drawAll();
                    this.computeStats();
                }
                break;
            case 'text':
                this.pushUndo();
                this.placeGlyph(col, row);
                this.drawAll();
                this.computeStats();
                break;
        }
    },
    onTouchMove(e) {
        if (this.data.panMode) return;
        const cell = this.getTouchCell(e);
        if (!cell) return;
        const { col, row } = cell;
        const tool = this.data.tool;
        if (tool === 'pen' || tool === 'eraser') {
            if (col < 0 || col >= this.data.gridW || row < 0 || row >= this.data.gridH) return;
            this.paintAt(col, row);
        } else if (tool === 'move' && this.moveOrigin && this.moveStart) {
            const dx = col - this.moveStart.col;
            const dy = row - this.moveStart.row;
            if (dx === 0 && dy === 0) return;
            const ng = this.translateGrid(this.moveOrigin, dx, dy);
            this.data.plates[this.data.currentPlate].grid = ng;
            this.drawAll();
        }
    },
    onTouchEnd() {
        if (this.data.tool === 'move' && this.moveOrigin) {
            this.moveOrigin = null;
            this.moveStart = null;
        }
        this.computeStats();
    },

    paintAt(col, row) {
        const { gridW, gridH, plates, currentPlate, currentColor, tool, brushSize } = this.data;
        const g = plates[currentPlate].grid;
        const n = brushSize || 1;
        const off = Math.floor(n / 2);
        const val = tool === 'eraser' ? null : currentColor;
        for (let dy = 0; dy < n; dy++) {
            for (let dx = 0; dx < n; dx++) {
                const c = col - off + dx;
                const r = row - off + dy;
                if (c < 0 || c >= gridW || r < 0 || r >= gridH) continue;
                const idx = r * gridW + c;
                if (!sameCell(g[idx], val)) {
                    g[idx] = val;
                    this.drawCell(c, r, val);
                }
            }
        }
    },

    floodFill(col, row) {
        const { gridW, gridH, plates, currentPlate, currentColor } = this.data;
        const g = plates[currentPlate].grid;
        const target = g[row * gridW + col];
        const repl = currentColor;
        if (sameCell(target, repl)) return;
        const stack = [[col, row]];
        const seen = {};
        while (stack.length) {
            const p = stack.pop();
            const x = p[0], y = p[1];
            if (x < 0 || x >= gridW || y < 0 || y >= gridH) continue;
            const idx = y * gridW + x;
            if (seen[idx]) continue;
            if (!sameCell(g[idx], target)) continue;
            seen[idx] = 1;
            g[idx] = repl;
            stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
        }
    },

    eraseColor(col, row) {
        const { gridW, gridH, plates, currentPlate } = this.data;
        const g = plates[currentPlate].grid;
        const target = g[row * gridW + col];
        for (let i = 0; i < g.length; i++) if (sameCell(g[i], target)) g[i] = null;
    },

    replaceColor(col, row) {
        const { gridW, gridH, plates, currentPlate, currentColor } = this.data;
        const g = plates[currentPlate].grid;
        const target = g[row * gridW + col];
        if (!target || target.transparent) return;
        for (let i = 0; i < g.length; i++) if (sameCell(g[i], target)) g[i] = currentColor;
    },

    eyedropperAt(col, row) {
        const { gridW, gridH, plates, currentPlate } = this.data;
        const c = plates[currentPlate].grid[row * gridW + col];
        if (c && !c.transparent) {
            this.setData({ currentColor: { code: c.code, hex: c.hex, name: c.name }, tool: 'pen', toolLabel: TOOL_LABELS.pen, toolHint: TOOL_HINTS.pen });
        } else {
            this.setData({ tool: 'eraser', toolLabel: TOOL_LABELS.eraser, toolHint: TOOL_HINTS.eraser, currentColor: { transparent: true, code: 'T', name: '透明', hex: '#ffffff' } });
        }
    },

    // 工具栏收起 / 展开
    toggleToolbar() {
        this.setData({ toolbarCollapsed: !this.data.toolbarCollapsed });
    },

    translateGrid(origin, dx, dy) {
        const { gridW, gridH } = this.data;
        const ng = new Array(gridW * gridH);
        for (let i = 0; i < ng.length; i++) ng[i] = null;
        for (let y = 0; y < gridH; y++) {
            for (let x = 0; x < gridW; x++) {
                const sx = x - dx, sy = y - dy;
                if (sx >= 0 && sx < gridW && sy >= 0 && sy < gridH) ng[y * gridW + x] = origin[sy * gridW + sx];
            }
        }
        return ng;
    },

    setCell(g, w, h, x, y, v) {
        if (x >= 0 && x < w && y >= 0 && y < h) g[y * w + x] = v;
    },
    drawShape(a, b, type) {
        const { gridW, gridH, plates, currentPlate, currentColor } = this.data;
        const g = plates[currentPlate].grid;
        const val = currentColor;
        if (type === 'line') {
            let x0 = a.col, y0 = a.row, x1 = b.col, y1 = b.row;
            const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
            const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
            let err = dx - dy;
            while (true) {
                this.setCell(g, gridW, gridH, x0, y0, val);
                if (x0 === x1 && y0 === y1) break;
                const e2 = 2 * err;
                if (e2 > -dy) { err -= dy; x0 += sx; }
                if (e2 < dx) { err += dx; y0 += sy; }
            }
        } else {
            const x0 = Math.min(a.col, b.col), x1 = Math.max(a.col, b.col);
            const y0 = Math.min(a.row, b.row), y1 = Math.max(a.row, b.row);
            for (let x = x0; x <= x1; x++) { this.setCell(g, gridW, gridH, x, y0, val); this.setCell(g, gridW, gridH, x, y1, val); }
            for (let y = y0; y <= y1; y++) { this.setCell(g, gridW, gridH, x0, y, val); this.setCell(g, gridW, gridH, x1, y, val); }
        }
    },

    placeGlyph(col, row) {
        const { gridW, gridH, plates, currentPlate, currentColor, glyph } = this.data;
        const g = plates[currentPlate].grid;
        const isLetter = /[A-Z]/.test(glyph);
        const t = templates.getTemplate((isLetter ? 'L_' : 'N_') + glyph);
        if (!t) return;
        const dec = templates.decodeTemplate(t);
        const gw = dec.width, gh = dec.height;
        let sx = col, sy = row;
        if (sx + gw > gridW) sx = gridW - gw;
        if (sy + gh > gridH) sy = gridH - gh;
        if (sx < 0) sx = 0;
        if (sy < 0) sy = 0;
        for (let y = 0; y < gh; y++) {
            for (let x = 0; x < gw; x++) {
                if (dec.grid[y * gw + x]) g[(sy + y) * gridW + (sx + x)] = currentColor;
            }
        }
    },

    /* ---------- 撤销 / 重做 ---------- */
    pushUndo() {
        this.history = this.history || [];
        this.redoStack = this.redoStack || [];
        this.redoStack.length = 0;
        this.history.push({ plate: this.data.currentPlate, grid: deepCopyGrid(this.data.plates[this.data.currentPlate].grid) });
        if (this.history.length > 50) this.history.shift();
    },
    undo() {
        if (!this.history || !this.history.length) {
            wx.showToast({ title: '无可撤销', icon: 'none' });
            return;
        }
        const last = this.history.pop();
        const plates = this.data.plates;
        this.redoStack = this.redoStack || [];
        this.redoStack.push({ plate: last.plate, grid: deepCopyGrid(plates[last.plate].grid) });
        plates[last.plate].grid = last.grid;
        if (last.plate === this.data.currentPlate) this.drawAll();
        this.computeStats();
    },
    redo() {
        if (!this.redoStack || !this.redoStack.length) {
            wx.showToast({ title: '无可重做', icon: 'none' });
            return;
        }
        const next = this.redoStack.pop();
        const plates = this.data.plates;
        this.history = this.history || [];
        this.history.push({ plate: next.plate, grid: deepCopyGrid(plates[next.plate].grid) });
        if (this.history.length > 50) this.history.shift();
        plates[next.plate].grid = next.grid;
        if (next.plate === this.data.currentPlate) this.drawAll();
        this.computeStats();
    },

    clearPlate() {
        const that = this;
        wx.showModal({
            title: '清空当前片',
            content: '将清空当前分片所有填色',
            confirmText: '清空',
            success(m) {
                if (!m.confirm) return;
                that.pushUndo();
                const plates = that.data.plates;
                plates[that.data.currentPlate].grid = emptyGrid(that.data.gridW, that.data.gridH);
                that.drawAll();
                that.computeStats();
            },
        });
    },

    /* ---------- 工具选择 ---------- */
    selectTool(e) {
        const tool = e.currentTarget.dataset.tool;
        if ((tool === 'line' || tool === 'rect') && this.lineStart) {
            this.lineStart = null;
        } else if (tool !== 'line' && tool !== 'rect' && this.lineStart) {
            this.lineStart = null;
        }
        this.setData({
            tool: tool,
            toolLabel: TOOL_LABELS[tool] || '',
            toolHint: TOOL_HINTS[tool] || '',
        });
    },
    // 右侧工具栏统一入口
    onVTool(e) {
        const id = e.currentTarget.dataset.id;
        switch (id) {
            case 'pan': this.togglePan(); break;
            case 'undo': this.undo(); break;
            case 'redo': this.redo(); break;
            case 'ruler': this.toggleRuler(); break;
            case 'mirror': this.mirrorCurrentPlate(); break;
            case 'clear': this.clearPlate(); break;
            case 'shape': this.toggleShapeMenu(); break;
            default: this.selectToolById(id);
        }
    },
    selectToolById(id) {
        this.setData({
            tool: id,
            toolLabel: TOOL_LABELS[id] || '',
            toolHint: TOOL_HINTS[id] || '',
            showShapeMenu: false,
        });
    },
    toggleShapeMenu() {
        this.setData({ showShapeMenu: !this.data.showShapeMenu });
    },
    selectShape(e) {
        const s = e.currentTarget.dataset.shape;
        this.lineStart = null;
        this.setData({
            tool: s,
            toolLabel: TOOL_LABELS[s] || '',
            toolHint: TOOL_HINTS[s] || '',
            showShapeMenu: false,
        });
    },
    selectColor(e) {
        const ds = e.currentTarget.dataset;
        this.setData({
            currentColor: { code: ds.code, hex: ds.hex, name: ds.name },
            tool: 'pen',
            toolLabel: TOOL_LABELS.pen,
            toolHint: TOOL_HINTS.pen,
        });
    },
    selectEraser() {
        this.setData({
            tool: 'eraser',
            toolLabel: TOOL_LABELS.eraser,
            toolHint: TOOL_HINTS.eraser,
            currentColor: { transparent: true, code: 'T', name: '透明', hex: '#ffffff' },
        });
    },
    togglePan() {
        this.setData({ panMode: !this.data.panMode }, () => { this.captureRect(); });
    },
    // 水平镜像当前分片（左右翻转）
    mirrorCurrentPlate() {
        const { gridW, gridH, plates, currentPlate } = this.data;
        this.pushUndo();
        const g = plates[currentPlate].grid;
        for (let y = 0; y < gridH; y++) {
            for (let x = 0; x < Math.floor(gridW / 2); x++) {
                const i1 = y * gridW + x;
                const i2 = y * gridW + (gridW - 1 - x);
                const t = g[i1]; g[i1] = g[i2]; g[i2] = t;
            }
        }
        this.drawAll();
        this.computeStats();
    },
    setBrushSize(e) {
        this.setData({ brushSize: Number(e.currentTarget.dataset.n) });
    },

    /* ---------- 视图：缩放 / 标尺 / 全屏 ---------- */
    // 仅更新“显示尺寸”（不改变画布内部分辨率），避免每次缩放都重绘整张图
    applyDisplaySize() {
        const { gridW, gridH, zoom } = this.data;
        if (!this.canvas) return;
        const iW = gridW * DRAW_CELL + RULER;
        const iH = gridH * DRAW_CELL + RULER;
        this.setData({
            displayW: Math.round(iW * zoom),
            displayH: Math.round(iH * zoom),
        });
    },
    changeZoom(z) {
        z = Math.max(0.5, Math.min(3, z));
        if (Math.abs(z - this.data.zoom) < 0.001) return;
        this.setData({ zoom: z, zoomPercent: Math.round(z * 100) }, () => {
            this.applyDisplaySize();
            this.captureRect();
        });
    },
    // 顶部滑块调节（1% 步进），并给出轻微震动触感
    onZoomSlider(e) {
        const v = Number(e.detail.value);
        this.changeZoom(v / 100);
        this.vibrateTick();
    },
    vibrateTick() {
        const now = Date.now();
        if (this._lastVib && now - this._lastVib < 60) return; // 节流，避免拖动时震动过密
        this._lastVib = now;
        try {
            if (wx.canIUse && wx.canIUse('vibrateShort.object.type')) {
                wx.vibrateShort({ type: 'light' });
            } else if (wx.canIUse && wx.canIUse('vibrateShort')) {
                wx.vibrateShort();
            }
        } catch (err) { /* 忽略不支持震动的设备 */ }
    },
    zoomIn() { this.changeZoom(this.data.zoom + 0.25); },
    zoomOut() { this.changeZoom(this.data.zoom - 0.25); },
    resetZoom() { this.changeZoom(1); },
    toggleRuler() {
        const sr = !this.data.showRuler;
        this.setData({ showRuler: sr }, () => { this.drawAll(); this.captureRect(); });
    },
    setRulerStep(e) {
        this.setData({ rulerStep: Number(e.currentTarget.dataset.step) }, () => this.drawAll());
    },
    toggleFullscreen() {
        const fs = !this.data.fullscreen;
        this.setData({ fullscreen: fs, canvasWrapH: fs ? (this.winH || 700) : 0 }, () => {
            // 进入/退出全屏后重新量容器并按屏高自适应
            this.measureWrap(() => {
                const z = this.computeFitZoom();
                this.setData({ zoom: z, zoomPercent: Math.round(z * 100) }, () => {
                    this.applyCanvasSize();
                    this.drawAll();
                    this.captureRect();
                });
            });
        });
    },
    adjustParams() {
        wx.pageScrollTo({ selector: '#specCard', duration: 300 });
    },
    selectGlyph(e) {
        this.setData({ glyph: e.currentTarget.dataset.g });
    },

    /* ---------- 分片管理（立体拆分） ---------- */
    switchPlate(e) {
        const idx = Number(e.currentTarget.dataset.idx);
        if (idx === this.data.currentPlate) return;
        this.lineStart = null;
        this.setData({ currentPlate: idx }, () => {
            this.drawAll();
            this.computeStats();
            this.captureRect();
        });
    },
    addPlate() {
        const { gridW, gridH, plates } = this.data;
        const n = plates.length + 1;
        const newPlates = plates.concat([{ name: '片' + n, width: gridW, height: gridH, grid: emptyGrid(gridW, gridH) }]);
        this.history = [];
        this.redoStack = [];
        this.lineStart = null;
        this.setData(
            { plates: newPlates, currentPlate: n - 1, plateTabs: newPlates.map((p, i) => p.name) },
            () => { this.drawAll(); this.computeStats(); this.captureRect(); }
        );
    },
    removePlate() {
        const { plates, currentPlate } = this.data;
        if (plates.length <= 1) {
            wx.showToast({ title: '至少保留一片', icon: 'none' });
            return;
        }
        const that = this;
        wx.showModal({
            title: '删除当前片',
            content: '将删除「' + plates[currentPlate].name + '」',
            confirmText: '删除',
            success(m) {
                if (!m.confirm) return;
                const np = plates.slice();
                np.splice(currentPlate, 1);
                let cp = currentPlate;
                if (cp >= np.length) cp = np.length - 1;
                that.history = [];
                that.redoStack = [];
                that.lineStart = null;
                that.setData(
                    { plates: np, currentPlate: cp, plateTabs: np.map((p) => p.name) },
                    () => { that.drawAll(); that.computeStats(); that.captureRect(); }
                );
            },
        });
    },

    /* ---------- 调色板 / 尺寸 / 规格 ---------- */
    changeSize(e) {
        const w = Number(e.currentTarget.dataset.w);
        const h = Number(e.currentTarget.dataset.h);
        if (w === this.data.gridW && h === this.data.gridH) return;
        const that = this;
        wx.showModal({
            title: '更改尺寸',
            content: '将重置所有分片（清空已填色）',
            confirmText: '重置',
            success(m) {
                if (!m.confirm) return;
                const plates = that.data.plates.map((p, i) => ({
                    name: '片' + (i + 1),
                    width: w,
                    height: h,
                    grid: emptyGrid(w, h),
                }));
                that.history = [];
                that.redoStack = [];
                that.lineStart = null;
                that.setData({ gridW: w, gridH: h, plates: plates, plateTabs: plates.map((p) => p.name) }, () => {
                    // 尺寸变了，重新量容器并按新网格自适应缩放
                    that.measureWrap(() => {
                        const z = that.computeFitZoom();
                        that.setData({ zoom: z, zoomPercent: Math.round(z * 100) }, () => {
                            that.applyCanvasSize();
                            that.drawAll();
                            that.computeStats();
                            that.captureRect();
                        });
                    });
                });
            },
        });
    },
    selectPalette(e) {
        const idx = Number(e.detail.value);
        const id = this.data.paletteOptions[idx].id;
        this.setData({
            paletteIndex: idx,
            paletteId: id,
            paletteColors: palette.getPalette(id).colors,
        });
    },
    selectBead(e) {
        this.setData({ beadSizeMm: Number(e.currentTarget.dataset.mm) });
    },

    /* ---------- 统计 ---------- */
    computeStats() {
        const { plates, currentPlate, paletteId, gridW, gridH } = this.data;
        const pal = palette.getPalette(paletteId);
        const g = plates[currentPlate].grid;
        const map = {};
        let total = 0;
        const colorName = {};
        for (let i = 0; i < pal.colors.length; i++) colorName[pal.colors[i].code] = pal.colors[i];
        for (let i = 0; i < g.length; i++) {
            const c = g[i];
            if (c && !c.transparent) {
                total++;
                if (!map[c.code]) {
                    map[c.code] = { code: c.code, name: colorName[c.code] ? colorName[c.code].name : c.name, hex: c.hex, count: 0 };
                }
                map[c.code].count++;
            }
        }
        const counts = Object.keys(map).map((k) => map[k]);
        counts.sort((a, b) => b.count - a.count);
        const realTotal = total || 1;
        counts.forEach((c) => { c.percent = total ? Math.round((c.count / realTotal) * 1000) / 10 : 0; });

        // 孤立像素：四邻域（上下左右）内没有任何相邻豆的零散点
        let island = 0;
        for (let y = 0; y < gridH; y++) {
            for (let x = 0; x < gridW; x++) {
                const c = g[y * gridW + x];
                if (!c || c.transparent) continue;
                const nb = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
                let adj = false;
                for (let n = 0; n < nb.length; n++) {
                    const nx = nb[n][0], ny = nb[n][1];
                    if (nx < 0 || ny < 0 || nx >= gridW || ny >= gridH) continue;
                    const nc = g[ny * gridW + nx];
                    if (nc && !nc.transparent) { adj = true; break; }
                }
                if (!adj) island++;
            }
        }

        this.setData({
            stats: { counts: counts, totalCount: total, colorCount: counts.length },
            islandCount: island,
        });
    },

    // 一键移除当前片所有孤立像素
    removeIslands() {
        const { gridW, gridH, plates, currentPlate, islandCount } = this.data;
        if (!islandCount) {
            wx.showToast({ title: '没有孤立像素', icon: 'none' });
            return;
        }
        this.pushUndo();
        const g = plates[currentPlate].grid;
        for (let y = 0; y < gridH; y++) {
            for (let x = 0; x < gridW; x++) {
                const c = g[y * gridW + x];
                if (!c || c.transparent) continue;
                const nb = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
                let adj = false;
                for (let n = 0; n < nb.length; n++) {
                    const nx = nb[n][0], ny = nb[n][1];
                    if (nx < 0 || ny < 0 || nx >= gridW || ny >= gridH) continue;
                    const nc = g[ny * gridW + nx];
                    if (nc && !nc.transparent) { adj = true; break; }
                }
                if (!adj) g[y * gridW + x] = null;
            }
        }
        this.drawAll();
        this.computeStats();
    },

    /* ---------- 保存 / 导出 ---------- */
    fmtDate(d) {
        const p = (n) => (n < 10 ? '0' : '') + n;
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
            ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    },

    saveWork() {
        const { plates, paletteId, beadSizeMm } = this.data;
        const encoded = plates.map((p) => ({
            name: p.name,
            width: p.width,
            height: p.height,
            grid: worksStore.encodeGrid(p.grid),
        }));
        const work = {
            type: 'draw',
            name: '手绘作品 ' + this.fmtDate(new Date()),
            paletteId: paletteId,
            beadSizeMm: beadSizeMm,
            plates: encoded,
        };
        const r = worksStore.WorksStore.create(work);
        if (r.error) wx.showToast({ title: '保存失败', icon: 'none' });
        else wx.showToast({ title: '已存入作品库' });
    },

    exportCurrent() {
        const that = this;
        const { plates, currentPlate, gridW, gridH } = this.data;
        const g = plates[currentPlate].grid;
        wx.createSelectorQuery()
            .select('#exportCanvas')
            .fields({ node: true })
            .exec((res) => {
                if (!res || !res[0] || !res[0].node) {
                    wx.showToast({ title: '导出失败', icon: 'none' });
                    return;
                }
                const canvas = res[0].node;
                const ctx = canvas.getContext('2d');
                const W = gridW * EXPORT_CELL;
                const H = gridH * EXPORT_CELL;
                canvas.width = W;
                canvas.height = H;
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, W, H);
                for (let y = 0; y < gridH; y++) {
                    for (let x = 0; x < gridW; x++) {
                        const c = g[y * gridW + x];
                        const px = x * EXPORT_CELL;
                        const py = y * EXPORT_CELL;
                        if (c && !c.transparent) {
                            ctx.fillStyle = c.hex;
                            ctx.fillRect(px, py, EXPORT_CELL, EXPORT_CELL);
                        }
                        ctx.strokeStyle = 'rgba(0,0,0,0.15)';
                        ctx.lineWidth = 1;
                        ctx.strokeRect(px + 0.5, py + 0.5, EXPORT_CELL - 1, EXPORT_CELL - 1);
                        if (c && !c.transparent) {
                            // draw.js 的格子只存 {code,hex,name,transparent}，不含 r/g/b，必须从 hex 解析亮度
                            const rgb = palette.hexToRgb(c.hex);
                            const lum = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
                            ctx.fillStyle = lum > 140 ? '#000000' : '#ffffff';
                            ctx.font = Math.floor(EXPORT_CELL * 0.28) + 'px sans-serif';
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            ctx.fillText(c.code, px + EXPORT_CELL / 2, py + EXPORT_CELL / 2);
                        }
                    }
                }
                wx.canvasToTempFilePath({
                    canvas: canvas,
                    success(r) { that.saveToAlbum(r.tempFilePath); },
                    fail() { wx.showToast({ title: '导出失败', icon: 'none' }); },
                });
            });
    },

    saveToAlbum(filePath) {
        wx.saveImageToPhotosAlbum({
            filePath: filePath,
            success() { wx.showToast({ title: '已保存到相册' }); },
            fail(err) {
                const msg = (err && err.errMsg) || '';
                if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
                    wx.showModal({
                        title: '需要相册权限',
                        content: '请在设置中允许保存到相册后重试',
                        confirmText: '去设置',
                        success(m) { if (m.confirm) wx.openSetting(); },
                    });
                } else if (msg.indexOf('cancel') >= 0) {
                    // 用户取消
                } else {
                    wx.showToast({ title: '保存失败', icon: 'none' });
                }
            },
        });
    },
});
