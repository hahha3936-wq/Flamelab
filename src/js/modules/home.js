/* ============================================================
   FlameLab · 首页模块（占位）
   实际首页渲染由 router.js 的 mountHome 处理（无需独立文件）
   此文件仅为路由表 loader 占位，避免构建报错
   第2块起可迁移首页逻辑到此
   ============================================================ */

export async function mount(container) {
  // 首页逻辑在 router.js::mountHome 中，此处不重复
  return { unmount() {} };
}
