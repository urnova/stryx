use serde_json::Value;
use std::time::Duration;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

const SEP: &str = "\n[[STRYX_SEP_91827]]\n";

fn allowed_lang(lang: &str) -> &'static str {
    match lang.trim() {
        "fr" => "fr",
        "en" => "en",
        "es" => "es",
        "de" => "de",
        "it" => "it",
        "pt" => "pt",
        "ja" => "ja",
        "zh-CN" | "zh" => "zh-CN",
        "ru" => "ru",
        "ar" => "ar",
        "ko" => "ko",
        "nl" => "nl",
        _ => "fr",
    }
}

fn extract_google_text(json: &Value) -> String {
    let mut combined = String::new();
    if let Some(outer) = json.get(0).and_then(|v| v.as_array()) {
        for chunk in outer {
            if let Some(seg) = chunk.get(0).and_then(|v| v.as_str()) {
                combined.push_str(seg);
            }
        }
    }
    combined
}

fn post_google_translate(agent: &ureq::Agent, tl: &str, text: &str) -> Result<String, String> {
    let encoded_q: String = url::form_urlencoded::byte_serialize(text.as_bytes()).collect();
    let req_url = format!(
        "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl={tl}&dt=t"
    );
    let body_form = format!("q={encoded_q}");
    let mut resp = agent
        .post(&req_url)
        .header("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8")
        .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
        .send(body_form.as_str())
        .map_err(|e| format!("Service de traduction inaccessible ({e})"))?;

    let status = resp.status().as_u16();
    let body = resp
        .body_mut()
        .read_to_string()
        .map_err(|e| format!("Lecture réponse échouée ({e})"))?;
    if status >= 400 {
        return Err(format!("Service de traduction refusé (HTTP {status})"));
    }
    let json: Value =
        serde_json::from_str(&body).map_err(|e| format!("Réponse JSON invalide ({e})"))?;
    let out = extract_google_text(&json);
    if out.is_empty() && !text.trim().is_empty() {
        return Err("Réponse de traduction vide.".into());
    }
    Ok(out)
}

fn get_mymemory_fallback(agent: &ureq::Agent, tl: &str, text: &str) -> Result<String, String> {
    let encoded_q: String = url::form_urlencoded::byte_serialize(text.as_bytes()).collect();
    let req_url = format!(
        "https://api.mymemory.translated.net/get?q={encoded_q}&langpair=autodetect|{tl}"
    );
    let mut resp = agent
        .get(&req_url)
        .header("User-Agent", "STRYX-Browser/0.9.1")
        .call()
        .map_err(|e| format!("Fallback traduction inaccessible ({e})"))?;
    let body = resp
        .body_mut()
        .read_to_string()
        .map_err(|e| format!("Lecture fallback échouée ({e})"))?;
    let json: Value =
        serde_json::from_str(&body).map_err(|e| format!("JSON fallback invalide ({e})"))?;
    let tr = json
        .pointer("/responseData/translatedText")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if tr.is_empty() {
        return Err("Fallback traduction vide.".into());
    }
    Ok(tr)
}

/// Translate a batch of text snippets via Google Translate POST (no URL length limit),
/// with automatic MyMemory fallback if Google rate-limits (HTTP 429).
pub fn translate_batch(target_lang: &str, texts: &[String]) -> Result<Vec<String>, String> {
    if texts.is_empty() {
        return Ok(Vec::new());
    }
    let tl = allowed_lang(target_lang);
    let agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(12)))
        .tls_config(
            TlsConfig::builder()
                .provider(TlsProvider::NativeTls)
                .root_certs(RootCerts::PlatformVerifier)
                .build(),
        )
        .build()
        .new_agent();

    let joined = texts.join(SEP);
    if let Ok(combined) = post_google_translate(&agent, tl, &joined) {
        let normalized = combined
            .replace("[[ STRYX_SEP_91827 ]]", "[[STRYX_SEP_91827]]")
            .replace("[[STRYX_SEP_91827 ]]", "[[STRYX_SEP_91827]]")
            .replace("[[ STRYX_SEP_91827]]", "[[STRYX_SEP_91827]]")
            .replace("[[stryx_sep_91827]]", "[[STRYX_SEP_91827]]");

        let parts: Vec<String> = normalized
            .split("[[STRYX_SEP_91827]]")
            .map(|s| s.trim().to_string())
            .collect();

        if parts.len() == texts.len() {
            return Ok(parts);
        }
    }

    // Fallback: translate item by item (Google first, then MyMemory on HTTP 429/error)
    let mut single_out = Vec::with_capacity(texts.len());
    let mut any_ok = false;
    let mut last_err = String::new();
    for item in texts {
        match post_google_translate(&agent, tl, item)
            .or_else(|_| get_mymemory_fallback(&agent, tl, item))
        {
            Ok(tr) => {
                any_ok = true;
                single_out.push(tr.trim().to_string());
            }
            Err(e) => {
                last_err = e;
                single_out.push(item.clone());
            }
        }
    }
    if any_ok {
        Ok(single_out)
    } else {
        Err(if last_err.is_empty() {
            "Impossible de découper la traduction.".into()
        } else {
            last_err
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_supported_target_languages() {
        assert_eq!(allowed_lang("en"), "en");
        assert_eq!(allowed_lang("es"), "es");
        assert_eq!(allowed_lang("zh"), "zh-CN");
        assert_eq!(allowed_lang("invalid"), "fr");
    }

    #[test]
    fn translates_french_to_english_and_spanish_live() {
        let src = vec!["Bonjour le monde".to_string(), "Comment allez-vous ?".to_string()];
        let en = translate_batch("en", &src).expect("EN translation should succeed");
        assert_eq!(en.len(), 2);
        assert!(en[0].to_lowercase().contains("hello"), "got {:?}", en);
        let es = translate_batch("es", &src).expect("ES translation should succeed");
        assert_eq!(es.len(), 2);
        assert!(es[0].to_lowercase().contains("hola"), "got {:?}", es);
    }
}
