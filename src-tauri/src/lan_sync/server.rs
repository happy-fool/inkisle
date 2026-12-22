use crate::lan_sync::protocol::{
    compute_hmac_hex, verify_hmac_hex, DeltaPayload, DiscoveredPeer, PairedPeerRecord,
    SyncWireMessage, PROTOCOL_VERSION,
};
use crate::lan_sync::LanSyncRuntime;
use futures_util::{SinkExt, StreamExt};
use rand::Rng;
use std::borrow::Cow;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Semaphore;
use tokio::time::{sleep, timeout};
use tokio_tungstenite::{accept_async, client_async, tungstenite::Message};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const PROBE_TCP_TIMEOUT: Duration = Duration::from_millis(380);
const PROBE_WS_TIMEOUT: Duration = Duration::from_secs(2);
const TRANSFER_TIMEOUT: Duration = Duration::from_secs(30);
const MAX_CONNECTIONS: usize = 16;

pub(super) fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn generate_shared_secret() -> String {
    let mut rng = rand::thread_rng();
    let bytes: [u8; 24] = rng.gen();
    hex::encode(bytes)
}

pub const PREFERRED_WS_PORT: u16 = 41721;

pub async fn start_ws_server(runtime: Arc<LanSyncRuntime>) -> Result<u16, String> {
    let listener = match TcpListener::bind(("0.0.0.0", PREFERRED_WS_PORT)).await {
        Ok(l) => l,
        Err(_) => TcpListener::bind("0.0.0.0:0")
            .await
            .map_err(|e| format!("绑定本地同步端口失败: {e}"))?,
    };
    let port = listener
        .local_addr()
        .map_err(|e| format!("获取同步端口失败: {e}"))?
        .port();

    runtime.push_log(format!("本地局域网同步服务已监听端口 {port}"));

    tokio::spawn(async move {
        let slots = Arc::new(Semaphore::new(MAX_CONNECTIONS));
        loop {
            let Ok((stream, addr)) = listener.accept().await else {
                sleep(Duration::from_millis(200)).await;
                continue;
            };
            let Ok(permit) = slots.clone().try_acquire_owned() else {
                continue;
            };
            let conn_rt = Arc::clone(&runtime);
            tokio::spawn(async move {
                let _permit = permit;
                if let Err(err) = handle_incoming_connection(stream, addr, &conn_rt).await {
                    conn_rt.push_log(format!("来自 {addr} 的同步连接处理异常: {err}"));
                }
            });
        }
    });

    Ok(port)
}

