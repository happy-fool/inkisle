import { INK_MODAL_INITIAL, INK_MODAL_ANIMATE, INK_MODAL_EXIT, INK_MODAL_TRANSITION } from '@/lib/motion';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Moon, Palette, Sun, X } from 'lucide-react';
import { THEME_OPTIONS, type ThemeOption } from '@/app/themes';
import { useBookStore } from '@/stores/bookStore';
import { useUiStore } from '@/stores/uiStore';
import type { ThemeId } from '@/types/schema';

interface ThemeModalProps {
  open: boolean;
  onClose: () => void;
}

export function ThemeModal({ open, onClose }: ThemeModalProps) {
  const currentTheme: ThemeId = useBookStore(
    (state) => state.book?.theme ?? 'paper',
  );
  const setTheme = useBookStore((state) => state.setTheme);
  const showToast = useUiStore((state) => state.showToast);

  const handlePickTheme = async (
    option: ThemeOption,
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    if (option.id === currentTheme) {
      onClose();
      return;
    }

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    if (
      typeof document.startViewTransition === 'function' &&
      !prefersReducedMotion
    ) {
      const rect = event.currentTarget.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );

      const transition = document.startViewTransition(() => {
        document.documentElement.setAttribute('data-theme', option.id);
        void setTheme(option.id);
      });

      try {
        await transition.ready;
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${maxRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 540,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      } catch {
        // 回退至平滑 CSS 变量过渡
      }
    } else {
      await setTheme(option.id);
    }

    showToast(`已切换至「${option.label}」主题`);
  };

  const lightThemes = THEME_OPTIONS.filter((t) => t.tone === 'light');
  const darkThemes = THEME_OPTIONS.filter((t) => t.tone === 'dark');

  const renderCard = (option: ThemeOption) => {
    const isActive = option.id === currentTheme;
    const p = option.preview;
    return (
      <motion.button
        key={option.id}
        type="button"
        whileHover={{ y: -3, scale: 1.015 }}
        whileTap={{ scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 440, damping: 32 }}
        onClick={(e) => void handlePickTheme(option, e)}
        className="group relative flex cursor-pointer flex-col overflow-hidden rounded-[16px] p-3 text-left transition-shadow"
        style={{
          backgroundColor: 'var(--bg-base)',
          border: `1.5px solid ${
            isActive ? 'var(--text-primary)' : 'var(--border-subtle)'
          }`,
          boxShadow: isActive ? 'var(--shadow-md)' : 'var(--shadow-sm)',
        }}
      >
        {/* 迷你文稿预览画幅 */}
        <div
          className="mb-2.5 flex h-[86px] w-full flex-col justify-between overflow-hidden rounded-[10px] p-2.5"
          style={{
            backgroundColor: p.base,
            border: `1px solid ${p.border}`,
          }}
        >
          {/* 迷你顶栏 */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: p.loc }}
              />
              <span
                className="h-1.5 w-8 rounded-full"
                style={{ backgroundColor: p.muted, opacity: 0.45 }}
              />
            </div>
            <div className="flex items-center gap-1">
              <span
                className="h-2 w-4 rounded-full"
                style={{ backgroundColor: p.surface, border: `1px solid ${p.border}` }}
              />
              <span
                className="h-2 w-4 rounded-full"
                style={{ backgroundColor: p.border }}
              />
            </div>
          </div>

          {/* 迷你文稿纸面与行内语义色条 */}
          <div
            className="mt-1.5 flex flex-1 flex-col justify-center gap-1.5 rounded-[6px] px-2.5 py-1.5"
            style={{
              backgroundColor: p.surface,
              border: `1px solid ${p.border}`,
            }}
          >
            <div
              className="font-serif-literary text-[11px] font-semibold"
              style={{ color: p.text }}
            >
              第一章 灰港无风
            </div>
            <div className="flex items-center gap-1 text-[11px]">
              <span
                className="rounded px-1"
                style={{
                  color: p.char,
                  borderBottom: `1.5px solid ${p.char}`,
                }}
              >
                沈渡
              </span>
              <span style={{ color: p.muted }}>听见</span>
              <span
                className="rounded px-1"
                style={{
                  color: p.fs,
                  borderBottom: `1.5px solid ${p.fs}`,
                }}
              >
                ✦ 铜铃自鸣
              </span>
            </div>
          </div>
        </div>

        {/* 主题名称与描述 */}
        <div className="flex items-center justify-between gap-2">
          <span
            className="font-serif-literary text-[14px] font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            {option.label}
          </span>
          {isActive ? (
            <span
              className="inline-flex h-5 w-5 items-center justify-center rounded-full"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
              }}
            >
              <Check className="h-3 w-3" strokeWidth={2.5} />
            </span>
          ) : (
            <span
              className="h-3.5 w-3.5 rounded-full"
              style={{
                backgroundColor: option.swatchColor,
                border: `1.5px solid ${option.swatchBorder}`,
              }}
            />
          )}
        </div>
        <span
          className="mt-0.5 text-[11px] leading-snug"
          style={{ color: 'var(--text-muted)' }}
        >
          {option.description}
        </span>
      </motion.button>
    );
  };

  return (
    <AnimatePresence propagate>
      {open ? (
        <motion.div
          key="inkisle-theme-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.13 } }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop-scrim)' }}
        >
          <motion.div
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-[760px] overflow-y-auto rounded-[22px] p-6"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Palette
                    className="h-4 w-4"
                    style={{ color: 'var(--color-fs)' }}
                  />
                  <h3
                    className="font-serif-literary m-0 text-[18px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    莫兰迪文艺主题画廊
                  </h3>
                </div>
                <p
                  className="mt-1 mb-0 text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  共 {THEME_OPTIONS.length} 款低饱和护眼纸墨与复古配色，点击卡片即以水墨扩散切换并持久化至当前作品。
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 日间纸墨 */}
            <div className="mb-5">
              <div
                className="mb-2.5 flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.04em]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Sun className="h-3.5 w-3.5" style={{ color: 'var(--color-fs)' }} />
                日间清朗纸韵（{lightThemes.length} 款）
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                {lightThemes.map(renderCard)}
              </div>
            </div>

            {/* 深夜暗墨 */}
            <div>
              <div
                className="mb-2.5 flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.04em]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Moon className="h-3.5 w-3.5" style={{ color: 'var(--color-char)' }} />
                深夜静谧暗墨（{darkThemes.length} 款）
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                {darkThemes.map(renderCard)}
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
