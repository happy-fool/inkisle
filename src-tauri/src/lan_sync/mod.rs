pub mod discovery;
pub mod protocol;
pub mod server;

use crate::lan_sync::protocol::{DeltaPayload, DiscoveredPeer, PairedPeerRecord};
use futures_util::{stream, StreamExt};
use rand::Rng;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::net::{IpAddr, Ipv4Addr, UdpSocket};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::State;
use tokio::sync::{Notify, OnceCell};

const MAX_PENDING_PACKETS: usize = 32;
const MAX_PENDING_BYTES: usize = 64 * 1024 * 1024;
const MAX_PARALLEL_PUSHES: usize = 3;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanSyncStatusSnapshot {
    pub active: bool,
    pub device_id: String,
    pub device_name: String,
    pub local_ip: String,
    pub local_ips: Vec<String>,
    pub port: u16,
    pub pairing_pin: String,
    pub peers: Vec<DiscoveredPeer>,
    pub paired_count: usize,
    pub logs: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct LanInterfaceInfo {
    pub ip: Ipv4Addr,
    pub broadcast: Ipv4Addr,
    pub is_virtual: bool,
}

fn is_virtual_interface_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    const VIRTUAL_MARKERS: &[&str] = &[
        "vmware",
        "vmnet",
        "virtualbox",
        "vbox",
        "vethernet",
        "hyper-v",
        "wsl",
        "docker",
        "tailscale",
        "zerotier",
        "wireguard",
        "tun",
        "tap",
        "utun",
        "et_",
        "easytier",
        "radmin",
        "hamachi",
        "loopback",
        "local area connection*",
        "teredo",
        "isatap",
        "clash",
        "mihomo",
        "sing-box",
        "npcap",
        "virtual",
        "cfw",
        "rmnet",
        "ccmni",
        "pdp",
        "wwan",
        "epdg",
        "dummy",
        "clat",
        "radio",
    ];
    VIRTUAL_MARKERS.iter().any(|m| lower.contains(m)) || name.contains("本地连接*")
}

pub(crate) fn is_rfc1918(ip: Ipv4Addr) -> bool {
    let [a, b, _, _] = ip.octets();
    (a == 192 && b == 168) || a == 10 || (a == 172 && (16..=31).contains(&b))
}

fn interface_priority(info: &LanInterfaceInfo) -> u8 {
    let [a, b, _, d] = info.ip.octets();
    let is_dot_one = d == 1;
    let is_vpn_range =
        (a == 100 && (64..=127).contains(&b)) || (a == 198 && (b == 18 || b == 19));

    if !info.is_virtual && !is_vpn_range && a == 192 && b == 168 && !is_dot_one {
        0
    } else if !info.is_virtual && !is_vpn_range && is_rfc1918(info.ip) && !is_dot_one {
        1
    } else if !info.is_virtual && is_rfc1918(info.ip) {
        2
    } else if !info.is_virtual && !is_vpn_range {
        3
    } else if is_rfc1918(info.ip) && !is_dot_one {
        4
    } else if is_rfc1918(info.ip) {
        5
    } else {
        6
    }
}

fn detect_local_ipv4_fallback() -> Option<Ipv4Addr> {
    for probe in ["192.168.1.1:80", "10.0.0.1:80", "8.8.8.8:80"] {
        if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
            if sock.connect(probe).is_ok() {
                if let Ok(addr) = sock.local_addr() {
                    if let IpAddr::V4(ip) = addr.ip() {
                        if !ip.is_loopback() && !ip.is_link_local() && !ip.is_unspecified() {
                            return Some(ip);
                        }
                    }
                }
            }
        }
    }
    None
}

