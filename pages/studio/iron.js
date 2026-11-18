// 烫豆公共算法：平面（studio.js）与 3D（gl3d.js）共用同一套熔化公式与烫法参数
// 全部对齐网页（ironCellMelt / IRON_PARAMS / IRON_STYLES.glit）

// 每格熔化时刻：左上→右下斜扫 + 少量伪随机（同网页 ironCellMelt）
function ironFr(x) { return x - Math.floor(x); }
function ironHash(c, r) {
    let p3 = [ironFr(c * 0.1031), ironFr(r * 0.1031), ironFr(c * 0.1031)];
    const d = p3[0] * (p3[1] + 33.33) + p3[1] * (p3[2] + 33.33) + p3[2] * (p3[0] + 33.33);
    p3 = [p3[0] + d, p3[1] + d, p3[2] + d];
    return ironFr((p3[0] + p3[1]) * p3[2]);
}
function ironCellMelt(r, c, melt, GW, GH) {
    const st = (c + r) / Math.max(GW + GH - 2, 1) * 0.55 + ironHash(c, r) * 0.08;
    const m = Math.min(Math.max((melt - st) / 0.35, 0), 1);
    return m * m * (3 - 2 * m);
}

/* 烫法参数（网页 IRON_PARAMS）：板越大，质感层强度越低(amp)、纹理颗粒越大(scale)
   [melt, amp, scale, p 纹理相位] */
const IRON_PARAMS = {
    36:  { plain: [1, 1, 1, []], towel: [1, 1, 1, [0, .5, .5]], bath: [1, 1, 1, [.5]], fine: [1, 1, 1, [0]], coarse: [1, 1, 1, [0]], sep: [1, 1, 1, []] },
    52:  { plain: [1, 1, 1, []], towel: [1, 1, 1, [0, .5, .5]], bath: [1, 1, 1, [.5]], fine: [1, 1, 1, [0]], coarse: [1, 1, 1, [0]], sep: [1, 1, 1, []] },
    78:  { plain: [1, 1, 1, []], towel: [1, .9, 1.1, [0, .5, .5]], bath: [1, .9, 1.1, [.5]], fine: [1, .9, 1.1, [0]], coarse: [1, .9, 1.1, [0]], sep: [1, 1, 1, []] },
    104: { plain: [1, 1, 1, []], towel: [1, .8, 1.3, [0, .5, .5]], bath: [1, .8, 1.3, [.5]], fine: [1, .8, 1.3, [0]], coarse: [1, .8, 1.3, [0]], sep: [1, 1, 1, []] },
    156: { plain: [1, 1, 1, []], towel: [1, .6, 1.7, [0, .5, .5]], bath: [1, .6, 1.7, [.5]], fine: [1, .6, 1.7, [0]], coarse: [1, .6, 1.7, [0]], sep: [1, 1, 1, []] },
};
/* 烫法定义（网页 IRON_STYLES）：sh = 着色器里的样式编号（1 澡巾 / 2 毛巾 / 3 闪粒），
   mat = [基础亮度, 对比, 高光强度, 高光锐度] */
const IRON_STYLES = {
    plain:  { name: '无孔', sh: 0, mat: [.56, .50, .24, 32] },
    towel:  { name: '毛巾', sh: 2, mat: [.58, .46, .02, 6] },
    bath:   { name: '澡巾', sh: 1, mat: [.56, .50, .08, 12] },
    fine:   { name: '细闪', sh: 3, mat: [.56, .48, .14, 28] },
    coarse: { name: '粗闪', sh: 3, mat: [.56, .48, .18, 20] },
    // 分隔线：不同色块之间画一条细线（拼豆图纸常见画法；网页版只在注释里提过、并未实现 ✓）
    sep:    { name: '分隔线', sh: 0, mat: [.56, .50, .22, 28] },
};
/* 闪粒参数（网页 IRON_STYLES.glit）：[闪粒边长(格), 有闪粒比例, 不对光时的提亮, 闪光锐度] */
const IRON_GLIT = {
    fine:   [.16, .45, .15, 140],
    coarse: [.52, .55, .45, 70],
};
/* 板边长（格数）→ 该烫法参数（网页 ironParamsFor：取最接近的档） */
function ironParamsFor(side, key) {
    const tiers = Object.keys(IRON_PARAMS).map(Number);
    let t = tiers[0];
    for (let i = 1; i < tiers.length; i++) if (Math.abs(tiers[i] - side) < Math.abs(t - side)) t = tiers[i];
    const row = IRON_PARAMS[t][key] || IRON_PARAMS[t].plain;
    return { melt: row[0], amp: row[1], scale: row[2], p: row[3] };
}
/* 闪粒参数（网页 ironGlitterFor）：大板质感弱 → 有闪粒比例按 1/amp 补回 */
function ironGlitterFor(side, key) {
    const g = (IRON_GLIT[key] || [.3, 0, 0, 140]).slice();
    const amp = ironParamsFor(side, key).amp || 1;
    if (key === 'coarse') g[1] = Math.min(.95, g[1] / Math.max(amp, .3));
    return g;
}

module.exports = {
    ironFr: ironFr, ironHash: ironHash, ironCellMelt: ironCellMelt,
    IRON_PARAMS: IRON_PARAMS, IRON_GLIT: IRON_GLIT, IRON_STYLES: IRON_STYLES,
    ironParamsFor: ironParamsFor, ironGlitterFor: ironGlitterFor,
};
