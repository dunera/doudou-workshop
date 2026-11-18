// 拼豆图纸设计 · 图片转图纸（参照网页：原图 / 转换图 / 拼豆图纸 三视图 + 颜色数量预算 + 镜像）
const engine = require('../../utils/image-to-beads.js');
const palette = require('../../utils/palette.js');
const worksStore = require('../../utils/works-store.js');
const contentCheck = require('../../utils/content-check.js');

const SIZE_PRESETS = [
    { label: '15×15', w: 15, h: 15 },
    { label: '20×20', w: 20, h: 20 },
    { label: '29×29', w: 29, h: 29 },
    { label: '40×40', w: 40, h: 40 },
    { label: '48×48', w:48, h: 48 },
    { label: '58×58', w: 58, h: 58 },
];

const EXPORT_CELL = 28; // 导出每格像素（带色号，更清晰）

Page({
    data: {
        srcImage: '',
        viewState: 'empty',   // empty | ready | result
        viewTab: 'grid',      // source | pixel | grid
        sizePresets: SIZE_PRESETS,
        gridW: 29,
        gridH: 29,
        customN: 29,
        paletteOptions: palette.PALETTE_LIST,
        paletteIndex: 0,
        paletteId: 'MARD221',
        beadSizeMm: 5,
        budget: 16,           // 颜色数量预算：0 = 不限制（全色板匹配）；>0 = k-means 量化到 N 色
        budgetUnlimited: false,
        generating: false,
        result: null,
        mirror: false,
        zoom: 1,
        zoomPercent: 100,
        fitCell: 14,
        canvasPx: 0,
        canvasPxH: 0,
        containerW: 320,
    },

    onLoad() {
        // 用屏幕宽度估算画布容器宽度（页面左右各 28rpx 内边距）
        try {
            const info = wx.getSystemInfoSync();
            const w = (info && info.windowWidth) || 375;
            this.containerW = Math.round(w * (1 - 56 / 750));
        } catch (e) {
            this.containerW = 320;
        }
        this.setData({ containerW: this.containerW });
        this.srcImg = null;
    },

    onUnload() {
        this.srcImg = null;
    },

    /* ---------- 1. 选图 ---------- */
    chooseImage() {
        const that = this;
        wx.chooseMedia({
            count: 1,
            mediaType: ['image'],
            sourceType: ['album', 'camera'],
            sizeType: ['compressed'],
            success(res) {
                const file = res.tempFiles[0];
                // 内容安全校验通过后才加载图片（违规直接拦截）
                that.checkAndLoad(file);
            },
        });
    },

    // 内容安全校验通过后载入图片
    checkAndLoad(file) {
        const that = this;
        wx.showLoading({ title: '内容安全检查中' });
        contentCheck.checkImage(file.tempFilePath).then((r) => {
            wx.hideLoading();
            if (!r.pass) {
                let title = '内容安全检查失败', content = '图片校验未通过，请稍后重试';
                if (r.reason === 'violation') { title = '发布失败'; content = '您发布的内容含违规信息，请更换图片'; }
                else if (r.reason === 'oversize') { title = '图片过大'; content = '请选择不超过1MB的图片'; }
                wx.showModal({
                    title: title,
                    content: content,
                    showCancel: false,
                });
                return;
            }
            that.setData({ srcImage: file.tempFilePath, viewState: 'ready', result: null });
            that.loadSourceImage(file.tempFilePath);
        });
    },

    loadSourceImage(path) {
        const that = this;
        wx.createSelectorQuery()
            .select('#sampleCanvas')
            .fields({ node: true })
            .exec((res) => {
                if (!res || !res[0] || !res[0].node) return;
                const canvas = res[0].node;
                const img = canvas.createImage();
                img.onload = function () {
                    that.srcImg = img;
                    that.srcImgW = img.width;
                    that.srcImgH = img.height;
                };
                img.onerror = function () {
                    wx.showToast({ title: '图片加载失败', icon: 'none' });
                };
                img.src = path;
            });
    },

    /* ---------- 2. 规格 ---------- */
    selectSize(e) {
        const w = Number(e.currentTarget.dataset.w);
        const h = Number(e.currentTarget.dataset.h);
        this.setData({ gridW: w, gridH: h });
    },

    onCustomInput(e) {
        this.setData({ customN: e.detail.value });
    },

    applyCustom() {
        let n = parseInt(this.data.customN, 10);
        if (isNaN(n)) n = 29;
        n = Math.max(15, Math.min(156, n));
        this.setData({ gridW: n, gridH: n, customN: n });
    },

    selectPalette(e) {
        const idx = Number(e.detail.value);
        this.setData({
            paletteIndex: idx,
            paletteId: this.data.paletteOptions[idx].id,
        });
    },

    selectBead(e) {
        this.setData({ beadSizeMm: Number(e.currentTarget.dataset.mm) });
    },

    /* ---------- 颜色数量预算 ---------- */
    // 拖动过程中只更新数值与标签（不重新生成，避免卡顿）
    setBudget(e) {
        const v = Number(e.detail.value);
        this.setData({ budget: v, budgetUnlimited: false });
    },
    // 松开滑条后重新生成
    setBudgetFinal() {
        if (this.data.viewState === 'result') this.generate();
    },

    toggleBudgetUnlimited() {
        const on = !this.data.budgetUnlimited;
        this.setData({ budgetUnlimited: on });
        if (this.data.viewState === 'result') this.generate();
    },

    /* ---------- 3. 生成 ---------- */
    generate() {
        if (!this.data.srcImage || this.data.generating) return;
        if (!this.srcImg) {
            wx.showToast({ title: '图片未就绪', icon: 'none' });
            return;
        }
        this.setData({ generating: true });
        const that = this;
        const { gridW, gridH, paletteId, budget, budgetUnlimited } = this.data;
        wx.createSelectorQuery()
            .select('#sampleCanvas')
            .fields({ node: true })
            .exec((res) => {
                if (!res || !res[0] || !res[0].node) {
                    that.setData({ generating: false });
                    wx.showToast({ title: '画布初始化失败', icon: 'none' });
                    return;
                }
                const canvas = res[0].node;
                canvas.width = gridW;
                canvas.height = gridH;
                const ctx = canvas.getContext('2d');
                const img = that.srcImg;
                ctx.clearRect(0, 0, gridW, gridH);
                // 按比例 contain 居中，避免非正方形图片被拉伸
                const iw = img.width;
                const ih = img.height;
                const scale = Math.min(gridW / iw, gridH / ih);
                const dw = iw * scale;
                const dh = ih * scale;
                ctx.drawImage(img, (gridW - dw) / 2, (gridH - dh) / 2, dw, dh);
                const imageData = ctx.getImageData(0, 0, gridW, gridH);
                let result;
                try {
                    result = engine.convertImageData(
                        imageData.data, gridW, gridH, paletteId,
                        budgetUnlimited ? 0 : budget
                    );
                } catch (err) {
                    that.setData({ generating: false });
                    wx.showToast({ title: '生成失败', icon: 'none' });
                    return;
                }
                const cw = that.containerW || 320;
                const fit = Math.max(2, Math.floor((cw * 0.92) / Math.max(gridW, gridH)));
                that.setData(
                    {
                        result: result,
                        generating: false,
                        viewState: 'result',
                        viewTab: 'grid',
                        fitCell: fit,
                        zoom: 1,
                        zoomPercent: 100,
                        mirror: false,
                        canvasPx: gridW * fit,
                        canvasPxH: gridH * fit,
                    },
                    () => that.drawView()
                );
            });
    },

    /* ---------- 视图切换 ---------- */
    setViewTab(e) {
        const tab = e.currentTarget.dataset.tab;
        if (tab === this.data.viewTab) return;
        this.setData({ viewTab: tab }, () => this.drawView());
    },

    /* ---------- 缩放 / 镜像 ---------- */
    zoomIn() { this.changeZoom(this.data.zoom * 1.35); },
    zoomOut() { this.changeZoom(this.data.zoom / 1.35); },
    resetView() { this.changeZoom(1); },
    changeZoom(z) {
        z = Math.max(0.4, Math.min(4, z));
        this.setData({ zoom: z, zoomPercent: Math.round(z * 100) }, () => this.drawView());
    },
    toggleMirror() {
        this.setData({ mirror: !this.data.mirror }, () => this.drawView());
    },

    /* ---------- 绘制 ---------- */
    mirrorGrid(grid, w, h) {
        const out = new Array(w * h);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                out[y * w + x] = grid[y * w + (w - 1 - x)];
            }
        }
        return out;
    },

    drawView() {
        const tab = this.data.viewTab;
        if (tab === 'source') {
            this.drawSource();
            return;
        }
        const result = this.data.result;
        if (!result) return;
        const { gridW, gridH, zoom, fitCell } = this.data;
        const cell = Math.max(1, Math.round(fitCell * zoom));
        const W = gridW * cell;
        const H = gridH * cell;
        const grid = this.data.mirror
            ? this.mirrorGrid(result.grid, gridW, gridH)
            : result.grid;
        wx.createSelectorQuery()
            .select('#viewCanvas')
            .fields({ node: true })
            .exec((res) => {
                if (!res || !res[0] || !res[0].node) return;
                const canvas = res[0].node;
                const ctx = canvas.getContext('2d');
                canvas.width = W;
                canvas.height = H;
                this.setData({ canvasPx: W, canvasPxH: H });
                this.paintGrid(ctx, grid, gridW, gridH, cell, tab);
            });
    },

    paintGrid(ctx, grid, gridW, gridH, cell, tab) {
        const W = gridW * cell;
        const H = gridH * cell;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, W, H);
        for (let y = 0; y < gridH; y++) {
            for (let x = 0; x < gridW; x++) {
                const c = grid[y * gridW + x];
                const px = x * cell;
                const py = y * cell;
                if (c && !c.transparent) {
                    ctx.fillStyle = c.hex;
                    ctx.fillRect(px, py, cell, cell);
                }
                if (tab === 'grid') {
                    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(px + 0.5, py + 0.5, cell - 1, cell - 1);
                    if (cell >= 22 && c && !c.transparent) {
                        const lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
                        ctx.fillStyle = lum > 140 ? '#000000' : '#ffffff';
                        ctx.font = Math.floor(cell * 0.28) + 'px sans-serif';
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.fillText(c.code, px + cell / 2, py + cell / 2);
                    }
                }
            }
        }
    },

    drawSource() {
        const img = this.srcImg;
        if (!img) return;
        const ctx = this.viewCtx;
        if (!ctx) {
            wx.createSelectorQuery().select('#viewCanvas').fields({ node: true }).exec((res) => {
                if (!res || !res[0] || !res[0].node) return;
                this.viewCanvas = res[0].node;
                this.viewCtx = this.viewCanvas.getContext('2d');
                this.drawSource();
            });
            return;
        }
        const side = Math.max(40, Math.round((this.containerW || 320) * this.data.zoom));
        this.viewCanvas.width = side;
        this.viewCanvas.height = side;
        this.setData({ canvasPx: side, canvasPxH: side });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, side, side);
        const iw = img.width;
        const ih = img.height;
        const scale = Math.min(side / iw, side / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(img, (side - dw) / 2, (side - dh) / 2, dw, dh);
    },

    /* ---------- 导出 / 保存 ---------- */
    exportImage() {
        const result = this.data.result;
        if (!result) return;
        const that = this;
        wx.showLoading({ title: '导出中' });
        const { gridW, gridH, mirror } = this.data;
        const grid = mirror ? this.mirrorGrid(result.grid, gridW, gridH) : result.grid;
        wx.createSelectorQuery()
            .select('#exportCanvas')
            .fields({ node: true })
            .exec((res) => {
                if (!res || !res[0] || !res[0].node) {
                    wx.hideLoading();
                    wx.showToast({ title: '导出失败', icon: 'none' });
                    return;
                }
                const canvas = res[0].node;
                const ctx = canvas.getContext('2d');
                canvas.width = gridW * EXPORT_CELL;
                canvas.height = gridH * EXPORT_CELL;
                that.paintGrid(ctx, grid, gridW, gridH, EXPORT_CELL, 'grid');
                wx.canvasToTempFilePath({
                    canvas: canvas,
                    success(r) {
                        wx.hideLoading();
                        that.saveToAlbum(r.tempFilePath);
                    },
                    fail() {
                        wx.hideLoading();
                        wx.showToast({ title: '导出失败', icon: 'none' });
                    },
                });
            });
    },

    saveToAlbum(filePath) {
        wx.saveImageToPhotosAlbum({
            filePath: filePath,
            success() {
                wx.showToast({ title: '已保存到相册' });
            },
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

    fmtDate(d) {
        const p = (n) => (n < 10 ? '0' : '') + n;
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
            ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    },

    saveWork() {
        const result = this.data.result;
        if (!result) return;
        const { gridW, gridH, paletteId, beadSizeMm, mirror } = this.data;
        const grid = mirror ? this.mirrorGrid(result.grid, gridW, gridH) : result.grid;
        const work = {
            type: 'photo',
            name: '图片作品 ' + this.fmtDate(new Date()),
            paletteId: paletteId,
            beadSizeMm: beadSizeMm,
            plates: [
                {
                    name: '图纸',
                    width: gridW,
                    height: gridH,
                    grid: worksStore.encodeGrid(grid),
                },
            ],
        };
        const r = worksStore.WorksStore.create(work);
        if (r.error) {
            wx.showToast({ title: '保存失败', icon: 'none' });
        } else {
            wx.showToast({ title: '已存入作品库' });
        }
    },
});