pub fn enumerate_lan_ipv4_interfaces() -> Vec<LanInterfaceInfo> {
    let mut list: Vec<LanInterfaceInfo> = Vec::new();

    // Android 端由 MainActivity 通过 ConnectivityManager(TRANSPORT_WIFI) 注入真实 Wi-Fi IPv4，
    // 绕过部分 Android 11+ SELinux 限制 getifaddrs 或蜂窝/VPN 网卡抢占默认路由的问题。
    if let Ok(env_ip_str) = std::env::var("INKISLE_WIFI_IP") {
        if let Ok(ip) = env_ip_str.trim().parse::<Ipv4Addr>() {
            if !ip.is_loopback() && !ip.is_link_local() && !ip.is_unspecified() {
                let [a, b, c, _] = ip.octets();
                list.push(LanInterfaceInfo {
                    ip,
                    broadcast: Ipv4Addr::new(a, b, c, 255),
                    is_virtual: false,
                });
            }
        }
    }

    if let Ok(ifaces) = if_addrs::get_if_addrs() {
        for iface in ifaces {
            let if_addrs::IfAddr::V4(v4) = iface.addr else {
                continue;
            };
            let ip = v4.ip;
            if ip.is_loopback()
                || ip.is_link_local()
                || ip.is_unspecified()
                || ip.is_multicast()
                || ip.is_broadcast()
            {
                continue;
            }
            let broadcast = v4.broadcast.unwrap_or_else(|| {
                let mask = u32::from(v4.netmask);
                if mask == 0 {
                    Ipv4Addr::BROADCAST
                } else {
                    Ipv4Addr::from(u32::from(ip) | !mask)
                }
            });
            let is_virtual = is_virtual_interface_name(&iface.name);
            list.push(LanInterfaceInfo {
                ip,
                broadcast,
                is_virtual,
            });
        }
    }

    list.sort_by_key(|info| (interface_priority(info), info.ip));
    let mut seen = HashSet::new();
    list.retain(|info| seen.insert(info.ip));

    if list.is_empty() {
        if let Some(ip) = detect_local_ipv4_fallback() {
            let [a, b, c, _] = ip.octets();
            list.push(LanInterfaceInfo {
                ip,
                broadcast: Ipv4Addr::new(a, b, c, 255),
                is_virtual: false,
            });
        }
    }

    list
}

fn detect_local_ipv4_candidates() -> Vec<String> {
    enumerate_lan_ipv4_interfaces()
        .into_iter()
        .map(|i| i.ip.to_string())
        .collect()
}

pub struct LanSyncRuntime {
    pub device_id: String,
    pub device_name: String,
    pub fingerprint: String,
    pub rescan_notify: Arc<Notify>,
    port: OnceCell<u16>,
    pairing_pin: Mutex<String>,
    discovered_peers: Mutex<HashMap<String, DiscoveredPeer>>,
    paired_peers: Mutex<HashMap<String, PairedPeerRecord>>,
    incoming_deltas: Mutex<Vec<DeltaPayload>>,
    logs: Mutex<Vec<String>>,
    mdns_daemon: Mutex<Option<mdns_sd::ServiceDaemon>>,
}

fn random_hex(len: usize) -> String {
    let mut rng = rand::thread_rng();
    let bytes: Vec<u8> = (0..len).map(|_| rng.gen()).collect();
    hex::encode(bytes)
}

fn generate_pin() -> String {
    let mut rng = rand::thread_rng();
    format!("{:06}", rng.gen_range(0..1_000_000u32))
}

impl LanSyncRuntime {
    pub fn new() -> Self {
        #[cfg(target_os = "android")]
        let default_label = "InkIsle-Android".to_string();
        #[cfg(not(target_os = "android"))]
        let default_label = "InkIsle-Desktop".to_string();

        let host_label = std::env::var("COMPUTERNAME")
            .or_else(|_| std::env::var("HOSTNAME"))
            .unwrap_or(default_label);
        let device_id = format!("dev_{}", random_hex(6));
        let fingerprint = random_hex(8);

        Self {
            device_id,
            device_name: host_label,
            fingerprint,
            rescan_notify: Arc::new(Notify::new()),
            port: OnceCell::new(),
            pairing_pin: Mutex::new(generate_pin()),
            discovered_peers: Mutex::new(HashMap::new()),
            paired_peers: Mutex::new(HashMap::new()),
            incoming_deltas: Mutex::new(Vec::new()),
            logs: Mutex::new(vec!["局域网同步引擎已初始化".to_string()]),
            mdns_daemon: Mutex::new(None),
        }
    }

    pub fn current_port(&self) -> u16 {
        self.port.get().copied().unwrap_or(0)
    }

    pub fn current_pin(&self) -> String {
        self.pairing_pin
            .lock()
            .map(|p| p.clone())
            .unwrap_or_else(|_| "000000".to_string())
    }

    pub fn rotate_pin(&self) -> String {
        let next = generate_pin();
        if let Ok(mut guard) = self.pairing_pin.lock() {
            *guard = next.clone();
        }
        self.push_log("已刷新 6 位局域网配对验证码".to_string());
        next
    }

    pub fn is_paired(&self, device_id: &str) -> bool {
        self.paired_peers
            .lock()
            .map(|m| m.contains_key(device_id))
            .unwrap_or(false)
    }

    pub fn get_peer_secret(&self, device_id: &str) -> Option<String> {
        self.paired_peers
            .lock()
            .ok()
            .and_then(|m| m.get(device_id).map(|r| r.shared_secret.clone()))
    }

    pub fn save_paired_peer(&self, record: PairedPeerRecord) {
        let target_id = record.device_id.clone();
        if let Ok(mut paired) = self.paired_peers.lock() {
            paired.insert(target_id.clone(), record);
        }
        if let Ok(mut discovered) = self.discovered_peers.lock() {
            if let Some(peer) = discovered.get_mut(&target_id) {
                peer.paired = true;
            }
        }
    }

