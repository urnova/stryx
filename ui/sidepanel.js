(function () {
  const send = window.STRYX_BRAND.send;
  const spTitle = document.getElementById("spTitle");
  const spBody = document.getElementById("spBody");

  document.getElementById("spClose").addEventListener("click", () => send("close_panel"));

  let state = {
    mode: "menu",
    settings: {},
    bookmarks: [],
    history: [],
    downloads: [],
    activeDomain: "",
    activeBlocked: 0,
    totalBlocked: 0,
    version: "0.1.0"
  };

  function makeToggle(label, key) {
    const row = document.createElement("div");
    row.className = "sp-row";
    const on = !!state.settings[key];
    row.innerHTML = `<span>${label}</span><button class="toggle${on ? " on" : ""}" aria-checked="${on}"></button>`;
    const btn = row.querySelector(".toggle");
    btn.addEventListener("click", () => {
      const next = !state.settings[key];
      state.settings[key] = next;
      btn.classList.toggle("on", next);
      btn.setAttribute("aria-checked", String(next));
      send("update_settings", { patch: { [key]: next } });
    });
    return row;
  }

  function render() {
    const lang = (state.settings && state.settings.language) || "fr";
    window.__STRYX_LANG = lang;
    window.STRYX_BRAND.applyAccent((state.settings && state.settings.accent_color) || "#ffffff");
    spBody.innerHTML = "";

    const mode = state.mode || "menu";
    if (mode === "bookmarks") {
      spTitle.textContent = window.t("bookmarks", lang);
      const addBtn = document.createElement("button");
      addBtn.className = "btn btn-primary";
      addBtn.textContent = lang === "en" ? "+ Bookmark current page" : "+ Ajouter la page active";
      addBtn.addEventListener("click", () => send("toggle_bookmark"));
      spBody.appendChild(addBtn);

      if (!state.bookmarks.length) {
        const empty = document.createElement("div");
        empty.className = "sp-empty";
        empty.textContent = lang === "en" ? "No bookmarks yet." : "Aucun favori pour le moment.";
        spBody.appendChild(empty);
      } else {
        for (const bm of state.bookmarks) {
          const el = document.createElement("div");
          el.className = "sp-item";
          el.innerHTML = `<div class="sp-item-main"><strong></strong><small></small></div><button class="sp-del">×</button>`;
          el.querySelector("strong").textContent = bm.title || bm.url;
          el.querySelector("small").textContent = bm.url;
          el.addEventListener("click", () => send("navigate", { input: bm.url }));
          el.querySelector(".sp-del").addEventListener("click", (e) => {
            e.stopPropagation();
            send("remove_bookmark", { url: bm.url });
          });
          spBody.appendChild(el);
        }
      }
    } else if (mode === "history") {
      spTitle.textContent = window.t("history", lang);
      const clr = document.createElement("button");
      clr.className = "btn btn-danger";
      clr.textContent = lang === "en" ? "Clear history" : "Effacer l'historique";
      clr.addEventListener("click", () => send("clear_history"));
      spBody.appendChild(clr);

      if (!state.history.length) {
        const empty = document.createElement("div");
        empty.className = "sp-empty";
        empty.textContent = lang === "en" ? "History is empty." : "Historique vide.";
        spBody.appendChild(empty);
      } else {
        for (const item of state.history.slice(0, 120)) {
          const el = document.createElement("div");
          el.className = "sp-item";
          el.innerHTML = `<div class="sp-item-main"><strong></strong><small></small></div>`;
          el.querySelector("strong").textContent = item.title || item.url;
          el.querySelector("small").textContent = item.url;
          el.addEventListener("click", () => send("navigate", { input: item.url }));
          spBody.appendChild(el);
        }
      }
    } else if (mode === "downloads") {
      spTitle.textContent = window.t("downloads", lang);
      const clr = document.createElement("button");
      clr.className = "btn";
      clr.textContent = lang === "en" ? "Open Downloads folder" : "Ouvrir le dossier Téléchargements";
      clr.addEventListener("click", () => send("open_downloads_folder"));
      spBody.appendChild(clr);

      if (!state.downloads.length) {
        const empty = document.createElement("div");
        empty.className = "sp-empty";
        empty.textContent = lang === "en" ? "No downloads yet." : "Aucun téléchargement.";
        spBody.appendChild(empty);
      } else {
        for (const dl of state.downloads) {
          const el = document.createElement("div");
          el.className = "sp-item";
          el.innerHTML = `<div class="sp-item-main"><strong></strong><small></small></div>`;
          el.querySelector("strong").textContent = dl.filename;
          el.querySelector("small").textContent = `${dl.status} • ${dl.path}`;
          el.addEventListener("click", () => send("open_path", { path: dl.path }));
          spBody.appendChild(el);
        }
      }
    } else if (mode === "shield") {
      spTitle.textContent = window.t("shield", lang);
      const hero = document.createElement("div");
      hero.className = "sp-shield-hero";
      hero.innerHTML = `
        <div class="sp-shield-num">${state.activeBlocked || 0}</div>
        <div style="font-size:13px;font-weight:600;">${lang === "en" ? "Trackers blocked on this tab" : "Traceurs bloqués sur cet onglet"}</div>
        <div style="font-size:12px;color:var(--text-muted);">${state.activeDomain || "stryx://"} • ${state.totalBlocked || 0} total</div>
      `;
      spBody.appendChild(hero);
      spBody.appendChild(makeToggle(window.t("adblockTitle", lang), "adblock_enabled"));
      spBody.appendChild(makeToggle(window.t("httpsOnlyTitle", lang), "https_only"));

      if (state.activeDomain && !state.activeDomain.includes("stryx")) {
        const wl = state.settings.adblock_whitelist || [];
        const isWhitelisted = wl.includes(state.activeDomain);
        const btn = document.createElement("button");
        btn.className = "btn";
        btn.textContent = isWhitelisted
          ? (lang === "en" ? `Re-enable shield on ${state.activeDomain}` : `Réactiver le bouclier sur ${state.activeDomain}`)
          : (lang === "en" ? `Allow ads on ${state.activeDomain}` : `Autoriser ce site (${state.activeDomain})`);
        btn.addEventListener("click", () => send("toggle_adblock_whitelist", { domain: state.activeDomain }));
        spBody.appendChild(btn);
      }
    } else if (mode === "customize") {
      spTitle.textContent = window.t("customize", lang);

      const lbl1 = document.createElement("div");
      lbl1.className = "sp-section-label";
      lbl1.textContent = window.t("tabThemes", lang);
      spBody.appendChild(lbl1);

      for (const th of window.STRYX_BRAND.themes) {
        const copy = th[lang] || th.fr;
        const btn = document.createElement("button");
        btn.className = `sp-theme-chip${state.settings.theme === th.id ? " active" : ""}`;
        let thumb = "";
        if (th.id === "cyber-minimal") {
          thumb = `<div class="sp-theme-thumb cyber"></div>`;
        } else if (th.id === "cosmos-blackhole") {
          thumb = `<div class="sp-theme-thumb" style="background:radial-gradient(ellipse 68% 18% at 50% 52%, rgba(var(--accent-rgb),0.9), transparent 72%), radial-gradient(circle at 50% 52%, #000 22%, #fff 26%, transparent 55%), #000;"></div>`;
        } else if (th.id === "cosmos-quasar") {
          thumb = `<div class="sp-theme-thumb" style="background:linear-gradient(114deg, transparent 42%, rgba(var(--accent-rgb),0.8) 50%, transparent 58%), radial-gradient(circle at 50% 50%, #fff 0%, rgba(var(--accent-rgb),0.6) 24%, transparent 65%), #000;"></div>`;
        } else if (th.id === "cosmos-saturn") {
          thumb = `<div class="sp-theme-thumb" style="background:radial-gradient(ellipse 75% 18% at 50% 52%, rgba(255,255,255,0.55), transparent 72%), radial-gradient(circle at 46% 46%, #cfd8e6, #182032 34%, #000 40%), #000;"></div>`;
        } else if (th.id === "cosmos-exoplanet") {
          thumb = `<div class="sp-theme-thumb" style="background:radial-gradient(circle at 50% 50%, #0d172a 24%, rgba(var(--accent-rgb),0.75) 36%, transparent 62%), #000;"></div>`;
        } else if (th.id === "cosmos-eclipse") {
          thumb = `<div class="sp-theme-thumb" style="background:radial-gradient(circle at 50% 50%, #000 24%, #fff 27%, rgba(var(--accent-rgb),0.45) 48%, transparent 72%), #000;"></div>`;
        } else if (th.id === "cosmos-nebula") {
          thumb = `<div class="sp-theme-thumb" style="background:radial-gradient(circle at 50% 50%, #fff 0%, rgba(var(--accent-rgb),0.55) 22%, rgba(139,92,246,0.3) 48%, transparent 74%), #000;"></div>`;
        } else {
          const imgUrl = th.id === "custom" ? "/assets/custom-wallpaper?v=" + Date.now() : th.img;
          thumb = `<img class="sp-theme-thumb" src="${imgUrl}" onerror="this.style.opacity='0.15'">`;
        }
        const sub = th.id === "custom"
          ? window.t("chooseWallpaper", lang)
          : th.isCharacter
            ? "WebGL2 • Blink"
            : th.group === "cosmos"
              ? "60fps Live"
              : "";
        btn.innerHTML = `${thumb}<div class="sp-item-main"><strong>${copy.name}</strong><small>${sub}</small></div>`;
        btn.addEventListener("click", () => {
          if (th.id === "custom" && !state.settings.custom_wallpaper_path) {
            send("pick_custom_wallpaper");
            return;
          }
          state.settings.theme = th.id;
          render();
          send("update_settings", { patch: { theme: th.id } });
        });
        spBody.appendChild(btn);
      }

      const wpBtn = document.createElement("button");
      wpBtn.className = "btn";
      wpBtn.textContent = window.t("chooseWallpaper", lang);
      wpBtn.addEventListener("click", () => send("pick_custom_wallpaper"));
      spBody.appendChild(wpBtn);

      const lbl2 = document.createElement("div");
      lbl2.className = "sp-section-label";
      lbl2.textContent = window.t("accentColor", lang);
      spBody.appendChild(lbl2);

      const swWrap = document.createElement("div");
      swWrap.className = "sp-swatches";
      for (const p of window.STRYX_BRAND.accentPresets) {
        const s = document.createElement("button");
        s.className = `sp-swatch${(state.settings.accent_color || "#ffffff").toLowerCase() === p.hex.toLowerCase() ? " active" : ""}`;
        s.style.background = p.hex;
        s.title = p.name;
        s.addEventListener("click", () => {
          state.settings.accent_color = p.hex;
          window.STRYX_BRAND.applyAccent(p.hex);
          render();
          send("update_settings", { patch: { accent_color: p.hex } });
        });
        swWrap.appendChild(s);
      }
      spBody.appendChild(swWrap);

      const lbl3 = document.createElement("div");
      lbl3.className = "sp-section-label";
      lbl3.textContent = window.t("appearance", lang);
      spBody.appendChild(lbl3);

      spBody.appendChild(makeToggle(window.t("shootingStars", lang), "shooting_stars"));
      spBody.appendChild(makeToggle(window.t("homeBlink", lang), "home_blink"));
      spBody.appendChild(makeToggle(window.t("cursorSparkles", lang), "cursor_sparkles"));
      spBody.appendChild(makeToggle(window.t("stryxGoogle", lang), "stryx_google_style"));
      spBody.appendChild(makeToggle(window.t("universalDark", lang), "universal_dark_mode"));
    } else {
      spTitle.textContent = `STRYX ${state.version || "0.1.0"}`;
      const items = [
        { label: window.t("newTab", lang), kbd: "Ctrl+T", action: () => send("new_tab", { url: "stryx://newtab" }) },
        { label: window.t("privateTab", lang), kbd: "Ctrl+Shift+N", action: () => send("new_tab", { url: "stryx://newtab", incognito: true }) },
        { label: window.t("splitView", lang), kbd: "", action: () => send("toggle_split_view") },
        null,
        { label: window.t("bookmarks", lang), kbd: "Ctrl+D", action: () => send("toggle_panel", { mode: "bookmarks" }) },
        { label: window.t("history", lang), kbd: "Ctrl+H", action: () => send("toggle_panel", { mode: "history" }) },
        { label: window.t("downloads", lang), kbd: "Ctrl+J", action: () => send("toggle_panel", { mode: "downloads" }) },
        null,
        { label: window.t("tabThemes", lang), kbd: "", action: () => { send("navigate", { input: "stryx://settings#themes" }); send("close_panel"); } },
        { label: window.t("settings", lang), kbd: "", action: () => { send("navigate", { input: "stryx://settings" }); send("close_panel"); } },
        { label: window.t("updates", lang), kbd: "", action: () => { send("navigate", { input: "stryx://updates" }); send("close_panel"); } },
        { label: window.t("devtools", lang), kbd: "F12", action: () => { send("toggle_devtools"); send("close_panel"); } }
      ];
      for (const it of items) {
        if (!it) {
          const sep = document.createElement("div");
          sep.className = "sp-sep";
          spBody.appendChild(sep);
          continue;
        }
        const b = document.createElement("button");
        b.className = "sp-menu-btn";
        b.innerHTML = `<span>${it.label}</span>${it.kbd ? `<kbd>${it.kbd}</kbd>` : ""}`;
        b.addEventListener("click", it.action);
        spBody.appendChild(b);
      }
    }
  }

  window.__stryxPanelState = function (next) {
    state = { ...state, ...next };
    render();
  };

  send("panel_ready");
})();
