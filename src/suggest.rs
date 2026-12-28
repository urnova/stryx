use crate::state::{Bookmark, HistoryEntry};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::time::Duration;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SuggestItem {
    /// "url" | "history" | "bookmark" | "search"
    pub kind: String,
    pub title: String,
    pub subtitle: String,
    pub value: String,
}

fn looks_like_url(q: &str) -> bool {
    let t = q.trim();
    if t.is_empty() || t.contains(' ') {
        return false;
    }
    if t.starts_with("http://") || t.starts_with("https://") || t.starts_with("stryx://") {
        return true;
    }
    if t.eq_ignore_ascii_case("localhost") || t.starts_with("localhost:") {
        return true;
    }
    if let Some((left, right)) = t.rsplit_once('.') {
        return !left.is_empty()
            && right.len() >= 2
            && right.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'/');
    }
    false
}

fn engine_label(engine: &str) -> &'static str {
    match engine {
        "duckduckgo" => "DuckDuckGo",
        "bing" => "Bing",
        "brave" => "Brave Search",
        "ecosia" => "Ecosia",
        "startpage" => "Startpage",
        _ => "Google",
    }
}

fn display_url_short(raw: &str) -> String {
    let stripped = raw
        .trim()
        .strip_prefix("https://")
        .or_else(|| raw.trim().strip_prefix("http://"))
        .unwrap_or(raw.trim());
    stripped.strip_prefix("www.").unwrap_or(stripped).to_string()
}

fn normalize_url_key(raw: &str) -> String {
    raw.trim().trim_end_matches('/').to_lowercase()
}

fn encode_query_component(q: &str) -> String {
    url::form_urlencoded::byte_serialize(q.as_bytes()).collect()
}

fn remote_endpoint(query: &str, engine: &str) -> String {
    let enc = encode_query_component(query);
    match engine {
        "duckduckgo" | "brave" | "ecosia" => format!("https://duckduckgo.com/ac/?q={enc}&type=list"),
        "bing" => format!("https://api.bing.com/osjson.aspx?query={enc}"),
        _ => format!("https://suggestqueries.google.com/complete/search?client=firefox&hl=fr&q={enc}"),
    }
}

fn match_score(query_lc: &str, title: &str, url: &str) -> Option<u8> {
    let t = title.to_lowercase();
    let u = display_url_short(url).to_lowercase();
    if u.starts_with(query_lc) || t.starts_with(query_lc) {
        Some(3)
    } else if t.contains(query_lc) {
        Some(2)
    } else if u.contains(query_lc) {
        Some(1)
    } else {
        None
    }
}

fn is_noisy_history_url(raw: &str) -> bool {
    let lc = raw.trim().to_lowercase();
    lc.is_empty()
        || lc.starts_with("stryx://")
        || lc.starts_with("chrome-extension://")
        || lc.starts_with("edge://")
        || lc.contains("stryx.localhost")
        || lc.contains("accounts.google.com/v3/signin")
        || lc.contains("accounts.google.com/servicelogin")
        || lc.contains("accounts.google.com/signin")
        || lc.contains("/search?")
        || lc.contains("duckduckgo.com/?q=")
        || lc.contains("bing.com/search")
}

