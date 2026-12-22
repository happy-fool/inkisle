# InkIsle 核心数据模型 (Single Source of Truth)

所有表均包含同步通用字段：`updated_at INTEGER NOT NULL`（毫秒时间戳）、`deleted_at INTEGER`（软删除时间戳，NULL 为有效）、`device_id TEXT NOT NULL`。

## 1. SQLite DDL (`migrations/001_init.sql`)

```sql
-- 1. 书籍工程表
CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT DEFAULT '',
  daily_word_goal INTEGER DEFAULT 2000,
  theme TEXT DEFAULT 'paper',         -- paper | ink | celadon | parchment
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL
);

-- 2. 章节表
CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id),
  volume_name TEXT DEFAULT '第一卷',
  title TEXT NOT NULL,
  summary TEXT DEFAULT '',            -- 本章微纲
  content_json TEXT NOT NULL,         -- TipTap JSON 格式正文
  word_count INTEGER DEFAULT 0,
  order_index INTEGER NOT NULL,       -- 用于大纲排序与地图进度条推演
  primary_pin_id TEXT,                -- 本章主发生地（关联 map_pins.id）
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL
);

-- 3. 冲突与历史快照表（防止同步或误删丢稿）
CREATE TABLE IF NOT EXISTS chapter_snapshots (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL REFERENCES chapters(id),
  reason TEXT NOT NULL,               -- 'sync_conflict' | 'manual' | 'auto'
  content_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  device_id TEXT NOT NULL
);

-- 4. 世界观实体表（统一管理：角色 / 地点 / 设定）
CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id),
  kind TEXT NOT NULL,                 -- 'character' | 'location' | 'lore'
  name TEXT NOT NULL,
  aliases_json TEXT DEFAULT '[]',     -- 别名数组，供正文联想匹配
  summary TEXT DEFAULT '',            -- 一句话定位
  details_md TEXT DEFAULT '',         -- 详细档案（Markdown）
  tags_json TEXT DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL
);

-- 5. 伏笔状态机表
CREATE TABLE IF NOT EXISTS foreshadowings (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id),
  title TEXT NOT NULL,                -- 伏笔简述
  excerpt TEXT NOT NULL,              -- 正文划词摘录
  status TEXT NOT NULL DEFAULT 'planted', -- 'planted'(未回收) | 'hinted'(已铺垫) | 'resolved'(已回收)
  planted_chapter_id TEXT REFERENCES chapters(id),
  resolved_chapter_id TEXT REFERENCES chapters(id),
  linked_entity_ids_json TEXT DEFAULT '[]',
  note TEXT DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL
);

-- 6. 世界地图画布配置与图钉/路径表
CREATE TABLE IF NOT EXISTS world_maps (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id),
  name TEXT NOT NULL DEFAULT '主世界地图',
  bg_image_path TEXT,                 -- 本地相对路径（为空则使用内置纸感底图）
  width INTEGER DEFAULT 1600,
  height INTEGER DEFAULT 1000,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS map_pins (
  id TEXT PRIMARY KEY,
  map_id TEXT NOT NULL REFERENCES world_maps(id),
  entity_id TEXT REFERENCES entities(id), -- 可选绑定到 location 实体
  label TEXT NOT NULL,
  x REAL NOT NULL,                    -- 归一化或画布坐标
  y REAL NOT NULL,
  pin_type TEXT DEFAULT 'city',       -- 'city' | 'landmark' | 'region'
  description TEXT DEFAULT '',
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS map_routes (
  id TEXT PRIMARY KEY,
  map_id TEXT NOT NULL REFERENCES world_maps(id),
  from_pin_id TEXT NOT NULL REFERENCES map_pins(id),
  to_pin_id TEXT NOT NULL REFERENCES map_pins(id),
  chapter_id TEXT REFERENCES chapters(id), -- 该段行程发生在哪一章
  travel_note TEXT DEFAULT '',        -- 例如："海路约 3 天"
  style TEXT DEFAULT 'solid',         -- 'solid' | 'dashed'
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL
);

-- 7. 自由白板节点与关系边表（直接映射实体与伏笔）
CREATE TABLE IF NOT EXISTS board_nodes (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id),
  ref_type TEXT NOT NULL,             -- 'entity' | 'foreshadowing' | 'note'
  ref_id TEXT NOT NULL,               -- 指向 entities.id 或 foreshadowings.id
  x REAL NOT NULL,
  y REAL NOT NULL,
  collapsed INTEGER DEFAULT 0,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS board_edges (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id),
  source_node_id TEXT NOT NULL REFERENCES board_nodes(id),
  target_node_id TEXT NOT NULL REFERENCES board_nodes(id),
  label TEXT DEFAULT '',              -- 关系描述，如："师徒" / "隐瞒真相" / "触发伏笔"
  line_style TEXT DEFAULT 'solid',    -- 'solid' | 'dashed'
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL
);
```

## 2. TypeScript 核心接口 (`src/types/schema.ts`)

```ts
export type ThemeId = 'paper' | 'ink' | 'celadon' | 'parchment';
export type EntityKind = 'character' | 'location' | 'lore';
export type ForeshadowStatus = 'planted' | 'hinted' | 'resolved';

export interface SyncMeta {
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

export interface Chapter extends SyncMeta {
  id: string;
  bookId: string;
  volumeName: string;
  title: string;
  summary: string;
  contentJson: Record<string, unknown>;
  wordCount: number;
  orderIndex: number;
  primaryPinId: string | null;
  createdAt: number;
}

export interface Entity extends SyncMeta {
  id: string;
  bookId: string;
  kind: EntityKind;
  name: string;
  aliases: string[];
  summary: string;
  detailsMd: string;
  tags: string[];
  createdAt: number;
}

export interface Foreshadowing extends SyncMeta {
  id: string;
  bookId: string;
  title: string;
  excerpt: string;
  status: ForeshadowStatus;
  plantedChapterId: string | null;
  resolvedChapterId: string | null;
  linkedEntityIds: string[];
  note: string;
  createdAt: number;
}

export interface BoardEdge extends SyncMeta {
  id: string;
  bookId: string;
  sourceNodeId: string;
  targetNodeId: string;
  label: string;
  lineStyle: 'solid' | 'dashed';
}
```