async fn handle_incoming_connection(
    stream: TcpStream,
    peer_addr: SocketAddr,
    runtime: &LanSyncRuntime,
) -> Result<(), String> {
    let mut ws_stream = timeout(CONNECT_TIMEOUT, accept_async(stream))
        .await
        .map_err(|_| "WebSocket 握手超时")?
        .map_err(|e| format!("WebSocket 握手失败: {e}"))?;

    while let Some(msg_res) = timeout(TRANSFER_TIMEOUT, ws_stream.next())
        .await
        .map_err(|_| "同步连接空闲超时")?
    {
        let msg = msg_res.map_err(|e| format!("读取消息失败: {e}"))?;
        if msg.is_close() {
            let _ = ws_stream.flush().await;
            break;
        }
        let Message::Text(text) = msg else {
            continue;
        };

        let wire: SyncWireMessage =
            serde_json::from_str(&text).map_err(|e| format!("解析同步协议失败: {e}"))?;

        let response = match wire {
            SyncWireMessage::DiscoverHello {
                device_id,
                device_name,
                ws_port,
                protocol_version,
                fingerprint,
            } => {
                if !device_id.is_empty() && device_id != runtime.device_id && ws_port > 0 {
                    let host = match peer_addr.ip() {
                        IpAddr::V4(v4) => v4.to_string(),
                        IpAddr::V6(v6) => v6
                            .to_ipv4_mapped()
                            .map(|v4| v4.to_string())
                            .unwrap_or_else(|| v6.to_string()),
                    };
                    runtime.upsert_discovered_peer(DiscoveredPeer {
                        device_id,
                        device_name: if device_name.trim().is_empty() {
                            "InkIsle 设备".to_string()
                        } else {
                            device_name
                        },
                        host,
                        port: ws_port,
                        protocol_version: protocol_version.max(1),
                        fingerprint,
                        paired: false,
                        last_seen_at: now_millis(),
                    });
                }
                SyncWireMessage::DiscoverHelloAck {
                    device_id: runtime.device_id.clone(),
                    device_name: runtime.device_name.clone(),
                    ws_port: runtime.current_port(),
                    protocol_version: PROTOCOL_VERSION,
                    fingerprint: runtime.fingerprint.clone(),
                }
            }
            SyncWireMessage::PairVerify {
                device_id,
                device_name,
                pin,
                reply_port,
            } => {
                let current_pin = runtime.current_pin();
                if pin.trim() == current_pin {
                    let secret = generate_shared_secret();
                    runtime.save_paired_peer(PairedPeerRecord {
                        device_id: device_id.clone(),
                        device_name: device_name.clone(),
                        shared_secret: secret.clone(),
                        paired_at: now_millis(),
                    });
                    if let Some(rport) = reply_port.filter(|&p| p > 0) {
                        runtime.upsert_discovered_peer(DiscoveredPeer {
                            device_id: device_id.clone(),
                            device_name: device_name.clone(),
                            host: peer_addr.ip().to_string(),
                            port: rport,
                            protocol_version: PROTOCOL_VERSION,
                            fingerprint: "qr-direct".to_string(),
                            paired: true,
                            last_seen_at: now_millis(),
                        });
                    }
                    runtime.push_log(format!("已通过 PIN 配对信任设备：{device_name}"));
                    SyncWireMessage::PairResult {
                        accepted: true,
                        device_id: runtime.device_id.clone(),
                        device_name: runtime.device_name.clone(),
                        shared_secret: Some(secret),
                        reason: None,
                    }
                } else {
                    runtime.push_log(format!("设备 {device_name} 的 PIN 配对验证未通过"));
                    SyncWireMessage::PairResult {
                        accepted: false,
                        device_id: runtime.device_id.clone(),
                        device_name: runtime.device_name.clone(),
                        shared_secret: None,
                        reason: Some("6 位配对码不正确".to_string()),
                    }
                }
            }
            SyncWireMessage::DeltaPush { payload, signature } => {
                let result = receive_delta(runtime, payload.into_owned(), &signature);
                SyncWireMessage::DeltaAck {
                    accepted: result.is_ok(),
                    received_at: now_millis(),
                    reason: result.err(),
                }
            }
            _ => continue,
        };

        let encoded =
            serde_json::to_string(&response).map_err(|e| format!("序列化响应失败: {e}"))?;
        timeout(
            TRANSFER_TIMEOUT,
            ws_stream.send(Message::Text(encoded.into())),
        )
        .await
        .map_err(|_| "发送同步响应超时")?
        .map_err(|e| format!("发送同步响应失败: {e}"))?;
    }

    Ok(())
}

fn receive_delta(
    runtime: &LanSyncRuntime,
    payload: DeltaPayload,
    signature: &str,
) -> Result<(), String> {
    let secret = runtime
        .get_peer_secret(&payload.sender_device_id)
        .ok_or("设备尚未完成 PIN 信任配对")?;
    if !verify_hmac_hex(&secret, &payload.workspace_json, signature) {
        return Err("HMAC 签名校验失败".into());
    }
    let log = format!("已接收来自「{}」的增量变更包", payload.sender_device_name);
    runtime.enqueue_incoming_delta(payload)?;
    runtime.push_log(log);
    Ok(())
}

