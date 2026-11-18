// 拼豆图纸设计 · 拼豆计时器（正计时 / 计次 / 备注 / 记录存档）
const timerStore = require('../../utils/works-store.js');

function fmt(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const p = (n) => (n < 10 ? '0' : '') + n;
    return p(h) + ':' + p(m) + ':' + p(s);
}

function fmtDate(d) {
    const p = (n) => (n < 10 ? '0' : '') + n;
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
        ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

// ===== 豆子像素时钟 =====
// 5×7 像素字：每个「1」渲染成一颗豆子 → 时间是用拼豆拼出来的
var BEAD_FONT = {
    '0': ['01110','10001','10011','10101','11001','10001','01110'],
    '1': ['00100','01100','00100','00100','00100','00100','01110'],
    '2': ['01110','10001','00001','00010','00100','01000','11111'],
    '3': ['11111','00010','00100','00010','00001','10001','01110'],
    '4': ['00010','00110','01010','10010','11111','00010','00010'],
    '5': ['11111','10000','11110','00001','00001','10001','01110'],
    '6': ['00110','01000','10000','11110','10001','10001','01110'],
    '7': ['11111','00001','00010','00100','01000','01000','01000'],
    '8': ['01110','10001','10001','01110','10001','10001','01110'],
    '9': ['01110','10001','10001','01111','00001','00010','01100'],
    ':': ['00000','00100','00100','00000','00100','00100','00000'],
};
// 时间串占多少格（数字 5 格宽 + 1 格间隔；冒号 1 格宽 + 1 格间隔）
// 「00:00:00」= 6 个数字 × 6 + 2 个冒号 × 2 = 40 格
function clockCells(str) {
    var n = 0;
    str = String(str || '00:00:00');
    for (var i = 0; i < str.length; i++) n += (str[i] === ':' ? 1 : 5) + 1;
    return n;
}

// 豆子直径占一格的比例（留一点缝，才看得出是一颗颗豆子）
var BEAD_RATIO = 0.76;

// 时间串 → 豆子位置（**全部百分比**：容器宽 100%，任何屏宽都刚好放下 ✓）
function buildClock(str) {
    var beads = [], x = 0, total = 0;
    str = String(str || '00:00:00');
    for (var i = 0; i < str.length; i++) total += (str[i] === ':' ? 1 : 5) + 1;
    for (var j = 0; j < str.length; j++) {
        var ch = str[j];
        var rows = BEAD_FONT[ch] || BEAD_FONT['0'];
        var cw = (ch === ':') ? 1 : 5;
        for (var r = 0; r < rows.length; r++) {
            for (var c = 0; c < rows[r].length; c++) {
                if (rows[r][c] !== '1') continue;
                beads.push({
                    id: beads.length,
                    l: (x + c) / total * 100,           // 左（占容器宽 %）
                    t: r / 7 * 100,                       // 上（占容器高 %）
                    w: BEAD_RATIO / total * 100,          // 宽（占容器宽 %）
                    h: BEAD_RATIO / 7 * 100,             // 高（占容器高 %）
                });
            }
        }
        x += cw + 1;
    }
    return { clockBeads: beads };
}

// 豆子直径占一格的比例（留一点缝，才看得出是一颗颗豆子）

// 按卡片实际宽度自适应豆子大小（写死格距会在窄屏上溢出）



Page({
    data: {
        display: '00:00:00',
        clockBeads: [],
        running: false,
        hasElapsed: false,
        laps: [],
        note: '',
        quickNotes: ['底板轮廓', '大面积填色', '熨烫定型', '立体组装'],
        history: [],
        totalDurationLabel: '0分钟',
    },

    onLoad() {
        this.setData(buildClock('00:00:00'));
        try { wx.setNavigationBarColor({ frontColor: '#000000', backgroundColor: '#F8F3E9' }); } catch (e) { }
        this.running = false;
        this.startTs = 0;
        this.accum = 0;     // 暂停前累计秒
        this.lapBase = 0;   // 上次计次时的累计秒
        this.timerId = null;
        this.refreshHistory();
    },

    onUnload() {
        this.clearTimer();
    },

    onHide() {
        // 离开页面时停止走动，避免后台空转（数据已保留，可再次开始）
        if (this.running) this.pause();
    },

    clearTimer() {
        if (this.timerId) {
            clearInterval(this.timerId);
            this.timerId = null;
        }
    },

    currentSec() {
        let sec = this.accum;
        if (this.running) sec += (Date.now() - this.startTs) / 1000;
        return sec;
    },

    start() {
        if (this.running) return;
        this.running = true;
        this.startTs = Date.now();
        this.clearTimer();
        const that = this;
        this.timerId = setInterval(() => {
            const label = fmt(that.currentSec());
            if (label === that.data.display) return;
            const clk = buildClock(label);
            that.setData({ display: label, clockBeads: clk.clockBeads });
        }, 250);
        const label0 = fmt(this.currentSec());
        const clk0 = buildClock(label0);
        this.setData({ running: true, hasElapsed: true, display: label0, clockBeads: clk0.clockBeads });
    },

    pause() {
        if (!this.running) return;
        this.accum += (Date.now() - this.startTs) / 1000;
        this.running = false;
        this.clearTimer();
        const label = fmt(this.accum);
        const clk = buildClock(label);
        this.setData({ running: false, hasElapsed: this.accum >= 1, display: label, clockBeads: clk.clockBeads });
    },

    toggle() {
        if (this.running) this.pause();
        else this.start();
    },

    reset() {
        this.clearTimer();
        this.running = false;
        this.accum = 0;
        this.lapBase = 0;
        const clk = buildClock('00:00:00');
        this.setData({ running: false, hasElapsed: false, display: '00:00:00', laps: [], clockBeads: clk.clockBeads });
    },

    lap() {
        if (!this.running) {
            wx.showToast({ title: '请先开始计时', icon: 'none' });
            return;
        }
        const total = this.currentSec();
        const duration = total - this.lapBase;
        this.lapBase = total;
        const laps = this.data.laps.concat([{
            idx: this.data.laps.length + 1,
            duration: duration,
            durationLabel: fmt(duration),
            total: total,
            totalLabel: fmt(total),
        }]);
        this.setData({ laps: laps });
    },

    onNoteInput(e) {
        this.setData({ note: e.detail.value });
    },

    addQuickNote(e) {
        const tag = e.currentTarget.dataset.tag;
        if (!tag) return;
        const cur = (this.data.note || '').trim();
        if (cur.indexOf(tag) >= 0) return;
        this.setData({ note: cur ? cur + ' · ' + tag : tag });
    },

    saveRecord() {
        const sec = this.currentSec();
        if (sec < 1) {
            wx.showToast({ title: '计时为 0，无法保存', icon: 'none' });
            return;
        }
        const rec = {
            durationSec: Math.round(sec),
            durationLabel: fmt(sec),
            note: (this.data.note || '').trim(),
            lapCount: this.data.laps.length,
            createdAt: Date.now(),
            dateLabel: fmtDate(new Date()),
        };
        const r = timerStore.TimerStore.create(rec);
        if (r.error) {
            wx.showToast({ title: '保存失败', icon: 'none' });
        } else {
            wx.showToast({ title: '已保存记录' });
            this.refreshHistory();
        }
    },

    refreshHistory() {
        const raw = timerStore.TimerStore.list();
        let totalSec = 0;
        const history = raw.map((r) => {
            totalSec += Number(r.durationSec) || 0;
            return {
                id: r.id,
                durationLabel: r.durationLabel || fmt(r.durationSec || 0),
                note: r.note || '',
                lapCount: r.lapCount || 0,
                dateLabel: r.dateLabel || fmtDate(new Date(r.createdAt)),
            };
        });
        const totalMin = Math.floor(totalSec / 60);
        const totalH = Math.floor(totalMin / 60);
        const remMin = totalMin % 60;
        let totalDurationLabel = totalMin + ' 分钟';
        if (totalH > 0) totalDurationLabel = totalH + ' 小时 ' + remMin + ' 分';
        else if (totalSec > 0 && totalMin === 0) totalDurationLabel = totalSec + ' 秒';
        this.setData({ history: history, totalDurationLabel: totalDurationLabel });
    },

    deleteRecord(e) {
        const id = e.currentTarget.dataset.id;
        const that = this;
        wx.showModal({
            title: '删除记录',
            content: '确定删除该计时记录？',
            confirmText: '删除',
            success(m) {
                if (!m.confirm) return;
                const result = timerStore.TimerStore.remove(id);
                if (result.error) { wx.showToast({ title: '删除失败', icon: 'none' }); return; }
                that.refreshHistory();
            },
        });
    },
});
