use crate::lan_sync::protocol::{DiscoveredPeer, PROTOCOL_VERSION};
use crate::lan_sync::server::{probe_peer_hello_tcp, PREFERRED_WS_PORT};
use crate::lan_sync::{enumerate_lan_ipv4_interfaces, is_rfc1918, LanSyncRuntime};
use futures_util::{stream, StreamExt};
use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};
use serde::{Deserialize, Serialize};
use socket2::{Domain, Protocol, SockAddr, Socket, Type};
use std::collections::{HashMap, HashSet};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, SocketAddrV4};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::net::UdpSocket;

pub const MDNS_SERVICE_TYPE: &str = "_inkisle._tcp.local.";
pub const UDP_DISCOVERY_PORT: u16 = 41720;
/// 仿 LocalSend 独立组播地址（非 5353 mDNS，规避路由器与 Android 对 mDNS 的特殊过滤）
pub const UDP_MULTICAST_ADDR: Ipv4Addr = Ipv4Addr::new(224, 0, 0, 168);
const UDP_BEACON_MAGIC: &str = "inkisle-lan-v1";
const SUBNET_SCAN_CONCURRENCY: usize = 64;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UdpDiscoveryBeacon {
    magic: String,
    kind: String, // "probe" | "announce"
    device_id: String,
    device_name: String,
    ws_port: u16,
    #[serde(default)]
    udp_port: u16,
    protocol_version: u32,
    fingerprint: String,
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn same_slash24(a: Ipv4Addr, b: Ipv4Addr) -> bool {
    let ao = a.octets();
    let bo = b.octets();
    ao[0] == bo[0] && ao[1] == bo[1] && ao[2] == bo[2]
}

fn same_slash16(a: Ipv4Addr, b: Ipv4Addr) -> bool {
    let ao = a.octets();
    let bo = b.octets();
    ao[0] == bo[0] && ao[1] == bo[1]
}

/// 从对端广播的多个 IPv4 中优先挑选与本机同网段（/24）的可达局域网地址，
/// 彻底避免多网卡主机（VMware/热点/VPN）随机选中虚拟网卡 IP。
pub fn pick_best_peer_ipv4(candidates: &[Ipv4Addr], local_ips: &[Ipv4Addr]) -> Option<Ipv4Addr> {
    let primary_local = local_ips.first().copied();

    candidates
        .iter()
        .copied()
        .filter(|ip| {
            !ip.is_loopback()
                && !ip.is_link_local()
                && !ip.is_unspecified()
                && !ip.is_multicast()
                && !ip.is_broadcast()
        })
        .min_by_key(|ip| {
            let [a, b, _, d] = ip.octets();
            let score = if primary_local.is_some_and(|loc| same_slash24(*ip, loc)) {
                0u8
            } else if local_ips.iter().any(|loc| same_slash24(*ip, *loc)) {
                1
            } else if primary_local.is_some_and(|loc| same_slash16(*ip, loc)) {
                2
            } else if a == 192 && b == 168 && d != 1 {
                3
            } else if is_rfc1918(*ip) && d != 1 {
                4
            } else if is_rfc1918(*ip) {
                5
            } else {
                6
            };
            (score, *ip)
        })
}

fn bind_udp_listener(port: u16) -> std::io::Result<std::net::UdpSocket> {
    let sock = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP))?;
    sock.set_reuse_address(true)?;
    sock.set_broadcast(true)?;
    sock.set_nonblocking(true)?;
    let addr = SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, port);
    sock.bind(&SockAddr::from(addr))?;

    // 在每张活动网卡上显式加入 224.0.0.168 组播组，防止 Clash TAP / EasyTier 抢占默认组播网卡
    let ifaces = enumerate_lan_ipv4_interfaces();
    let mut joined_any = false;
    for iface in &ifaces {
        if sock.join_multicast_v4(&UDP_MULTICAST_ADDR, &iface.ip).is_ok() {
            joined_any = true;
        }
    }
    if !joined_any {
        let _ = sock.join_multicast_v4(&UDP_MULTICAST_ADDR, &Ipv4Addr::UNSPECIFIED);
    }
    let _ = sock.set_multicast_loop_v4(false);

    Ok(sock.into())
}

