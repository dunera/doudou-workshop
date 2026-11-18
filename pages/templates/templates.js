// 拼豆图纸设计 · 模板广场（分类浏览 / 预览 / 载入编辑 / 存作品 / 导出）
const templates = require('../../utils/templates.js');
const palette = require('../../utils/palette.js');
const worksStore = require('../../utils/works-store.js');
const TEMPLATE_PV = require('../../utils/template-pv.js').TEMPLATE_PV;

const MAX_PREVIEW = 64; // 缩略图最长边像素

Page({
    data: {
        categories: [],
        currentCat: 'cute',
        list: [], // {id,name,width,height,px,ph,cell}
    },

    onLoad() {
        try { wx.setNavigationBarColor({ frontColor: '#000000', backgroundColor: '#F8F3E9' }); } catch (e) { }
        this.setData({ categories: templates.CATEGORIES });
        this.loadCategory('cute');
    },

    loadCategory(catId) {
        const that = this;
        const items = templates.getByCategory(catId).map((t) => {
            const cell = Math.max(1, Math.floor(MAX_PREVIEW / Math.max(t.width, t.height)));
            return {
                id: t.id, name: t.name, width: t.width, height: t.height,
                px: t.width * cell, ph: t.height * cell, cell: cell,
                pv: TEMPLATE_PV[t.id] || '',
            };
        });
        this.setData({ currentCat: catId, list: items }, () => {
            that.renderPreviews();
        });
    },

    switchCat(e) {
        this.loadCategory(e.currentTarget.dataset.id);
    },

    // 预览改用 <image> + PNG 素材 ✓（canvas 原生层会闪烁 ✗、离开页面后残留 ✗）
    renderPreviews() { },

    onTapItem(e) {
        const id = e.currentTarget.dataset.id;
        const that = this;
        wx.showActionSheet({
            itemList: ['载入到画布编辑', '保存到作品库', '导出到相册'],
            success(r) {
                if (r.tapIndex === 0) {
                    // 载入到画布编辑 → 进工作室（空白模式 + 模板），不再跳旧的手绘页
                    wx.navigateTo({ url: '/pages/studio/studio?mode=blank&template=' + id });
                } else if (r.tapIndex === 1) {
                    that.saveTemplate(id);
                } else if (r.tapIndex === 2) {
                    that.exportTemplate(id);
                }
            },
        });
    },

    saveTemplate(id) {
        const t = templates.getTemplate(id);
        if (!t) return;
        const dec = templates.decodeTemplate(t);
        const colors = (palette.getPalette('MARD221') || { colors: [] }).colors;
        const mapped = {};
        const grid = dec.grid.map((cell) => {
            if (!cell) return null;
            if (!mapped[cell.hex]) {
                const rgb = palette.hexToRgb(cell.hex);
                let best = null, distance = Infinity;
                colors.forEach((color) => {
                    const d = Math.pow(color.r - rgb.r, 2) + Math.pow(color.g - rgb.g, 2) + Math.pow(color.b - rgb.b, 2);
                    if (d < distance) { distance = d; best = color; }
                });
                mapped[cell.hex] = best;
            }
            return mapped[cell.hex];
        });
        if (!colors.length) { wx.showToast({ title: '色板不可用', icon: 'none' }); return; }
        const work = {
            type: 'draw',
            name: '模板 · ' + t.name,
            paletteId: 'MARD221',
            beadSizeMm: 5,
            plates: [
                { name: t.name, width: dec.width, height: dec.height, grid: worksStore.encodeGrid(grid) },
            ],
        };
        const r = worksStore.WorksStore.create(work);
        if (r.error) wx.showToast({ title: '保存失败', icon: 'none' });
        else wx.showToast({ title: '已存入作品库' });
    },

    exportTemplate(id) {
        const that = this;
        const t = templates.getTemplate(id);
        const dec = templates.decodeTemplate(t);
        const cell = 20;
        wx.createSelectorQuery().in(this)
            .select('#exportCanvas')
            .fields({ node: true })
            .exec((res) => {
                if (!res || !res[0] || !res[0].node) {
                    wx.showToast({ title: '导出失败', icon: 'none' });
                    return;
                }
                const canvas = res[0].node;
                const ctx = canvas.getContext('2d');
                const W = dec.width * cell;
                const H = dec.height * cell;
                canvas.width = W;
                canvas.height = H;
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, W, H);
                const grid = dec.grid;
                for (let y = 0; y < dec.height; y++) {
                    for (let x = 0; x < dec.width; x++) {
                        const c = grid[y * dec.width + x];
                        const px = x * cell;
                        const py = y * cell;
                        if (c && !c.transparent) {
                            ctx.fillStyle = c.hex;
                            ctx.fillRect(px, py, cell, cell);
                        }
                        ctx.strokeStyle = 'rgba(0,0,0,0.15)';
                        ctx.lineWidth = 1;
                        ctx.strokeRect(px + 0.5, py + 0.5, cell - 1, cell - 1);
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
    onShareAppMessage() {
        return {
            title: '148 款拼豆热门模板（拉布布/蛋仔/无畏契约等），一键开拼！',
            path: '/pages/templates/templates',
            imageUrl: '/assets/brand/share-cover.jpg',
        };
    },
    onShareTimeline() {
        return {
            title: '拼豆模板广场 · 148 款潮玩与游戏像素图纸',
            imageUrl: '/assets/brand/share-cover.jpg',
        };
    },
});
