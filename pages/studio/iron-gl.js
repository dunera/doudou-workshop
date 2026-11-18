// 烫豆 WebGL 渲染（移植网页 iron-gl.js，逐像素算熔豆高度/法线并打光）
// 使用 WebGL 1（GLSL ES 1.00），兼容微信小程序真机（iOS/Android）与开发工具；
// 不支持 WebGL 时 create() 返回 null，调用方退回 Canvas2D 画法并隐藏 #ironCanvas。

const VS = `attribute vec2 aP; void main(){ gl_Position = vec4(aP, 0., 1.); }`;

const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uGrid; uniform vec2 uDims;
uniform float uProg, uMeltT;
uniform vec4 uView;   // ox, oy, 每格 CSS px, 镜像(0/1)
uniform vec3 uCanvas; // 画布高(CSS px), dpr, 标尺宽
uniform int uStyle; uniform vec3 uP; uniform vec2 uTex; // 烫法参数；纹理强度、纹理尺度
uniform vec4 uGlit; // 细闪 / 粗闪：闪粒位边长（格）、有闪粒比例、不对光时的提亮程度、闪光锐度
uniform vec4 uMat; uniform vec3 uL; uniform vec3 uPaper;
uniform float uClear; // 1 = 透明底：空格透明、豆边按覆盖度出 alpha（分享图小图用）
uniform vec4 uIron;   // 熨斗位置(格 x,y)、是否显示、时间 —— 让「正在烫」看得见
uniform float uSep;    // 分隔线：1 = 不同色块之间画细线
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p){ float n = h21(p); return vec2(n, h21(p + n + 17.1)); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return s; }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
/* 熨斗指示器 + 蒸汽：叠在豆面上，让模拟烫豆的过程可见
   iron = 熨斗本体(含投影)的 rgba；steam = 蒸汽的加色强度 */
