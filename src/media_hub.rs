use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ExternalMediaSource {
    pub source_id: String,
    pub kind: String, // "app"
    pub title: String,
    pub artist: String,
    pub artwork: String,
    pub site_name: String,
    pub site_icon: String,
    pub playing: bool,
    pub active: bool,
    pub volume: f64,
    pub muted: bool,
    pub window_hidden: bool,
    pub cb_port: u16,
    pub cb_token: String,
    pub updated_epoch_ms: u64,
}

pub fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn prune_stale_sources(map: &mut HashMap<String, ExternalMediaSource>, max_age_ms: u64) -> bool {
    let now = now_epoch_ms();
    let before = map.len();
    map.retain(|_, src| src.active && now.saturating_sub(src.updated_epoch_ms) <= max_age_ms);
    map.len() != before
}

/// Hosts that represent live music/radio/podcast streaming services.
pub fn is_music_host(url: &str) -> bool {
    let u = url.to_ascii_lowercase();
    u.contains("music.youtube.com")
        || u.contains("open.spotify.com")
        || u.contains("deezer.com")
        || u.contains("soundcloud.com")
        || u.contains("music.apple.com")
        || u.contains("tidal.com")
        || u.contains("bandcamp.com")
        || u.contains("radioline.co")
        || u.contains("tunein.com")
        || u.contains("podcasts.google.com")
}

/// Hosts that represent live voice/video calls or meetings (never auto-sleep!).
pub fn is_call_host(url: &str) -> bool {
    let u = url.to_ascii_lowercase();
    u.contains("meet.google.com")
        || u.contains("teams.microsoft.com")
        || u.contains("teams.live.com")
        || u.contains("zoom.us")
        || u.contains("discord.com/channels")
        || u.contains("discord.com/app")
        || u.contains("app.slack.com")
        || u.contains("web.whatsapp.com")
        || u.contains("web.telegram.org")
}

/// Read `<port>:<token>` from a lock file and send an authenticated JSON line.
/// Returns true iff the peer acknowledged `OK`.
pub fn send_to_lock(lock_path: &Path, mut payload: Value) -> bool {
    let Ok(raw) = std::fs::read_to_string(lock_path) else {
        return false;
    };
    let Some((port_str, token)) = raw.trim().split_once(':') else {
        return false;
    };
    let Ok(port) = port_str.parse::<u16>() else {
        return false;
    };
    if let Some(obj) = payload.as_object_mut() {
        obj.insert("token".into(), Value::String(token.to_string()));
    }
    send_to_port(port, &payload)
}

pub fn send_to_port(port: u16, payload: &Value) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(180)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(250)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(250)));
    let line = payload.to_string();
    if writeln!(stream, "{line}").is_err() {
        return false;
    }
    let mut ack = String::new();
    let mut reader = BufReader::new(stream);
    reader.read_line(&mut ack).is_ok() && ack.trim() == "OK"
}

pub fn send_external_command(port: u16, token: &str, action: &str, volume: Option<f64>) -> bool {
    if port == 0 || token.is_empty() {
        return false;
    }
    let payload = serde_json::json!({
        "token": token,
        "action": action,
        "volume": volume,
    });
    send_to_port(port, &payload)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_music_and_call_hosts() {
        assert!(is_music_host("https://music.youtube.com/watch?v=123"));
        assert!(is_music_host("https://open.spotify.com/playlist/abc"));
        assert!(is_music_host("https://www.deezer.com/fr/"));
        assert!(!is_music_host("https://example.com/article"));

        assert!(is_call_host("https://meet.google.com/abc-defg-hij"));
        assert!(is_call_host("https://discord.com/channels/@me/123"));
        assert!(!is_call_host("https://github.com/urnova/stryx"));
    }

    #[test]
    fn prunes_stale_and_inactive_sources() {
        let now = now_epoch_ms();
        let mut map = HashMap::new();
        map.insert(
            "fresh".into(),
            ExternalMediaSource {
                source_id: "fresh".into(),
                kind: "app".into(),
                title: "A".into(),
                artist: "".into(),
                artwork: "".into(),
                site_name: "YT Music".into(),
                site_icon: "".into(),
                playing: true,
                active: true,
                volume: 1.0,
                muted: false,
                window_hidden: true,
                cb_port: 1,
                cb_token: "t".into(),
                updated_epoch_ms: now,
            },
        );
        map.insert(
            "stale".into(),
            ExternalMediaSource {
                source_id: "stale".into(),
                kind: "app".into(),
                title: "B".into(),
                artist: "".into(),
                artwork: "".into(),
                site_name: "Spotify".into(),
                site_icon: "".into(),
                playing: true,
                active: true,
                volume: 1.0,
                muted: false,
                window_hidden: true,
                cb_port: 2,
                cb_token: "t".into(),
                updated_epoch_ms: now.saturating_sub(20_000),
            },
        );
        assert!(prune_stale_sources(&mut map, 9_000));
        assert!(map.contains_key("fresh"));
        assert!(!map.contains_key("stale"));
    }
}