fn send_probe_on_all_interfaces(payload: &[u8]) {
    let ifaces = enumerate_lan_ipv4_interfaces();
    for iface in ifaces {
        let Ok(raw_sock) = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP)) else {
            continue;
        };
        let _ = raw_sock.set_broadcast(true);
        let _ = raw_sock.set_multicast_if_v4(&iface.ip);
        let _ = raw_sock.set_multicast_ttl_v4(4);
        if raw_sock
            .bind(&SockAddr::from(SocketAddrV4::new(iface.ip, 0)))
            .is_err()
        {
            continue;
        }
        let sock: std::net::UdpSocket = raw_sock.into();
        // 1) LocalSend 同款定向网卡 UDP 组播（224.0.0.168:41720）
        let _ = sock.send_to(
            payload,
            SocketAddrV4::new(UDP_MULTICAST_ADDR, UDP_DISCOVERY_PORT),
        );
        // 2) 定向子网广播（如 192.168.3.255:41720）
        let _ = sock.send_to(payload, SocketAddrV4::new(iface.broadcast, UDP_DISCOVERY_PORT));
        // 3) 全网限制广播兜底（255.255.255.255:41720）
        let _ = sock.send_to(
            payload,
            SocketAddrV4::new(Ipv4Addr::BROADCAST, UDP_DISCOVERY_PORT),
        );
    }
}

fn extract_ipv4_string(addr: SocketAddr) -> String {
    match addr.ip() {
        IpAddr::V4(v4) => v4.to_string(),
        IpAddr::V6(v6) => v6
            .to_ipv4_mapped()
            .map(|v4| v4.to_string())
            .unwrap_or_else(|| v6.to_string()),
    }
}

/// 仿 LocalSend 主动扫描本机物理局域网 /24 网段的 TCP 41721 端口：
/// 即使路由器屏蔽所有 mDNS / UDP 广播 / UDP 组播，或 PC 开启了 Clash TAP 虚拟网卡，
/// 只要两端能互通 TCP（同局域网），约 1.5 秒即可完成双向发现！
pub async fn scan_lan_subnets(runtime: Arc<LanSyncRuntime>, ws_port: u16) -> usize {
    let ifaces = enumerate_lan_ipv4_interfaces();
    let own_ips: HashSet<Ipv4Addr> = ifaces.iter().map(|i| i.ip).collect();

    // 优先扫描非虚拟的物理 LAN /24 网段（最多 2 个，避免扫描 VPN / 虚拟网卡拖慢）
    let mut prefixes: Vec<[u8; 3]> = Vec::new();
    for iface in ifaces.iter().filter(|i| !i.is_virtual && is_rfc1918(i.ip)) {
        let [a, b, c, _] = iface.ip.octets();
        let p = [a, b, c];
        if !prefixes.contains(&p) {
            prefixes.push(p);
        }
        if prefixes.len() >= 2 {
            break;
        }
    }
    if prefixes.is_empty() {
        if let Some(first) = ifaces.iter().find(|i| is_rfc1918(i.ip)) {
            let [a, b, c, _] = first.ip.octets();
            prefixes.push([a, b, c]);
        }
    }
    if prefixes.is_empty() {
        return 0;
    }

    let mut ports = vec![PREFERRED_WS_PORT];
    if ws_port > 0 && ws_port != PREFERRED_WS_PORT {
        ports.push(ws_port);
    }

    let mut targets: Vec<(Ipv4Addr, u16)> = Vec::new();
    let mut subnet_labels: Vec<String> = Vec::new();
    for [a, b, c] in prefixes {
        subnet_labels.push(format!("{a}.{b}.{c}.0/24"));
        for host in 1u8..=254u8 {
            let ip = Ipv4Addr::new(a, b, c, host);
            if own_ips.contains(&ip) {
                continue;
            }
            for &p in &ports {
                targets.push((ip, p));
            }
        }
    }

    runtime.push_log(format!(
        "正在主动扫描局域网段 {} (TCP :{})…",
        subnet_labels.join(", "),
        PREFERRED_WS_PORT
    ));

    let rt_ref = &runtime;
    let found_peers: Vec<DiscoveredPeer> = stream::iter(targets)
        .map(|(ip, port)| async move { probe_peer_hello_tcp(rt_ref, ip, port).await })
        .buffer_unordered(SUBNET_SCAN_CONCURRENCY)
        .filter_map(|opt| async move { opt })
        .collect()
        .await;

    let count = found_peers.len();
    for peer in found_peers {
        runtime.upsert_discovered_peer(peer);
    }
    runtime.push_log(if count > 0 {
        format!("局域网段主动扫描完成，共响应 {count} 台 InkIsle 设备")
    } else {
        format!(
            "局域网段 {} 扫描完成，暂未检测到在线 InkIsle 设备（请确认对端已打开 InkIsle）",
            subnet_labels.join(", ")
        )
    });
    count
}

