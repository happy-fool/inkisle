use serde::Serialize;
use serde_json::{json, Value};
use sqlx::{Row, SqlitePool};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{oneshot, Mutex};
use tokio::task::JoinSet;
use tokio::time::{timeout, Duration};

const MCP_PORT: u16 = 17420;
const MAX_HEADER_BYTES: u64 = 16 * 1024;
const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;
const MAX_CONNECTIONS: usize = 16;

#[derive(Debug, Serialize, Clone)]
pub struct McpServerStatus {
    pub running: bool,
    pub endpoint: String,
    pub port: u16,
    pub db_path: String,
}

struct RunningHandle {
    shutdown_tx: oneshot::Sender<()>,
    task: tauri::async_runtime::JoinHandle<()>,
    db_path: String,
}

pub struct McpServerRuntime {
    inner: Mutex<Option<RunningHandle>>,
}

impl McpServerRuntime {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(None),
        }
    }
}

pub struct McpServerManaged(pub Arc<McpServerRuntime>);

fn resolve_db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("无法定位应用配置目录：{e}"))?;
    Ok(dir.join("inkisle.db"))
}

fn extract_plain_text_from_tiptap(val: &Value) -> String {
    fn walk(node: &Value, out: &mut String) {
        if let Some(text) = node.get("text").and_then(|t| t.as_str()) {
            out.push_str(text);
        }
        if let Some(children) = node.get("content").and_then(|c| c.as_array()) {
            for child in children {
                walk(child, out);
            }
            if node.get("type").and_then(|t| t.as_str()) == Some("paragraph") {
                out.push('\n');
            }
        }
    }
    let mut text = String::new();
    walk(val, &mut text);
    text.truncate(text.trim_end().len());
    text.drain(..text.len() - text.trim_start().len());
    text
}

// 将查询结果移入响应，避免 json! 对整份设定集再做一次深拷贝。
fn list_result(key: &str, items: Vec<Value>) -> Value {
    let mut result = json!({});
    result[key] = Value::Array(items);
    result
}

