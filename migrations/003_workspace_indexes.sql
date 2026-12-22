-- 打开作品时仅检索当前书的未删除数据，并按展示顺序读取。
CREATE INDEX IF NOT EXISTS idx_entities_active_created
  ON entities(book_id, created_at) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_foreshadowings_active_created
  ON foreshadowings(book_id, created_at) WHERE deleted_at IS NULL;

-- 快照查询先按章节关联，再取该书最近的 40 条记录。
CREATE INDEX IF NOT EXISTS idx_snapshots_chapter_created
  ON chapter_snapshots(chapter_id, created_at DESC);

-- 地图和图钉也用于回收站与清理，索引包含软删除记录。
CREATE INDEX IF NOT EXISTS idx_world_maps_book ON world_maps(book_id);
CREATE INDEX IF NOT EXISTS idx_map_pins_map ON map_pins(map_id);
CREATE INDEX IF NOT EXISTS idx_map_routes_map ON map_routes(map_id);

-- 删除图钉或白板节点时同时检索两端的连线。
CREATE INDEX IF NOT EXISTS idx_map_routes_from ON map_routes(from_pin_id);
CREATE INDEX IF NOT EXISTS idx_map_routes_to ON map_routes(to_pin_id);
CREATE INDEX IF NOT EXISTS idx_board_edges_source ON board_edges(source_node_id);
CREATE INDEX IF NOT EXISTS idx_board_edges_target ON board_edges(target_node_id);
CREATE INDEX IF NOT EXISTS idx_chapters_primary_pin
  ON chapters(primary_pin_id) WHERE primary_pin_id IS NOT NULL;
