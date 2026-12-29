(function () {
  if (window.__STRYX_PAGE_TOOLS_LOADED) return;
  window.__STRYX_PAGE_TOOLS_LOADED = true;

  const host = (location.hostname || "").toLowerCase();
  if (!host || host === "stryx.localhost") return;

  function send(payload) {
    try {
      if (window.ipc && typeof window.ipc.postMessage === "function") {
        window.ipc.postMessage(JSON.stringify(payload));
      }
    } catch (_) {}
  }

  // Close STRYX popup windows on Escape or outside interaction
  document.addEventListener("pointerdown", () => {
    send({ type: "close_panel" });
  }, true);

  // === 1. Find in Page (Ctrl+F) ===
  let findBar = null;
  let findCountEl = null;
  let findInput = null;

  function ensureFindBar() {
    if (findBar) return findBar;
    findBar = document.createElement("div");
    findBar.id = "stryx-find-bar";
    findBar.style.cssText = [
      "position:fixed", "top:12px", "right:16px", "z-index:2147483646",
      "display:flex", "align-items:center", "gap:6px",
      "padding:6px 8px 6px 12px", "border-radius:12px",
      "background:rgba(24,25,29,0.97)", "color:#f1f2f5",
      "border:1px solid rgba(255,255,255,0.14)",
      "box-shadow:0 14px 36px rgba(0,0,0,0.62)",
      "font-family:'Segoe UI',system-ui,sans-serif", "font-size:13px"
    ].join(";");

    findInput = document.createElement("input");
    findInput.type = "text";
    findInput.placeholder = "Rechercher dans la page…";
    findInput.style.cssText = "width:210px;background:transparent;border:none;outline:none;color:#fff;font-size:13px;";

    findCountEl = document.createElement("span");
    findCountEl.style.cssText = "font-size:11.5px;color:#9a9ca5;min-width:44px;text-align:center;";
    findCountEl.textContent = "0 / 0";

    const mkBtn = (txt, title, fn) => {
      const b = document.createElement("button");
      b.textContent = txt; b.title = title;
      b.style.cssText = "width:26px;height:26px;border-radius:7px;background:rgba(255,255,255,0.07);border:none;color:#e4e5ea;cursor:pointer;font-size:13px;";
      b.onclick = fn;
      return b;
    };

    const runFind = (backwards) => {
      const q = (findInput.value || "").trim();
      if (!q) { findCountEl.textContent = "0 / 0"; return; }
      const bodyText = (document.body && document.body.innerText) || "";
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      const matches = bodyText.match(re);
      const total = matches ? matches.length : 0;
      const found = window.find(q, false, !!backwards, true, false, false, false);
      findCountEl.textContent = total ? (found ? `${total} trouvé${total > 1 ? "s" : ""}` : "0 / " + total) : "0 / 0";
      findCountEl.style.color = total ? "#d1fae5" : "#fca5a5";
    };

    findInput.addEventListener("input", () => runFind(false));
    findInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); runFind(e.shiftKey); }
      else if (e.key === "Escape") { e.preventDefault(); closeFind(); }
    });

    const closeFind = () => {
      if (findBar) findBar.remove();
      findBar = null;
    };

    findBar.appendChild(findInput);
    findBar.appendChild(findCountEl);
    findBar.appendChild(mkBtn("↑", "Précédent (Shift+Enter)", () => runFind(true)));
    findBar.appendChild(mkBtn("↓", "Suivant (Enter)", () => runFind(false)));
    findBar.appendChild(mkBtn("×", "Fermer (Échap)", closeFind));
    (document.body || document.documentElement).appendChild(findBar);
    return findBar;
  }

  window.__stryxOpenFind = function () {
    ensureFindBar();
    setTimeout(() => { findInput.focus(); findInput.select(); }, 20);
  };

  document.addEventListener("keydown", (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && !e.shiftKey && (e.key || "").toLowerCase() === "f") {
      e.preventDefault();
      window.__stryxOpenFind();
    } else if (ctrl && e.shiftKey && (e.key || "").toLowerCase() === "s") {
      e.preventDefault();
      send({ type: "capture_screenshot" });
    }
  }, true);

  // === 2. Built-in Page Translation (Rust POST backend — honest errors & language persistence) ===
  const originalTexts = new Map();
  const pendingBatches = new Map();
  let batchSeq = 1;
  let trBar = null;
  let activeLang = null;
  let activeRunId = 0;

  const LANGS = [
    ["fr", "Français"],
    ["en", "English"],
    ["es", "Español"],
    ["de", "Deutsch"],
    ["it", "Italiano"],
    ["pt", "Português"],
    ["ja", "日本語"],
    ["zh-CN", "中文"],
    ["ru", "Русский"],
    ["nl", "Nederlands"]
  ];

  function showTranslateBar(lang, statusText, isError) {
    if (!trBar) {
      trBar = document.createElement("div");
      trBar.id = "stryx-translate-bar";
      trBar.style.cssText = [
        "position:fixed", "top:12px", "right:16px", "z-index:2147483645",
        "display:flex", "align-items:center", "gap:8px",
        "padding:7px 10px 7px 14px", "border-radius:12px",
        "background:rgba(24,25,29,0.97)", "color:#f1f2f5",
        "border:1px solid rgba(255,255,255,0.14)",
        "box-shadow:0 14px 36px rgba(0,0,0,0.62)",
        "font-family:'Segoe UI',system-ui,sans-serif", "font-size:12.5px"
      ].join(";");
      (document.body || document.documentElement).appendChild(trBar);
    }
    while (trBar.firstChild) trBar.removeChild(trBar.firstChild);

    const lbl = document.createElement("span");
    lbl.textContent = statusText || `Traduit (${lang.toUpperCase()})`;
    lbl.style.fontWeight = "600";
    lbl.style.color = isError ? "#fca5a5" : "#f1f2f5";

    const sel = document.createElement("select");
    sel.style.cssText = "background:#141519;color:#fff;border:1px solid rgba(255,255,255,0.16);border-radius:6px;padding:3px 6px;font-size:12px;";
    for (const [code, name] of LANGS) {
      const o = document.createElement("option");
      o.value = code; o.textContent = name;
      if (code === lang) o.selected = true;
      sel.appendChild(o);
    }
    sel.onchange = () => {
      const next = sel.value;
      activeLang = next;
      // Persist user's chosen translation language across tabs & future clicks!
      send({ type: "update_settings", patch: { translate_target_lang: next } });
      window.__stryxTranslatePage(next, true);
    };

    const origBtn = document.createElement("button");
    origBtn.textContent = "Original";
    origBtn.style.cssText = "padding:4px 10px;border-radius:7px;background:rgba(255,255,255,0.09);border:none;color:#fff;cursor:pointer;font-size:12px;";
    origBtn.onclick = () => {
      activeRunId++;
      pendingBatches.clear();
      restoreOriginal();
      activeLang = null;
      if (trBar) { trBar.remove(); trBar = null; }
    };

    const closeBtn = document.createElement("button");
    closeBtn.textContent = "×";
    closeBtn.title = "Fermer (conserve la traduction)";
    closeBtn.style.cssText = "width:24px;height:24px;border-radius:6px;background:transparent;border:none;color:#9a9ca5;cursor:pointer;font-size:14px;";
    closeBtn.onclick = () => {
      if (trBar) { trBar.remove(); trBar = null; }
    };

    trBar.appendChild(lbl);
    trBar.appendChild(sel);
    trBar.appendChild(origBtn);
    trBar.appendChild(closeBtn);
  }

  function restoreOriginal() {
    for (const [node, txt] of originalTexts.entries()) {
      if (node && node.parentNode) node.nodeValue = txt;
    }
    originalTexts.clear();
  }

  function collectTextNodes() {
    // Include previously translated nodes (we read their saved original text!)
    const out = [];
    if (!document.body) return out;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        const tag = p.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "CODE" || tag === "PRE" || tag === "TEXTAREA" || tag === "INPUT") return NodeFilter.FILTER_REJECT;
        if (p.closest("#stryx-translate-bar, #stryx-find-bar")) return NodeFilter.FILTER_REJECT;
        const raw = originalTexts.has(node) ? originalTexts.get(node) : node.nodeValue;
        const t = (raw || "").trim();
        if (t.length < 2 || /^[\d\s.,:/\-+!?()•·]+$/.test(t)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode()) && out.length < 260) {
      out.push(n);
    }
    return out;
  }

  window.__stryxTranslatePage = function (targetLang, forceRetranslate) {
    const lang = targetLang || activeLang || "fr";
    // If already open & user clicked toolbar icon again without specifying a new lang, simply show bar
    if (!forceRetranslate && trBar && activeLang === lang && originalTexts.size > 0) {
      return;
    }
    activeLang = lang;
    const runId = ++activeRunId;
    pendingBatches.clear();

    const nodes = collectTextNodes();
    if (!nodes.length) {
      showTranslateBar(lang, "Aucun texte à traduire", true);
      return;
    }
    showTranslateBar(lang, `Traduction (${lang.toUpperCase()})…`, false);

    // Chunk by node count (16 max) AND character count (1400 max) for fast reliable POST batches
    const chunks = [];
    let cur = [];
    let curLen = 0;
    for (const node of nodes) {
      if (!originalTexts.has(node)) originalTexts.set(node, node.nodeValue);
      const src = (originalTexts.get(node) || "").trim();
      if (cur.length > 0 && (cur.length >= 16 || curLen + src.length > 1400)) {
        chunks.push(cur);
        cur = [];
        curLen = 0;
      }
      cur.push({ node, src });
      curLen += src.length + 24;
    }
    if (cur.length) chunks.push(cur);

    let remaining = chunks.length;
    let okCount = 0;
    let errMsg = "";
    for (const ch of chunks) {
      const bid = batchSeq++;
      pendingBatches.set(bid, {
        runId,
        nodes: ch.map((c) => c.node),
        lang,
        onDone: (ok, err) => {
          if (runId !== activeRunId) return;
          if (ok) okCount++;
          else if (err && !errMsg) errMsg = err;
          remaining--;
          if (remaining <= 0) {
            if (okCount === 0) {
              showTranslateBar(lang, errMsg || "Traduction indisponible", true);
            } else {
              showTranslateBar(lang, `Traduit en ${lang.toUpperCase()}`, false);
            }
          }
        }
      });
      send({
        type: "translate_page_batch",
        tabId: window.__STRYX_TAB_ID || 0,
        targetLang: lang,
        batchId: bid,
        texts: ch.map((c) => c.src)
      });
    }
  };

  window.__stryxApplyTranslation = function (batchId, ok, translatedList, err) {
    const entry = pendingBatches.get(batchId);
    if (!entry) return;
    pendingBatches.delete(batchId);
    if (entry.runId !== activeRunId) return;
    if (ok && Array.isArray(translatedList)) {
      entry.nodes.forEach((node, idx) => {
        if (node && node.parentNode && typeof translatedList[idx] === "string" && translatedList[idx].trim()) {
          node.nodeValue = translatedList[idx];
        }
      });
    }
    entry.onDone(!!ok, err || "");
  };

  // === 3. Picture-in-Picture 1-click ===
  window.__stryxTogglePiP = async function () {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return;
      }
      const vids = Array.from(document.querySelectorAll("video"));
      const v = vids.find((el) => !el.paused && el.readyState >= 2) || vids[0];
      if (v) await v.requestPictureInPicture();
    } catch (_) {}
  };

  // === 4. Real Google Account Detection (photo, display name, email, multi-accounts) ===
  function isGoogleFamilyHost() {
    return (
      host.includes("google.") ||
      host.endsWith("youtube.com") ||
      host.includes("music.youtube.com")
    );
  }

  function cleanGoogleName(raw, email) {
    let s = String(raw || "").trim();
    s = s.replace(/^(Compte\s+Google|Google\s+Account)\s*:?\s*/i, "");
    s = s.replace(/\s*,\s*(Abonnement|Google\s+One|Google\s+AI|Membre|Subscription|Plan|Offre).*$/i, "");
    s = s.replace(/\([\w.+-]+@[\w.-]+\.[a-z]{2,}\)/gi, "");
    s = s.replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "");
    s = s.replace(/^[,\s:()\-]+|[,\s:()\-]+$/g, "").trim();
    if (!s || s.length >= 64 || /^(ouvrir|open|menu|param)/i.test(s)) {
      if (email && email.includes("@")) return email.split("@")[0];
      return "";
    }
    return s;
  }

  function isRealGoogleAvatar(src) {
    if (!src || !/^https?:\/\//i.test(src)) return false;
    const lc = src.toLowerCase();
    if (lc.includes("gstatic.com") || lc.includes("googleone") || lc.includes("ring") || lc.includes("badge") || lc.includes(".svg") || lc.includes("default-user")) {
      return false;
    }
    return lc.includes("googleusercontent.com/ogw/") || lc.includes("googleusercontent.com/a/") || lc.includes("googleusercontent.com/a-/") || lc.includes("lh3.googleusercontent.com/");
  }

  function upgradeAvatarUrl(src) {
    let u = src.startsWith("//") ? "https:" + src : src;
    if (/=s\d+(-[a-z-]+)?$/i.test(u)) {
      u = u.replace(/=s\d+(-[a-z-]+)?$/i, "=s96-c");
    }
    return u;
  }

  function extractAccountsFromDom() {
    const out = [];
    const seen = new Set();
    const candidates = document.querySelectorAll(
      'a[href*="SignOutOptions"], button[aria-label*="Google" i], a[aria-label*="Google" i], #avatar-btn'
    );
    for (const el of candidates) {
      const label = (el.getAttribute("aria-label") || el.getAttribute("title") || "").trim();
      const emailMatch = label.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
      const email = emailMatch ? emailMatch[0] : "";
      let avatar = "";
      const imgs = el.querySelectorAll("img");
      for (const img of imgs) {
        const s = (img.currentSrc || img.src || "").trim();
        if (isRealGoogleAvatar(s)) {
          avatar = upgradeAvatarUrl(s);
          break;
        }
      }
      const name = cleanGoogleName(label, email);
      if ((email || avatar) && !seen.has(email || avatar)) {
        seen.add(email || avatar);
        out.push({ name, email, avatar_url: avatar, auth_index: out.length });
      }
    }
    if (!out.length) {
      const allImgs = document.querySelectorAll('img[src*="googleusercontent.com/a/"], img[src*="googleusercontent.com/a-/"], img[src*="googleusercontent.com/ogw/"]');
      for (const img of allImgs) {
        const s = (img.currentSrc || img.src || "").trim();
        if (isRealGoogleAvatar(s)) {
          out.push({ name: "", email: "", avatar_url: upgradeAvatarUrl(s), auth_index: 0 });
          break;
        }
      }
    }
    return out;
  }

  window.__stryxProbeGoogleAccounts = async function () {
    if (!isGoogleFamilyHost()) return;
    let found = [];
    if (host.includes("google.")) {
      try {
        const resp = await fetch(
          "https://accounts.google.com/ListAccounts?gpsia=1&source=ogb&mo=1&origin=" +
            encodeURIComponent(location.origin),
          { credentials: "include" }
        );
        if (resp.ok) {
          const text = await resp.text();
          const jsonText = text.replace(/^\)\]\}'\s*/, "");
          const data = JSON.parse(jsonText);
          if (Array.isArray(data) && Array.isArray(data[1])) {
            data[1].forEach((entry, idx) => {
              if (!Array.isArray(entry)) return;
              const email = typeof entry[3] === "string" ? entry[3] : "";
              const name = cleanGoogleName(typeof entry[2] === "string" ? entry[2] : "", email);
              let avatar = typeof entry[4] === "string" ? entry[4] : "";
              if (avatar.startsWith("//")) avatar = "https:" + avatar;
              avatar = isRealGoogleAvatar(avatar) ? upgradeAvatarUrl(avatar) : "";
              if (email || avatar) {
                found.push({ name, email, avatar_url: avatar, auth_index: idx });
              }
            });
          }
        }
      } catch (_) {}
    }
    const domFound = extractAccountsFromDom();
    if (!found.length) {
      found = domFound;
    } else if (domFound.length) {
      // Backfill cleaner avatar URL from live header DOM if ListAccounts returned empty/invalid
      const domAv = (domFound.find((d) => d.avatar_url) || {}).avatar_url || "";
      if (domAv && !found[0].avatar_url) found[0].avatar_url = domAv;
    }
    if (found.length) {
      send({ type: "google_accounts_detected", accounts: found });
    }
  };

  // Only auto-probe once on primary Google account/search hosts (never spam every Google subdomain tab!)
  if (
    host === "myaccount.google.com" ||
    host === "accounts.google.com" ||
    host.startsWith("www.google.")
  ) {
    setTimeout(() => window.__stryxProbeGoogleAccounts(), 2200);
  }
})();
