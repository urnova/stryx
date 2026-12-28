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
    readingList: [],
    tabs: [],
    groups: [],
    activeTabId: 0,
    activeDomain: "",
    activeBlocked: 0,
    totalBlocked: 0,
    version: "0.4.0"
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

  function renderCommands() {
    spTitle.textContent = "Commande rapide";
    const input = document.createElement("input");
    input.className = "sp-cmd-input";
    input.type = "text";
    input.placeholder = "Saisissez une commande, un onglet ou une adresse";
    spBody.appendChild(input);

    const list = document.createElement("div");
    list.className = "sp-cmd-list";
    spBody.appendChild(list);

    const baseCommands = [
      { label: "Nouvel onglet", kbd: "Ctrl+T", icon: "+", run: () => send("new_tab", { url: "stryx://newtab" }) },
      { label: "Nouvel onglet privé", kbd: "Ctrl+Shift+N", icon: "◐", run: () => send("new_tab", { url: "stryx://newtab", incognito: true }) },
      { label: "Gérer les onglets", kbd: "", icon: "❐", run: () => send("toggle_panel", { mode: "tabs" }) },
      { label: "À lire plus tard", kbd: "", icon: "▤", run: () => send("toggle_panel", { mode: "reading" }) },
      { label: "Favoris", kbd: "Ctrl+D", icon: "★", run: () => send("toggle_panel", { mode: "bookmarks" }) },
      { label: "Historique", kbd: "Ctrl+H", icon: "↺", run: () => send("toggle_panel", { mode: "history" }) },
      { label: "Téléchargements", kbd: "Ctrl+J", icon: "↓", run: () => send("toggle_panel", { mode: "downloads" }) },
      { label: "Notes", kbd: "", icon: "✎", run: () => send("toggle_panel", { mode: "notes" }) },
      { label: "Compte Google", kbd: "", icon: "G", run: () => send("toggle_panel", { mode: "google" }) },
      { label: "Vue partagée", kbd: "", icon: "◧", run: () => { send("toggle_split_view"); send("close_panel"); } },
      { label: "Mode lecture", kbd: "", icon: "☰", run: () => { send("toggle_reader_mode"); send("close_panel"); } },
      { label: "Paramètres", kbd: "", icon: "⚙", run: () => { send("navigate", { input: "stryx://settings" }); send("close_panel"); } },
      { label: "Thèmes & Studio", kbd: "", icon: "✦", run: () => { send("navigate", { input: "stryx://settings#themes" }); send("close_panel"); } },
      { label: "Performances", kbd: "", icon: "◔", run: () => { send("navigate", { input: "stryx://settings#perf" }); send("close_panel"); } },
      { label: "Confidentialité", kbd: "", icon: "🛡", run: () => { send("navigate", { input: "stryx://settings#privacy" }); send("close_panel"); } },
      { label: "Mises à jour", kbd: "", icon: "↻", run: () => { send("navigate", { input: "stryx://updates" }); send("close_panel"); } },
      { label: "Relancer l'assistant de configuration", kbd: "", icon: "↺", run: () => { send("relaunch_onboarding"); send("close_panel"); } },
      { label: "DevTools", kbd: "F12", icon: "<>", run: () => { send("toggle_devtools"); send("close_panel"); } }
    ];

    let selectedIdx = 0;
    let visible = [];

    function draw() {
      const q = input.value.trim().toLowerCase();
      list.innerHTML = "";
      visible = [];

      const matchingCmds = baseCommands.filter((c) => !q || c.label.toLowerCase().includes(q));
      const matchingTabs = (state.tabs || []).filter((t) =>
        q && ((t.title || "").toLowerCase().includes(q) || (t.displayUrl || "").toLowerCase().includes(q))
      ).map((t) => ({
        label: `Onglet : ${t.title || t.displayUrl}`,
        kbd: t.sleeping ? "En veille" : "Aller",
        icon: "→",
        run: () => { send("switch_tab", { tabId: t.id }); send("close_panel"); }
      }));

      visible = [...matchingCmds, ...matchingTabs];
      if (q && visible.length === 0) {
        visible.push({
          label: `Ouvrir / Rechercher « ${input.value.trim()} »`,
          kbd: "Entrée",
          icon: "⌕",
          run: () => { send("navigate", { input: input.value.trim() }); send("close_panel"); }
        });
      }
      if (selectedIdx >= visible.length) selectedIdx = 0;

      visible.forEach((it, idx) => {
        const b = document.createElement("button");
        b.className = `sp-cmd-item${idx === selectedIdx ? " selected" : ""}`;
        b.innerHTML = `<span class="sp-cmd-ic">${it.icon}</span><span class="sp-cmd-lbl"></span>${it.kbd ? `<kbd>${it.kbd}</kbd>` : ""}`;
        b.querySelector(".sp-cmd-lbl").textContent = it.label;
        b.addEventListener("click", it.run);
        list.appendChild(b);
      });
    }

    input.addEventListener("input", () => { selectedIdx = 0; draw(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); selectedIdx = (selectedIdx + 1) % Math.max(1, visible.length); draw(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); selectedIdx = (selectedIdx - 1 + Math.max(1, visible.length)) % Math.max(1, visible.length); draw(); }
      else if (e.key === "Enter" && visible[selectedIdx]) { e.preventDefault(); visible[selectedIdx].run(); }
      else if (e.key === "Escape") { send("close_panel"); }
    });

    draw();
    setTimeout(() => input.focus(), 20);
  }

  function renderTabsManager() {
    spTitle.textContent = `Gérer les onglets (${(state.tabs || []).length})`;
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:6px;";
    const addTab = document.createElement("button");
    addTab.className = "btn btn-primary";
    addTab.style.flex = "1";
    addTab.textContent = "+ Nouvel onglet";
    addTab.onclick = () => send("new_tab", { url: "stryx://newtab" });
    const sleepAll = document.createElement("button");
    sleepAll.className = "btn";
    sleepAll.textContent = "Veille";
    sleepAll.onclick = () => send("sleep_inactive_tabs");
    actions.append(addTab, sleepAll);
    spBody.appendChild(actions);

    const grpRow = document.createElement("div");
    grpRow.style.cssText = "display:flex;gap:6px;";
    const grpIn = document.createElement("input");
    grpIn.className = "sp-cmd-input";
    grpIn.style.flex = "1";
    grpIn.placeholder = "Nouveau groupe (ex: Travail)";
    const grpBtn = document.createElement("button");
    grpBtn.className = "btn";
    grpBtn.textContent = "+";
    grpBtn.title = "Créer un groupe";
    const colors = ["#7aa2ff", "#6ee7b7", "#a78bfa", "#f472b6", "#fbbf24"];
    grpBtn.onclick = () => {
      const name = grpIn.value.trim();
      if (!name) return;
      const color = colors[(state.groups || []).length % colors.length];
      send("create_tab_group", { name, color, tabId: state.activeTabId });
      grpIn.value = "";
    };
    grpRow.append(grpIn, grpBtn);
    spBody.appendChild(grpRow);

    for (const tab of state.tabs || []) {
      const el = document.createElement("div");
      el.className = `sp-item${tab.id === state.activeTabId ? " sp-active-tab" : ""}`;
      const g = (state.groups || []).find((x) => x.id === tab.groupId);
      if (g) el.style.borderLeft = `3px solid ${g.color}`;
      el.innerHTML = `<div class="sp-item-main"><strong></strong><small></small></div>
        <button class="sp-mini-act pin-btn" title="Épingler">${tab.pinned ? "◆" : "◇"}</button>
        <button class="sp-del" title="Fermer">×</button>`;
      el.querySelector("strong").textContent = (tab.pinned ? "📌 " : "") + (tab.title || tab.displayUrl);
      el.querySelector("small").textContent = `${tab.unloaded ? "Hors mémoire" : tab.sleeping ? "En veille" : "Actif"} • ${tab.displayUrl}`;
      el.addEventListener("click", (e) => {
        if (e.target.closest(".sp-del, .pin-btn")) return;
        send("switch_tab", { tabId: tab.id });
      });
      el.querySelector(".pin-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        send("toggle_pin_tab", { tabId: tab.id });
      });
      el.querySelector(".sp-del").addEventListener("click", (e) => {
        e.stopPropagation();
        send("close_tab", { tabId: tab.id });
      });
      spBody.appendChild(el);
    }
  }

  function renderNotes() {
    spTitle.textContent = "Notes rapides";
    const info = document.createElement("div");
    info.style.cssText = "font-size:11.5px;color:var(--text-muted);";
    info.textContent = "Sauvegardées localement et automatiquement dans votre profil STRYX.";
    const ta = document.createElement("textarea");
    ta.className = "sp-notes-area";
    ta.placeholder = "Idées, liens, rappels…";
    ta.value = (state.settings && state.settings.notes) || "";
    let timer = null;
    ta.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => send("save_notes", { text: ta.value }), 350);
    });
    spBody.append(info, ta);
    setTimeout(() => ta.focus(), 20);
  }

  function renderReading() {
    spTitle.textContent = "À lire plus tard";
    const addBtn = document.createElement("button");
    addBtn.className = "btn btn-primary";
    addBtn.textContent = "+ Sauvegarder la page active";
    addBtn.onclick = () => send("add_reading_item");
    spBody.appendChild(addBtn);

    const list = state.readingList || [];
    if (!list.length) {
      const empty = document.createElement("div");
      empty.className = "sp-empty";
      empty.textContent = "Aucun article sauvegardé.";
      spBody.appendChild(empty);
      return;
    }
    for (const item of list) {
      const el = document.createElement("div");
      el.className = "sp-item";
      el.style.opacity = item.read ? "0.55" : "1";
      el.innerHTML = `<button class="sp-mini-act chk-btn" title="Lu">${item.read ? "✓" : "○"}</button>
        <div class="sp-item-main"><strong></strong><small></small></div>
        <button class="sp-del">×</button>`;
      el.querySelector("strong").textContent = item.title || item.url;
      el.querySelector("small").textContent = item.url;
      el.addEventListener("click", (e) => {
        if (e.target.closest(".chk-btn, .sp-del")) return;
        send("navigate", { input: item.url });
      });
      el.querySelector(".chk-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        send("toggle_reading_read", { url: item.url });
      });
      el.querySelector(".sp-del").addEventListener("click", (e) => {
        e.stopPropagation();
        send("remove_reading_item", { url: item.url });
      });
      spBody.appendChild(el);
    }
  }

  function renderGoogleHub() {
    spTitle.textContent = "Compte Google";
    const hero = document.createElement("div");
    hero.className = "sp-shield-hero";
    hero.innerHTML = `
      <div style="font-size:26px;font-weight:800;letter-spacing:-0.02em;color:#fff;">G</div>
      <div style="font-size:13.5px;font-weight:600;margin-top:4px;">Espace Google connecté</div>
      <div style="font-size:11.5px;color:var(--text-muted);margin-top:3px;">Votre session Google reste stockée localement et chiffrée par Windows (WebView2).</div>
    `;
    const signIn = document.createElement("button");
    signIn.className = "btn btn-primary";
    signIn.textContent = "Se connecter / Gérer le compte Google";
    signIn.onclick = () => { send("navigate", { input: "https://accounts.google.com" }); send("close_panel"); };
    spBody.append(hero, signIn);

    const grid = document.createElement("div");
    grid.className = "sp-google-grid";
    for (const s of window.STRYX_BRAND.googleServices || []) {
      const b = document.createElement("button");
      b.className = "sp-google-tile";
      b.innerHTML = `<span class="sp-g-ic">${s.icon}</span><span>${s.name}</span>`;
      b.title = s.desc;
      b.onclick = () => { send("new_tab", { url: s.url }); send("close_panel"); };
      grid.appendChild(b);
    }
    spBody.appendChild(grid);
  }

  function render() {
    const lang = (state.settings && state.settings.language) || "fr";
    window.__STRYX_LANG = lang;
    window.STRYX_BRAND.applyAccent((state.settings && state.settings.accent_color) || "#ffffff");
    spBody.innerHTML = "";

    const mode = state.mode || "menu";
    if (mode === "commands") return renderCommands();
    if (mode === "tabs") return renderTabsManager();
    if (mode === "notes") return renderNotes();
    if (mode === "reading") return renderReading();
    if (mode === "google") return renderGoogleHub();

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
        <div style="font-size:13px;font-weight:600;">Traceurs bloqués sur cet onglet</div>
        <div style="font-size:12px;color:var(--text-muted);">${state.activeDomain || "stryx://"} • ${state.totalBlocked || 0} total</div>
      `;
      spBody.appendChild(hero);

      const levelRow = document.createElement("div");
      levelRow.className = "sp-row";
      levelRow.innerHTML = `<span>Protection</span><select class="select" style="min-width:118px;padding:4px 26px 4px 10px;">
        <option value="strict">Strict</option>
        <option value="balanced">Équilibré</option>
        <option value="basic">Basique</option>
        <option value="off">Désactivé</option>
      </select>`;
      const sel = levelRow.querySelector("select");
      sel.value = (state.settings && state.settings.tracker_level) || "balanced";
      sel.onchange = () => send("update_settings", { patch: { tracker_level: sel.value } });
      spBody.appendChild(levelRow);

      spBody.appendChild(makeToggle(window.t("httpsOnlyTitle", lang), "https_only"));

      if (state.activeDomain && !state.activeDomain.includes("stryx")) {
        const wl = state.settings.adblock_whitelist || [];
        const isWhitelisted = wl.includes(state.activeDomain);
        const btn = document.createElement("button");
        btn.className = "btn";
        btn.textContent = isWhitelisted
          ? `Réactiver le bouclier sur ${state.activeDomain}`
          : `Autoriser ce site (${state.activeDomain})`;
        btn.addEventListener("click", () => send("toggle_adblock_whitelist", { domain: state.activeDomain }));
        spBody.appendChild(btn);
      }
    } else {
      spTitle.textContent = `STRYX ${state.version || "0.4.0"}`;
      const items = [
        { label: "Nouvel onglet", kbd: "Ctrl+T", action: () => send("new_tab", { url: "stryx://newtab" }) },
        { label: "Nouvel onglet privé", kbd: "Ctrl+Shift+N", action: () => send("new_tab", { url: "stryx://newtab", incognito: true }) },
        { label: "Commande rapide", kbd: "Ctrl+K", action: () => send("toggle_panel", { mode: "commands" }) },
        { label: "Gérer les onglets", kbd: "", action: () => send("toggle_panel", { mode: "tabs" }) },
        { label: "Vue partagée", kbd: "", action: () => send("toggle_split_view") },
        null,
        { label: "Compte Google", kbd: "", action: () => send("toggle_panel", { mode: "google" }) },
        { label: "À lire plus tard", kbd: "", action: () => send("toggle_panel", { mode: "reading" }) },
        { label: "Notes rapides", kbd: "", action: () => send("toggle_panel", { mode: "notes" }) },
        { label: "Favoris", kbd: "Ctrl+D", action: () => send("toggle_panel", { mode: "bookmarks" }) },
        { label: "Historique", kbd: "Ctrl+H", action: () => send("toggle_panel", { mode: "history" }) },
        { label: "Téléchargements", kbd: "Ctrl+J", action: () => send("toggle_panel", { mode: "downloads" }) },
        null,
        { label: "Thèmes & Studio", kbd: "", action: () => { send("navigate", { input: "stryx://settings#themes" }); send("close_panel"); } },
        { label: "Performances", kbd: "", action: () => { send("navigate", { input: "stryx://settings#perf" }); send("close_panel"); } },
        { label: "Confidentialité", kbd: "", action: () => { send("navigate", { input: "stryx://settings#privacy" }); send("close_panel"); } },
        { label: "Paramètres", kbd: "", action: () => { send("navigate", { input: "stryx://settings" }); send("close_panel"); } },
        { label: "Mises à jour", kbd: "", action: () => { send("navigate", { input: "stryx://updates" }); send("close_panel"); } },
        { label: "DevTools", kbd: "F12", action: () => { send("toggle_devtools"); send("close_panel"); } }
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
