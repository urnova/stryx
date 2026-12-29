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
    { id: "stryx", label: "STRYX Search" },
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
    "gaming-miku",
    "gaming-teto",
    "gaming-v",
    "gaming-chief",
    "gaming-2b",
    "gaming-geralt",
    "gaming-jason",
    "gaming-lucia",
    "gaming-trevor",
    "gaming-michael",
    "gaming-franklin",
    "gaming-steve",
    "gaming-alex",
    "car-gtr-r34",
    "car-porsche-gt3rs",
    "car-supra-mk4",
    "car-lambo-revuelto",
    "car-rx7-fd",
    "car-jesko",
    "car-cyber-muscle",
    "car-stealth-bike",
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
    if (activeMedia && activeMedia.audioEq) {
      settings.audio_eq = { ...currentAudioEq(), ...activeMedia.audioEq };
    }
    if (!show) {
      mdEqOpen = false;
      if (mdEqWrap) mdEqWrap.classList.remove("open");
      return;
    }
    renderMdEqDrawer();
    mediaDock.classList.toggle("playing", !!activeMedia.playing);
    mdIconPause.classList.toggle("hidden", !activeMedia.playing);
    mdIconPlay.classList.toggle("hidden", !!activeMedia.playing);
    mdTitle.textContent = activeMedia.title || "Lecture en cours";
    mdArtist.textContent = activeMedia.artist || activeMedia.siteName || "";
    mdArt.onerror = () => { mdArt.src = "/assets/logo.svg"; };
    mdSiteIcon.onerror = () => { mdSiteIcon.style.display = "none"; };
    if (activeMedia.artwork) mdArt.src = activeMedia.artwork;
    else mdArt.src = "/assets/logo.svg";
    if (activeMedia.siteIcon) { mdSiteIcon.style.display = ""; mdSiteIcon.src = activeMedia.siteIcon; }
    if (typeof activeMedia.volume === "number") {
      mdVol.value = String(Math.round(activeMedia.volume * 100));
    }
    const mdSw = document.getElementById("mdSrcSwitch");
    const mdCnt = document.getElementById("mdSrcCount");
    const count = activeMedia.sourcesCount || 1;
    if (mdSw && mdCnt) {
      mdSw.classList.toggle("hidden", count < 2);
      if (count >= 2) mdCnt.textContent = `${(activeMedia.sourceIndex || 0) + 1}/${count}`;
    }
  }

  function applyTheme(force) {
    const theme = settings.theme || "anime-selene";
    registerPackThemesOnStage();
    const wizOpen = document.body.classList.contains("wizard-open");
    const isChar = theme.startsWith("anime-") || (stage.charConfigs[theme] && stage.charConfigs[theme].mode === 0.0);
    const isPhoto = !isChar && (theme.startsWith("cosmos-") || theme.startsWith("scene-") || theme === "custom" || theme.startsWith("user-"));
    const isPaper = false; // Dark home backdrop kept for all UI themes (light paper mode deferred)
    document.body.className = `theme-${theme}${isChar ? " is-character-theme" : ""}${isPhoto ? " is-photo-theme" : ""}${animationsPaused ? " paused" : ""}${wizOpen ? " wizard-open" : ""}`;
    const themeKey = `${theme}|${settings.custom_wallpaper_path || ""}|${settings.custom_wallpaper_closed_path || ""}|${settings.custom_animated}`;
    if (force || themeKey !== lastAppliedThemeKey) {
      lastAppliedThemeKey = themeKey;
      stage.setOptions({
        theme,
        accent: settings.accent_color || "#ffffff",
        shootingStars: !!settings.shooting_stars,
        homeBlink: !!settings.home_blink,
        cursorSparkles: !!settings.cursor_sparkles,
        ecoMode: !!settings.eco_gpu_mode,
        paperMode: isPaper,
        paused: animationsPaused
      });
      syncCustomMedia();
    } else {
      stage.setOptions({
        accent: settings.accent_color || "#ffffff",
        shootingStars: !!settings.shooting_stars,
        homeBlink: !!settings.home_blink,
        cursorSparkles: !!settings.cursor_sparkles,
        ecoMode: !!settings.eco_gpu_mode,
        paperMode: isPaper,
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
    const nextBtn = document.getElementById("wizNext");
    nextBtn.textContent = wizStep === 3 ? "Accepter & lancer STRYX" : "Suivant";
    const skipBtn = document.getElementById("wizSkip");
    if (skipBtn) skipBtn.classList.toggle("hidden", wizStep === 3);
    const acceptChk = document.getElementById("wizPrivacyAccept");
    if (acceptChk) nextBtn.disabled = (wizStep === 3 && !acceptChk.checked);
    else nextBtn.disabled = false;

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
    for (const [cid, clbl] of [["all", "Tous"], ["female", "Personnages"], ["gaming", "Gaming"], ["cars", "Voitures"], ["cosmos", "Cosmos"], ["scenic", "Paysages"]]) {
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

    // UI Surface Themes (dark/light/system/obsidian/rose/ocean/forest/violet)
    const wui = document.getElementById("wizUiThemes");
    if (wui) {
      wui.innerHTML = "";
      for (const item of window.STRYX_BRAND.uiThemes || []) {
        const sw = document.createElement("button");
        sw.type = "button";
        sw.title = item.label;
        sw.className = `wiz-swatch${(settings.ui_theme || "dark") === item.id ? " active" : ""}`;
        sw.style.background = item.swatch;
        sw.addEventListener("click", () => {
          settings.ui_theme = item.id;
          lastResolvedUiTheme = null;
          window.STRYX_BRAND.applyUiTheme(item.id, null);
          window.STRYX_BRAND.applyAccent(settings.accent_color || "#ffffff");
          renderWizard();
          send("update_settings", { patch: { ui_theme: item.id } });
        });
        wui.appendChild(sw);
      }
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
    document.getElementById("wizEngine").value = settings.search_engine || "stryx";
    const wTr = document.getElementById("wizTrackerLevel");
    if (wTr) wTr.value = settings.tracker_level || (settings.adblock_enabled === false ? "off" : "balanced");
    const wTa = document.getElementById("wizTelAnalytics");
    if (wTa) wTa.classList.toggle("on", !!settings.telemetry_analytics_consent);
    const wTc = document.getElementById("wizTelCrash");
    if (wTc) wTc.classList.toggle("on", !!settings.telemetry_crash_reports);
    document.getElementById("wizGoogleStyle").classList.toggle("on", !!settings.stryx_google_style);
    document.getElementById("wizBeta").classList.toggle("on", settings.update_channel === "beta");
  }

  function finishOnboarding() {
    wizDismissedSession = true;
    settings.onboarding_completed = true;
    onboardingOverlay.classList.add("hidden");
    send("update_settings", { patch: { onboarding_completed: true } });
  }

  document.getElementById("wizBack").addEventListener("click", () => { wizStep = Math.max(0, wizStep - 1); renderWizard(); });
  document.getElementById("wizSkip").addEventListener("click", () => { wizStep = 3; renderWizard(); });
  document.getElementById("wizNext").addEventListener("click", () => {
    if (wizStep < 3) { wizStep += 1; renderWizard(); }
    else {
      const acceptChk = document.getElementById("wizPrivacyAccept");
      if (acceptChk && !acceptChk.checked) {
        const lbl = document.getElementById("wizConsentLabel");
        if (lbl) lbl.classList.add("needs-check");
        return;
      }
      finishOnboarding();
    }
  });
  const wizPrivChk = document.getElementById("wizPrivacyAccept");
  if (wizPrivChk) {
    wizPrivChk.addEventListener("change", () => {
      const lbl = document.getElementById("wizConsentLabel");
      if (lbl) lbl.classList.remove("needs-check");
      const nextBtn = document.getElementById("wizNext");
      if (nextBtn && wizStep === 3) nextBtn.disabled = !wizPrivChk.checked;
    });
  }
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
  document.getElementById("mdPrev").addEventListener("click", () => send("media_control", { action: "prev", tabId: activeMedia ? activeMedia.tabId : 0, sourceKey: activeMedia ? activeMedia.sourceKey : "" }));
  document.getElementById("mdPlay").addEventListener("click", () => send("media_control", { action: "play_pause", tabId: activeMedia ? activeMedia.tabId : 0, sourceKey: activeMedia ? activeMedia.sourceKey : "" }));
  document.getElementById("mdNext").addEventListener("click", () => send("media_control", { action: "next", tabId: activeMedia ? activeMedia.tabId : 0, sourceKey: activeMedia ? activeMedia.sourceKey : "" }));
  const mdEq = document.getElementById("mdEq");
  const mdEqWrap = document.getElementById("mdEqWrap");
  const mdEqToggle = document.getElementById("mdEqToggle");
  const mdEqReset = document.getElementById("mdEqReset");
  const mdEqPresets = document.getElementById("mdEqPresets");
  const mdEqBands = document.getElementById("mdEqBands");
  const mdEqBal = document.getElementById("mdEqBal");
  const mdEqGain = document.getElementById("mdEqGain");
  const mdEqGainVal = document.getElementById("mdEqGainVal");
  let mdEqOpen = false;
  const EQ_PRESET_LIST = [
    ["flat", "Plat"], ["hiphop", "Hip-Hop"], ["bass", "Basses"],
    ["rock", "Rock"], ["electronic", "Électro"], ["vocal", "Voix"], ["night", "Nuit"]
  ];
  const EQ_HZ = ["60Hz", "230Hz", "910Hz", "3.6k", "14k"];
  function currentAudioEq() {
    return settings.audio_eq || { enabled: false, preset: "flat", balance: 0, gain: 1.0, bands: [0, 0, 0, 0, 0] };
  }
  function renderMdEqDrawer() {
    if (!mdEqWrap) return;
    const eq = currentAudioEq();
    mdEq.classList.toggle("eq-on", mdEqOpen || !!eq.enabled);
    mdEqWrap.classList.toggle("open", mdEqOpen);
    mdEqToggle.classList.toggle("on", !!eq.enabled);
    mdEqPresets.innerHTML = "";
    for (const [id, lbl] of EQ_PRESET_LIST) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "md-eq-chip" + ((eq.preset || "flat") === id ? " active" : "");
      b.textContent = lbl;
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        settings.audio_eq = { ...eq, preset: id, enabled: id !== "flat" };
        send("set_audio_eq", { preset: id, enabled: id !== "flat" });
      });
      mdEqPresets.appendChild(b);
    }
    const bands = Array.isArray(eq.bands) && eq.bands.length === 5 ? eq.bands : [0, 0, 0, 0, 0];
    mdEqBands.innerHTML = "";
    EQ_HZ.forEach((hz, i) => {
      const col = document.createElement("div");
      col.className = "md-eq-band";
      const val = document.createElement("small");
      val.textContent = `${bands[i] > 0 ? "+" : ""}${Math.round(bands[i] * 2) / 2}`;
      const sl = document.createElement("input");
      sl.type = "range"; sl.min = "-12"; sl.max = "12"; sl.step = "0.5"; sl.value = String(bands[i]);
      sl.addEventListener("input", (e) => {
        e.stopPropagation();
        const nextBands = bands.slice();
        nextBands[i] = Number(sl.value);
        val.textContent = `${nextBands[i] > 0 ? "+" : ""}${nextBands[i]}`;
        settings.audio_eq = { ...eq, enabled: true, preset: "custom", bands: nextBands };
        mdEqToggle.classList.add("on");
        send("set_audio_eq", { bands: nextBands, enabled: true });
      });
      const lbl = document.createElement("span");
      lbl.textContent = hz;
      col.appendChild(val); col.appendChild(sl); col.appendChild(lbl);
      mdEqBands.appendChild(col);
    });
    mdEqBal.value = String(eq.balance || 0);
    const gv = typeof eq.gain === "number" ? eq.gain : 1.0;
    mdEqGain.value = String(gv);
    mdEqGainVal.textContent = `${Math.round(gv * 100)}%`;
  }
  if (mdEq) {
    mdEq.addEventListener("click", (e) => {
      e.stopPropagation();
      mdEqOpen = !mdEqOpen;
      renderMdEqDrawer();
    });
    mdEqToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      const eq = currentAudioEq();
      send("set_audio_eq", { enabled: !eq.enabled });
    });
    mdEqReset.addEventListener("click", (e) => {
      e.stopPropagation();
      send("set_audio_eq", { reset: true });
    });
    mdEqBal.addEventListener("input", (e) => {
      e.stopPropagation();
      send("set_audio_eq", { balance: Number(mdEqBal.value), enabled: true });
    });
    mdEqGain.addEventListener("input", (e) => {
      e.stopPropagation();
      const g = Number(mdEqGain.value);
      mdEqGainVal.textContent = `${Math.round(g * 100)}%`;
      send("set_audio_eq", { gain: g, enabled: true });
    });
  }
  window.__stryxAudioBands = function (bass, mid, high) {
    stage.setAudioBands(bass, mid, high);
  };
  window.__stryxRealSpectrum = function (bands, bass, mid, high) {
    stage.setRealSpectrum(bands, bass, mid, high);
  };
  document.getElementById("mdSrcPrev").addEventListener("click", () => send("media_select_source", { delta: -1 }));
  document.getElementById("mdSrcNext").addEventListener("click", () => send("media_select_source", { delta: 1 }));
  mdVol.addEventListener("input", (e) => send("media_control", { action: "set_volume", volume: Number(e.target.value) / 100, tabId: activeMedia ? activeMedia.tabId : 0, sourceKey: activeMedia ? activeMedia.sourceKey : "" }));
  document.getElementById("wizEngine").addEventListener("change", (e) => {
    settings.search_engine = e.target.value;
    send("update_settings", { patch: { search_engine: e.target.value } });
  });
  document.getElementById("wizGoogleStyle").addEventListener("click", () => {
    settings.stryx_google_style = !settings.stryx_google_style;
    renderWizard();
    send("update_settings", { patch: { stryx_google_style: settings.stryx_google_style } });
  });
  const wizTracker = document.getElementById("wizTrackerLevel");
  if (wizTracker) {
    wizTracker.addEventListener("change", (e) => {
      const lv = e.target.value;
      settings.tracker_level = lv;
      settings.adblock_enabled = lv !== "off";
      send("update_settings", { patch: { tracker_level: lv, adblock_enabled: lv !== "off" } });
    });
  }
  const wizTelA = document.getElementById("wizTelAnalytics");
  if (wizTelA) {
    wizTelA.addEventListener("click", () => {
      settings.telemetry_analytics_consent = !settings.telemetry_analytics_consent;
      renderWizard();
      send("update_settings", { patch: { telemetry_analytics_consent: settings.telemetry_analytics_consent } });
    });
  }
  const wizTelC = document.getElementById("wizTelCrash");
  if (wizTelC) {
    wizTelC.addEventListener("click", () => {
      settings.telemetry_crash_reports = !settings.telemetry_crash_reports;
      renderWizard();
      send("update_settings", { patch: { telemetry_crash_reports: settings.telemetry_crash_reports } });
    });
  }
  document.getElementById("wizBeta").addEventListener("click", () => {
    settings.update_channel = settings.update_channel === "beta" ? "stable" : "beta";
    renderWizard();
    send("update_settings", { patch: { update_channel: settings.update_channel } });
  });

  let randomThemePicked = false;
  let lastResolvedUiTheme = null;

  function applySettings(next) {
    const wasCompleted = settings.onboarding_completed;
    settings = { ...settings, ...next };
    // Random theme on every newly opened New Tab (once per newtab instance)
    if (settings.random_theme_on_newtab && !randomThemePicked && settings.onboarding_completed) {
      randomThemePicked = true;
      const pool = [...THEME_CYCLE, ...userThemes.map((p) => p.id)];
      if (pool.length > 1) {
        const candidates = pool.filter((id) => id !== settings.theme);
        settings.theme = candidates[Math.floor(Math.random() * candidates.length)];
      }
    }
    if (wasCompleted === true && settings.onboarding_completed === false) {
      wizDismissedSession = false;
      wizStep = 0;
    }
    window.__STRYX_LANG = settings.language || "fr";
    window.STRYX_BRAND.applyUiTheme(settings.ui_theme || "dark", lastResolvedUiTheme);
    window.STRYX_BRAND.applyAccent(settings.accent_color || "#ffffff");
    if (window.STRYX_SFX) {
      window.STRYX_SFX.configure({ enabled: !!settings.ui_sfx_enabled, pack: settings.ui_sfx_pack || "mechanical" });
    }
    searchInput.placeholder = window.t("searchPlaceholder", settings.language);
    const custLbl = document.getElementById("customizeLabel");
    if (custLbl) custLbl.textContent = window.t("customize", settings.language);
    const custBtn = document.getElementById("customizeBtn");
    if (custBtn) custBtn.title = window.t("customize", settings.language);
    const creditTextEl = document.getElementById("brandCreditText");
    if (creditTextEl) creditTextEl.textContent = settings.language === "en" ? "Made by" : "Fait par";
    updateClock();
    applyTheme(false);
    renderEngineMenu();
    renderShortcuts();
    renderMediaDock();
    renderMdEqDrawer();
    renderWizard();
  }

  window.__stryxMediaState = function (data) {
    activeMedia = data || null;
    renderMediaDock();
  };

  window.__stryxSetTabVisible = function (visible) {
    if (visible) {
      if (!animationsPaused) stage.setOptions({ paused: false });
      syncAudio();
    } else {
      stage.setOptions({ paused: true });
    }
  };

  window.__stryxApplyState = function (data) {
    if (data && Array.isArray(data.userThemes)) userThemes = data.userThemes;
    if (data && Array.isArray(data.userSounds)) userSounds = data.userSounds;
    if (data && data.resolvedUiTheme) lastResolvedUiTheme = data.resolvedUiTheme;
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

  // Click character on left half to trigger blink, always close floating popover on outside click
  // (NEVER close when clicking #mdEq or anything inside .media-dock!)
  document.addEventListener("pointerdown", (e) => {
    send("close_omnibox_suggest");
    if (!e.target.closest(".search-bar")) {
      clearTimeout(ntSugTimer);
      hideNewtabSuggestions();
    }
  }, true);
  window.addEventListener("blur", () => {
    clearTimeout(ntSugTimer);
    hideNewtabSuggestions();
  });

  document.addEventListener("click", (e) => {
    if (e.target.closest(".media-dock, .hero, .bottom-bar, .anim-toggle, .modal-backdrop, .engine-menu")) {
      return;
    }
    send("close_panel");
    if (e.clientX < window.innerWidth * 0.48 && settings.theme && (settings.theme.startsWith("anime-") || settings.theme.startsWith("gaming-"))) {
      stage.triggerBlink(false);
    }
  });

  // Search form + inline live autocomplete & history suggestions
  const searchSuggest = document.getElementById("searchSuggest");
  let ntSugSeq = 0;
  let ntSugTimer = null;
  let ntSugItems = [];
  let ntSugIdx = -1;

  const SUG_IC = {
    search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
    history: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3.5 2"/></svg>`,
    bookmark: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="m12 3 2.85 5.77L21 9.67l-4.5 4.38 1.06 6.19L12 17.32l-5.56 2.92L7.5 14.05 3 9.67l6.15-.9L12 3Z"/></svg>`,
    url: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/></svg>`
  };

  function hideNewtabSuggestions() {
    ntSugItems = [];
    ntSugIdx = -1;
    if (searchSuggest) searchSuggest.classList.add("hidden");
  }

  function renderNewtabSuggestions(items) {
    if (!searchSuggest) return;
    ntSugItems = Array.isArray(items) ? items : [];
    ntSugIdx = -1;
    if (!ntSugItems.length || document.activeElement !== searchInput) {
      searchSuggest.classList.add("hidden");
      return;
    }
    searchSuggest.innerHTML = "";
    ntSugItems.slice(0, 5).forEach((it, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ns-row";
      btn.setAttribute("role", "option");
      const ic = document.createElement("span");
      ic.className = "ns-ic " + (it.kind || "search");
      if ((it.kind === "history" || it.kind === "bookmark" || it.kind === "url") && /^https?:\/\//i.test(it.value || "")) {
        try {
          const dom = new URL(it.value).hostname.replace(/^www\./, "");
          const img = document.createElement("img");
          img.src = `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(dom)}`;
          img.referrerPolicy = "no-referrer";
          img.style.cssText = "width:15px;height:15px;border-radius:3px;display:block;";
          img.onerror = () => { ic.innerHTML = SUG_IC[it.kind] || SUG_IC.url; };
          ic.appendChild(img);
        } catch {
          ic.innerHTML = SUG_IC[it.kind] || SUG_IC.search;
        }
      } else {
        ic.innerHTML = SUG_IC[it.kind] || SUG_IC.search;
      }
      const meta = document.createElement("div");
      meta.className = "ns-meta";
      const st = document.createElement("strong");
      st.textContent = it.title || it.value;
      meta.appendChild(st);
      if (it.subtitle) {
        const sm = document.createElement("small");
        sm.textContent = it.subtitle;
        meta.appendChild(sm);
      }
      btn.appendChild(ic);
      btn.appendChild(meta);
      if (it.kind === "bookmark" || it.kind === "history") {
        const tag = document.createElement("span");
        tag.className = "ns-tag";
        tag.textContent = it.kind === "bookmark" ? "Favori" : "Historique";
        btn.appendChild(tag);
      }
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        hideNewtabSuggestions();
        send("navigate", { input: it.value });
      });
      searchSuggest.appendChild(btn);
    });
    searchSuggest.classList.remove("hidden");
  }

  function updateNewtabSuggestSelection() {
    if (!searchSuggest) return;
    searchSuggest.querySelectorAll(".ns-row").forEach((r, i) => {
      r.classList.toggle("selected", i === ntSugIdx);
    });
  }

  function requestNewtabSuggestions(delayMs) {
    clearTimeout(ntSugTimer);
    ntSugTimer = setTimeout(() => {
      if (document.activeElement !== searchInput) return;
      ntSugSeq += 1;
      send("query_suggestions", {
        source: "newtab",
        query: searchInput.value,
        seq: ntSugSeq
      });
    }, delayMs);
  }

  window.__stryxNewtabSuggestions = function (payload) {
    if (!payload || payload.seq < ntSugSeq) return;
    renderNewtabSuggestions(payload.items);
  };

  searchInput.addEventListener("focus", () => {
    engineMenu.classList.add("hidden");
    requestNewtabSuggestions(35);
  });
  searchInput.addEventListener("input", () => {
    ntSugIdx = -1;
    requestNewtabSuggestions(75);
  });
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && ntSugItems.length && !searchSuggest.classList.contains("hidden")) {
      e.preventDefault();
      const pick = ntSugItems[ntSugIdx >= 0 ? ntSugIdx : 0];
      if (pick && pick.value) searchInput.value = pick.value;
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!ntSugItems.length || searchSuggest.classList.contains("hidden")) return;
      e.preventDefault();
      const delta = e.key === "ArrowDown" ? 1 : -1;
      ntSugIdx = ntSugIdx < 0
        ? (delta > 0 ? 0 : ntSugItems.length - 1)
        : (ntSugIdx + delta + ntSugItems.length) % ntSugItems.length;
      if (ntSugItems[ntSugIdx]) searchInput.value = ntSugItems[ntSugIdx].value;
      updateNewtabSuggestSelection();
    } else if (e.key === "Escape") {
      clearTimeout(ntSugTimer);
      hideNewtabSuggestions();
    }
  });
  searchInput.addEventListener("blur", () => {
    clearTimeout(ntSugTimer);
    setTimeout(hideNewtabSuggestions, 160);
  });

  document.getElementById("searchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const chosen = (ntSugIdx >= 0 && ntSugItems[ntSugIdx])
      ? ntSugItems[ntSugIdx].value
      : searchInput.value.trim();
    if (!chosen) return;
    clearTimeout(ntSugTimer);
    hideNewtabSuggestions();
    send("navigate", { input: chosen });
  });

  engineBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    hideNewtabSuggestions();
    engineMenu.classList.toggle("hidden");
  });
  document.addEventListener("click", (e) => {
    engineMenu.classList.add("hidden");
    if (!e.target.closest(".search-bar")) hideNewtabSuggestions();
  });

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
  const customizeBtn = document.getElementById("customizeBtn");
  if (customizeBtn) customizeBtn.addEventListener("click", () => send("new_or_focus_internal", { url: "stryx://settings#themes" }));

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

  // Inline Voice Recording Bubble (replaces mic icon, transcribes directly into searchInput — click again to stop & keep text!)
  const searchForm = document.getElementById("searchForm");
  const voiceBtn = document.getElementById("voiceBtn");
  const voiceMicIcon = document.getElementById("voiceMicIcon");
  const voiceLiveBars = document.getElementById("voiceLiveBars");
  const voiceInlineTip = document.getElementById("voiceInlineTip");
  let activeRecog = null;
  let tipTimer = null;
  let voiceListening = false;
  let voiceBaseText = "";
  let voiceFinalText = "";

  function showVoiceTip(msg, ms) {
    clearTimeout(tipTimer);
    voiceInlineTip.textContent = msg;
    voiceInlineTip.classList.remove("hidden");
    if (ms > 0) {
      tipTimer = setTimeout(() => voiceInlineTip.classList.add("hidden"), ms);
    }
  }

  function setVoiceUi(listening) {
    voiceListening = listening;
    voiceBtn.classList.toggle("listening", listening);
    voiceBtn.setAttribute("aria-pressed", String(listening));
    voiceBtn.title = listening
      ? (settings.language === "en" ? "Stop recording (keep text)" : "Arrêter l'enregistrement (garder le texte)")
      : (settings.language === "en" ? "Voice search" : "Recherche vocale");
    voiceMicIcon.classList.toggle("hidden", listening);
    voiceLiveBars.classList.toggle("hidden", !listening);
    searchForm.classList.toggle("voice-active", listening);
  }

  function stopVoice(keepText) {
    const rec = activeRecog;
    activeRecog = null;
    if (rec) {
      try { rec.stop(); } catch (_) {}
    }
    setVoiceUi(false);
    searchInput.placeholder = window.t("searchPlaceholder", settings.language);
    if (keepText && searchInput.value.trim()) {
      searchInput.focus();
      showVoiceTip(settings.language === "en" ? "Text saved — press Enter or → to search" : "Texte enregistré — Entrée ou → pour rechercher", 2400);
    } else {
      voiceInlineTip.classList.add("hidden");
    }
  }

  function startVoice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      showVoiceTip(settings.language === "en" ? "Voice recognition unavailable in WebView2" : "Reconnaissance vocale indisponible", 3200);
      return;
    }
    try {
      const recog = new SR();
      activeRecog = recog;
      voiceBaseText = searchInput.value.trim();
      voiceFinalText = "";
      recog.lang = settings.voice_lang || (settings.language === "en" ? "en-US" : "fr-FR");
      recog.continuous = true;
      recog.interimResults = true;
      recog.maxAlternatives = 1;

      setVoiceUi(true);
      searchInput.placeholder = settings.language === "en" ? "Listening… speak now" : "Écoute en cours… parlez maintenant";
      showVoiceTip(settings.language === "en" ? "Listening… click the bubble to stop" : "Écoute en cours… recliquez pour arrêter", 0);

      recog.onresult = (ev) => {
        let interim = "";
        let finalChunk = "";
        for (let i = 0; i < ev.results.length; i++) {
          const t = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) finalChunk += t + " ";
          else interim += t;
        }
        voiceFinalText = finalChunk.trim();
        const spoken = `${voiceFinalText} ${interim}`.trim();
        searchInput.value = [voiceBaseText, spoken].filter(Boolean).join(" ").trim();
      };
      recog.onerror = (ev) => {
        if (activeRecog !== recog) return;
        const msg = ev.error === "not-allowed"
          ? (settings.language === "en" ? "Microphone permission denied in Windows" : "Accès micro refusé dans Windows")
          : `Micro : ${ev.error || "erreur"}`;
        activeRecog = null;
        setVoiceUi(false);
        searchInput.placeholder = window.t("searchPlaceholder", settings.language);
        showVoiceTip(msg, 3400);
      };
      recog.onend = () => {
        if (activeRecog === recog) {
          activeRecog = null;
          setVoiceUi(false);
          searchInput.placeholder = window.t("searchPlaceholder", settings.language);
          if (searchInput.value.trim()) {
            showVoiceTip(settings.language === "en" ? "Text saved — click → to search" : "Texte enregistré — cliquez sur → pour rechercher", 2400);
          } else {
            voiceInlineTip.classList.add("hidden");
          }
        }
      };
      recog.start();
    } catch (_) {
      activeRecog = null;
      setVoiceUi(false);
      showVoiceTip(settings.language === "en" ? "Could not start microphone" : "Impossible de démarrer le micro", 3200);
    }
  }

  voiceBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (voiceListening || activeRecog) stopVoice(true);
    else startVoice();
  });

  // Stop recording cleanly if user submits or presses Enter
  searchForm.addEventListener("submit", () => {
    if (voiceListening || activeRecog) stopVoice(false);
  });

  send("internal_ready", { page: "newtab" });
})();