void ironOverlay(vec2 g, out vec4 iron, out float steam){
  iron = vec4(0.); steam = 0.;
  if (uIron.z < .5) return;
  vec2 ip = g - uIron.xy;
  float tt = uIron.w;
  float s = max(2.8, min(uDims.x, uDims.y) * 0.085);
  float sc = s / 1.45;
  for (int i = 0; i < 4; i++){
    float fi = float(i);
    float ph = fract(tt * .55 + fi * .25);
    vec2 sp = vec2(sin(tt * 1.8 + fi * 1.9) * 1.3 * sc, (2.8 - ph * 3.8) * sc);
    float d = length((ip - sp) * vec2(.85, 1.05)) / sc;
    steam += smoothstep(1.15, 0., d) * (1. - ph) * .24;
  }
  float ca = cos(-.62), sa = sin(-.62);
  vec2 q = vec2(ip.x * ca - ip.y * sa, ip.x * sa + ip.y * ca) / s;
  // 真实迷你烫豆机（水滴尖头金属底板 + 奶白机身 + 珊瑚粉装饰圈 + 深灰握把 + 加热指示灯）
  float tpS = clamp(1.0 - .38 * (q.x - .16), .42, 1.25);
  float shad = smoothstep(1.16, .88, length(vec2((q.x - .16) / 1.24, (q.y - .24) / (.84 * tpS)))) * .42;
  float tp = clamp(1.0 - .38 * q.x, .42, 1.25);
  float dPlate = length(vec2(q.x / 1.22, q.y / (.82 * tp)));
  float plate = smoothstep(1.04, .95, dPlate);
  float tpB = clamp(1.0 - .36 * (q.x + .05), .45, 1.22);
  float dBody = length(vec2((q.x + .05) / 1.04, (q.y + .06) / (.64 * tpB)));
  float body = smoothstep(1.04, .93, dBody);
  float dTrim = length(vec2((q.x + .05) / 1.09, (q.y + .06) / (.69 * tpB)));
  float trim = smoothstep(1.04, .94, dTrim) * (1. - body);
  // 顶部弧形握把（带斜向立体偏移）
  vec2 hq = q - vec2(-.18, -.16);
  float hx = clamp(hq.x, -.48, .28);
  float dHandle = length(vec2(hq.x - hx, (hq.y - (hq.x * .08)) * 1.15));
  float handle = smoothstep(.24, .18, dHandle);
  float handleHi = smoothstep(.13, .04, length(vec2(hq.x - clamp(hq.x, -.36, .18), (hq.y + .06) * 1.6)));
  float led = smoothstep(.11, .05, length(hq - vec2(-.46, -.02)));
  float pulse = .75 + .25 * sin(tt * 5.5);

  if (shad > .002) iron = vec4(0., 0., 0., shad);
  vec3 plateCol = mix(vec3(.68, .73, .79), vec3(.94, .96, .98), smoothstep(.5, -.5, q.y)) * mix(1., .76, smoothstep(.85, 1., dPlate));
  vec3 bodyCol = mix(vec3(.92, .89, .85), vec3(.99, .98, .96), smoothstep(.4, -.4, q.y));
  vec3 trimCol = vec3(1., .42, .49);
  vec3 handleCol = mix(vec3(.17, .22, .29), vec3(.42, .49, .58), handleHi * .75);
  handleCol = mix(handleCol, vec3(1., .36, .20) * (1.15 * pulse), led);

  float a = max(plate, max(body, handle));
  vec3 col = plateCol;
  col = mix(col, trimCol, trim);
  col = mix(col, bodyCol, body);
  col = mix(col, handleCol, handle);
  if (a > iron.a) iron = vec4(col, a);
}
float occ(vec2 c){ if (c.x < 0. || c.y < 0. || c.x > uDims.x - 1. || c.y > uDims.y - 1.) return 0.; return step(.5, texture2D(uGrid, (c + .5) / uDims).a); }
float cellMelt(vec2 c){
  float st = (c.x + c.y) / max(uDims.x + uDims.y - 2., 1.) * .55 + hash12(c) * .08;
  float m = clamp((uProg - st) / .35, 0., 1.);
  return m * m * (3. - 2. * m) * uMeltT;
}
/* 熔豆：未熔是带孔圆豆，熔化度升高时朝「有邻豆且双方都在熔」的方向铺满到格边、孔收缩闭合。返回 (覆盖度, 豆体高度, 本格熔化度) */
vec3 bead(vec2 g, float aa){
  vec2 c = floor(g), f = fract(g) - .5;
  if (occ(c) < .5) return vec3(0.);
  float M = cellMelt(c);
  vec2 nx = c + vec2(f.x > 0. ? 1. : -1., 0.), ny = c + vec2(0., f.y > 0. ? 1. : -1.);
  float fx = occ(nx) * min(M, cellMelt(nx)), fy = occ(ny) * min(M, cellMelt(ny));
  float ux = max(abs(f.x) - fx * .5, 0.), uy = max(abs(f.y) - fy * .5, 0.);
  float p = mix(2., 7., M), R = mix(.43, .5, M);
  float d = pow(pow(ux, p) + pow(uy, p), 1. / p);
  float cov = 1. - smoothstep(R - aa, R + aa * .3, d);
  float hole = .18 * pow(max(0., 1. - M / .62), .8);
  if (hole > .005) cov *= smoothstep(hole - aa, hole + aa, length(f));
  float dome = sqrt(max(0., 1. - (d / R) * (d / R)));
  float hb = .14 * smoothstep(R, R - .1, d) + .22 * (1. - .85 * M) * dome;
  return vec3(cov, hb, M);
}
float fiber(vec2 p){ // 毛巾：三组方向的拉长脊状噪声叠成毛圈
  float dens = mix(5., 14., uP.z), len = mix(1.4, 5., uP.x), s = 0.;
  for (int k = 0; k < 3; k++){
    float a = float(k) * 2.094 + .4; mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
    vec2 q = R * p * dens; q.x /= len;
    s += pow(1. - abs(vn(q + float(k) * 13.) * 2. - 1.), 3.);
  }
  return s / 3.;
}
float towelBlob(vec2 p){ // 毛巾：毛圈压进豆面留下的一团团圆鼓凸起
  float b = .62 * vn(p * 3.4 + 5.1) + .38 * vn(p * 7.1 + 1.3);
  return smoothstep(.30, .80, b);
}
float texH(vec2 g){
  vec2 p = g / uTex.y;
  if (uStyle == 1) // 澡巾：细密均匀的小颗粒质感，凹凸感更明显
    return (.8 + 3.4 * uP.x) * (.048 * vn(p * 16.) + .022 * vn(p * 37.));
  if (uStyle == 2) return .28 * towelBlob(p) + .12 * fiber(p) - .07 * uP.y * fbm(p * .8); // 毛巾：明显毛圈凸起 + 表面绒毛
  return .008 * fbm(p * 5.);
}
float H(vec2 g, float aa){ vec3 b = bead(g, aa); return b.x * b.y + uTex.x * texH(g) * b.x * smoothstep(0., .5, b.z); }
vec3 colAt(vec2 g){ vec2 c = clamp(floor(g), vec2(0.), uDims - 1.); return texture2D(uGrid, (c + .5) / uDims).rgb; }
void main(){
  float dpr = uCanvas.y;
  vec2 css = vec2(gl_FragCoord.x / dpr, uCanvas.x - gl_FragCoord.y / dpr);
  if (css.x < uCanvas.z || css.y < uCanvas.z) discard; // 标尺留给图纸画布
  float s = uView.z;
  vec2 g = vec2((css.x - uView.x) / s, (css.y - uView.y) / s);
  if (uView.w > .5) g.x = uDims.x - g.x;
  if (g.x < 0. || g.y < 0. || g.x > uDims.x || g.y > uDims.y) discard;
  vec4 ironOv; float steamOv;
  ironOverlay(g, ironOv, steamOv);
  float aa = .9 / (s * dpr);
  vec3 b = bead(g, aa);
  if (b.x < .002){
    if (uClear > .5){ gl_FragColor = vec4(0.); return; }
    vec3 pc2 = uPaper + vec3(steamOv);
    gl_FragColor = vec4(mix(pc2, ironOv.rgb, ironOv.a), 1.);
    return;
  }
  float e = max(aa * .6, .004);
  float h0 = H(g, aa), hx = H(g + vec2(e, 0), aa), hy = H(g + vec2(0, e), aa);
  float sx = uView.w > .5 ? -1. : 1.; // 镜像时屏幕左右与格坐标相反
  vec3 n = normalize(vec3(-sx * (hx - h0) / e, (hy - h0) / e, 1.));
  vec3 L = normalize(uL), V = vec3(0., 0., 1.), Hh = normalize(L + V);
  float Mc = smoothstep(0., .5, b.z);
  vec3 alb = colAt(g);
  if (uStyle == 2){ // 毛巾：凹缝压暗、凸起顶上绒毛泛白（与 3D 同式）
    float tb = towelBlob(g / uTex.y), Mt = Mc * min(uTex.x, 1.2);
    float k = mix(.14, .34, smoothstep(.95, .55, max(alb.r, max(alb.g, alb.b))));
    alb *= mix(1., 1. + k * (tb - .4), Mt);
    alb = mix(alb, min(alb * 1.6 + .06, vec3(1.)), (.10 + .35 * fiber(g / uTex.y) * tb) * Mt); // 绒毛尖提亮本色，深色豆不发灰
  }
  if (uStyle == 1) alb = alb * mix(1., .95 + .09 * vn(g / uTex.y * 16.), Mc);
  float ndl = max(dot(n, L), 0.);
  vec3 col = alb * (uMat.x + uMat.y * ndl) / (uMat.x + uMat.y * L.z) + uMat.z * pow(max(dot(n, Hh), 0.), uMat.w);
  if (uStyle == 3 && b.x > .5){ // 细闪 / 粗闪：豆料里混的闪粒，平时几乎看不见，转到对着光的那几粒才闪
    float cs = max(uGlit.x, 1.6 / (s * dpr)); // 闪粒最小 1.6 设备像素，大板缩小时不糊成噪点
    vec2 q = mat2(.89, -.45, .45, .89) * g / cs, i = floor(q), f = fract(q) - .5 - (h22(i + 2.) - .5) * .5;
    if (h21(i + 3.1) < uGlit.y){
      vec2 rn = h22(i + 11.7); float a = rn.x * 6.283, t = sqrt(rn.y) * .9;
      vec3 fn = vec3(sin(t) * cos(a), sin(t) * sin(a), cos(t));
      vec3 fc = mix(vec3(1., .98, .94), .6 + .4 * cos(6.283 * (h21(i + 5.) + vec3(0., .33, .67))), uP.x);
      float sp = pow(max(dot(fn, Hh), 0.), uGlit.w), dot0 = 1. - smoothstep(.14, .34, length(f));
      col = mix(col, mix(col, fc, .48), uGlit.z * dot0 * uTex.x * Mc) + fc * sp * 4.8 * dot0 * uTex.x * Mc;
    }
  }
  // 分隔线：与相邻不同色的格子之间画一条细线（拼豆图纸常见画法 ✓）
  if (uSep > .5){
    vec2 cc = floor(g), ff = fract(g) - .5;
    float ew = 0.;
    if (abs(ff.x) > .38){
      vec2 nc = cc + vec2(ff.x > 0. ? 1. : -1., 0.);
      if (occ(nc) > .5 && distance(colAt(nc), colAt(cc)) > .04) ew = max(ew, smoothstep(.38, .5, abs(ff.x)));
    }
    if (abs(ff.y) > .38){
      vec2 nc = cc + vec2(0., ff.y > 0. ? 1. : -1.);
      if (occ(nc) > .5 && distance(colAt(nc), colAt(cc)) > .04) ew = max(ew, smoothstep(.38, .5, abs(ff.y)));
    }
    col = mix(col, vec3(.07, .09, .12), ew * .85);
  }
  vec3 fin = mix(uPaper, min(col, 1.), b.x) + vec3(steamOv);
  fin = mix(fin, ironOv.rgb, ironOv.a);
  gl_FragColor = uClear > .5 ? vec4(min(col, 1.), b.x) : vec4(fin, 1.);
}`;

/**
 * 创建烫豆渲染器
 * @param {object} cv 小程序 type="webgl" 节点
 * @returns {object|null} { setGrid(w,h,cells,rgbOf), render(opts) }；不支持 WebGL 时返回 null
 */
function create(cv) {
    let gl = null;
    try {
        const opts = { antialias: false, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true };
        gl = cv.getContext('webgl', opts) || cv.getContext('experimental-webgl', opts);
    } catch (e) {
        console.warn('[IRON] WebGL 不可用，退回平面画法', e);
        return null;
    }
    if (!gl) { console.warn('[IRON] 拿不到 webgl 上下文，退回平面画法'); return null; }

    const sh = (t, src) => {
        const x = gl.createShader(t);
        gl.shaderSource(x, src); gl.compileShader(x);
        if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
        return x;
    };
    let prog;
    try {
        prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
        gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) {
        console.warn('[IRON] 着色器编译/链接失败，退回平面画法', e);
        return null;
    }
    gl.useProgram(prog);
    const U = {}; const u = n => (U[n] || (U[n] = gl.getUniformLocation(prog, n)));

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aP');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    let dims = [1, 1];

    /* cells 为扁平网格（一维），rgbOf(cell) 返回 [r,g,b]（0-255） */
    function setGrid(w, h, cells, rgbOf) {
        const d = new Uint8Array(w * h * 4);
        for (let i = 0; i < w * h; i++) {
            const c = cells[i];
            if (!c || c.transparent) continue;
            const rgb = rgbOf(c), k = i * 4;
            d[k] = rgb[0]; d[k + 1] = rgb[1]; d[k + 2] = rgb[2]; d[k + 3] = 255;
        }
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        dims = [w, h];
    }

    /* o: { w,h (CSS px), dpr, ox, oy, s, mirror, ruler, progress, style, mat, melt, amp, scale, p, glit, time, clear, paper } */
    function render(o) {
        const W = Math.round(o.w * o.dpr), Hd = Math.round(o.h * o.dpr);
        if (cv.width !== W || cv.height !== Hd) { cv.width = W; cv.height = Hd; }
        const pc = o.paper || [237, 233, 223];
        // 透明区清成「纸色、alpha 0」：画布被缩放插值时板边不会混进黑色
        gl.viewport(0, 0, W, Hd);
        gl.clearColor(pc[0] / 255, pc[1] / 255, pc[2] / 255, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(u('uDims'), dims[0], dims[1]);
        gl.uniform1f(u('uProg'), o.progress);
        gl.uniform1f(u('uMeltT'), o.melt);
        gl.uniform4f(u('uView'), o.ox, o.oy, o.s, o.mirror ? 1 : 0);
        gl.uniform3f(u('uCanvas'), o.h, o.dpr, o.ruler || 0);
        gl.uniform1i(u('uStyle'), o.style);
        const p = o.p || [];
        gl.uniform3f(u('uP'), p[0] === undefined ? .5 : p[0], p[1] === undefined ? .5 : p[1], p[2] === undefined ? .5 : p[2]);
        gl.uniform2f(u('uTex'), o.amp, Math.max(o.scale, .2));
        const gq = o.glit || [.3, .3, .2, 140];
        gl.uniform4f(u('uGlit'), gq[0], gq[1], gq[2], gq[3] === undefined ? 140 : gq[3]);
        gl.uniform4fv(u('uMat'), o.mat);
        const t = o.time || 0; // 光源缓慢摆动：闪片与毛面的明暗跟着变
        gl.uniform3f(u('uL'), -.45 + .28 * Math.sin(t * .6), .6 + .22 * Math.sin(t * .43), .75);
        gl.uniform3f(u('uPaper'), pc[0] / 255, pc[1] / 255, pc[2] / 255);
        gl.uniform1f(u('uClear'), o.clear ? 1 : 0);
        gl.uniform4f(u('uIron'), o.ironX || 0, o.ironY || 0, o.ironOn ? 1 : 0, o.time || 0);
        gl.uniform1f(u('uSep'), o.sep ? 1 : 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    return { setGrid: setGrid, render: render };
}

module.exports = { create: create };
