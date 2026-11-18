// 云函数：图片内容安全检测
// 使用微信 imgSecCheck（图片内容安全，同步）。注意：
//  - imgSecCheck 是「图片」接口；msgSecCheck 是「文本」接口（不接受图片 media），
//    之前误用 msgSecCheck 传 media 导致 47001 参数缺失。
//  - imgSecCheck 限制图片 ≤1MB；超过直接提示换小图。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const MIME = {
    png: 'image/png', jpg: 'image/jpg', jpeg: 'image/jpeg',
    gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp',
};
const MAX_BYTES = 1024 * 1024; // imgSecCheck 大小上限 1MB

// 用文件魔数探测真实图片格式（不依赖前端命名）
function sniffImage(buf) {
    if (!buf || buf.length < 4) return null;
    const b = buf;
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpg';
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
    if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46) return 'image/webp';
    if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
    return null;
}

exports.main = async (event) => {
    const fileID = event && event.fileID;
    if (!fileID) return { pass: false, reason: 'error', errcode: -1, errMsg: 'no fileID' };

    // 1. 从云存储下载图片
    let buf;
    try {
        const res = await cloud.downloadFile({ fileID });
        buf = res.fileContent;
    } catch (e) {
        return { pass: false, reason: 'error', errcode: -1, errMsg: 'download fail' };
    }
    if (!buf || !buf.length) return { pass: false, reason: 'error', errcode: -1, errMsg: 'empty file' };

    // 2. imgSecCheck 限制 1MB：超限直接提示换小图
    if (buf.length > MAX_BYTES) {
        return { pass: false, reason: 'oversize', errcode: 40007, errMsg: '图片过大，请选择不超过1MB的图片' };
    }

    // 3. 判断图片真实类型：魔数优先，扩展名兜底
    const clean = fileID.split('?')[0];
    const ext = (clean.split('.').pop() || '').toLowerCase();
    const contentType = sniffImage(buf) || MIME[ext] || 'image/jpg';

    // 4. 调用图片内容安全接口（环境共享下优先尝试以调用方 FROM_APPID 发起云调用，-604101 时回退资源方默认 openapi）
    const wxContext = cloud.getWXContext ? cloud.getWXContext() : {};
    const fromAppid = wxContext.FROM_APPID || '';
    const callCheck = async (useFromAppid) => {
        const api = (useFromAppid && fromAppid) ? cloud.openapi({ appid: fromAppid }) : cloud.openapi;
        return api.security.imgSecCheck({
            media: { contentType: contentType, value: buf },
        });
    };
    try {
        let r;
        try {
            r = await callCheck(!!fromAppid);
        } catch (firstErr) {
            if (fromAppid && firstErr && firstErr.errCode === -604101) {
                r = await callCheck(false);
            } else {
                throw firstErr;
            }
        }
        if (r.errCode === -604101 && fromAppid) {
            r = await callCheck(false);
        }
        if (r.errCode === 0) return { pass: true, reason: 'pass', errcode: 0, errMsg: r.errMsg };
        if (r.errCode === 87014) return { pass: false, reason: 'violation', errcode: 87014, errMsg: '内容含违规信息' };
        console.log('[contentSecCheck] imgSecCheck 异常返回', 'contentType=', contentType,
            'errCode=', r.errCode, 'errMsg=', r.errMsg, 'r=', JSON.stringify(r));
        return { pass: false, reason: 'error', errcode: r.errCode, errMsg: r.errMsg, detail: r };
    } catch (e) {
        // 部分 SDK 版本把违规结果抛在异常里（errCode 87014）
        if (e && e.errCode === 87014) return { pass: false, reason: 'violation', errcode: 87014, errMsg: '内容含违规信息' };
        const msg = (e && (e.errMsg || e.message)) || 'check fail';
        console.log('[contentSecCheck] imgSecCheck 抛错', 'contentType=', contentType,
            'errCode=', e && e.errCode, 'errMsg=', msg, 'e=', JSON.stringify(e));
        return { pass: false, reason: 'error', errcode: (e && e.errCode) || -1, errMsg: msg, detail: e };
    }
};
