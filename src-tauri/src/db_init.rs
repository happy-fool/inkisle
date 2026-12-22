use tauri_plugin_sql::{Migration, MigrationKind};

const INIT_SQL: &str = include_str!("../../migrations/001_init.sql");
const KV_SQL: &str = include_str!("../../migrations/002_kv_store.sql");
const WORKSPACE_INDEXES_SQL: &str = include_str!("../../migrations/003_workspace_indexes.sql");

pub fn build_migrations() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "create_initial_inkisle_schema",
            sql: INIT_SQL,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "create_app_kv_store",
            sql: KV_SQL,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "index_workspace_reads_and_links",
            sql: WORKSPACE_INDEXES_SQL,
            kind: MigrationKind::Up,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::{Connection, SqliteConnection};

    #[tokio::test]
    async fn upgrade_preserves_data_and_indexes_workspace_queries() {
        let mut db = SqliteConnection::connect("sqlite::memory:").await.unwrap();
        let migrations = build_migrations();
        for migration in &migrations[..2] {
            sqlx::raw_sql(migration.sql).execute(&mut db).await.unwrap();
        }
        sqlx::raw_sql(
            "INSERT INTO books(id,title,created_at,updated_at,device_id) VALUES('b','书',1,1,'d');
             INSERT INTO entities(id,book_id,kind,name,created_at,updated_at,device_id)
             VALUES('e','b','lore','设定',1,1,'d');",
        )
        .execute(&mut db)
        .await
        .unwrap();
        for migration in &migrations[2..] {
            sqlx::raw_sql(migration.sql).execute(&mut db).await.unwrap();
        }
        let name: String = sqlx::query_scalar("SELECT name FROM entities WHERE id='e'")
            .fetch_one(&mut db)
            .await
            .unwrap();
        assert_eq!(name, "设定");
        for (sql, index) in [
            ("EXPLAIN QUERY PLAN SELECT * FROM entities WHERE book_id = ? AND deleted_at IS NULL ORDER BY created_at", "idx_entities_active_created"),
            ("EXPLAIN QUERY PLAN SELECT * FROM map_pins WHERE map_id = ? AND deleted_at IS NULL", "idx_map_pins_map"),
            ("EXPLAIN QUERY PLAN SELECT * FROM chapter_snapshots WHERE chapter_id = ? ORDER BY created_at DESC", "idx_snapshots_chapter_created"),
        ] {
            let plan: Vec<(i64, i64, i64, String)> = sqlx::query_as(sql)
                .bind("b")
                .fetch_all(&mut db)
                .await
                .unwrap();
            assert!(plan.iter().any(|row| row.3.contains(index)), "{plan:?}");
        }
    }
}
