# InkIsle 系统架构设计

## 1. 锁定技术栈
| 层级 | 选型 | 选型理由 |
| :--- | :--- | :--- |
| **跨端宿主** | Tauri v2 (Rust) | 极小包体积，一套前端代码同时构建 macOS / Windows / Linux / iOS / Android |
| **前端框架** | React 19 + TypeScript + Vite | 生态成熟，与编辑器和画布库兼容性最好 |
| **样式与动效** | Tailwind CSS v4 + CSS Variables + Framer Motion | 零成本切换四大莫兰迪主题，实现弹簧胶囊导航与抽屉动效 |
| **状态管理** | Zustand (带 Immer) | 轻量、支持细粒度订阅，避免大文档编辑时全树重渲染 |
| **富文本编辑器** | TipTap (ProseMirror) | 原生支持自定义 Mark（划词伏笔高亮）、Mention（`@角色`/`#地点`联想）、纯文本/Markdown 双向转换 |
| **自由关系白板** | @xyflow/react (React Flow v12) | 稳定支持无限点阵画布、自定义实体卡片节点、贝塞尔连线、MiniMap 与一键自动布局（配合 `dagre`） |
| **世界地图画板** | Konva (`react-konva`) 或 SVG + 自定义 Pan/Zoom | 支持底图导入（PNG/SVG）、缩放平移、图钉、区域多边形、章节进度条路径推演 |
| **本地数据库** | SQLite (`tauri-plugin-sql`) | 离线优先、强关系查询、单文件便携备份 |
| **局域网同步** | Rust `mdns-sd` + `tokio-tungstenite` (WebSocket) | 局域网内零配置自动发现设备，基于时间戳 + 逻辑时钟增量同步 |

## 2. 目录结构规范
```text
src/
├── app/                  # 入口、主题 Provider、全局快捷键（Cmd/Ctrl+1/2/3/4）
├── stores/               # Zustand Stores（按 domain 拆分：bookStore, syncStore, uiStore）
├── db/                   # SQLite 初始化、Migration、Repository 封装（增删改查 + 同步日志）
├── features/
│   ├── editor/           # 沉浸写作态：TipTap 扩展（ForeshadowMark, EntityMention）、微纲胶囊
│   ├── outline/          # 大纲编排态：卷/章拖拽排序、微纲卡片、伏笔状态统计
│   ├── drawer/           # 右侧/移动端底部抽屉：伏笔状态机、角色/地点/设定卡片
│   ├── whiteboard/       # 自由关系白板：四类实体节点、贝塞尔关系边、聚焦溯源、自动布局
│   ├── worldmap/         # 世界地图画板：底图管理、图钉/路线、底部章节进度推演滑块
│   ├── export/           # 多格式导出引擎（Markdown / TXT / 独立 HTML / PDF 打印 / JSON 备份）
│   └── sync/             # 局域网同步 UI（设备列表、同步状态、冲突提示）
├── components/           # 通用原子组件（弹簧胶囊栏、主题切换器、BottomSheet、字数环）
└── styles/               # themes.css（四大主题 CSS 变量）与动效定义

src-tauri/src/
├── main.rs / lib.rs      # Tauri v2 入口与插件注册
├── db.rs                 # SQLite 路径管理与备份
├── lan_sync/
│   ├── discovery.rs      # mDNS 服务注册与监听（服务类型：_inkisle._tcp.local.）
│   ├── server.rs         # 本地 WebSocket 服务端（随机可用端口，通过 mDNS TXT 广播）
│   └── protocol.rs       # 增量拉取/推送消息结构与 LWW 合并逻辑
└── export_cmd.rs         # 原生文件保存对话框与磁盘写入
```

## 3. 四态工作空间与联动规则
1. **沉浸写作态（Cmd+1）**：默认隐藏侧栏；输入 `@` 唤起角色联想、`#` 唤起地点/设定联想；选中正文弹出浮窗「✦ 标记为伏笔」，生成 `ForeshadowMark`（携带 `foreshadowId`）并同步插入 `foreshadowings` 表。
2. **大纲编排态（Cmd+2）**：直接编辑 `chapters.summary` 与 `chapters.order_index`，实时展示每章关联的伏笔圆点（未回收/已铺垫/已回收）。
3. **自由白板态（Cmd+3）**：节点直接映射 `entities` 与 `foreshadowings`（通过 `board_nodes` 存坐标，不复制实体文案）；点击卡片进入「聚焦溯源」模式（高亮 1 跳邻居与连线，其余节点透明度降至 0.18）。
4. **世界地图态（Cmd+4）**：底部章节滑块按 `chapters.order_index` 过滤并高亮当前章 `map_pins` 与 `map_routes`，并标出绑定在该地点的待回收伏笔微光。

## 4. 局域网自动同步协议（Local-First LAN Sync）
- **发现机制**：App 启动后，Rust 端通过 `mdns-sd` 广播 `_inkisle._tcp.local.`，TXT 记录包含 `device_id`、`device_name`、`protocol_version`、`port` 和配对指纹摘要。
- **信任配对**：首次连接新设备时弹出 6 位验证码（PIN）确认，配对成功后持久化对方 `device_id` 与共享密钥（HMAC 签名防局域网误连）。
- **增量同步**：
  1. 任意表写操作均更新 `updated_at`（毫秒级 UTC 时间戳）与 `version`（单调递增），删除采用软删除（设置 `deleted_at`）。
  2. 两台设备握手后交换各自的 `last_sync_at`，仅传输变更集（Delta Changeset）。
  3. 冲突解决：默认采用 **表行级 Last-Write-Wins (LWW)**；若同一章节正文 `content_json` 在离线期间于双端同时修改，则自动保留较新版本，并将旧版本存为该章的「冲突快照（`chapter_snapshots`）」提醒作者手动比对，绝不静默丢稿。

## 5. 多端适配规范
- **桌面端（>= 768px）**：顶部悬浮弹簧胶囊切换四态；写作态右侧滑出 340px 半透明设定抽屉；完整支持键盘快捷键。
- **移动端（< 768px）**：顶部精简为书名 + 同步状态 + 主题点；底部固定四态导航栏；右侧抽屉自动转换为可拖拽高度的 Bottom Sheet；地图与白板默认启用单指平移、双指捏合缩放。
