// 云函数：管理用户 AI 生图额度（user_quota 集合）
// action:
//   get        -> 返回 {remaining,total,shareToday,todayLimit}
//   addByShare -> 分享成功 +1（每日上限 DAILY_SHARE_LIMIT，跨天自动重置）
// 依赖：wx-server-sdk ^4.0.1
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV, timeout: 60000 });

const db = cloud.database();
const _ = db.command;

const DAILY_SHARE_LIMIT = 10;

// 微信云函数默认运行在 UTC 时区，必须显式按北京时间（UTC+8）计算当天日期，
// 否则每天 00:00~07:59（UTC 仍为前一天）跨天重置会失效。
function todayStr() {
    const d = new Date(Date.now() + 8 * 3600 * 1000);
    const p = (n) => (n < 10 ? '0' + n : '' + n);
    return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
}

exports.main = async (event) => {
    try {
    const wxContext = cloud.getWXContext();
    const openid = wxContext.OPENID || wxContext.FROM_OPENID;
    if (!openid) return { error: 'NO_AUTH' };

    const action = (event && event.action) || 'get';

    if (action === 'get') {
        const r = await db.collection('user_quota').where({ _openid: openid }).get();
        if (!r.data || !r.data.length) {
            return { remaining: 0, total: 0, shareToday: 0, todayLimit: DAILY_SHARE_LIMIT, isNew: true };
        }
        const q = r.data[0];
        // 跨天重置 shareToday
        if (q.lastShareDate !== todayStr()) {
            await db.collection('user_quota').doc(q._id).update({
                data: { shareToday: 0, lastShareDate: todayStr() },
            });
            q.shareToday = 0;
        }
        return {
            remaining: q.remaining || 0,
            total: q.total || 0,
            shareToday: q.shareToday || 0,
            todayLimit: DAILY_SHARE_LIMIT,
            isNew: false,
        };
    }

    if (action === 'addByShare') {
        const r = await db.collection('user_quota').where({ _openid: openid }).get();
        const today = todayStr();

        if (!r.data || !r.data.length) {
            // 新用户：初始化并 +1（云函数端 add 不会自动写 _openid，必须显式写入）
            await db.collection('user_quota').add({
                data: {
                    _openid: openid,
                    remaining: 1, total: 1, shareToday: 1,
                    lastShareDate: today, createdAt: db.serverDate(),
                },
            });
            return { ok: true, remaining: 1, total: 1, shareToday: 1, todayLimit: DAILY_SHARE_LIMIT };
        }

        const q = r.data[0];
        if ((q.remaining || 0) > 0) {
            return {
                ok: false, hasQuota: true,
                remaining: q.remaining,
                shareToday: q.lastShareDate === today ? (q.shareToday || 0) : 0,
                todayLimit: DAILY_SHARE_LIMIT,
                msg: '当前仍有可用生图次数，无需加次',
            };
        }
        if (q.lastShareDate !== today) {
            // 跨天：重置 shareToday 再 +1
            await db.collection('user_quota').doc(q._id).update({
                data: { remaining: _.inc(1), total: _.inc(1), shareToday: 1, lastShareDate: today },
            });
            return {
                ok: true,
                remaining: (q.remaining || 0) + 1,
                total: (q.total || 0) + 1,
                shareToday: 1,
                todayLimit: DAILY_SHARE_LIMIT,
            };
        }

        if ((q.shareToday || 0) >= DAILY_SHARE_LIMIT) {
            return {
                ok: false, limited: true,
                remaining: q.remaining || 0, shareToday: q.shareToday || 0,
                todayLimit: DAILY_SHARE_LIMIT, msg: '今日次数已达上限，明日再来',
            };
        }

        await db.collection('user_quota').doc(q._id).update({
            data: { remaining: _.inc(1), total: _.inc(1), shareToday: _.inc(1) },
        });
        return {
            ok: true,
            remaining: (q.remaining || 0) + 1,
            total: (q.total || 0) + 1,
            shareToday: (q.shareToday || 0) + 1,
            todayLimit: DAILY_SHARE_LIMIT,
        };
    }

    return { error: 'BAD_ACTION' };
    } catch (err) {
        console.error('[quota] error:', err);
        return { error: 'QUOTA_ERR', msg: (err && err.errMsg) || (err && err.message) || '数据库或云函数异常' };
    }
};
