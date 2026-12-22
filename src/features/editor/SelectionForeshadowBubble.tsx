import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';

export interface SelectionBubblePosition {
  top: number;
  left: number;
  text: string;
}

interface SelectionForeshadowBubbleProps {
  bubble: SelectionBubblePosition | null;
  onMarkForeshadow: () => void;
}

export function SelectionForeshadowBubble({
  bubble,
  onMarkForeshadow,
}: SelectionForeshadowBubbleProps) {
  return (
    <AnimatePresence>
      {bubble ? (
        <motion.button
          key="inkisle-selection-bubble"
          type="button"
          initial={{ opacity: 0, y: 8, scale: 0.88 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 5, scale: 0.92 }}
          transition={{ type: 'spring', stiffness: 440, damping: 32 }}
          onMouseDown={(event) => {
            event.preventDefault();
            onMarkForeshadow();
          }}
          className="fixed z-50 inline-flex -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold backdrop-blur-md"
          style={{
            top: bubble.top,
            left: bubble.left,
            backgroundColor: 'var(--bg-surface)',
            border: '1.5px solid var(--color-fs)',
            color: 'var(--color-fs)',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>标记为伏笔</span>
        </motion.button>
      ) : null}
    </AnimatePresence>
  );
}
