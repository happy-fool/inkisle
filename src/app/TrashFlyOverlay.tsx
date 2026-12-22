import { AnimatePresence, motion } from 'framer-motion';
import { FileText } from 'lucide-react';
import { EASE_INK } from '@/lib/motion';
import { useUiStore } from '@/stores/uiStore';

/**
 * 删除「揉纸飞入回收站」动效层：
 * 从被删除卡片的屏幕位置起飞，揉缩旋转成纸团飞向顶栏回收站图标。
 */
export function TrashFlyOverlay() {
  const trashFlyItems = useUiStore((state) => state.trashFlyItems);

  const resolveTarget = () => {
    const el = document.querySelector<HTMLElement>('[data-inkisle-trash-btn]');
    if (el) {
      const rect = el.getBoundingClientRect();
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
    }
    return {
      x: typeof window !== 'undefined' ? window.innerWidth - 110 : 800,
      y: 28,
    };
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-[70] overflow-hidden">
      <AnimatePresence>
        {trashFlyItems.map((item) => {
          const target = resolveTarget();
          const midX = (item.startX + target.x) / 2;
          const midY = Math.min(item.startY, target.y) - 48;

          return (
            <motion.div
              key={item.id}
              initial={{
                x: item.startX - 56,
                y: item.startY - 16,
                scale: 1,
                rotate: 0,
                opacity: 0.96,
              }}
              animate={{
                x: [item.startX - 56, midX - 28, target.x - 12],
                y: [item.startY - 16, midY, target.y - 12],
                scale: [1, 0.72, 0.22],
                rotate: [0, -14, 24],
                opacity: [0.96, 0.9, 0],
              }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.56, ease: EASE_INK }}
              className="fixed top-0 left-0 inline-flex max-w-[140px] items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
                boxShadow: 'var(--shadow-md)',
              }}
            >
              <FileText
                className="h-3 w-3 shrink-0"
                style={{ color: 'var(--color-fs)' }}
              />
              <span className="truncate">{item.label}</span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
