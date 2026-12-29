use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::time::Duration;
use ureq::tls::{TlsConfig, TlsProvider};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SearchResponse {
    pub query: String,
    pub tab: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub redirect_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub calculator: Option<CalcCard>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wiki: Option<WikiCard>,
    pub web: Vec<WebResult>,
    pub images: Vec<ImageResult>,
    pub news: Vec<NewsResult>,
    pub videos: Vec<VideoResult>,
    pub music: Vec<MusicResult>,
    #[serde(default)]
    pub sources: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalcCard {
    pub expression: String,
    pub result: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WikiCard {
    pub title: String,
    pub description: String,
    pub extract: String,
    pub url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebResult {
    pub title: String,
    pub url: String,
    pub domain: String,
    pub snippet: String,
    #[serde(default)]
    pub sources: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImageResult {
    pub title: String,
    pub thumb_url: String,
    pub image_url: String,
    pub page_url: String,
    pub width: u32,
    pub height: u32,
    #[serde(default)]
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewsResult {
    pub title: String,
    pub url: String,
    pub source: String,
    pub pub_date: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoResult {
    pub title: String,
    pub url: String,
    pub channel: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<String>,
    pub snippet: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MusicResult {
    pub track: String,
    pub artist: String,
    pub album: String,
    pub artwork: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview_url: Option<String>,
    pub apple_url: String,
    pub yt_music_url: String,
}

fn make_agent(timeout_secs: u64) -> ureq::Agent {
    let tls = TlsConfig::builder()
        .provider(TlsProvider::NativeTls)
        .build();
    ureq::Agent::config_builder()
        .tls_config(tls)
        .timeout_global(Some(Duration::from_secs(timeout_secs)))
        .build()
        .new_agent()
}

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

pub fn resolve_bang(query: &str) -> Option<String> {
    let trimmed = query.trim();
    let (bang, rest) = trimmed.split_once(' ')?;
    let q = rest.trim();
    if q.is_empty() {
        return None;
    }
    let enc = url::form_urlencoded::byte_serialize(q.as_bytes()).collect::<String>();
    let target = match bang.to_ascii_lowercase().as_str() {
        "!g" | "!google" => format!("https://www.google.com/search?q={enc}"),
        "!gi" => format!("https://www.google.com/search?tbm=isch&q={enc}"),
        "!yt" | "!youtube" => format!("https://www.youtube.com/results?search_query={enc}"),
        "!gh" | "!github" => format!("https://github.com/search?q={enc}"),
        "!w" | "!wiki" => format!("https://fr.wikipedia.org/wiki/Special:Search?search={enc}"),
        "!ddg" => format!("https://duckduckgo.com/?q={enc}"),
        "!bing" => format!("https://www.bing.com/search?q={enc}"),
        "!brave" => format!("https://search.brave.com/search?q={enc}"),
        "!maps" => format!("https://www.google.com/maps/search/{enc}"),
        "!ytm" => format!("https://music.youtube.com/search?q={enc}"),
        _ => return None,
    };
    Some(target)
}

/// Safe recursive-descent arithmetic evaluator (`+ - * / ^ % ( )`).
pub fn eval_math(expr: &str) -> Option<f64> {
    let cleaned = expr.trim().replace('×', "*").replace('÷', "/").replace(',', ".");
    if cleaned.is_empty() || cleaned.len() > 80 {
        return None;
    }
    let has_digit = cleaned.chars().any(|c| c.is_ascii_digit());
    let has_op = cleaned.chars().any(|c| matches!(c, '+' | '-' | '*' | '/' | '^' | '%'));
    if !has_digit || !has_op {
        return None;
    }
    if !cleaned
        .chars()
        .all(|c| c.is_ascii_digit() || matches!(c, '.' | '+' | '-' | '*' | '/' | '^' | '%' | '(' | ')' | ' '))
    {
        return None;
    }
    let bytes = cleaned.as_bytes();
    let mut pos = 0usize;
    let val = parse_expr(bytes, &mut pos)?;
    skip_ws(bytes, &mut pos);
    if pos == bytes.len() && val.is_finite() {
        Some(val)
    } else {
        None
    }
}

fn skip_ws(b: &[u8], p: &mut usize) {
    while *p < b.len() && b[*p] == b' ' {
        *p += 1;
    }
}

fn parse_expr(b: &[u8], p: &mut usize) -> Option<f64> {
    let mut v = parse_term(b, p)?;
    loop {
        skip_ws(b, p);
        if *p >= b.len() {
            break;
        }
        match b[*p] {
            b'+' => { *p += 1; v += parse_term(b, p)?; }
            b'-' => { *p += 1; v -= parse_term(b, p)?; }
            _ => break,
        }
    }
    Some(v)
}

fn parse_term(b: &[u8], p: &mut usize) -> Option<f64> {
    let mut v = parse_power(b, p)?;
    loop {
        skip_ws(b, p);
        if *p >= b.len() {
            break;
        }
        match b[*p] {
            b'*' => { *p += 1; v *= parse_power(b, p)?; }
            b'/' => {
                *p += 1;
                let rhs = parse_power(b, p)?;
                if rhs == 0.0 { return None; }
                v /= rhs;
            }
            b'%' => {
                *p += 1;
                let rhs = parse_power(b, p)?;
                if rhs == 0.0 { return None; }
                v %= rhs;
            }
            _ => break,
        }
    }
    Some(v)
}

fn parse_power(b: &[u8], p: &mut usize) -> Option<f64> {
    let base = parse_unary(b, p)?;
    skip_ws(b, p);
    if *p < b.len() && b[*p] == b'^' {
        *p += 1;
        let exp = parse_power(b, p)?;
        let out = base.powf(exp);
        if out.is_finite() { Some(out) } else { None }
    } else {
        Some(base)
    }
}

fn parse_unary(b: &[u8], p: &mut usize) -> Option<f64> {
    skip_ws(b, p);
    if *p < b.len() && b[*p] == b'-' {
        *p += 1;
        return Some(-parse_unary(b, p)?);
    }
    if *p < b.len() && b[*p] == b'+' {
        *p += 1;
        return parse_unary(b, p);
    }
    parse_primary(b, p)
}

fn parse_primary(b: &[u8], p: &mut usize) -> Option<f64> {
    skip_ws(b, p);
    if *p >= b.len() {
        return None;
    }
    if b[*p] == b'(' {
        *p += 1;
        let v = parse_expr(b, p)?;
        skip_ws(b, p);
        if *p < b.len() && b[*p] == b')' {
            *p += 1;
            return Some(v);
        }
        return None;
    }
    let start = *p;
    while *p < b.len() && (b[*p].is_ascii_digit() || b[*p] == b'.') {
        *p += 1;
    }
    if *p == start {
        return None;
    }
    std::str::from_utf8(&b[start..*p]).ok()?.parse::<f64>().ok()
}

pub fn decode_html_entities(s: &str) -> String {
    let replaced = s
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
        .replace("&#x2F;", "/")
        .replace("&#x27;", "'")
        .replace("&#039;", "'")
        .replace("&hellip;", "…")
        .replace("&mdash;", "—")
        .replace("&ndash;", "–")
        .replace("&laquo;", "«")
        .replace("&raquo;", "»");
    let mut clean = String::with_capacity(replaced.len());
    let mut in_tag = false;
    for ch in replaced.chars() {
        if ch == '<' {
            in_tag = true;
        } else if ch == '>' && in_tag {
            in_tag = false;
        } else if !in_tag {
            clean.push(ch);
        }
    }
    clean.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn extract_between<'a>(hay: &'a str, start: &str, end: &str) -> Option<(&'a str, &'a str)> {
    let i = hay.find(start)? + start.len();
    let rest = &hay[i..];
    let j = rest.find(end)?;
    Some((&rest[..j], &rest[j + end.len()..]))
}

fn normalize_url_key(u: &str) -> String {
    let Ok(mut parsed) = url::Url::parse(u) else {
        return u.trim().trim_end_matches('/').to_ascii_lowercase();
    };
    parsed.set_fragment(None);
    let host = parsed.host_str().unwrap_or("").trim_start_matches("www.").to_ascii_lowercase();
    let path = parsed.path().trim_end_matches('/').to_ascii_lowercase();
    format!("{host}{path}")
}

fn resolve_ddg_href(href: &str) -> String {
    let decoded = href.replace("&amp;", "&");
    if let Some(pos) = decoded.find("uddg=") {
        let enc = decoded[pos + 5..].split('&').next().unwrap_or("");
        let parsed = url::form_urlencoded::parse(format!("u={enc}").as_bytes())
            .find(|(k, _)| k == "u")
            .map(|(_, v)| v.to_string())
            .unwrap_or_default();
        if parsed.starts_with("http") {
            return parsed;
        }
    }
    if decoded.starts_with("//") {
        return format!("https:{decoded}");
    }
    decoded
}

pub fn parse_ddg_html(html: &str, limit: usize) -> Vec<WebResult> {
    let mut out = Vec::new();
    let mut rest = html;
    while out.len() < limit {
        let Some(pos) = rest.find("class=\"result__a\"") else { break };
        let chunk = &rest[pos..];
        let win_start = pos.saturating_sub(240);
        let win_end = (pos + 240).min(rest.len());
        let href = extract_between(&rest[win_start..win_end], "href=\"", "\"")
            .or_else(|| extract_between(chunk, "href=\"", "\""))
            .map(|(u, _)| u)
            .unwrap_or("");
        let Some((raw_title, after_title)) = extract_between(chunk, ">", "</a>") else {
            rest = &chunk[16..];
            continue;
        };
        let snippet = after_title
            .find("class=\"result__snippet\"")
            .and_then(|sp| {
                if sp > 1600 {
                    return None;
                }
                extract_between(&after_title[sp..], ">", "</a>")
                    .or_else(|| extract_between(&after_title[sp..], ">", "</div>"))
            })
            .map(|(sn, _)| decode_html_entities(sn))
            .unwrap_or_default();
        let real_url = resolve_ddg_href(href);
        let title = decode_html_entities(raw_title);
        if !title.is_empty() && real_url.starts_with("http") && !real_url.contains("duckduckgo.com/y.js") {
            let domain = crate::protocol::extract_domain(&real_url);
            out.push(WebResult {
                title,
                url: real_url,
                domain,
                snippet,
                sources: vec!["DDG".into()],
            });
        }
        rest = after_title;
    }
    out
}

pub fn parse_bing_html(html: &str, limit: usize) -> Vec<WebResult> {
    let mut out = Vec::new();
    let mut rest = html;
    while out.len() < limit {
        let Some(pos) = rest.find("<li class=\"b_algo\"") else { break };
        let block = &rest[pos..];
        let block_end = block[1..].find("<li class=\"b_algo\"").map(|e| e + 1).unwrap_or(block.len().min(6000));
        let card = &block[..block_end];
        rest = &block[block_end..];

        let Some((h2, after_h2)) = extract_between(card, "<h2", "</h2>") else { continue };
        let Some((href, h2_rest)) = extract_between(h2, "href=\"", "\"") else { continue };
        let real_url = decode_html_entities(href);
        if !real_url.starts_with("http") || real_url.contains("bing.com/ck/a") {
            // Try decoding Bing /ck/a?u=a1<base64url> redirects when present
            if let Some(decoded) = decode_bing_ck_url(&real_url) {
                let title = extract_between(h2_rest, ">", "</a>").map(|(t, _)| decode_html_entities(t)).unwrap_or_default();
                let snippet = extract_bing_snippet(after_h2);
                if !title.is_empty() && decoded.starts_with("http") {
                    let domain = crate::protocol::extract_domain(&decoded);
                    out.push(WebResult { title, url: decoded, domain, snippet, sources: vec!["Bing".into()] });
                }
            }
            continue;
        }
        let title = extract_between(h2_rest, ">", "</a>")
            .map(|(t, _)| decode_html_entities(t))
            .unwrap_or_default();
        let snippet = extract_bing_snippet(after_h2);
        if !title.is_empty() {
            let domain = crate::protocol::extract_domain(&real_url);
            out.push(WebResult {
                title,
                url: real_url,
                domain,
                snippet,
                sources: vec!["Bing".into()],
            });
        }
    }
    out
}

fn extract_bing_snippet(after_h2: &str) -> String {
    extract_between(after_h2, "<p class=\"b_lineclamp", "</p>")
        .and_then(|(s, _)| s.find('>').map(|p| &s[p + 1..]))
        .or_else(|| extract_between(after_h2, "<p>", "</p>").map(|(s, _)| s))
        .map(decode_html_entities)
        .unwrap_or_default()
}

fn decode_bing_ck_url(raw: &str) -> Option<String> {
    let parsed = url::Url::parse(raw).ok()?;
    let u_val = parsed.query_pairs().find(|(k, _)| k == "u")?.1.to_string();
    let b64 = u_val.strip_prefix("a1")?;
    let bytes = decode_base64_urlsafe(b64)?;
    let s = String::from_utf8(bytes).ok()?;
    if s.starts_with("http") { Some(s) } else { None }
}

fn decode_base64_urlsafe(input: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u32 = 0;
    for ch in input.bytes() {
        let v = match ch {
            b'A'..=b'Z' => (ch - b'A') as u32,
            b'a'..=b'z' => (ch - b'a' + 26) as u32,
            b'0'..=b'9' => (ch - b'0' + 52) as u32,
            b'-' | b'+' => 62,
            b'_' | b'/' => 63,
            b'=' => break,
            _ => continue,
        };
        buf = (buf << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xff) as u8);
        }
    }
    Some(out)
}

pub fn parse_brave_html(html: &str, limit: usize) -> Vec<WebResult> {
    let mut out = Vec::new();
    let mut rest = html;
    while out.len() < limit {
        let Some(pos) = rest.find("data-type=\"web\"") else { break };
        let block = &rest[pos..];
        let block_end = block[1..].find("data-type=\"web\"").map(|e| e + 1).unwrap_or(block.len().min(7000));
        let card = &block[..block_end];
        rest = &block[block_end..];

        let Some((href, after_href)) = extract_between(card, "href=\"https://", "\"") else { continue };
        let url = format!("https://{}", decode_html_entities(href));
        if url.contains("search.brave.com") {
            continue;
        }
        let title = extract_between(card, "class=\"title", "</div>")
            .or_else(|| extract_between(card, "class=\"snippet-title", "</span>"))
            .or_else(|| extract_between(after_href, ">", "</a>"))
            .map(|(t, _)| {
                let inner = if let Some(p) = t.find('>') { &t[p + 1..] } else { t };
                decode_html_entities(inner)
            })
            .unwrap_or_default();
        let snippet = extract_between(card, "class=\"snippet-description", "</div>")
            .or_else(|| extract_between(card, "class=\"generic-snippet", "</div>"))
            .map(|(s, _)| {
                let inner = if let Some(p) = s.find('>') { &s[p + 1..] } else { s };
                decode_html_entities(inner)
            })
            .unwrap_or_default();
        if !title.is_empty() && url.starts_with("http") {
            let domain = crate::protocol::extract_domain(&url);
            out.push(WebResult {
                title,
                url,
                domain,
                snippet,
                sources: vec!["Brave".into()],
            });
        }
    }
    out
}

pub fn parse_bing_images(html: &str, limit: usize) -> Vec<ImageResult> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    let mut rest = html;
    while out.len() < limit {
        let Some((m_raw, tail)) = extract_between(rest, "class=\"iusc\"", ">") else { break };
        rest = tail;
        let Some((json_escaped, _)) = extract_between(m_raw, "m=\"", "\"") else { continue };
        let json_str = json_escaped
            .replace("&quot;", "\"")
            .replace("&amp;", "&")
            .replace("&#39;", "'");
        let Ok(val) = serde_json::from_str::<serde_json::Value>(&json_str) else { continue };
        let murl = val.get("murl").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let turl = val.get("turl").and_then(|v| v.as_str()).unwrap_or(&murl).to_string();
        let purl = val.get("purl").and_then(|v| v.as_str()).unwrap_or(&murl).to_string();
        let title = val.get("t").and_then(|v| v.as_str()).unwrap_or("Image").to_string();
        if turl.starts_with("http") && seen.insert(murl.clone()) {
            out.push(ImageResult {
                title: decode_html_entities(&title),
                thumb_url: turl,
                image_url: murl,
                page_url: purl,
                width: 0,
                height: 0,
                source: "Bing".into(),
            });
        }
    }
    out
}

pub fn merge_web_results(lists: Vec<(&'static str, Vec<WebResult>)>, limit: usize) -> (Vec<WebResult>, Vec<String>) {
    let mut map: HashMap<String, (f64, WebResult)> = HashMap::new();
    let mut used_sources = Vec::new();
    for (engine, items) in lists {
        if !items.is_empty() {
            used_sources.push(engine.to_string());
        }
        for (idx, item) in items.into_iter().enumerate() {
            let key = normalize_url_key(&item.url);
            if key.is_empty() {
                continue;
            }
            // Reciprocal Rank Fusion: consensus across multiple engines boosts relevance naturally!
            let rrf = 1.0 / (4.0 + idx as f64);
            if let Some((score, existing)) = map.get_mut(&key) {
                *score += rrf;
                if existing.snippet.len() < item.snippet.len() {
                    existing.snippet = item.snippet;
                }
                if !existing.sources.iter().any(|s| s == engine) {
                    existing.sources.push(engine.to_string());
                }
            } else {
                let mut e = item;
                e.sources = vec![engine.to_string()];
                map.insert(key, (rrf, e));
            }
        }
    }
    let mut ranked: Vec<(f64, WebResult)> = map.into_values().collect();
    ranked.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    let out = ranked.into_iter().take(limit).map(|(_, r)| r).collect();
    (out, used_sources)
}

pub fn parse_news_rss(xml: &str, limit: usize) -> Vec<NewsResult> {
    let mut out = Vec::new();
    let mut rest = xml;
    while out.len() < limit {
        let Some((item, tail)) = extract_between(rest, "<item>", "</item>") else { break };
        rest = tail;
        let title = extract_between(item, "<title>", "</title>")
            .map(|(t, _)| decode_html_entities(&t.replace("<![CDATA[", "").replace("]]>", "")))
            .unwrap_or_default();
        let url = extract_between(item, "<link>", "</link>")
            .map(|(u, _)| decode_html_entities(u.trim()))
            .unwrap_or_default();
        let source = extract_between(item, "<source", "</source>")
            .and_then(|(s, _)| s.find('>').map(|p| decode_html_entities(&s[p + 1..])))
            .or_else(|| {
                extract_between(item, "<News:Source>", "</News:Source>")
                    .map(|(s, _)| decode_html_entities(s))
            })
            .unwrap_or_default();
        let pub_date = extract_between(item, "<pubDate>", "</pubDate>")
            .map(|(d, _)| d.trim().to_string())
            .unwrap_or_default();
        if !title.is_empty() && url.starts_with("http") {
            out.push(NewsResult { title, url, source, pub_date });
        }
    }
    out
}

pub fn search_query(query: &str, tab: &str, lang: &str) -> SearchResponse {
    let q = query.trim().to_string();
    let tab_lc = tab.trim().to_ascii_lowercase();
    let lang_code = if lang == "en" { "en" } else { "fr" };
    let mut resp = SearchResponse {
        query: q.clone(),
        tab: if tab_lc.is_empty() { "web".into() } else { tab_lc.clone() },
        ..Default::default()
    };
    if q.is_empty() {
        return resp;
    }

    if let Some(redir) = resolve_bang(&q) {
        resp.redirect_url = Some(redir);
        return resp;
    }

    if let Some(val) = eval_math(&q) {
        let formatted = if (val - val.round()).abs() < 1e-10 {
            format!("{}", val.round() as i64)
        } else {
            format!("{val:.8}").trim_end_matches('0').trim_end_matches('.').to_string()
        };
        resp.calculator = Some(CalcCard { expression: q.clone(), result: formatted });
    }

    let enc = url::form_urlencoded::byte_serialize(q.as_bytes()).collect::<String>();
    let agent = make_agent(5);
    let accept_lang = if lang_code == "en" { "en-US,en;q=0.9" } else { "fr-FR,fr;q=0.9,en;q=0.6" };

    match resp.tab.as_str() {
        "images" => {
            let (bing_imgs, wiki_imgs) = std::thread::scope(|sc| {
                let b_handle = sc.spawn(|| {
                    let url = format!("https://www.bing.com/images/search?q={enc}&form=HDRSC2&first=1");
                    let mut r = agent.get(&url).header("User-Agent", UA).header("Accept-Language", accept_lang).call().ok()?;
                    let html = r.body_mut().read_to_string().ok()?;
                    Some(parse_bing_images(&html, 28))
                });
                let w_handle = sc.spawn(|| {
                    let api = format!(
                        "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=18&gsrsearch={enc}&prop=imageinfo&iiprop=url|size&iiurlwidth=480"
                    );
                    let mut r = agent.get(&api).header("User-Agent", UA).call().ok()?;
                    let val = r.body_mut().read_json::<serde_json::Value>().ok()?;
                    let mut list = Vec::new();
                    if let Some(pages) = val.pointer("/query/pages").and_then(|v| v.as_object()) {
                        for p in pages.values() {
                            let title = p.get("title").and_then(|v| v.as_str()).unwrap_or("").replace("File:", "");
                            let Some(info) = p.get("imageinfo").and_then(|v| v.as_array()).and_then(|a| a.first()) else { continue };
                            let thumb = info.get("thumburl").and_then(|v| v.as_str()).unwrap_or("");
                            let full = info.get("url").and_then(|v| v.as_str()).unwrap_or(thumb);
                            let page = info.get("descriptionurl").and_then(|v| v.as_str()).unwrap_or(full);
                            let w = info.get("width").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                            let h = info.get("height").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                            let lc = full.to_ascii_lowercase();
                            if !thumb.is_empty() && !lc.ends_with(".pdf") && !lc.ends_with(".djvu") && !lc.ends_with(".ogg") && !lc.ends_with(".webm") {
                                list.push(ImageResult {
                                    title,
                                    thumb_url: thumb.into(),
                                    image_url: full.into(),
                                    page_url: page.into(),
                                    width: w,
                                    height: h,
                                    source: "Wikimedia".into(),
                                });
                            }
                        }
                    }
                    Some(list)
                });
                (b_handle.join().ok().flatten().unwrap_or_default(), w_handle.join().ok().flatten().unwrap_or_default())
            });
            if !bing_imgs.is_empty() { resp.sources.push("Bing".into()); }
            if !wiki_imgs.is_empty() { resp.sources.push("Wikimedia".into()); }
            let mut seen = HashSet::new();
            for im in bing_imgs.into_iter().chain(wiki_imgs.into_iter()) {
                if seen.insert(im.image_url.clone()) {
                    resp.images.push(im);
                }
            }
            if resp.images.is_empty() {
                resp.error = Some("Recherche d'images temporairement inaccessible.".into());
            }
        }
        "news" => {
            let (gnews, bnews) = std::thread::scope(|sc| {
                let g_handle = sc.spawn(|| {
                    let hl = if lang_code == "en" { "en-US&gl=US&ceid=US:en" } else { "fr&gl=FR&ceid=FR:fr" };
                    let url = format!("https://news.google.com/rss/search?q={enc}&hl={hl}");
                    let mut r = agent.get(&url).header("User-Agent", UA).call().ok()?;
                    let xml = r.body_mut().read_to_string().ok()?;
                    Some(parse_news_rss(&xml, 18))
                });
                let b_handle = sc.spawn(|| {
                    let mkt = if lang_code == "en" { "en-US" } else { "fr-FR" };
                    let url = format!("https://www.bing.com/news/search?q={enc}&format=rss&mkt={mkt}");
                    let mut r = agent.get(&url).header("User-Agent", UA).call().ok()?;
                    let xml = r.body_mut().read_to_string().ok()?;
                    Some(parse_news_rss(&xml, 16))
                });
                (g_handle.join().ok().flatten().unwrap_or_default(), b_handle.join().ok().flatten().unwrap_or_default())
            });
            if !gnews.is_empty() { resp.sources.push("Google News".into()); }
            if !bnews.is_empty() { resp.sources.push("Bing News".into()); }
            let mut seen = HashSet::new();
            for n in gnews.into_iter().chain(bnews.into_iter()) {
                let key = n.title.to_ascii_lowercase();
                if seen.insert(key) {
                    resp.news.push(n);
                }
            }
            resp.news.truncate(24);
            if resp.news.is_empty() {
                resp.error = Some("Flux d'actualités temporairement inaccessible.".into());
            }
        }
        "videos" => {
            let vq = url::form_urlencoded::byte_serialize(format!("{q} site:youtube.com").as_bytes()).collect::<String>();
            let (ddg_v, bing_v) = std::thread::scope(|sc| {
                let d_handle = sc.spawn(|| {
                    let url = format!("https://html.duckduckgo.com/html/?q={vq}");
                    let mut r = agent.get(&url).header("User-Agent", UA).header("Accept-Language", accept_lang).call().ok()?;
                    let html = r.body_mut().read_to_string().ok()?;
                    Some(parse_ddg_html(&html, 16))
                });
                let b_handle = sc.spawn(|| {
                    let url = format!("https://www.bing.com/search?q={vq}&setlang={lang_code}");
                    let mut r = agent.get(&url).header("User-Agent", UA).header("Accept-Language", accept_lang).call().ok()?;
                    let html = r.body_mut().read_to_string().ok()?;
                    Some(parse_bing_html(&html, 16))
                });
                (d_handle.join().ok().flatten().unwrap_or_default(), b_handle.join().ok().flatten().unwrap_or_default())
            });
            let (merged, srcs) = merge_web_results(vec![("DDG", ddg_v), ("Bing", bing_v)], 20);
            resp.sources = srcs;
            for w in merged {
                let thumb = extract_youtube_id(&w.url)
                    .map(|id| format!("https://i.ytimg.com/vi/{id}/hqdefault.jpg"));
                resp.videos.push(VideoResult {
                    title: w.title,
                    url: w.url,
                    channel: w.domain,
                    thumbnail: thumb,
                    snippet: w.snippet,
                });
            }
            if resp.videos.is_empty() {
                resp.error = Some("Recherche vidéo temporairement inaccessible.".into());
            }
        }
        "music" => {
            let url = format!("https://itunes.apple.com/search?term={enc}&media=music&entity=song&limit=20");
            if let Ok(mut r) = agent.get(&url).header("User-Agent", UA).call() {
                if let Ok(val) = r.body_mut().read_json::<serde_json::Value>() {
                    if let Some(arr) = val.get("results").and_then(|v| v.as_array()) {
                        for it in arr {
                            let track = it.get("trackName").and_then(|v| v.as_str()).unwrap_or("").to_string();
                            let artist = it.get("artistName").and_then(|v| v.as_str()).unwrap_or("").to_string();
                            if track.is_empty() { continue; }
                            let album = it.get("collectionName").and_then(|v| v.as_str()).unwrap_or("").to_string();
                            let artwork = it.get("artworkUrl100").and_then(|v| v.as_str()).unwrap_or("").replace("100x100bb", "300x300bb");
                            let preview_url = it.get("previewUrl").and_then(|v| v.as_str()).map(|s| s.to_string());
                            let apple_url = it.get("trackViewUrl").and_then(|v| v.as_str()).unwrap_or("").to_string();
                            let ytm_q = url::form_urlencoded::byte_serialize(format!("{artist} {track}").as_bytes()).collect::<String>();
                            resp.music.push(MusicResult {
                                track,
                                artist,
                                album,
                                artwork,
                                preview_url,
                                apple_url,
                                yt_music_url: format!("https://music.youtube.com/search?q={ytm_q}"),
                            });
                        }
                    }
                    if !resp.music.is_empty() {
                        resp.sources.push("iTunes".into());
                    }
                }
            } else {
                resp.error = Some("Recherche musicale temporairement inaccessible.".into());
            }
        }
        _ => {
            // Parallel Multi-Engine Meta-Search (Brave + DuckDuckGo + Bing + Wikipedia Knowledge Panel)
            let kl = if lang_code == "en" { "us-en" } else { "fr-fr" };
            let (brave_res, ddg_res, bing_res, wiki_res) = std::thread::scope(|sc| {
                let brave_h = sc.spawn(|| {
                    let url = format!("https://search.brave.com/search?q={enc}&source=web");
                    let mut r = agent
                        .get(&url)
                        .header("User-Agent", UA)
                        .header("Accept", "text/html,application/xhtml+xml")
                        .header("Accept-Language", accept_lang)
                        .call()
                        .ok()?;
                    let html = r.body_mut().read_to_string().ok()?;
                    Some(parse_brave_html(&html, 16))
                });
                let ddg_h = sc.spawn(|| {
                    let url = format!("https://html.duckduckgo.com/html/?q={enc}&kl={kl}");
                    let mut r = agent
                        .get(&url)
                        .header("User-Agent", UA)
                        .header("Accept-Language", accept_lang)
                        .call()
                        .ok()?;
                    let html = r.body_mut().read_to_string().ok()?;
                    Some(parse_ddg_html(&html, 16))
                });
                let bing_h = sc.spawn(|| {
                    let url = format!("https://www.bing.com/search?q={enc}&count=15&setlang={lang_code}");
                    let mut r = agent
                        .get(&url)
                        .header("User-Agent", UA)
                        .header("Accept-Language", accept_lang)
                        .call()
                        .ok()?;
                    let html = r.body_mut().read_to_string().ok()?;
                    Some(parse_bing_html(&html, 16))
                });
                let wiki_h = sc.spawn(|| {
                    let wiki_slug = q.replace(' ', "_");
                    let wiki_enc = url::form_urlencoded::byte_serialize(wiki_slug.as_bytes()).collect::<String>().replace("%2F", "/");
                    let wiki_url = format!("https://{lang_code}.wikipedia.org/api/rest_v1/page/summary/{wiki_enc}");
                    let mut wr = agent
                        .get(&wiki_url)
                        .header("User-Agent", "STRYXBrowser/0.10 (https://stryx.astraltechnologie.fr)")
                        .call()
                        .ok()?;
                    if wr.status().as_u16() != 200 {
                        return None;
                    }
                    let wval = wr.body_mut().read_json::<serde_json::Value>().ok()?;
                    let wtype = wval.get("type").and_then(|v| v.as_str()).unwrap_or("");
                    let extract = wval.get("extract").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    if wtype == "disambiguation" || extract.is_empty() {
                        return None;
                    }
                    Some(WikiCard {
                        title: wval.get("title").and_then(|v| v.as_str()).unwrap_or(&q).to_string(),
                        description: wval.get("description").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                        extract,
                        url: wval.pointer("/content_urls/desktop/page").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                        thumbnail: wval.pointer("/thumbnail/source").and_then(|v| v.as_str()).map(|s| s.to_string()),
                    })
                });
                (
                    brave_h.join().ok().flatten().unwrap_or_default(),
                    ddg_h.join().ok().flatten().unwrap_or_default(),
                    bing_h.join().ok().flatten().unwrap_or_default(),
                    wiki_h.join().ok().flatten(),
                )
            });

            let (merged, srcs) = merge_web_results(
                vec![("Brave", brave_res), ("DDG", ddg_res), ("Bing", bing_res)],
                24,
            );
            resp.web = merged;
            resp.sources = srcs;
            resp.wiki = wiki_res;
            if resp.web.is_empty() && resp.wiki.is_none() && resp.calculator.is_none() {
                resp.error = Some("Les moteurs de recherche n'ont pas répondu — ouvrez la requête directement sur Google, Bing ou Brave.".into());
            }
        }
    }

    resp
}

fn extract_youtube_id(url_str: &str) -> Option<String> {
    let parsed = url::Url::parse(url_str).ok()?;
    let host = parsed.host_str()?.to_ascii_lowercase();
    if host.contains("youtu.be") {
        return parsed.path().trim_matches('/').split('/').next().filter(|s| s.len() >= 8).map(|s| s.to_string());
    }
    if host.contains("youtube.com") {
        if let Some((_, v)) = parsed.query_pairs().find(|(k, _)| k == "v") {
            if v.len() >= 8 {
                return Some(v.to_string());
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_bangs_cleanly() {
        assert_eq!(resolve_bang("!g rust"), Some("https://www.google.com/search?q=rust".into()));
        assert_eq!(resolve_bang("!yt lofi"), Some("https://www.youtube.com/results?search_query=lofi".into()));
        assert_eq!(resolve_bang("!w espace"), Some("https://fr.wikipedia.org/wiki/Special:Search?search=espace".into()));
        assert_eq!(resolve_bang("!unknown test"), None);
        assert_eq!(resolve_bang("!g "), None);
    }

    #[test]
    fn evaluates_safe_math() {
        assert_eq!(eval_math("2+2"), Some(4.0));
        assert_eq!(eval_math("(10 + 5) * 2"), Some(30.0));
        assert_eq!(eval_math("2^10"), Some(1024.0));
        assert_eq!(eval_math("10 / 0"), None);
        assert_eq!(eval_math("hello world"), None);
        assert_eq!(eval_math("42"), None);
    }

    #[test]
    fn parses_ddg_bing_brave_and_rrf_merges() {
        let sample_ddg = r#"<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fdoc">Example &amp; Docs</a><a class="result__snippet">Fast <b>browser</b> guide.</a>"#;
        let ddg = parse_ddg_html(sample_ddg, 5);
        assert_eq!(ddg.len(), 1);
        assert_eq!(ddg[0].url, "https://example.com/doc");

        let sample_bing = r#"<li class="b_algo"><h2><a href="https://www.example.com/doc">Example Docs</a></h2><p class="b_lineclamp2">A much longer Bing snippet for Example Docs.</p></li><li class="b_algo"><h2><a href="https://rust-lang.org">Rust</a></h2><p>Systems language.</p></li>"#;
        let bing = parse_bing_html(sample_bing, 5);
        assert_eq!(bing.len(), 2);
        assert_eq!(bing[1].url, "https://rust-lang.org");

        let sample_brave = r#"<div data-type="web"><a href="https://brave.com/search"><div class="title">Brave Search</div></a><div class="snippet-description">Private web search.</div></div>"#;
        let brave = parse_brave_html(sample_brave, 5);
        assert_eq!(brave.len(), 1);
        assert_eq!(brave[0].title, "Brave Search");

        let (merged, srcs) = merge_web_results(vec![("DDG", ddg), ("Bing", bing), ("Brave", brave)], 10);
        assert_eq!(srcs, vec!["DDG", "Bing", "Brave"]);
        assert_eq!(merged.len(), 3);
        // example.com/doc appeared in both DDG and Bing -> ranked #1 with longer snippet!
        assert_eq!(merged[0].domain, "example.com");
        assert_eq!(merged[0].sources, vec!["DDG", "Bing"]);
        assert!(merged[0].snippet.contains("much longer Bing snippet"));

        let sample_img = r#"<a class="iusc" m="{&quot;murl&quot;:&quot;https://img.example.com/a.jpg&quot;,&quot;turl&quot;:&quot;https://tse.example.com/t.jpg&quot;,&quot;purl&quot;:&quot;https://example.com/p&quot;,&quot;t&quot;:&quot;Photo &amp; Test&quot;}">"#;
        let imgs = parse_bing_images(sample_img, 5);
        assert_eq!(imgs.len(), 1);
        assert_eq!(imgs[0].title, "Photo & Test");

        let sample_rss = r#"<item><title><![CDATA[STRYX launch]]></title><link>https://stryx.astraltechnologie.fr</link><source url="https://astraltechnologie.fr">Astral</source><pubDate>Tue, 29 Dec 2026</pubDate></item>"#;
        let news = parse_news_rss(sample_rss, 5);
        assert_eq!(news.len(), 1);
        assert_eq!(news[0].source, "Astral");
    }
}
