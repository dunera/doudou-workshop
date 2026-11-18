// 拼豆图纸 · 真 3D 渲染（微信小程序 WebGL + threejs-miniprogram，three r108 兼容）
// 说明：
//  - threejs-miniprogram 官方适配器打包的是 three r108，而 InstancedMesh 直到 r109 才加入，
//    因此本文件不使用 InstancedMesh，改用「一次性合并 BufferGeometry + 顶点色」的单 Mesh 画法（单 draw call，性能友好）。
//  - three 的 require 延迟到 init() 内，若未「构建 npm」则 require 抛错被捕获，页面自动降级回 2D。
//  - 烫豆（ironOn）通过对豆子网格整体缩放（xy 外扩闭合缝隙、y 压扁）实现，不重建几何，开销极小。

// ---------- 低层几何生成（自己生成 BufferGeometry，绕开 r108 的 Geometry/BufferGeometry 差异）----------
// UV 球（单位球），返回 { pos, nor, idx, vCount, iCount }，所有顶点/索引为平面数组
const ironUtil = require('./iron.js');
function buildSphere(R, ws, hs) {
const pos = [], nor = [], idx = [];
    for (let i = 0; i <= hs; i++) {
        const v = i / hs, theta = v * Math.PI;
        const sT = Math.sin(theta), cT = Math.cos(theta);
        for (let j = 0; j <= ws; j++) {
            const u = j / ws, phi = u * 2 * Math.PI;
            const sP = Math.sin(phi), cP = Math.cos(phi);
            const x = sT * cP, y = cT, z = sT * sP;
            pos.push(R * x, R * y, R * z); nor.push(x, y, z);
        }
    }
    for (let i = 0; i < hs; i++) for (let j = 0; j < ws; j++) {
        const a = i * (ws + 1) + j, b = a + ws + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: idx, vCount: (ws + 1) * (hs + 1), iCount: ws * hs * 6 };
}
// 平面圆环（XZ 平面，法线 +Y），用于荧光环
function buildRing(inner, outer, seg) {
    const pos = [], nor = [], idx = [];
    for (let i = 0; i <= seg; i++) {
        const a = i / seg * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
        pos.push(inner * c, 0, inner * s); nor.push(0, 1, 0);
        pos.push(outer * c, 0, outer * s); nor.push(0, 1, 0);
    }
    for (let i = 0; i < seg; i++) {
        const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: idx, vCount: (seg + 1) * 2, iCount: seg * 6 };
}

// 圆润边缘的空心圆柱拼豆：直壁 + 平底/平顶圆环 + 四个圆角（fillet），中心贯通孔，底面落在 y=0（直接坐在底板上）。
// 截面轮廓（闭合环）顺序：底内缘 → 内底圆角 → 内壁顶 → 内顶圆角 → 顶面外缘 → 外顶圆角 → 外壁底 → 外底圆角 →（闭合回底内缘）。
// 每段环按角色给出正确逐顶点法线（环面=径向、底面/顶面=轴向、圆角=弧法线），光照与倒角真实。
// 返回与 buildSphere 同构的 { pos, nor, idx, vCount, iCount }，可直接喂给 mergeInstances。
function ringProf(r, y, nr, ny, seg) {
    // 旋转环：半径 r、高度 y，法线在 (r,y) 平面为 (nr, ny)，绕 Y 轴旋转到 3D
    const arr = [];
    for (let j = 0; j <= seg; j++) {
        const a = j / seg * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
        arr.push({ x: r * c, y: y, z: r * s, nx: nr * c, ny: ny, nz: nr * s });
    }
    return arr;
}
function filletRings(cr, cy, f, a0, a1, seg, sub) {
    // 圆角弧：圆心(cr,cy)、半径 f，角度 a0→a1，生成 sub+1 个旋转环；外法线 = (cos a, sin a)
    const out = [];
    for (let k = 0; k <= sub; k++) {
        const a = a0 + (a1 - a0) * (k / sub);
        const c = Math.cos(a), s = Math.sin(a);
        out.push(ringProf(cr + f * c, cy + f * s, c, s, seg));
    }
    return out;
}
function buildBead(R, height, domeH, rHole, seg) {
    const fo = Math.min(0.05, (R - rHole) * 0.35);   // 外圆角半径
    const fi = Math.min(0.03, rHole * 0.4);          // 内孔倒角半径（孔仍贯通）
    const sub = Math.max(2, Math.floor(seg / 3));    // 圆角细分
    const rings = [];
    rings.push(ringProf(rHole + fi, 0, 0, -1));                                              // 底面内缘
    filletRings(rHole + fi, fi, fi, -Math.PI / 2, Math.PI, seg, sub).forEach(r => rings.push(r)); // 内底圆角 (rHole+fi,0)→(rHole,fi)
    rings.push(ringProf(rHole, height - fi, -1, 0));                                         // 内壁顶
    filletRings(rHole + fi, height - fi, fi, Math.PI, Math.PI / 2, seg, sub).forEach(r => rings.push(r)); // 内顶圆角 (rHole,height-fi)→(rHole+fi,height)
    rings.push(ringProf(R - fo, height, 0, 1));                                              // 顶面外缘
    filletRings(R - fo, height - fo, fo, Math.PI / 2, 0, seg, sub).forEach(r => rings.push(r)); // 外顶圆角 (R-fo,height)→(R,height-fo)
    rings.push(ringProf(R, fo, 1, 0));                                                       // 外壁底
    filletRings(R - fo, fo, fo, 0, -Math.PI / 2, seg, sub).forEach(r => rings.push(r));        // 外底圆角 (R,fo)→(R-fo,0)
    const pos = [], nor = [], idx = [];
    const ringStart = [];
    for (let ri = 0; ri < rings.length; ri++) {
        ringStart[ri] = pos.length / 3;
        for (let j = 0; j < rings[ri].length; j++) {
            const v = rings[ri][j];
            pos.push(v.x, v.y, v.z); nor.push(v.nx, v.ny, v.nz);
        }
    }
    for (let ri = 0; ri < rings.length; ri++) {
        const aS = ringStart[ri], bS = ringStart[(ri + 1) % rings.length];   // 末环与首环闭合
        for (let j = 0; j < seg; j++) {
            const a0 = aS + j, a1 = aS + j + 1, b0 = bS + j, b1 = bS + j + 1;
            idx.push(a0, a1, b0, a1, b1, b0);
        }
    }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: idx, vCount: pos.length / 3, iCount: idx.length };
}

