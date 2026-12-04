/**
 * 响应式断点唯一来源。
 *
 * CSS 侧的 media query 无法读取 JS 变量，因此这里与
 * `src/styles/responsive.css` 顶部的注释约定保持一致：
 * 改动断点时必须同时修改两处。
 */
export const BP = {
  /** 手机 */
  sm: 640,
  /** 平板竖屏 */
  md: 960,
  /** 平板横屏 / 小笔记本：自由对决三栏 → 单栏 */
  lg: 1280,
} as const;

/** 自由对决页「移动端布局」判定阈值，与 CSS 的 `@media (max-width: 1280px)` 对应 */
export const MOBILE_ARENA_QUERY = `(max-width: ${BP.lg}px)`;
