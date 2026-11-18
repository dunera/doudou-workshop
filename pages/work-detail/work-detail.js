// 拼豆图纸设计 · 作品详情（首帧同步渲染预览图 + 分色统计 + 双击放大 + 导出/分享 + 继续编辑）
const worksStore = require('../../utils/works-store.js');
const palette = require('../../utils/palette.js');
const thumb = require('../../utils/thumb.js');

const EXPORT_CELL = 28; // 导出/高清预览每格像素（高清 + 色号标注）

Page({
    data: {
        loaded: false,
        notFound: false,
        workName: '',
        rawType: 'studio',
        typeLabel: '手绘',
        paletteName: '',
        beadSizeMm: 5,
        plateTabs: [],
        currentPlate: 0,
        plateInfo: { width: 0, height: 0, totalCount: 0 },
        stats: { counts: [], totalCount: 0, colorCount: 0 },
        previewUrl: '',
    },

    onLoad(query) {
        try { wx.setNavigationBarColor({ frontColor: '#000000', backgroundColor: '#F8F3E9' }); } catch (e) { }
        const id = query && query.id;
        const work = worksStore.WorksStore.get(id);
        if (!work) {
            this.setData({ notFound: true, loaded: true });
            wx.showToast({ title: '作品不存在', icon: 'none' });
            return;
        }
        if (!Array.isArray(work.plates) || !work.plates.length || work.plates.some((p) => !p || typeof p.grid !== 'string' || !Number.isInteger(p.width) || !Number.isInteger(p.height) || p.width < 1 || p.height < 1)) {
            this.setData({ notFound: true, loaded: true });
            wx.showToast({ title: '作品数据不完整', icon: 'none' });
            return;
        }
        const pal = palette.getPalette(work.paletteId) || palette.getPalette('artkal');
        const colorMap = {};
        pal.colors.forEach((c) => { colorMap[c.code] = c; });

        const plates = (work.plates || []).map((p) => {
            const decoded = worksStore.decodeGrid(p.grid);
            const grid = decoded.map((cell) => {
                if (cell.transparent) return { transparent: true, code: 'T', name: '透明', hex: '#ffffff' };
                const full = colorMap[cell.code];
                if (full) return { code: full.code, name: full.name, hex: full.hex, r: full.r, g: full.g, b: full.b, transparent: false };
                if (/^#[0-9a-f]{6}$/i.test(cell.code)) {
                    const rgb = palette.hexToRgb(cell.code);
                    return { code: cell.code, name: cell.code, hex: cell.code, r: rgb.r, g: rgb.g, b: rgb.b, transparent: false };
                }
                const fb = palette.hexToRgb('#cccccc');
                return { code: cell.code, name: cell.code, hex: '#cccccc', r: fb.r, g: fb.g, b: fb.b, transparent: false };
            });
            return { name: p.name || '图纸', width: p.width, height: p.height, grid: grid };
        });

        this.colorMap = colorMap;
        this.plates = plates;
        this.work = work;
        this._previewCache = Object.create(null);
        this._exportCache = Object.create(null);

        const palMeta = palette.getPalette(work.paletteId);
        const p0 = plates[0];
        const firstStats = this.buildPlateStats(p0);
        const firstUrl = this.buildPreviewSync(0, p0);

        this.setData({
            loaded: true,
            workName: work.name || '未命名图纸',
            rawType: work.type === 'photo' ? 'photo' : 'studio',
            typeLabel: work.type === 'photo' ? '图片' : '手绘',
            paletteName: palMeta ? palMeta.name : '',
            beadSizeMm: work.beadSizeMm || 5,
            plateTabs: plates.map((p) => p.name),
            currentPlate: 0,
            plateInfo: { width: p0.width, height: p0.height, totalCount: firstStats.totalCount },
            stats: firstStats,
            previewUrl: firstUrl,
        }, () => {
            if (!firstUrl) this.renderPreviewFallback(0);
        });
    },

    buildPlateStats(plate) {
        const map = {};
        let total = 0;
        for (let i = 0; i < plate.grid.length; i++) {
            const c = plate.grid[i];
            if (!c || c.transparent) continue;
            total++;
            if (!map[c.code]) {
                map[c.code] = { code: c.code, name: c.name, hex: c.hex, count: 0 };
            }
            map[c.code].count++;
        }
        const counts = Object.keys(map).map((k) => map[k]);
        counts.sort((a, b) => b.count - a.count);
        const realTotal = total || 1;
        counts.forEach((c) => { c.percent = total ? Math.round((c.count / realTotal) * 1000) / 10 : 0; });
        return { counts: counts, totalCount: total, colorCount: counts.length };
    },

    // 首帧同步生成轻量 SVG 预览图，彻底避免原生 canvas 层先于页面背景闪出
    buildPreviewSync(idx, plate) {
        if (this._previewCache[idx]) return this._previewCache[idx];
        let filled = 0;
        for (let i = 0; i < plate.grid.length; i++) {
            if (plate.grid[i] && !plate.grid[i].transparent) filled++;
        }
        if (filled > 3000) return ''; // 超密大图走离屏 canvas 生成位图
        const cellPx = Math.max(2, Math.min(6, Math.floor(240 / Math.max(plate.width, plate.height, 1))));
        const cmap = this.colorMap || {};
        const colorOf = (code) => (cmap[code] ? cmap[code].hex : (/^#[0-9a-f]{6}$/i.test(code) ? code : '#8FA3B3'));
        const url = thumb.gridToThumbUrl(plate.grid, plate.width, plate.height, cellPx, colorOf);
        if (url) this._previewCache[idx] = url;
        return url;
    },

    renderPreviewFallback(idx) {
        const that = this;
        const plate = this.plates[idx];
        const { width, height, grid } = plate;
        wx.createSelectorQuery().select('#exportCanvas').fields({ node: true }).exec((res) => {
            if (!res || !res[0] || !res[0].node) return;
            const canvas = res[0].node;
            const ctx = canvas.getContext('2d');
            const cell = Math.max(2, Math.floor(520 / Math.max(width, height, 1)));
            canvas.width = width * cell;
            canvas.height = height * cell;
            ctx.fillStyle = '#F8F3E9';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    const c = grid[y * width + x];
                    if (c && !c.transparent) {
                        ctx.fillStyle = c.hex;
                        ctx.fillRect(x * cell, y * cell, cell, cell);
                    }
                }
            }
            wx.canvasToTempFilePath({
                canvas: canvas,
                success(r) {
                    if (!r.tempFilePath) return;
                    that._previewCache[idx] = r.tempFilePath;
                    if (that.data.currentPlate === idx) that.setData({ previewUrl: r.tempFilePath });
                },
            });
        });
    },

    switchPlate(e) {
        const idx = Number(e.currentTarget.dataset.idx);
        if (idx === this.data.currentPlate) return;
        const plate = this.plates[idx];
        const stats = this.buildPlateStats(plate);
        const url = this.buildPreviewSync(idx, plate);
        this.setData({
            currentPlate: idx,
            plateInfo: { width: plate.width, height: plate.height, totalCount: stats.totalCount },
            stats: stats,
            previewUrl: url,
        }, () => {
            if (!url) this.renderPreviewFallback(idx);
        });
    },

    /* ---------- 预览双击放大 / 导出 / 分享 / 重命名 / 删除 ---------- */
    onPreviewTap() {
        const now = Date.now();
        if (this._lastPreviewTap && (now - this._lastPreviewTap) < 320) {
            this._lastPreviewTap = 0;
            this.previewHD();
            return;
        }
        this._lastPreviewTap = now;
    },

    previewHD() {
        this.renderExportImage('生成高清预览', (path) => {
            wx.previewImage({ current: path, urls: [path] });
        });
    },

    renderExportImage(loadingTitle, cb) {
        const idx = this.data.currentPlate;
        const cache = this._exportCache || (this._exportCache = Object.create(null));
        if (cache[idx]) { cb(cache[idx]); return; }
        const plate = this.plates[idx];
        const { width, height, grid } = plate;
        wx.showLoading({ title: loadingTitle || '生成中' });
        wx.createSelectorQuery()
            .select('#exportCanvas')
            .fields({ node: true })
            .exec((res) => {
                if (!res || !res[0] || !res[0].node) {
                    wx.hideLoading();
                    wx.showToast({ title: '生成失败', icon: 'none' });
                    return;
                }
                const canvas = res[0].node;
                const ctx = canvas.getContext('2d');
                const cell = EXPORT_CELL;
                const W = width * cell;
                const H = height * cell;
                canvas.width = W;
                canvas.height = H;
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, W, H);
                for (let y = 0; y < height; y++) {
                    for (let x = 0; x < width; x++) {
                        const c = grid[y * width + x];
                        const px = x * cell;
                        const py = y * cell;
                        if (c && !c.transparent) {
                            ctx.fillStyle = c.hex;
                            ctx.fillRect(px, py, cell, cell);
                        }
                        ctx.strokeStyle = 'rgba(0,0,0,0.15)';
                        ctx.lineWidth = 1;
                        ctx.strokeRect(px + 0.5, py + 0.5, cell - 1, cell - 1);
                        if (c && !c.transparent) {
                            const lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
                            ctx.fillStyle = lum > 140 ? '#000000' : '#ffffff';
                            ctx.font = Math.floor(cell * 0.28) + 'px sans-serif';
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            ctx.fillText(c.code, px + cell / 2, py + cell / 2);
                        }
                    }
                }
                wx.canvasToTempFilePath({
                    canvas: canvas,
                    success(r) {
                        wx.hideLoading();
                        const path = r.tempFilePath;
                        if (path) { cache[idx] = path; cb(path); }
                        else wx.showToast({ title: '生成失败', icon: 'none' });
                    },
                    fail() { wx.hideLoading(); wx.showToast({ title: '生成失败', icon: 'none' }); },
                });
            });
    },

    exportCurrent() {
        this.renderExportImage('导出中', (path) => this.saveToAlbum(path));
    },

    shareCurrent() {
        this.renderExportImage('准备分享中', (path) => {
            if (typeof wx.showShareImageMenu === 'function') {
                wx.showShareImageMenu({
                    path: path,
                    fail(err) {
                        const msg = (err && err.errMsg) || '';
                        if (msg.indexOf('cancel') >= 0) return;
                        wx.showModal({ title: '分享未完成', content: '可先点击「导出相册」保存图片后再手动发送给好友', showCancel: false });
                    },
                });
            } else {
                wx.previewImage({ current: path, urls: [path] });
            }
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

    renameWork() {
        if (!this.work) return;
        const that = this;
        wx.showModal({
            title: '重命名作品',
            editable: true,
            placeholderText: '输入作品名称',
            content: this.data.workName || '',
            confirmText: '保存',
            success(m) {
                if (!m.confirm) return;
                const next = (m.content || '').trim();
                if (!next) { wx.showToast({ title: '名称不能为空', icon: 'none' }); return; }
                const res = worksStore.WorksStore.rename(that.work.id, next);
                if (res.error) { wx.showToast({ title: '重命名失败', icon: 'none' }); return; }
                that.work.name = next;
                that.setData({ workName: next });
                wx.showToast({ title: '已重命名', icon: 'success' });
            },
        });
    },

    editWork() {
        if (!this.work) return;
        wx.navigateTo({ url: '/pages/studio/studio?mode=blank&workId=' + this.work.id + '&plate=' + (this.data.currentPlate || 0) });
    },

    deleteWork() {
        const that = this;
        const id = this.work.id;
        wx.showModal({
            title: '删除作品',
            content: '确定删除「' + this.data.workName + '」？',
            confirmText: '删除',
            success(m) {
                if (!m.confirm) return;
                const result = worksStore.WorksStore.remove(id);
                if (result.error) { wx.showToast({ title: '删除失败', icon: 'none' }); return; }
                wx.showToast({ title: '已删除', icon: 'success' });
                setTimeout(() => wx.navigateBack(), 600);
            },
        });
    },

    onShareAppMessage() {
        return {
            title: (this.data.workName || '我的拼豆图纸') + ' · 来看看我的拼豆作品！',
            path: '/pages/index/index',
            imageUrl: '/assets/brand/share-cover.jpg',
        };
    },

    onShareTimeline() {
        return {
            title: (this.data.workName || '我的拼豆图纸') + ' · 拼豆图纸设计',
            imageUrl: '/assets/brand/share-cover.jpg',
        };
    },
});