// 把 base 几何按一组实例（位置 + 各向缩放 + 颜色）合并为一个带顶点色的 BufferGeometry
function mergeInstances(THREE, base, instances) {
    const n = instances.length;
    const vCount = base.vCount, iCount = base.iCount;
    const totalV = vCount * n;
    const positions = new Float32Array(totalV * 3);
    const normals = new Float32Array(totalV * 3);
    const colors = new Float32Array(totalV * 3);
    const idx = (totalV > 65535) ? new Uint32Array(iCount * n) : new Uint16Array(iCount * n);
    const col = new THREE.Color();
    let p = 0, ip = 0;
    let warned = false;
    for (let k = 0; k < n; k++) {
        const it = instances[k];
        const sx = it.sx, sy = it.sy, sz = it.sz;
        // 颜色兜底：hex 缺失/非法时 Color.set 会失败并留下黑色 ✗ → 这里兜成白 + 警告一次 ✓
        if (it.hex && /^#[0-9a-fA-F]{6}$/.test(it.hex)) col.set(it.hex);
        else {
            if (!warned) { console.warn('[GL3D] 豆子颜色缺失/非法：', it.hex); warned = true; }
            col.setRGB(1, 1, 1);
        }
        if (it.heat && it.heat > 0) {
            col.r = Math.min(1, col.r + 0.58 * it.heat);
            col.g = Math.min(1, col.g + 0.36 * it.heat);
            col.b = Math.min(1, col.b + 0.14 * it.heat);
        }
        const baseIdx = k * vCount;
        for (let v = 0; v < vCount; v++) {
            let x = base.pos[v * 3], y = base.pos[v * 3 + 1], z = base.pos[v * 3 + 2];
            // 熔化时内孔逐渐收缩，外缘向有邻豆方向“方化融合”闭合四角缝隙
            const radius = Math.hypot(x, z);
            if (it.holeScale !== undefined && radius <= 0.231) {
                x *= it.holeScale; z *= it.holeScale;
            } else if (it.melt && it.melt > 0.01 && radius > 0.231) {
                const maxC = Math.max(Math.abs(x), Math.abs(z), 1e-6);
                const sqScale = radius / maxC;
                const sqX = x * sqScale, sqZ = z * sqScale;
                const fuseX = x >= 0 ? (it.nE || 0) : (it.nW || 0);
                const fuseZ = z >= 0 ? (it.nS || 0) : (it.nN || 0);
                const fuse = Math.min(1, Math.max(fuseX, fuseZ) * 0.85 + it.melt * 0.15);
                const mx = x + (sqX - x) * fuse;
                const mz = z + (sqZ - z) * fuse;
                const edgeExt = it.sep ? 0.485 : 0.506;
                const ex = 0.46 + (edgeExt - 0.46) * fuseX + (0.482 - 0.46) * (1 - fuseX) * it.melt;
                const ez = 0.46 + (edgeExt - 0.46) * fuseZ + (0.482 - 0.46) * (1 - fuseZ) * it.melt;
                x = mx * (ex / 0.46);
                z = mz * (ez / 0.46);
            }
            positions[p] = it.x + x * sx; positions[p + 1] = it.y + y * sy; positions[p + 2] = it.z + z * sz;
            // 用法线基（几何自带）按实例各向缩放求逆并归一，避免退化环/扁平面法线为零或错误
            let nx = base.nor[v * 3] / sx, ny = base.nor[v * 3 + 1] / sy, nz = base.nor[v * 3 + 2] / sz;
            const nl = Math.hypot(nx, ny, nz) || 1;
            normals[p] = nx / nl; normals[p + 1] = ny / nl; normals[p + 2] = nz / nl;
            colors[p] = col.r; colors[p + 1] = col.g; colors[p + 2] = col.b;
            p += 3;
        }
        for (let t = 0; t < iCount; t++) idx[ip++] = base.idx[t] + baseIdx;
    }
    const geo = new THREE.BufferGeometry();
    geo.addAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.addAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.addAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    return geo;
}

// 单位圆柱（轴 Y、半径 1、高 1、含顶/底盖），用于批量生成定位柱（peg）。
function makeCylinder(seg) {
    const pos = [], nor = [], idx = [];
    for (let j = 0; j <= seg; j++) {
        const a = j / seg * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
        pos.push(c, -0.5, s); nor.push(c, 0, s);
        pos.push(c, 0.5, s); nor.push(c, 0, s);
    }
    for (let j = 0; j < seg; j++) {
        const a = j * 2, b = a + 2;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    let base = pos.length / 3;
    pos.push(0, 0.5, 0); nor.push(0, 1, 0);
    for (let j = 0; j <= seg; j++) { const a = j / seg * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); pos.push(c, 0.5, s); nor.push(0, 1, 0); }
    for (let j = 0; j < seg; j++) idx.push(base, base + 2 + j, base + 1 + j);
    base = pos.length / 3;
    pos.push(0, -0.5, 0); nor.push(0, -1, 0);
    for (let j = 0; j <= seg; j++) { const a = j / seg * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); pos.push(c, -0.5, s); nor.push(0, -1, 0); }
    for (let j = 0; j < seg; j++) idx.push(base, base + 1 + j, base + 2 + j);
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: idx, vCount: pos.length / 3, iCount: idx.length };
}
// 把单位几何按一组实例（位置 + 各向缩放）合并为一个静态 BufferGeometry（无顶点色）
function mergeStatic(THREE, base, items) {
    const n = items.length;
    const vCount = base.vCount, iCount = base.iCount;
    const totalV = vCount * n;
    const positions = new Float32Array(totalV * 3);
    const normals = new Float32Array(totalV * 3);
    const idx = (totalV > 65535) ? new Uint32Array(iCount * n) : new Uint16Array(iCount * n);
    let p = 0, ip = 0;
    for (let k = 0; k < n; k++) {
        const it = items[k], sx = it.sx, sy = it.sy, sz = it.sz;
        const baseIdx = k * vCount;
        for (let v = 0; v < vCount; v++) {
            const x = base.pos[v * 3], y = base.pos[v * 3 + 1], z = base.pos[v * 3 + 2];
            positions[p] = it.x + x * sx; positions[p + 1] = it.y + y * sy; positions[p + 2] = it.z + z * sz;
            let nx = base.nor[v * 3] / sx, ny = base.nor[v * 3 + 1] / sy, nz = base.nor[v * 3 + 2] / sz;
            const nl = Math.hypot(nx, ny, nz) || 1;
            normals[p] = nx / nl; normals[p + 1] = ny / nl; normals[p + 2] = nz / nl;
            p += 3;
        }
        for (let t = 0; t < iCount; t++) idx[ip++] = base.idx[t] + baseIdx;
    }
    const geo = new THREE.BufferGeometry();
    geo.addAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.addAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    return geo;
}

class GL3D {
    constructor() {
        this.ready = false;
        this.disposed = false;
        this._loop = false;
        this.raf = 0;
        this.beads = null;        // THREE.Mesh（合并几何）
        this.beadMat = null;
        this.rings = null;        // THREE.Mesh（合并荧光环）
        this.ringMat = null;
        this.board = null;
        this.edge = null;
        this.pegs = null;          // THREE.Mesh（合并定位柱）
        this.keyLight = null;      // 主光（投射阴影）
        this.sphereBase = null;
        this.ringBase = null;
        this.THREE = null;
        this.canvas = null;
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.spherical = { radius: 30, theta: Math.PI * 0.25, phi: Math.PI * 0.32 };
        this._tTheta = this.spherical.theta;   // 相机角度目标值（带阻尼过渡）
        this._tPhi = this.spherical.phi;
        this.targetRadius = 30;
        this._boardW = -1;
        this._boardH = -1;
        this._beadSig = '';
        this._ringSig = '';
        this._firstFit = true;
    }

