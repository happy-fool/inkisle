/**
 * 精确统计中英混排写作字数：
 * - 中文/CJK 汉字、全角中文标点按小说创作习惯统计
 * - 英文/数字连续词按词统计
 * - 支持 TipTap 自定义 inline node（如 entityMention）的文本提取
 */
const CJK_CHAR_REGEX =
  /[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF\u3001-\u303F\uFF00-\uFFEF]/g;
const LATIN_WORD_REGEX = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;

export function countWritingWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;

  const cjkMatches = trimmed.match(CJK_CHAR_REGEX);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;

  const withoutCjk = trimmed.replace(CJK_CHAR_REGEX, ' ');
  const latinMatches = withoutCjk.match(LATIN_WORD_REGEX);
  const latinCount = latinMatches ? latinMatches.length : 0;

  return cjkCount + latinCount;
}

interface TipTapNodeLike {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNodeLike[];
}

export function extractPlainTextFromTipTap(
  doc: Record<string, unknown>,
): string {
  const parts: string[] = [];

  const walk = (node: TipTapNodeLike): void => {
    if (typeof node.text === 'string') {
      parts.push(node.text);
    } else if (
      node.type === 'entityMention' &&
      node.attrs &&
      typeof node.attrs.label === 'string'
    ) {
      parts.push(node.attrs.label);
    }

    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
      }
      if (node.type === 'paragraph' || node.type === 'heading') {
        parts.push('\n');
      }
    }
  };

  walk(doc as TipTapNodeLike);
  return parts.join('').trim();
}

export function countTipTapWords(doc: Record<string, unknown>): number {
  return countWritingWords(extractPlainTextFromTipTap(doc));
}