    pub fn upsert_discovered_peer(&self, mut peer: DiscoveredPeer) {
        let log_msg = if let Ok(mut map) = self.discovered_peers.lock() {
            peer.paired = self.is_paired(&peer.device_id);
            let name = peer.device_name.clone();
            let host = peer.host.clone();
            let port = peer.port;
            match map.insert(peer.device_id.clone(), peer) {
                None => Some(format!("发现局域网设备：{name} ({host}:{port})")),
                Some(prev) if prev.host != host || prev.port != port => {
                    Some(format!("更新局域网设备地址：{name} ({host}:{port})"))
                }
                Some(_) => None,
            }
        } else {
            None
        };
        if let Some(msg) = log_msg {
            self.push_log(msg);
        }
    }

    fn remove_discovered_peer(&self, id: &str, host: &str, port: u16) {
        if let Ok(mut peers) = self.discovered_peers.lock() {
            if peers
                .get(id)
                .is_some_and(|p| p.host == host && p.port == port)
            {
                if let Some(peer) = peers.remove(id) {
                    self.push_log(format!("局域网设备已离线: {}", peer.device_name));
                }
            }
        }
    }

    pub fn enqueue_incoming_delta(&self, payload: DeltaPayload) -> Result<(), String> {
        let mut queue = self.incoming_deltas.lock().map_err(|_| "同步队列不可用")?;
        let size = |p: &DeltaPayload| {
            p.workspace_json.len() + p.sender_device_id.len() + p.sender_device_name.len()
        };
        if queue.len() >= MAX_PENDING_PACKETS
            || queue.iter().map(size).sum::<usize>() + size(&payload) > MAX_PENDING_BYTES
        {
            return Err("接收队列已满，请稍后重新同步".to_string());
        }
        queue.push(payload);
        Ok(())
    }

    pub fn drain_incoming_deltas(&self) -> Vec<DeltaPayload> {
        if let Ok(mut queue) = self.incoming_deltas.lock() {
            std::mem::take(&mut *queue)
        } else {
            Vec::new()
        }
    }

    pub fn push_log(&self, line: String) {
        if let Ok(mut logs) = self.logs.lock() {
            logs.insert(0, line);
            if logs.len() > 24 {
                logs.truncate(24);
            }
        }
    }

    pub fn snapshot(&self) -> LanSyncStatusSnapshot {
        let port = self.current_port();
        let pairing_pin = self.current_pin();
        let peers: Vec<_> = self
            .discovered_peers
            .lock()
            .map(|m| m.values().cloned().collect())
            .unwrap_or_default();
        // 前端据此决定保存后是否需要加载整座书架并广播。
        let paired_count = peers.iter().filter(|p| p.paired).count();
        let logs = self.logs.lock().map(|l| l.clone()).unwrap_or_default();
        let local_ips = detect_local_ipv4_candidates();
        let local_ip = local_ips
            .first()
            .cloned()
            .unwrap_or_else(|| "127.0.0.1".to_string());

        LanSyncStatusSnapshot {
            active: port != 0,
            device_id: self.device_id.clone(),
            device_name: self.device_name.clone(),
            local_ip,
            local_ips,
            port,
            pairing_pin,
            peers,
            paired_count,
            logs,
        }
    }

    pub async fn ensure_started(self: &Arc<Self>) -> Result<(), String> {
        // 应用 setup 与前端初始化都可能发起启动。失败可重试，成功只监听一个端口。
        self.port
            .get_or_try_init(|| async {
                let port = server::start_ws_server(Arc::clone(self)).await?;
                match discovery::start_udp_beacon_service(Arc::clone(self), port).await {
                    Ok(udp_port) => {
                        self.push_log(format!(
                            "已开启多网卡 UDP 组播(224.0.0.168) + 广播发现 (:{udp_port})"
                        ));
                    }
                    Err(err) => self.push_log(format!("UDP 发现通道启动提示：{err}")),
                }
                match discovery::start_mdns_service(Arc::clone(self), port) {
                    Ok(daemon) => {
                        if let Ok(mut guard) = self.mdns_daemon.lock() {
                            *guard = Some(daemon);
                        }
                        self.push_log(
                            "已开启 mDNS (_inkisle._tcp.local.) 自动发现广播".to_string(),
                        );
                    }
                    Err(err) => self.push_log(format!("mDNS 广播启动提示：{err}")),
                }
                // 启动后 1.2 秒后台执行一次 LocalSend 同款 TCP /24 网段主动扫描（绕过所有组播/广播拦截）
                let scan_rt = Arc::clone(self);
                tokio::spawn(async move {
                    tokio::time::sleep(Duration::from_millis(1200)).await;
                    let already_found = scan_rt
                        .discovered_peers
                        .lock()
                        .map(|m| !m.is_empty())
                        .unwrap_or(false);
                    if !already_found {
                        let _ = discovery::scan_lan_subnets(scan_rt, port).await;
                    }
                });
                Ok(port)
            })
            .await
            .map(|_| ())
    }
}

