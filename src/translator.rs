use serde_json::Value;
use std::time::Duration;
use ureq::tls::{TlsConfig, TlsProvider};

const SEP: &str = "\n[[STRYX_TR_SEP]]\n";

/// Translate a batch of text snippets via Google Translate public endpoint (no API key required).
/// Runs strictly in a background thread in Rust to avoid all CORS / CSP limits inside web pages.
pub fn translate_batch(target_lang: &str, texts: &[String]) -> Result<Vec<String>, String> {
    if texts.is_empty() {
        return Ok(Vec::new());
    }
    let tl = match target_lang {
        "fr" | "en" | "es" | "de" | "it" | "pt" | "ja" | "zh-CN" | "ru" | "ar" | "ko" | "nl" => {
            target_lang
        }
        _ => "fr",
    };

    let joined = texts.join(SEP);
    let encoded_q: String = url::form_urlencoded::byte_serialize(joined.as_bytes()).collect();
    let req_url = format!(
        "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl={tl}&dt=t&q={encoded_q}"
    );

    let agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(10)))
        .tls_config(TlsConfig::builder().provider(TlsProvider::NativeTls).build())
        .build()
        .new_agent();

    let mut resp = agent
        .get(&req_url)
        .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
        .call()
        .map_err(|e| format!("Traduction indisponible : {e}"))?;

    let body = resp
        .body_mut()
        .read_to_string()
        .map_err(|e| format!("Lecture réponse traduction : {e}"))?;

    let json: Value =
        serde_json::from_str(&body).map_err(|e| format!("Réponse JSON traduction invalide : {e}"))?;

    let mut combined = String::new();
    if let Some(outer) = json.get(0).and_then(|v| v.as_array()) {
        for chunk in outer {
            if let Some(seg) = chunk.get(0).and_then(|v| v.as_str()) {
                combined.push_str(seg);
            }
        }
    }

    // Split back by separator (tolerant to whitespace tweaks inserted by the translator)
    let normalized = combined
        .replace("[[ STRYX_TR_SEP ]]", "[[STRYX_TR_SEP]]")
        .replace("[[STRYX_TR_SEP ]]", "[[STRYX_TR_SEP]]")
        .replace("[[ STRYX_TR_SEP]]", "[[STRYX_TR_SEP]]");
    let parts: Vec<String> = normalized
        .split("[[STRYX_TR_SEP]]")
        .map(|s| s.trim().to_string())
        .collect();

    if parts.len() == texts.len() {
        return Ok(parts);
    }

    // Fallback: translate one-by-one if separator count shifted
    let mut single_out = Vec::with_capacity(texts.len());
    for item in texts {
        let eq: String = url::form_urlencoded::byte_serialize(item.as_bytes()).collect();
        let u = format!(
            "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl={tl}&dt=t&q={eq}"
        );
        if let Ok(mut r) = agent.get(&u).call() {
            if let Ok(b) = r.body_mut().read_to_string() {
                if let Ok(v) = serde_json::from_str::<Value>(&b) {
                    let mut acc = String::new();
                    if let Some(arr) = v.get(0).and_then(|x| x.as_array()) {
                        for c in arr {
                            if let Some(s) = c.get(0).and_then(|x| x.as_str()) {
                                acc.push_str(s);
                            }
                        }
                    }
                    if !acc.is_empty() {
                        single_out.push(acc);
                        continue;
                    }
                }
            }
        }
        single_out.push(item.clone());
    }
    Ok(single_out)
}

