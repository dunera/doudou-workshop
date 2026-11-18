// 作品缩略图：把网格画成小图（data URL），用于作品库的「相册式封面」
// 与 studio 的尺寸卡缩略图同一套做法（离屏画布 + toDataURL）

function gridToThumbUrl(grid, w, h, cellPx, colorOf) {
    const W = Math.max(1, Math.round(w * cellPx)), H = Math.max(1, Math.round(h * cellPx));
    let cv = null;
    try { cv = wx.createOffscreenCanvas({ type: '2d', width: W, height: H }); } catch (e) { cv = null; }
    if (!cv || !cv.getContext) return '';
    try {
        const ctx = cv.getContext('2d');
        ctx.clearRect(0, 0, W, H);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const c = grid[y * w + x];
                if (!c || c.transparent) continue;
                ctx.fillStyle = colorOf(c.code) || '#8FA3B3';
                ctx.fillRect(x * cellPx, y * cellPx, cellPx, cellPx);
            }
        }
        return cv.toDataURL('image/png');
    } catch (e) { return ''; }
}

module.exports = { gridToThumbUrl: gridToThumbUrl };