pub struct LanSyncManaged(pub Arc<LanSyncRuntime>);

#[tauri::command]
pub async fn lan_sync_start(
    state: State<'_, LanSyncManaged>,
) -> Result<LanSyncStatusSnapshot, String> {
    state.0.ensure_started().await?;
    Ok(state.0.snapshot())
}

#[tauri::command]
pub async fn lan_sync_status(
    state: State<'_, LanSyncManaged>,
) -> Result<LanSyncStatusSnapshot, String> {
    Ok(state.0.snapshot())
}

#[tauri::command]
pub async fn lan_sync_rescan(
    state: State<'_, LanSyncManaged>,
) -> Result<LanSyncStatusSnapshot, String> {
    state.0.ensure_started().await?;
    state.0.push_log(format!(
        "已触发全通道主动扫描（UDP 组播/广播 {} + mDNS + TCP /24 网段扫描）",
        discovery::UDP_DISCOVERY_PORT
    ));
    state.0.rescan_notify.notify_waiters();
    let ws_port = state.0.current_port();
    let _ = discovery::scan_lan_subnets(Arc::clone(&state.0), ws_port).await;
    Ok(state.0.snapshot())
}

#[tauri::command]
pub fn lan_sync_refresh_pin(state: State<'_, LanSyncManaged>) -> String {
    state.0.rotate_pin()
}

#[tauri::command]
pub async fn lan_sync_pair_peer(
    state: State<'_, LanSyncManaged>,
    device_id: String,
    pin: String,
) -> Result<LanSyncStatusSnapshot, String> {
    let target = state
        .0
        .discovered_peers
        .lock()
        .ok()
        .and_then(|m| m.get(&device_id).cloned())
        .ok_or_else(|| "未找到该局域网设备，请确认两台设备在同一 Wi-Fi 下".to_string())?;

    server::pair_with_peer_ws(Arc::clone(&state.0), &target.host, target.port, &pin).await?;
    Ok(state.0.snapshot())
}

#[tauri::command]
pub async fn lan_sync_pair_direct(
    state: State<'_, LanSyncManaged>,
    host: String,
    port: u16,
    pin: String,
) -> Result<LanSyncStatusSnapshot, String> {
    let trimmed_host = host.trim().to_string();
    if trimmed_host.is_empty() || port == 0 {
        return Err("无效的局域网设备地址或端口".to_string());
    }
    server::pair_with_peer_ws(Arc::clone(&state.0), &trimmed_host, port, &pin).await?;
    Ok(state.0.snapshot())
}

#[tauri::command]
pub async fn lan_sync_broadcast_delta(
    state: State<'_, LanSyncManaged>,
    workspace_json: String,
) -> Result<usize, String> {
    let peers: Vec<DiscoveredPeer> = state
        .0
        .discovered_peers
        .lock()
        .ok()
        .map(|m| m.values().filter(|p| p.paired).cloned().collect())
        .unwrap_or_default();

    let runtime = state.0.as_ref();
    let payload = DeltaPayload {
        sender_device_id: runtime.device_id.clone(),
        sender_device_name: runtime.device_name.clone(),
        sent_at: server::now_millis(),
        workspace_json,
    };
    let synced = broadcast(runtime, peers, &payload).await;

    if synced > 0 {
        state
            .0
            .push_log(format!("已向 {synced} 台已配对设备推送增量更新"));
    }
    Ok(synced)
}

async fn broadcast(
    runtime: &LanSyncRuntime,
    peers: Vec<DiscoveredPeer>,
    payload: &DeltaPayload,
) -> usize {
    let mut results = stream::iter(peers)
        .map(|peer| async move {
            match server::push_delta_to_peer_ws(runtime, &peer, payload).await {
                Ok(()) => 1,
                Err(err) => {
                    runtime.push_log(format!("推送至 {} 失败: {err}", peer.device_name));
                    0
                }
            }
        })
        .buffer_unordered(MAX_PARALLEL_PUSHES);
    let mut synced = 0;
    while let Some(count) = results.next().await {
        synced += count;
    }
    synced
}

#[tauri::command]
pub async fn lan_sync_drain_deltas(
    state: State<'_, LanSyncManaged>,
) -> Result<Vec<DeltaPayload>, String> {
    Ok(state.0.drain_incoming_deltas())
}
