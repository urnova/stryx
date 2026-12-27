(function () {
  const send = window.STRYX_BRAND.send;
  document.getElementById("wordmark").innerHTML = window.STRYX_BRAND.wordmarkSvg;

  const glCanvas = document.getElementById("glCanvas");
  const skyCanvas = document.getElementById("skyCanvas");
  const fxCanvas = document.getElementById("fxCanvas");
  const customVideo = document.getElementById("customVideo");
  const customImg = document.getElementById("customImg");
  const clockTime = document.getElementById("clockTime");
  const clockDate = document.getElementById("clockDate");
  const searchInput = document.getElementById("searchInput");
  const engineBtn = document.getElementById("engineBtn");
  const engineMenu = document.getElementById("engineMenu");
  const shortcutsGrid = document.getElementById("shortcutsGrid");
  const animToggle = document.getElementById("animToggle");
  const animIconPause = document.getElementById("animIconPause");
  const animIconPlay = document.getElementById("animIconPlay");
  const shortcutModal = document.getElementById("shortcutModal");

  const ENGINES = [
    { id: "google", label: "Google" },
    { id: "duckduckgo", label: "DuckDuckGo" },
    { id: "bing", label: "Bing" },
    { id: "brave", label: "Brave Search" },
    { id: "ecosia", label: "Ecosia" },
    { id: "startpage", label: "Startpage" }
  ];

  const THEME_CYCLE = [
    "anime-selene",
    "anime-vespera",
    "anime-nyx",
    "anime-kira",
    "anime-lyra",
    "cosmos-blackhole",
    "cosmos-quasar",
    "cosmos-saturn",
    "cosmos-exoplanet",
    "cosmos-eclipse",
    "cosmos-nebula",
    "cyber-minimal"
  ];

  let settings = {
    language: "fr",
    search_engine: "google",
    theme: "anime-selene",
    accent_color: "#ffffff",
    shooting_stars: true,
    home_blink: true,
    cursor_sparkles: true,
    custom_wallpaper_path: null,
    shortcuts: [
      { title: "YouTube", url: "https://www.youtube.com" },
      { title: "GitHub", url: "https://github.com" },
      { title: "Discord", url: "https://discord.com/app" },
      { title: "Twitch", url: "https://www.twitch.tv" }
    ]
  };

  let animationsPaused = false;

  const stage = new window.StryxLiveStage({
    skyCanvas,
    glCanvas,
    fxCanvas,
    theme: settings.theme,
    accent: settings.accent_color,
    shootingStars: settings.shooting_stars,
    homeBlink: settings.home_blink,
    cursorSparkles: settings.cursor_sparkles,
    characterBasePath: "/assets/themes"
  });

  function updateClock() {
    const now = new Date();
    clockTime.textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const locale = settings.language === "en" ? "en-US" : "fr-FR";
    clockDate.textContent = now.toLocaleDateString(locale, {
      weekday: "long",
      day: "numeric",
      month: "long"
    });
  }
  updateClock();
  setInterval(updateClock, 10000);

  function syncCustomMedia() {
    const isCustom = settings.theme === "custom";
    customVideo.classList.add("hidden");
    customImg.classList.add("hidden");
    customVideo.pause();
    if (!isCustom) return;

    const p = (settings.custom_wallpaper_path || "").toLowerCase();
    const isVideo = p.endsWith(".mp4") || p.endsWith(".webm");
    const url = `/assets/custom-wallpaper?v=${Date.now()}`;
    if (isVideo) {
      customVideo.src = url;
      customVideo.classList.remove("hidden");
      if (!animationsPaused) customVideo.play().catch(() => {});
    } else {
      customImg.src = url;
      customImg.classList.remove("hidden");
    }
  }

  function applyTheme() {
    const theme = settings.theme || "anime-selene";
    document.body.className = `theme-${theme}${animationsPaused ? " paused" : ""}`;
    stage.setOptions({
      theme,
      accent: settings.accent_color || "#ffffff",
      shootingStars: !!settings.shooting_stars,
      homeBlink: !!settings.home_blink,
      cursorSparkles: !!settings.cursor_sparkles,
      paused: animationsPaused
    });
    syncCustomMedia();
  }

  function renderEngineMenu() {
    engineMenu.innerHTML = "";
    for (const eng of ENGINES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `engine-option${settings.search_engine === eng.id ? " active" : ""}`;
      btn.innerHTML = `<span>${eng.label}</span>${settings.search_engine === eng.id ? "<span>✓</span>" : ""}`;
      btn.addEventListener("click", () => {
        settings.search_engine = eng.id;
        engineMenu.classList.add("hidden");
        send("update_settings", { patch: { search_engine: eng.id } });
        renderEngineMenu();
      });
      engineMenu.appendChild(btn);
    }
  }

  function faviconFor(url) {
    try {
      const u = new URL(url);
      return `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(u.hostname)}`;
    } catch {
      return "";
    }
  }

  function renderShortcuts() {
    shortcutsGrid.innerHTML = "";
    (settings.shortcuts || []).forEach((sc, idx) => {
      const el = document.createElement("div");
      el.className = "shortcut";
      el.title = sc.url;
      const fav = faviconFor(sc.url);
      const letter = (sc.title || "?").charAt(0).toUpperCase();
      el.innerHTML = `
        <div class="shortcut-tile">
          ${fav ? `<img src="${fav}" alt="" onerror="this.remove()">` : `<span>${letter}</span>`}
        </div>
        <span class="shortcut-label"></span>
        <button class="shortcut-del" title="Supprimer">×</button>
      `;
      el.querySelector(".shortcut-label").textContent = sc.title;
      el.addEventListener("click", () => send("navigate", { input: sc.url }));
      el.querySelector(".shortcut-del").addEventListener("click", (e) => {
        e.stopPropagation();
        const next = (settings.shortcuts || []).filter((_, i) => i !== idx);
        settings.shortcuts = next;
        renderShortcuts();
        send("update_settings", { patch: { shortcuts: next } });
      });
      shortcutsGrid.appendChild(el);
    });

    const add = document.createElement("div");
    add.className = "shortcut";
    add.innerHTML = `
      <div class="shortcut-tile">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      </div>
      <span class="shortcut-label">${window.t("add", settings.language)}</span>
    `;
    add.addEventListener("click", () => {
      document.getElementById("scTitle").value = "";
      document.getElementById("scUrl").value = "";
      shortcutModal.classList.remove("hidden");
      setTimeout(() => document.getElementById("scTitle").focus(), 20);
    });
    shortcutsGrid.appendChild(add);
  }

  function applySettings(next) {
    settings = { ...settings, ...next };
    window.__STRYX_LANG = settings.language || "fr";
    window.STRYX_BRAND.applyAccent(settings.accent_color || "#ffffff");
    searchInput.placeholder = window.t("searchPlaceholder", settings.language);
    document.getElementById("customizeLabel").textContent = window.t("customize", settings.language);
    document.getElementById("brandCredit").textContent = settings.language === "en" ? "Made by Astral" : "Fait par Astral";
    updateClock();
    applyTheme();
    renderEngineMenu();
    renderShortcuts();
  }

  window.__stryxApplyState = function (data) {
    if (data && data.settings) applySettings(data.settings);
    if (data && data.triggerPreview) {
      if (settings.theme && settings.theme.startsWith("anime-")) {
        stage.triggerBlink(true);
      } else {
        stage.spawnShootingStar();
        stage.spawnShootingStar();
      }
    }
  };

  // Click character on left half to trigger blink
  document.addEventListener("click", (e) => {
    if (e.target.closest(".hero, .bottom-bar, .anim-toggle, .modal-backdrop, .engine-menu")) return;
    if (e.clientX < window.innerWidth * 0.48 && settings.theme && settings.theme.startsWith("anime-")) {
      stage.triggerBlink(false);
    }
  });

  // Search form
  document.getElementById("searchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = searchInput.value.trim();
    if (!q) return;
    send("navigate", { input: q });
  });

  engineBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    engineMenu.classList.toggle("hidden");
  });
  document.addEventListener("click", () => engineMenu.classList.add("hidden"));

  // Pause / Play animations
  animToggle.addEventListener("click", () => {
    animationsPaused = !animationsPaused;
    document.body.classList.toggle("paused", animationsPaused);
    animIconPause.classList.toggle("hidden", animationsPaused);
    animIconPlay.classList.toggle("hidden", !animationsPaused);
    stage.setOptions({ paused: animationsPaused });
    if (settings.theme === "custom") {
      if (animationsPaused) customVideo.pause();
      else customVideo.play().catch(() => {});
    }
  });

  // Open clean Settings Theme Studio instead of cramped side panel!
  document.getElementById("openBookmarksBtn").addEventListener("click", () => send("toggle_panel", { mode: "bookmarks" }));
  document.getElementById("customizeBtn").addEventListener("click", () => send("navigate", { input: "stryx://settings#themes" }));
  document.getElementById("cycleThemeBtn").addEventListener("click", () => {
    const nextIdx = (THEME_CYCLE.indexOf(settings.theme) + 1) % THEME_CYCLE.length;
    const nextTheme = THEME_CYCLE[nextIdx];
    settings.theme = nextTheme;
    applyTheme();
    send("update_settings", { patch: { theme: nextTheme } });
  });

  // Add shortcut modal
  document.getElementById("scCancel").addEventListener("click", () => shortcutModal.classList.add("hidden"));
  shortcutModal.addEventListener("click", (e) => {
    if (e.target === shortcutModal) shortcutModal.classList.add("hidden");
  });
  document.getElementById("shortcutForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const title = document.getElementById("scTitle").value.trim();
    let url = document.getElementById("scUrl").value.trim();
    if (!title || !url) return;
    if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    const next = [...(settings.shortcuts || []), { title, url }];
    settings.shortcuts = next;
    renderShortcuts();
    shortcutModal.classList.add("hidden");
    send("update_settings", { patch: { shortcuts: next } });
  });

  send("internal_ready", { page: "newtab" });
})();
