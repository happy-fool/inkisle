# InkIsle (墨屿) — AI Agent 开发准则

你正在构建 **墨屿 (InkIsle)**：一款「极简沉浸 + 世界观/伏笔编排 + 自由关系白板 + 章节联动地图画板」的跨端本地优先（Local-First）小说写作客户端。

## 1. 绝对红线（严禁违反）
1. **禁止私自更换核心技术栈**：必须严格遵循 `docs/ARCHITECTURE.md` 锁定的库（Tauri v2、React 19 + TypeScript、Tailwind CSS、TipTap、React Flow、SQLite、Zustand）。
2. **单一数据源原则（Single Source of Truth）**：所有视图（写作区、大纲、右侧抽屉、自由白板、世界地图）必须读写同一份 Store 与 SQLite 表，严格遵守 `docs/SCHEMA.md`，禁止在组件内部私自拷贝不同步的本地副本。
3. **视觉与交互基准**：所有配色变量（四大莫兰迪主题：宣纸暖白 / 墨韵炭黑 / 青瓷护眼 / 暮色羊皮）、动效曲线与极简留白比例，均以 `docs/reference/inkisle.html` 为最高参考，禁止引入花哨的渐变、高饱和荧光色或厚重阴影。
4. **按阶段交付**：每次仅完成 `docs/ROADMAP.md` 中指定的一个 Milestone，完成并通过验收命令后再进入下一阶段，禁止一次性生成未经验证的跨阶段代码。

## 2. 编码与工程规范
- **TypeScript 严格模式**：`strict: true`，禁止使用 `any`（必要时用 `unknown` + 类型守卫）。
- **Rust 侧职责边界**：文件系统读写、SQLite 持久化（或通过官方 `tauri-plugin-sql`）、mDNS 局域网广播发现、WebSocket 局域网同步服务、原生文件导出均放在 `src-tauri/`；纯 UI 逻辑放在 `src/`。
- **防抖与静默保存**：正文编辑与白板拖拽必须做防抖落盘（正文 500ms，画布坐标 300ms），禁止阻塞输入法（IME）合成事件（compositionstart/compositionend）。
- **多端响应式**：所有新增页面和抽屉必须同时兼容桌面端（>= 768px）与移动端（< 768px，底部导航 + Bottom Sheet 抽屉 + 触控手势）。

## 3. 每次提交前的自检清单
- `pnpm tsc --noEmit` 零报错
- `cargo check`（在 `src-tauri/` 下）零报错
- 切换四种主题时无硬编码色值残留
- 所有新建/修改的记录均正确写入 `updated_at` 与 `device_id`（保障局域网同步可用）
