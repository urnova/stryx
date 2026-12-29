// Vercel Serverless Proxy -> Astral Hub Support (Eva + Tickets humains)
// Reads STRYX_ASTRAL_SUPPORT_KEY from Vercel Environment Variables (never exposed to browser/Git).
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
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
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

  const serviceKey = (process.env.STRYX_ASTRAL_SUPPORT_KEY || "").trim();
  if (!serviceKey) {
    return res.status(503).json({
      ok: false,
      configured: false,
      error:
        "Le service Support Astral Hub n'est pas encore configuré sur Vercel (ajoutez STRYX_ASTRAL_SUPPORT_KEY).",
    });
  }

  const action = String((req.query && req.query.action) || "").trim().toLowerCase();
  const headers = {
    "x-service-key": serviceKey,
    "Content-Type": "application/json",
  };

  try {
    let targetUrl = "";
    let init = { method: req.method, headers, signal: AbortSignal.timeout(15000) };

    if (req.method === "GET" && action === "config") {
      targetUrl = `${HUB_BASE}/config`;
    } else if (req.method === "POST" && action === "chat") {
      const body = readJsonBody(req);
      if (!body || !String(body.message || "").trim()) {
        return res.status(400).json({ ok: false, error: "Message requis." });
      }
      targetUrl = `${HUB_BASE}/support/chat`;
      init.body = JSON.stringify({
        message: String(body.message).trim().slice(0, 2000),
        history: Array.isArray(body.history) ? body.history.slice(-16) : [],
      });
    } else if (req.method === "POST" && action === "ticket") {
      const body = readJsonBody(req);
      if (!body || !String(body.subject || "").trim() || !String(body.message || "").trim()) {
        return res.status(400).json({ ok: false, error: "Sujet et message requis." });
      }
      targetUrl = `${HUB_BASE}/support/ticket`;
      init.body = JSON.stringify({
        userName: String(body.userName || "Utilisateur STRYX").trim().slice(0, 100),
        userEmail: body.userEmail ? String(body.userEmail).trim().slice(0, 140) : undefined,
        subject: String(body.subject).trim().slice(0, 180),
        message: String(body.message).trim().slice(0, 4000),
        evaTranscript: Array.isArray(body.evaTranscript) ? body.evaTranscript.slice(-24) : undefined,
        appVersion: body.appVersion ? String(body.appVersion).trim().slice(0, 40) : undefined,
        platform: body.platform ? String(body.platform).trim().slice(0, 60) : "windows-x64",
      });
    } else if (req.method === "GET" && action === "ticket") {
      const id = String((req.query && req.query.id) || "").trim();
      const token = String((req.query && req.query.token) || "").trim();
      if (!id || !token) {
        return res.status(400).json({ ok: false, error: "id et token requis." });
      }
      targetUrl = `${HUB_BASE}/support/ticket?id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`;
    } else if (req.method === "POST" && action === "reply") {
      const body = readJsonBody(req);
      if (
        !body ||
        !String(body.ticketId || body.id || "").trim() ||
        !String(body.trackingToken || body.token || "").trim() ||
        !String(body.message || "").trim()
      ) {
        return res.status(400).json({ ok: false, error: "ticketId, trackingToken et message requis." });
      }
      targetUrl = `${HUB_BASE}/support/ticket/reply`;
      init.body = JSON.stringify({
        ticketId: String(body.ticketId || body.id).trim(),
        trackingToken: String(body.trackingToken || body.token).trim(),
        message: String(body.message).trim().slice(0, 4000),
      });
    } else {
      return res.status(400).json({ ok: false, error: "Action support invalide." });
    }

    const upstream = await fetch(targetUrl, init);
    const data = await upstream.json().catch(() => ({ ok: false, error: "Réponse invalide du Hub." }));
    return res.status(upstream.status).json(data);
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err && err.name === "TimeoutError" ? "Astral Hub ne répond pas à temps." : "Impossible de joindre Astral Hub.",
    });
  }
}

