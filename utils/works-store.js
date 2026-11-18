// 本地作品 & 计时记录存储（纯本地，基于 wx.storage）
// 作品支持多分片（立体拆分）：plates 数组，每片含 width/height 与编码后的 grid 字符串

var WORKS_KEY = 'bead_works_v1';
var TIMERS_KEY = 'bead_timers_v1';

function genId() {
    return Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
}
// 写入前必须确认读到了完整的原数据，避免读取失败后以空集合覆盖用户数据。
function readForWrite(key, kind) {
    try {
        var value = wx.getStorageSync(key);
        if (value === '' || value === undefined || value === null) return kind === 'array' ? [] : {};
        if (kind === 'array' ? !Array.isArray(value) : (typeof value !== 'object' || Array.isArray(value))) return null;
        return kind === 'array' ? value.slice() : Object.assign({}, value);
    } catch (e) { return null; }
}

/* ---------- 作品 ---------- */
function readWorks() {
    try {
        var value = wx.getStorageSync(WORKS_KEY);
        return Array.isArray(value) ? value.filter(function (item) { return item && typeof item === 'object'; }) : [];
    } catch (e) {
        return [];
    }
}
function writeWorks(list) {
    try {
        wx.setStorageSync(WORKS_KEY, list);
        return null;
    } catch (e) {
        return 'CLIENT_EXCEPTION';
    }
}

var WorksStore = {
    list: function () {
        return readWorks();
    },
    get: function (id) {
        var list = readWorks();
        for (var i = 0; i < list.length; i++) {
            if (list[i].id === id) return list[i];
        }
        return null;
    },
    create: function (work) {
        var list = readForWrite(WORKS_KEY, 'array');
        if (!list) return { error: 'CLIENT_EXCEPTION' };
        work.id = genId();
        work.createdAt = Date.now();
        list.unshift(work);
        var err = writeWorks(list);
        return { data: work, error: err };
    },
    upsertByProject: function (projectId, work) {
        var list = readForWrite(WORKS_KEY, 'array');
        if (!list) return { error: 'CLIENT_EXCEPTION' };
        if (projectId) {
            for (var i = 0; i < list.length; i++) {
                if (list[i] && list[i].projectId === projectId) {
                    var updated = Object.assign({}, list[i], work, { id: list[i].id, createdAt: list[i].createdAt, updatedAt: Date.now() });
                    list.splice(i, 1);
                    list.unshift(updated);
                    return { data: updated, error: writeWorks(list), updated: true };
                }
            }
        }
        work.id = genId();
        work.createdAt = Date.now();
        list.unshift(work);
        return { data: work, error: writeWorks(list), updated: false };
    },
    remove: function (id) {
        var list = readForWrite(WORKS_KEY, 'array');
        if (!list) return { error: 'CLIENT_EXCEPTION' };
        var idx = -1;
        for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].id === id) { idx = i; break; }
        }
        if (idx < 0) return { error: 'NOT_FOUND' };
        list.splice(idx, 1);
        return { error: writeWorks(list) };
    },
    rename: function (id, name) {
        var list = readForWrite(WORKS_KEY, 'array');
        if (!list) return { error: 'CLIENT_EXCEPTION' };
        for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].id === id) {
                list[i] = Object.assign({}, list[i], { name: name, updatedAt: Date.now() });
                return { data: list[i], error: writeWorks(list) };
            }
        }
        return { error: 'NOT_FOUND' };
    },
};

