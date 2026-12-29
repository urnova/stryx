use crate::updater::http_agent;
use serde_json::{json, Value};

pub const SUPPORT_API_URL: &str = "https://stryx.astraltechnologie.fr/api/support";
pub const TELEMETRY_API_URL: &str = "https://stryx.astraltechnologie.fr/api/telemetry";

fn sanitize_field(raw: &str, max_chars: usize) -> String {
    raw.trim().chars().take(max_chars).collect()
}

pub fn build_opt_in_event_payload(consent: bool, name: &str, kind: &str, app_version: &str) -> Option<Value> {
    if !consent {
        return None;
    }
    let clean_name = sanitize_field(name, 80);
    if clean_name.is_empty() {
        return None;
    }
    let clean_kind = if kind == "page_view" { "page_view" } else { "feature" };
    Some(json!({
        "consent": { "analytics": true },
        "name": clean_name,
        "kind": clean_kind,
        "appVersion": sanitize_field(app_version, 40),
        "platform": "windows-x64",
    }))
}

pub fn build_error_payload(error_type: &str, message: &str, stack_trace: &str, app_version: &str) -> Option<Value> {
    let clean_msg = sanitize_field(message, 2000);
    if clean_msg.is_empty() {
        return None;
    }
    let clean_type = {
        let t = sanitize_field(error_type, 80);
        if t.is_empty() { "UserReport".to_string() } else { t }
    };
    let clean_stack = sanitize_field(stack_trace, 6000);
    let mut obj = json!({
        "level": "error",
        "errorType": clean_type,
        "message": clean_msg,
        "appVersion": sanitize_field(app_version, 40),
        "platform": "windows-x64",
    });
    if !clean_stack.is_empty() {
        obj["stackTrace"] = json!(clean_stack);
    }
    Some(obj)
}

fn format_http_error(err: ureq::Error, service_label: &str) -> String {
    let raw = err.to_string();
    if raw.contains("404") {
        format!("{service_label} inaccessible (HTTP 404) — vérifiez que Root Directory est vide (`.`) sur le projet Vercel `stryx.astraltechnologie.fr` afin que `/api/*` soit déployé.")
    } else if raw.contains("503") {
        format!("{service_label} non configuré (HTTP 503) — ajoutez la variable d'environnement Astral Hub correspondante sur Vercel.")
    } else {
        format!("Connexion {service_label} impossible : {raw}")
    }
}

fn post_json(url: &str, body: &Value) -> Value {
    let agent = http_agent();
    let encoded = serde_json::to_string(body).unwrap_or_else(|_| "{}".into());
    match agent
        .post(url)
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .send(encoded.as_str())
    {
        Ok(mut resp) => {
            let txt = resp.body_mut().read_to_string().unwrap_or_default();
            serde_json::from_str::<Value>(&txt).unwrap_or_else(|_| {
                json!({ "ok": false, "error": "Réponse invalide du serveur Support." })
            })
        }
        Err(e) => {
            json!({ "ok": false, "error": format_http_error(e, "Support Astral Hub") })
        }
    }
}

fn get_json(url: &str) -> Value {
    let agent = http_agent();
    match agent.get(url).header("Accept", "application/json").call() {
        Ok(mut resp) => {
            let txt = resp.body_mut().read_to_string().unwrap_or_default();
            serde_json::from_str::<Value>(&txt).unwrap_or_else(|_| {
                json!({ "ok": false, "error": "Réponse invalide du serveur Support." })
            })
        }
        Err(e) => {
            let raw = e.to_string();
            let code = if raw.contains("404") { 404 } else if raw.contains("503") { 503 } else { 0 };
            json!({ "ok": false, "httpStatus": code, "error": format_http_error(e, "Support Astral Hub") })
        }
    }
}

pub fn check_hub_config() -> Value {
    get_json(&format!("{SUPPORT_API_URL}?action=config"))
}

pub fn chat_with_eva(message: &str, history: Vec<Value>) -> Value {
    let msg = sanitize_field(message, 2000);
    if msg.is_empty() {
        return json!({ "ok": false, "error": "Message vide." });
    }
    let capped: Vec<Value> = history.into_iter().rev().take(16).rev().collect();
    post_json(
        &format!("{SUPPORT_API_URL}?action=chat"),
        &json!({ "message": msg, "history": capped }),
    )
}

