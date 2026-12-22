use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use std::borrow::Cow;

type HmacSha256 = Hmac<Sha256>;

pub const PROTOCOL_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredPeer {
    pub device_id: String,
    pub device_name: String,
    pub host: String,
    pub port: u16,
    pub protocol_version: u32,
    pub fingerprint: String,
    pub paired: bool,
    pub last_seen_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairedPeerRecord {
    pub device_id: String,
    pub device_name: String,
    pub shared_secret: String,
    pub paired_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeltaPayload {
    pub sender_device_id: String,
    pub sender_device_name: String,
    pub sent_at: u64,
    pub workspace_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum SyncWireMessage<'a> {
    DiscoverHello {
        device_id: String,
        device_name: String,
        ws_port: u16,
        protocol_version: u32,
        fingerprint: String,
    },
    DiscoverHelloAck {
        device_id: String,
        device_name: String,
        ws_port: u16,
        protocol_version: u32,
        fingerprint: String,
    },
    PairVerify {
        device_id: String,
        device_name: String,
        pin: String,
        #[serde(default)]
        reply_port: Option<u16>,
    },
    PairResult {
        accepted: bool,
        device_id: String,
        device_name: String,
        shared_secret: Option<String>,
        reason: Option<String>,
    },
    DeltaPush {
        // 发送时所有设备借用同一份书架，接收时反序列化为独立数据。
        payload: Cow<'a, DeltaPayload>,
        signature: String,
    },
    DeltaAck {
        accepted: bool,
        received_at: u64,
        reason: Option<String>,
    },
}

pub fn compute_hmac_hex(secret: &str, body: &str) -> String {
    let mut mac =
        HmacSha256::new_from_slice(secret.as_bytes()).expect("HMAC accepts keys of any size");
    mac.update(body.as_bytes());
    hex::encode(mac.finalize().into_bytes())
}

pub fn verify_hmac_hex(secret: &str, body: &str, expected_hex: &str) -> bool {
    let mut signature = [0; 32];
    if hex::decode_to_slice(expected_hex, &mut signature).is_err() {
        return false;
    }
    let mut mac =
        HmacSha256::new_from_slice(secret.as_bytes()).expect("HMAC accepts keys of any size");
    mac.update(body.as_bytes());
    mac.verify_slice(&signature).is_ok()
}