/* ---------- 历史版本（按 studio 会话，独立于画廊作品） ---------- */
// 与 WorksStore 解耦：每次“保存版本”除进入画廊外，还会在这里留一份快照，支持回滚。
var VERSIONS_KEY = 'bead_versions_v1';
function readVersions() {
    try { return wx.getStorageSync(VERSIONS_KEY) || {}; } catch (e) { return {}; }
}
function writeVersions(obj) {
    try { wx.setStorageSync(VERSIONS_KEY, obj); return null; } catch (e) { return 'CLIENT_EXCEPTION'; }
}
var VersionStore = {
    list: function (sessionId) {
        var all = readVersions();
        var versions = all && all[sessionId];
        // 损坏或旧格式的缓存不能阻止工作室启动，也不要在读取时覆盖原始数据。
        return Array.isArray(versions) ? versions.filter(function (v) {
            return v && typeof v === 'object' && !Array.isArray(v);
        }) : [];
    },
    // 只读全量版本映射（调用方不得修改返回对象），用于一次性统计各会话版本数，避免逐个全量读取 storage
    all: function () {
        return readVersions();
    },
    get: function (sessionId, id) {
        var arr = this.list(sessionId);
        for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
        return null;
    },
    create: function (sessionId, version) {
        var all = readForWrite(VERSIONS_KEY, 'object');
        if (!all || (all[sessionId] != null && !Array.isArray(all[sessionId]))) return { error: 'CLIENT_EXCEPTION' };
        var arr = (all[sessionId] || []).slice();
        version.id = genId();
        version.createdAt = Date.now();
        arr.push(version);          // 追加到末尾（最新在最后）
        // 每会话最多保留 10 个版本快照（保留最新 10 个），超出丢弃最旧，防止大网格快照把 localStorage 撑爆
        while (arr.length > 10) arr.shift();
        all[sessionId] = arr;
        var err = writeVersions(all);
        return { data: version, error: err };
    },
    remove: function (sessionId, id) {
        var all = readForWrite(VERSIONS_KEY, 'object');
        if (!all || (all[sessionId] != null && !Array.isArray(all[sessionId]))) return { error: 'CLIENT_EXCEPTION' };
        var arr = (all[sessionId] || []).slice();
        var idx = -1;
        for (var i = 0; i < arr.length; i++) if (arr[i] && arr[i].id === id) { idx = i; break; }
        if (idx < 0) return { error: 'NOT_FOUND' };
        arr.splice(idx, 1);
        all[sessionId] = arr;
        return { error: writeVersions(all) };
    },
    clear: function (sessionId) {
        var all = readVersions();
        delete all[sessionId];
        writeVersions(all);
    },
};

/* ---------- 计时记录 ---------- */
function readTimers() {
    try {
        var value = wx.getStorageSync(TIMERS_KEY);
        return Array.isArray(value) ? value.filter(function (item) { return item && typeof item === 'object'; }) : [];
    } catch (e) {
        return [];
    }
}
function writeTimers(list) {
    try {
        wx.setStorageSync(TIMERS_KEY, list);
        return null;
    } catch (e) {
        return 'CLIENT_EXCEPTION';
    }
}

var TimerStore = {
    list: function () {
        return readTimers();
    },
    create: function (rec) {
        var list = readForWrite(TIMERS_KEY, 'array');
        if (!list) return { error: 'CLIENT_EXCEPTION' };
        rec.id = genId();
        rec.createdAt = Date.now();
        list.unshift(rec);
        var err = writeTimers(list);
        return { data: rec, error: err };
    },
    remove: function (id) {
        var list = readForWrite(TIMERS_KEY, 'array');
        if (!list) return { error: 'CLIENT_EXCEPTION' };
        var idx = -1;
        for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].id === id) { idx = i; break; }
        }
        if (idx < 0) return { error: 'NOT_FOUND' };
        list.splice(idx, 1);
        return { error: writeTimers(list) };
    },
};

/* ---------- grid 编解码 ---------- */
// 颜色对象数组 <-> 紧凑字符串（透明用 'T'）
function encodeGrid(grid) {
    var arr = [];
    for (var i = 0; i < grid.length; i++) {
        var c = grid[i];
        if (c && c.transparent) arr.push('T');
        else if (c && c.code) arr.push(c.code);
        else arr.push('T');
    }
    return arr.join(',');
}
function decodeGrid(str) {
    var parts = str.split(',');
    var grid = new Array(parts.length);
    for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (p === 'T' || p === '') {
            grid[i] = { transparent: true, code: 'T', name: '透明', hex: '#000000' };
        } else {
            grid[i] = { code: p };
        }
    }
    return grid;
}

module.exports = {
    WorksStore: WorksStore,
    VersionStore: VersionStore,
    TimerStore: TimerStore,
    encodeGrid: encodeGrid,
    decodeGrid: decodeGrid,
};