/// 启动多网卡 UDP 组播 + 广播发现通道（224.0.0.168:41720 + 定向广播），绕过路由器/Android 屏蔽 mDNS 的问题。
pub async fn start_udp_beacon_service(
    runtime: Arc<LanSyncRuntime>,
    ws_port: u16,
) -> Result<u16, String> {
    let std_socket = bind_udp_listener(UDP_DISCOVERY_PORT)
        .or_else(|_| bind_udp_listener(0))
        .map_err(|e| format!("绑定 UDP 局域网发现端口失败: {e}"))?;
    let listen_udp_port = std_socket
        .local_addr()
        .map_err(|e| format!("读取 UDP 发现端口失败: {e}"))?
        .port();
    let socket = Arc::new(
        UdpSocket::from_std(std_socket).map_err(|e| format!("初始化异步 UDP 通道失败: {e}"))?,
    );

    // 接收端：监听局域网 probe / announce 信标，使用实际来源 IP 直接登记设备并立即单播回包
    let recv_socket = Arc::clone(&socket);
    let recv_rt = Arc::clone(&runtime);
    tokio::spawn(async move {
        let mut buf = [0u8; 2048];
        loop {
            let Ok((len, src_addr)) = recv_socket.recv_from(&mut buf).await else {
                tokio::time::sleep(Duration::from_millis(120)).await;
                continue;
            };
            let Ok(beacon) = serde_json::from_slice::<UdpDiscoveryBeacon>(&buf[..len]) else {
                continue;
            };
            if beacon.magic != UDP_BEACON_MAGIC
                || beacon.ws_port == 0
                || beacon.device_id.is_empty()
                || beacon.device_id == recv_rt.device_id
            {
                continue;
            }

            let host = extract_ipv4_string(src_addr);
            recv_rt.upsert_discovered_peer(DiscoveredPeer {
                device_id: beacon.device_id,
                device_name: if beacon.device_name.trim().is_empty() {
                    "InkIsle 设备".to_string()
                } else {
                    beacon.device_name
                },
                host,
                port: beacon.ws_port,
                protocol_version: beacon.protocol_version.max(1),
                fingerprint: beacon.fingerprint,
                paired: false,
                last_seen_at: now_millis(),
            });

            if beacon.kind == "probe" {
                let reply = UdpDiscoveryBeacon {
                    magic: UDP_BEACON_MAGIC.to_string(),
                    kind: "announce".to_string(),
                    device_id: recv_rt.device_id.clone(),
                    device_name: recv_rt.device_name.clone(),
                    ws_port,
                    udp_port: listen_udp_port,
                    protocol_version: PROTOCOL_VERSION,
                    fingerprint: recv_rt.fingerprint.clone(),
                };
                if let Ok(bytes) = serde_json::to_vec(&reply) {
                    let _ = recv_socket.send_to(&bytes, src_addr).await;
                    let target_port = if beacon.udp_port > 0 {
                        beacon.udp_port
                    } else {
                        UDP_DISCOVERY_PORT
                    };
                    if src_addr.port() != target_port {
                        let _ = recv_socket
                            .send_to(&bytes, SocketAddr::new(src_addr.ip(), target_port))
                            .await;
                    }
                }
            }
        }
    });

    // 发送端：启动即广播/组播 + 每 3 秒定期探测 + 响应前端「重新扫描」立即突发探测
    let send_socket = Arc::clone(&socket);
    let send_rt = Arc::clone(&runtime);
    tokio::spawn(async move {
        let probe = UdpDiscoveryBeacon {
            magic: UDP_BEACON_MAGIC.to_string(),
            kind: "probe".to_string(),
            device_id: send_rt.device_id.clone(),
            device_name: send_rt.device_name.clone(),
            ws_port,
            udp_port: listen_udp_port,
            protocol_version: PROTOCOL_VERSION,
            fingerprint: send_rt.fingerprint.clone(),
        };
        let Ok(probe_bytes) = serde_json::to_vec(&probe) else {
            return;
        };

        let fire_probe = |sock: Arc<UdpSocket>, data: Vec<u8>| async move {
            let data_blocking = data.clone();
            let _ = tokio::task::spawn_blocking(move || {
                send_probe_on_all_interfaces(&data_blocking);
            })
            .await;
            let _ = sock
                .send_to(&data, SocketAddrV4::new(UDP_MULTICAST_ADDR, UDP_DISCOVERY_PORT))
                .await;
            let _ = sock
                .send_to(&data, SocketAddrV4::new(Ipv4Addr::BROADCAST, UDP_DISCOVERY_PORT))
                .await;
        };

        fire_probe(Arc::clone(&send_socket), probe_bytes.clone()).await;
        tokio::time::sleep(Duration::from_millis(600)).await;
        fire_probe(Arc::clone(&send_socket), probe_bytes.clone()).await;

        loop {
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_secs(3)) => {
                    fire_probe(Arc::clone(&send_socket), probe_bytes.clone()).await;
                }
                _ = send_rt.rescan_notify.notified() => {
                    fire_probe(Arc::clone(&send_socket), probe_bytes.clone()).await;
                    tokio::time::sleep(Duration::from_millis(120)).await;
                    fire_probe(Arc::clone(&send_socket), probe_bytes.clone()).await;
                }
            }
        }
    });

    Ok(listen_udp_port)
}

