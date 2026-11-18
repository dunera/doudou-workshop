// 首页 · 功能导航
const ICONS = require('../../utils/icons.js').ICONS;

Page({
    data: {
        icons: ICONS,
    },

    nav(url) {
        wx.navigateTo({
            url: url,
            fail(err) {
                console.error('[index] navigateTo fail:', url, err);
                wx.showToast({ title: '页面跳转失败，请重新编译', icon: 'none' });
            },
        });
    },

    // 图片转图纸 → 工作室（image 模式）
    goPhoto() {
        this.nav('/pages/studio/studio?mode=image');
    },
    // 手绘画布 → 工作室（blank 模式）
    goDraw() {
        this.nav('/pages/studio/studio?mode=blank');
    },
    goStudio() {
        this.nav('/pages/studio/studio');
    },
    goWorks() {
        this.nav('/pages/works/works');
    },
    goTimer() {
        this.nav('/pages/timer/timer');
    },
    goTemplates() {
        this.nav('/pages/templates/templates');
    },
    goAiStudio() {
        this.nav('/pages/studio/studio?mode=image&openAi=1');
    },
    goAiText() {
        this.nav('/pages/studio/studio?mode=image&openAi=1&aiMode=text');
    },
    goAiImage() {
        this.nav('/pages/studio/studio?mode=image&openAi=1&aiMode=image');
    },
    onShareAppMessage() {
        return {
            title: 'AI 一键照片转拼豆图纸，148 款热门模板免费用！',
            path: '/pages/index/index',
            imageUrl: '/assets/brand/share-cover.jpg',
        };
    },
    onShareTimeline() {
        return {
            title: '拼豆图纸设计 · AI 照片转拼豆 / 3D 预览 / 模拟烫豆',
            imageUrl: '/assets/brand/share-cover.jpg',
        };
    },
});
