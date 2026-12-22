import { useEffect, type ReactNode } from 'react';
import { useBookStore } from '@/stores/bookStore';
import { useTypographyStore } from '@/stores/typographyStore';

interface ThemeProviderProps {
  children: ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const theme = useBookStore((state) => state.book?.theme ?? 'paper');
  const fontSize = useTypographyStore((state) => state.fontSize);
  const lineHeight = useTypographyStore((state) => state.lineHeight);
  const pageWidth = useTypographyStore((state) => state.pageWidth);
  const pageWidthMode = useTypographyStore((state) => state.pageWidthMode);
  const fontMode = useTypographyStore((state) => state.fontMode);
  const presetId = useTypographyStore((state) => state.presetId);
  const importedFontFileName = useTypographyStore(
    (state) => state.importedFontFileName,
  );
  const systemFontName = useTypographyStore((state) => state.systemFontName);
  const fontScope = useTypographyStore((state) => state.fontScope);
  const hydrateFonts = useTypographyStore((state) => state.hydrateFonts);
  const resolveEditorFontStack = useTypographyStore(
    (state) => state.resolveEditorFontStack,
  );

  useEffect(() => {
    void hydrateFonts();
  }, [hydrateFonts]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    const resolvedFont = resolveEditorFontStack();
    const defaultLiterary =
      '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", "Georgia", serif';
    const defaultUi =
      '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif';

    root.style.setProperty('--editor-font-size', `${fontSize}px`);
    root.style.setProperty('--editor-line-height', String(lineHeight));
    root.style.setProperty(
      '--editor-page-width',
      pageWidthMode === 'auto' ? '100%' : `${pageWidth}px`,
    );
    root.style.setProperty('--editor-font-family', resolvedFont);
    root.style.setProperty(
      '--app-literary-font',
      fontScope === 'editor' ? defaultLiterary : resolvedFont,
    );
    root.style.setProperty(
      '--app-ui-font',
      fontScope === 'global' ? resolvedFont : defaultUi,
    );
  }, [
    fontSize,
    lineHeight,
    pageWidth,
    pageWidthMode,
    fontMode,
    presetId,
    importedFontFileName,
    systemFontName,
    fontScope,
    resolveEditorFontStack,
  ]);

  return <>{children}</>;
}