// 配对与同步均为一次请求一次响应。收到 Close 或连接结束都不能当作对端确认。
async fn exchange(
    host: &str,
    port: u16,
    request: SyncWireMessage<'_>,
) -> Result<SyncWireMessage<'static>, String> {
    let url = format!("ws://{host}:{port}");
    let tcp = if let Ok(ip) = host.parse::<IpAddr>() {
        timeout(CONNECT_TIMEOUT, TcpStream::connect((ip, port)))
            .await
            .map_err(|_| {
                format!("连接 {url} 超时（请确认同局域网、防火墙已放行且两端已打开 InkIsle）")
            })?
            .map_err(|e| format!("无法连接到局域网设备 {url}: {e}"))?
    } else {
        timeout(CONNECT_TIMEOUT, TcpStream::connect((host, port)))
            .await
            .map_err(|_| {
                format!("连接 {url} 超时（请确认同局域网、防火墙已放行且两端已打开 InkIsle）")
            })?
            .map_err(|e| format!("无法连接到局域网设备 {url}: {e}"))?
    };
    let (mut ws, _) = timeout(CONNECT_TIMEOUT, client_async(&url, tcp))
        .await
        .map_err(|_| format!("WebSocket 握手 {url} 超时"))?
        .map_err(|e| format!("WebSocket 握手 {url} 失败: {e}"))?;
    let encoded =
        serde_json::to_string(&request).map_err(|e| format!("序列化同步请求失败: {e}"))?;
    timeout(TRANSFER_TIMEOUT, async {
        ws.send(Message::Text(encoded.into()))
            .await
            .map_err(|e| format!("发送同步请求失败: {e}"))?;
        while let Some(msg) = ws.next().await {
            match msg.map_err(|e| format!("读取同步响应失败: {e}"))? {
                Message::Text(text) => {
                    let response = serde_json::from_str(&text)
                        .map_err(|e| format!("解析同步响应失败: {e}"))?;
                    let _ = ws.close(None).await;
                    return Ok(response);
                }
                Message::Close(_) => break,
                _ => continue,
            }
        }
        Err("对端连接提前关闭，未收到确认".to_string())
    })
    .await
    .map_err(|_| "同步传输超时，未收到确认")?
}

/// 主动向局域网单个 IP 的 InkIsle TCP 端口发起快速握手探测（仿 LocalSend 网段扫描，绕过一切组播/广播拦截）。
pub async fn probe_peer_hello_tcp(
    runtime: &LanSyncRuntime,
    ip: Ipv4Addr,
    port: u16,
) -> Option<DiscoveredPeer> {
    let tcp = timeout(PROBE_TCP_TIMEOUT, TcpStream::connect((ip, port)))
        .await
        .ok()?
        .ok()?;
    let url = format!("ws://{ip}:{port}");
    let (mut ws, _) = timeout(PROBE_WS_TIMEOUT, client_async(&url, tcp))
        .await
        .ok()?
        .ok()?;

    let hello = SyncWireMessage::DiscoverHello {
        device_id: runtime.device_id.clone(),
        device_name: runtime.device_name.clone(),
        ws_port: runtime.current_port(),
        protocol_version: PROTOCOL_VERSION,
        fingerprint: runtime.fingerprint.clone(),
    };
    let encoded = serde_json::to_string(&hello).ok()?;
    let reply = timeout(PROBE_WS_TIMEOUT, async {
        ws.send(Message::Text(encoded.into())).await.ok()?;
        while let Some(msg) = ws.next().await {
            match msg.ok()? {
                Message::Text(text) => {
                    let parsed = serde_json::from_str::<SyncWireMessage<'static>>(&text).ok()?;
                    let _ = ws.close(None).await;
                    return Some(parsed);
                }
                Message::Close(_) => break,
                _ => continue,
            }
        }
        None
    })
    .await
    .ok()??;

    match reply {
        SyncWireMessage::DiscoverHelloAck {
            device_id,
            device_name,
            ws_port,
            protocol_version,
            fingerprint,
        } if !device_id.is_empty() && device_id != runtime.device_id => Some(DiscoveredPeer {
            device_id,
            device_name: if device_name.trim().is_empty() {
                "InkIsle 设备".to_string()
            } else {
                device_name
            },
            host: ip.to_string(),
            port: if ws_port > 0 { ws_port } else { port },
            protocol_version: protocol_version.max(1),
            fingerprint,
            paired: false,
            last_seen_at: now_millis(),
        }),
        _ => None,
    }
}

