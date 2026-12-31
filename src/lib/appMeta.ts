import { openUrl } from '@tauri-apps/plugin-opener';
import pkg from '../../package.json';

export const APP_NAME = '墨屿 InkIsle';
export const APP_TAGLINE = '极简沉浸 · 跨端本地优先小说写作与世界观工作台';
export const APP_FALLBACK_VERSION: string = pkg.version;

export const GITHUB_OWNER = 'happy-fool';
export const GITHUB_REPO = 'inkisle';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
export const GITHUB_ISSUES_URL = `${GITHUB_REPO_URL}/issues`;
export const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  highlights: string[];
}

export const CHANGELOG_ENTRIES: ReadonlyArray<ChangelogEntry> = [
  {
    version: '0.7.4',
    date: '2026-12-31',
    title: '旗舰级白板进化：导图框选与大括号总结、贴图、复制粘贴与高清导出',
    highlights: [
      '彻底修复思维导图节点底部边框缺失问题，并将导图节点全面纳入统一框选（B / Ctrl+拖动）与 Ctrl+点击多选，支持批量改色、外观/加粗/字号批量设置与分组框归类。',
      '新增 XMind 风格「大括号总结（Brace Summary）」，可对框选的导图分支或卡片一键生成自适应拉伸花括号总结，支持双击编辑、左右翻转与配色自定义。',
      '新增白板导入图片功能（支持按钮上传、拖拽本地图片文件、Ctrl+V 直接粘贴剪贴板截图），支持等比/自由缩放、圆角、透明度、图注与自由箭头四向磁吸。',
      '新增全元素复制粘贴（Ctrl+C / Ctrl+V / Ctrl+D，导图子树自动重映射父子关系）与 40 步画布撤销/重做（Ctrl+Z / Ctrl+Y）。',
      '白板样式库窗口升级为可自由拖动定位，支持直接删除任意样式样例与恢复默认预设，并支持对多选元素一键批量套用。',
      '双白板新增高清导出功能：灵感白板支持导出高清 PNG（含底色/透明背景）与矢量 SVG，关系白板支持一键导出高清关系图 PNG。',
    ],
  },
  {
    version: '0.7.3',
    date: '2026-12-29',
    title: '设定中文【【超链接、白板箭头磁吸、样式库与思维导图全面细化',
    highlights: [
      '设定集智能识别中文【【与英文[[联想引用，完成后以纯下划线超链接呈现（去掉可见双括号与底部冗余跳转条），按住 Ctrl+左键直达跳转；切换进入设定集默认收起右侧边栏。',
      '优化右侧边栏卡片展开/收起手风琴动效，并取消正文划词后自动弹出加入伏笔气泡（右键「标记为伏笔」保持完整可用）。',
      '灵感白板自由箭头支持自动磁吸卡片、图形、导图节点、文字与图章四向锚点，拖动/缩放目标时箭头实时跟随。',
      '新增白板「样式库」悬浮窗（选中任意元素自动匹配同类已存样式并一键套用）与自研墨屿白板调色盘（替代原生取色框）。',
      '全面优化双白板选中高亮特效与响应式窗口布局，并细化思维导图三态外观（卡片/浅填/下划线）、加粗、图标前缀、备注、同级排序与曲线/折线分支切换。',
    ],
  },
  {
    version: '0.7.2',
    date: '2026-12-24',
    title: '便携版原地自更新、双白板零黏滞拖拽与设定集双括号引用',
    highlights: [
      '设定集详细档案支持输入 [[ 实时联想引用其他设定/角色/章节并生成可点击跳转徽章；设置中心新增「右侧边栏卡片显示具体内容」精简开关。',
      '彻底消除关系白板与灵感白板元素拖拽的黏滞感，画布平移与思维导图子树拖拽实现 1:1 零延迟跟手。',
      '修复灵感白板思维导图文字缩放模糊问题，精简 MD 导图按钮为纯图标，新增导图字体颜色自定义与导图/自由文字无限制数字字号输入。',
      '双白板框选去除数量浮条与提示，支持右键直接加框归类；分组框未点击时隐藏换色条，点击后高亮并展示配色切换界面。',
      '新增 Windows 便携版专用原地替换自更新引擎，并精简关于页仅展示最新版本更新介绍。',
    ],
  },
  {
    version: '0.7.1',
    date: '2026-12-24',
    title: '分级设置中心、Obsidian 双向引用谱系图谱与灵感白板思维导图',
    highlights: [
      '新增「墨屿设置中心」（Ctrl+,），分级整合顶栏按钮显隐、主题排版、写作标注、护盘快照与工具中心，支持极简/默认/全显预设。',
      '设定各阶段演变快照与阶段整理台支持双链关联白板，点击即可一键跳转目标白板并聚焦定位实体卡片。',
      '正文新增 Obsidian 风格 [[词条]] 双向引用联想与点击直达跳转，设定档案同步汇总反向链接，并上线力导向「关系谱系图谱」视图（支持局部 1~3 跳聚焦）。',
      '灵感白板取消空白处双击建卡，新增原生思维导图（Tab/Enter 快捷扩枝、三向布局与 Markdown 一键转导图），箭头升级直线/曲线/折线三形态与箭头头部大小调节。',
    ],
  },
  {
    version: '0.7.0',
    date: '2026-12-22',
    title: '自动更新、关于页与白板/大纲体验全面打磨',
    highlights: [
      '接入 GitHub Releases 自动更新检查与桌面端签名一键下载重启更新，安卓端支持直链获取最新 APK。',
      '新增「关于墨屿」页面，集中展示当前版本、更新介绍、更新检测与 GitHub 仓库快捷入口。',
      '彻底修复关系白板卡片拖拽时的闪烁与回弹问题，保持 60~120Hz 顺滑跟手。',
      '层级大纲卡片统一升级为墨屿纸张索引卡，去除生硬输入框边框并补齐阶段胶囊与进度条。',
    ],
  },
  {
    version: '0.6.13',
    date: '2026-12-17',
    title: '多白板独立连线、双链双侧显示与阶段演变时间线',
    highlights: [
      '专题设定白板新增「本板独立连线」开关与一键「复制白板」，多阶段人物关系图互不污染设定集双链。',
      '设定双链胶囊升级为「起点主体 ── 关系箭头 → 终点主体」完整双侧显示，方向清晰直观。',
      '设定档案新增极简可折叠「阶段演变时间线」，支持按剧情阶段记录人物/地点状态变化。',
      '设定、右侧抽屉与白板卡片内联编辑全面支持 Ctrl+S 快捷保存。',
    ],
  },
  {
    version: '0.6.10',
    date: '2026-12-17',
    title: '灵感白板空间悬浮工具栏、触控笔优化与安卓触控适配',
    highlights: [
      '参考 Excalidraw / Freeform 重构灵感白板顶部单行分组工具坞、按需样式子栏与左下角智能全览视角胶囊。',
      '新增平板触控笔优化（自动识别手写笔防掌压误触、手指平移缩放、240Hz 压感采样、笔尾橡皮）与双白板视角位置记忆。',
      '新增 Gruvbox 浅色/深色主题、独立扫码弹窗与局域网同步自动推送开关。',
    ],
  },
  {
    version: '0.6.6',
    date: '2026-12-16',
    title: '极简专注小窗与 LocalSend 级跨端局域网同步',
    highlights: [
      '新增 Ctrl+Shift+M 极简置顶小窗专注写作模式，支持小窗切章、实时增量字数与三档窗口预设。',
      '升级四通道局域网发现（UDP 组播 + 定向广播 + /24 并行探测 + mDNS）与同步内容对比确认，打通 Windows 与安卓平板双向同步。',
    ],
  },
];

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

export function isAndroidRuntime(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

export function getRuntimePlatformLabel(): string {
  if (!isTauriRuntime()) return 'Web 预览';
  if (isAndroidRuntime()) return 'Android 移动端';
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent;
    if (/Windows/i.test(ua)) return 'Windows 桌面端';
    if (/Macintosh|Mac OS/i.test(ua)) return 'macOS 桌面端';
    if (/Linux/i.test(ua)) return 'Linux 桌面端';
  }
  return '桌面客户端';
}

export function compareSemver(a: string, b: string): number {
  const clean = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]!
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = clean(a);
  const pb = clean(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await openUrl(url);
      return;
    } catch {
      // 回退至浏览器打开
    }
  }
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
