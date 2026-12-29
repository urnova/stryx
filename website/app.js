(function () {
  const WORDMARK_SVG = `<svg viewBox="0 0 380 56" fill="none" role="img" aria-label="STRYX">
    <path d="M12 6H64L59 16H19C15.5 16 14 17.6 14 19.8C14 22 15.6 23.2 19.5 23.2H47C56.5 23.2 62 28.4 62 36.8C62 45.2 55.6 50 45.2 50H2L7 40H44.5C48.8 40 50.8 38.6 50.8 36.4C50.8 34.1 48.8 32.8 44.5 32.8H18.5C8.5 32.8 3 27.6 3 19.6C3 11.4 8.5 6 12 6Z" fill="currentColor"/>
    <path d="M74 6H140L135 16H112.5V50H100.5V16H69L74 6Z" fill="currentColor"/>
    <path d="M150 6H197C207.8 6 214.5 12 214.5 21.2C214.5 28.4 210 33.4 202.8 35.4L215.5 50H200.5L189.2 36.2H162V50H150V6ZM162 15.8V26.8H194.2C199.4 26.8 202.4 24.7 202.4 21.2C202.4 17.8 199.4 15.8 194.2 15.8H162Z" fill="currentColor"/>
    <path d="M222 6H236L255.5 27.8L275 6H289L261.5 35.8V50H249.5V35.8L222 6Z" fill="currentColor"/>
    <path d="M298 6H313.5L331.5 22.8L349.5 6H365L340 28L366.5 50H350.5L331.5 33.2L312.5 50H296.5L323 28L298 6Z" fill="currentColor"/>
  </svg>`;

  document.getElementById("navWordmark").innerHTML = WORDMARK_SVG;
  document.getElementById("heroWordmark").innerHTML = WORDMARK_SVG;
  document.getElementById("mockWordmark").innerHTML = WORDMARK_SVG;

  // Live Interactive Mockup powered by upgraded StryxLiveStage (real art + WebGL2)
  const mockStage = document.getElementById("mockStage");
  const mockLive = new window.StryxLiveStage({
    skyCanvas: document.getElementById("mockSkyCanvas"),
    glCanvas: document.getElementById("mockGlCanvas"),
    fxCanvas: document.getElementById("mockFxCanvas"),
    theme: "anime-selene",
    accent: "#ffffff",
    shootingStars: true,
    homeBlink: true,
    cursorSparkles: true,
    compact: true,
    characterBasePath: "./assets/themes"
  });

  document.querySelectorAll("#themePills .pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#themePills .pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      const theme = pill.dataset.theme;
      mockStage.className = `mock-stage theme-${theme}`;
      mockLive.setOptions({ theme });
    });
  });

  // Accent Switcher
  const ACCENTS = ["#ffffff", "#7aa2ff", "#a78bfa", "#6ee7b7", "#f472b6", "#fbbf24"];
  const accentDots = document.getElementById("accentDots");
  function setAccent(hex) {
    const clean = hex.replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    document.documentElement.style.setProperty("--accent", hex);
    document.documentElement.style.setProperty("--accent-rgb", `${r}, ${g}, ${b}`);
    document.documentElement.style.setProperty("--accent-ink", lum > 0.58 ? "#07090d" : "#f8fafc");
    mockLive.setOptions({ accent: hex });
  }
  ACCENTS.forEach((hex, idx) => {
    const b = document.createElement("button");
    b.className = `accent-dot${idx === 0 ? " active" : ""}`;
    b.style.background = hex;
    b.title = hex;
    b.addEventListener("click", () => {
      document.querySelectorAll(".accent-dot").forEach((d) => d.classList.remove("active"));
      b.classList.add("active");
      setAccent(hex);
    });
    accentDots.appendChild(b);
  });

  // Resolve ONLY latest STABLE versioned installer for direct download (zero beta, zero notes, zero GitHub UI!)
  function fmtSize(bytes) {
    if (!bytes) return "";
    return `(${(bytes / 1048576).toFixed(1)} Mo)`;
  }

  fetch("https://api.github.com/repos/urnova/stryx/releases?per_page=15")
    .then((r) => (r.ok ? r.json() : null))
    .then((list) => {
      if (!Array.isArray(list)) return;
      const stable = list.find((r) => !r.draft && !r.prerelease);
      if (!stable) return;
      const ver = (stable.tag_name || "v0.10.2").replace(/^v/i, "");
      const assets = stable.assets || [];
      const setup = assets.find((a) => a.name.toLowerCase().endsWith(".exe"));
      if (!setup) return;

      document.getElementById("mockVersionPill").textContent = ver;
      document.getElementById("dlVersion").textContent = `v${ver}`;
      document.getElementById("dlFileName").innerHTML = `${setup.name} <span id="setupSize">${fmtSize(setup.size)}</span>`;
      document.getElementById("heroDlText").textContent = `Télécharger STRYX v${ver}`;

      const linkEl = document.getElementById("setupLink");
      const heroBtn = document.getElementById("heroDownloadBtn");
      linkEl.href = setup.browser_download_url;
      linkEl.setAttribute("download", setup.name);
      linkEl.textContent = `Télécharger ${setup.name}`;
      heroBtn.href = setup.browser_download_url;
      heroBtn.setAttribute("download", setup.name);
    })
    .catch(() => {});

  // Background twinkling starfield canvas
  const canvas = document.getElementById("starCanvas");
  const ctx = canvas.getContext("2d");
  let w = 0, h = 0, stars = [];
  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
    stars = Array.from({ length: 110 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.6 + Math.random() * 1.4,
      a: 0.15 + Math.random() * 0.55,
      s: 0.5 + Math.random() * 1.8,
      p: Math.random() * Math.PI * 2
    }));
  }
  resize();
  window.addEventListener("resize", resize);
  let t = 0;
  (function loop() {
    t += 0.016;
    ctx.clearRect(0, 0, w, h);
    for (const s of stars) {
      const alpha = s.a * (0.45 + 0.55 * Math.sin(t * s.s + s.p));
      ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(loop);
  })();

  // Minimal Cookie Banner + Clean Centered Support Eva Modal (no floating bubble clutter!)
  const cookieBanner = document.getElementById("cookieBanner");
  const supBackdrop = document.getElementById("supModalBackdrop");
  const evaChatView = document.getElementById("evaChatView");
  const evaTicketView = document.getElementById("evaTicketView");
  const evaClose = document.getElementById("evaClose");
  const footerSupportLink = document.getElementById("footerSupportLink");
  const evaEscalateBtn = document.getElementById("evaEscalateBtn");
  const evaBackToChat = document.getElementById("evaBackToChat");
  const evaHistory = [];
  const CONSENT_KEY = "stryx_web_analytics_consent";

  function getSavedConsent() {
    try { return localStorage.getItem(CONSENT_KEY); } catch (_) { return null; }
  }
  function setSavedConsent(val) {
    try { localStorage.setItem(CONSENT_KEY, val ? "1" : "0"); } catch (_) {}
    if (cookieBanner) cookieBanner.classList.add("hidden");
    if (consentCheck) consentCheck.checked = !!val;
    if (privStatus) privStatus.textContent = val ? "Statistiques anonymes activées." : "Refusé — aucune télémétrie envoyée.";
    if (val) {
      fetch("/api/telemetry?action=event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consent: { analytics: true },
          name: "website_opt_in",
          kind: "feature",
          appVersion: "web",
          platform: "web"
        })
      }).catch(() => {});
    }
  }
  function openSupModal(showTicket) {
    if (!supBackdrop) return;
    supBackdrop.classList.remove("hidden");
    if (evaChatView) evaChatView.classList.toggle("hidden", !!showTicket);
    if (evaTicketView) evaTicketView.classList.toggle("hidden", !showTicket);
  }
  function closeSupModal() {
    if (supBackdrop) supBackdrop.classList.add("hidden");
  }

  if (cookieBanner && getSavedConsent() === null) {
    cookieBanner.classList.remove("hidden");
  }
  const cAccept = document.getElementById("cookieAcceptBtn");
  const cRefuse = document.getElementById("cookieRefuseBtn");
  const cPrefs = document.getElementById("cookiePrefsBtn");
  if (cAccept) cAccept.addEventListener("click", () => setSavedConsent(true));
  if (cRefuse) cRefuse.addEventListener("click", () => setSavedConsent(false));
  if (cPrefs) cPrefs.addEventListener("click", () => openSupModal(false));

  if (evaClose) evaClose.addEventListener("click", closeSupModal);
  if (supBackdrop) {
    supBackdrop.addEventListener("click", (e) => {
      if (e.target === supBackdrop) closeSupModal();
    });
  }
  if (footerSupportLink) {
    footerSupportLink.addEventListener("click", (e) => {
      e.preventDefault();
      openSupModal(false);
    });
  }
  if (evaEscalateBtn) {
    evaEscalateBtn.addEventListener("click", () => {
      const subj = document.getElementById("evaTkSubject");
      const msg = document.getElementById("evaTkMsg");
      if (subj && !subj.value.trim()) subj.value = "Suite conversation Eva — STRYX";
      if (msg && !msg.value.trim() && evaHistory.length) {
        msg.value = evaHistory.map((m) => `${m.role === "user" ? "Vous" : "Eva"} : ${m.text}`).join("\n");
      }
      openSupModal(true);
    });
  }
  if (evaBackToChat) evaBackToChat.addEventListener("click", () => openSupModal(false));

  function pushEvaMsg(role, text) {
    const log = document.getElementById("evaLog");
    if (!log) return;
    const d = document.createElement("div");
    d.className = `eva-msg ${role}`;
    d.textContent = text;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
  }

  const evaChatForm = document.getElementById("evaChatForm");
  if (evaChatForm) {
    evaChatForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const inp = document.getElementById("evaChatInput");
      const status = document.getElementById("evaChatStatus");
      const msg = (inp.value || "").trim();
      if (!msg) return;
      inp.value = "";
      pushEvaMsg("user", msg);
      evaHistory.push({ role: "user", text: msg });
      if (status) status.textContent = "Eva réfléchit…";
      try {
        const resp = await fetch("/api/support?action=chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: msg, history: evaHistory.slice(-16) })
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && (data.reply || data.answer || data.message)) {
          const reply = data.reply || data.answer || data.message;
          pushEvaMsg("bot", reply);
          evaHistory.push({ role: "eva", text: reply });
          if (status) status.textContent = "";
        } else {
          if (status) status.textContent = data.error || "Support Eva temporairement indisponible.";
        }
      } catch (_) {
        if (status) status.textContent = "Impossible de joindre le support.";
      }
    });
  }

  const evaTkSubmit = document.getElementById("evaTkSubmit");
  if (evaTkSubmit) {
    evaTkSubmit.addEventListener("click", async () => {
      const status = document.getElementById("evaTkStatus");
      const subject = (document.getElementById("evaTkSubject").value || "").trim();
      const message = (document.getElementById("evaTkMsg").value || "").trim();
      if (!subject || !message) {
        if (status) status.textContent = "Sujet et message requis.";
        return;
      }
      if (status) status.textContent = "Envoi du ticket…";
      try {
        const resp = await fetch("/api/support?action=ticket", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userName: (document.getElementById("evaTkName").value || "").trim(),
            userEmail: (document.getElementById("evaTkEmail").value || "").trim(),
            subject,
            message,
            evaTranscript: evaHistory.slice(-24),
            appVersion: "web",
            platform: "web"
          })
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.ok) {
          document.getElementById("evaTkSubject").value = "";
          document.getElementById("evaTkMsg").value = "";
          if (status) status.textContent = `Ticket ouvert (#${String(data.ticketId || "").slice(-8)}).`;
        } else {
          if (status) status.textContent = data.error || "Impossible d'ouvrir le ticket.";
        }
      } catch (_) {
        if (status) status.textContent = "Impossible de joindre le support.";
      }
    });
  }

  const consentCheck = document.getElementById("evaConsentCheck");
  const privStatus = document.getElementById("evaPrivacyStatus");
  if (consentCheck) {
    consentCheck.checked = getSavedConsent() === "1";
    consentCheck.addEventListener("change", () => setSavedConsent(!!consentCheck.checked));
  }
})();
