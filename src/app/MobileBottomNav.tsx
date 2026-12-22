import { motion } from 'framer-motion';
import { BookOpen, Compass, Feather, LayoutGrid, Network } from 'lucide-react';
import { SPRING_SNAPPY } from '@/lib/motion';
import { useUiStore } from '@/stores/uiStore';
import type { WorkspaceMode } from '@/types/schema';

const MOBILE_TABS: ReadonlyArray<{
  id: WorkspaceMode;
  label: string;
  Icon: typeof Feather;
}> = [
  { id: 'write', label: '写作', Icon: Feather },
  { id: 'outline', label: '大纲', Icon: LayoutGrid },
  { id: 'codex', label: '设定', Icon: BookOpen },
  { id: 'board', label: '白板', Icon: Network },
  { id: 'map', label: '地图', Icon: Compass },
];

export function MobileBottomNav() {
  const activeMode = useUiStore((state) => state.activeMode);
  const setActiveMode = useUiStore((state) => state.setActiveMode);

  return (
    <nav
      aria-label="移动端底部导航"
      className="z-30 flex shrink-0 items-center justify-around backdrop-blur-md select-none md:hidden"
      style={{
        minHeight: 'calc(56px + env(safe-area-inset-bottom, 0px))',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        backgroundColor: 'var(--bg-glass)',
        borderTop: '1px solid var(--border-subtle)',
      }}
    >
      {MOBILE_TABS.map(({ id, label, Icon }) => {
        const isActive = activeMode === id;
        return (
          <button
            key={id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => setActiveMode(id)}
            className="relative isolate flex min-h-11 min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-1.5 text-[12px] transition-colors"
            style={{
              color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
              fontWeight: isActive ? 600 : 500,
            }}
          >
            {isActive ? (
              <motion.span
                layoutId="inkisle-mobile-tab-bar"
                transition={SPRING_SNAPPY}
                className="absolute inset-0 -z-10 rounded-xl"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              />
            ) : null}
            <Icon className="h-[17px] w-[17px]" strokeWidth={isActive ? 2.1 : 1.7} />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
