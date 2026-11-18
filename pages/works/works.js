// 拼豆图纸设计 · 作品库
const worksStore = require('../../utils/works-store.js');
const palette = require('../../utils/palette.js');
const thumb = require('../../utils/thumb.js');

function fmtDate(d) {
    const p = (n) => (n < 10 ? '0' : '') + n;
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
        ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

Page({
    data: {
        allCount: 0,
        list: [],
        filterType: 'all', // all | studio | photo
        keyword: '',
    },

    onShow() {
        try { wx.setNavigationBarColor({ frontColor: '#000000', backgroundColor: '#F8F3E9' }); } catch (e) { }
        this.refresh();
    },

    refresh() {
        const raw = worksStore.WorksStore.list();
        const vAll = worksStore.VersionStore.all() || {};
        const cache = this._coverCache || (this._coverCache = Object.create(null));
        const allItems = raw.map((w) => {
            const plates = Array.isArray(w.plates) ? w.plates : [];
            const firstPlate = plates[0] || {};
            const stamp = w.updatedAt || w.createdAt || 0;
            const cacheKey = w.id + '_' + stamp;
            const cached = cache[cacheKey];
            return {
                id: w.id,
                cacheKey: cacheKey,
                name: w.name || '未命名图纸',
                rawType: w.type === 'photo' ? 'photo' : 'studio',
                typeLabel: w.type === 'photo' ? '图片' : '手绘',
                dims: (firstPlate.width && firstPlate.height) ? (firstPlate.width + '×' + firstPlate.height) : '',
                plateCount: plates.length,
                totalCount: cached ? cached.totalCount : 0,
                versionCount: (w.projectId && vAll[w.projectId]) ? vAll[w.projectId].length : 0,
                dateLabel: fmtDate(new Date(stamp || Date.now())),
                cover: cached ? cached.cover : '',
                _done: !!cached,
            };
        });
        this._rawMap = Object.create(null);
        for (let i = 0; i < raw.length; i++) this._rawMap[raw[i].id] = raw[i];
        this._allItems = allItems;
        this.applyFilters(() => {
            this._buildCovers();
        });
    },

    applyFilters(cb) {
        const { filterType, keyword } = this.data;
        const kw = (keyword || '').trim().toLowerCase();
        const filtered = (this._allItems || []).filter((it) => {
            if (filterType !== 'all' && it.rawType !== filterType) return false;
            if (kw && it.name.toLowerCase().indexOf(kw) < 0) return false;
            return true;
        });
        this.setData({ allCount: (this._allItems || []).length, list: filtered }, cb);
    },

    setFilter(e) {
        const t = e.currentTarget.dataset.t || 'all';
        if (t === this.data.filterType) return;
        this.setData({ filterType: t }, () => this.applyFilters(() => this._buildCovers()));
    },

    onSearchInput(e) {
        this.setData({ keyword: e.detail.value || '' }, () => this.applyFilters(() => this._buildCovers()));
    },

    clearSearch() {
        this.setData({ filterType: 'all', keyword: '' }, () => this.applyFilters(() => this._buildCovers()));
    },

    // 异步分片补算总数与缩略图：仅按索引局部更新未缓存项，避免全量 setData 闪烁
    _buildCovers() {
        const that = this;
        const token = (this._coverToken = (this._coverToken || 0) + 1);
        const list = this.data.list || [];
        const cache = this._coverCache || (this._coverCache = Object.create(null));
        const rawMap = this._rawMap || {};
        let i = 0;
        const BATCH = 3;
        const step = () => {
            if (token !== that._coverToken) return;
            const t0 = Date.now();
            let processed = 0;
            const patch = {};
            let hasPatch = false;
            while (i < list.length && processed < BATCH) {
                const entry = list[i];
                if (entry && !entry._done) {
                    const w = rawMap[entry.id];
                    let total = 0, cover = '';
                    if (w) {
                        const plates = Array.isArray(w.plates) ? w.plates : [];
                        const pal = palette.getPalette(w.paletteId) || { colors: [] };
                        const colorMap = {};
                        (pal.colors || []).forEach(c => { colorMap[c.code] = c.hex; });
                        const colorOf = (code) => colorMap[code] || (/^#[0-9a-f]{6}$/i.test(code) ? code : '#8FA3B3');
                        for (let p = 0; p < plates.length; p++) {
                            const pp = plates[p];
                            if (!pp || typeof pp.grid !== 'string') continue;
                            const cells = worksStore.decodeGrid(pp.grid);
                            for (let k = 0; k < cells.length; k++) { if (cells[k] && !cells[k].transparent) total++; }
                            if (!cover && pp.width && pp.height) {
                                const cellPx = Math.max(1, Math.min(3, Math.floor(120 / Math.max(pp.width, pp.height, 1))));
                                cover = thumb.gridToThumbUrl(cells, pp.width, pp.height, cellPx, colorOf);
                            }
                        }
                    }
                    cache[entry.cacheKey] = { totalCount: total, cover: cover };
                    entry.totalCount = total;
                    entry.cover = cover;
                    entry._done = true;
                    patch['list[' + i + '].totalCount'] = total;
                    patch['list[' + i + '].cover'] = cover;
                    patch['list[' + i + ']._done'] = true;
                    hasPatch = true;
                    processed++;
                }
                i++;
                if (Date.now() - t0 > 35) break;
            }
            if (hasPatch) that.setData(patch);
            if (i < list.length) setTimeout(step, 0);
        };
        setTimeout(step, 0);
    },

    openDetail(e) {
        const id = e.currentTarget.dataset.id;
        wx.navigateTo({ url: '/pages/work-detail/work-detail?id=' + id });
    },

    editWork(e) {
        const id = e.currentTarget.dataset.id;
        wx.navigateTo({ url: '/pages/studio/studio?mode=blank&workId=' + id });
    },

    renameWork(e) {
        const id = e.currentTarget.dataset.id;
        const curName = e.currentTarget.dataset.name || '';
        const that = this;
        wx.showModal({
            title: '重命名作品',
            editable: true,
            placeholderText: '输入作品名称',
            content: curName,
            confirmText: '保存',
            success(m) {
                if (!m.confirm) return;
                const next = (m.content || '').trim();
                if (!next) { wx.showToast({ title: '名称不能为空', icon: 'none' }); return; }
                const res = worksStore.WorksStore.rename(id, next);
                if (res.error) { wx.showToast({ title: '重命名失败', icon: 'none' }); return; }
                wx.showToast({ title: '已重命名', icon: 'success' });
                that.refresh();
            },
        });
    },

    deleteWork(e) {
        const id = e.currentTarget.dataset.id;
        const name = e.currentTarget.dataset.name || '该作品';
        const that = this;
        wx.showModal({
            title: '删除作品',
            content: '确定删除「' + name + '」？',
            confirmText: '删除',
            success(m) {
                if (!m.confirm) return;
                const result = worksStore.WorksStore.remove(id);
                if (result.error) { wx.showToast({ title: '删除失败', icon: 'none' }); return; }
                wx.showToast({ title: '已删除', icon: 'success' });
                that.refresh();
            },
        });
    },

    goPhoto() { wx.navigateTo({ url: '/pages/studio/studio?mode=image' }); },
    goDraw() { wx.navigateTo({ url: '/pages/studio/studio?mode=blank' }); },
});
