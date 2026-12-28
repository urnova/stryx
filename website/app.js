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

  // Live 60fps Interactive Mockup powered by StryxLiveStage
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

  // Fetch live GitHub Releases with Dual-Channel selector (Stable default / Beta opt-in)
  function fmtSize(bytes) {
    if (!bytes) return "";
    return `(${(bytes / 1048576).toFixed(1)} Mo)`;
  }

  let allReleases = [];
  let activeChannel = "stable";

  function renderDownloadChannel() {
    const betaNote = document.getElementById("betaNote");
    const badge = document.getElementById("dlChannelBadge");
    const verEl = document.getElementById("dlVersion");
    const sizeEl = document.getElementById("setupSize");
    const linkEl = document.getElementById("setupLink");
    const notesBox = document.getElementById("releaseNotesBox");
    const metaEl = document.getElementById("releaseMeta");

    betaNote.classList.add("hidden");
    const valid = allReleases.filter((r) => !r.draft);
    let chosen = null;

    if (activeChannel === "beta") {
      chosen = valid.find((r) => r.prerelease) || valid[0] || null;
      if (chosen && !chosen.prerelease) {
        betaNote.textContent = "Aucune pré-release bêta active pour le moment — affichage de la dernière version stable.";
        betaNote.classList.remove("hidden");
      }
      badge.textContent = chosen && chosen.prerelease ? "Canal Bêta (Pré-release)" : "Canal Stable";
    } else {
      chosen = valid.find((r) => !r.prerelease) || null;
      badge.textContent = "Canal Stable";
    }

    if (!chosen) return;
    const ver = chosen.tag_name;
    const dateStr = chosen.published_at
      ? new Date(chosen.published_at).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })
      : "";
    verEl.textContent = ver;
    document.getElementById("heroVersionText").textContent = `${ver} — Fait par Astral`;
    document.getElementById("mockVersionPill").textContent = `✦ ${ver.replace(/^v/, "")}`;
    metaEl.textContent = `Version ${ver}${dateStr ? " • Publiée le " + dateStr : ""} — GitHub Releases`;

    const setup = (chosen.assets || []).find((a) => /setup/i.test(a.name)) || (chosen.assets || []).find((a) => /\.exe$/i.test(a.name));
    if (setup) {
      linkEl.href = setup.browser_download_url;
      sizeEl.textContent = fmtSize(setup.size);
    } else {
      linkEl.href = chosen.html_url || "https://github.com/urnova/stryx/releases/latest";
      sizeEl.textContent = "";
    }
    if (chosen.body && chosen.body.trim()) {
      document.getElementById("releaseNotesTitle").textContent = `Notes de version — ${ver}`;
      document.getElementById("releaseNotesBody").textContent = chosen.body.trim();
      notesBox.classList.remove("hidden");
    } else {
      notesBox.classList.add("hidden");
    }
  }

  document.querySelectorAll("#channelSwitch .ch-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#channelSwitch .ch-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeChannel = btn.dataset.channel;
      renderDownloadChannel();
    });
  });

  fetch("https://api.github.com/repos/urnova/stryx/releases?per_page=20")
    .then((r) => (r.ok ? r.json() : []))
    .then((list) => {
      if (Array.isArray(list) && list.length) {
        allReleases = list;
        renderDownloadChannel();
      }
    })
    .catch(() => {});

  // Ambient Starfield + Shooting Stars
  const canvas = document.getElementById("starCanvas");
  const ctx = canvas.getContext("2d");
  let w = 0, h = 0, stars = [], meteors = [];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stars = Array.from({ length: 80 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.4 + Math.random() * 1.1,
      a: 0.12 + Math.random() * 0.45,
      p: Math.random() * Math.PI * 2,
      s: 0.005 + Math.random() * 0.012
    }));
  }
  resize();
  window.addEventListener("resize", resize);

  function frame() {
    ctx.clearRect(0, 0, w, h);
    const rgb = getComputedStyle(document.documentElement).getPropertyValue("--accent-rgb").trim() || "255, 255, 255";
    for (const s of stars) {
      s.p += s.s;
      ctx.fillStyle = `rgba(255,255,255,${(s.a * (0.55 + 0.45 * Math.sin(s.p))).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (Math.random() < 0.008 && meteors.length < 2) {
      meteors.push({
        x: w * (0.4 + Math.random() * 0.6),
        y: Math.random() * h * 0.35,
        vx: -9 - Math.random() * 5,
        vy: 5 + Math.random() * 3,
        life: 1
      });
    }
    for (let i = meteors.length - 1; i >= 0; i--) {
      const m = meteors[i];
      m.x += m.vx; m.y += m.vy; m.life -= 0.016;
      if (m.life <= 0) { meteors.splice(i, 1); continue; }
      const g = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * 11, m.y - m.vy * 11);
      g.addColorStop(0, `rgba(${rgb},${m.life.toFixed(3)})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x - m.vx * 11, m.y - m.vy * 11);
      ctx.stroke();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