/// Build fast local suggestions from history + bookmarks (deduped by URL & title, ranked by match quality).
pub fn local_suggestions(
    query: &str,
    history: &[HistoryEntry],
    bookmarks: &[Bookmark],
    engine: &str,
    max_total: usize,
) -> Vec<SuggestItem> {
    let q = query.trim();
    let mut out = Vec::new();
    let mut seen_urls: HashSet<String> = HashSet::new();
    let mut seen_titles: HashSet<String> = HashSet::new();

    if q.is_empty() {
        for entry in history {
            let u = entry.url.trim();
            if is_noisy_history_url(u) {
                continue;
            }
            let key = normalize_url_key(u);
            if !seen_urls.insert(key) {
                continue;
            }
            let title = if entry.title.trim().is_empty() {
                display_url_short(u)
            } else {
                entry.title.trim().to_string()
            };
            let tkey = title.to_lowercase();
            if !seen_titles.insert(tkey) {
                continue;
            }
            out.push(SuggestItem {
                kind: "history".into(),
                title,
                subtitle: display_url_short(u),
                value: u.to_string(),
            });
            if out.len() >= max_total {
                break;
            }
        }
        return out;
    }

    let qlc = q.to_lowercase();
    if looks_like_url(q) {
        let target = if q.contains("://") {
            q.to_string()
        } else {
            format!("https://{q}")
        };
        seen_urls.insert(normalize_url_key(&target));
        out.push(SuggestItem {
            kind: "url".into(),
            title: display_url_short(&target),
            subtitle: "Ouvrir l'adresse".into(),
            value: target,
        });
    } else {
        out.push(SuggestItem {
            kind: "search".into(),
            title: q.to_string(),
            subtitle: format!("Rechercher avec {}", engine_label(engine)),
            value: q.to_string(),
        });
    }

    let mut ranked: Vec<(u8, usize, SuggestItem)> = Vec::new();
    for (idx, bm) in bookmarks.iter().enumerate() {
        let u = bm.url.trim();
        if u.is_empty() || u.contains("stryx.localhost") {
            continue;
        }
        if let Some(score) = match_score(&qlc, &bm.title, u) {
            let key = normalize_url_key(u);
            if seen_urls.insert(key) {
                ranked.push((
                    score + 1, // Slight boost for bookmarks over raw history
                    idx,
                    SuggestItem {
                        kind: "bookmark".into(),
                        title: if bm.title.trim().is_empty() {
                            display_url_short(u)
                        } else {
                            bm.title.trim().to_string()
                        },
                        subtitle: display_url_short(u),
                        value: u.to_string(),
                    },
                ));
            }
        }
    }
    for (idx, entry) in history.iter().take(400).enumerate() {
        let u = entry.url.trim();
        if is_noisy_history_url(u) {
            continue;
        }
        if let Some(score) = match_score(&qlc, &entry.title, u) {
            let key = normalize_url_key(u);
            let title = if entry.title.trim().is_empty() {
                display_url_short(u)
            } else {
                entry.title.trim().to_string()
            };
            let tkey = title.to_lowercase();
            if seen_urls.insert(key) && seen_titles.insert(tkey) {
                ranked.push((
                    score,
                    bookmarks.len() + idx,
                    SuggestItem {
                        kind: "history".into(),
                        title,
                        subtitle: display_url_short(u),
                        value: u.to_string(),
                    },
                ));
            }
        }
    }
    ranked.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    for (_, _, item) in ranked.into_iter().take(max_total.saturating_sub(out.len())) {
        out.push(item);
    }
    out
}

/// Merge local items with remote OpenSearch autocomplete strings (case-insensitive dedupe).
pub fn merge_remote(
    local: &[SuggestItem],
    remote: &[String],
    engine: &str,
    max_total: usize,
) -> Vec<SuggestItem> {
    let mut out: Vec<SuggestItem> = Vec::with_capacity(max_total);
    let mut seen_search: HashSet<String> = HashSet::new();

    // Keep primary action first, then up to 4 remote queries, then local history/bookmarks up to max_total
    let mut first_local = local.iter();
    if let Some(primary) = first_local.next() {
        if primary.kind == "search" {
            seen_search.insert(primary.value.trim().to_lowercase());
        }
        out.push(primary.clone());
    }
    let rest_local: Vec<SuggestItem> = first_local.cloned().collect();
    let reserve_local = rest_local.len().min(3);
    let remote_cap = max_total.saturating_sub(out.len() + reserve_local);

    let label = format!("Suggestion {}", engine_label(engine));
    for r in remote {
        if out.len() >= 1 + remote_cap {
            break;
        }
        let cleaned = r.trim();
        if cleaned.is_empty() {
            continue;
        }
        let key = cleaned.to_lowercase();
        if seen_search.insert(key) {
            out.push(SuggestItem {
                kind: "search".into(),
                title: cleaned.to_string(),
                subtitle: label.clone(),
                value: cleaned.to_string(),
            });
        }
    }
    for item in rest_local {
        if out.len() >= max_total {
            break;
        }
        if item.kind == "search" && !seen_search.insert(item.value.trim().to_lowercase()) {
            continue;
        }
        out.push(item);
    }
    out
}