pub fn create_ticket(
    name: &str,
    email: &str,
    subject: &str,
    message: &str,
    eva_transcript: Vec<Value>,
    app_version: &str,
) -> Value {
    let clean_sub = sanitize_field(subject, 180);
    let clean_msg = sanitize_field(message, 4000);
    if clean_sub.is_empty() || clean_msg.is_empty() {
        return json!({ "ok": false, "error": "Sujet et description requis." });
    }
    let clean_name = {
        let n = sanitize_field(name, 100);
        if n.is_empty() { "Utilisateur STRYX".to_string() } else { n }
    };
    let clean_email = sanitize_field(email, 140);
    let mut payload = json!({
        "userName": clean_name,
        "subject": clean_sub,
        "message": clean_msg,
        "appVersion": sanitize_field(app_version, 40),
        "platform": "windows-x64",
    });
    if !clean_email.is_empty() {
        payload["userEmail"] = json!(clean_email);
    }
    if !eva_transcript.is_empty() {
        let capped: Vec<Value> = eva_transcript.into_iter().rev().take(24).rev().collect();
        payload["evaTranscript"] = json!(capped);
    }
    post_json(&format!("{SUPPORT_API_URL}?action=ticket"), &payload)
}

pub fn get_ticket(id: &str, token: &str) -> Value {
    let clean_id = sanitize_field(id, 120);
    let clean_tok = sanitize_field(token, 160);
    if clean_id.is_empty() || clean_tok.is_empty() {
        return json!({ "ok": false, "error": "Identifiant et jeton requis." });
    }
    let q = url::form_urlencoded::Serializer::new(String::new())
        .append_pair("action", "ticket")
        .append_pair("id", &clean_id)
        .append_pair("token", &clean_tok)
        .finish();
    get_json(&format!("{SUPPORT_API_URL}?{q}"))
}

pub fn reply_ticket(id: &str, token: &str, message: &str) -> Value {
    let clean_id = sanitize_field(id, 120);
    let clean_tok = sanitize_field(token, 160);
    let clean_msg = sanitize_field(message, 4000);
    if clean_id.is_empty() || clean_tok.is_empty() || clean_msg.is_empty() {
        return json!({ "ok": false, "error": "Champs requis manquants." });
    }
    post_json(
        &format!("{SUPPORT_API_URL}?action=reply"),
        &json!({
            "ticketId": clean_id,
            "trackingToken": clean_tok,
            "message": clean_msg,
        }),
    )
}

pub fn report_error(error_type: &str, message: &str, stack_trace: &str, app_version: &str) -> Value {
    let Some(payload) = build_error_payload(error_type, message, stack_trace, app_version) else {
        return json!({ "ok": false, "error": "Description du bug requise." });
    };
    post_json(&format!("{TELEMETRY_API_URL}?action=error"), &payload)
}

pub fn send_opt_in_event(consent: bool, name: &str, kind: &str, app_version: &str) -> bool {
    let Some(payload) = build_opt_in_event_payload(consent, name, kind, app_version) else {
        return false;
    };
    let res = post_json(&format!("{TELEMETRY_API_URL}?action=event"), &payload);
    res.get("ok").and_then(|v| v.as_bool()).unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opt_in_event_requires_explicit_consent() {
        assert!(build_opt_in_event_payload(false, "app_launch", "feature", "0.9.12").is_none());
        assert!(build_opt_in_event_payload(true, "   ", "feature", "0.9.12").is_none());
        let p = build_opt_in_event_payload(true, "app_launch", "invalid", "0.9.12").unwrap();
        assert_eq!(p["consent"]["analytics"], true);
        assert_eq!(p["kind"], "feature");
        assert_eq!(p["platform"], "windows-x64");
    }

    #[test]
    fn error_payload_sanitizes_and_caps_fields() {
        assert!(build_error_payload("Bug", "   ", "", "0.9.12").is_none());
        let long_msg = "x".repeat(3000);
        let p = build_error_payload("", &long_msg, "  line1  ", "0.9.12").unwrap();
        assert_eq!(p["errorType"], "UserReport");
        assert_eq!(p["message"].as_str().unwrap().len(), 2000);
        assert_eq!(p["stackTrace"], "line1");
    }
}