    // 初始化 Three.js 场景。失败返回 null（调用方据此降级 2D）。
    init(canvas, opts) {
        if (this.ready || this.disposed) return this;
        let createScopedThreejs = null;
        // 优先用工程内已修补的 three-vendor.js：它在 P() 里给 canvas 重定义 style/clientHeight/clientWidth
        // 时加了 try/catch，可避开「Cannot redefine property: style」崩溃；且自包含、不依赖「构建 npm」映射。
        // 只有它缺失时才回退到 npm 包（npm 副本也已打过同样的补丁，见下方注释）。
        // three.js 只保留工程内这一份（three-vendor.js ✓ 已修补 style 重定义崩溃 ✓、自包含 ✓）
        // 之前还打包了一份 miniprogram_npm/threejs-miniprogram 做兜底 ✗ → 包体多 583KB ✗ 超 2MB 上限 ✗
        try {
            ({ createScopedThreejs } = require('./three-vendor.js'));
        } catch (e) {
            console.error('[GL3D] three.js 适配器不可用（three-vendor.js）', e);
            return null;
        }
        let THREE;
        try { THREE = createScopedThreejs(canvas); } catch (e) { console.error('[GL3D] createScopedThreejs 失败', e); return null; }
        this.THREE = THREE; this.canvas = canvas;

        let renderer;
        try {
            renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
        } catch (e) { console.error('[GL3D] WebGLRenderer 创建失败（设备可能不支持 WebGL）', e); return null; }
        renderer.setPixelRatio(Math.min(opts.dpr || 2, 2));
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.0;
        if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        // 注意：不要用 shadowMap.autoUpdate=false ✗
        // —— 这个 three 构建里 needsUpdate 没能把阴影贴图正确填上 ✓
        //    → 深度全为 0 ✓ → 所有片元都判定「在阴影里」✓ → **整个场景全黑** ✓。
        // 宁可每帧重算（正确 ✓），也不冒这个风险 ✓。
        renderer.shadowMap.autoUpdate = true;
        this.renderer = renderer;

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0xf5efe2);
        this.scene = scene;

        const camera = new THREE.PerspectiveCamera(42, (opts.width || 350) / Math.max(1, opts.height || 350), 0.3, 2000);
        this.camera = camera;

        // 灯光：拉开主光与环境光/补光比，强化豆壁明暗对比、投影与边缘高光，让 3D 立体感更明显
        scene.add(new THREE.HemisphereLight(0xffffff, 0x22303e, 0.58));
        const key = new THREE.DirectionalLight(0xfff1e0, 1.65); key.position.set(1.1, 2.2, 0.9); key.castShadow = true;
        // 1024 阴影贴图配合 PCFSoftShadowMap 兼顾柔和边缘与移动端 GPU 性能（比 2048 省 4 倍填充率）
        key.shadow.mapSize.width = 1024; key.shadow.mapSize.height = 1024;
        // 阴影自遮挡（acne）会把豆子整片压黑 ✓：2048 的阴影图铺满整块板 ✓
        // → 每个 texel 约 0.05 个格子 ✓，原来的 normalBias 0.02 太小 ✓ → 必须加大 ✓
        key.shadow.bias = -0.002; key.shadow.normalBias = 0.09;
        scene.add(key); this.keyLight = key;
        const fill = new THREE.DirectionalLight(0xdce8ff, 0.48); fill.position.set(-1.4, 1.0, 1.6); scene.add(fill);
        const rim = new THREE.DirectionalLight(0xffffff, 0.65); rim.position.set(-1.1, 0.8, -1.4); scene.add(rim);
        // 雾随镜头距离缩放：远处自然融入奶白桌面背景，近处不会被压暗
        scene.fog = new THREE.Fog(0xf5efe2, 20, 60);

        this.boardGroup = new THREE.Group(); scene.add(this.boardGroup);
        this.beadGroup = new THREE.Group(); scene.add(this.beadGroup);

