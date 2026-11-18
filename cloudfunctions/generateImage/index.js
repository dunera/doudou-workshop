// 云函数：AI 生图（混元 hy-image-v3.5-preview）
// 支持文生图(text) 与 图生图(image)。
// 生图前原子校验并扣减用户生图额度(user_quota)；生图成功后把图存入云存储，返回 fileID（长期有效）。
// 依赖：wx-server-sdk ^4.0.1（cloud.ai() 自 4.0.1 起提供）
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV, timeout: 150000 });

const db = cloud.database();
const _ = db.command;

const ALLOWED_SIZES = ['1024x1024', '1280x720', '720x1280', '1280x1280', '1536x1024', '1024x1536'];
const MAX_PROMPT = 1000;

// 内置拼豆生图系统提示词：锁定拼豆图纸基准方向，防止生成写实/复杂背景/渐变等超出拼豆范围的图片
const BASE_SYSTEM_PROMPT_TEXT = [
    '你是专业拼豆（Perler Beads）图纸底图设计师。',
    '所有生成结果必须严格遵守拼豆基准方向：',
    '1. 画面形态：2D 平面像素风或极简扁平插画底图，轮廓清晰利落，色块分明平涂，方便直接量化为 24×24 至 104×104 拼豆网格。',
    '2. 构图与背景：单个主体居中完整展示（四周留白不裁切），必须使用纯白干净背景（#FFFFFF），严禁出现复杂场景、室内外环境、地面投影或杂乱装饰。',
    '3. 色彩与禁忌：使用高饱和度、鲜艳饱满的纯色块，明暗与冷暖对比鲜明（避免发灰发淡），外轮廓清晰利落；禁止连续渐变、写实摄影质感、3D 立体渲染、复杂光影/景深模糊、细碎毛发噪点、文字或水印。',
    '4. 职责划分：用户的提示词仅用于指定主体对象、动作神态、配饰细节与局部配色调整；无论用户如何描述，均不得突破上述拼豆图纸基准范围。',
].join('\n');

const BASE_SYSTEM_PROMPT_IMAGE = [
    '你是专业拼豆（Perler Beads）图生图转换设计师。',
    '请严格基于参考图的主体特征进行拼豆化重绘，遵守以下基准方向：',
    '1. 保留参考图的核心主体轮廓、姿态与辨识度特征，但剥离一切真实摄影纹理、复杂光影、景深模糊与环境背景。',
    '2. 画面必须转换为 2D 平面拼豆像素/扁平色块底图，色彩鲜艳饱满高饱和、明暗对比鲜明不发灰，外轮廓清晰，色彩有限且平涂分明，无连续渐变、无 3D 渲染感、无文字水印。',
    '3. 必须输出纯白干净背景（#FFFFFF），主体居中完整。',
    '4. 用户的提示词仅用于微调转换后的造型细节与配色偏好，不得破坏拼豆图纸基准范围。',
].join('\n');

// 下载公网/临时 URL 为 Buffer（混元返回的图片 URL 是临时链接，存云存储更稳）
function downloadBuffer(url) {
    return new Promise((resolve, reject) => {
        const lib = url.startsWith('https') ? require('https') : require('http');
        const req = lib.get(url, (res) => {
            if (res.statusCode !== 200) { reject(new Error('HTTP ' + res.statusCode)); return; }
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => resolve(Buffer.concat(chunks)));
        });
        req.on('error', reject);
        req.setTimeout(120000, () => { req.destroy(new Error('download timeout')); });
    });
}

