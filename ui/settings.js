(function () {
  const send = window.STRYX_BRAND.send;
  let settings = {};
  let meta = {
    tabs: [],
    bookmarks: [],
    history: [],
    closedHistory: [],
    downloads: [],
    totalBlocked: 0,
    perf: null,
    version: "0.9.13",
    updater: { status: "idle" },
    detectedBrowsers: [],
    detectedExtensions: [],
    webApps: [],
    profiles: [],
    activeProfileId: "default",
    resolvedUiTheme: null,
    lastImportReport: null,
    lastStatusMsg: null,
    draftTemplate: { open: null, closed: null, sound: null }
  };
  let newProfColor = "#7aa2ff";
  let activeHistTab = "all";
  let userThemes = [];
  let userSounds = [];
  const ambientAudio = new window.StryxAmbientAudio();
  const clearOpts = { history: true, cookies: false, cache: false, autofill: false, passwords: false };
  const SVG_PUZZLE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4.5a2 2 0 1 1 0 4H17a2 2 0 0 1 2 2v2.5a2 2 0 1 1 0 4V19a2 2 0 0 1-2 2h-3a2 2 0 1 1-4 0H7a2 2 0 0 1-2-2v-3a2 2 0 1 1 0-4V8a2 2 0 0 1 2-2h3.5a2 2 0 0 1 4-1.5Z"/></svg>`;
  const SVG_IMPORT = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`;
  const SVG_STAR = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="m12 3 2.85 5.77L21 9.67l-4.5 4.38 1.06 6.19L12 17.32l-5.56 2.92L7.5 14.05 3 9.67l6.15-.9L12 3Z"/></svg>`;
  let perfTimer = null;

  const studioSwatches = document.getElementById("studioSwatches");
  const themesGrid = document.getElementById("themesGrid");
  const tabsStatusList = document.getElementById("tabsStatusList");
  const whitelistBox = document.getElementById("whitelistBox");
  const studioWordmark = document.getElementById("studioWordmark");
  studioWordmark.innerHTML = window.STRYX_BRAND.wordmarkSvg;

  let activeFilter = "all";
  let studioStage = null;
  let themesRendered = false;

  function ensureStudio() {
    if (studioStage) { studioStage.resize(); return; }
    studioStage = new window.StryxLiveStage({
      skyCanvas: document.getElementById("studioSky"),
      glCanvas: document.getElementById("studioGl"),
      fxCanvas: document.getElementById("studioFx"),
      theme: settings.theme || "anime-selene",
      accent: settings.accent_color || "#ffffff",
      shootingStars: settings.shooting_stars !== false,
      homeBlink: settings.home_blink !== false,
      cursorSparkles: settings.cursor_sparkles !== false,
      ecoMode: !!settings.eco_gpu_mode,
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
        studioStage.registerCustomTheme(pack.id, { openUrl, closedUrl, face: pack.face_center || [0.27, 0.35], hasBlink: !!pack.has_blink });
      }
    }
    if (settings.custom_animated && settings.custom_wallpaper_path) {
      const bust = encodeURIComponent(settings.custom_wallpaper_path + "|" + (settings.custom_wallpaper_closed_path || ""));
      const openUrl = `/assets/custom-wallpaper?v=${bust}`;
      const closedUrl = settings.custom_wallpaper_closed_path ? `/assets/custom-wallpaper-closed?v=${bust}` : openUrl;
      studioStage.registerCustomTheme("custom", { openUrl, closedUrl, face: [0.27, 0.35], hasBlink: !!settings.custom_wallpaper_closed_path });
    }
  }

  function updateStudio() {
    const panel = document.getElementById("panel-themes");
    if (!panel || !panel.classList.contains("active")) return;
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
      cursorSparkles: !!settings.cursor_sparkles,
      ecoMode: !!settings.eco_gpu_mode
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
    if (tabId === "google") tabId = "account";
    if (!document.getElementById(`panel-${tabId}`)) tabId = "general";
    document.querySelectorAll(".sb-item").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${tabId}`));
    if (tabId === "themes") {
      if (!themesRendered) { renderThemes(); themesRendered = true; }
      if (studioStage) studioStage.setOptions({ paused: false });
      setTimeout(updateStudio, 20);
    } else if (studioStage) {
      studioStage.setOptions({ paused: true });
    }
    if (tabId === "updates") renderUpdatesPanel();
    if (tabId === "downloads") renderDownloadsPanel();
    if (tabId === "apps") send("reload_web_apps");
    if (tabId === "account" || tabId === "extensions") send("refresh_scan_cache");
    if (tabId === "perf") {
      send("request_perf");
      clearInterval(perfTimer);
      perfTimer = setInterval(() => {
        if (document.getElementById("panel-perf").classList.contains("active")) send("request_perf");
        else clearInterval(perfTimer);
      }, 3000);
    } else {
      clearInterval(perfTimer);
    }
  }
  window.__stryxSelectSection = setActiveTab;
  window.__stryxSetTabVisible = function (visible) {
    if (!visible) {
      if (studioStage) studioStage.setOptions({ paused: true });
      clearInterval(perfTimer);
      return;
    }
    const themesOpen = document.getElementById("panel-themes")?.classList.contains("active");
    if (themesOpen && studioStage) studioStage.setOptions({ paused: false });
    const perfOpen = document.getElementById("panel-perf")?.classList.contains("active");
    if (perfOpen) {
      send("request_perf");
      clearInterval(perfTimer);
      perfTimer = setInterval(() => {
        if (document.getElementById("panel-perf").classList.contains("active")) send("request_perf");
        else clearInterval(perfTimer);
      }, 3000);
    }
  };

  document.querySelectorAll(".sb-item").forEach((btn) => {
    btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
  });

  // Live sidebar settings search
  document.getElementById("settingsSearch").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    document.querySelectorAll(".sb-item").forEach((item) => {
      item.style.display = !q || item.textContent.toLowerCase().includes(q) ? "flex" : "none";
    });
    if (q) {
      const firstMatch = Array.from(document.querySelectorAll(".panel")).find((p) => p.textContent.toLowerCase().includes(q));
      if (firstMatch) setActiveTab(firstMatch.id.replace("panel-", ""));
    }
  });

  const initialHash = (location.hash || "").replace("#", "");
  if (initialHash) setActiveTab(initialHash);

  function renderUiThemeSwatches() {
    const grid = document.getElementById("uiThemeGrid");
    const badge = document.getElementById("uiThemeCurrentBadge");
    if (!grid) return;
    const pref = settings.ui_theme || "dark";
    const list = window.STRYX_BRAND.uiThemes || [];
    const cur = list.find((x) => x.id === pref) || list[0];
    if (badge && cur) badge.textContent = cur.label;
    grid.innerHTML = "";
    for (const item of list) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `ui-theme-chip${pref === item.id ? " active" : ""}`;
      btn.dataset.pickTheme = item.id;
      const dot = document.createElement("span");
      dot.className = "ui-theme-swatch";
      dot.style.background = item.swatch;
      const lbl = document.createElement("span");
      lbl.textContent = item.label;
      btn.appendChild(dot);
      btn.appendChild(lbl);
      btn.addEventListener("click", () => {
        settings.ui_theme = item.id;
        meta.resolvedUiTheme = null;
        window.STRYX_BRAND.applyUiTheme(item.id, null);
        window.STRYX_BRAND.applyAccent(settings.accent_color || "#ffffff");
        renderUiThemeSwatches();
        send("update_settings", { patch: { ui_theme: item.id } });
      });
      grid.appendChild(btn);
    }
  }

  function renderSwatches() {
    if (!studioSwatches) return;
    studioSwatches.innerHTML = "";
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
      studioSwatches.appendChild(b);
    }
  }

  function renderSounds() {
    const grid = document.getElementById("soundGrid");
    if (!grid) return;
    const lang = settings.language || "fr";
    grid.innerHTML = "";
    const volPct = Math.round((typeof settings.ambient_volume === "number" ? settings.ambient_volume : 0.30) * 100);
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
      if (del) del.addEventListener("click", (e) => { e.stopPropagation(); send("delete_user_sound", { filename: s.filename }); });
      grid.appendChild(tile);
    }
  }

  function renderThemes() {
    const lang = settings.language || "fr";
    themesGrid.innerHTML = "";
    themesGrid.style.display = "block";
    const groups = [
      { id: "female", title: "Personnages (WebGL2 — cheveux & clignement IA)" },
      { id: "gaming", title: "Légendes du gaming (13 — Miku, Teto, Cyberpunk, Halo, NieR, Witcher, GTA, Minecraft)" },
      { id: "cars", title: "Voitures & Motos (8 — spot asphalte noir sur fond étoilé)" },
      { id: "cosmos", title: "Cosmos, Planètes, ISS & Vaisseaux (NASA + Art)" },
      { id: "scenic", title: "Paysages & Décors monochromes (Fuji, Torii, Aurore, Phare…)" },
      { id: "pro", title: "Personnalisé & Templates créés (dossiers)" }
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
        const imgSrc = th.id === "custom" ? `/assets/custom-wallpaper?v=${Date.now()}` : th.img;
        const imgHtml = th.img ? `<img src="${imgSrc}" alt="" loading="lazy" decoding="async" onerror="this.style.display='none'">` : "";
        const liveTag = th.isCharacter ? `<span class="theme-live-pill">${th.hasBlink ? "WebGL2 • Blink" : "WebGL2 • Cheveux"}</span>` : th.isArt ? `<span class="theme-live-pill">WebGL2 • Art</span>` : "";
        const customActions = th.id === "custom"
          ? `<div class="theme-actions">
               <button type="button" class="btn btn-primary pick-wp">Image / Vidéo</button>
               <button type="button" class="btn pick-closed">Clignement…</button>
               <button type="button" class="btn import-folder">Dossier…</button>
               ${settings.custom_wallpaper_path ? `<button type="button" class="btn reset-wp">Retirer</button>` : ""}
             </div>`
          : "";
        card.innerHTML = `<div class="theme-preview">${imgHtml}${liveTag}<span class="theme-preview-badge">Actif</span></div><div class="theme-body"><strong>${copy.name}</strong><small>${copy.desc}</small>${customActions}</div>`;
        card.addEventListener("click", (e) => {
          if (e.target.closest(".pick-wp, .pick-closed, .import-folder, .reset-wp")) return;
          if (th.id === "custom" && !settings.custom_wallpaper_path) { send("pick_custom_wallpaper"); return; }
          settings.theme = th.id;
          renderThemes();
          updateStudio();
          send("update_settings", { patch: { theme: th.id } });
        });
        const pick = card.querySelector(".pick-wp"); if (pick) pick.addEventListener("click", (e) => { e.stopPropagation(); send("pick_custom_wallpaper"); });
        const pc = card.querySelector(".pick-closed"); if (pc) pc.addEventListener("click", (e) => { e.stopPropagation(); send("pick_custom_closed"); });
        const imp = card.querySelector(".import-folder"); if (imp) imp.addEventListener("click", (e) => { e.stopPropagation(); send("import_theme_folder"); });
        const rs = card.querySelector(".reset-wp"); if (rs) rs.addEventListener("click", (e) => { e.stopPropagation(); send("clear_custom_wallpaper"); });
        grid.appendChild(card);
      }
      for (const pack of packItems) {
        const isActive = settings.theme === pack.id;
        const card = document.createElement("div");
        card.className = `theme-card${isActive ? " active" : ""}`;
        card.style.position = "relative";
        const thumbUrl = `/assets/user-themes/${encodeURIComponent(pack.id)}/${encodeURIComponent(pack.open_file)}`;
        card.innerHTML = `<button type="button" class="theme-card-del" title="Supprimer">×</button><div class="theme-preview"><img src="${thumbUrl}" alt="" loading="lazy" decoding="async" onerror="this.style.display='none'"><span class="theme-live-pill">Pack</span><span class="theme-preview-badge">Actif</span></div><div class="theme-body"><strong></strong><small></small></div>`;
        card.querySelector("strong").textContent = pack.name;
        card.querySelector("small").textContent = pack.desc;
        card.addEventListener("click", (e) => {
          if (e.target.closest(".theme-card-del")) return;
          settings.theme = pack.id; renderThemes(); updateStudio();
          send("update_settings", { patch: { theme: pack.id } });
        });
        card.querySelector(".theme-card-del").addEventListener("click", (e) => { e.stopPropagation(); send("delete_user_theme", { id: pack.id }); });
        grid.appendChild(card);
      }
      themesGrid.appendChild(grid);
    }
  }

  function renderProfilesManager() {
    const listBox = document.getElementById("profilesList");
    const colBox = document.getElementById("newProfColors");
    if (!listBox || !colBox) return;

    const palette = ["#7aa2ff", "#6ee7b7", "#a78bfa", "#f472b6", "#fbbf24", "#ffffff"];
    colBox.innerHTML = "";
    for (const hex of palette) {
      const sw = document.createElement("button");
      sw.type = "button";
      sw.className = `swatch${newProfColor === hex ? " active" : ""}`;
      sw.style.background = hex;
      sw.addEventListener("click", () => { newProfColor = hex; renderProfilesManager(); });
      colBox.appendChild(sw);
    }

    listBox.innerHTML = "";
    const profs = meta.profiles || [];
    for (const p of profs) {
      const isCur = p.id === (meta.activeProfileId || "default");
      const row = document.createElement("div");
      row.className = "tab-status-row";
      row.innerHTML = `<div style="display:flex;align-items:center;gap:12px;min-width:0;flex:1;"><span class="prof-dot-lg"></span><div class="info"><strong></strong><small></small></div></div><div style="display:flex;gap:6px;">${!isCur ? `<button class="btn btn-primary open-prof" style="height:28px;font-size:12px;">Ouvrir</button>` : `<span class="pill-state">Actif</span>`}${p.id !== "default" ? `<button class="btn del-prof" style="height:28px;font-size:12px;">Supprimer</button>` : ""}</div>`;
      const dot = row.querySelector(".prof-dot-lg");
      dot.textContent = (p.name || "P").charAt(0).toUpperCase();
      dot.style.background = p.avatar_color || "#7aa2ff";
      row.querySelector("strong").textContent = p.name;
      row.querySelector("small").textContent = p.id === "default" ? "Profil principal par défaut" : `Données isolées • ${p.id}`;
      const op = row.querySelector(".open-prof");
      if (op) op.addEventListener("click", () => send("open_profile_window", { id: p.id }));
      const dp = row.querySelector(".del-prof");
      if (dp) dp.addEventListener("click", () => {
        if (confirm(`Supprimer le profil « ${p.name} » et toutes ses données ?`)) {
          send("delete_profile", { id: p.id });
        }
      });
      listBox.appendChild(row);
    }
  }

  function cleanGoogleName(raw, email) {
    let s = String(raw || "").trim();
    s = s.replace(/^(Compte\s+Google|Google\s+Account)\s*:?\s*/i, "");
    s = s.replace(/\s*,\s*(Abonnement|Google\s+One|Google\s+AI|Membre|Subscription|Plan|Offre).*$/i, "");
    s = s.replace(/\([\w.+-]+@[\w.-]+\.[a-z]{2,}\)/gi, "");
    s = s.replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "");
    s = s.replace(/^[,\s:()\-]+|[,\s:()\-]+$/g, "").trim();
    if (!s || /^(ouvrir|open|menu|param)/i.test(s)) {
      if (email && email.includes("@")) return email.split("@")[0];
      return "";
    }
    return s;
  }

  function renderAccountAndImport() {
    renderProfilesManager();
    const pickTog = document.getElementById("optShowProfilePicker");
    if (pickTog) {
      const on = meta.showPickerOnStartup !== false;
      pickTog.classList.toggle("on", on);
      pickTog.setAttribute("aria-checked", String(on));
    }
    const accTitle = document.getElementById("accTitle");
    const accSub = document.getElementById("accSub");
    const accAvatar = document.getElementById("accAvatarSlot");
    const accBadge = document.getElementById("accBadge");
    const btnG = document.getElementById("btnSignGoogle");
    const btnAddG = document.getElementById("btnAddGoogle");
    const btnRefG = document.getElementById("btnRefreshGoogle");
    const btnOutLook = document.getElementById("btnSignOutlook");
    const btnOut = document.getElementById("btnSignOut");
    if (settings.account_provider) {
      const niceName = cleanGoogleName(settings.account_name, settings.account_email);
      const isOutlook = settings.account_provider === "outlook";
      accTitle.textContent = isOutlook
        ? (niceName || "Compte Microsoft Outlook")
        : (niceName || "Compte Google");
      accSub.textContent = settings.account_email || "Session active dans le moteur WebView2.";
      if (accBadge) {
        accBadge.textContent = isOutlook ? "● Outlook connecté" : "● Google connecté";
        accBadge.classList.remove("hidden");
      }
      if (accAvatar) {
        accAvatar.innerHTML = "";
        const ch = (niceName || settings.account_email || "G").charAt(0).toUpperCase();
        const av = (settings.account_avatar_url || "").trim();
        if (av) {
          const img = document.createElement("img");
          img.referrerPolicy = "no-referrer";
          img.src = av;
          img.onload = () => { if (img.naturalWidth < 8) { img.remove(); accAvatar.textContent = ch; } };
          img.onerror = () => { img.remove(); accAvatar.textContent = ch; };
          accAvatar.appendChild(img);
        } else {
          accAvatar.textContent = ch;
        }
      }
      if (btnG) btnG.classList.add("hidden");
      if (btnOutLook) btnOutLook.classList.add("hidden");
      if (btnAddG) btnAddG.classList.toggle("hidden", isOutlook);
      if (btnRefG) btnRefG.classList.toggle("hidden", isOutlook);
      btnOut.classList.remove("hidden");
    } else {
      accTitle.textContent = "Aucun compte lié";
      accSub.textContent = "Connectez Google ou Outlook en un clic pour garder vos sessions actives.";
      if (accBadge) accBadge.classList.add("hidden");
      if (accAvatar) accAvatar.textContent = "S";
      if (btnG) btnG.classList.remove("hidden");
      if (btnOutLook) btnOutLook.classList.remove("hidden");
      if (btnAddG) btnAddG.classList.add("hidden");
      if (btnRefG) btnRefG.classList.add("hidden");
      btnOut.classList.add("hidden");
    }
    document.getElementById("syncFolderLabel").textContent = settings.sync_folder || "Aucun dossier de sync choisi";
    document.getElementById("lastSyncLabel").textContent = settings.last_sync_at
      ? `Dernière synchronisation : ${new Date(settings.last_sync_at).toLocaleString("fr-FR")}`
      : "Choisissez un dossier OneDrive, Google Drive ou local.";

    const bGrid = document.getElementById("detectedBrowsersGrid");
    bGrid.innerHTML = "";
    const browsers = meta.detectedBrowsers || [];
    if (!browsers.length) {
      bGrid.innerHTML = `<small style="color:#8b95a7;">Aucun profil Chrome/Edge/Brave/Firefox détecté sur ce PC.</small>`;
    } else {
      for (const br of browsers) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "google-service-card";
        b.innerHTML = `<span class="google-service-ic">${SVG_IMPORT}</span><div><strong>Importer ${br.name}</strong><small>${br.profile_count > 1 ? `${br.profile_count} profils • ` : ""}${br.has_bookmarks ? "Favoris • " : ""}${br.has_history ? "Historique • " : ""}${br.extension_count} ext.</small></div>`;
        b.addEventListener("click", () => {
          playImportAnimation(br.name);
          send("import_browser", {
            browserId: br.id,
            bookmarks: document.getElementById("impBookmarks").checked,
            history: document.getElementById("impHistory").checked
          });
        });
        bGrid.appendChild(b);
      }
    }
    const rep = document.getElementById("importReportBox");
    if (meta.lastImportReport) {
      const r = meta.lastImportReport;
      rep.textContent = `✓ ${r.browser} : +${r.bookmarks_added} favoris, +${r.history_added} pages d'historique, ${r.extensions_found.length} extensions détectées. ${r.note}`;
    } else {
      rep.textContent = "";
    }

    const gGrid = document.getElementById("googleServicesGrid");
    gGrid.innerHTML = "";
    const services = [
      ...(window.STRYX_BRAND.googleServices || []),
      { name: "Outlook Mail", url: "https://outlook.live.com", desc: "Messagerie Microsoft" }
    ];
    for (const s of services) {
      let dom = "google.com";
      try { dom = new URL(s.url).hostname; } catch (_) {}
      const b = document.createElement("button");
      b.type = "button";
      b.className = "google-service-card";
      b.innerHTML = `<span class="google-service-ic"><img src="https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(dom)}" alt="" onerror="this.remove()"></span><div><strong>${s.name}</strong><small>${s.desc}</small></div>`;
      b.onclick = () => send("new_tab", { url: s.url });
      gGrid.appendChild(b);
    }
  }

  function playImportAnimation(browserName) {
    const box = document.getElementById("importAnimBox");
    const title = document.getElementById("importAnimTitle");
    const pct = document.getElementById("importAnimPct");
    const fill = document.getElementById("importAnimFill");
    const steps = document.getElementById("importAnimSteps");
    if (!box) return;
    box.classList.remove("hidden");
    const phases = [
      { p: 20, t: `Analyse de ${browserName}…`, s: ["Profils", "Favoris", "Historique", "Extensions"], done: 0 },
      { p: 52, t: "Import des favoris…", s: ["✓ Profils", "Favoris…", "Historique", "Extensions"], done: 1 },
      { p: 80, t: "Lecture SQLite de l'historique…", s: ["✓ Profils", "✓ Favoris", "Historique…", "Extensions"], done: 2 },
      { p: 100, t: `Import ${browserName} terminé !`, s: ["✓ Profils", "✓ Favoris", "✓ Historique", "✓ Extensions"], done: 4 }
    ];
    phases.forEach((ph, i) => {
      setTimeout(() => {
        title.textContent = ph.t;
        pct.textContent = `${ph.p}%`;
        fill.style.width = `${ph.p}%`;
        steps.innerHTML = ph.s.map((x, idx) => `<span class="${idx < ph.done ? "done" : ""}">${x}</span>`).join("");
      }, i * 260);
    });
  }

  const ADBLOCK_EXT_RE = /adblock|adguard|ublock|ghostery|privacy\s*badger/i;

  function renderAdblockConflictBanner() {
    const installed = settings.installed_extensions || [];
    const activeBlockers = installed.filter((e) => e && e.enabled !== false && ADBLOCK_EXT_RE.test(e.name || ""));
    const containers = [
      document.getElementById("perfAdblockWarn"),
      document.getElementById("extAdblockWarn")
    ];
    for (const box of containers) {
      if (!box) continue;
      if (activeBlockers.length < 2) {
        box.classList.add("hidden");
        box.innerHTML = "";
        continue;
      }
      box.classList.remove("hidden");
      box.innerHTML = "";
      const metaDiv = document.createElement("div");
      metaDiv.className = "meta";
      metaDiv.style.flex = "1";
      metaDiv.style.minWidth = "220px";
      const strong = document.createElement("strong");
      const names = activeBlockers.map((e) => (e.name || "Extension").split(/\s+[-–—]\s+/)[0].trim()).join(", ");
      strong.textContent = `${activeBlockers.length} bloqueurs de publicités actifs en parallèle (${names})`;
      const small = document.createElement("small");
      small.textContent = "Chaque bloqueur Chromium consomme ~220–320 Mo de RAM en plus du bouclier Rust natif de STRYX.";
      metaDiv.appendChild(strong);
      metaDiv.appendChild(small);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-primary";
      btn.textContent = "Désactiver les doublons (garder le bouclier STRYX)";
      btn.addEventListener("click", () => {
        for (const ext of activeBlockers) {
          ext.enabled = false;
          send("toggle_extension", { id: ext.id, enabled: false });
        }
        renderAdblockConflictBanner();
      });
      box.appendChild(metaDiv);
      box.appendChild(btn);
    }
  }

  function renderExtensions() {
    renderAdblockConflictBanner();
    const instBox = document.getElementById("installedExtsBox");
    instBox.innerHTML = "";
    const installed = settings.installed_extensions || [];
    if (!installed.length) {
      instBox.innerHTML = `<div class="tab-status-row"><div class="info"><strong>Aucune extension chargée dans STRYX</strong><small>Cliquez sur « Charger un dossier… » ou « Tout charger » ci-dessous.</small></div></div>`;
    } else {
      for (const ext of installed) {
        const row = document.createElement("div");
        row.className = "tab-status-row";
        const ic = ext.icon_data ? `<img src="${ext.icon_data}" alt="">` : SVG_PUZZLE;
        const hasUi = !!(ext.popup_path || ext.options_path);
        row.innerHTML = `<div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;"><span class="ext-icon">${ic}</span><div class="info"><strong></strong><small></small></div></div><div style="display:flex;align-items:center;gap:8px;"><button class="btn pin-ext" style="height:28px;font-size:12px;">${ext.pinned ? "Épinglée" : "Épingler"}</button>${hasUi ? `<button class="btn open-ext" style="height:28px;font-size:12px;">Ouvrir</button>` : ""}<button type="button" class="toggle tog-ext${ext.enabled ? " on" : ""}" role="switch" aria-checked="${!!ext.enabled}" title="Activer / Désactiver"></button><button class="btn del-ext" style="height:28px;font-size:12px;">Retirer</button></div>`;
        row.querySelector("strong").textContent = `${ext.name}${ext.version ? ` (v${ext.version})` : ""}`;
        row.querySelector("small").textContent = ext.enabled ? (ext.pinned ? "Active • Épinglée dans la barre" : "Active • Dans le menu Extensions") : "Désactivée";
        row.querySelector(".pin-ext").addEventListener("click", () => send("toggle_pin_extension", { id: ext.id }));
        const op = row.querySelector(".open-ext");
        if (op) op.addEventListener("click", () => send("open_extension_popup", { id: ext.id, page: ext.popup_path || ext.options_path }));
        row.querySelector(".tog-ext").addEventListener("click", () => send("toggle_extension", { id: ext.id, enabled: !ext.enabled }));
        row.querySelector(".del-ext").addEventListener("click", () => send("remove_extension", { id: ext.id }));
        instBox.appendChild(row);
      }
    }

    const detBox = document.getElementById("detectedExtsBox");
    const detTitle = document.getElementById("detectedExtsTitle");
    const bulkBtn = document.getElementById("btnBulkImportExts");
    detBox.innerHTML = "";
    // Hide already-installed extensions from "Extensions détectées sur votre PC"
    const instIds = new Set(installed.map((x) => (x.id || "").toLowerCase()));
    const instNames = new Set(installed.map((x) => (x.name || "").trim().toLowerCase()));
    const det = (meta.detectedExtensions || []).filter((ext) => {
      if (instIds.has((ext.id || "").toLowerCase())) return false;
      if (ext.name && instNames.has(ext.name.trim().toLowerCase())) return false;
      return true;
    });
    if (detTitle) detTitle.textContent = `Extensions disponibles à importer (${det.length})`;
    if (bulkBtn) bulkBtn.textContent = det.length ? `Tout charger (${det.length})` : "Tout charger";
    if (!det.length) {
      detBox.innerHTML = `<div class="tab-status-row"><div class="info"><strong>Aucune nouvelle extension Chromium détectée</strong></div></div>`;
    } else {
      // Show ALL extensions across ALL profiles (NO .slice(0,20) truncation!)
      for (const ext of det) {
        const row = document.createElement("div");
        row.className = "tab-status-row";
        const ic = ext.icon_data ? `<img src="${ext.icon_data}" alt="">` : SVG_PUZZLE;
        row.innerHTML = `<div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;"><span class="ext-icon">${ic}</span><div class="info"><strong></strong><small></small></div></div><div style="display:flex;gap:6px;"><button class="btn try-ext" style="height:28px;font-size:12px;">Charger</button><button class="btn store-ext" style="height:28px;font-size:12px;">Store ↗</button></div>`;
        row.querySelector("strong").textContent = ext.name;
        row.querySelector("small").textContent = `${ext.browser} • ${ext.profile || "Default"} • v${ext.version} • ${ext.id}`;
        row.querySelector(".try-ext").addEventListener("click", () => send("install_detected_extension", { path: ext.path }));
        row.querySelector(".store-ext").addEventListener("click", () => send("new_tab", { url: ext.store_url }));
        detBox.appendChild(row);
      }
    }
  }

  function isSearchUrl(u) {
    return /google\.[a-z.]+\/search|duckduckgo\.com\/\?q=|bing\.com\/search|search\.brave\.com|ecosia\.org\/search|startpage\.com/.test(u || "");
  }
  function getDom(u) {
    try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; }
  }
  function fmtHM(iso) {
    const d = new Date(iso);
    return isNaN(d) ? "" : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  function dayBucket(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "Plus ancien";
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const ts = d.getTime();
    if (ts >= startToday) return "Aujourd'hui";
    if (ts >= startToday - 86400000) return "Hier";
    if (ts >= startToday - 6 * 86400000) return "Cette semaine";
    return "Plus ancien";
  }

  function renderBookmarksManager() {
    const q = (document.getElementById("bmSearch").value || "").trim().toLowerCase();
    const box = document.getElementById("bmFullList");
    box.innerHTML = "";
    const list = (meta.bookmarks || []).filter((b) => !q || (b.title + " " + b.url).toLowerCase().includes(q));
    if (!list.length) {
      box.innerHTML = `<div class="tab-status-row"><div class="info"><strong>Aucun favori trouvé</strong></div></div>`;
      return;
    }
    for (const b of list) {
      const dom = getDom(b.url);
      const fav = dom ? `<img src="https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(dom)}" onerror="this.remove()">` : SVG_STAR;
      const row = document.createElement("div");
      row.className = "tab-status-row";
      row.style.cursor = "pointer";
      row.innerHTML = `<div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;"><span class="hist-fav">${fav}</span><div class="info"><strong></strong><small></small></div></div><div style="display:flex;align-items:center;gap:6px;"><input class="bm-folder-inp ua-input" type="text" placeholder="Dossier" style="min-width:110px;max-width:140px;height:28px;font-size:11.5px;"><button class="btn bm-del-btn" style="height:28px;font-size:12px;">Supprimer</button></div>`;
      row.querySelector("strong").textContent = b.title || b.url;
      row.querySelector("small").textContent = b.url;
      const fInp = row.querySelector(".bm-folder-inp");
      fInp.value = b.folder || "";
      fInp.addEventListener("click", (e) => e.stopPropagation());
      fInp.addEventListener("change", (e) => {
        e.stopPropagation();
        send("set_bookmark_folder", { url: b.url, folder: fInp.value.trim() });
      });
      row.addEventListener("click", (e) => { if (e.target.closest("button, input")) return; send("new_tab", { url: b.url }); });
      row.querySelector(".bm-del-btn").addEventListener("click", (e) => { e.stopPropagation(); send("remove_bookmark", { url: b.url }); });
      box.appendChild(row);
    }
  }

  function renderHistoryManager() {
    const q = (document.getElementById("histSearch").value || "").trim().toLowerCase();
    const box = document.getElementById("histFullList");
    box.innerHTML = "";
    const src = activeHistTab === "closed" ? (meta.closedHistory || []) : (meta.history || []);
    const list = src.filter((h) => !q || (h.title + " " + h.url).toLowerCase().includes(q));
    if (!list.length) {
      box.innerHTML = `<div class="hist-group-card"><div class="hist-group-title">${activeHistTab === "closed" ? "Onglets fermés récemment" : "Historique"}</div><div style="padding:26px;text-align:center;color:#7c879b;font-size:13px;">Aucun élément trouvé.</div></div>`;
      return;
    }
    const grouped = new Map();
    for (const h of list.slice(0, 200)) {
      const bk = activeHistTab === "closed" ? "Fermés récemment" : dayBucket(h.visited_at);
      if (!grouped.has(bk)) grouped.set(bk, []);
      grouped.get(bk).push(h);
    }
    for (const [label, items] of grouped) {
      const card = document.createElement("div");
      card.className = "hist-group-card";
      const hd = document.createElement("div");
      hd.className = "hist-group-title";
      hd.textContent = `${label} (${items.length})`;
      card.appendChild(hd);
      for (const h of items) {
        const search = isSearchUrl(h.url);
        const dom = getDom(h.url);
        const fav = search
          ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`
          : dom
            ? `<img src="https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(dom)}" onerror="this.remove()">`
            : `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/></svg>`;
        const row = document.createElement("div");
        row.className = "hist-row";
        row.innerHTML = `<span class="hist-time">${fmtHM(h.visited_at)}</span><span class="hist-fav">${fav}</span><div class="hist-info"><strong></strong><small></small></div>${activeHistTab === "all" ? `<button class="hist-del" title="Supprimer">×</button>` : ""}`;
        row.querySelector("strong").textContent = h.title || dom || h.url;
        row.querySelector("small").textContent = search ? `Recherche • ${dom}` : (dom || h.url);
        row.addEventListener("click", (e) => { if (e.target.closest(".hist-del")) return; send("new_tab", { url: h.url }); });
        const del = row.querySelector(".hist-del");
        if (del) del.addEventListener("click", (e) => { e.stopPropagation(); send("remove_history_entry", { url: h.url }); });
        card.appendChild(row);
      }
      box.appendChild(card);
    }
  }

  function fmtBytes(b) {
    if (!b || b < 1024) return "0 KB";
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  }

  function renderPerf() {
    renderAdblockConflictBanner();
    const tabs = meta.tabs || [];
    const internalCount = tabs.filter((t) => (t.displayUrl || "").startsWith("stryx://")).length;
    const sleepingCount = tabs.filter((t) => t.sleeping).length;
    const unloadedCount = tabs.filter((t) => t.unloaded).length;
    const runningCount = Math.max(0, tabs.length - sleepingCount - unloadedCount - internalCount);
    document.getElementById("perfOpen").textContent = String(tabs.length);
    document.getElementById("perfOpenSub").textContent = `${internalCount} page${internalCount > 1 ? "s" : ""} STRYX`;
    document.getElementById("perfRunning").textContent = String(runningCount);
    document.getElementById("perfSleeping").textContent = String(sleepingCount);
    document.getElementById("perfUnloaded").textContent = String(unloadedCount);
    if (meta.perf) {
      const pf = meta.perf;
      document.getElementById("perfBrowserMem").textContent = fmtBytes(pf.browser_bytes);
      document.getElementById("perfUiMem").textContent = fmtBytes(pf.ui_bytes);
      document.getElementById("perfEngineMem").textContent = fmtBytes(pf.engine_bytes);
      document.getElementById("perfEngineSub").textContent = `${pf.engine_count} processus partagés`;
      document.getElementById("perfSitesMem").textContent = fmtBytes(pf.sites_bytes);
      document.getElementById("perfSitesSub").textContent = `${pf.site_count} processus`;
      document.getElementById("perfTotalMem").textContent = fmtBytes(pf.total_bytes);
      document.getElementById("perfTotalSub").textContent = `${pf.total_procs} processus`;
      document.getElementById("perfTotalCpu").textContent = `${(pf.total_cpu_pct || 0).toFixed(1)}%`;
      document.getElementById("perfCpuSub").textContent = `STRYX lui-même : ${(pf.browser_cpu_pct || 0).toFixed(1)}%`;
      document.getElementById("perfStartup").textContent = `Démarré en ${(pf.startup_secs || 0).toFixed(2)} s cette fois.`;
      const rows = document.getElementById("perfProcRows");
      rows.innerHTML = "";
      for (const proc of pf.processes || []) {
        const r = document.createElement("div");
        r.className = "perf-proc-row";
        r.innerHTML = `<span></span><span>${fmtBytes(proc.memory_bytes)}</span><span>${(proc.cpu_pct || 0).toFixed(1)}%</span>`;
        r.firstElementChild.textContent = proc.name;
        rows.appendChild(r);
      }
    }
    tabsStatusList.innerHTML = "";
    for (const tab of tabs) {
      const row = document.createElement("div");
      row.className = "tab-status-row";
      const cls = tab.unloaded ? "unloaded" : tab.sleeping ? "sleeping" : "";
      const label = tab.unloaded ? "Déchargé" : tab.sleeping ? "En veille" : "Actif";
      row.innerHTML = `<div class="info"><strong></strong><small></small></div><span class="pill-state ${cls}">${label}</span>`;
      row.querySelector("strong").textContent = tab.title || "Onglet";
      row.querySelector("small").textContent = tab.displayUrl || tab.url || "";
      tabsStatusList.appendChild(row);
    }
  }

  function renderPrivacyAndDark() {
    document.getElementById("totalBlockedText").textContent = `${meta.totalBlocked || 0} requête(s) bloquée(s) au total`;
    const wl = settings.adblock_whitelist || [];
    whitelistBox.innerHTML = wl.length ? "" : "Aucun domaine autorisé.";
    for (const domain of wl) {
      const item = document.createElement("div");
      item.className = "wl-item";
      item.innerHTML = `<span></span><button class="btn" style="height:26px;padding:0 10px;font-size:12px;">×</button>`;
      item.querySelector("span").textContent = domain;
      item.querySelector("button").addEventListener("click", () => send("toggle_adblock_whitelist", { domain }));
      whitelistBox.appendChild(item);
    }
    const dwl = settings.dark_mode_whitelist || [];
    const dbox = document.getElementById("darkWhitelistBox");
    if (dbox) {
      dbox.innerHTML = dwl.length ? "" : "Aucune exclusion.";
      for (const domain of dwl) {
        const item = document.createElement("div");
        item.className = "wl-item";
        item.innerHTML = `<span></span><button class="btn" style="height:26px;padding:0 10px;font-size:12px;">×</button>`;
        item.querySelector("span").textContent = domain;
        item.querySelector("button").addEventListener("click", () => send("toggle_dark_whitelist", { domain }));
        dbox.appendChild(item);
      }
    }
    const spBox = document.getElementById("sitePermsBox");
    const entries = Object.entries(settings.site_permissions || {});
    spBox.innerHTML = entries.length ? "" : "Aucune permission personnalisée enregistrée.";
    for (const [dom, p] of entries) {
      const item = document.createElement("div");
      item.className = "wl-item";
      const summary = Object.entries(p).filter(([, v]) => v && v !== "ask").map(([k, v]) => `${k}:${v}`).join(", ") || "Défaut";
      item.textContent = `${dom} — ${summary}`;
      spBox.appendChild(item);
    }
  }

  function renderDownloadsPanel() {
    const lbl = document.getElementById("dlFolderLabel");
    if (lbl) lbl.textContent = settings.download_dir || "Dossier Téléchargements Windows par défaut";
    const box = document.getElementById("dlFullList");
    if (!box) return;
    box.innerHTML = "";
    const list = meta.downloads || [];
    if (!list.length) {
      box.innerHTML = `<div class="tab-status-row"><div class="info"><strong>Aucun téléchargement récent</strong><small>Vos téléchargements WebView2 apparaîtront ici.</small></div></div>`;
      return;
    }
    for (const d of list) {
      const row = document.createElement("div");
      row.className = "tab-status-row";
      row.innerHTML = `<div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;"><span class="hist-fav">${SVG_IMPORT}</span><div class="info"><strong></strong><small></small></div></div>${d.path ? `<button class="btn" style="height:28px;font-size:12px;">Afficher</button>` : ""}`;
      row.querySelector("strong").textContent = d.filename || d.url;
      row.querySelector("small").textContent = `${d.status} • ${d.path || d.url}`;
      const bt = row.querySelector("button");
      if (bt) bt.addEventListener("click", () => send("open_path", { path: d.path }));
      box.appendChild(row);
    }
  }

  function renderWebApps() {
    const box = document.getElementById("webAppsList");
    if (!box) return;
    box.innerHTML = "";
    const list = meta.webApps || [];
    if (!list.length) {
      box.innerHTML = `<div class="tab-status-row"><div class="info"><strong>Aucune application installée</strong><small>Ajoutez une URL ci-dessus ou cliquez sur l'icône d'installation dans la barre d'adresse.</small></div></div>`;
      return;
    }
    for (const app of list) {
      const row = document.createElement("div");
      row.className = "tab-status-row";
      const ic = app.icon_data ? `<img src="${app.icon_data}" alt="">` : SVG_PUZZLE;
      row.innerHTML = `<div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;"><span class="ext-icon">${ic}</span><div class="info"><strong></strong><small></small></div></div><div style="display:flex;gap:6px;"><button class="btn btn-primary launch-app" style="height:28px;font-size:12px;">Ouvrir</button><button class="btn del-app" style="height:28px;font-size:12px;">Désinstaller</button></div>`;
      row.querySelector("strong").textContent = app.name;
      row.querySelector("small").textContent = app.url;
      row.querySelector(".launch-app").addEventListener("click", () => send("launch_web_app", { id: app.id }));
      row.querySelector(".del-app").addEventListener("click", () => send("uninstall_web_app", { id: app.id }));
      box.appendChild(row);
    }
  }

  function renderUpdatesPanel() {
    const wm = document.getElementById("updWordmark");
    if (wm && !wm.innerHTML) wm.innerHTML = window.STRYX_BRAND.wordmarkSvg;
    const ver = document.getElementById("updVersion");
    if (ver) ver.textContent = meta.version || "0.9.13";
    const themeId = settings.theme || "anime-selene";
    const th = window.STRYX_BRAND.themes.find((x) => x.id === themeId) || window.STRYX_BRAND.themes[0];
    const heroImg = document.getElementById("updHeroImg");
    const blinkText = document.getElementById("updBlinkText");
    if (th && heroImg) {
      if (th.id === "custom" && settings.custom_wallpaper_path) heroImg.src = `/assets/custom-wallpaper?v=${Date.now()}`;
      else if (th.img) heroImg.src = th.img;
    }
    if (blinkText && th) blinkText.textContent = (th[settings.language || "fr"] || th.fr).previewBtn;
    const betaBtn = document.getElementById("updBetaToggle");
    if (betaBtn) {
      const isBeta = settings.update_channel === "beta";
      betaBtn.setAttribute("aria-checked", String(isBeta));
      betaBtn.classList.toggle("on", isBeta);
    }
    syncUpdaterStatus();
  }

  function syncUpdaterStatus() {
    const s = meta.updater || { status: "idle" };
    const statusEl = document.getElementById("updaterStatus");
    const pWrap = document.getElementById("updProgressWrap");
    const pBar = document.getElementById("updProgressBar");
    const notes = document.getElementById("updReleaseNotes");
    const dlBtn = document.getElementById("updDownloadBtn");
    const instBtn = document.getElementById("updInstallBtn");
    if (!statusEl) return;
    pWrap.classList.add("hidden");
    notes.classList.add("hidden");
    dlBtn.classList.add("hidden");
    instBtn.classList.add("hidden");
    if (s.status === "checking") {
      statusEl.textContent = "Vérification sur GitHub Releases…";
    } else if (s.status === "up_to_date") {
      statusEl.textContent = `Vous utilisez la dernière version (v${meta.version || "0.9.13"}).`;
    } else if (s.status === "available") {
      const ch = s.is_prerelease ? " [BÊTA]" : " [Stable]";
      statusEl.textContent = `Nouvelle version disponible${ch} : v${s.version}`;
      if (s.notes) { notes.textContent = s.notes; notes.classList.remove("hidden"); }
      dlBtn.textContent = `Télécharger v${s.version}`;
      dlBtn.classList.remove("hidden");
    } else if (s.status === "downloading") {
      const pct = Math.max(0, Math.min(100, s.progress || 0));
      statusEl.textContent = `Téléchargement en cours… ${pct}%`;
      pWrap.classList.remove("hidden");
      pBar.style.width = `${pct}%`;
    } else if (s.status === "ready") {
      statusEl.textContent = `Version v${s.version} prête à être installée.`;
      instBtn.classList.remove("hidden");
    } else if (s.status === "error") {
      statusEl.textContent = s.message || "Erreur lors de la vérification.";
    } else {
      statusEl.textContent = "Prêt à vérifier sur GitHub Releases (urnova/stryx).";
    }
  }

  window.__stryxUpdaterEvent = function (ev) {
    meta.updater = ev;
    syncUpdaterStatus();
  };

  function syncUi() {
    window.STRYX_BRAND.applyUiTheme(settings.ui_theme || "dark", meta.resolvedUiTheme);
    window.STRYX_BRAND.applyAccent(settings.accent_color || "#ffffff");
    if (window.STRYX_SFX) {
      window.STRYX_SFX.configure({ enabled: !!settings.ui_sfx_enabled, pack: settings.ui_sfx_pack || "mechanical" });
    }
    document.getElementById("optLanguage").value = settings.language || "fr";
    document.getElementById("optEngine").value = settings.search_engine || "google";
    const trLang = document.getElementById("optTranslateLang");
    if (trLang) trLang.value = settings.translate_target_lang || "fr";
    const bmMode = document.getElementById("optBookmarksBarMode");
    if (bmMode) bmMode.value = settings.bookmarks_bar_mode || (settings.show_bookmarks_bar ? "always" : "never");
    const dSide = document.getElementById("optDockSide");
    if (dSide) {
      dSide.value = settings.sidebar_dock_side || "right";
      const leftOpt = dSide.querySelector('option[value="left"]');
      if (leftOpt) leftOpt.disabled = false;
    }
    const sfxPack = document.getElementById("optSfxPack");
    if (sfxPack) sfxPack.value = settings.ui_sfx_pack || "mechanical";
    const sm = settings.startup_mode || (settings.restore_tabs ? "restore" : "newtab");
    const smSel = document.getElementById("optStartupMode");
    if (smSel) smSel.value = sm;
    const suCard = document.getElementById("startupUrlsCard");
    if (suCard) suCard.classList.toggle("hidden", sm !== "custom");
    const suArea = document.getElementById("optStartupUrls");
    if (suArea && document.activeElement !== suArea) suArea.value = (settings.startup_urls || []).join("\n");
    const dz = document.getElementById("optDefaultZoom");
    if (dz) dz.value = String(settings.default_zoom ?? 1);
    const ua = document.getElementById("optUserAgent");
    if (ua && document.activeElement !== ua) ua.value = settings.custom_user_agent || "";
    document.getElementById("optSleep").value = String(settings.sleep_after_minutes ?? 5);
    document.getElementById("optUnload").value = String(settings.unload_after_minutes ?? 30);
    document.getElementById("optTrackerLevel").value = settings.tracker_level || "balanced";
    document.getElementById("clrOptHistory").classList.toggle("on", !!clearOpts.history);
    document.getElementById("clrOptCookies").classList.toggle("on", !!clearOpts.cookies);
    document.getElementById("clrOptCache").classList.toggle("on", !!clearOpts.cache);
    document.getElementById("clrOptAutofill").classList.toggle("on", !!clearOpts.autofill);
    document.getElementById("clrOptPasswords").classList.toggle("on", !!clearOpts.passwords);
    document.querySelectorAll(".toggle[data-key]").forEach((btn) => {
      const val = !!settings[btn.dataset.key];
      btn.setAttribute("aria-checked", String(val));
      btn.classList.toggle("on", val);
    });
    const toast = document.getElementById("statusToast");
    if (meta.lastStatusMsg) {
      toast.textContent = meta.lastStatusMsg;
      toast.classList.remove("hidden");
    } else {
      toast.classList.add("hidden");
    }
    renderUiThemeSwatches();
    renderSwatches();
    renderSounds();
    if (themesRendered || document.getElementById("panel-themes")?.classList.contains("active")) {
      renderThemes();
      themesRendered = true;
    }
    renderAccountAndImport();
    renderExtensions();
    renderWebApps();
    renderBookmarksManager();
    renderHistoryManager();
    renderDownloadsPanel();
    renderUpdatesPanel();
    const tplInfo = document.getElementById("tplFilesInfo");
    if (tplInfo && meta.draftTemplate) {
      const parts = [];
      if (meta.draftTemplate.open) parts.push(`Principal: ${meta.draftTemplate.open.split(/[\\/]/).pop()}`);
      if (meta.draftTemplate.closed) parts.push(`Clignement: ${meta.draftTemplate.closed.split(/[\\/]/).pop()}`);
      if (meta.draftTemplate.sound) parts.push(`Audio: ${meta.draftTemplate.sound.split(/[\\/]/).pop()}`);
      tplInfo.textContent = parts.length ? parts.join(" • ") : "Aucun fichier sélectionné.";
    }
    renderPerf();
    renderPrivacyAndDark();
    updateStudio();
  }

  window.__stryxApplyState = function (data) {
    if (!data) return;
    if (Array.isArray(data.userThemes)) userThemes = data.userThemes;
    if (Array.isArray(data.userSounds)) userSounds = data.userSounds;
    if (data.settings) settings = data.settings;
    if (data.version) meta.version = data.version;
    if (data.updater) meta.updater = data.updater;
    if (data.tabs) meta.tabs = data.tabs;
    if (Array.isArray(data.bookmarks)) meta.bookmarks = data.bookmarks;
    if (Array.isArray(data.history)) meta.history = data.history;
    if (Array.isArray(data.closedHistory)) meta.closedHistory = data.closedHistory;
    if (Array.isArray(data.downloads)) meta.downloads = data.downloads;
    if (data.draftTemplate) meta.draftTemplate = data.draftTemplate;
    if (data.perf) meta.perf = data.perf;
    if (typeof data.totalBlocked === "number") meta.totalBlocked = data.totalBlocked;
    if (Array.isArray(data.detectedBrowsers)) meta.detectedBrowsers = data.detectedBrowsers;
    if (Array.isArray(data.detectedExtensions)) meta.detectedExtensions = data.detectedExtensions;
    if (Array.isArray(data.webApps)) meta.webApps = data.webApps;
    if (Array.isArray(data.profiles)) meta.profiles = data.profiles;
    if (data.activeProfileId) meta.activeProfileId = data.activeProfileId;
    if (typeof data.showPickerOnStartup === "boolean") meta.showPickerOnStartup = data.showPickerOnStartup;
    if (data.resolvedUiTheme) meta.resolvedUiTheme = data.resolvedUiTheme;
    if (data.lastImportReport !== undefined) meta.lastImportReport = data.lastImportReport;
    if (data.lastStatusMsg !== undefined) meta.lastStatusMsg = data.lastStatusMsg;
    syncUi();
  };

  // Wire buttons
  document.getElementById("homeBtn").addEventListener("click", () => send("navigate", { input: "stryx://newtab" }));
  document.getElementById("optLanguage").addEventListener("change", (e) => { settings.language = e.target.value; syncUi(); send("update_settings", { patch: { language: e.target.value } }); });
  document.getElementById("optEngine").addEventListener("change", (e) => send("update_settings", { patch: { search_engine: e.target.value } }));
  document.getElementById("optStartupMode").addEventListener("change", (e) => {
    settings.startup_mode = e.target.value;
    document.getElementById("startupUrlsCard").classList.toggle("hidden", e.target.value !== "custom");
    send("update_settings", { patch: { startup_mode: e.target.value } });
  });
  document.getElementById("saveStartupUrlsBtn").addEventListener("click", () => {
    const urls = (document.getElementById("optStartupUrls").value || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    settings.startup_urls = urls;
    send("update_settings", { patch: { startup_urls: urls } });
  });
  document.getElementById("optDefaultZoom").addEventListener("change", (e) => {
    const z = parseFloat(e.target.value);
    settings.default_zoom = z;
    send("update_settings", { patch: { default_zoom: z } });
    send("zoom_reset");
  });
  document.getElementById("saveUaBtn").addEventListener("click", () => {
    const ua = (document.getElementById("optUserAgent").value || "").trim();
    settings.custom_user_agent = ua;
    send("update_settings", { patch: { custom_user_agent: ua } });
  });
  document.getElementById("dlPickFolderBtn").addEventListener("click", () => send("pick_download_folder"));
  document.getElementById("dlOpenFolderBtn").addEventListener("click", () => send("open_downloads_folder"));
  document.getElementById("dlClearBtn").addEventListener("click", () => { meta.downloads = []; renderDownloadsPanel(); send("clear_downloads"); });
  document.getElementById("updCheckBtn").addEventListener("click", () => send("check_updates"));
  document.getElementById("updDownloadBtn").addEventListener("click", () => send("download_update"));
  document.getElementById("updInstallBtn").addEventListener("click", () => send("install_update"));
  document.getElementById("updManageBtn").addEventListener("click", () => send("open_install_folder"));
  document.getElementById("updBetaToggle").addEventListener("click", () => {
    const next = settings.update_channel === "beta" ? "stable" : "beta";
    settings.update_channel = next;
    renderUpdatesPanel();
    send("update_settings", { patch: { update_channel: next } });
  });
  document.getElementById("updBlinkBtn").addEventListener("click", () => {
    const heroImg = document.getElementById("updHeroImg");
    const themeId = settings.theme || "anime-selene";
    const th = window.STRYX_BRAND.themes.find((x) => x.id === themeId) || window.STRYX_BRAND.themes[0];
    if (th && th.closedImg && heroImg) {
      const openSrc = th.img;
      heroImg.src = th.closedImg;
      setTimeout(() => { heroImg.src = openSrc; }, 165);
      setTimeout(() => { heroImg.src = th.closedImg; }, 340);
      setTimeout(() => { heroImg.src = openSrc; }, 510);
    }
  });
  document.getElementById("optSleep").addEventListener("change", (e) => send("update_settings", { patch: { sleep_after_minutes: parseInt(e.target.value, 10) } }));
  document.getElementById("optUnload").addEventListener("change", (e) => send("update_settings", { patch: { unload_after_minutes: parseInt(e.target.value, 10) } }));
  document.getElementById("defaultBrowserBtn").addEventListener("click", () => send("open_default_browser_settings"));
  document.getElementById("relaunchWizardBtn").addEventListener("click", () => send("relaunch_onboarding"));
  document.getElementById("resetSettingsBtn").addEventListener("click", () => send("reset_settings"));
  document.getElementById("optTranslateLang").addEventListener("change", (e) => { settings.translate_target_lang = e.target.value; send("update_settings", { patch: { translate_target_lang: e.target.value } }); });
  document.getElementById("optBookmarksBarMode").addEventListener("change", (e) => { settings.bookmarks_bar_mode = e.target.value; send("update_settings", { patch: { bookmarks_bar_mode: e.target.value } }); });
  document.getElementById("optDockSide").addEventListener("change", (e) => { settings.sidebar_dock_side = e.target.value; send("update_settings", { patch: { sidebar_dock_side: e.target.value } }); });
  document.getElementById("optSfxPack").addEventListener("change", (e) => {
    settings.ui_sfx_pack = e.target.value;
    if (window.STRYX_SFX) window.STRYX_SFX.play("tab_open", e.target.value);
    send("update_settings", { patch: { ui_sfx_pack: e.target.value } });
  });
  document.getElementById("testSfxBtn").addEventListener("click", () => {
    if (window.STRYX_SFX) window.STRYX_SFX.play("tab_open", settings.ui_sfx_pack || "mechanical");
  });
  document.getElementById("appInstallBtn").addEventListener("click", () => {
    const name = (document.getElementById("appNameInput").value || "").trim();
    const url = (document.getElementById("appUrlInput").value || "").trim();
    if (!url) return;
    send("install_web_app_url", { name, url: /^https?:\/\//i.test(url) ? url : `https://${url}` });
    document.getElementById("appNameInput").value = "";
    document.getElementById("appUrlInput").value = "";
  });
  document.getElementById("optTrackerLevel").addEventListener("change", (e) => { settings.tracker_level = e.target.value; send("update_settings", { patch: { tracker_level: e.target.value } }); });
  document.getElementById("unloadNowBtn").addEventListener("click", () => send("unload_inactive_tabs"));
  document.getElementById("sleepNowBtn").addEventListener("click", () => send("sleep_inactive_tabs"));
  document.getElementById("clrOptHistory").addEventListener("click", (e) => { clearOpts.history = !clearOpts.history; e.currentTarget.classList.toggle("on", clearOpts.history); });
  document.getElementById("clrOptCookies").addEventListener("click", (e) => { clearOpts.cookies = !clearOpts.cookies; e.currentTarget.classList.toggle("on", clearOpts.cookies); });
  document.getElementById("clrOptCache").addEventListener("click", (e) => { clearOpts.cache = !clearOpts.cache; e.currentTarget.classList.toggle("on", clearOpts.cache); });
  document.getElementById("clrOptAutofill").addEventListener("click", (e) => { clearOpts.autofill = !clearOpts.autofill; e.currentTarget.classList.toggle("on", clearOpts.autofill); });
  document.getElementById("clrOptPasswords").addEventListener("click", (e) => { clearOpts.passwords = !clearOpts.passwords; e.currentTarget.classList.toggle("on", clearOpts.passwords); });
  document.getElementById("clearSelectedBtn").addEventListener("click", () => send("clear_browsing_data", { ...clearOpts }));
  document.getElementById("clearWhitelistBtn").addEventListener("click", () => send("update_settings", { patch: { adblock_whitelist: [] } }));
  const clearDarkBtn = document.getElementById("clearDarkWlBtn");
  if (clearDarkBtn) clearDarkBtn.addEventListener("click", () => send("update_settings", { patch: { dark_mode_whitelist: [] } }));
  document.getElementById("addSoundBtn").addEventListener("click", () => send("pick_custom_sound"));
  document.getElementById("testSoundBtn").addEventListener("click", () => ambientAudio.preview(settings.ambient_sound_id || "cosmos-drift", typeof settings.ambient_volume === "number" ? settings.ambient_volume : 0.30, 4000));
  document.getElementById("ambientVolSlider").addEventListener("input", (e) => {
    const v = Number(e.target.value) / 100;
    settings.ambient_volume = v;
    document.getElementById("ambientVolLabel").textContent = `${e.target.value}%`;
    send("update_settings", { patch: { ambient_volume: v } });
  });

  // Account, Sync, Extensions & Managers
  const optShowPick = document.getElementById("optShowProfilePicker");
  if (optShowPick) {
    optShowPick.addEventListener("click", () => {
      const next = !(meta.showPickerOnStartup !== false);
      meta.showPickerOnStartup = next;
      optShowPick.classList.toggle("on", next);
      optShowPick.setAttribute("aria-checked", String(next));
      send("set_profile_picker_startup", { enabled: next });
    });
  }
  const btnOpenPick = document.getElementById("btnOpenProfilePicker");
  if (btnOpenPick) btnOpenPick.addEventListener("click", () => send("open_profile_picker"));
  document.getElementById("btnCreateProfile").addEventListener("click", () => {
    const name = (document.getElementById("newProfName").value || "").trim();
    if (!name) return;
    send("create_profile", { name, color: newProfColor, icon: "user", openNow: false });
    document.getElementById("newProfName").value = "";
  });
  document.getElementById("btnSignGoogle").addEventListener("click", () => send("account_signin", { provider: "google" }));
  const btnAddG = document.getElementById("btnAddGoogle");
  if (btnAddG) btnAddG.addEventListener("click", () => send("add_google_account"));
  const btnRefG = document.getElementById("btnRefreshGoogle");
  if (btnRefG) btnRefG.addEventListener("click", () => send("refresh_google_accounts"));
  document.getElementById("btnSignOutlook").addEventListener("click", () => send("account_signin", { provider: "outlook" }));
  document.getElementById("btnSignOut").addEventListener("click", () => send("account_signout"));
  document.getElementById("btnSyncFolder").addEventListener("click", () => send("pick_sync_folder"));
  document.getElementById("btnSyncNow").addEventListener("click", () => send("sync_now"));
  document.getElementById("btnExportJson").addEventListener("click", () => send("export_sync_bundle"));
  document.getElementById("btnImportJson").addEventListener("click", () => send("import_sync_bundle"));
  document.getElementById("btnInstallExtFolder").addEventListener("click", () => send("install_extension_folder"));
  document.getElementById("btnOpenChromeStore").addEventListener("click", () => send("new_tab", { url: "https://chromewebstore.google.com/" }));
  document.getElementById("btnOpenEdgeStore").addEventListener("click", () => send("new_tab", { url: "https://microsoftedge.microsoft.com/addons/Microsoft-Edge-Extensions-Home" }));
  document.getElementById("bmSearch").addEventListener("input", renderBookmarksManager);
  document.getElementById("histSearch").addEventListener("input", renderHistoryManager);
  document.getElementById("bmImportShortcut").addEventListener("click", () => setActiveTab("account"));
  document.getElementById("bmExportBtn").addEventListener("click", () => send("export_bookmarks_html"));
  document.getElementById("histExportBtn").addEventListener("click", () => send("export_history_json"));
  document.getElementById("histClearBtn").addEventListener("click", () => send("clear_history"));
  document.getElementById("btnBulkImportExts").addEventListener("click", () => {
    const paths = (meta.detectedExtensions || []).map((e) => e.path);
    if (paths.length) send("bulk_import_extensions", { paths });
  });
  document.querySelectorAll("#histTabs .filter-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#histTabs .filter-pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      activeHistTab = pill.dataset.htab;
      renderHistoryManager();
    });
  });
  document.getElementById("tplPickOpen").addEventListener("click", () => send("pick_template_file", { slot: "open" }));
  document.getElementById("tplPickClosed").addEventListener("click", () => send("pick_template_file", { slot: "closed" }));
  document.getElementById("tplPickSound").addEventListener("click", () => send("pick_template_file", { slot: "sound" }));
  document.getElementById("tplCreateBtn").addEventListener("click", () => {
    send("create_custom_theme_pack", {
      name: document.getElementById("tplName").value,
      desc: document.getElementById("tplDesc").value,
      mode: document.getElementById("tplMode").value,
      hairSway: document.getElementById("tplHairSway").checked,
      starsBehind: document.getElementById("tplStars").checked,
      haloEnabled: document.getElementById("tplHalo").checked,
      swayAmp: Number(document.getElementById("tplAmp").value) / 10000,
      swaySpeed: Number(document.getElementById("tplSpeed").value) / 100,
      faceX: Number(document.getElementById("tplFx").value) / 100,
      faceY: Number(document.getElementById("tplFy").value) / 100,
      rightFade: Number(document.getElementById("tplFade").value) / 100,
      accent: settings.accent_color || "#ffffff"
    });
  });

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

  // ── Support Eva, Human Tickets & Bug Reports (Astral Hub) ──
  const supHistory = [];
  const SUP_TICKET_KEY = "stryx_last_support_ticket";
  let activeTicket = null;
  try {
    const saved = localStorage.getItem(SUP_TICKET_KEY);
    if (saved) activeTicket = JSON.parse(saved);
  } catch (_) {}

  function supAppendMsg(box, role, text) {
    if (!box) return;
    const div = document.createElement("div");
    div.className = `sup-msg ${role}`;
    div.textContent = text;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  function supSetStatus(id, text, kind) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text || "";
    el.className = `sup-status${kind ? " " + kind : ""}`;
  }

  function renderSavedTicket() {
    const metaEl = document.getElementById("supTicketMeta");
    const replyForm = document.getElementById("supTicketReplyForm");
    if (!metaEl || !replyForm) return;
    if (activeTicket && activeTicket.id && activeTicket.token) {
      metaEl.textContent = `Ticket #${activeTicket.id.slice(-8)} — ${activeTicket.status || "open"}`;
      replyForm.classList.remove("hidden");
    } else {
      metaEl.textContent = "Aucun ticket enregistré localement.";
      replyForm.classList.add("hidden");
    }
  }
  renderSavedTicket();

  const supChatForm = document.getElementById("supChatForm");
  if (supChatForm) {
    supChatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = document.getElementById("supChatInput");
      const msg = (inp.value || "").trim();
      if (!msg) return;
      inp.value = "";
      supAppendMsg(document.getElementById("supChatLog"), "user", msg);
      supHistory.push({ role: "user", text: msg });
      supSetStatus("supChatStatus", "Eva réfléchit…");
      send("support_chat", { message: msg, history: supHistory.slice(-16) });
    });
  }

  function switchSupTab(tab) {
    document.querySelectorAll(".sup-subtab").forEach((b) => b.classList.toggle("active", b.dataset.supTab === tab));
    document.querySelectorAll(".sup-pane").forEach((p) => p.classList.toggle("hidden", p.id !== `supPane-${tab}`));
  }
  document.querySelectorAll(".sup-subtab").forEach((b) => {
    b.addEventListener("click", () => switchSupTab(b.dataset.supTab));
  });
  document.querySelectorAll(".sup-chip[data-eva-prompt]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const inp = document.getElementById("supChatInput");
      if (!inp) return;
      inp.value = chip.dataset.evaPrompt || "";
      const form = document.getElementById("supChatForm");
      if (form) form.requestSubmit();
    });
  });

  // Auto-probe Astral Hub Support connection when Support section is opened
  let supConfigChecked = false;
  function probeHubConfig() {
    if (supConfigChecked) return;
    supConfigChecked = true;
    send("support_check_config");
  }
  const supNavBtn = document.querySelector('.sb-item[data-tab="support"]');
  if (supNavBtn) supNavBtn.addEventListener("click", probeHubConfig);
  if (location.hash === "#support") setTimeout(probeHubConfig, 180);

  const btnEscalate = document.getElementById("btnEscalateEvaTicket");
  if (btnEscalate) {
    btnEscalate.addEventListener("click", () => {
      switchSupTab("ticket");
      const subj = document.getElementById("supTicketSubject");
      const msg = document.getElementById("supTicketMsg");
      const transcript = supHistory
        .map((m) => `${m.role === "user" ? "Vous" : "Eva"} : ${m.text}`)
        .join("\n");
      if (subj && !subj.value.trim()) {
        subj.value = `Suite conversation Eva — STRYX v${meta.version || "0.10.3"}`;
      }
      if (msg) {
        msg.value = transcript
          ? `--- Conversation avec Eva ---\n${transcript}\n\n--- Précisions complémentaires ---\n`
          : "Bonjour l'équipe Astral,\n";
        msg.focus();
      }
      supSetStatus("supTicketStatus", "Conversation pré-remplie — cliquez sur « Ouvrir un ticket ».", "ok");
    });
  }

  const supBugSendBtn = document.getElementById("supBugSendBtn");
  if (supBugSendBtn) {
    supBugSendBtn.addEventListener("click", () => {
      const desc = (document.getElementById("supBugDesc").value || "").trim();
      const errType = document.getElementById("supBugType").value || "UserReport";
      if (!desc) {
        supSetStatus("supBugStatus", "Décrivez le bug avant d'envoyer.", "err");
        return;
      }
      supSetStatus("supBugStatus", "Envoi…");
      send("telemetry_report_error", { errorType: errType, message: desc, stackTrace: "" });
    });
  }

  const supTicketCreateBtn = document.getElementById("supTicketCreateBtn");
  if (supTicketCreateBtn) {
    supTicketCreateBtn.addEventListener("click", () => {
      const subject = (document.getElementById("supTicketSubject").value || "").trim();
      const message = (document.getElementById("supTicketMsg").value || "").trim();
      if (!subject || !message) {
        supSetStatus("supTicketStatus", "Sujet et message requis.", "err");
        return;
      }
      supSetStatus("supTicketStatus", "Création du ticket…");
      send("support_ticket_create", {
        name: (document.getElementById("supTicketName").value || "").trim(),
        email: (document.getElementById("supTicketEmail").value || "").trim(),
        subject,
        message,
        evaTranscript: supHistory.slice(-24)
      });
    });
  }

  const supTicketRefreshBtn = document.getElementById("supTicketRefreshBtn");
  if (supTicketRefreshBtn) {
    supTicketRefreshBtn.addEventListener("click", () => {
      if (!activeTicket || !activeTicket.id || !activeTicket.token) return;
      supSetStatus("supTicketMeta", "Actualisation…");
      send("support_ticket_get", { id: activeTicket.id, token: activeTicket.token });
    });
  }

  const supTicketReplyForm = document.getElementById("supTicketReplyForm");
  if (supTicketReplyForm) {
    supTicketReplyForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!activeTicket || !activeTicket.id || !activeTicket.token) return;
      const inp = document.getElementById("supTicketReplyInput");
      const msg = (inp.value || "").trim();
      if (!msg) return;
      inp.value = "";
      send("support_ticket_reply", { id: activeTicket.id, token: activeTicket.token, message: msg });
    });
  }

  window.__stryxSupportResponse = function (payload) {
    if (!payload) return;
    const action = payload.action;
    const data = payload.data || {};
    if (action === "config") {
      const badge = document.getElementById("supHubBadge");
      const lbl = document.getElementById("supHubLabel");
      const banner = document.getElementById("supDiagBanner");
      if (data.ok || data.enabled || data.configured === true) {
        if (badge) badge.className = "sup-hub-badge ok";
        if (lbl) lbl.textContent = "Astral Hub connecté";
        if (banner) banner.classList.add("hidden");
      } else if (data.httpStatus === 404) {
        if (badge) badge.className = "sup-hub-badge err";
        if (lbl) lbl.textContent = "API 404 sur Vercel";
        if (banner) {
          banner.textContent = "Les routes /api/support et /api/telemetry retournent HTTP 404 sur stryx.astraltechnologie.fr (le projet Vercel sert probablement uniquement le dossier website/ au lieu de la racine du dépôt). Eva, les tickets et la télémétrie ne peuvent pas encore atteindre Astral Hub tant que Root Directory n'est pas vide (`.`).";
          banner.classList.remove("hidden");
        }
      } else if (data.httpStatus === 503 || data.configured === false) {
        if (badge) badge.className = "sup-hub-badge warn";
        if (lbl) lbl.textContent = "Clé Vercel manquante";
        if (banner) {
          banner.textContent = "Les routes API répondent bien, mais STRYX_ASTRAL_SUPPORT_KEY (et STRYX_ASTRAL_TELEMETRY_KEY) ne sont pas encore renseignées dans les variables d'environnement Vercel.";
          banner.classList.remove("hidden");
        }
      } else {
        if (badge) badge.className = "sup-hub-badge err";
        if (lbl) lbl.textContent = "Hors ligne";
        if (banner && data.error) {
          banner.textContent = data.error;
          banner.classList.remove("hidden");
        }
      }
      return;
    }
    if (action === "chat") {
      if (data.ok || data.reply || data.message) {
        const reply = data.reply || data.answer || data.message || "Réponse reçue.";
        supAppendMsg(document.getElementById("supChatLog"), "eva", reply);
        supHistory.push({ role: "eva", text: reply });
        supSetStatus("supChatStatus", "");
      } else {
        supSetStatus("supChatStatus", data.error || "Eva indisponible pour le moment.", "err");
      }
    } else if (action === "ticket_create") {
      if (data.ok && data.ticketId && data.trackingToken) {
        activeTicket = { id: data.ticketId, token: data.trackingToken, status: "open" };
        try { localStorage.setItem(SUP_TICKET_KEY, JSON.stringify(activeTicket)); } catch (_) {}
        document.getElementById("supTicketSubject").value = "";
        document.getElementById("supTicketMsg").value = "";
        supSetStatus("supTicketStatus", "Ticket ouvert !", "ok");
        renderSavedTicket();
        send("support_ticket_get", { id: activeTicket.id, token: activeTicket.token });
      } else {
        supSetStatus("supTicketStatus", data.error || "Impossible d'ouvrir le ticket.", "err");
      }
    } else if (action === "ticket_get" || action === "ticket_reply") {
      if (data.ok && data.ticket) {
        if (activeTicket) activeTicket.status = data.ticket.status || activeTicket.status;
        renderSavedTicket();
        const th = document.getElementById("supTicketThread");
        if (th) {
          th.innerHTML = "";
          const msgs = Array.isArray(data.ticket.messages) ? data.ticket.messages : [];
          th.classList.toggle("hidden", msgs.length === 0);
          for (const m of msgs) {
            const role = m.authorRole === "user" ? "user" : (m.authorRole || "team");
            supAppendMsg(th, role, `${m.authorName ? m.authorName + " : " : ""}${m.text || ""}`);
          }
        }
      } else if (data.ok && action === "ticket_reply" && activeTicket) {
        send("support_ticket_get", { id: activeTicket.id, token: activeTicket.token });
      } else {
        supSetStatus("supTicketMeta", data.error || "Impossible de lire le ticket.", "err");
      }
    } else if (action === "error_report") {
      if (data.ok) {
        document.getElementById("supBugDesc").value = "";
        supSetStatus("supBugStatus", "Rapport transmis à Astral Hub.", "ok");
      } else {
        supSetStatus("supBugStatus", data.error || "Échec de l'envoi du rapport.", "err");
      }
    }
  };

  send("internal_ready", { page: "settings" });
})();
