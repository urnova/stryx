use serde::{Deserialize, Serialize};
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
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImageResult {
    pub title: String,
    pub thumb_url: String,
    pub image_url: String,
    pub page_url: String,
    pub width: u32,
    pub height: u32,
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
    // Must contain at least one digit and one operator to avoid triggering on plain numbers/words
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
    let mut out = s
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
        .replace("&#x2F;", "/");
    // Strip remaining HTML tags
    let mut clean = String::with_capacity(out.len());
    let mut in_tag = false;
    for ch in out.chars() {
        if ch == '<' {
            in_tag = true;
        } else if ch == '>' && in_tag {
            in_tag = false;
        } else if !in_tag {
            clean.push(ch);
        }
    }
    out = clean.split_whitespace().collect::<Vec<_>>().join(" ");
    out
}

fn extract_between<'a>(hay: &'a str, start: &str, end: &str) -> Option<(&'a str, &'a str)> {
    let i = hay.find(start)? + start.len();
    let rest = &hay[i..];
    let j = rest.find(end)?;
    Some((&rest[..j], &rest[j + end.len()..]))
}

pub fn parse_ddg_html(html: &str, limit: usize) -> Vec<WebResult> {
    let mut out = Vec::new();
    let mut rest = html;
    while out.len() < limit {
        let Some(pos) = rest.find("class=\"result__a\"") else { break };
        let chunk = &rest[pos..];
        let href = extract_between(&rest[pos.saturating_sub(240)..pos + 240.min(chunk.len())], "href=\"", "\"")
            .or_else(|| extract_between(chunk, "href=\"", "\""))
            .map(|(u, _)| u)
            .unwrap_or("");
        let Some((raw_title, after_title)) = extract_between(chunk, ">", "</a>") else {
            rest = &chunk[16..];
            continue;
        };
        let snippet = after_title
            .find("class=\"result__snippet\"")
            .and_then(|sp| extract_between(&after_title[sp..], ">", "</a>").or_else(|| extract_between(&after_title[sp..], ">", "</div>")))
            .map(|(sn, _)| decode_html_entities(sn))
            .unwrap_or_default();
        let real_url = resolve_ddg_href(href);
        let title = decode_html_entities(raw_title);
        if !title.is_empty() && real_url.starts_with("http") {
            let domain = crate::protocol::extract_domain(&real_url);
            out.push(WebResult {
                title,
                url: real_url,
                domain,
                snippet,
            });
        }
        rest = after_title;
    }
    out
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
            .map(|(u, _)| u.trim().to_string())
            .unwrap_or_default();
        let source = extract_between(item, "<source", "</source>")
            .and_then(|(s, _)| s.find('>').map(|p| decode_html_entities(&s[p + 1..])))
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
    let agent = make_agent(7);

    match resp.tab.as_str() {
        "images" => {
            let api = format!(
                "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=24&gsrsearch={enc}&prop=imageinfo&iiprop=url|size&iiurlwidth=480"
            );
            if let Ok(mut r) = agent.get(&api).header("User-Agent", UA).call() {
                if let Ok(val) = r.body_mut().read_json::<serde_json::Value>() {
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
                                resp.images.push(ImageResult {
                                    title,
                                    thumb_url: thumb.into(),
                                    image_url: full.into(),
                                    page_url: page.into(),
                                    width: w,
                                    height: h,
                                });
                            }
                        }
                    }
                }
            } else {
                resp.error = Some("Recherche d'images temporairement inaccessible.".into());
            }
        }
        "news" => {
            let hl = if lang_code == "en" { "en-US&gl=US&ceid=US:en" } else { "fr&gl=FR&ceid=FR:fr" };
            let url = format!("https://news.google.com/rss/search?q={enc}&hl={hl}");
            if let Ok(mut r) = agent.get(&url).header("User-Agent", UA).call() {
                if let Ok(xml) = r.body_mut().read_to_string() {
                    resp.news = parse_news_rss(&xml, 18);
                }
            } else {
                resp.error = Some("Flux d'actualités temporairement inaccessible.".into());
            }
        }
        "videos" => {
            let vq = url::form_urlencoded::byte_serialize(format!("{q} site:youtube.com").as_bytes()).collect::<String>();
            let url = format!("https://html.duckduckgo.com/html/?q={vq}");
            if let Ok(mut r) = agent.get(&url).header("User-Agent", UA).call() {
                if let Ok(html) = r.body_mut().read_to_string() {
                    for w in parse_ddg_html(&html, 16) {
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
                }
            } else {
                resp.error = Some("Recherche vidéo temporairement inaccessible.".into());
            }
        }
        "music" => {
            let url = format!("https://itunes.apple.com/search?term={enc}&media=music&entity=song&limit=18");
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
                }
            } else {
                resp.error = Some("Recherche musicale temporairement inaccessible.".into());
            }
        }
        _ => {
            // Web search via DuckDuckGo HTML (free, zero API key) + Wikipedia knowledge panel
            let ddg_url = format!("https://html.duckduckgo.com/html/?q={enc}&kl={}", if lang_code == "en" { "us-en" } else { "fr-fr" });
            if let Ok(mut r) = agent.get(&ddg_url).header("User-Agent", UA).call() {
                if let Ok(html) = r.body_mut().read_to_string() {
                    resp.web = parse_ddg_html(&html, 16);
                }
            } else {
                resp.error = Some("Moteur méta-recherche temporairement inaccessible — utilisez Google/Bing/Brave ci-dessus.".into());
            }

            let wiki_slug = q.replace(' ', "_");
            let wiki_enc = url::form_urlencoded::byte_serialize(wiki_slug.as_bytes()).collect::<String>().replace("%2F", "/");
            let wiki_url = format!("https://{lang_code}.wikipedia.org/api/rest_v1/page/summary/{wiki_enc}");
            if let Ok(mut wr) = agent.get(&wiki_url).header("User-Agent", "STRYXBrowser/0.10 (https://stryx.astraltechnologie.fr)").call() {
                if wr.status().as_u16() == 200 {
                    if let Ok(wval) = wr.body_mut().read_json::<serde_json::Value>() {
                        let wtype = wval.get("type").and_then(|v| v.as_str()).unwrap_or("");
                        let extract = wval.get("extract").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        if wtype != "disambiguation" && !extract.is_empty() {
                            resp.wiki = Some(WikiCard {
                                title: wval.get("title").and_then(|v| v.as_str()).unwrap_or(&q).to_string(),
                                description: wval.get("description").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                                extract,
                                url: wval.pointer("/content_urls/desktop/page").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                                thumbnail: wval.pointer("/thumbnail/source").and_then(|v| v.as_str()).map(|s| s.to_string()),
                            });
                        }
                    }
                }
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
    fn parses_ddg_and_news_snippets() {
        let sample_ddg = r#"<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fdoc">Example &amp; Docs</a><a class="result__snippet">Fast <b>browser</b> guide.</a>"#;
        let res = parse_ddg_html(sample_ddg, 5);
        assert_eq!(res.len(), 1);
        assert_eq!(res[0].title, "Example & Docs");
        assert_eq!(res[0].url, "https://example.com/doc");
        assert_eq!(res[0].snippet, "Fast browser guide.");

        let sample_rss = r#"<item><title><![CDATA[STRYX launch]]></title><link>https://stryx.astraltechnologie.fr</link><source url="https://astraltechnologie.fr">Astral</source><pubDate>Tue, 29 Dec 2026</pubDate></item>"#;
        let news = parse_news_rss(sample_rss, 5);
        assert_eq!(news.len(), 1);
        assert_eq!(news[0].source, "Astral");
        assert_eq!(news[0].title, "STRYX launch");
    }
}

