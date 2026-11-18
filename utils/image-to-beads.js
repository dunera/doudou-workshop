// 图片转拼豆核心引擎：像素化采样 + RGB 欧氏距离色号匹配 + 用量统计
// 纯逻辑，不依赖页面；页面负责 Canvas 取色后把 ImageData 交进来。

var PALETTE = require('./palette.js');

var TRANSPARENT = { code: 'TRANSPARENT', name: '透明', hex: '#000000', r: 0, g: 0, b: 0, transparent: true };

/**
 * 在色板中找与 (r,g,b) 欧氏距离最近的色。
 * colors: 色板颜色数组（含 r/g/b）
 */
function matchColor(r, g, b, colors) {
    var best = null;
    var bestDist = Infinity;
    for (var i = 0; i < colors.length; i++) {
        var c = colors[i];
        var dr = r - c.r;
        var dg = g - c.g;
        var db = b - c.b;
        var dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) {
            bestDist = dist;
            best = c;
        }
    }
    return best;
}

function dist2(a, b) {
    var dr = a[0] - b[0];
    var dg = a[1] - b[1];
    var db = a[2] - b[2];
    return dr * dr + dg * dg + db * db;
}

/* ---------- 感知色彩空间：sRGB → CIE Lab ---------- */
// 裸 RGB 欧氏距离不符合人眼感知，容易出现「色相对但明度差很远」的错配（表现为发灰、发糊）。
// Lab 空间明度与色度分离，用 ΔE 匹配出来的色号更贴近肉眼观感。
function rgbToLab(r, g, b) {
    var R = r / 255, G = g / 255, B = b / 255;
    R = R > 0.04045 ? Math.pow((R + 0.055) / 1.055, 2.4) : R / 12.92;
    G = G > 0.04045 ? Math.pow((G + 0.055) / 1.055, 2.4) : G / 12.92;
    B = B > 0.04045 ? Math.pow((B + 0.055) / 1.055, 2.4) : B / 12.92;
    // sRGB(D65) → XYZ
    var X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
    var Y = (R * 0.2126 + G * 0.7152 + B * 0.0722);
    var Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
    function f(t) { return t > 0.008856 ? Math.pow(t, 1 / 3) : (7.787 * t + 16 / 116); }
    var fx = f(X), fy = f(Y), fz = f(Z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

// 色板 Lab 缓存：色板不变时只算一次，避免逐像素重复转换（48×48 × 上百色 = 数万次）
var _labCache = {};
function paletteLab(paletteId, colors) {
    var hit = _labCache[paletteId];
    if (hit && hit.length === colors.length) return hit;
    var arr = new Array(colors.length);
    for (var i = 0; i < colors.length; i++) {
        arr[i] = { c: colors[i], lab: rgbToLab(colors[i].r, colors[i].g, colors[i].b) };
    }
    _labCache[paletteId] = arr;
    return arr;
}

// 对非中性色做适度鲜艳度提振（保持黑白灰不变），避免聚类平均后落豆发灰偏淡
function boostLabChroma(lab, gain) {
    var c = Math.hypot(lab[1], lab[2]);
    if (c <= 8) return lab;
    var k = gain || 1.14;
    return [lab[0], lab[1] * k, lab[2] * k];
}

// 按 CIEDE2000 ΔE 找最接近的色号下标（lab 为目标色的 Lab）
function matchColorLabIdx(lab, palLab) {
    var target = boostLabChroma(lab, 1.14);
    var best = 0;
    var bestD = Infinity;
    for (var i = 0; i < palLab.length; i++) {
        var d = deltaE2000(target, palLab[i].lab);
        if (d < bestD) { bestD = d; best = i; }
    }
    return best;
}

// 按 CIEDE2000 ΔE 找最接近的色号（lab 为目标色的 Lab）
function matchColorLab(lab, palLab) {
    return palLab[matchColorLabIdx(lab, palLab)].c;
}

// CIEDE2000 感知色差，与参考 HTML 的色板匹配尺度一致。
function deltaE2000(x, y) {
    var L1=x[0],a1=x[1],b1=x[2],L2=y[0],a2=y[1],b2=y[2];
    var C1=Math.sqrt(a1*a1+b1*b1), C2=Math.sqrt(a2*a2+b2*b2), Cb=(C1+C2)/2;
    var G=0.5*(1-Math.sqrt(Math.pow(Cb,7)/(Math.pow(Cb,7)+Math.pow(25,7))));
    var ap1=(1+G)*a1, ap2=(1+G)*a2, Cp1=Math.hypot(ap1,b1), Cp2=Math.hypot(ap2,b2);
    var h1=(Math.atan2(b1,ap1)*180/Math.PI+360)%360, h2=(Math.atan2(b2,ap2)*180/Math.PI+360)%360;
    var dL=L2-L1, dC=Cp2-Cp1, dh=h2-h1;
    if(Cp1*Cp2===0) dh=0; else if(dh>180) dh-=360; else if(dh< -180) dh+=360;
    var dH=2*Math.sqrt(Cp1*Cp2)*Math.sin(dh*Math.PI/360), Lb=(L1+L2)/2, Cpb=(Cp1+Cp2)/2;
    var hb;
    if(Cp1*Cp2===0) hb=h1+h2;
    else if(Math.abs(h1-h2)<=180) hb=(h1+h2)/2;
    else hb=(h1+h2+(h1+h2<360?360:-360))/2;
    var T=1-0.17*Math.cos((hb-30)*Math.PI/180)+0.24*Math.cos(2*hb*Math.PI/180)+0.32*Math.cos((3*hb+6)*Math.PI/180)-0.20*Math.cos((4*hb-63)*Math.PI/180);
    var dTheta=30*Math.exp(-Math.pow((hb-275)/25,2)), Rc=2*Math.sqrt(Math.pow(Cpb,7)/(Math.pow(Cpb,7)+Math.pow(25,7)));
    var Sl=1+0.015*Math.pow(Lb-50,2)/Math.sqrt(20+Math.pow(Lb-50,2)), Sc=1+0.045*Cpb, Sh=1+0.015*Cpb*T;
    var Rt=-Math.sin(2*dTheta*Math.PI/180)*Rc;
    var qL=dL/Sl,qC=dC/Sc,qH=dH/Sh;
    return Math.sqrt(Math.max(0,qL*qL+qC*qC+qH*qH+Rt*qC*qH));
}

/**
 * k-means 颜色量化：把像素聚成 n 类，返回每个像素的聚类下标与聚类中心。
 * pixels: [[r,g,b], ...]
 */
function kmeansQuantize(pixels, n, iterations) {
    var len = pixels.length;
    if (len === 0) return { labels: [], centroids: [] };
    if (n <= 1) return { labels: pixels.map(function () { return 0; }), centroids: [avg(pixels)] };
    if (n >= len) {
        return { labels: pixels.map(function (_, i) { return i; }), centroids: pixels.slice() };
    }
    // 初始化：选第一个，之后每次选距已选中心最远的点作为新中心（k-means++ 简化版）
    var centroids = [pixels[0].slice()];
    while (centroids.length < n) {
        var bestD = -1, bestI = 0;
        for (var i = 0; i < len; i++) {
            var minD = Infinity;
            for (var k = 0; k < centroids.length; k++) {
                var d = dist2(pixels[i], centroids[k]);
                if (d < minD) minD = d;
            }
            if (minD > bestD) { bestD = minD; bestI = i; }
        }
        centroids.push(pixels[bestI].slice());
    }
    var labels = new Array(len);
    var iters = iterations || 10;
    for (var it = 0; it < iters; it++) {
        for (var p = 0; p < len; p++) {
            var bk = 0, bd = Infinity;
            for (var c = 0; c < centroids.length; c++) {
                var dd = dist2(pixels[p], centroids[c]);
                if (dd < bd) { bd = dd; bk = c; }
            }
            labels[p] = bk;
        }
        var sums = centroids.map(function () { return [0, 0, 0, 0]; });
        for (var q = 0; q < len; q++) {
            var kk = labels[q];
            sums[kk][0] += pixels[q][0];
            sums[kk][1] += pixels[q][1];
            sums[kk][2] += pixels[q][2];
            sums[kk][3] += 1;
        }
        for (var c2 = 0; c2 < centroids.length; c2++) {
            if (sums[c2][3] > 0) {
                // 不取整：Lab 是浮点空间，取整会引入误差（RGB 场景取整也非必需）
                centroids[c2] = [
                    sums[c2][0] / sums[c2][3],
                    sums[c2][1] / sums[c2][3],
                    sums[c2][2] / sums[c2][3],
                ];
            }
        }
    }
    return { labels: labels, centroids: centroids };
}

function avg(pixels) {
    var r = 0, g = 0, b = 0;
    for (var i = 0; i < pixels.length; i++) { r += pixels[i][0]; g += pixels[i][1]; b += pixels[i][2]; }
    var n = pixels.length || 1;
    return [r / n, g / n, b / n];
}

/**
 * 由取色 canvas 的 ImageData 生成拼豆网格与分色统计。
 * @param {Uint8ClampedArray} data  getImageData(...).data
 * @param {number} gridW  网格列数
 * @param {number} gridH  网格行数
 * @param {string} paletteId  色板 id：artkal / hama / perler
 * @param {number} [budget]  颜色数量预算（0 或不传 = 不量化，直接用全色板匹配）
 * @returns {{
 *   grid: Array, width: number, height: number,
 *   counts: Array, totalCount: number, paletteName: string, colorCount: number
 * }}
 */
function convertImageData(data, gridW, gridH, paletteId, budget) {
    var pal = PALETTE.getPalette(paletteId);
    if (!pal) {
        throw new Error('未知色板: ' + paletteId);
    }
    var colors = pal.colors;

    // 色板 Lab（带缓存，只算一次）
    var palLab = paletteLab(paletteId, colors);

    // 先收集不透明像素（同时转成 Lab），供可选的颜色量化
    var opaqueLab = [];
    var order = []; // 与 grid 同序的下标（仅不透明）
    var grid = new Array(gridW * gridH);
    for (var y = 0; y < gridH; y++) {
        for (var x = 0; x < gridW; x++) {
            var di = (y * gridW + x) * 4;
            var a = data[di + 3];
            if (a < 128) {
                grid[y * gridW + x] = TRANSPARENT;
            } else {
                order.push(y * gridW + x);
                opaqueLab.push(rgbToLab(data[di], data[di + 1], data[di + 2]));
            }
        }
    }

    // 颜色数量预算：在 Lab 空间聚类（感知均匀，比 RGB 更贴合人眼），再按 ΔE 映射色板
    var useBudget = budget && budget >= 2 && budget < opaqueLab.length;
    var reduced = null; // 预算量化后，每个输入像素对应的聚类色板色
    if (useBudget) {
        var q = kmeansQuantize(opaqueLab, budget, 12);
        // HTML 流程先把颜色档位中心映射到色板，再将网格像素归到中心色；
        // 不能逐像素独立找色，否则最终使用色数会超过预算且邻近色会碎裂。
        var centerColors = q.centroids.map(function (center) { return matchColorLab(center, palLab); });
        reduced = q.labels.map(function (l) { return centerColors[l]; });
    }

    var total = 0;
    var countMap = {};
    for (var oi = 0; oi < order.length; oi++) {
        var gi = order[oi];
        var cell = reduced ? reduced[oi] : matchColorLab(opaqueLab[oi], palLab);
        grid[gi] = cell;
        total++;
        if (!countMap[cell.code]) {
            countMap[cell.code] = {
                code: cell.code,
                name: cell.name,
                hex: cell.hex,
                transparent: !!cell.transparent,
                count: 0,
            };
        }
        countMap[cell.code].count++;
    }

    var counts = Object.keys(countMap).map(function (k) { return countMap[k]; });
    counts.sort(function (a, b) { return b.count - a.count; });
    var realTotal = total || 1;
    counts.forEach(function (c) {
        c.percent = total ? Math.round((c.count / realTotal) * 1000) / 10 : 0;
    });
    var colorCount = counts.filter(function (c) { return !c.transparent; }).length;

    return {
        grid: grid,
        width: gridW,
        height: gridH,
        counts: counts,
        totalCount: total,
        colorCount: colorCount,
        paletteName: pal.name,
    };
}

/* ---------- 高光分票修正 & 描边断口补齐（完全对齐参考 HTML） ---------- */
var HL_FAMILY_DE = 16, HL_BRIGHT_L = 20, HL_OUTLINE_L = 20;
function highlightFix(win, pools, palLab, used) {
    var K = used.length;
    if (!K) return win;
    var pos = new Map();
    for (var i = 0; i < K; i++) pos.set(used[i], i);
    var L = new Float64Array(K);
    for (var i2 = 0; i2 < K; i2++) L[i2] = palLab[used[i2]].lab[0];
    var same = new Array(K);
    for (var a = 0; a < K; a++) {
        same[a] = new Uint8Array(K);
        for (var b = 0; b < K; b++) {
            same[a][b] = deltaE2000(palLab[used[a]].lab, palLab[used[b]].lab) < HL_FAMILY_DE ? 1 : 0;
        }
    }
    var H = win.length, W = H ? win[0].length : 0;
    var out = win.map(function (r) { return r.slice(); });
    var share = new Float64Array(K), fam = new Float64Array(K), cnt = new Int32Array(K);
    for (var y = 0; y < H; y++) {
        for (var x = 0; x < W; x++) {
            var g = win[y][x], c = pools[y][x];
            if (g < 0 || !c) continue;
            var gi = pos.get(g);
            if (L[gi] < HL_OUTLINE_L) continue;
            cnt.fill(0);
            var any = false;
            for (var dy = -1; dy <= 1; dy++) {
                for (var dx = -1; dx <= 1; dx++) {
                    if (!dy && !dx) continue;
                    var row = win[y + dy];
                    var v = row ? row[x + dx] : undefined;
                    if (v !== undefined && v >= 0) { cnt[pos.get(v)]++; any = true; }
                }
            }
            if (!any) continue;
            var mode = 0;
            for (var m = 1; m < K; m++) if (cnt[m] > cnt[mode]) mode = m;
            var total = c.bg;
            c.pool.forEach(function (w) { total += w; });
            share.fill(0);
            c.pool.forEach(function (w, t) { share[pos.get(t)] = w / Math.max(total, 1e-9); });
            for (var i3 = 0; i3 < K; i3++) {
                var s = 0;
                for (var j = 0; j < K; j++) if (same[i3][j]) s += share[j];
                fam[i3] = s;
            }
            var best = -1, bestScore = 0;
            for (var i4 = 0; i4 < K; i4++) {
                if (same[i4][gi] || fam[i4] <= fam[gi]) continue;
                var rep = -1, rs = -1;
                for (var j2 = 0; j2 < K; j2++) {
                    if (same[i4][j2] && share[j2] > rs) { rs = share[j2]; rep = j2; }
                }
                if (rep < 0 || L[rep] < L[gi] + HL_BRIGHT_L || L[rep] < L[mode] + HL_BRIGHT_L) continue;
                if (fam[i4] > bestScore) { bestScore = fam[i4]; best = rep; }
            }
            if (best >= 0) out[y][x] = used[best];
        }
    }
    return out;
}

var OL_FAMILY_DE = 22, OL_MIN_RING = 0.4, OL_MIN_LIFT = 1.3, OL_PAIR = 0.1, OL_RECOLOR = 0.2, OL_EXTRA_RING = 0.1;
function outlineFix(win, pools, palLab, used, target, ring, ringAll) {
    if (!ring || !ringAll || !used.length) return win;
    var K = used.length, pos = new Map();
    for (var i = 0; i < K; i++) pos.set(used[i], i + 1);
    var rc = new Float64Array(K + 1), gc = new Float64Array(K + 1);
    for (var k = 1; k < ring.length; k++) {
        var j = pos.get(target[k - 1]);
        if (j) { rc[j] += ring[k]; gc[j] += ringAll[k] || 0; }
    }
    var rs = 0, gs = 0, top = 1;
    for (var j2 = 1; j2 <= K; j2++) { rs += rc[j2]; gs += gc[j2]; if (rc[j2] > rc[top]) top = j2; }
    if (rs <= 0 || gs <= 0) return win;
    var fam = new Uint8Array(K + 1);
    var r = 0, gl = 0;
    for (var j3 = 1; j3 <= K; j3++) {
        if (deltaE2000(palLab[used[top - 1]].lab, palLab[used[j3 - 1]].lab) < OL_FAMILY_DE) {
            fam[j3] = 1; r += rc[j3]; gl += gc[j3];
        }
    }
    if (r / rs < OL_MIN_RING || r / rs < OL_MIN_LIFT * gl / gs) return win;
    var extra = [];
    for (var c = 1; c <= K; c++) {
        if (!fam[c] && rc[c] / rs >= OL_EXTRA_RING && rc[c] / rs >= OL_MIN_LIFT * gc[c] / gs) extra.push(c);
    }
    for (var ei = 0; ei < extra.length; ei++) {
        var ec = extra[ei];
        for (var j4 = 1; j4 <= K; j4++) {
            if (deltaE2000(palLab[used[ec - 1]].lab, palLab[used[j4 - 1]].lab) < OL_FAMILY_DE) fam[j4] = 1;
        }
    }
    var H = win.length, W = H ? win[0].length : 0, N = H * W;
    var g = new Int32Array(N), osh = new Float64Array(N), best = new Int32Array(N);
    for (var y = 0; y < H; y++) {
        for (var x = 0; x < W; x++) {
            var idx = y * W + x, v = win[y][x], cell = pools[y][x];
            g[idx] = v < 0 ? 0 : pos.get(v);
            if (!cell) continue;
            var total = cell.bg;
            cell.pool.forEach(function (w) { total += w; });
            var sh = new Float64Array(K + 1);
            cell.pool.forEach(function (w, t) { sh[pos.get(t)] = w / Math.max(total, 1e-9); });
            var o = 0, bk = 0, bv = -1;
            for (var j5 = 1; j5 <= K; j5++) if (fam[j5]) { o += sh[j5]; if (sh[j5] > bv) { bv = sh[j5]; bk = j5; } }
            osh[idx] = Math.round(o * 1e9) / 1e9; best[idx] = bk;
        }
    }
    for (var i2 = 0; i2 < N; i2++) if (!best[i2]) { for (var j6 = 1; j6 <= K; j6++) if (fam[j6]) { best[i2] = j6; break; } }
    var inb = function (yy, xx) { return yy >= 0 && yy < H && xx >= 0 && xx < W; };
    var isO = function (yy, xx) { return inb(yy, xx) && g[yy * W + xx] > 0 && fam[g[yy * W + xx]] === 1; };
    var solid = function (yy, xx) { return inb(yy, xx) && g[yy * W + xx] > 0 && !fam[g[yy * W + xx]]; };
    var N4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    var flood = function () {
        var o = new Uint8Array(N), st = [], cnt = 0;
        var push = function (t) { if (g[t] === 0 && !o[t]) { o[t] = 1; st.push(t); cnt++; } };
        for (var xx = 0; xx < W; xx++) { push(xx); push((H - 1) * W + xx); }
        for (var yy = 0; yy < H; yy++) { push(yy * W); push(yy * W + W - 1); }
        while (st.length) {
            var t = st.pop(), cy = (t / W) | 0, cx = t % W;
            for (var d = 0; d < 4; d++) {
                var ny = cy + N4[d][0], nx = cx + N4[d][1];
                if (inb(ny, nx)) push(ny * W + nx);
            }
        }
        return [o, cnt];
    };
    var fl = flood(), out = fl[0], outCount = fl[1];
    var isOut = function (yy, xx) { return !inb(yy, xx) || out[yy * W + xx] === 1; };
    var onRim = function (yy, xx) {
        for (var d = 0; d < 4; d++) if (isOut(yy + N4[d][0], xx + N4[d][1])) return true;
        return false;
    };
    var offs = [[-1, -1], [-1, 0], [0, -1], [0, 0]];
    var block2 = function (yy, xx) {
        for (var i3 = 0; i3 < 4; i3++) {
            var oy = offs[i3][0], ox = offs[i3][1];
            if (isO(yy + oy, xx + ox) && isO(yy + oy + 1, xx + ox) && isO(yy + oy, xx + ox + 1) && isO(yy + oy + 1, xx + ox + 1)) return true;
        }
        return false;
    };
    var apply = function (yy, xx) {
        var keep = [];
        for (var y2 = yy - 1; y2 <= yy + 1; y2++) for (var x2 = xx - 1; x2 <= xx + 1; x2++) {
            if (isO(y2, x2) && onRim(y2, x2)) keep.push([y2, x2]);
        }
        var t = yy * W + xx, old = g[t];
        g[t] = best[t];
        if (old === 0) {
            var f2 = flood();
            if (f2[1] !== outCount - 1) { g[t] = old; return 0; }
            out = f2[0]; outCount = f2[1];
        }
        var broke = !onRim(yy, xx) || block2(yy, xx);
        if (!broke) {
            for (var ki = 0; ki < keep.length; ki++) if (!onRim(keep[ki][0], keep[ki][1])) { broke = true; break; }
        }
        if (broke) {
            g[t] = old;
            if (old === 0) { var f3 = flood(); out = f3[0]; outCount = f3[1]; }
            return 0;
        }
        return 1;
    };
    var pairs = [];
    for (var py = 0; py < H; py++) for (var px = 0; px < W; px++) {
        if (!out[py * W + px]) continue;
        for (var d = 0; d < 4; d++) {
            var fy = py + N4[d][0], fx = px + N4[d][1];
            if (solid(fy, fx) && osh[py * W + px] + osh[fy * W + fx] >= OL_PAIR) {
                pairs.push([osh[py * W + px] + osh[fy * W + fx], py, px, fy, fx]);
            }
        }
    }
    pairs.sort(function (a, b) { return b[0] - a[0]; });
    for (var pi = 0; pi < pairs.length; pi++) {
        var ey = pairs[pi][1], ex = pairs[pi][2], fy2 = pairs[pi][3], fx2 = pairs[pi][4];
        if (!out[ey * W + ex] || !solid(fy2, fx2)) continue;
        var intoFill = osh[fy2 * W + fx2] > osh[ey * W + ex];
        if (intoFill && isO(2 * fy2 - ey, 2 * fx2 - ex)) continue;
        if (intoFill) apply(fy2, fx2); else apply(ey, ex);
    }
    var order = [];
    for (var oy = 0; oy < H; oy++) for (var ox = 0; ox < W; ox++) {
        if (solid(oy, ox) && onRim(oy, ox) && osh[oy * W + ox] >= OL_RECOLOR) order.push([osh[oy * W + ox], oy, ox]);
    }
    order.sort(function (a, b) { return b[0] - a[0]; });
    for (var oi = 0; oi < order.length; oi++) {
        var ry = order[oi][1], rx = order[oi][2];
        if (!solid(ry, rx)) continue;
        var outward = [];
        for (var d2 = 0; d2 < 4; d2++) if (isOut(ry + N4[d2][0], rx + N4[d2][1])) outward.push(N4[d2]);
        if (!outward.length) continue;
        var hasInner = false;
        for (var d3 = 0; d3 < outward.length; d3++) if (isO(ry - outward[d3][0], rx - outward[d3][1])) { hasInner = true; break; }
        if (hasInner) continue;
        apply(ry, rx);
    }
    var res = new Array(H);
    for (var gy = 0; gy < H; gy++) {
        res[gy] = new Array(W);
        for (var gx = 0; gx < W; gx++) {
            var gv = g[gy * W + gx];
            res[gy][gx] = gv ? used[gv - 1] : -1;
        }
    }
    return res;
}

/**
 * 加权 k-means++ 颜色量化：按 sqrt(频次) 加权，避免大面积底色挤掉小面积点缀色。
 * buckets: [{ lab: [L,a,b], weight: number }, ...]
 */
function kmeansWeighted(buckets, n, iterations) {
    var len = buckets.length;
    if (len === 0) return { centroids: [] };
    if (n <= 1) {
        var s0 = [0, 0, 0], tw = 0;
        for (var i0 = 0; i0 < len; i0++) {
            var w0 = buckets[i0].weight;
            s0[0] += buckets[i0].lab[0] * w0; s0[1] += buckets[i0].lab[1] * w0; s0[2] += buckets[i0].lab[2] * w0;
            tw += w0;
        }
        tw = tw || 1;
        return { centroids: [[s0[0] / tw, s0[1] / tw, s0[2] / tw]] };
    }
    if (n >= len) {
        return { centroids: buckets.map(function (b) { return b.lab.slice(); }) };
    }
    // 初始化：选权重最大的桶为首个中心，之后按 weight * minDist2 选最远点
    var firstIdx = 0;
    for (var fi = 1; fi < len; fi++) if (buckets[fi].weight > buckets[firstIdx].weight) firstIdx = fi;
    var centroids = [buckets[firstIdx].lab.slice()];
    while (centroids.length < n) {
        var bestScore = -1, bestI = 0;
        for (var i = 0; i < len; i++) {
            var minD = Infinity;
            for (var k = 0; k < centroids.length; k++) {
                var d = dist2(buckets[i].lab, centroids[k]);
                if (d < minD) minD = d;
            }
            var sc = minD * buckets[i].weight;
            if (sc > bestScore) { bestScore = sc; bestI = i; }
        }
        centroids.push(buckets[bestI].lab.slice());
    }
    var labels = new Int32Array(len);
    var iters = iterations || 10;
    for (var it = 0; it < iters; it++) {
        for (var p = 0; p < len; p++) {
            var bk = 0, bd = Infinity;
            for (var c = 0; c < centroids.length; c++) {
                var dd = dist2(buckets[p].lab, centroids[c]);
                if (dd < bd) { bd = dd; bk = c; }
            }
            labels[p] = bk;
        }
        var sums = centroids.map(function () { return [0, 0, 0, 0]; });
        for (var q = 0; q < len; q++) {
            var kk = labels[q], w = buckets[q].weight;
            sums[kk][0] += buckets[q].lab[0] * w;
            sums[kk][1] += buckets[q].lab[1] * w;
            sums[kk][2] += buckets[q].lab[2] * w;
            sums[kk][3] += w;
        }
        for (var c2 = 0; c2 < centroids.length; c2++) {
            if (sums[c2][3] > 0) {
                centroids[c2] = [sums[c2][0] / sums[c2][3], sums[c2][1] / sums[c2][3], sums[c2][2] / sums[c2][3]];
            }
        }
    }
    return { centroids: centroids };
}

/**
 * 预处理超采样中间图（供多档位 budget 复用，避免重复扫描像素）。
 * 包含：提高抗锯齿透明度门槛（alpha>=180）+ 边缘连通纯色背景自动剔除。
 * @param {Uint8ClampedArray} mid 高分辨率 RGBA（尺寸 mw×mh）
 * @param {object} [opts] { autoRemoveBg: boolean }
 */
function prepareOversampled(mid, mw, mh, gridW, gridH, opts) {
    var mScaleX = Math.max(1, Math.floor(mw / gridW));
    var mScaleY = Math.max(1, Math.floor(mh / gridH));
    var stepX = Math.max(1, Math.floor(mScaleX / 8));
    var stepY = Math.max(1, Math.floor(mScaleY / 8));
    var subW = Math.max(1, Math.floor(mScaleX / stepX));
    var subH = Math.max(1, Math.floor(mScaleY / stepY));
    var SW = gridW * subW, SH = gridH * subH;
    var totalSub = SW * SH;
    var fgIdx = new Int32Array(totalSub);
    fgIdx.fill(-1);
    var rawLabs = [];
    var rawRgb = [];
    var rgbCache = new Map();
    for (var sy = 0; sy < SH; sy++) {
        var my = Math.min(mh - 1, Math.floor((sy / subH) * mScaleY + stepY * 0.5));
        for (var sx = 0; sx < SW; sx++) {
            var mx = Math.min(mw - 1, Math.floor((sx / subW) * mScaleX + stepX * 0.5));
            var di = (my * mw + mx) * 4;
            // 提高抗锯齿边缘透明阈值（128 -> 180），抑制半透明灰边杂豆
            if (mid[di + 3] < 180) continue;
            var r = mid[di], g = mid[di + 1], b = mid[di + 2];
            var key = (r << 16) | (g << 8) | b;
            var lab = rgbCache.get(key);
            if (!lab) {
                lab = rgbToLab(r, g, b);
                rgbCache.set(key, lab);
            }
            var id = rawLabs.length;
            fgIdx[sy * SW + sx] = id;
            rawLabs.push(lab);
            rawRgb.push(key);
        }
    }

    // 自动去除实底纯色背景：仅当外围前景边界存在大比例一致纯色时，从外围 4 连通泛洪剔除
    var bgTol = (opts && typeof opts.bgTol === 'number') ? opts.bgTol : ((!opts || opts.autoRemoveBg !== false) ? 14 : 0);
    if (bgTol > 0 && rawLabs.length > 0) {
        var borderPts = [];
        for (var by = 0; by < SH; by++) {
            for (var bx = 0; bx < SW; bx++) {
                var p0 = fgIdx[by * SW + bx];
                if (p0 < 0) continue;
                if (by === 0 || by === SH - 1 || bx === 0 || bx === SW - 1 ||
                    fgIdx[(by - 1) * SW + bx] < 0 || fgIdx[(by + 1) * SW + bx] < 0 ||
                    fgIdx[by * SW + bx - 1] < 0 || fgIdx[by * SW + bx + 1] < 0) {
                    borderPts.push(by * SW + bx);
                }
            }
        }
        if (borderPts.length > 0) {
            var bHist = new Map();
            var topKey = -1, topCnt = 0;
            for (var bi = 0; bi < borderPts.length; bi++) {
                var pid = fgIdx[borderPts[bi]];
                var blab = rawLabs[pid];
                var qk = ((Math.round(blab[0] / 6) + 20) << 12) | ((Math.round(blab[1] / 6) + 32) << 6) | (Math.round(blab[2] / 6) + 32);
                var bc = (bHist.get(qk) || 0) + 1;
                bHist.set(qk, bc);
                if (bc > topCnt) { topCnt = bc; topKey = qk; }
            }
            // 计算主边角色均值 Lab
            var seedSum = [0, 0, 0], seedN = 0;
            for (var bi2 = 0; bi2 < borderPts.length; bi2++) {
                var pid2 = fgIdx[borderPts[bi2]];
                var blab2 = rawLabs[pid2];
                var qk2 = ((Math.round(blab2[0] / 6) + 20) << 12) | ((Math.round(blab2[1] / 6) + 32) << 6) | (Math.round(blab2[2] / 6) + 32);
                if (qk2 === topKey) {
                    seedSum[0] += blab2[0]; seedSum[1] += blab2[1]; seedSum[2] += blab2[2]; seedN++;
                }
            }
            if (seedN > 0 && seedN / borderPts.length >= (bgTol >= 22 ? 0.25 : 0.35)) {
                var seedLab = [seedSum[0] / seedN, seedSum[1] / seedN, seedSum[2] / seedN];
                var bgMask = new Uint8Array(totalSub);
                var stack = [];
                var BG_DE2 = bgTol * bgTol;
                var lightSeed = seedLab[0] >= 75 && Math.hypot(seedLab[1], seedLab[2]) <= 16;
                var isBgLab = function (lab) {
                    if (dist2(lab, seedLab) <= BG_DE2) return true;
                    // 强力模式 + 浅色底：同步剔除阴影浅灰白区域
                    if (bgTol >= 22 && lightSeed && lab[0] >= 78 && Math.hypot(lab[1], lab[2]) <= 14) return true;
                    return false;
                };
                for (var bi3 = 0; bi3 < borderPts.length; bi3++) {
                    var pos0 = borderPts[bi3];
                    var pid3 = fgIdx[pos0];
                    if (isBgLab(rawLabs[pid3])) {
                        bgMask[pos0] = 1;
                        stack.push(pos0);
                    }
                }
                var removed = 0;
                while (stack.length > 0) {
                    var cur = stack.pop();
                    removed++;
                    var cy = (cur / SW) | 0, cx = cur % SW;
                    var nbs = [
                        cy > 0 ? cur - SW : -1,
                        cy + 1 < SH ? cur + SW : -1,
                        cx > 0 ? cur - 1 : -1,
                        cx + 1 < SW ? cur + 1 : -1
                    ];
                    for (var ni = 0; ni < 4; ni++) {
                        var np = nbs[ni];
                        if (np < 0 || bgMask[np]) continue;
                        var npid = fgIdx[np];
                        if (npid < 0) continue;
                        if (isBgLab(rawLabs[npid])) {
                            bgMask[np] = 1;
                            stack.push(np);
                        }
                    }
                }
                // 安全保护：仅当保留下至少 8% 前景时才应用抠底，避免纯色画被误清空
                if (removed > 0 && removed < rawLabs.length * 0.92) {
                    for (var mi = 0; mi < totalSub; mi++) {
                        if (bgMask[mi]) fgIdx[mi] = -1;
                    }
                }
            }
        }
    }

    // 压缩重排有效前景像素（去除被抠掉的背景后重新建立索引与轮廓掩码）
    var fgLabs = [];
    var fgRgb = [];
    for (var ti = 0; ti < totalSub; ti++) {
        var oldId = fgIdx[ti];
        if (oldId < 0) continue;
        fgIdx[ti] = fgLabs.length;
        fgLabs.push(rawLabs[oldId]);
        fgRgb.push(rawRgb[oldId]);
    }
    var isRim = new Uint8Array(fgLabs.length);
    for (var ry = 0; ry < SH; ry++) {
        for (var rx = 0; rx < SW; rx++) {
            var p = fgIdx[ry * SW + rx];
            if (p < 0) continue;
            if (ry === 0 || ry === SH - 1 || rx === 0 || rx === SW - 1 ||
                fgIdx[(ry - 1) * SW + rx] < 0 || fgIdx[(ry + 1) * SW + rx] < 0 ||
                fgIdx[ry * SW + rx - 1] < 0 || fgIdx[ry * SW + rx + 1] < 0) {
                isRim[p] = 1;
            }
        }
    }
    return {
        gridW: gridW, gridH: gridH, subW: subW, subH: subH, SW: SW, SH: SH,
        fgIdx: fgIdx, fgLabs: fgLabs, fgRgb: fgRgb, isRim: isRim,
    };
}

/**
 * 基于超采样预处理数据生成拼豆网格（完全对齐参考 HTML：面积投票 + 加权 Lab 聚类 + CIEDE2000 + 高光修正 + 描边补齐）。
 */
function resolveOversampled(prep, paletteId, budget) {
    var pal = PALETTE.getPalette(paletteId);
    if (!pal) throw new Error('未知色板: ' + paletteId);
    var colors = pal.colors;
    var palLab = paletteLab(paletteId, colors);
    var gridW = prep.gridW, gridH = prep.gridH, subW = prep.subW, subH = prep.subH, SW = prep.SW;
    var fgIdx = prep.fgIdx, fgLabs = prep.fgLabs, fgRgb = prep.fgRgb, isRim = prep.isRim;
    var fgN = fgLabs.length;

    var fgCluster = new Int32Array(fgN);
    var target = [];
    var ring = null, ringAll = null;

    if (budget && budget >= 2 && fgN > 0) {
        // Lab 颜色分箱 + sqrt(频次) 加权聚类：保住小面积高饱和点缀色
        var bucketMap = new Map();
        var buckets = [];
        for (var bi = 0; bi < fgN; bi++) {
            var l = fgLabs[bi];
            var bkey = ((Math.round(l[0] / 5) + 25) << 12) | ((Math.round(l[1] / 5) + 32) << 6) | (Math.round(l[2] / 5) + 32);
            var bkObj = bucketMap.get(bkey);
            if (!bkObj) {
                bkObj = { sumL: l[0], sumA: l[1], sumB: l[2], count: 1 };
                bucketMap.set(bkey, bkObj);
                buckets.push(bkObj);
            } else {
                bkObj.sumL += l[0]; bkObj.sumA += l[1]; bkObj.sumB += l[2]; bkObj.count++;
            }
        }
        var weightedBuckets = buckets.map(function (b) {
            return {
                lab: [b.sumL / b.count, b.sumA / b.count, b.sumB / b.count],
                weight: Math.sqrt(b.count),
            };
        });
        var q = kmeansWeighted(weightedBuckets, Math.min(budget, weightedBuckets.length), 10);
        var cents = q.centroids;
        var K = cents.length;
        target = new Array(K);
        for (var k = 0; k < K; k++) target[k] = matchColorLabIdx(cents[k], palLab);
        var assignCache = new Map();
        ring = new Float64Array(K + 1);
        ringAll = new Float64Array(K + 1);
        for (var i = 0; i < fgN; i++) {
            var rk = fgRgb[i];
            var bk = assignCache.get(rk);
            if (bk === undefined) {
                var lab = fgLabs[i], bd = Infinity; bk = 0;
                for (var c = 0; c < K; c++) {
                    var dd = dist2(lab, cents[c]);
                    if (dd < bd) { bd = dd; bk = c; }
                }
                assignCache.set(rk, bk);
            }
            fgCluster[i] = bk + 1;
            ringAll[bk + 1]++;
            if (isRim[i]) ring[bk + 1]++;
        }
    } else {
        var palCache = new Map();
        var palCount = colors.length;
        target = new Array(palCount);
        for (var pi = 0; pi < palCount; pi++) target[pi] = pi;
        ring = new Float64Array(palCount + 1);
        ringAll = new Float64Array(palCount + 1);
        for (var i2 = 0; i2 < fgN; i2++) {
            var rk2 = fgRgb[i2];
            var tp = palCache.get(rk2);
            if (tp === undefined) {
                tp = matchColorLabIdx(fgLabs[i2], palLab);
                palCache.set(rk2, tp);
            }
            fgCluster[i2] = tp + 1;
            ringAll[tp + 1]++;
            if (isRim[i2]) ring[tp + 1]++;
        }
    }

    var pools = new Array(gridH);
    var win = new Array(gridH);
    for (var gy = 0; gy < gridH; gy++) {
        pools[gy] = new Array(gridW);
        win[gy] = new Int32Array(gridW);
        for (var gx = 0; gx < gridW; gx++) {
            var pool = new Map();
            var bg = 0;
            for (var dy = 0; dy < subH; dy++) {
                var sy = gy * subH + dy;
                for (var dx = 0; dx < subW; dx++) {
                    var sx = gx * subW + dx;
                    var fi = fgIdx[sy * SW + sx];
                    if (fi < 0) { bg++; continue; }
                    var cl = fgCluster[fi];
                    var t = target[cl - 1];
                    pool.set(t, (pool.get(t) || 0) + 1);
                }
            }
            if (pool.size === 0) {
                pools[gy][gx] = null;
                win[gy][gx] = -1;
                continue;
            }
            pools[gy][gx] = { bg: bg, pool: pool };
            var pick = -1, pw = bg;
            var entries = Array.from(pool.entries()).sort(function (a, b) { return a[0] - b[0]; });
            for (var ei = 0; ei < entries.length; ei++) {
                if (entries[ei][1] > pw) { pw = entries[ei][1]; pick = entries[ei][0]; }
            }
            win[gy][gx] = pick;
        }
    }

    var usedSet = new Set(target);
    var used = Array.from(usedSet).sort(function (a, b) { return a - b; });
    var fixed = outlineFix(highlightFix(win, pools, palLab, used), pools, palLab, used, target, ring, ringAll);

    var grid = new Array(gridW * gridH);
    var total = 0;
    var countMap = {};
    for (var y = 0; y < gridH; y++) {
        for (var x = 0; x < gridW; x++) {
            var idx = fixed[y][x];
            if (idx < 0) {
                grid[y * gridW + x] = TRANSPARENT;
            } else {
                var cell = colors[idx];
                grid[y * gridW + x] = cell;
                total++;
                if (!countMap[cell.code]) {
                    countMap[cell.code] = {
                        code: cell.code,
                        name: cell.name,
                        hex: cell.hex,
                        transparent: !!cell.transparent,
                        count: 0,
                    };
                }
                countMap[cell.code].count++;
            }
        }
    }
    var counts = Object.keys(countMap).map(function (k) { return countMap[k]; });
    counts.sort(function (a, b) { return b.count - a.count; });
    var realTotal = total || 1;
    counts.forEach(function (c) {
        c.percent = total ? Math.round((c.count / realTotal) * 1000) / 10 : 0;
    });
    var colorCount = counts.filter(function (c) { return !c.transparent; }).length;
    return {
        grid: grid, width: gridW, height: gridH,
        counts: counts, totalCount: total, colorCount: colorCount, paletteName: pal.name,
    };
}

// 按 hex 用 CIE Lab + CIEDE2000 匹配指定色板中的最近色号
function matchHex(hex, paletteId) {
    var pal = PALETTE.getPalette(paletteId);
    if (!pal || !pal.colors || !pal.colors.length) return null;
    var h = String(hex || '').replace('#', '');
    var r = parseInt(h.slice(0, 2), 16) || 0;
    var g = parseInt(h.slice(2, 4), 16) || 0;
    var b = parseInt(h.slice(4, 6), 16) || 0;
    var palLab = paletteLab(paletteId, pal.colors);
    return matchColorLab(rgbToLab(r, g, b), palLab);
}

module.exports = {
    matchColor: matchColor,
    matchHex: matchHex,
    deltaE2000: deltaE2000,
    convertImageData: convertImageData,
    prepareOversampled: prepareOversampled,
    resolveOversampled: resolveOversampled,
    kmeansQuantize: kmeansQuantize,
    TRANSPARENT: TRANSPARENT,
};