async fn handle_mcp_tool_call(
    pool: &SqlitePool,
    tool_name: &str,
    args: &Value,
) -> Result<Value, String> {
    match tool_name {
        "list_books" => {
            let rows = sqlx::query(
                "SELECT id, title, subtitle, daily_word_goal, updated_at FROM books WHERE deleted_at IS NULL ORDER BY updated_at DESC",
            )
            .fetch_all(pool)
            .await
            .map_err(|e| format!("查询作品列表失败：{e}"))?;

            let list: Vec<Value> = rows
                .into_iter()
                .map(|r| {
                    json!({
                        "id": r.get::<String, _>("id"),
                        "title": r.get::<String, _>("title"),
                        "subtitle": r.get::<String, _>("subtitle"),
                        "dailyWordGoal": r.get::<i64, _>("daily_word_goal"),
                        "updatedAt": r.get::<i64, _>("updated_at"),
                    })
                })
                .collect();
            Ok(list_result("books", list))
        }
        "list_chapters" => {
            let book_id = args
                .get("bookId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "缺少必需参数 bookId".to_string())?;
            let rows = sqlx::query(
                "SELECT id, volume_name, title, summary, word_count, order_index FROM chapters WHERE book_id = ? AND deleted_at IS NULL ORDER BY order_index ASC",
            )
            .bind(book_id)
            .fetch_all(pool)
            .await
            .map_err(|e| format!("查询章节列表失败：{e}"))?;

            let list: Vec<Value> = rows
                .into_iter()
                .map(|r| {
                    json!({
                        "id": r.get::<String, _>("id"),
                        "volumeName": r.get::<String, _>("volume_name"),
                        "title": r.get::<String, _>("title"),
                        "summary": r.get::<String, _>("summary"),
                        "wordCount": r.get::<i64, _>("word_count"),
                        "orderIndex": r.get::<i64, _>("order_index"),
                    })
                })
                .collect();
            Ok(list_result("chapters", list))
        }
        "read_chapter" => {
            let chapter_id = args
                .get("chapterId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "缺少必需参数 chapterId".to_string())?;
            let row = sqlx::query(
                "SELECT id, book_id, volume_name, title, summary, content_json, word_count FROM chapters WHERE id = ? AND deleted_at IS NULL LIMIT 1",
            )
            .bind(chapter_id)
            .fetch_optional(pool)
            .await
            .map_err(|e| format!("读取章节失败：{e}"))?
            .ok_or_else(|| "未找到指定章节".to_string())?;

            let content_raw: &str = row.get("content_json");
            let plain_text = serde_json::from_str::<Value>(content_raw)
                .map(|v| extract_plain_text_from_tiptap(&v))
                .unwrap_or_default();

            let mut chapter = json!({
                "id": row.get::<String, _>("id"),
                "bookId": row.get::<String, _>("book_id"),
                "volumeName": row.get::<String, _>("volume_name"),
                "title": row.get::<String, _>("title"),
                "summary": row.get::<String, _>("summary"),
                "wordCount": row.get::<i64, _>("word_count"),
            });
            chapter["text"] = Value::String(plain_text);
            Ok(chapter)
        }
        "list_entities" => {
            let book_id = args
                .get("bookId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "缺少必需参数 bookId".to_string())?;
            let rows = sqlx::query(
                "SELECT id, kind, name, aliases_json, summary, details_md, tags_json FROM entities WHERE book_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC",
            )
            .bind(book_id)
            .fetch_all(pool)
            .await
            .map_err(|e| format!("查询设定集失败：{e}"))?;

            let list: Vec<Value> = rows
                .into_iter()
                .map(|r| {
                    let mut entity = json!({
                        "id": r.get::<&str, _>("id"),
                        "kind": r.get::<&str, _>("kind"),
                        "name": r.get::<&str, _>("name"),
                        "summary": r.get::<Option<&str>, _>("summary").unwrap_or_default(),
                        "detailsMd": r.get::<Option<&str>, _>("details_md").unwrap_or_default(),
                    });
                    for (key, column) in [("aliases", "aliases_json"), ("tags", "tags_json")] {
                        entity[key] = r
                            .get::<Option<&str>, _>(column)
                            .and_then(|s| serde_json::from_str(s).ok())
                            .unwrap_or_else(|| json!([]));
                    }
                    entity
                })
                .collect();
            Ok(list_result("entities", list))
        }
        "list_foreshadowings" => {
            let book_id = args
                .get("bookId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "缺少必需参数 bookId".to_string())?;
            let rows = sqlx::query(
                "SELECT id, title, excerpt, status, planted_chapter_id, resolved_chapter_id, note FROM foreshadowings WHERE book_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC",
            )
            .bind(book_id)
            .fetch_all(pool)
            .await
            .map_err(|e| format!("查询伏笔失败：{e}"))?;

            let list: Vec<Value> = rows
                .into_iter()
                .map(|r| {
                    json!({
                        "id": r.get::<String, _>("id"),
                        "title": r.get::<String, _>("title"),
                        "excerpt": r.get::<String, _>("excerpt"),
                        "status": r.get::<String, _>("status"),
                        "plantedChapterId": r.get::<Option<String>, _>("planted_chapter_id"),
                        "resolvedChapterId": r.get::<Option<String>, _>("resolved_chapter_id"),
                        "note": r.get::<String, _>("note"),
                    })
                })
                .collect();
            Ok(list_result("foreshadowings", list))
        }
        "create_entity" => {
            let book_id = args
                .get("bookId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "缺少 bookId".to_string())?;
            let kind = args.get("kind").and_then(|v| v.as_str()).unwrap_or("lore");
            if kind != "character" && kind != "location" && kind != "lore" {
                return Err("kind 必须为 character / location / lore".to_string());
            }
            let name = args
                .get("name")
                .and_then(|v| v.as_str())
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "缺少 name".to_string())?;
            let summary = args.get("summary").and_then(|v| v.as_str()).unwrap_or("");
            let details = args.get("detailsMd").and_then(|v| v.as_str()).unwrap_or("");
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis() as i64)
                .unwrap_or(0);
            let id = format!("ent_mcp_{now}_{:032x}", rand::random::<u128>());

            sqlx::query(
                "INSERT INTO entities (id, book_id, kind, name, aliases_json, summary, details_md, tags_json, created_at, updated_at, deleted_at, device_id) VALUES (?, ?, ?, ?, '[]', ?, ?, '[\"MCP\"]', ?, ?, NULL, 'mcp-agent')",
            )
            .bind(&id)
            .bind(book_id)
            .bind(kind)
            .bind(name)
            .bind(summary)
            .bind(details)
            .bind(now)
            .bind(now)
            .execute(pool)
            .await
            .map_err(|e| format!("写入新设定失败：{e}"))?;

            Ok(json!({ "created": { "id": id, "bookId": book_id, "kind": kind, "name": name } }))
        }
        _ => Err(format!("未知的 MCP 工具：{tool_name}")),
    }
}

async fn process_jsonrpc(pool: &SqlitePool, req: Value) -> Option<Value> {
    let method = req.get("method").and_then(|m| m.as_str()).unwrap_or("");
    let params = &req["params"];

    if method == "notifications/initialized" {
        return None;
    }

    let result: Result<Value, (i32, String)> = match method {
        "initialize" => Ok(json!({
            "protocolVersion": "2024-11-05",
            "capabilities": { "tools": {} },
            "serverInfo": {
                "name": "inkisle-mcp",
                "version": env!("CARGO_PKG_VERSION")
            }
        })),
        "tools/list" => Ok(json!({
            "tools": [
                {
                    "name": "list_books",
                    "description": "列出 InkIsle（墨屿）本地书架中的所有小说作品",
                    "inputSchema": { "type": "object", "properties": {} }
                },
                {
                    "name": "list_chapters",
                    "description": "列出指定作品的章节目录、大纲提要与字数",
                    "inputSchema": {
                        "type": "object",
                        "properties": { "bookId": { "type": "string" } },
                        "required": ["bookId"]
                    }
                },
                {
                    "name": "read_chapter",
                    "description": "读取指定章节的纯文本正文与摘要",
                    "inputSchema": {
                        "type": "object",
                        "properties": { "chapterId": { "type": "string" } },
                        "required": ["chapterId"]
                    }
                },
                {
                    "name": "list_entities",
                    "description": "读取指定作品的世界观设定集（角色/地点/设定）",
                    "inputSchema": {
                        "type": "object",
                        "properties": { "bookId": { "type": "string" } },
                        "required": ["bookId"]
                    }
                },
                {
                    "name": "list_foreshadowings",
                    "description": "读取指定作品的全部伏笔及埋设/回收状态",
                    "inputSchema": {
                        "type": "object",
                        "properties": { "bookId": { "type": "string" } },
                        "required": ["bookId"]
                    }
                },
                {
                    "name": "create_entity",
                    "description": "在指定作品中新建角色、地点或设定词条直接写入墨屿数据库",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "bookId": { "type": "string" },
                            "kind": { "type": "string", "enum": ["character", "location", "lore"] },
                            "name": { "type": "string" },
                            "summary": { "type": "string" },
                            "detailsMd": { "type": "string" }
                        },
                        "required": ["bookId", "kind", "name"]
                    }
                }
            ]
        })),
        "tools/call" => {
            let name = params
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            match handle_mcp_tool_call(pool, name, &params["arguments"]).await {
                Ok(data) => {
                    let mut result = json!({ "content": [{ "type": "text" }] });
                    result["content"][0]["text"] = Value::String(data.to_string());
                    Ok(result)
                }
                Err(err_msg) => Ok(json!({
                    "isError": true,
                    "content": [{ "type": "text", "text": err_msg }]
                })),
            }
        }
        _ => Err((-32601, format!("Method not found: {method}"))),
    };

    let mut response = json!({ "jsonrpc": "2.0", "id": req.get("id") });
    match result {
        Ok(res) => response["result"] = res,
        Err((code, message)) => response["error"] = json!({ "code": code, "message": message }),
    }
    Some(response)
}

async fn write_http_response(
    stream: &mut TcpStream,
    status_line: &str,
    content_type: &str,
    body: &str,
) {
    let header = format!(
        "HTTP/1.1 {status_line}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes()).await;
    let _ = stream.write_all(body.as_bytes()).await;
    let _ = stream.shutdown().await;
}

#[derive(Debug, PartialEq)]
enum HttpRequest {
    Options,
    Health,
    Rpc(Vec<u8>),
}

async fn read_http_request(stream: impl AsyncRead + Unpin) -> Result<HttpRequest, &'static str> {
    const BAD_REQUEST: &str = "400 Bad Request";
    // 对整段请求头限长。BufReader 保留已读入的正文，每一行只扫描一次。
    let mut reader = BufReader::new(stream).take(MAX_HEADER_BYTES);
    let mut head = String::new();
    loop {
        let n = reader.read_line(&mut head).await.map_err(|_| BAD_REQUEST)?;
        if n == 2 && head.ends_with("\r\n") {
            break;
        }
        if reader.limit() == 0 {
            return Err("431 Request Header Fields Too Large");
        }
        if n == 0 || !head.ends_with("\r\n") {
            return Err(BAD_REQUEST);
        }
    }

    let mut lines = head.split("\r\n");
    let mut parts = lines.next().ok_or(BAD_REQUEST)?.split_ascii_whitespace();
    let method = parts.next().ok_or(BAD_REQUEST)?;
    let path = parts.next().ok_or(BAD_REQUEST)?;
    if !matches!(parts.next(), Some("HTTP/1.1" | "HTTP/1.0")) || parts.next().is_some() {
        return Err(BAD_REQUEST);
    }

    let mut host = None;
    let mut origin = None;
    let mut length = None;
    for line in lines.take_while(|line| !line.is_empty()) {
        let (key, value) = line.split_once(':').ok_or(BAD_REQUEST)?;
        let value = value.trim();
        if key.trim() != key || key.is_empty() {
            return Err(BAD_REQUEST);
        }
        if key.eq_ignore_ascii_case("host") {
            if host.replace(value).is_some() {
                return Err(BAD_REQUEST);
            }
        } else if key.eq_ignore_ascii_case("origin") {
            if origin.replace(value).is_some() {
                return Err(BAD_REQUEST);
            }
        } else if key.eq_ignore_ascii_case("content-length") {
            if length.is_some() || !value.bytes().all(|b| b.is_ascii_digit()) {
                return Err(BAD_REQUEST);
            }
            let size = value.parse::<usize>().map_err(|_| BAD_REQUEST)?;
            if size > MAX_BODY_BYTES {
                return Err("413 Payload Too Large");
            }
            length = Some(size);
        } else if key.eq_ignore_ascii_case("transfer-encoding") {
            // 服务只接收定长 JSON，拒绝含糊的请求边界。
            return Err(BAD_REQUEST);
        }
    }

    // 本机原生客户端通常不发送 Origin。浏览器请求只允许本服务自身的来源。
    let host = host.ok_or(BAD_REQUEST)?;
    if !(host == format!("127.0.0.1:{MCP_PORT}")
        || host.eq_ignore_ascii_case(&format!("localhost:{MCP_PORT}")))
        || origin.is_some_and(|o| !o.eq_ignore_ascii_case(&format!("http://{host}")))
    {
        return Err("403 Forbidden");
    }
    match (method, path) {
        ("OPTIONS", _) => Ok(HttpRequest::Options),
        ("GET", "/health") => Ok(HttpRequest::Health),
        ("POST", "/mcp" | "/") => {
            let mut body = vec![0; length.ok_or("411 Length Required")?];
            reader
                .into_inner()
                .read_exact(&mut body)
                .await
                .map_err(|_| BAD_REQUEST)?;
            Ok(HttpRequest::Rpc(body))
        }
        _ => Err("404 Not Found"),
    }
}

async fn handle_http_connection(mut stream: TcpStream, pool: SqlitePool) {
    let request = timeout(Duration::from_secs(10), read_http_request(&mut stream))
        .await
        .unwrap_or(Err("408 Request Timeout"));
    let body_bytes = match request {
        Err(status) => {
            write_http_response(&mut stream, status, "text/plain", status).await;
            return;
        }
        Ok(HttpRequest::Options) => {
            write_http_response(&mut stream, "204 No Content", "text/plain", "").await;
            return;
        }
        Ok(HttpRequest::Health) => {
            let body = json!({
                "ok": true,
                "server": "inkisle-mcp",
                "version": env!("CARGO_PKG_VERSION")
            });
            write_http_response(&mut stream, "200 OK", "application/json", &body.to_string()).await;
            return;
        }
        Ok(HttpRequest::Rpc(body)) => body,
    };

    let parsed = match serde_json::from_slice::<Value>(&body_bytes) {
        Ok(v) => v,
        Err(e) => {
            let err_body = json!({
                "jsonrpc": "2.0",
                "id": Value::Null,
                "error": { "code": -32700, "message": format!("Parse error: {e}") }
            })
            .to_string();
            write_http_response(
                &mut stream,
                "400 Bad Request",
                "application/json",
                &err_body,
            )
            .await;
            return;
        }
    };

    drop(body_bytes);
    match process_jsonrpc(&pool, parsed).await {
        Some(resp_val) => {
            write_http_response(
                &mut stream,
                "200 OK",
                "application/json; charset=utf-8",
                &resp_val.to_string(),
            )
            .await;
        }
        None => {
            write_http_response(&mut stream, "202 Accepted", "text/plain", "").await;
        }
    }
}

async fn serve(listener: TcpListener, pool: SqlitePool, mut shutdown: oneshot::Receiver<()>) {
    let mut connections = JoinSet::new();
    loop {
        tokio::select! {
            biased;
            _ = &mut shutdown => break,
            _ = connections.join_next(), if !connections.is_empty() => {}
            accepted = listener.accept(), if connections.len() < MAX_CONNECTIONS => {
                match accepted {
                    Ok((stream, _)) => {
                        let pool = pool.clone();
                        connections.spawn(async move {
                            let request = handle_http_connection(stream, pool);
                            let _ = timeout(Duration::from_secs(30), request).await;
                        });
                    }
                    Err(_) => tokio::time::sleep(Duration::from_millis(100)).await,
                }
            }
        }
    }
    drop(listener);
    connections.shutdown().await;
    pool.close().await;
}

#[tauri::command]
pub async fn mcp_server_status(
    app: AppHandle,
    managed: State<'_, McpServerManaged>,
) -> Result<McpServerStatus, String> {
    let guard = managed.0.inner.lock().await;
    let db_path = resolve_db_path(&app)
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    Ok(McpServerStatus {
        running: guard.is_some(),
        endpoint: format!("http://127.0.0.1:{MCP_PORT}/mcp"),
        port: MCP_PORT,
        db_path: guard.as_ref().map(|h| h.db_path.clone()).unwrap_or(db_path),
    })
}

#[tauri::command]
pub async fn mcp_server_start(
    app: AppHandle,
    managed: State<'_, McpServerManaged>,
) -> Result<McpServerStatus, String> {
    let mut guard = managed.0.inner.lock().await;
    if let Some(existing) = guard.as_ref() {
        return Ok(McpServerStatus {
            running: true,
            endpoint: format!("http://127.0.0.1:{MCP_PORT}/mcp"),
            port: MCP_PORT,
            db_path: existing.db_path.clone(),
        });
    }

    let db_path = resolve_db_path(&app)?;
    let db_url = format!("sqlite:{}", db_path.to_string_lossy());
    let pool = SqlitePool::connect(&db_url)
        .await
        .map_err(|e| format!("连接本地 SQLite 数据库失败：{e}"))?;

    let listener = TcpListener::bind(("127.0.0.1", MCP_PORT))
        .await
        .map_err(|e| format!("绑定 127.0.0.1:{MCP_PORT} 失败：{e}"))?;

    let (tx, rx) = oneshot::channel();
    let task = tauri::async_runtime::spawn(serve(listener, pool, rx));

    let db_path_str = db_path.to_string_lossy().to_string();
    *guard = Some(RunningHandle {
        shutdown_tx: tx,
        task,
        db_path: db_path_str.clone(),
    });

    Ok(McpServerStatus {
        running: true,
        endpoint: format!("http://127.0.0.1:{MCP_PORT}/mcp"),
        port: MCP_PORT,
        db_path: db_path_str,
    })
}

#[tauri::command]
pub async fn mcp_server_stop(
    app: AppHandle,
    managed: State<'_, McpServerManaged>,
) -> Result<McpServerStatus, String> {
    let mut guard = managed.0.inner.lock().await;
    if let Some(handle) = guard.take() {
        let _ = handle.shutdown_tx.send(());
        handle
            .task
            .await
            .map_err(|e| format!("停止 MCP 服务失败：{e}"))?;
    }
    let db_path = resolve_db_path(&app)
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    Ok(McpServerStatus {
        running: false,
        endpoint: format!("http://127.0.0.1:{MCP_PORT}/mcp"),
        port: MCP_PORT,
        db_path,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tiptap_text_keeps_paragraphs_and_inline_spans() {
        let doc = json!({ "content": [
            {"type": "paragraph", "content": [{"text": "　墨"}, {"text": "屿"}]},
            {"type": "paragraph", "content": [{"text": "第二段  "}]}
        ]});
        assert_eq!(extract_plain_text_from_tiptap(&doc), "墨屿\n第二段");
    }

    #[tokio::test]
    async fn reads_fragmented_rpc_without_consuming_trailing_bytes_as_body() {
        let head =
            format!("POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{MCP_PORT}\r\nContent-Length: 2\r\n\r");
        let stream = head.as_bytes().chain(&b"\n{}extra"[..]);
        assert_eq!(
            read_http_request(stream).await,
            Ok(HttpRequest::Rpc(b"{}".to_vec()))
        );
    }

    #[tokio::test]
    async fn rejects_foreign_origins_and_invalid_or_oversized_requests() {
        for (headers, status) in [
            ("Origin: https://example.org", "403 Forbidden"),
            ("Host: example.org", "400 Bad Request"),
            ("Content-Length: 3", "400 Bad Request"),
            ("Content-Length: 2\r\nContent-Length: 2", "400 Bad Request"),
            ("Transfer-Encoding: chunked", "400 Bad Request"),
            ("Content-Length: 2097153", "413 Payload Too Large"),
        ] {
            let req = format!(
                "POST /mcp HTTP/1.1\r\nHost: localhost:{MCP_PORT}\r\n{headers}\r\n\r\n{{}}"
            );
            assert_eq!(read_http_request(req.as_bytes()).await, Err(status));
        }
        let req = format!(
            "GET /health HTTP/1.1\r\nX: {}",
            "x".repeat(MAX_HEADER_BYTES as usize)
        );
        assert_eq!(
            read_http_request(req.as_bytes()).await,
            Err("431 Request Header Fields Too Large")
        );
    }

    #[tokio::test]
    async fn shutdown_releases_the_pool_and_cancels_idle_clients() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let addr = listener.local_addr().unwrap();
        let pool = SqlitePool::connect("sqlite::memory:").await.unwrap();
        let (tx, rx) = oneshot::channel();
        let server = tokio::spawn(serve(listener, pool.clone(), rx));
        let mut idle = TcpStream::connect(addr).await.unwrap();
        let mut active = TcpStream::connect(addr).await.unwrap();
        let health = format!("GET /health HTTP/1.1\r\nHost: localhost:{MCP_PORT}\r\n\r\n");
        active.write_all(health.as_bytes()).await.unwrap();
        let mut response = String::new();
        timeout(Duration::from_secs(3), active.read_to_string(&mut response))
            .await
            .unwrap()
            .unwrap();
        assert!(response.starts_with("HTTP/1.1 200 OK"));
        assert!(!response.contains("Access-Control-Allow-Origin"));
        tx.send(()).unwrap();
        timeout(Duration::from_secs(3), server)
            .await
            .unwrap()
            .unwrap();
        assert!(pool.is_closed());
        let closed = timeout(Duration::from_secs(3), idle.read(&mut [0]))
            .await
            .unwrap();
        assert!(matches!(closed, Ok(0) | Err(_)));
    }

    #[tokio::test]
    async fn concurrent_creates_return_distinct_entities_in_rpc_list() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::raw_sql(include_str!("../../migrations/001_init.sql"))
            .execute(&pool)
            .await
            .unwrap();
        sqlx::query(
            "INSERT INTO books (id, title, created_at, updated_at, device_id)
             VALUES ('b', '测试', 1, 1, 'test')",
        )
        .execute(&pool)
        .await
        .unwrap();
        let args = json!({"bookId": "b", "kind": "character", "name": "小墨"});
        let (a, b) = tokio::join!(
            handle_mcp_tool_call(&pool, "create_entity", &args),
            handle_mcp_tool_call(&pool, "create_entity", &args)
        );
        assert_ne!(a.unwrap()["created"]["id"], b.unwrap()["created"]["id"]);
        let request = json!({
            "id": 7, "method": "tools/call",
            "params": { "name": "list_entities", "arguments": { "bookId": "b" } }
        });
        let rpc = process_jsonrpc(&pool, request).await.unwrap();
        assert_eq!(rpc["id"], 7);
        let text = rpc["result"]["content"][0]["text"].as_str().unwrap();
        let list: Value = serde_json::from_str(text).unwrap();
        let entities = list["entities"].as_array().unwrap();
        assert_eq!(entities.len(), 2);
        assert_eq!(entities[0]["tags"], json!(["MCP"]));
    }
}