/// Parse OpenSearch suggest response `[query, ["sug1", "sug2", ...]]`.
pub fn parse_opensearch_json(body: &str) -> Vec<String> {
    let Ok(val) = serde_json::from_str::<serde_json::Value>(body) else {
        return Vec::new();
    };
    let Some(arr) = val.as_array().and_then(|a| a.get(1)).and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    arr.iter()
        .filter_map(|v| v.as_str().map(|s| s.trim().to_string()))
        .filter(|s| !s.is_empty())
        .take(6)
        .collect()
}

pub fn fetch_remote_suggestions(query: &str, engine: &str) -> Vec<String> {
    let q = query.trim();
    if q.len() < 2 || looks_like_url(q) {
        return Vec::new();
    }
    let url = remote_endpoint(q, engine);
    let agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_millis(950)))
        .build()
        .new_agent();
    let Ok(mut resp) = agent
        .get(&url)
        .header("User-Agent", "STRYX/0.9.5 (Windows NT 10.0; Win64; x64)")
        .call()
    else {
        return Vec::new();
    };
    let Ok(body) = resp.body_mut().read_to_string() else {
        return Vec::new();
    };
    parse_opensearch_json(&body)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hist(title: &str, url: &str) -> HistoryEntry {
        HistoryEntry {
            title: title.into(),
            url: url.into(),
            visited_at: "2026-12-28T10:00:00Z".into(),
        }
    }

    fn bm(title: &str, url: &str) -> Bookmark {
        Bookmark {
            title: title.into(),
            url: url.into(),
            added_at: "2026-12-28T10:00:00Z".into(),
            folder: String::new(),
        }
    }

    #[test]
    fn empty_query_returns_deduped_external_history() {
        let history = vec![
            hist("New Tab", "stryx://newtab"),
            hist("k - Recherche Google", "https://www.google.com/search?q=k&sca_esv=1"),
            hist("Connexion : comptes Google", "https://accounts.google.com/ServiceLogin?continue=x"),
            hist("GitHub", "https://github.com/"),
            hist("GitHub Dup", "https://github.com"),
            hist("GitHub", "https://github.com/urnova"),
            hist("YouTube", "https://www.youtube.com/watch?v=1"),
        ];
        let res = local_suggestions("", &history, &[], "google", 6);
        assert_eq!(res.len(), 2);
        assert_eq!(res[0].title, "GitHub");
        assert_eq!(res[1].title, "YouTube");
    }

    #[test]
    fn query_ranks_bookmarks_and_history_with_primary_action() {
        let history = vec![
            hist("Rust Lang Docs", "https://doc.rust-lang.org/book/"),
            hist("Some video", "https://www.youtube.com/watch?v=abc"),
        ];
        let bookmarks = vec![bm("Rust Playground", "https://play.rust-lang.org/")];
        let res = local_suggestions("rust", &history, &bookmarks, "google", 8);
        assert_eq!(res[0].kind, "search");
        assert_eq!(res[0].value, "rust");
        assert_eq!(res[1].kind, "bookmark");
        assert_eq!(res[1].title, "Rust Playground");
        assert_eq!(res[2].kind, "history");
    }

    #[test]
    fn merge_remote_dedupes_and_preserves_local_history() {
        let local = vec![
            SuggestItem {
                kind: "search".into(),
                title: "rust".into(),
                subtitle: "Rechercher avec Google".into(),
                value: "rust".into(),
            },
            SuggestItem {
                kind: "history".into(),
                title: "Rust Book".into(),
                subtitle: "doc.rust-lang.org".into(),
                value: "https://doc.rust-lang.org/".into(),
            },
        ];
        let remote = vec![
            "Rust".into(),
            "rust tutorial".into(),
            "rust lang".into(),
            "rustlings".into(),
        ];
        let merged = merge_remote(&local, &remote, "google", 6);
        assert_eq!(merged[0].value, "rust");
        assert_eq!(merged[1].value, "rust tutorial");
        assert!(merged.iter().any(|m| m.kind == "history" && m.title == "Rust Book"));
        assert_eq!(merged.iter().filter(|m| m.value.eq_ignore_ascii_case("rust")).count(), 1);
    }

    #[test]
    fn parse_opensearch_handles_valid_and_invalid_json() {
        assert_eq!(
            parse_opensearch_json(r#"["test",["test debit","test micro",""]]"#),
            vec!["test debit", "test micro"]
        );
        assert!(parse_opensearch_json("not json").is_empty());
    }
}