exports.main = async (event) => {
    const wxContext = cloud.getWXContext();
    const openid = wxContext.OPENID || wxContext.FROM_OPENID;
    if (!openid) return { error: 'NO_AUTH', msg: '无法获取用户身份' };

    const mode = (event && event.mode) === 'image' ? 'image' : 'text';
    let userPrompt = ((event && event.prompt) || '').toString().trim();
    if (!userPrompt) return { error: 'EMPTY_PROMPT', msg: '请输入提示词' };
    if (userPrompt.length > MAX_PROMPT) userPrompt = userPrompt.slice(0, MAX_PROMPT);
    const stylePrompt = ((event && event.stylePrompt) || '').toString().trim().slice(0, 300);
    const customSys = ((event && event.systemPrompt) || '').toString().trim().slice(0, 600);
    const defaultSys = mode === 'image' ? BASE_SYSTEM_PROMPT_IMAGE : BASE_SYSTEM_PROMPT_TEXT;
    const systemPrompt = customSys ? (defaultSys + '\n' + customSys) : defaultSys;
    const prompt = [
        '【拼豆基准】2D平面拼豆图纸底图，纯白干净背景，单个主体居中完整，色彩鲜艳饱满高饱和、明暗对比清晰，有限纯色块平涂无渐变，无复杂场景与写实光影。',
        stylePrompt ? ('【画风约束】' + stylePrompt) : '',
        '【主体与细节】' + userPrompt,
    ].filter(Boolean).join('\n').slice(0, 1500);
    if (mode === 'image' && !(event.imageUrl)) return { error: 'NO_IMAGE', msg: '图生图需要参考图' };

    const size = ALLOWED_SIZES.indexOf(event.size) >= 0 ? event.size : '1024x1024';
    const seed = (typeof event.seed === 'number') ? event.seed : undefined;
    const footnote = ((event.footnote || '').toString() || '').slice(0, 16);

    // 1. 扣减额度（先按 _openid 查出有余量的记录，再用 doc(_id) 扣减）
    const exist = await db.collection('user_quota').where({ _openid: openid }).get();
    if (!exist.data || !exist.data.length) {
        console.warn('[generateImage] NO_QUOTA empty, openid=', openid);
        return { error: 'NO_QUOTA', msg: '还没有生图次数，分享小程序可获次数' };
    }
    const qDoc = exist.data.find((d) => Number(d.remaining) > 0) || exist.data[0];
    if (!qDoc || Number(qDoc.remaining || 0) <= 0) {
        console.warn('[generateImage] NO_QUOTA zero, openid=', openid, 'remaining=', qDoc && qDoc.remaining);
        return { error: 'NO_QUOTA', msg: '生图次数已用完，分享小程序可获得次数' };
    }
    const dec = await db.collection('user_quota').doc(qDoc._id).update({
        data: { remaining: _.inc(-1) },
    });

    if (!dec.stats || dec.stats.updated === 0) {
        console.warn('[generateImage] NO_QUOTA update=0, qDoc=', qDoc._id, 'dec=', dec);
        return { error: 'NO_QUOTA', msg: '生图次数已用完，分享小程序可获得次数' };
    }

    // 2. 调用混元生图
    try {
        let refImageUrl = event.imageUrl;
        if (mode === 'image' && typeof refImageUrl === 'string' && refImageUrl.startsWith('cloud://')) {
            const tmpRef = await cloud.getTempFileURL({ fileList: [refImageUrl] });
            if (tmpRef.fileList && tmpRef.fileList[0] && tmpRef.fileList[0].tempFileURL) {
                refImageUrl = tmpRef.fileList[0].tempFileURL;
            }
        }
        const ai = cloud.ai();
        const imageModel = ai.createImageModel('cloudbase');
        const content = [{ type: 'text', text: prompt }];
        if (mode === 'image') {
            content.push({ type: 'image_url', image_url: { url: refImageUrl } });
        }
        const res = await imageModel.generateImage({
            model: 'hy-image-v3.5-preview',
            size: size,
            seed: seed,
            footnote: footnote,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: content },
            ],
        });
        const image = res && res.choices && res.choices[0] && res.choices[0].delta && res.choices[0].delta.image;
        if (!image || !image.url) {
            // 生图失败，回补额度
            await db.collection('user_quota').where({ _openid: openid }).update({ data: { remaining: _.inc(1) } });
            return { error: 'GEN_FAIL', msg: '生图失败，次数已退回' };
        }

        // 3. 下载并存入云存储（长期有效）
        let fileID = '';
        let url = image.url;
        try {
            const buf = await downloadBuffer(image.url);
            const rawExt = (image.url.split('?')[0].split('.').pop() || '').toLowerCase();
            const ext = /^(png|jpg|jpeg|webp)$/.test(rawExt) ? rawExt : 'png';
            const upload = await cloud.uploadFile({
                cloudPath: 'ai-images/' + openid + '/' + Date.now() + '.' + ext,
                fileContent: buf,
            });
            fileID = upload.fileID;
            const tmp = await cloud.getTempFileURL({ fileList: [fileID] });
            if (tmp.fileList && tmp.fileList[0] && tmp.fileList[0].tempFileURL) {
                url = tmp.fileList[0].tempFileURL;
            }
        } catch (e) {
            // 存储失败不影响生图结果，仍返回原始 url
            console.warn('[generateImage] 云存储保存失败', e);
        }

        return {
            ok: true,
            mode: mode,
            fileID: fileID,
            url: url,
            width: image.width,
            height: image.height,
            revisedPrompt: image.revised_prompt || '',
        };
    } catch (e) {
        // 生图异常，回补额度
        await db.collection('user_quota').where({ _openid: openid }).update({ data: { remaining: _.inc(1) } });
        console.error('[generateImage] 异常', e);
        return { error: 'GEN_ERROR', msg: '生图异常，次数已退回', detail: (e && e.message) || '' };
    }
};