pub async fn pair_with_peer_ws(
    runtime: Arc<LanSyncRuntime>,
    host: &str,
    port: u16,
    pin: &str,
) -> Result<PairedPeerRecord, String> {
    let pin = pin.trim();
    if pin.len() != 6 || !pin.bytes().all(|c| c.is_ascii_digit()) {
        return Err("请输入 6 位数字配对码".into());
    }
    let my_port = runtime.current_port();
    let req = SyncWireMessage::PairVerify {
        device_id: runtime.device_id.clone(),
        device_name: runtime.device_name.clone(),
        pin: pin.to_string(),
        reply_port: (my_port > 0).then_some(my_port),
    };
    let SyncWireMessage::PairResult {
        accepted,
        device_id,
        device_name,
        shared_secret,
        reason,
    } = exchange(host, port, req).await?
    else {
        return Err("未收到有效的配对结果".into());
    };
    if !accepted {
        return Err(reason.unwrap_or_else(|| "配对被对方拒绝".to_string()));
    }
    let record = PairedPeerRecord {
        device_id: device_id.clone(),
        device_name: device_name.clone(),
        shared_secret: shared_secret
            .filter(|s| !s.is_empty())
            .ok_or("对方未返回共享密钥")?,
        paired_at: now_millis(),
    };
    runtime.save_paired_peer(record.clone());
    runtime.upsert_discovered_peer(DiscoveredPeer {
        device_id,
        device_name,
        host: host.to_string(),
        port,
        protocol_version: PROTOCOL_VERSION,
        fingerprint: "qr-direct".to_string(),
        paired: true,
        last_seen_at: now_millis(),
    });
    runtime.push_log(format!("配对成功，已信任「{}」", record.device_name));
    Ok(record)
}

