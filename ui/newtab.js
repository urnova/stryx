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
    "cosmos-blackhole",
    "cosmos-saturn",
    "cosmos-exoplanet",
    "cosmos-nebula",
    "cosmos-iss",
    "cosmos-starship",
    "cosmos-jupiter",
    "cosmos-earth",
    "scene-torii",
    "scene-cybercity",
    "scene-fuji",
    "scene-aurora",
    "scene-lighthouse"
  ];

  const soundToggle = document.getElementById("soundToggle");
  const soundIconOff = document.getElementById("soundIconOff");
  const soundIconOn = document.getElementById("soundIconOn");
  const mediaDock = document.getElementById("mediaDock");
  const mdArt = document.getElementById("mdArt");
  const mdSiteIcon = document.getElementById("mdSiteIcon");
  const mdTitle = document.getElementById("mdTitle");
  const mdArtist = document.getElementById("mdArtist");
  const mdIconPause = document.getElementById("mdIconPause");
  const mdIconPlay = document.getElementById("mdIconPlay");
  const mdVol = document.getElementById("mdVol");
  const onboardingOverlay = document.getElementById("onboardingOverlay");
  const ambientAudio = new window.StryxAmbientAudio();
  let userThemes = [];
  let userSounds = [];
  let activeMedia = null;
  let lastAppliedThemeKey = "";
  let wizStep = 0;
  let wizCat = "all";
  let wizDismissedSession = false;

  let settings = {
    language: "fr",
    search_engine: "google",
    theme: "anime-selene",
    accent_color: "#ffffff",
    shooting_stars: true,
    home_blink: true,
    cursor_sparkles: true,
    onboarding_completed: true,
    ambient_sound_enabled: false,
    ambient_sound_id: "cosmos-drift",
    ambient_volume: 0.35,
    media_home_widget: true,
    media_floating_bubble: true,
    ui_sfx_enabled: false,
    ui_sfx_pack: "mechanical",
    custom_animated: false,
    custom_wallpaper_path: null,
    custom_wallpaper_closed_path: null,
    stryx_google_style: true,
    adblock_enabled: true,
    update_channel: "stable",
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

  function isVideoPath(p) {
    const lc = (p || "").toLowerCase();
    return lc.endsWith(".mp4") || lc.endsWith(".webm");
  }

  function registerPackThemesOnStage() {
    for (const pack of userThemes) {
      if (pack.mode === "character" && !isVideoPath(pack.open_file)) {
        const openUrl = `/assets/user-themes/${encodeURIComponent(pack.id)}/${encodeURIComponent(pack.open_file)}`;
        const closedUrl = pack.closed_file
          ? `/assets/user-themes/${encodeURIComponent(pack.id)}/${encodeURIComponent(pack.closed_file)}`
          : openUrl;
        stage.registerCustomTheme(pack.id, {
          openUrl,
          closedUrl,
          face: pack.face_center || [0.27, 0.35],
          hasBlink: !!pack.has_blink
        });
      }
    }
    if (settings.custom_animated && settings.custom_wallpaper_path && !isVideoPath(settings.custom_wallpaper_path)) {
      const bust = encodeURIComponent(settings.custom_wallpaper_path + "|" + (settings.custom_wallpaper_closed_path || ""));
      const openUrl = `/assets/custom-wallpaper?v=${bust}`;
      const closedUrl = settings.custom_wallpaper_closed_path
        ? `/assets/custom-wallpaper-closed?v=${bust}`
        : openUrl;
      stage.registerCustomTheme("custom", {
        openUrl,
        closedUrl,
        face: [0.27, 0.35],
        hasBlink: !!settings.custom_wallpaper_closed_path
      });
    } else if (stage.charConfigs && stage.charConfigs.custom) {
      delete stage.charConfigs.custom;
    }
  }

  function syncCustomMedia() {
    customVideo.classList.add("hidden");
    customImg.classList.add("hidden");
    customVideo.pause();

    const theme = settings.theme || "anime-selene";
    if (theme === "custom") {
      if (settings.custom_animated && settings.custom_wallpaper_path && !isVideoPath(settings.custom_wallpaper_path)) {
        return; // Rendered live by WebGL2 stage
      }
      const isVideo = isVideoPath(settings.custom_wallpaper_path);
      const url = `/assets/custom-wallpaper?v=${Date.now()}`;
      if (isVideo) {
        customVideo.src = url;
        customVideo.classList.remove("hidden");
        if (!animationsPaused) customVideo.play().catch(() => {});
      } else {
        customImg.src = url;
        customImg.classList.remove("hidden");
      }
      return;
    }

    if (theme.startsWith("user-")) {
      const pack = userThemes.find((x) => x.id === theme);
      if (pack && pack.mode !== "character") {
        const url = `/assets/user-themes/${encodeURIComponent(pack.id)}/${encodeURIComponent(pack.open_file)}`;
        if (isVideoPath(pack.open_file)) {
          customVideo.src = url;
          customVideo.classList.remove("hidden");
          if (!animationsPaused) customVideo.play().catch(() => {});
        } else {
          customImg.src = url;
          customImg.classList.remove("hidden");
        }
      }
    }
  }

  function syncAudio() {
    const userEnabled = !!settings.ambient_sound_enabled;
    const duckedByMedia = !!(activeMedia && activeMedia.playing);
    const effectiveEnabled = userEnabled && !duckedByMedia;
    soundToggle.classList.toggle("active", userEnabled && !duckedByMedia);
    soundToggle.classList.toggle("ducked", userEnabled && duckedByMedia);
    soundToggle.title = duckedByMedia
      ? "Ambiance mise en pause automatiquement (média actif dans le navigateur)"
      : "Ambiance sonore (désactivée par défaut)";
    soundIconOff.classList.toggle("hidden", effectiveEnabled);
    soundIconOn.classList.toggle("hidden", !effectiveEnabled);
    let soundId = settings.ambient_sound_id || "cosmos-drift";
    const activePack = userThemes.find((p) => p.id === settings.theme);
    if (activePack && activePack.sound_file && soundId === "pack-auto") {
      soundId = `theme-sound:/assets/user-themes/${encodeURIComponent(activePack.id)}/${encodeURIComponent(activePack.sound_file)}`;
    }
    ambientAudio.configure({
      enabled: effectiveEnabled,
      soundId,
      volume: typeof settings.ambient_volume === "number" ? settings.ambient_volume : 0.35,
      paused: animationsPaused
    });
  }

  function renderMediaDock() {
    const show = !!(settings.media_home_widget !== false && activeMedia && activeMedia.active);
    mediaDock.classList.toggle("hidden", !show);
    stage.setAudioPlaying(!!(activeMedia && activeMedia.playing));
    syncAudio();
    if (!show) return;
    mediaDock.classList.toggle("playing", !!activeMedia.playing);
    mdIconPause.classList.toggle("hidden", !activeMedia.playing);
    mdIconPlay.classList.toggle("hidden", !!activeMedia.playing);
    mdTitle.textContent = activeMedia.title || "Lecture en cours";
    mdArtist.textContent = activeMedia.artist || activeMedia.siteName || "";
    if (activeMedia.artwork) mdArt.src = activeMedia.artwork;
    if (activeMedia.siteIcon) mdSiteIcon.src = activeMedia.siteIcon;
    if (typeof activeMedia.volume === "number") {
      mdVol.value = String(Math.round(activeMedia.volume * 100));
    }
  }

  function applyTheme(force) {
    const theme = settings.theme || "anime-selene";
    registerPackThemesOnStage();
    const wizOpen = document.body.classList.contains("wizard-open");
    document.body.className = `theme-${theme}${animationsPaused ? " paused" : ""}${wizOpen ? " wizard-open" : ""}`;
    const themeKey = `${theme}|${settings.custom_wallpaper_path || ""}|${settings.custom_wallpaper_closed_path || ""}|${settings.custom_animated}`;
    if (force || themeKey !== lastAppliedThemeKey) {
      lastAppliedThemeKey = themeKey;
      stage.setOptions({
        theme,
        accent: settings.accent_color || "#ffffff",
        shootingStars: !!settings.shooting_stars,
        homeBlink: !!settings.home_blink,
        cursorSparkles: !!settings.cursor_sparkles,
        paused: animationsPaused
      });
      syncCustomMedia();
    } else {
      stage.setOptions({
        accent: settings.accent_color || "#ffffff",
        shootingStars: !!settings.shooting_stars,
        homeBlink: !!settings.home_blink,
        cursorSparkles: !!settings.cursor_sparkles,
        paused: animationsPaused
      });
    }
    syncAudio();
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

  function renderWizard() {
    if (settings.onboarding_completed || wizDismissedSession) {
      onboardingOverlay.classList.add("hidden");
      document.body.classList.remove("wizard-open");
      return;
    }
    onboardingOverlay.classList.remove("hidden");
    document.body.classList.add("wizard-open");
    document.querySelectorAll(".wizard-step").forEach((el) => {
      el.classList.toggle("active", Number(el.dataset.step) === wizStep);
    });
    document.querySelectorAll("#wizStepsDots .dot").forEach((el) => {
      el.classList.toggle("active", Number(el.dataset.step) <= wizStep);
    });
    document.getElementById("wizBack").classList.toggle("hidden", wizStep === 0);
    document.getElementById("wizNext").textContent = wizStep === 2 ? "Terminer & lancer STRYX" : "Suivant";

    // Category tabs + live thumbnail theme grid
    const wg = document.getElementById("wizThemesGrid");
    let catsEl = document.getElementById("wizCatsBar");
    if (!catsEl) {
      catsEl = document.createElement("div");
      catsEl.id = "wizCatsBar";
      catsEl.className = "wiz-cats";
      wg.parentNode.insertBefore(catsEl, wg);
    }
    catsEl.innerHTML = "";
    for (const [cid, clbl] of [["all", "Tous"], ["female", "Personnages"], ["cosmos", "Cosmos"], ["scenic", "Paysages"]]) {
      const cb = document.createElement("button");
      cb.type = "button";
      cb.className = `wiz-cat-btn${wizCat === cid ? " active" : ""}`;
      cb.textContent = clbl;
      cb.addEventListener("click", () => { wizCat = cid; renderWizard(); });
      catsEl.appendChild(cb);
    }
    wg.innerHTML = "";
    const lang = settings.language || "fr";
    const builtIns = window.STRYX_BRAND.themes.filter((t) => t.id !== "custom" && (wizCat === "all" || t.group === wizCat));
    for (const th of builtIns) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `wiz-theme-btn${settings.theme === th.id ? " active" : ""}`;
      const label = (th[lang] || th.fr).name.split("—")[0].replace("(60fps)", "").trim();
      btn.innerHTML = `${th.img ? `<img src="${th.img}" alt="">` : ""}<span></span>`;
      btn.querySelector("span").textContent = label;
      btn.addEventListener("click", () => {
        settings.theme = th.id;
        applyTheme();
        renderWizard();
        send("update_settings", { patch: { theme: th.id } });
      });
      wg.appendChild(btn);
    }

    // Swatches
    const ws = document.getElementById("wizSwatches");
    ws.innerHTML = "";
    for (const pr of window.STRYX_BRAND.accentPresets) {
      const sw = document.createElement("button");
      sw.type = "button";
      sw.className = `wiz-swatch${(settings.accent_color || "#ffffff").toLowerCase() === pr.hex.toLowerCase() ? " active" : ""}`;
      sw.style.background = pr.hex;
      sw.addEventListener("click", () => {
        settings.accent_color = pr.hex;
        window.STRYX_BRAND.applyAccent(pr.hex);
        applyTheme();
        renderWizard();
        send("update_settings", { patch: { accent_color: pr.hex } });
      });
      ws.appendChild(sw);
    }

    // Sounds
    const wEnable = document.getElementById("wizSoundEnable");
    wEnable.classList.toggle("on", !!settings.ambient_sound_enabled);
    const vol = Math.round((typeof settings.ambient_volume === "number" ? settings.ambient_volume : 0.35) * 100);
    document.getElementById("wizSoundVolume").value = String(vol);
    document.getElementById("wizVolVal").textContent = `${vol}%`;

    const wsg = document.getElementById("wizSoundsGrid");
    wsg.innerHTML = "";
    const allSounds = [
      ...window.STRYX_AMBIENT_SOUNDS.map((s) => ({ id: s.id, name: lang === "en" ? s.en : s.fr, desc: lang === "en" ? s.descEn : s.descFr })),
      ...userSounds.map((s) => ({ id: s.id, name: s.name, desc: "Son importé" }))
    ];
    for (const s of allSounds) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `wiz-sound-btn${settings.ambient_sound_id === s.id ? " active" : ""}`;
      b.innerHTML = `<strong></strong><small></small>`;
      b.querySelector("strong").textContent = s.name;
      b.querySelector("small").textContent = s.desc;
      b.addEventListener("click", () => {
        settings.ambient_sound_id = s.id;
        syncAudio();
        renderWizard();
        send("update_settings", { patch: { ambient_sound_id: s.id } });
      });
      wsg.appendChild(b);
    }

    // Step 2 SFX & Media controls
    document.getElementById("wizSfxEnable").classList.toggle("on", !!settings.ui_sfx_enabled);
    document.getElementById("wizSfxPack").value = settings.ui_sfx_pack || "mechanical";
    document.getElementById("wizMediaHome").classList.toggle("on", settings.media_home_widget !== false);
    document.getElementById("wizMediaBubble").classList.toggle("on", settings.media_floating_bubble !== false);

    // Step 3 controls
    document.getElementById("wizEngine").value = settings.search_engine || "google";
    document.getElementById("wizGoogleStyle").classList.toggle("on", settings.stryx_google_style !== false);
    document.getElementById("wizAdblock").classList.toggle("on", settings.adblock_enabled !== false);
    document.getElementById("wizBeta").classList.toggle("on", settings.update_channel === "beta");
  }

  function finishOnboarding() {
    wizDismissedSession = true;
    settings.onboarding_completed = true;
    onboardingOverlay.classList.add("hidden");
    send("update_settings", { patch: { onboarding_completed: true } });
  }

  document.getElementById("wizBack").addEventListener("click", () => { wizStep = Math.max(0, wizStep - 1); renderWizard(); });
  document.getElementById("wizSkip").addEventListener("click", finishOnboarding);
  document.getElementById("wizNext").addEventListener("click", () => {
    if (wizStep < 2) { wizStep += 1; renderWizard(); }
    else finishOnboarding();
  });
  document.getElementById("wizSoundEnable").addEventListener("click", () => {
    settings.ambient_sound_enabled = !settings.ambient_sound_enabled;
    syncAudio();
    renderWizard();
    send("update_settings", { patch: { ambient_sound_enabled: settings.ambient_sound_enabled } });
  });
  document.getElementById("wizSoundVolume").addEventListener("input", (e) => {
    const v = Number(e.target.value) / 100;
    settings.ambient_volume = v;
    document.getElementById("wizVolVal").textContent = `${e.target.value}%`;
    syncAudio();
    send("update_settings", { patch: { ambient_volume: v } });
  });
  document.getElementById("wizTestSound").addEventListener("click", () => {
    ambientAudio.preview(settings.ambient_sound_id || "cosmos-drift", settings.ambient_volume || 0.35, 3500);
  });
  document.getElementById("wizAddSound").addEventListener("click", () => send("pick_custom_sound"));
  document.getElementById("wizSfxEnable").addEventListener("click", () => {
    settings.ui_sfx_enabled = !settings.ui_sfx_enabled;
    if (window.STRYX_SFX) window.STRYX_SFX.configure({ enabled: settings.ui_sfx_enabled, pack: settings.ui_sfx_pack || "mechanical" });
    if (settings.ui_sfx_enabled && window.STRYX_SFX) window.STRYX_SFX.play("click");
    renderWizard();
    send("update_settings", { patch: { ui_sfx_enabled: settings.ui_sfx_enabled } });
  });
  document.getElementById("wizSfxPack").addEventListener("change", (e) => {
    settings.ui_sfx_pack = e.target.value;
    if (window.STRYX_SFX) {
      window.STRYX_SFX.configure({ enabled: !!settings.ui_sfx_enabled, pack: e.target.value });
      window.STRYX_SFX.play("tab_open", e.target.value);
    }
    send("update_settings", { patch: { ui_sfx_pack: e.target.value } });
  });
  document.getElementById("wizMediaHome").addEventListener("click", () => {
    settings.media_home_widget = settings.media_home_widget === false;
    renderMediaDock();
    renderWizard();
    send("update_settings", { patch: { media_home_widget: settings.media_home_widget } });
  });
  document.getElementById("wizMediaBubble").addEventListener("click", () => {
    settings.media_floating_bubble = settings.media_floating_bubble === false;
    renderWizard();
    send("update_settings", { patch: { media_floating_bubble: settings.media_floating_bubble } });
  });
  document.getElementById("mdPrev").addEventListener("click", () => send("media_control", { action: "prev" }));
  document.getElementById("mdPlay").addEventListener("click", () => send("media_control", { action: "play_pause" }));
  document.getElementById("mdNext").addEventListener("click", () => send("media_control", { action: "next" }));
  mdVol.addEventListener("input", (e) => send("media_control", { action: "set_volume", volume: Number(e.target.value) / 100 }));
  document.getElementById("wizEngine").addEventListener("change", (e) => {
    settings.search_engine = e.target.value;
    send("update_settings", { patch: { search_engine: e.target.value } });
  });
  document.getElementById("wizGoogleStyle").addEventListener("click", () => {
    settings.stryx_google_style = !settings.stryx_google_style;
    renderWizard();
    send("update_settings", { patch: { stryx_google_style: settings.stryx_google_style } });
  });
  document.getElementById("wizAdblock").addEventListener("click", () => {
    settings.adblock_enabled = !settings.adblock_enabled;
    renderWizard();
    send("update_settings", { patch: { adblock_enabled: settings.adblock_enabled } });
  });
  document.getElementById("wizBeta").addEventListener("click", () => {
    settings.update_channel = settings.update_channel === "beta" ? "stable" : "beta";
    renderWizard();
    send("update_settings", { patch: { update_channel: settings.update_channel } });
  });

  function applySettings(next) {
    const wasCompleted = settings.onboarding_completed;
    settings = { ...settings, ...next };
    if (wasCompleted === true && settings.onboarding_completed === false) {
      wizDismissedSession = false;
      wizStep = 0;
    }
    window.__STRYX_LANG = settings.language || "fr";
    window.STRYX_BRAND.applyAccent(settings.accent_color || "#ffffff");
    if (window.STRYX_SFX) {
      window.STRYX_SFX.configure({ enabled: !!settings.ui_sfx_enabled, pack: settings.ui_sfx_pack || "mechanical" });
    }
    searchInput.placeholder = window.t("searchPlaceholder", settings.language);
    document.getElementById("customizeLabel").textContent = window.t("customize", settings.language);
    document.getElementById("brandCreditText").textContent = settings.language === "en" ? "Made by" : "Fait par";
    updateClock();
    applyTheme(false);
    renderEngineMenu();
    renderShortcuts();
    renderMediaDock();
    renderWizard();
  }

  window.__stryxMediaState = function (data) {
    activeMedia = data || null;
    renderMediaDock();
  };

  window.__stryxApplyState = function (data) {
    if (data && Array.isArray(data.userThemes)) userThemes = data.userThemes;
    if (data && Array.isArray(data.userSounds)) userSounds = data.userSounds;
    if (data && "activeMedia" in data) activeMedia = data.activeMedia || null;
    if (data && data.settings) applySettings(data.settings);
    if (data && data.triggerPreview) {
      if (settings.theme && (settings.theme.startsWith("anime-") || stage.charConfigs[settings.theme])) {
        stage.triggerBlink(true);
      } else {
        stage.spawnShootingStar();
        stage.spawnShootingStar();
      }
    }
  };

  soundToggle.addEventListener("click", () => {
    settings.ambient_sound_enabled = !settings.ambient_sound_enabled;
    syncAudio();
    send("update_settings", { patch: { ambient_sound_enabled: settings.ambient_sound_enabled } });
  });

  // Click character on left half to trigger blink, always close floating popover on click
  document.addEventListener("click", (e) => {
    send("close_panel");
    if (e.target.closest(".hero, .bottom-bar, .anim-toggle, .modal-backdrop, .engine-menu")) return;
    if (e.clientX < window.innerWidth * 0.48 && settings.theme && settings.theme.startsWith("anime-")) {
      stage.triggerBlink(false);
    }
  });
  document.addEventListener("contextmenu", (e) => {
    if (e.target.closest("input, textarea")) return;
    e.preventDefault();
    send("open_newtab_context_menu", { x: e.clientX, y: e.clientY });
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

  // Open clean Settings Theme Studio (never opens duplicate tabs!)
  document.getElementById("openBookmarksBtn").addEventListener("click", () => send("toggle_panel", { mode: "bookmarks" }));
  document.getElementById("customizeBtn").addEventListener("click", () => send("new_or_focus_internal", { url: "stryx://settings#themes" }));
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

  // Voice Search Mode (Web Speech API + animated waveform overlay)
  const voiceBtn = document.getElementById("voiceBtn");
  const voiceOverlay = document.getElementById("voiceOverlay");
  const voiceStatus = document.getElementById("voiceStatus");
  const voiceTranscript = document.getElementById("voiceTranscript");
  const voiceCancelBtn = document.getElementById("voiceCancelBtn");
  let activeRecog = null;

  function stopVoice() {
    if (activeRecog) {
      try { activeRecog.stop(); } catch (_) {}
      activeRecog = null;
    }
    voiceBtn.classList.remove("listening");
    voiceOverlay.classList.add("hidden");
  }

  function startVoice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    voiceOverlay.classList.remove("hidden");
    voiceTranscript.textContent = "";
    voiceBtn.classList.add("listening");

    if (!SR) {
      voiceStatus.textContent = "Reconnaissance vocale indisponible sur ce WebView2";
      voiceTranscript.textContent = "Tapez votre recherche directement ou vérifiez l'accès microphone Windows.";
      return;
    }
    try {
      const recog = new SR();
      activeRecog = recog;
      recog.lang = settings.voice_lang || (settings.language === "en" ? "en-US" : "fr-FR");
      recog.interimResults = true;
      recog.maxAlternatives = 1;
      voiceStatus.textContent = settings.language === "en" ? "Listening…" : "Écoute en cours… Parlez maintenant";

      let finalText = "";
      recog.onresult = (ev) => {
        let interim = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const chunk = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) finalText += chunk;
          else interim += chunk;
        }
        const txt = (finalText || interim).trim();
        voiceTranscript.textContent = txt;
        searchInput.value = txt;
      };
      recog.onerror = (ev) => {
        voiceStatus.textContent = ev.error === "not-allowed"
          ? "Accès microphone refusé dans Windows"
          : `Micro indisponible (${ev.error || "erreur"})`;
        voiceBtn.classList.remove("listening");
      };
      recog.onend = () => {
        const q = (finalText || voiceTranscript.textContent || "").trim();
        if (activeRecog === recog) {
          stopVoice();
          if (q) send("navigate", { input: q });
        }
      };
      recog.start();
    } catch (_) {
      voiceStatus.textContent = "Impossible de démarrer le microphone";
      voiceBtn.classList.remove("listening");
    }
  }

  voiceBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (activeRecog) stopVoice();
    else startVoice();
  });
  voiceCancelBtn.addEventListener("click", stopVoice);
  voiceOverlay.addEventListener("click", (e) => {
    if (e.target === voiceOverlay) stopVoice();
  });

  send("internal_ready", { page: "newtab" });
})();
