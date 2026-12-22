/**
 * 墨屿统一动画手感规范：全项目只保留三套弹簧。
 * - snappy：按钮、胶囊、弹窗入场（干脆利落）
 * - soft：卡片入场、面板展开（柔和）
 * - settle：拖拽落位、布局重排（沉稳回弹）
 */
export const SPRING_SNAPPY = {
  type: 'spring',
  stiffness: 440,
  damping: 32,
} as const;

export const SPRING_SOFT = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
} as const;

export const SPRING_SETTLE = {
  type: 'spring',
  stiffness: 260,
  damping: 26,
} as const;

export const EASE_INK = [0.22, 1, 0.36, 1] as const;

/**
 * 弹窗纯 GPU 合成入场动效（仅 transform + opacity，彻底避免 clip-path 与 filter:blur 逐帧重绘掉帧）
 * 在 MotionConfig reducedMotion="user" 下自动优雅降级。
 */
export const INK_MODAL_INITIAL = {
  opacity: 0,
  scale: 0.96,
  y: 8,
} as const;

export const INK_MODAL_ANIMATE = {
  opacity: 1,
  scale: 1,
  y: 0,
} as const;

export const INK_MODAL_EXIT = {
  opacity: 0,
  scale: 0.97,
  y: 6,
  transition: { duration: 0.13, ease: EASE_INK },
} as const;

export const INK_MODAL_TRANSITION = {
  duration: 0.18,
  ease: EASE_INK,
} as const;
