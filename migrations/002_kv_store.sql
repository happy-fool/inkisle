-- 墨屿扩展状态统一落库表（阶段、设定双链、多白板、多地图与手绘底图）
CREATE TABLE IF NOT EXISTS app_kv (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
