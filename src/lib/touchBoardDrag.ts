export const TOUCH_BOARD_DROP_EVENT = 'inkisle:touch-board-drop';

export interface TouchBoardDropDetail {
  /** 屏幕坐标；若为 -1 表示一键点击加入当前画布中央 */
  clientX: number;
  clientY: number;
  refType: 'entity' | 'foreshadowing';
  refId: string;
  title: string;
}

export function dispatchTouchBoardDrop(detail: TouchBoardDropDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<TouchBoardDropDetail>(TOUCH_BOARD_DROP_EVENT, { detail }),
  );
}

export function subscribeTouchBoardDrop(
  handler: (detail: TouchBoardDropDetail) => void,
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const listener = (event: Event) => {
    const custom = event as CustomEvent<TouchBoardDropDetail>;
    if (custom.detail) {
      handler(custom.detail);
    }
  };
  window.addEventListener(TOUCH_BOARD_DROP_EVENT, listener);
  return () => window.removeEventListener(TOUCH_BOARD_DROP_EVENT, listener);
}
