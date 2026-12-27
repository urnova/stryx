(function () {
  const send = window.STRYX_BRAND.send;
  let settings = {};
  let meta = { tabs: [], totalBlocked: 0 };

  const swatchesBox = document.getElementById("accentSwatches");
  const themesGrid = document.getElementById("themesGrid");
  const tabsStatusList = document.getElementById("tabsStatusList");
  const whitelistBox = document.getElementById("whitelistBox");

  function setActiveTab(tabId) {
    if (tabId === "updates") {
      send("navigate", { input: "stryx://updates" });
      return;
    }
    document.querySelectorAll(".subtab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${tabId}`));
  }

  document.querySelectorAll(".subtab").forEach((btn) => {
    btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
  });

  if (location.hash === "#themes") setActiveTab("themes");
  else if (location.hash === "#perf") setActiveTab("perf");
  else if (location.hash === "#privacy") setActiveTab("privacy");

  function renderSwatches() {
    swatchesBox.innerHTML = "";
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
        send("update_settings", { patch: { accent_color: preset.hex } });
      });
      swatchesBox.appendChild(b);
    }
  }

  function renderThemes() {
    const lang = settings.language || "fr";
    themesGrid.innerHTML = "";
    themesGrid.style.display = "block";

    const groups = [
      { id: "character", title: lang === "en" ? "Animated Characters (WebGL2)" : "Personnages animés (WebGL2)" },
      { id: "cosmos", title: lang === "en" ? "Procedural Cosmos & Planets (60fps)" : "Cosmos & Planètes procéduraux (60fps)" },
      { id: "pro", title: lang === "en" ? "Pro & Custom Media" : "Pro & Média personnalisé" }
    ];

    for (const grp of groups) {
      const items = window.STRYX_BRAND.themes.filter((x) => x.group === grp.id);
      if (!items.length) continue;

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
        else if (th.id === "cosmos-saturn") previewCls += " cosmos-sat";
        else if (th.id === "cosmos-eclipse") previewCls += " cosmos-ecl";

        const imgSrc = th.id === "custom" ? `/assets/custom-wallpaper?v=${Date.now()}` : th.img;
        const imgHtml = th.img ? `<img src="${imgSrc}" alt="" onerror="this.style.display='none'">` : "";
        const liveTag = th.isCharacter
          ? `<span class="theme-live-pill">WebGL2 • Blink</span>`
          : th.group === "cosmos"
            ? `<span class="theme-live-pill">60fps Live</span>`
            : "";

        const customActions = th.id === "custom"
          ? `<div class="theme-actions">
               <button type="button" class="btn btn-primary pick-wp">${window.t("chooseWallpaper", lang)}</button>
               ${settings.custom_wallpaper_path ? `<button type="button" class="btn reset-wp">${window.t("removeWallpaper", lang)}</button>` : ""}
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
          if (e.target.closest(".pick-wp") || e.target.closest(".reset-wp")) return;
          if (th.id === "custom" && !settings.custom_wallpaper_path) {
            send("pick_custom_wallpaper");
            return;
          }
          settings.theme = th.id;
          renderThemes();
          send("update_settings", { patch: { theme: th.id } });
        });

        const pick = card.querySelector(".pick-wp");
        if (pick) pick.addEventListener("click", (e) => { e.stopPropagation(); send("pick_custom_wallpaper"); });
        const reset = card.querySelector(".reset-wp");
        if (reset) reset.addEventListener("click", (e) => { e.stopPropagation(); send("clear_custom_wallpaper"); });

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
    renderThemes();
    renderPerf();
    renderPrivacy();
  }

  window.__stryxApplyState = function (data) {
    if (!data) return;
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
      btn.setAttribute("aria-checked", String(next));
      btn.classList.toggle("on", next);
      send("update_settings", { patch: { [key]: next } });
    });
  });

  send("internal_ready", { page: "settings" });
})();
