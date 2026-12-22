import { AnimatePresence, motion } from 'framer-motion';
import { useUiStore } from '@/stores/uiStore';

export function ToastBanner() {
  const toast = useUiStore((state) => state.toast);

  return (
    <AnimatePresence>
      {toast ? (
        <motion.div
          key={toast.id}
          initial={{ opacity: 0, y: 18, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 440, damping: 32 }}
          className="pointer-events-none fixed bottom-20 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full px-4 py-2 text-xs font-medium md:bottom-7"
          style={{
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-surface)',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          {toast.message}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
