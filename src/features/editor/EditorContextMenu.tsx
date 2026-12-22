import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AtSign,
  CheckSquare,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Hash,
  Redo2,
  Scissors,
  Search,
  Sparkles,
  Undo2,
} from 'lucide-react';

export interface EditorContextMenuState {
  x: number;
  y: number;
  hasSelection: boolean;
  selectedText: string;
  canUndo: boolean;
  canRedo: boolean;
}

interface EditorContextMenuProps {
  menu: EditorContextMenuState | null;
  showInlineHighlights: boolean;
  onClose: () => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: (plainText: boolean) => void;
  onSelectAll: () => void;
  onMarkForeshadow: () => void;
  onInsertMentionTrigger: (trigger: '@' | '#') => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenSearch: () => void;
  onToggleHighlights: () => void;
}

interface MenuItemButtonProps {
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  accent?: 'fs' | 'char' | 'loc';
  onClick: () => void;
}

function MenuItemButton({
  icon,
  label,
  shortcut,
  disabled = false,
  accent,
  onClick,
}: MenuItemButtonProps) {
  const accentColor =
    accent === 'fs'
      ? 'var(--color-fs)'
      : accent === 'char'
        ? 'var(--color-char)'
        : accent === 'loc'
          ? 'var(--color-loc)'
          : 'var(--text-primary)';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[10px] px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
      style={{ color: accent && !disabled ? accentColor : 'var(--text-primary)' }}
    >
      <span className="flex items-center gap-2">
        <span
          className="inline-flex h-4 w-4 items-center justify-center"
          style={{
            color: accent && !disabled ? accentColor : 'var(--text-secondary)',
          }}
        >
          {icon}
        </span>
        <span className={accent ? 'font-medium' : ''}>{label}</span>
      </span>
      {shortcut ? (
        <span
          className="text-[11px] tracking-wide"
          style={{ color: 'var(--text-muted)' }}
        >
          {shortcut}
        </span>
      ) : null}
    </button>
  );
}

function MenuDivider() {
  return (
    <div
      className="my-1.5 h-px w-full"
      style={{ backgroundColor: 'var(--border-subtle)' }}
    />
  );
}

export function EditorContextMenu({
  menu,
  showInlineHighlights,
  onClose,
  onCut,
  onCopy,
  onPaste,
  onSelectAll,
  onMarkForeshadow,
  onInsertMentionTrigger,
  onUndo,
  onRedo,
  onOpenSearch,
  onToggleHighlights,
}: EditorContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({
    left: 0,
    top: 0,
  });

  useLayoutEffect(() => {
    if (!menu) return;
    const width = menuRef.current?.offsetWidth ?? 232;
    const height = menuRef.current?.offsetHeight ?? 360;
    const pad = 12;
    const left = Math.max(
      pad,
      Math.min(window.innerWidth - width - pad, menu.x),
    );
    const top = Math.max(
      pad,
      Math.min(window.innerHeight - height - pad, menu.y),
    );
    setCoords({ left, top });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    const handleScroll = () => {
      onClose();
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [menu, onClose]);

  const canForeshadow = Boolean(menu && menu.selectedText.trim().length >= 2);

  return (
    <AnimatePresence>
      {menu ? (
        <motion.div
          key="inkisle-editor-context-menu"
          ref={menuRef}
          role="menu"
          aria-label="正文编辑右键菜单"
          initial={{ opacity: 0, scale: 0.94, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -3 }}
          transition={{ type: 'spring', stiffness: 440, damping: 32 }}
          onContextMenu={(e) => e.preventDefault()}
          className="fixed z-50 w-[232px] rounded-[16px] p-1.5 backdrop-blur-xl"
          style={{
            left: `${coords.left}px`,
            top: `${coords.top}px`,
            backgroundColor: 'var(--bg-glass)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <MenuItemButton
            icon={<Scissors className="h-3.5 w-3.5" />}
            label="剪切"
            shortcut="Ctrl+X"
            disabled={!menu.hasSelection}
            onClick={() => {
              onCut();
              onClose();
            }}
          />
          <MenuItemButton
            icon={<Copy className="h-3.5 w-3.5" />}
            label="复制"
            shortcut="Ctrl+C"
            disabled={!menu.hasSelection}
            onClick={() => {
              onCopy();
              onClose();
            }}
          />
          <MenuItemButton
            icon={<ClipboardPaste className="h-3.5 w-3.5" />}
            label="粘贴"
            shortcut="Ctrl+V"
            onClick={() => {
              onPaste(false);
              onClose();
            }}
          />
          <MenuItemButton
            icon={<FileText className="h-3.5 w-3.5" />}
            label="粘贴为纯文本"
            shortcut="Ctrl+Shift+V"
            onClick={() => {
              onPaste(true);
              onClose();
            }}
          />
          <MenuItemButton
            icon={<CheckSquare className="h-3.5 w-3.5" />}
            label="全选本章"
            shortcut="Ctrl+A"
            onClick={() => {
              onSelectAll();
              onClose();
            }}
          />

          <MenuDivider />

          <MenuItemButton
            icon={<Sparkles className="h-3.5 w-3.5" />}
            label="标记为伏笔"
            accent="fs"
            disabled={!canForeshadow}
            onClick={() => {
              onMarkForeshadow();
              onClose();
            }}
          />
          <MenuItemButton
            icon={<AtSign className="h-3.5 w-3.5" />}
            label="插入角色提及 (@)"
            accent="char"
            onClick={() => {
              onInsertMentionTrigger('@');
              onClose();
            }}
          />
          <MenuItemButton
            icon={<Hash className="h-3.5 w-3.5" />}
            label="插入地点 / 设定 (#)"
            accent="loc"
            onClick={() => {
              onInsertMentionTrigger('#');
              onClose();
            }}
          />

          <MenuDivider />

          <MenuItemButton
            icon={<Undo2 className="h-3.5 w-3.5" />}
            label="撤销"
            shortcut="Ctrl+Z"
            disabled={!menu.canUndo}
            onClick={() => {
              onUndo();
              onClose();
            }}
          />
          <MenuItemButton
            icon={<Redo2 className="h-3.5 w-3.5" />}
            label="重做"
            shortcut="Ctrl+Y"
            disabled={!menu.canRedo}
            onClick={() => {
              onRedo();
              onClose();
            }}
          />

          <MenuDivider />

          <MenuItemButton
            icon={<Search className="h-3.5 w-3.5" />}
            label="全文查找与替换"
            shortcut="Ctrl+F"
            onClick={() => {
              onOpenSearch();
              onClose();
            }}
          />
          <MenuItemButton
            icon={
              showInlineHighlights ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )
            }
            label={showInlineHighlights ? '关闭正文标注' : '开启正文标注'}
            onClick={() => {
              onToggleHighlights();
              onClose();
            }}
          />
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
