// 内容安全校验（对接微信云开发）
// 用户上传的图片在进入转换/发布流程前，先上传到云存储并调用云函数 contentSecCheck 做内容安全检测。
// 违规（errcode 87014）→ 阻断并提示「您发布的内容含违规信息」；正常 → 放行。
//
// 【上线前必做，否则审核仍会失败】：
//  1. 在微信公众平台「开发 → 云开发」开通云环境；
//  2. 把下面 CLOUD_ENV 换成你的云环境 ID（或留空表示用默认环境）；
//  3. 在微信开发者工具中，右键 cloudfunctions/contentSecCheck → 「上传并部署：云端安装依赖」。
// 【云开发共享环境配置】
// 授权方 AppID（资源提供方）与授权环境 ID
var RESOURCE_APPID = 'wxf8f3e5b543580b2c';
var CLOUD_ENV = 'cloud1-d4ge3bwkedc0a894b';

var _inited = false;
var _cloudInstance = null;
var _initPromise = null;

function ensureCloud() {
    if (_inited) return true;
    if (!wx.cloud) return false;
    try {
        if (typeof wx.cloud.Cloud === 'function' && RESOURCE_APPID) {
            if (!_cloudInstance) {
                _cloudInstance = new wx.cloud.Cloud({
                    resourceAppid: RESOURCE_APPID,
                    resourceEnv: CLOUD_ENV,
                });
                _initPromise = _cloudInstance.init();
            }
            _inited = true;
            return true;
        }
        if (typeof wx.cloud.init === 'function') {
            if (CLOUD_ENV) wx.cloud.init({ env: CLOUD_ENV, traceUser: true });
            else wx.cloud.init({ traceUser: true });
            _inited = true;
            return true;
        }
        return false;
    } catch (e) {
        return false;
    }
}

// 获取已初始化的云开发实例（跨 AppID 共享环境必须 await c.init() 后再调用 callFunction/uploadFile）
function getCloud() {
    if (!ensureCloud()) return Promise.reject(new Error('CLOUD_UNAVAILABLE'));
    if (_cloudInstance && _initPromise) {
        return Promise.resolve(_initPromise).then(function () { return _cloudInstance; });
    }
    return Promise.resolve(wx.cloud);
}

var CHECK_LIMIT_BYTES = 920 * 1024; // 给微信 imgSecCheck 1MB 上限留余量

function getFileSize(filePath) {
    return new Promise(function (resolve) {
        try {
            var fs = wx.getFileSystemManager && wx.getFileSystemManager();
            if (fs && typeof fs.getFileInfo === 'function') {
                fs.getFileInfo({
                    filePath: filePath,
                    success: function (r) { resolve(r && r.size ? r.size : 0); },
                    fail: function () { resolve(0); },
                });
                return;
            }
        } catch (e) { }
        if (typeof wx.getFileInfo === 'function') {
            wx.getFileInfo({
                filePath: filePath,
                success: function (r) { resolve(r && r.size ? r.size : 0); },
                fail: function () { resolve(0); },
            });
            return;
        }
        resolve(0);
    });
}

// 微信 imgSecCheck 接口硬限制 ≤1MB：若用户所选图片超过 ~920KB，自动压缩一份临时图送检，
// 原图仍保留用于前端高精度拼豆转换，从而放宽用户的上传体积限制。
function compressForCheck(filePath) {
    return getFileSize(filePath).then(function (sz) {
        if (!sz || sz <= CHECK_LIMIT_BYTES || typeof wx.compressImage !== 'function') return filePath;
        var steps = [
            { quality: 75, compressedWidth: 1280 },
            { quality: 50, compressedWidth: 960 },
            { quality: 30, compressedWidth: 720 },
        ];
        var idx = 0;
        function tryNext(curPath) {
            if (idx >= steps.length) return Promise.resolve(curPath);
            var opt = steps[idx++];
            return new Promise(function (resolve) {
                wx.compressImage({
                    src: curPath,
                    quality: opt.quality,
                    compressedWidth: opt.compressedWidth,
                    success: function (res) {
                        var nextPath = (res && res.tempFilePath) || curPath;
                        getFileSize(nextPath).then(function (nsz) {
                            if (nsz && nsz <= CHECK_LIMIT_BYTES) resolve(nextPath);
                            else tryNext(nextPath).then(resolve);
                        });
                    },
                    fail: function () { resolve(curPath); },
                });
            });
        }
        return tryNext(filePath);
    });
}

// 检查本地图片；返回 Promise<{ pass:boolean, reason:string }>，reason: pass / violation / error / no-cloud
function checkImage(filePath) {
    return new Promise(function (resolve) {
        Promise.all([getCloud(), compressForCheck(filePath)]).then(function (pair) {
            var cloud = pair[0];
            var checkPath = pair[1] || filePath;
            var cloudPath = 'content-check/' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.jpg';
            cloud.uploadFile({
                cloudPath: cloudPath,
                filePath: checkPath,
                success: function (up) {
                    cloud.callFunction({
                        name: 'contentSecCheck',
                        data: { fileID: up.fileID },
                        success: function (res) {
                            var r = (res && res.result && typeof res.result === 'object') ? res.result : {};
                            // 只有明确「确认安全(pass:true)」才放行；其余按 reason 透传（violation / oversize / error）
                            if (r.pass === true) {
                                resolve({ pass: true, reason: 'pass' });
                            } else {
                                var reason = (r.reason === 'violation' || r.reason === 'oversize') ? r.reason : 'error';
                                resolve({ pass: false, reason: reason, errcode: r.errcode, errMsg: r.errMsg || '' });
                            }
                        },
                        fail: function (err) {
                            console.warn('[contentCheck] callFunction fail:', err);
                            resolve({ pass: false, reason: 'error', errMsg: (err && err.errMsg) || 'contentSecCheck 调用失败' });
                        },
                    });
                },
                fail: function (err) {
                    console.warn('[contentCheck] uploadFile fail:', err);
                    resolve({ pass: false, reason: 'error', errMsg: (err && err.errMsg) || '图片上传云存储失败' });
                },
            });
        }).catch(function () {
            // 本地无云开发环境（开发者工具离线调试）：放行；上线前必须开通并部署云函数
            resolve({ pass: true, reason: 'no-cloud' });
        });
    });
}

module.exports = { checkImage: checkImage, ensureCloud: ensureCloud, getCloud: getCloud };
