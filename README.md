# 墨屿 InkIsle

极简沉浸 · 跨端本地优先小说写作与世界观工作台（Windows / Android）。

基于 **Tauri v2 + React 19 + TypeScript + TipTap + React Flow + SQLite + Rust** 构建，数据完全保存在本地 SQLite 与本机文件系统，支持局域网跨设备加密同步与 GitHub Releases 签名自动更新。

## 核心特性

- **沉浸写作与专注小窗**：TipTap 富文本编辑器、可自定义外部字体/排版/页宽预设、打字机模式、专注模式与置顶极简小窗（`Ctrl+Shift+M`），支持角色/地点/伏笔正文内联高亮标注。
- **层级大纲与纸张索引卡**：支持 1/2/3 级自定义目录结构、手动拖拽排序、卡片视图与层级大纲视图、回收站无损还原。
- **设定集与阶段整理台**：自定义设定分类与图标配图、双链关系网络（双向箭头与白板联动）、可折叠「阶段演变时间线」、阶段文件夹整理台与梯队排行榜，全面支持 `Ctrl+S` 保存。
- **双模式白板（关系白板 + 灵感白板）**：
  - 关系白板支持多白板与文件夹管理、本板独立连线开关与一键复制白板、归类分组框、卡片就地编辑与缩放。
  - 灵感白板配备空间悬浮工具栏、触控笔防掌压误触与 240Hz 压感采样、自由图形/箭头/印章/画笔/橡皮擦与视角位置记忆。
- **世界地图与路线推演**：支持多张地图场景、自定义地图底图与矢量绘制、地点图钉与章节路线动画。
- **跨端局域网同步**：支持 Windows ↔ Android 平板/手机四通道局域网发现、二维码/PIN 配对、同步差异预览确认与快照自动备份。
- **AI 灵感工坊与 MCP 接入**：支持起名、大纲灵感、正文续写与地图底图生成，内置本地 MCP 服务便于外部 Agent 协作。
- **自动更新**：桌面端内置 Tauri v2 签名自动更新（Ed25519 验签，一键下载安装并重启），安卓端支持在「关于墨屿」页一键检测并下载最新 APK。

## 下载与更新

前往 [GitHub Releases](https://github.com/happy-fool/inkisle/releases) 获取最新 Windows 安装包（NSIS / MSI / 便携版）与 Android ARM64 APK。

## 本地开发

```bash
pnpm install
pnpm dev          # 前端预览 (http://localhost:1420)
pnpm tauri dev    # 启动桌面端开发模式
pnpm build        # TypeScript 严格检查与前端打包
```

## 发版自动化

仓库已内置 [docs/release-workflow.yml](docs/release-workflow.yml)（Tauri v2 签名自动发布工作流模板）。在获得 GitHub `workflow` 权限后（例如执行 `gh auth refresh -s workflow` 或在 GitHub 网页端创建），将其移至 `.github/workflows/release.yml` 即可在推送 `v*` 标签（如 `git tag v0.7.1 && git push origin v0.7.1`）时自动构建并签名 Windows 安装包、生成 `latest.json` 并发布至 GitHub Releases。
