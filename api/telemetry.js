// Vercel Serverless Proxy -> Astral Hub Telemetry & Error Reports (strict opt-in)
// Reads STRYX_ASTRAL_TELEMETRY_KEY from Vercel Environment Variables (never exposed to browser/Git).
const HUB_BASE = "https://www.astraltechnologie.fr/api/services";
const ALLOWED_ORIGINS = new Set([
  "https://stryx.astraltechnologie.fr",
  "http://stryx.localhost",
  "http://localhost:3000",
]);

function applyCors(req, res) {
  const origin = String(req.headers.origin || "").trim().replace(/\/+$/, "");
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return {};
}

module.exports = async function handler(req, res) {
  applyCors(req, res);
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Méthode non autorisée." });
  }

  const serviceKey = (process.env.STRYX_ASTRAL_TELEMETRY_KEY || "").trim();
  if (!serviceKey) {
    return res.status(503).json({
      ok: false,
      configured: false,
      error:
        "Le service Télémétrie Astral Hub n'est pas encore configuré sur Vercel (ajoutez STRYX_ASTRAL_TELEMETRY_KEY).",
    });
  }

  const action = String((req.query && req.query.action) || "").trim().toLowerCase();
  const body = readJsonBody(req);
  if (!body) {
    return res.status(400).json({ ok: false, error: "JSON invalide." });
  }

  const headers = {
    "x-service-key": serviceKey,
    "Content-Type": "application/json",
  };

  try {
    let targetUrl = "";
    let payload = null;

    if (action === "error") {
      const msg = String(body.message || "").trim();
      if (!msg) {
        return res.status(400).json({ ok: false, error: "Description de l'erreur requise." });
      }
      targetUrl = `${HUB_BASE}/telemetry/error`;
      payload = {
        level: ["warning", "error", "critical", "fatal"].includes(body.level) ? body.level : "error",
        errorType: String(body.errorType || "UserReport").trim().slice(0, 80),
        message: msg.slice(0, 2000),
        stackTrace: body.stackTrace ? String(body.stackTrace).slice(0, 6000) : undefined,
        appVersion: body.appVersion ? String(body.appVersion).trim().slice(0, 40) : undefined,
        platform: body.platform ? String(body.platform).trim().slice(0, 60) : "windows-x64",
      };
    } else if (action === "event") {
      if (!body.consent || body.consent.analytics !== true) {
        return res.status(400).json({
          ok: false,
          error: "Consentement analytique explicite requis (opt-in strict).",
        });
      }
      const name = String(body.name || "").trim();
      if (!name) {
        return res.status(400).json({ ok: false, error: "name requis." });
      }
      targetUrl = `${HUB_BASE}/telemetry/event`;
      payload = {
        consent: { analytics: true },
        name: name.slice(0, 80),
        kind: body.kind === "page_view" ? "page_view" : "feature",
        appVersion: body.appVersion ? String(body.appVersion).trim().slice(0, 40) : undefined,
        platform: body.platform ? String(body.platform).trim().slice(0, 60) : "windows-x64",
      };
    } else {
      return res.status(400).json({ ok: false, error: "Action télémétrie invalide." });
    }

    const upstream = await fetch(targetUrl, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify(payload),
    });
    const data = await upstream.json().catch(() => ({ ok: false, error: "Réponse invalide du Hub." }));
    return res.status(upstream.status).json(data);
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err && err.name === "TimeoutError" ? "Astral Hub ne répond pas à temps." : "Impossible de joindre Astral Hub.",
    });
  }
}