pub fn start_mdns_service(
    runtime: Arc<LanSyncRuntime>,
    port: u16,
) -> Result<ServiceDaemon, String> {
    let mdns = ServiceDaemon::new().map_err(|e| format!("初始化 mDNS 服务失败: {e}"))?;

    let mut properties = HashMap::new();
    properties.insert("device_id".to_string(), runtime.device_id.clone());
    properties.insert("device_name".to_string(), runtime.device_name.clone());
    properties.insert("protocol_version".to_string(), PROTOCOL_VERSION.to_string());
    properties.insert("port".to_string(), port.to_string());
    properties.insert("fingerprint".to_string(), runtime.fingerprint.clone());

    let host_name = format!("{}.local.", runtime.device_id);
    let instance_name = format!(
        "InkIsle-{}",
        &runtime.device_id[..runtime.device_id.len().min(8)]
    );

    let service_info = ServiceInfo::new(
        MDNS_SERVICE_TYPE,
        &instance_name,
        &host_name,
        "",
        port,
        Some(properties),
    )
    .map_err(|e| format!("构建 mDNS 广播信息失败: {e}"))?
    .enable_addr_auto();

    mdns.register(service_info)
        .map_err(|e| format!("注册 mDNS 广播失败: {e}"))?;

    let receiver = mdns
        .browse(MDNS_SERVICE_TYPE)
        .map_err(|e| format!("启动 mDNS 扫描失败: {e}"))?;

    let runtime_bg = Arc::clone(&runtime);
    std::thread::spawn(move || {
        let mut services = HashMap::new();
        while let Ok(event) = receiver.recv() {
            match event {
                ServiceEvent::ServiceResolved(info) => {
                    let props = info.get_properties();
                    let Some(peer_id) = props.get_property_val_str("device_id") else {
                        continue;
                    };
                    if peer_id == runtime_bg.device_id {
                        continue;
                    }

                    let peer_name = props
                        .get_property_val_str("device_name")
                        .unwrap_or("InkIsle 设备")
                        .to_string();
                    let proto_ver = props
                        .get_property_val_str("protocol_version")
                        .and_then(|v| v.parse::<u32>().ok())
                        .unwrap_or(1);
                    let fingerprint = props
                        .get_property_val_str("fingerprint")
                        .unwrap_or("")
                        .to_string();

                    let local_ips: Vec<Ipv4Addr> = enumerate_lan_ipv4_interfaces()
                        .into_iter()
                        .map(|iface| iface.ip)
                        .collect();
                    let peer_candidates: Vec<Ipv4Addr> =
                        info.get_addresses_v4().into_iter().copied().collect();

                    let host = pick_best_peer_ipv4(&peer_candidates, &local_ips)
                        .map(|ip| ip.to_string())
                        .unwrap_or_else(|| info.get_hostname().trim_end_matches('.').to_string());

                    services.insert(
                        info.get_fullname().to_owned(),
                        (peer_id.to_owned(), host.clone(), info.get_port()),
                    );
                    let peer = DiscoveredPeer {
                        device_id: peer_id.to_string(),
                        device_name: peer_name,
                        host,
                        port: info.get_port(),
                        protocol_version: proto_ver,
                        fingerprint,
                        paired: false,
                        last_seen_at: now_millis(),
                    };

                    runtime_bg.upsert_discovered_peer(peer);
                }
                ServiceEvent::ServiceRemoved(_, fullname) => {
                    if let Some((id, host, port)) = services.remove(&fullname) {
                        runtime_bg.remove_discovered_peer(&id, &host, port);
                    }
                }
                _ => {}
            }
        }
    });

    Ok(mdns)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pick_best_peer_ipv4_prefers_same_subnet_over_virtual_nics() {
        let candidates = vec![
            Ipv4Addr::new(192, 168, 31, 1),   // VMnet8
            Ipv4Addr::new(192, 168, 142, 1),  // VMnet1
            Ipv4Addr::new(192, 168, 137, 1),  // Windows Hotspot
            Ipv4Addr::new(10, 10, 98, 15),    // EasyTier VPN
            Ipv4Addr::new(192, 168, 3, 6),    // Real Ethernet LAN
        ];
        let phone_local = vec![Ipv4Addr::new(192, 168, 3, 42)];
        assert_eq!(
            pick_best_peer_ipv4(&candidates, &phone_local),
            Some(Ipv4Addr::new(192, 168, 3, 6))
        );

        let hotspot_phone = vec![Ipv4Addr::new(192, 168, 137, 88)];
        assert_eq!(
            pick_best_peer_ipv4(&candidates, &hotspot_phone),
            Some(Ipv4Addr::new(192, 168, 137, 1))
        );

        assert_eq!(
            pick_best_peer_ipv4(&candidates, &[]),
            Some(Ipv4Addr::new(192, 168, 3, 6))
        );
    }

    #[test]
    fn udp_beacon_roundtrip_serialization() {
        let beacon = UdpDiscoveryBeacon {
            magic: UDP_BEACON_MAGIC.to_string(),
            kind: "probe".to_string(),
            device_id: "dev_abc123".to_string(),
            device_name: "Desktop-PC".to_string(),
            ws_port: 41721,
            udp_port: UDP_DISCOVERY_PORT,
            protocol_version: PROTOCOL_VERSION,
            fingerprint: "fp01".to_string(),
        };
        let encoded = serde_json::to_vec(&beacon).unwrap();
        let decoded: UdpDiscoveryBeacon = serde_json::from_slice(&encoded).unwrap();
        assert_eq!(decoded.magic, UDP_BEACON_MAGIC);
        assert_eq!(decoded.kind, "probe");
        assert_eq!(decoded.ws_port, 41721);
        assert_eq!(decoded.udp_port, UDP_DISCOVERY_PORT);
    }
}