pub async fn push_delta_to_peer_ws(
    runtime: &LanSyncRuntime,
    peer: &DiscoveredPeer,
    payload: &DeltaPayload,
) -> Result<(), String> {
    let secret = runtime
        .get_peer_secret(&peer.device_id)
        .ok_or("目标设备尚未完成配对")?;
    let request = SyncWireMessage::DeltaPush {
        payload: Cow::Borrowed(payload),
        signature: compute_hmac_hex(&secret, &payload.workspace_json),
    };
    match exchange(&peer.host, peer.port, request).await? {
        SyncWireMessage::DeltaAck { accepted: true, .. } => Ok(()),
        SyncWireMessage::DeltaAck { reason, .. } => {
            Err(reason.unwrap_or_else(|| "对端拒绝了本次同步".to_string()))
        }
        _ => Err("未收到有效的同步确认".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lan_sync::{broadcast, MAX_PENDING_PACKETS};

    fn payload(sender: &LanSyncRuntime) -> DeltaPayload {
        DeltaPayload {
            sender_device_id: sender.device_id.clone(),
            sender_device_name: "本机".into(),
            sent_at: now_millis(),
            workspace_json: r#"{"schemaVersion":2,"books":[]}"#.into(),
        }
    }

    #[tokio::test]
    async fn loopback_pair_push_and_queue_backpressure() {
        let sender = Arc::new(LanSyncRuntime::new());
        let receiver = Arc::new(LanSyncRuntime::new());
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let host = addr.ip().to_string();
        let service = receiver.clone();
        let task = tokio::spawn(async move {
            for _ in 0..3 {
                let (stream, peer) = listener.accept().await.unwrap();
                handle_incoming_connection(stream, peer, &service)
                    .await
                    .unwrap();
            }
        });
        let paired = pair_with_peer_ws(sender.clone(), &host, addr.port(), &receiver.current_pin())
            .await
            .unwrap();
        let peer = sender.discovered_peers.lock().unwrap()[&paired.device_id].clone();
        assert!(peer.paired);
        let packet = payload(&sender);
        push_delta_to_peer_ws(&sender, &peer, &packet)
            .await
            .unwrap();
        let received = receiver.drain_incoming_deltas();
        assert_eq!(received.len(), 1);
        assert_eq!(received[0].workspace_json, packet.workspace_json);

        assert!(receive_delta(&receiver, packet.clone(), "bad signature").is_err());
        assert!(receiver.drain_incoming_deltas().is_empty());
        for _ in 0..MAX_PENDING_PACKETS {
            receiver.enqueue_incoming_delta(packet.clone()).unwrap();
        }
        let err = push_delta_to_peer_ws(&sender, &peer, &packet)
            .await
            .unwrap_err();
        assert!(err.contains("队列已满"));
        assert_eq!(receiver.drain_incoming_deltas().len(), MAX_PENDING_PACKETS);
        task.await.unwrap();

        sender.remove_discovered_peer(&peer.device_id, &host, 0);
        assert!(sender
            .discovered_peers
            .lock()
            .unwrap()
            .contains_key(&peer.device_id));
        sender.remove_discovered_peer(&peer.device_id, &host, addr.port());
        assert!(sender.discovered_peers.lock().unwrap().is_empty());
        assert!(sender.is_paired(&peer.device_id));
    }

    #[tokio::test]
    async fn parallel_broadcast_only_counts_explicit_acceptance() {
        let sender = LanSyncRuntime::new();
        let mut peers = Vec::new();
        let barrier = Arc::new(tokio::sync::Barrier::new(2));
        let mut tasks = Vec::new();
        for id in ["close", "ack"] {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let addr = listener.local_addr().unwrap();
            sender.save_paired_peer(PairedPeerRecord {
                device_id: id.into(),
                device_name: id.into(),
                shared_secret: id.into(),
                paired_at: 0,
            });
            peers.push(DiscoveredPeer {
                device_id: id.into(),
                device_name: id.into(),
                host: addr.ip().to_string(),
                port: addr.port(),
                protocol_version: PROTOCOL_VERSION,
                fingerprint: String::new(),
                paired: true,
                last_seen_at: 0,
            });
            let ready = barrier.clone();
            tasks.push(tokio::spawn(async move {
                let (stream, _) = listener.accept().await.unwrap();
                let mut ws = accept_async(stream).await.unwrap();
                let text = ws.next().await.unwrap().unwrap().into_text().unwrap();
                let req: serde_json::Value = serde_json::from_str(&text).unwrap();
                assert_eq!(req["type"], "deltaPush");
                assert_eq!(
                    req["signature"],
                    compute_hmac_hex(id, req["payload"]["workspaceJson"].as_str().unwrap())
                );
                // 两台设备都收到请求后才回复，串行广播会触发测试超时。
                ready.wait().await;
                if id == "close" {
                    ws.close(None).await.unwrap();
                } else {
                    let ack =
                        r#"{"type":"deltaAck","accepted":true,"received_at":1,"reason":null}"#;
                    ws.send(Message::Text(ack.into())).await.unwrap();
                    let _ = ws.next().await;
                }
            }));
        }
        let count = timeout(
            Duration::from_secs(5),
            broadcast(&sender, peers, &payload(&sender)),
        )
        .await
        .unwrap();
        assert_eq!(count, 1);
        for task in tasks {
            task.await.unwrap();
        }
    }

    #[tokio::test]
    async fn tcp_hello_probe_discovers_both_sides() {
        let scanner = Arc::new(LanSyncRuntime::new());
        let server_rt = Arc::new(LanSyncRuntime::new());
        let _ = scanner.port.set(41721);
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let _ = server_rt.port.set(addr.port());
        let service = server_rt.clone();
        let task = tokio::spawn(async move {
            let (stream, peer) = listener.accept().await.unwrap();
            handle_incoming_connection(stream, peer, &service)
                .await
                .unwrap();
        });

        let found = probe_peer_hello_tcp(&scanner, Ipv4Addr::LOCALHOST, addr.port())
            .await
            .expect("should discover peer over TCP Hello");
        assert_eq!(found.device_id, server_rt.device_id);
        assert_eq!(found.port, addr.port());
        task.await.unwrap();

        // 服务端同时也在单次握手中反发现了扫描方
        let server_peers = server_rt.discovered_peers.lock().unwrap();
        assert!(server_peers.contains_key(&scanner.device_id));
    }
}
