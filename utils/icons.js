// 图标资源索引（像素风 PNG 素材）
// —— 全部扁平键名：wxml 里直接 {{icons.pen}} / {{icons.photo}} 取用
// —— 用「文件路径」而不是 data URI：小程序 <image> 对 SVG data URI 支持不稳
//    （URL 编码形式直接不渲染；base64 形式也要看基础库），PNG 文件最稳。
// —— 素材为 16×16 像素图放大 4 倍（64×64，透明底）；
//    改形状/配色请改 design/gen-icons.py 后重跑（会重新导出 assets/icons/*.png）。
// —— 之前那套扁平矢量图标（珊瑚相机 / 薄荷画布 / 丁香书 / 奶黄秒表 / 天空蓝格子）
//    已按需求撤回，SVG 源码留在 design/ 与 git 历史里，需要时可再取回。

const ICONS = {
    // 工作室工具条
    pen: '/assets/icons/pen.png',
    fill: '/assets/icons/fill.png',
    eraser: '/assets/icons/eraser.png',
    eyedropper: '/assets/icons/eyedropper.png',
    lasso: '/assets/icons/lasso.png',
    undo: '/assets/icons/undo.png',
    redo: '/assets/icons/redo.png',
    // 首页入口
    photo: '/assets/icons/photo.png',
    draw: '/assets/icons/draw.png',
    library: '/assets/icons/library.png',
    timer: '/assets/icons/timer.png',
    templates: '/assets/icons/templates.png',
};

module.exports = { ICONS };
