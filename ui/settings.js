(function () {
  const send = window.STRYX_BRAND.send;
  let settings = {};
  let meta = { tabs: [], totalBlocked: 0 };
  let userThemes = [];
  let userSounds = [];
  const ambientAudio = new window.StryxAmbientAudio();

  const swatchesBox = document.getElementById("accentSwatches");
  const studioSwatches = document.getElementById("studioSwatches");
  const themesGrid = document.getElementById("themesGrid");
  const tabsStatusList = document.getElementById("tabsStatusList");
  const whitelistBox = document.getElementById("whitelistBox");
  const studioWordmark = document.getElementById("studioWordmark");
  studioWordmark.innerHTML = window.STRYX_BRAND.wordmarkSvg;

  let activeFilter = "all";
  let studioStage = null;

  function ensureStudio() {
    if (studioStage) {
      studioStage.resize();
      return;
    }
    studioStage = new window.StryxLiveStage({
      skyCanvas: document.getElementById("studioSky"),
      glCanvas: document.getElementById("studioGl"),
      fxCanvas: document.getElementById("studioFx"),
      theme: settings.theme || "anime-selene",
      accent: settings.accent_color || "#ffffff",
      shootingStars: settings.shooting_stars !== false,
      homeBlink: settings.home_blink !== false,
      cursorSparkles: settings.cursor_sparkles !== false,
      compact: true,
      characterBasePath: "/assets/themes"
    });
  }

  function registerPacksOnStudio() {
    if (!studioStage) return;
    for (const pack of userThemes) {
      if (pack.mode === "character") {
        const openUrl = `/assets/user-themes/${encodeURIComponent(pack.id)}/${encodeURIComponent(pack.open_file)}`;
        const closedUrl = pack.closed_file
          ? `/assets/user-themes/${encodeURIComponent(pack.id)}/${encodeURIComponent(pack.closed_file)}`
          : openUrl;
        studioStage.registerCustomTheme(pack.id, {
          openUrl,
          closedUrl,
          face: pack.face_center || [0.27, 0.35],
          hasBlink: !!pack.has_blink
        });
      }
    }
    if (settings.custom_animated && settings.custom_wallpaper_path) {
      const bust = encodeURIComponent(settings.custom_wallpaper_path + "|" + (settings.custom_wallpaper_closed_path || ""));
      const openUrl = `/assets/custom-wallpaper?v=${bust}`;
      const closedUrl = settings.custom_wallpaper_closed_path
        ? `/assets/custom-wallpaper-closed?v=${bust}`
        : openUrl;
      studioStage.registerCustomTheme("custom", {
        openUrl,
        closedUrl,
        face: [0.27, 0.35],
        hasBlink: !!settings.custom_wallpaper_closed_path
      });
    } else if (studioStage.charConfigs && studioStage.charConfigs.custom) {
      delete studioStage.charConfigs.custom;
    }
  }

  function updateStudio() {
    const panel = document.getElementById("panel-themes");
    if (!panel.classList.contains("active")) return;
    ensureStudio();
    registerPacksOnStudio();
    const theme = settings.theme || "anime-selene";
    const th = window.STRYX_BRAND.themes.find((x) => x.id === theme);
    const pack = userThemes.find((x) => x.id === theme);
    const lang = settings.language || "fr";
    document.getElementById("studioThemeName").textContent = pack ? pack.name : th ? (th[lang] || th.fr).name : theme;
    const now = new Date();
    document.getElementById("studioTime").textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    studioStage.setOptions({
      theme,
      accent: settings.accent_color || "#ffffff",
      shootingStars: !!settings.shooting_stars,
      homeBlink: !!settings.home_blink,
      cursorSparkles: !!settings.cursor_sparkles
    });
  }

  document.getElementById("studioPreview").addEventListener("click", () => {
    if (studioStage) {
      if (settings.theme && (settings.theme.startsWith("anime-") || studioStage.charConfigs[settings.theme])) studioStage.triggerBlink(true);
      else studioStage.spawnShootingStar();
    }
  });
  document.getElementById("studioPickMedia").addEventListener("click", () => send("pick_custom_wallpaper"));
  document.getElementById("studioImportFolder").addEventListener("click", () => send("import_theme_folder"));

  document.querySelectorAll("#themeFilters .filter-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#themeFilters .filter-pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      activeFilter = pill.dataset.filter;
      renderThemes();
    });
  });

  function setActiveTab(tabId) {
    if (tabId === "updates") {
      send("navigate", { input: "stryx://updates" });
      return;
    }
    document.querySelectorAll(".subtab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${tabId}`));
    if (tabId === "themes") setTimeout(updateStudio, 20);
  }

  document.querySelectorAll(".subtab").forEach((btn) => {
    btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
  });

  if (location.hash === "#themes") setActiveTab("themes");
  else if (location.hash === "#perf") setActiveTab("perf");
  else if (location.hash === "#privacy") setActiveTab("privacy");

  function renderSwatchesInto(container) {
    if (!container) return;
    container.innerHTML = "";
    for (const preset of window.STRYX_BRAND.accentPresets) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `swatch${(settings.accent_color || "#ffffff").toLowerCase() === preset.hex.toLowerCase() ? " active" : ""}`;
      b.style.background = preset.hex;
      b.title = preset.name;
      b.addEventListener("click", () => {
        settings.accent_color = preset.hex;
        window.STRYX_BRAND.applyAccent(preset.hex);
        renderSwatches();
        updateStudio();
        send("update_settings", { patch: { accent_color: preset.hex } });
      });
      container.appendChild(b);
    }
  }

  function renderSwatches() {
    renderSwatchesInto(swatchesBox);
    renderSwatchesInto(studioSwatches);
  }

  function renderSounds() {
    const grid = document.getElementById("soundGrid");
    if (!grid) return;
    const lang = settings.language || "fr";
    grid.innerHTML = "";
    const volPct = Math.round((typeof settings.ambient_volume === "number" ? settings.ambient_volume : 0.35) * 100);
    document.getElementById("ambientVolSlider").value = String(volPct);
    document.getElementById("ambientVolLabel").textContent = `${volPct}%`;

    const all = [
      ...window.STRYX_AMBIENT_SOUNDS.map((s) => ({ id: s.id, name: lang === "en" ? s.en : s.fr, desc: lang === "en" ? s.descEn : s.descFr, custom: false })),
      ...userSounds.map((s) => ({ id: s.id, filename: s.filename, name: s.name, desc: "Fichier audio importé", custom: true }))
    ];
    for (const s of all) {
      const tile = document.createElement("div");
      tile.className = `sound-tile${settings.ambient_sound_id === s.id ? " active" : ""}`;
      tile.innerHTML = `<strong></strong><small></small>${s.custom ? `<button type="button" class="sound-del-btn" title="Supprimer">×</button>` : ""}`;
      tile.querySelector("strong").textContent = s.name;
      tile.querySelector("small").textContent = s.desc;
      tile.addEventListener("click", (e) => {
        if (e.target.closest(".sound-del-btn")) return;
        settings.ambient_sound_id = s.id;
        renderSounds();
        send("update_settings", { patch: { ambient_sound_id: s.id } });
      });
      const del = tile.querySelector(".sound-del-btn");
      if (del) {
        del.addEventListener("click", (e) => {
          e.stopPropagation();
          send("delete_user_sound", { filename: s.filename });
        });
      }
      grid.appendChild(tile);
    }
  }

  function renderThemes() {
    const lang = settings.language || "fr";
    themesGrid.innerHTML = "";
    themesGrid.style.display = "block";

    const groups = [
      { id: "character", title: lang === "en" ? "Animated Characters (WebGL2 Hair Sway)" : "Personnages animés (dossiers anime-*)" },
      { id: "cosmos", title: lang === "en" ? "Procedural Cosmos & Planets (60fps)" : "Cosmos & Planètes (avec & sans anneaux, 60fps)" },
      { id: "scenic", title: lang === "en" ? "Animated Scenes & Pro (60fps)" : "Décors animés & Pro (60fps)" },
      { id: "pro", title: lang === "en" ? "Custom & Imported Folder Packs" : "Personnalisé & Packs importés (dossiers)" }
    ];

    for (const grp of groups) {
      if (activeFilter !== "all" && activeFilter !== grp.id) continue;
      const items = window.STRYX_BRAND.themes.filter((x) => x.group === grp.id);
      const packItems = grp.id === "pro" ? userThemes : [];
      if (!items.length && !packItems.length) continue;

      const hdr = document.createElement("div");
      hdr.className = "theme-group-header";
      hdr.textContent = grp.title;
      themesGrid.appendChild(hdr);

      const grid = document.createElement("div");
      grid.className = "themes-grid";

      for (const th of items) {
        const copy = th[lang] || th.fr;
        const isActive = (settings.theme || "anime-selene") === th.id;
        const card = document.createElement("div");
        card.className = `theme-card${isActive ? " active" : ""}`;

        let previewCls = "theme-preview";
        if (th.id === "cyber-minimal") previewCls += " cyber";
        else if (th.id === "cosmos-blackhole") previewCls += " cosmos-bh";
        else if (th.id === "cosmos-quasar") previewCls += " cosmos-quasar";
        else if (th.id === "cosmos-saturn") previewCls += " cosmos-sat";
        else if (th.id === "cosmos-exoplanet" || th.id === "cosmos-iceplanet") previewCls += " cosmos-exo";
        else if (th.id === "cosmos-eclipse" || th.id === "cosmos-binary") previewCls += " cosmos-ecl";
        else if (th.id === "cosmos-nebula" || th.id === "cosmos-wormhole") previewCls += " cosmos-neb";
        else if (th.id.startsWith("scene-")) previewCls += " cyber";

        const imgSrc = th.id === "custom" ? `/assets/custom-wallpaper?v=${Date.now()}` : th.img;
        const imgHtml = th.img ? `<img src="${imgSrc}" alt="" onerror="this.style.display='none'">` : "";
        const liveTag = th.isCharacter
          ? `<span class="theme-live-pill">${th.hasBlink ? "WebGL2 • Blink" : "WebGL2 • Live"}</span>`
          : (th.group === "cosmos" || th.group === "scenic")
            ? `<span class="theme-live-pill">60fps Live</span>`
            : "";

        const customActions = th.id === "custom"
          ? `<div class="theme-actions">
               <button type="button" class="btn btn-primary pick-wp">Image / Vidéo</button>
               <button type="button" class="btn pick-closed">Clignement…</button>
               <button type="button" class="btn import-folder">Dossier…</button>
               ${settings.custom_wallpaper_path ? `<button type="button" class="btn reset-wp">${window.t("removeWallpaper", lang)}</button>` : ""}
             </div>
             <div class="theme-mini-toggle">
               <span>Animation WebGL2 (cheveux &amp; étoiles)</span>
               <button type="button" class="toggle${settings.custom_animated ? " on" : ""} toggle-custom-anim"></button>
             </div>`
          : "";

        card.innerHTML = `
          <div class="${previewCls}">
            ${imgHtml}
            ${liveTag}
            <span class="theme-preview-badge">${lang === "en" ? "Active" : "Actif"}</span>
          </div>
          <div class="theme-body">
            <strong>${copy.name}</strong>
            <small>${copy.desc}</small>
            ${customActions}
          </div>
        `;

        card.addEventListener("click", (e) => {
          if (e.target.closest(".pick-wp, .pick-closed, .import-folder, .reset-wp, .toggle-custom-anim")) return;
          if (th.id === "custom" && !settings.custom_wallpaper_path) {
            send("pick_custom_wallpaper");
            return;
          }
          settings.theme = th.id;
          renderThemes();
          updateStudio();
          send("update_settings", { patch: { theme: th.id } });
        });

        const pick = card.querySelector(".pick-wp");
        if (pick) pick.addEventListener("click", (e) => { e.stopPropagation(); send("pick_custom_wallpaper"); });
        const pickClosed = card.querySelector(".pick-closed");
        if (pickClosed) pickClosed.addEventListener("click", (e) => { e.stopPropagation(); send("pick_custom_closed"); });
        const importDir = card.querySelector(".import-folder");
        if (importDir) importDir.addEventListener("click", (e) => { e.stopPropagation(); send("import_theme_folder"); });
        const reset = card.querySelector(".reset-wp");
        if (reset) reset.addEventListener("click", (e) => { e.stopPropagation(); send("clear_custom_wallpaper"); });
        const animBtn = card.querySelector(".toggle-custom-anim");
        if (animBtn) animBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          settings.custom_animated = !settings.custom_animated;
          renderThemes();
          updateStudio();
          send("update_settings", { patch: { custom_animated: settings.custom_animated } });
        });

        grid.appendChild(card);
      }

      // Render imported user theme packs
      for (const pack of packItems) {
        const isActive = settings.theme === pack.id;
        const card = document.createElement("div");
        card.className = `theme-card${isActive ? " active" : ""}`;
        card.style.position = "relative";
        const thumbUrl = `/assets/user-themes/${encodeURIComponent(pack.id)}/${encodeURIComponent(pack.open_file)}`;
        const isVid = pack.open_file.endsWith(".mp4") || pack.open_file.endsWith(".webm");
        const pill = pack.has_blink ? "Pack • Blink" : pack.mode === "character" ? "Pack • WebGL2" : "Pack • Média";
        card.innerHTML = `
          <button type="button" class="theme-card-del" title="Supprimer ce pack">×</button>
          <div class="theme-preview">
            ${isVid ? "" : `<img src="${thumbUrl}" alt="" onerror="this.style.display='none'">`}
            <span class="theme-live-pill">${pill}</span>
            <span class="theme-preview-badge">Actif</span>
          </div>
          <div class="theme-body">
            <strong></strong>
            <small></small>
          </div>
        `;
        card.querySelector("strong").textContent = pack.name;
        card.querySelector("small").textContent = pack.desc;
        card.addEventListener("click", (e) => {
          if (e.target.closest(".theme-card-del")) return;
          settings.theme = pack.id;
          renderThemes();
          updateStudio();
          send("update_settings", { patch: { theme: pack.id } });
        });
        card.querySelector(".theme-card-del").addEventListener("click", (e) => {
          e.stopPropagation();
          send("delete_user_theme", { id: pack.id });
        });
        grid.appendChild(card);
      }

      themesGrid.appendChild(grid);
    }
  }

  function renderPerf() {
    const lang = settings.language || "fr";
    tabsStatusList.innerHTML = "";
    for (const tab of meta.tabs || []) {
      const row = document.createElement("div");
      row.className = "tab-status-row";
      const cls = tab.unloaded ? "unloaded" : tab.sleeping ? "sleeping" : "";
      const label = tab.unloaded ? window.t("unloaded", lang) : tab.sleeping ? window.t("sleeping", lang) : window.t("active", lang);
      row.innerHTML = `<div class="info"><strong></strong><small></small></div><span class="pill-state ${cls}">${label}</span>`;
      row.querySelector("strong").textContent = tab.title || window.t("newTab", lang);
      row.querySelector("small").textContent = tab.displayUrl || tab.url || "";
      tabsStatusList.appendChild(row);
    }
  }

  function renderPrivacy() {
    const count = meta.totalBlocked || 0;
    document.getElementById("totalBlockedText").textContent = settings.language === "en"
      ? `${count} request(s) blocked in total`
      : `${count} requête(s) bloquée(s) au total`;

    const wl = settings.adblock_whitelist || [];
    if (wl.length === 0) {
      whitelistBox.textContent = settings.language === "en" ? "No whitelisted domains." : "Aucun domaine autorisé.";
      return;
    }
    whitelistBox.innerHTML = "";
    for (const domain of wl) {
      const item = document.createElement("div");
      item.className = "wl-item";
      item.innerHTML = `<span></span><button class="btn" style="height:26px;padding:0 10px;font-size:12px;">×</button>`;
      item.querySelector("span").textContent = domain;
      item.querySelector("button").addEventListener("click", () => {
        send("toggle_adblock_whitelist", { domain });
      });
      whitelistBox.appendChild(item);
    }
  }

  function applyI18n() {
    const lang = settings.language || "fr";
    window.__STRYX_LANG = lang;
    document.getElementById("pageTitle").textContent = window.t("settings", lang);
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = window.t(el.dataset.i18n, lang);
    });
  }

  function syncUi() {
    window.STRYX_BRAND.applyAccent(settings.accent_color || "#ffffff");
    applyI18n();
    document.getElementById("optLanguage").value = settings.language || "fr";
    document.getElementById("optEngine").value = settings.search_engine || "google";
    document.getElementById("optSleep").value = String(settings.sleep_after_minutes ?? 5);
    document.getElementById("optUnload").value = String(settings.unload_after_minutes ?? 30);

    document.querySelectorAll(".toggle[data-key]").forEach((btn) => {
      const val = !!settings[btn.dataset.key];
      btn.setAttribute("aria-checked", String(val));
      btn.classList.toggle("on", val);
    });

    renderSwatches();
    renderSounds();
    renderThemes();
    renderPerf();
    renderPrivacy();
    updateStudio();
  }

  window.__stryxApplyState = function (data) {
    if (!data) return;
    if (Array.isArray(data.userThemes)) userThemes = data.userThemes;
    if (Array.isArray(data.userSounds)) userSounds = data.userSounds;
    if (data.settings) settings = data.settings;
    if (data.tabs) meta.tabs = data.tabs;
    if (typeof data.totalBlocked === "number") meta.totalBlocked = data.totalBlocked;
    syncUi();
  };

  // Wire controls
  document.getElementById("homeBtn").addEventListener("click", () => send("navigate", { input: "stryx://newtab" }));
  document.getElementById("optLanguage").addEventListener("change", (e) => {
    settings.language = e.target.value;
    syncUi();
    send("update_settings", { patch: { language: e.target.value } });
  });
  document.getElementById("optEngine").addEventListener("change", (e) => {
    send("update_settings", { patch: { search_engine: e.target.value } });
  });
  document.getElementById("optSleep").addEventListener("change", (e) => {
    send("update_settings", { patch: { sleep_after_minutes: parseInt(e.target.value, 10) } });
  });
  document.getElementById("optUnload").addEventListener("change", (e) => {
    send("update_settings", { patch: { unload_after_minutes: parseInt(e.target.value, 10) } });
  });
  document.getElementById("defaultBrowserBtn").addEventListener("click", () => send("open_default_browser_settings"));
  document.getElementById("relaunchWizardBtn").addEventListener("click", () => {
    send("update_settings", { patch: { onboarding_completed: false } });
    send("navigate", { input: "stryx://newtab" });
  });
  document.getElementById("addSoundBtn").addEventListener("click", () => send("pick_custom_sound"));
  document.getElementById("testSoundBtn").addEventListener("click", () => {
    ambientAudio.preview(settings.ambient_sound_id || "cosmos-drift", typeof settings.ambient_volume === "number" ? settings.ambient_volume : 0.35, 4000);
  });
  document.getElementById("ambientVolSlider").addEventListener("input", (e) => {
    const v = Number(e.target.value) / 100;
    settings.ambient_volume = v;
    document.getElementById("ambientVolLabel").textContent = `${e.target.value}%`;
    send("update_settings", { patch: { ambient_volume: v } });
  });
  document.getElementById("sleepNowBtn").addEventListener("click", () => send("sleep_inactive_tabs"));
  document.getElementById("openPrivateBtn").addEventListener("click", () => send("new_tab", { url: "stryx://newtab", incognito: true }));
  document.getElementById("clearHistoryBtn").addEventListener("click", () => send("clear_history"));
  document.getElementById("clearDownloadsBtn").addEventListener("click", () => send("clear_downloads"));
  document.getElementById("clearWhitelistBtn").addEventListener("click", () => send("update_settings", { patch: { adblock_whitelist: [] } }));

  document.querySelectorAll(".toggle[data-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.key;
      const next = !settings[key];
      settings[key] = next;
      document.querySelectorAll(`.toggle[data-key="${key}"]`).forEach((b) => {
        b.setAttribute("aria-checked", String(next));
        b.classList.toggle("on", next);
      });
      updateStudio();
      send("update_settings", { patch: { [key]: next } });
    });
  });

  send("internal_ready", { page: "settings" });
})();