        // 地面 + 网格（奶白纸面风：与 2D 画布一致的暖米色工作台，承接豆板柔和投影）
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: 0xf2ebdc, roughness: 0.95 }));
        ground.rotation.x = -Math.PI / 2; ground.position.y = -0.62; ground.receiveShadow = true;
        this.boardGroup.add(ground); this.ground = ground;
        const grid = new THREE.GridHelper(900, 90, 0xd8cebc, 0xe6decb);
        grid.position.y = -0.60; this.boardGroup.add(grid); this.gridHelper = grid;

        // 复用基础几何（真实拼豆空心圆柱 + 荧光环），高度 0.74 更接近实物 5mm×5mm 比例，立体感更强
        this.beadBase = buildBead(0.46, 0.74, 0.2, 0.2, 12);
        this.ringBase = buildRing(0.42, 0.72, 24);
        // 拼豆几何为闭合流形，使用 FrontSide 避免背面片元重复着色
        this.beadMat = new THREE.MeshStandardMaterial({ vertexColors: THREE.VertexColors, roughness: 0.36, metalness: 0.0, side: THREE.FrontSide });
        this.ringMat = new THREE.MeshBasicMaterial({ vertexColors: THREE.VertexColors, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
        // 复用临时向量，避免 _frame() 每帧分配对象引发 GC
        this._tmpV1 = new THREE.Vector3();
        this._tmpV2 = new THREE.Vector3();

        this.ready = true;
        this.resize(opts.width || 350, opts.height || 350);
        // 用 WebGL 画布自身的 createImage 加载拼豆笔贴图，避免未先点过 2D 画布或跨画布引用导致 3D 光标不显示
        try {
            if (this.canvas && typeof this.canvas.createImage === 'function') {
                const cImg = this.canvas.createImage();
                cImg.onload = () => { if (!this.disposed) this.setCursorImage(cImg); };
                cImg.src = '/pages/studio/tool-hd.png';
            }
        } catch (e) { }
        return this;
    }

    resize(w, h) {
        if (!this.ready) return;
        if (!(w > 0 && h > 0)) return;
        const oldFit = this.fitRadius;
        this.viewW = w; this.viewH = h;
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / Math.max(1, h);
        this.camera.updateProjectionMatrix();
        if (this._gw && this._gh) {
            const newFit = this.fitDistance(this._gw, this._gh);
            if (oldFit) this.targetRadius *= newFit / oldFit;
            this.fitRadius = newFit;
        }
        this.wake();
    }

    fitDistance(w, h) {
        const halfDiagonal = Math.hypot(w, h) * 0.5 + 1;
        const vertical = (this.camera.fov || 42) * Math.PI / 360;
        const horizontal = Math.atan(Math.tan(vertical) * Math.max(0.01, this.camera.aspect));
        if (this._camTilt === 'top') {
            return Math.max((w * 0.5 + 1) / Math.tan(horizontal), (h * 0.5 + 1) / Math.tan(vertical)) * 1.1 + 1;
        }
        return halfDiagonal / Math.sin(Math.min(vertical, horizontal)) * 1.08;
    }

    setTilt(tilt) {
        if (this._camTilt === tilt) return;
        const oldFit = this.fitRadius;
        this._camTilt = tilt;
        this._tPhi = tilt === 'top' ? 0.025 : 0.82;
        this._tTheta = tilt === 'top' ? Math.PI / 2 : Math.PI / 4;
        this.panTargetX = 0; this.panTargetZ = 0;
        if (this._gw && this._gh && oldFit) {
            this.fitRadius = this.fitDistance(this._gw, this._gh);
            this.targetRadius *= this.fitRadius / oldFit;
        }
        this.wake();
    }

    // 依据页面数据重建豆子 / 荧光环 / 底板
    update(page) {
        if (!this.ready) return;
        const d = page.data;
        this.setTilt(d.camTilt);
        // 快路径：网格版本、烫豆进度、选中色都没变 → 只更新光标即可 ✓
        // （每次落笔/移动都要重扫整张网格 ✗，52×52 就是 2700 次 ✗）
        const _melt0 = (typeof page._ironMelt === 'number') ? page._ironMelt : (d.ironMelt || 0);
        // 签名 = 落笔计数 ✓ + 网格数组引用是否变过 ✓（撤销/换尺寸/换模板会换数组 ✓）
        // + 板宽高 + 旋转角 ✓（旋转会互换 gridW/gridH，必须入签名，否则 3D 快路径把旋转当"无变化"跳过重建 → 模型不转）
        const sig = (page._paintCount || 0)
            + '|' + (d.gridW || 0) + 'x' + (d.gridH || 0) + '|' + (d.rotate || 0)
            + '|' + (d.ironOn ? _melt0.toFixed(3) + ':' + d.ironStyle : '') + '|' + (d.activeCode || '')
            + '|' + (d.mirror ? 1 : 0);   // 镜像不改变 grid 数组引用与落笔计数，必须单独入签名，否则 3D 下切镜像不重建
        if (sig === this._lastSig && page.grid === this._lastGridRef) {
            if (d.cursorCell) this.setCursor(d.cursorCell);
            this.wake();
            return;
        }
        this.wake();
        this._lastSig = sig;
        this._lastGridRef = page.grid;
        const sourceGrid = page.grid, gridW = d.gridW, gridH = d.gridH;
        this._gw = gridW; this._gh = gridH;   // 拾取用
        const grid = d.mirror ? sourceGrid.reduce((out, cell, i) => { const x = i % gridW, y = Math.floor(i / gridW); out[y * gridW + (gridW - 1 - x)] = cell; return out; }, new Array(sourceGrid.length)) : sourceGrid;
        if (!grid) return;
        const THREE = this.THREE;
        const spacing = 1.0, offX = (gridW - 1) / 2, offZ = (gridH - 1) / 2;
        const ironOn = !!d.ironOn;
        const melt = (typeof page._ironMelt === 'number') ? page._ironMelt : (d.ironMelt || 0);
        const style = d.ironStyle || 'plain';
        // 各烫法的 3D 效果参数：kFlat = 压扁程度（越大压越扁，毛巾/澡巾“熨透”更扁），
        // kExp = 膨胀填缝系数（越大粘得越紧），roughness/metalness/emissive 控制表面质感。
        // 目的：让不同烫法在 3D 下区分明显（之前毛巾=澡巾、细闪=粗闪，材质完全相同）。
        const IRON3D = {
            plain:  { kFlat: 0.78, kExp: 0.0, roughness: 0.36, metalness: 0.06, emissive: 0x000000 },
            towel:  { kFlat: 0.84, kExp: 0.0, roughness: 0.96, metalness: 0.0,  emissive: 0x000000 },
            bath:   { kFlat: 0.82, kExp: 0.0, roughness: 0.84, metalness: 0.0,  emissive: 0x060606 },
            fine:   { kFlat: 0.66, kExp: 0.0, roughness: 0.12, metalness: 0.22, emissive: 0x161616 },
            coarse: { kFlat: 0.64, kExp: 0.0, roughness: 0.20, metalness: 0.30, emissive: 0x222222 },
            sep:    { kFlat: 0.76, kExp: 0.0, roughness: 0.45, metalness: 0.0,  emissive: 0x000000 },
        };
        const iron3d = IRON3D[style] || IRON3D.plain;
        // 烫豆重建签名：格子位置、熔度、开关三者一致才复用几何。
        // 之前 shapeKey 不含熔度 → 切烫豆后几何不重建，压扁/膨胀完全看不到（bug）。
        const ironSig = ironOn ? style + ':' + melt.toFixed(3) : '-';

        // 收集非透明豆。签名用数值哈希而不是长字符串：
        // 140×156 的板拼字符串每次要 60 万字符，每次落笔都拼一遍会明显卡顿
        const cells = [];
        let shapeH = 2166136261 >>> 0, colorH = 2166136261 >>> 0;
        const mix = (h, v) => { h ^= (v >>> 0); return Math.imul(h, 16777619) >>> 0; };
        for (let y = 0; y < gridH; y++) for (let x = 0; x < gridW; x++) {
            const c = grid[y * gridW + x];
            if (c && !c.transparent) {
                cells.push({ x: x, y: y, hex: c.hex, code: c.code });
                shapeH = mix(mix(shapeH, x), y);
                const code = c.code || '';
                for (let i = 0; i < code.length; i++) colorH = mix(colorH, code.charCodeAt(i));
            }
        }
        const shapeKey = shapeH + ':' + cells.length + ':' + gridW + 'x' + gridH;
        const colorKey = colorH + ':' + cells.length;

        // 豆子几何统一走 16×16 分块更新：
        // - 平时/落笔：只重建被修改的那几块；
        // - 3D 模拟烫豆动画中：只重建熔化前沿（0 < mc < 1）经过的那 2~4 块，未熔块('zero')与已熔块('full')直接复用缓存几何，避免每帧整板重建卡顿。
        if (this.beads) { this.beadGroup.remove(this.beads); this.beads.geometry.dispose(); this.beads = null; }
        this._updateBeadChunks(cells, gridW, gridH, spacing, THREE, ironOn ? iron3d : null, ironOn ? style : '', ironOn ? grid : null, ironOn ? melt : 0);
        this._beadShapeKey = null; this._beadIronSig = null;

        // 烫豆过程可见化：熔化前沿（正在被熨的那一格）加一圈热区光环 ✓
        if (ironOn) {
            // 熔化前沿：熨斗沿「左上→右下」对角线扫过 ✓ → 只看这条对角线附近的格子即可 ✓
            // （原来每帧对 2700 格全算一遍 ✗ → 改成约 100 格 ✓，视觉完全一样 ✓）
            let fx = null, fy = null, best = -1;
            const diag = gridW + gridH - 2;
            const front = Math.max(0, Math.min(diag, Math.round(((melt - 0.175) / 0.55) * diag)));
            for (let k = -4; k <= 4; k++) {
                const sIdx = front + k;
                if (sIdx < 0 || sIdx > diag) continue;
                // 对角线 s = c + r → 沿这条线找出 r（c = s - r）
                for (let r = Math.max(0, sIdx - gridW + 1); r <= Math.min(gridH - 1, sIdx); r++) {
                    const c = sIdx - r;
                    if (c < 0 || c >= gridW) continue;
                    const mc = ironUtil.ironCellMelt(r, c, melt, gridW, gridH);
                    if (mc > best) { best = mc; fx = c; fy = r; }
                }
            }
            this._ensureHeatRing();
            if (fx !== null && best > 0 && best < 1) {
                this.heatRing.visible = true;
                this.heatRing.position.set(fx - offX, 0.78, fy - offZ);
                const s2 = 0.9 + 0.25 * Math.sin(Date.now() * 0.008);
                this.heatRing.scale.set(s2, s2, s2);
            } else if (this.heatRing) {
                this.heatRing.visible = false;
            }
        } else if (this.heatRing) {
            this.heatRing.visible = false;
        }
        const m = this.beadMat;
        if (ironOn) {
            // 按烫法差异化表面质感：毛巾/澡巾哑光（几乎无高光）、细闪/粗闪光亮、无孔中性
            m.roughness = iron3d.roughness;
            m.metalness = iron3d.metalness;
            m.emissive = new THREE.Color(iron3d.emissive);
        } else {
            m.roughness = 0.5; m.metalness = 0; m.emissive = new THREE.Color(0x000000);
        }

        // 底板 + 红边
        this._buildBoard(gridW, gridH, spacing, THREE);
        // 定位柱高于熔化后的豆面，会穿透并遮住成品；烫豆预览时隐藏。
        if (this.pegs) this.pegs.visible = !ironOn;
        if (this.renderer && this.renderer.shadowMap) this.renderer.shadowMap.needsUpdate = true;

        // 拼豆笔指示环（页面给的光标格）
        // 光标格由 GL 自己记住 ✓（页面不再用 setData 传 ✓ → 避免整页重渲染 ✓）
        if (this._cursorCell) this.setCursor(this._cursorCell);
        else if (this.cursorMesh) this.cursorMesh.visible = false;

        // 荧光环：选中色豆底四周（activeCode）
        const code = d.activeCode;
        const picked = code ? cells.filter(c => (grid[c.y * gridW + c.x] && grid[c.y * gridW + c.x].code) === code) : [];
        const ringSig = (code || '') + '_' + picked.length + '_' + (code ? shapeKey + ':' + colorKey : '');
        if (ringSig !== this._ringSig) {
            this._ringSig = ringSig;
            if (picked.length) {
                const baseHex = (d.currentColor && d.currentColor.hex) ? d.currentColor.hex : '#ffffff';
                const c2 = new THREE.Color(baseHex).multiplyScalar(1.7);
                const hex = '#' + c2.getHexString();
                const inst = picked.map(c => ({ x: (c.x - offX) * spacing, y: 0.02, z: (c.y - offZ) * spacing, sx: 1, sy: 1, sz: 1, hex: hex }));
                const geo = mergeInstances(THREE, this.ringBase, inst);
                if (this.rings) { this.beadGroup.remove(this.rings); this.rings.geometry.dispose(); }
                this.rings = new THREE.Mesh(geo, this.ringMat);
                this.beadGroup.add(this.rings);
            } else if (this.rings) {
                this.beadGroup.remove(this.rings); this.rings.geometry.dispose(); this.rings = null;
            }
        }

        // 相机距离按板子尺寸自适应（仅首次）
        // Perspective camera distance must account for its field of view and the board diagonal.
        // The old 0.62×max-side distance cropped most of a portrait board on phone screens.
        const halfDiagonal = Math.hypot(gridW * spacing, gridH * spacing) * 0.5;
        const fitRadius = this.fitDistance(gridW * spacing, gridH * spacing);
        this.fitRadius = fitRadius;
        // 只有「首次」或「板子尺寸变了」才重置机位。
        // 之前每次 update 都把 targetRadius 拉回 fit → 用户手动放大后，选个颜色/烫一下都会触发 update，
        // 镜头被拉回默认距离，画面突然缩小（而工具条上的缩放百分比还是旧值，看着很矛盾）。
        const sideKey = gridW + 'x' + gridH;
        if (this._firstFit || this._fitSide !== sideKey) {
            this.targetRadius = fitRadius;
            this._fitSide = sideKey;
            if (this._firstFit) { this.spherical.radius = fitRadius; this._firstFit = false; }
        }
        // 主光阴影相机随板子尺寸自适应，保证整板投影不裁切
        if (this.keyLight) {
            const sc = this.keyLight.shadow.camera;
            const b = halfDiagonal + 3;
            sc.left = -b; sc.right = b; sc.top = b; sc.bottom = -b; sc.near = 0.5; sc.far = 400;
            sc.updateProjectionMatrix();
        }
    }

    // 按 16×16 分块，单格修改或烫豆扫描均只重建受影响的块，避免整板反复分配几何。
    _updateBeadChunks(cells, gridW, gridH, spacing, THREE, ironStyle, styleKey, gridRef, melt) {
        const size = 16, groups = Object.create(null);
        const ox = (gridW - 1) / 2, oz = (gridH - 1) / 2;
        const occAt = (rx, ry) => (gridRef && rx >= 0 && ry >= 0 && rx < gridW && ry < gridH) ? gridRef[ry * gridW + rx] : null;
        for (let i = 0; i < cells.length; i++) {
            const c = cells[i], key = Math.floor(c.x / size) + ',' + Math.floor(c.y / size);
            if (!groups[key]) groups[key] = [];
            groups[key].push(c);
        }
        const chunks = this._beadChunks || (this._beadChunks = Object.create(null));
        for (const key in chunks) {
            if (!groups[key]) { this.beadGroup.remove(chunks[key].mesh); chunks[key].mesh.geometry.dispose(); delete chunks[key]; }
        }
        if (!this._chunkBase) this._chunkBase = buildBead(0.46, 0.74, 0.2, 0.2, 9);
        const mVal = ironStyle ? (melt === undefined ? 1 : Math.max(0, Math.min(1, melt))) : 0;
        const meltQ = mVal <= 0 ? 0 : (mVal >= 1 ? 1 : Math.round(mVal * 50) / 50);
        const diag = Math.max(gridW + gridH - 2, 1);
        for (const key in groups) {
            const group = groups[key];
            let chunkMeltTag = '-';
            if (ironStyle) {
                if (meltQ >= 1) chunkMeltTag = 'full';
                else if (meltQ <= 0) chunkMeltTag = 'zero';
                else {
                    const comma = key.indexOf(',');
                    const gx = Number(key.slice(0, comma)), gy = Number(key.slice(comma + 1));
                    const cx0 = gx * size, cy0 = gy * size;
                    const cx1 = Math.min(gridW - 1, cx0 + size - 1), cy1 = Math.min(gridH - 1, cy0 + size - 1);
                    if (meltQ <= (cx0 + cy0) / diag * 0.55) chunkMeltTag = 'zero';
                    else if (meltQ >= (cx1 + cy1) / diag * 0.55 + 0.43) chunkMeltTag = 'full';
                    else chunkMeltTag = meltQ.toFixed(2);
                }
            }
            // 格子、颜色、尺寸和该块熔化态加入签名；扫描前沿之外的块签名不变，直接跳过。
            const styleTag = chunkMeltTag === 'zero' || chunkMeltTag === '-' ? '-' : (styleKey || '') + '@' + chunkMeltTag;
            const signature = gridW + 'x' + gridH + '|' + styleTag + '|' + group.map(c => c.x + ',' + c.y + ',' + c.hex).join(';');
            if (chunks[key] && chunks[key].signature === signature) continue;
            const instances = group.map(c => {
                if (!ironStyle || chunkMeltTag === 'zero') {
                    return { x: (c.x - ox) * spacing, y: 0, z: (c.y - oz) * spacing, sx: 1, sy: 1, sz: 1, holeScale: 1, hex: c.hex };
                }
                if (chunkMeltTag === 'full') {
                    let sep = false;
                    const nb = (dx, dy) => {
                        const q = occAt(c.x + dx, c.y + dy);
                        if (!q || q.transparent) return 0;
                        if (styleKey === 'sep' && q.code !== c.code) { sep = true; return 0; }
                        return 1;
                    };
                    return {
                        x: (c.x - ox) * spacing, y: 0, z: (c.y - oz) * spacing,
                        sx: 1, sy: 1 - ironStyle.kFlat, sz: 1, holeScale: 0.04,
                        melt: 1, nE: nb(1, 0), nW: nb(-1, 0), nS: nb(0, 1), nN: nb(0, -1), sep: sep,
                        hex: c.hex
                    };
                }
                const mc = ironUtil.ironCellMelt(c.y, c.x, meltQ, gridW, gridH);
                const sy = 1 - ironStyle.kFlat * mc;
                const holeScale = 1 - 0.96 * mc;
                const heat = (mc > 0.005 && mc < 0.45) ? Math.sin((mc / 0.45) * Math.PI) : 0;
                let sep = false;
                const nbMelt = (dx, dy) => {
                    const q = occAt(c.x + dx, c.y + dy);
                    if (!q || q.transparent) return 0;
                    if (styleKey === 'sep' && q.code !== c.code) { sep = true; return 0; }
                    return Math.min(mc, ironUtil.ironCellMelt(c.y + dy, c.x + dx, meltQ, gridW, gridH));
                };
                return {
                    x: (c.x - ox) * spacing, y: 0, z: (c.y - oz) * spacing,
                    sx: 1, sy: sy, sz: 1, holeScale: holeScale,
                    melt: mc, nE: nbMelt(1, 0), nW: nb(-1, 0), nS: nb(0, 1), nN: nb(0, -1), sep: sep, heat: heat,
                    hex: c.hex
                };
            });
            const geo = mergeInstances(THREE, this._chunkBase, instances);
            if (chunks[key]) { this.beadGroup.remove(chunks[key].mesh); chunks[key].mesh.geometry.dispose(); }
            const mesh = new THREE.Mesh(geo, this.beadMat);
            mesh.castShadow = true; mesh.receiveShadow = true;
            this.beadGroup.add(mesh); chunks[key] = { mesh: mesh, signature: signature };
        }
    }

    _disposeBeadChunks() {
        const chunks = this._beadChunks;
        if (!chunks) return;
        for (const key in chunks) { this.beadGroup.remove(chunks[key].mesh); chunks[key].mesh.geometry.dispose(); }
        this._beadChunks = null;
    }

    // 只换颜色时原地改颜色缓冲（不重建几何）
    _updateBeadColors(cells) {
        const geo = this.beads && this.beads.geometry;
        if (!geo || !this._beadBase) return;
        const attr = geo.getAttribute('color');
        if (!attr || !attr.array) return;
        const arr = attr.array;
        const vCount = this._beadBase.vCount;
        const col = new this.THREE.Color();
        for (let k = 0; k < cells.length; k++) {
            if (cells[k].hex && /^#[0-9a-fA-F]{6}$/.test(cells[k].hex)) col.set(cells[k].hex);
            else { console.warn('[GL3D] 豆子颜色缺失/非法：', cells[k].hex); col.setRGB(1, 1, 1); }
            const base = k * vCount;
            for (let v = 0; v < vCount; v++) {
                const o = (base + v) * 3;
                arr[o] = col.r; arr[o + 1] = col.g; arr[o + 2] = col.b;
            }
        }
        attr.needsUpdate = true;
    }
    _buildBoard(gridW, gridH, spacing, THREE) {
        if (this._boardW === gridW && this._boardH === gridH && this.board) return;
        if (this.board) { this.boardGroup.remove(this.board); this.board.geometry.dispose(); this.board.material.dispose(); }
        if (this.edge) { this.boardGroup.remove(this.edge); this.edge.geometry.dispose(); this.edge.material.dispose(); }
        if (this.pegs) { this.boardGroup.remove(this.pegs); this.pegs.geometry.dispose(); this.pegs.material.dispose(); }
        const w = gridW * spacing + 0.6, h = gridH * spacing + 0.6;
        const bw = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, h), new THREE.MeshStandardMaterial({ color: 0x1f2a37, roughness: 0.9 }));
        bw.position.y = -0.3; bw.receiveShadow = true; this.boardGroup.add(bw); this.board = bw;
        // 定位柱（peg）：每个格点一根小圆柱，半径略小于豆孔、高度略高于豆顶，使豆孔套在柱上（类真实 pegboard）
        const pegR = 0.17, pegH = 0.60, pegSeg = 8;
        const offX = (gridW - 1) / 2, offZ = (gridH - 1) / 2;
        const items = [];
        for (let y = 0; y < gridH; y++) for (let x = 0; x < gridW; x++) {
            items.push({ x: (x - offX) * spacing, y: pegH / 2, z: (y - offZ) * spacing, sx: pegR, sy: pegH, sz: pegR });
        }
        const pegGeo = mergeStatic(THREE, makeCylinder(pegSeg), items);
        const pegMat = new THREE.MeshStandardMaterial({ color: 0x364859, roughness: 0.55 });
        const pegs = new THREE.Mesh(pegGeo, pegMat); pegs.receiveShadow = true; pegs.castShadow = false;
        this.boardGroup.add(pegs); this.pegs = pegs;
        this._boardW = gridW; this._boardH = gridH;
    }

    // 烫豆热区光环：套在正在熔化的那一格上（让 3D 的烫豆过程看得见 ✓）
    _ensureHeatRing() {
        if (this.heatRing || !this.THREE || !this.scene) return;
        const THREE = this.THREE;
        const g = new THREE.RingGeometry(0.34, 0.52, 24);
        g.rotateX(-Math.PI / 2);
        const m = new THREE.MeshBasicMaterial({ color: 0xFF9A3C, transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide });
        this.heatRing = new THREE.Mesh(g, m);
        this.heatRing.renderOrder = 998;
        this.heatRing.visible = false;
        this.scene.add(this.heatRing);
    }

    // 触摸轨道控制（单指旋转，双指捏合缩放 + 拧转）
    // 屏幕(画布内)坐标 → 板格坐标：相机是固定球坐标，手算射线与板平面 y=0 的交点
    pickCell(px, py) {
        const THREE = this.THREE;
        const W = this.viewW || 1, H = this.viewH || 1;
        if (!THREE || !this.camera || !this._gw || !this._gh) return null;
        const ndcX = (px / W) * 2 - 1;
        const ndcY = 1 - (py / H) * 2;
        const v = new THREE.Vector3(ndcX, ndcY, 0.5);
        try { v.unproject(this.camera); } catch (e) { return null; }
        const dir = v.sub(this.camera.position).normalize();
        if (Math.abs(dir.y) < 1e-6) return null;
        const t = -this.camera.position.y / dir.y;
        if (t <= 0) return null;
        const pt = this.camera.position.clone().add(dir.multiplyScalar(t));
        const col = Math.round(pt.x + (this._gw - 1) / 2);
        const row = Math.round(pt.z + (this._gh - 1) / 2);
        if (col < 0 || row < 0 || col >= this._gw || row >= this._gh) return null;
        return { col: col, row: row };
    }

    // 拼豆笔指示环：浮在板面上方（3D 里 2D 浮层会被 WebGL 原生层挡住，只能画在场景里）
    _ensureCursor() {
        if (this.cursorMesh || !this.THREE) return;
        const THREE = this.THREE;
        const g = new THREE.RingGeometry(0.34, 0.48, 20);
        g.rotateX(-Math.PI / 2);
        const m = new THREE.MeshBasicMaterial({ color: 0xFF6B7E, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide });
        this.cursorMesh = new THREE.Mesh(g, m);
        this.cursorMesh.renderOrder = 999;
        this.cursorMesh.visible = false;
        this.scene.add(this.cursorMesh);
    }

    // 拼豆笔贴图光标：3D 里 2D 浮层会被 WebGL 原生层挡住 → 用场景里的贴图面片
    setCursorImage(img) {
        if (!img || !this.THREE || this._cursorImg === img) return;
        this._cursorImg = img;
        const THREE = this.THREE;
        try {
            if (!this.cursorTex) {
                const tex = new THREE.Texture();
                tex.image = img;
                // 80×84 为非 2 的幂纹理，WebGL1 下必须禁用 mipmap 并使用 CLAMP_TO_EDGE，否则真机不显示
                tex.minFilter = THREE.LinearFilter;
                tex.magFilter = THREE.LinearFilter;
                tex.generateMipmaps = false;
                tex.wrapS = THREE.ClampToEdgeWrapping;
                tex.wrapT = THREE.ClampToEdgeWrapping;
                tex.needsUpdate = true;
                this.cursorTex = tex;
            }
            if (!this.cursorSprite) {
                const g = new THREE.PlaneGeometry(1.5, 1.5 * 84 / 80);
                const m = new THREE.MeshBasicMaterial({ map: this.cursorTex, transparent: true, depthTest: false, side: THREE.DoubleSide, opacity: 0.96 });
                this.cursorSprite = new THREE.Mesh(g, m);
                this.cursorSprite.renderOrder = 1000;
                this.cursorSprite.visible = false;
                this.scene.add(this.cursorSprite);
            }
            if (this._cursorCell && this.cursorSprite) this.setCursor(this._cursorCell);
        } catch (e) { console.warn('[GL3D] 光标贴图失败', e); }
    }

    // 由页面设置指示环位置：cell = {col,row} 或 null
    setCursor(cell) {
        this._cursorCell = cell || null;
        if (!cell) {
            if (this.cursorMesh) this.cursorMesh.visible = false;
            if (this.cursorSprite) this.cursorSprite.visible = false;
            this.wake();
            return;
        }
        this._ensureCursor();
        if (!this.cursorMesh) return;
        const gw = this._gw || 0, gh = this._gh || 0;
        this.cursorMesh.position.set(cell.col - (gw - 1) / 2, 0.80, cell.row - (gh - 1) / 2);
        this.cursorMesh.visible = true;
        if (this.cursorSprite) {
            // 尖头对准这一格：先记格心，渲染循环里按贴图朝向把尖头偏移回格心
            this._cursorWorld = {
                x: cell.col - (gw - 1) / 2,
                y: 0.80,
                z: cell.row - (gh - 1) / 2,
            };
            this.cursorSprite.position.set(this._cursorWorld.x, this._cursorWorld.y, this._cursorWorld.z);
            this.cursorSprite.visible = true;
        }
        this.wake();
    }

    onTouchStart(e) {
        const t = e.touches || [];
        const mx = t.length >= 2 ? (t[0].x + t[1].x) * 0.5 : (t[0] ? t[0].x : 0);
        const my = t.length >= 2 ? (t[0].y + t[1].y) * 0.5 : (t[0] ? t[0].y : 0);
        this._t = { mode: t.length, x: t[0] ? t[0].x : 0, y: t[0] ? t[0].y : 0, mx: mx, my: my, d: this._pinch(t), a: this._pinchAngle(t) };
        this.wake();
    }
    panBy(dx, dy) {
        const h = this.viewH || 400;
        const r = (this.spherical && this.spherical.radius) || this.targetRadius || 30;
        const th = (this.spherical && this.spherical.theta) || this._tTheta || 0;
        const k = (2 * r * Math.tan(0.35)) / h;
        const s = Math.sin(th), c = Math.cos(th);
        this.panTargetX = (this.panTargetX || 0) + (-dx * s - dy * c) * k;
        this.panTargetZ = (this.panTargetZ || 0) + (dx * c - dy * s) * k;
        this.wake();
    }
    onTouchMove(e) {
        const t = e.touches || []; if (!this._t) return;
        if (t.length === 1 && this._t.mode === 1 && !this._noRotate) {
            const dx = t[0].x - this._t.x, dy = t[0].y - this._t.y;
            this._tTheta -= dx * 0.01;
            this._tPhi = Math.max(0.05, Math.min(1.45, this._tPhi - dy * 0.01));
            this._t.x = t[0].x; this._t.y = t[0].y;
        } else if (t.length === 2) {
            // 双指：捏合缩放 + 拧转旋转 + 双指中心拖动平移
            const d = this._pinch(t);
            if (this._t.d > 0) { this.targetRadius *= this._t.d / d; this.targetRadius = Math.max(3, Math.min(400, this.targetRadius)); }
            this._t.d = d;
            const mx = (t[0].x + t[1].x) * 0.5, my = (t[0].y + t[1].y) * 0.5;
            if (this._t.mx !== undefined) this.panBy(mx - this._t.mx, my - this._t.my);
            this._t.mx = mx; this._t.my = my;
            const a = this._pinchAngle(t);
            if (this._t.a !== undefined) {
                let da = a - this._t.a;
                while (da > Math.PI) da -= Math.PI * 2;
                while (da < -Math.PI) da += Math.PI * 2;
                if (Math.abs(da) < 1.2) this._tTheta -= da;
            }
            this._t.a = a;
        }
        this.wake();
    }
    onTouchEnd() { this._t = null; this.wake(); }
    _pinch(t) { if (t.length < 2) return 0; return Math.hypot(t[0].x - t[1].x, t[0].y - t[1].y); }
    // 双指夹角（拧转用）
    _pinchAngle(t) { if (t.length < 2) return 0; return Math.atan2(t[1].y - t[0].y, t[1].x - t[0].x); }

    // 唤醒按需渲染循环（仅在相机阻尼、手势交互或荧光环动画期间跑帧）
    wake() {
        this._active = true;
        if (!this._loop && this.ready && this.canvas && !this._stopped) this.start();
    }

    start() {
        this._stopped = false;
        if (this._loop || !this.ready || !this.canvas) return;
        this._loop = true;
        this._active = true;
        const raf = this.canvas.requestAnimationFrame.bind(this.canvas);
        const step = () => {
            if (!this._loop) return;
            const needMore = this._frame();
            if (needMore) {
                this.raf = raf(step);
            } else {
                this._loop = false;
                this.raf = 0;
            }
        };
        this.raf = raf(step);
    }

    stop() {
        this._stopped = true;
        this._loop = false;
        if (this.raf && this.canvas && this.canvas.cancelAnimationFrame) {
            try { this.canvas.cancelAnimationFrame(this.raf); } catch (e) {}
        }
        this.raf = 0;
    }

    _frame() {
        // 相机：距离 + 角度都带阻尼，拖动更顺滑
        const dr = this.targetRadius - this.spherical.radius;
        const dth = this._tTheta - this.spherical.theta;
        const dph = this._tPhi - this.spherical.phi;
        const dpx = (this.panTargetX || 0) - (this.panX || 0);
        const dpz = (this.panTargetZ || 0) - (this.panZ || 0);
        this.spherical.radius += dr * 0.12;
        this.spherical.theta += dth * 0.18;
        this.spherical.phi += dph * 0.18;
        const r = this.spherical.radius, ph = this.spherical.phi, th = this.spherical.theta;
        const sp = Math.sin(ph);
        // 视角平移（空白处拖动 ✓）：相机位置与看向点一起偏移 ✓
        this.panX = (this.panX || 0) + dpx * 0.2;
        this.panZ = (this.panZ || 0) + dpz * 0.2;
        this.camera.position.set(
            this.panX + r * sp * Math.cos(th),
            r * Math.cos(ph),
            this.panZ + r * sp * Math.sin(th));
        this.camera.lookAt(this.panX, 0, this.panZ);
        if (this.ringMat && this.rings) this.ringMat.opacity = 0.5 + 0.35 * Math.sin(Date.now() * 0.003);
        // 拼豆笔贴图光标：始终朝向相机 + 按相机距离等比放大（屏幕上始终一个大小）
        if (this.cursorSprite && this.cursorSprite.visible) {
            try {
                this.cursorSprite.quaternion.copy(this.camera.quaternion);
                const cw = this._cursorWorld;
                const depth = cw
                    ? this.camera.position.distanceTo(this._tmpV1.set(cw.x, cw.y, cw.z))
                    : this.spherical.radius;
                const k = (76 * 2 * depth * Math.tan(this.camera.fov * Math.PI / 360)) / (Math.max(1, this.viewH) * 1.5);
                this.cursorSprite.scale.set(k, k, k);
                // 按贴图的真实宽高将笔尖对齐格心。
                if (cw) {
                    const off = this._tmpV2.set((0.024 - 0.5) * 1.5, (0.5 - 0.969) * 1.5 * 84 / 80, 0);
                    off.multiplyScalar(k).applyQuaternion(this.cursorSprite.quaternion);
                    this.cursorSprite.position.set(cw.x - off.x, cw.y - off.y, cw.z - off.z);
                }
            } catch (e) { }
        }
        // 雾按当前镜头距离重算（网页同款）：不会因为镜头拉近/拉远而把颜色压暗
        if (this.scene.fog) {
            const d = Math.max(1, this.camera.position.length());
            // 雾的近平面要**越过板子本身** ✓：原来 0.8d ✗ → 板子中心已经在雾里 ✓ → 越远越黑 ✓
            this.scene.fog.near = d * 1.05;
            this.scene.fog.far = d * 3.4;
        }
        this.renderer.render(this.scene, this.camera);

        // 判断下一帧是否仍需继续渲染（静止时自动休眠，省电降发热）
        const moving = Math.abs(dr) > 0.005 || Math.abs(dth) > 0.0005 || Math.abs(dph) > 0.0005
            || Math.abs(dpx) > 0.005 || Math.abs(dpz) > 0.005;
        return !!(moving || this._t || this.rings);
    }

    // 供页面缩放按钮调用：factor>1 拉远，<1 拉近；返回当前目标距离
    zoomBy(factor) {
        this.targetRadius = Math.max(3, Math.min(400, this.targetRadius * factor));
        this.wake();
        return this.targetRadius;
    }
    // 恢复到「整板可见」的默认机位
    resetCamera() {
        const r = this.fitRadius || this.targetRadius;
        this.targetRadius = r;
        this.spherical.radius = r;
        this.wake();
        return r;
    }
    dispose() {
        this.disposed = true;
        this.stop();
        this._disposeBeadChunks();
        try {
            if (this.beads) { this.beads.geometry.dispose(); this.beads = null; }
            if (this.rings) { this.rings.geometry.dispose(); this.rings = null; }
            if (this.board) { this.board.geometry.dispose(); this.board.material.dispose(); this.board = null; }
            if (this.edge) { this.edge.geometry.dispose(); this.edge.material.dispose(); this.edge = null; }
            if (this.pegs) { this.pegs.geometry.dispose(); this.pegs.material.dispose(); this.pegs = null; }
            if (this.ground) { this.ground.geometry.dispose(); this.ground.material.dispose(); this.ground = null; }
            if (this.gridHelper) { this.gridHelper.geometry.dispose(); this.gridHelper.material.dispose(); this.gridHelper = null; }
            if (this.cursorMesh) { this.cursorMesh.geometry.dispose(); this.cursorMesh.material.dispose(); this.cursorMesh = null; }
            if (this.cursorSprite) { this.cursorSprite.geometry.dispose(); this.cursorSprite.material.dispose(); this.cursorSprite = null; }
            if (this.cursorTex) { this.cursorTex.dispose(); this.cursorTex = null; }
            if (this.keyLight && this.keyLight.shadow && this.keyLight.shadow.map) { this.keyLight.shadow.map.dispose(); }
            if (this.beadMat) { this.beadMat.dispose(); this.beadMat = null; }
            if (this.ringMat) { this.ringMat.dispose(); this.ringMat = null; }
            if (this.renderer) { this.renderer.dispose(); if (this.renderer.forceContextLoss) this.renderer.forceContextLoss(); }
        } catch (e) {}
        this.ready = false;
    }
}

module.exports = { GL3D };
