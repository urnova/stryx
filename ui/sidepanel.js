(function () {
  const send = window.STRYX_BRAND.send;
  const shell = document.getElementById("popShell");
  const head = document.getElementById("spHead");
  const titleEl = document.getElementById("spTitle");
  const bodyEl = document.getElementById("spBody");
  const footEl = document.getElementById("spFoot");
  document.getElementById("spClose").addEventListener("click", () => send("close_panel"));

  // Optional header actions container (e.g. Trash/Search on History bubble)
  const headActs = document.createElement("div");
  headActs.className = "sp-head-actions";
  head.insertBefore(headActs, document.getElementById("spClose"));

  let state = null;
  let lastMode = null;
  let historyTab = "all";
  let historySearchOpen = false;
  let historyFilter = "";
  let bmFilter = "";

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") send("close_panel");
  });

  window.__stryxPanelClosing = function () {
    shell.classList.add("closing");
  };

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function menuBtn(ic, label, kbd, onClick, danger) {
    const b = el("button", "sp-menu-btn" + (danger ? " danger" : ""));
    const left = el("span", "left");
    left.appendChild(el("span", "ic", ic));
    left.appendChild(el("span", "", label));
    b.appendChild(left);
    if (kbd) b.appendChild(el("kbd", "", kbd));
    b.addEventListener("click", onClick);
    return b;
  }

  function isSearchUrl(url) {
    return /google\.[a-z.]+\/search|duckduckgo\.com\/\?q=|bing\.com\/search|search\.brave\.com|ecosia\.org\/search|startpage\.com/.test(url || "");
  }

  function getDomain(url) {
    try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
  }

  function fmtTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d)) return "";
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  const SVG_SEARCH = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;
  const SVG_TRASH = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>`;
  const SVG_GLOBE = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/></svg>`;

  function faviconBadge(url) {
    const box = el("span", "sp-fav");
    if (isSearchUrl(url)) {
      box.innerHTML = SVG_SEARCH;
      return box;
    }
    const dom = getDomain(url);
    if (dom && dom !== "stryx.localhost") {
      const img = document.createElement("img");
      img.src = `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(dom)}`;
      img.onerror = () => { box.innerHTML = SVG_GLOBE; };
      box.appendChild(img);
    } else {
      box.textContent = "✦";
    }
    return box;
  }

  function setFooter(buttons) {
    footEl.innerHTML = "";
    if (!buttons || !buttons.length) {
      footEl.classList.add("hidden");
      return;
    }
    footEl.classList.remove("hidden");
    for (const def of buttons) {
      const btn = el("button", "sp-foot-btn", def.label);
      btn.addEventListener("click", def.onClick);
      footEl.appendChild(btn);
    }
  }

  function reportExactHeight(mode) {
    requestAnimationFrame(() => {
      const isCtx = mode === "context" || mode === "tab_context";
      const headH = isCtx ? 0 : head.offsetHeight;
      const footH = footEl.classList.contains("hidden") ? 0 : footEl.offsetHeight;
      // Measure natural content height so popovers NEVER leave empty dead space
      const natural = headH + bodyEl.scrollHeight + footH + 4;
      const capped = mode === "history" || mode === "bookmarks" || mode === "tabs"
        ? Math.min(Math.max(natural, 180), 470)
        : mode === "notes"
          ? 360
          : Math.min(Math.max(natural, 96), 490);
      send("resize_popover", { height: Math.ceil(capped) });
    });
  }

  function render() {
    if (!state) return;
    const mode = state.mode || "menu";
    const s = state.settings || {};
    window.STRYX_BRAND.applyAccent(s.accent_color || "#ffffff");

    shell.classList.remove("closing");
    const isCtx = mode === "context" || mode === "tab_context";
    shell.classList.toggle("context-mode", isCtx);
    head.style.display = isCtx ? "none" : "flex";
    bodyEl.classList.toggle("compact", isCtx || mode === "menu");
    if (mode !== lastMode) {
      shell.style.animation = "none";
      void shell.offsetWidth;
      shell.style.animation = "";
      lastMode = mode;
      historySearchOpen = false;
      historyFilter = "";
      bmFilter = "";
    }

    headActs.innerHTML = "";
    bodyEl.innerHTML = "";
    setFooter([]);

    if (mode === "menu") {
      titleEl.textContent = "STRYX";
      bodyEl.appendChild(menuBtn("＋", "Nouvel onglet", "Ctrl+T", () => send("new_tab", { url: "stryx://newtab" })));
      bodyEl.appendChild(menuBtn("◐", "Nouvel onglet privé", "Ctrl+Shift+N", () => send("new_tab", { url: "stryx://newtab", incognito: true })));
      bodyEl.appendChild(menuBtn("↺", "Rouvrir onglet fermé", "Ctrl+Shift+T", () => { send("reopen_closed_tab"); send("close_panel"); }));
      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(menuBtn("★", "Favoris", "", () => send("toggle_panel", { mode: "bookmarks" })));
      bodyEl.appendChild(menuBtn("◷", "Historique", "Ctrl+H", () => send("toggle_panel", { mode: "history" })));
      bodyEl.appendChild(menuBtn("↓", "Téléchargements", "Ctrl+J", () => send("toggle_panel", { mode: "downloads" })));
      bodyEl.appendChild(menuBtn("▤", "Liste de lecture", "", () => send("toggle_panel", { mode: "reading" })));
      bodyEl.appendChild(menuBtn("✎", "Notes rapides", "", () => send("toggle_panel", { mode: "notes" })));
      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(menuBtn("🧩", "Extensions (Chrome & Edge)", "", () => send("new_or_focus_internal", { url: "stryx://settings#extensions" })));
      bodyEl.appendChild(menuBtn(s.universal_dark_mode ? "☀" : "☾", s.universal_dark_mode ? "Désactiver mode sombre" : "Activer mode sombre", "", () => {
        send("update_settings", { patch: { universal_dark_mode: !s.universal_dark_mode } });
      }));
      bodyEl.appendChild(menuBtn("◫", "Vue partagée", "", () => send("toggle_split_view")));
      bodyEl.appendChild(menuBtn("🖨", "Imprimer", "Ctrl+P", () => send("print_page")));
      bodyEl.appendChild(menuBtn("⌘", "Commande rapide", "Ctrl+K", () => send("toggle_panel", { mode: "commands" })));
      bodyEl.appendChild(menuBtn("‹/›", "Outils développeur", "F12", () => send("toggle_devtools")));
      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(menuBtn("⚙", "Paramètres", "", () => send("new_or_focus_internal", { url: "stryx://settings" })));
      setFooter([
        { label: `STRYX v${state.version || "0.6.0"}`, onClick: () => send("new_or_focus_internal", { url: "stryx://updates" }) },
        { label: "Assistant", onClick: () => send("relaunch_onboarding") }
      ]);
      reportExactHeight(mode);
      return;
    }

    if (mode === "history") {
      titleEl.textContent = "Historique";
      const sBtn = el("button", "sp-icon-btn");
      sBtn.innerHTML = SVG_SEARCH;
      sBtn.title = "Rechercher";
      sBtn.addEventListener("click", () => { historySearchOpen = !historySearchOpen; render(); });
      const tBtn = el("button", "sp-icon-btn");
      tBtn.innerHTML = SVG_TRASH;
      tBtn.title = "Effacer les données";
      tBtn.addEventListener("click", () => send("new_or_focus_internal", { url: "stryx://settings#privacy" }));
      headActs.appendChild(sBtn);
      headActs.appendChild(tBtn);

      const tabs = el("div", "sp-subtabs");
      for (const [id, lbl] of [["all", "Tout"], ["closed", "Fermés récemment"]]) {
        const b = el("button", "sp-subtab" + (historyTab === id ? " active" : ""), lbl);
        b.addEventListener("click", () => { historyTab = id; render(); });
        tabs.appendChild(b);
      }
      bodyEl.appendChild(tabs);

      if (historySearchOpen) {
        const inp = el("input", "sp-cmd-input");
        inp.placeholder = "Rechercher dans l'historique…";
        inp.value = historyFilter;
        inp.style.margin = "4px 0";
        inp.addEventListener("input", () => { historyFilter = inp.value; renderHistoryRows(); });
        bodyEl.appendChild(inp);
        setTimeout(() => inp.focus(), 30);
      }

      const listWrap = el("div", "sp-cmd-list");
      bodyEl.appendChild(listWrap);

      function renderHistoryRows() {
        listWrap.innerHTML = "";
        const source = historyTab === "closed" ? (state.closedHistory || []) : (state.history || []);
        const q = historyFilter.trim().toLowerCase();
        const filtered = source.filter((h) => !q || `${h.title} ${h.url}`.toLowerCase().includes(q));
        if (!filtered.length) {
          listWrap.appendChild(el("div", "sp-empty", historyTab === "closed" ? "Aucun onglet fermé récemment." : "Aucun élément dans l'historique."));
          return;
        }
        for (const h of filtered.slice(0, 40)) {
          const item = el("div", "sp-item");
          item.appendChild(faviconBadge(h.url));
          const main = el("div", "sp-item-main");
          main.appendChild(el("strong", "", h.title || getDomain(h.url) || h.url));
          main.appendChild(el("small", "", isSearchUrl(h.url) ? "Recherche web" : (getDomain(h.url) || h.url)));
          item.appendChild(main);
          item.appendChild(el("span", "sp-time", fmtTime(h.visited_at)));
          if (historyTab === "all") {
            const del = el("button", "sp-del", "×");
            del.title = "Supprimer";
            del.addEventListener("click", (e) => { e.stopPropagation(); send("remove_history_entry", { url: h.url }); });
            item.appendChild(del);
          }
          item.addEventListener("click", () => send("new_tab", { url: h.url }));
          listWrap.appendChild(item);
        }
      }
      renderHistoryRows();

      setFooter([
        { label: "Ouvrir l'historique", onClick: () => send("new_or_focus_internal", { url: "stryx://settings#history" }) },
        { label: historyTab === "closed" ? "Vider" : "Exporter JSON", onClick: () => send(historyTab === "closed" ? "clear_closed_history" : "export_history_json") }
      ]);
      reportExactHeight(mode);
      return;
    }

    if (mode === "bookmarks") {
      titleEl.textContent = "Favoris";
      const inp = el("input", "sp-cmd-input");
      inp.placeholder = "Filtrer les favoris…";
      inp.value = bmFilter;
      inp.addEventListener("input", () => { bmFilter = inp.value; drawBm(); });
      bodyEl.appendChild(inp);

      const listWrap = el("div", "sp-cmd-list");
      bodyEl.appendChild(listWrap);

      function drawBm() {
        listWrap.innerHTML = "";
        const q = bmFilter.trim().toLowerCase();
        const list = (state.bookmarks || []).filter((b) => !q || `${b.title} ${b.url}`.toLowerCase().includes(q));
        if (!list.length) {
          listWrap.appendChild(el("div", "sp-empty", "Aucun favori (Ctrl+D pour ajouter)."));
          return;
        }
        for (const b of list.slice(0, 40)) {
          const item = el("div", "sp-item");
          item.appendChild(faviconBadge(b.url));
          const main = el("div", "sp-item-main");
          main.appendChild(el("strong", "", b.title || b.url));
          main.appendChild(el("small", "", getDomain(b.url) || b.url));
          item.appendChild(main);
          const del = el("button", "sp-del", "×");
          del.addEventListener("click", (e) => { e.stopPropagation(); send("remove_bookmark", { url: b.url }); });
          item.appendChild(del);
          item.addEventListener("click", () => send("navigate", { input: b.url }));
          listWrap.appendChild(item);
        }
      }
      drawBm();
      setFooter([
        { label: "Ajouter cette page", onClick: () => send("toggle_bookmark") },
        { label: "Gérer les favoris", onClick: () => send("new_or_focus_internal", { url: "stryx://settings#bookmarks" }) }
      ]);
      reportExactHeight(mode);
      return;
    }

    if (mode === "siteinfo") {
      const url = state.activeUrl || "";
      const dom = state.activeDomain || "stryx://";
      const isInternal = url.startsWith("http://stryx.localhost") || url.startsWith("stryx://");
      const isHttps = url.startsWith("https://");
      titleEl.textContent = "Infos du site";

      const hero = el("div", "sp-hero-card");
      hero.appendChild(el("strong", "", isInternal ? "Page interne STRYX" : dom || "Site web"));
      hero.appendChild(el("small", "", isInternal
        ? "Intégrée localement au moteur natif STRYX."
        : isHttps
          ? "🔒 Connexion sécurisée (HTTPS)."
          : "⚠ Connexion non sécurisée (HTTP)."));
      bodyEl.appendChild(hero);

      if (!isInternal && dom) {
        const abWl = (s.adblock_whitelist || []).some((d) => d.toLowerCase() === dom.toLowerCase());
        const dkWl = (s.dark_mode_whitelist || []).some((d) => d.toLowerCase() === dom.toLowerCase());

        const rowShield = el("div", "sp-row");
        rowShield.appendChild(el("span", "", `Bouclier (${state.activeBlocked || 0} bloqués)`));
        const bSh = el("button", "sp-foot-btn", abWl ? "En pause" : "Actif");
        bSh.style.flex = "0 0 auto"; bSh.style.padding = "0 10px"; bSh.style.height = "25px";
        bSh.addEventListener("click", () => send("toggle_adblock_whitelist", { domain: dom }));
        rowShield.appendChild(bSh);
        bodyEl.appendChild(rowShield);

        const rowDark = el("div", "sp-row");
        rowDark.appendChild(el("span", "", "Thème sombre ici"));
        const bDk = el("button", "sp-foot-btn", dkWl ? "Exclu" : (s.universal_dark_mode ? "Actif" : "Auto"));
        bDk.style.flex = "0 0 auto"; bDk.style.padding = "0 10px"; bDk.style.height = "25px";
        bDk.addEventListener("click", () => send("toggle_dark_whitelist", { domain: dom }));
        rowDark.appendChild(bDk);
        bodyEl.appendChild(rowDark);

        bodyEl.appendChild(el("div", "sp-section-label", "Permissions"));
        const sitePerms = (s.site_permissions && s.site_permissions[dom.toLowerCase()]) || {};
        for (const [key, label] of [["camera", "Caméra"], ["mic", "Microphone"], ["location", "Localisation"], ["notifications", "Notifications"], ["clipboard", "Presse-papiers"]]) {
          const r = el("div", "sp-row");
          r.appendChild(el("span", "", label));
          const sel = el("select", "sp-select");
          for (const [val, txt] of [["ask", "Demander"], ["allow", "Autoriser"], ["deny", "Bloquer"]]) {
            const opt = el("option", "", txt); opt.value = val;
            if ((sitePerms[key] || "ask") === val) opt.selected = true;
            sel.appendChild(opt);
          }
          sel.addEventListener("change", () => send("set_site_permission", { domain: dom, perm: key, value: sel.value }));
          r.appendChild(sel);
          bodyEl.appendChild(r);
        }
        setFooter([
          { label: "Cookies & Cache", onClick: () => { send("clear_site_data"); send("reload"); } },
          { label: "Confidentialité", onClick: () => send("new_or_focus_internal", { url: "stryx://settings#privacy" }) }
        ]);
      } else {
        setFooter([{ label: "Ouvrir Paramètres", onClick: () => send("new_or_focus_internal", { url: "stryx://settings" }) }]);
      }
      reportExactHeight(mode);
      return;
    }

    if (mode === "shield") {
      titleEl.textContent = "Bouclier STRYX";
      const dom = state.activeDomain || "";
      const hero = el("div", "sp-hero-card");
      hero.style.textAlign = "center";
      hero.appendChild(el("div", "sp-shield-num", String(state.activeBlocked || 0)));
      hero.appendChild(el("strong", "", `Total session : ${state.totalBlocked || 0} bloqués`));
      hero.appendChild(el("small", "", dom && dom !== "stryx.localhost" ? dom : "Protection native active"));
      bodyEl.appendChild(hero);
      bodyEl.appendChild(el("div", "sp-section-label", "Niveau de blocage"));
      const tiers = el("div", "sp-tiers");
      for (const [lv, lbl] of [["off", "Off"], ["basic", "Basique"], ["balanced", "Équilibré"], ["strict", "Strict"]]) {
        const b = el("button", "sp-tier" + ((s.tracker_level || "balanced") === lv ? " active" : ""), lbl);
        b.addEventListener("click", () => send("update_settings", { patch: { tracker_level: lv } }));
        tiers.appendChild(b);
      }
      bodyEl.appendChild(tiers);
      if (dom && dom !== "stryx.localhost") {
        const wl = (s.adblock_whitelist || []).some((d) => d.toLowerCase() === dom.toLowerCase());
        const r = el("div", "sp-row");
        r.appendChild(el("span", "", wl ? "En pause sur ce site" : "Actif sur ce site"));
        const bt = el("button", "sp-foot-btn", wl ? "Réactiver" : "Pause");
        bt.style.flex = "0 0 auto"; bt.style.padding = "0 10px"; bt.style.height = "25px";
        bt.addEventListener("click", () => send("toggle_adblock_whitelist", { domain: dom }));
        r.appendChild(bt);
        bodyEl.appendChild(r);
      }
      setFooter([{ label: "Gérer dans Paramètres", onClick: () => send("new_or_focus_internal", { url: "stryx://settings#privacy" }) }]);
      reportExactHeight(mode);
      return;
    }

    if (mode === "account") {
      titleEl.textContent = "Compte & Sync";
      const card = el("div", "sp-account-card");
      if (s.account_provider) {
        card.appendChild(el("span", "sp-badge-ok", `● Connecté (${s.account_provider === "outlook" ? "Outlook" : "Google"})`));
        card.appendChild(el("strong", "", s.account_email || "Session active dans le navigateur"));
        const btns = el("div", "sp-btn-row");
        const bSync = el("button", "sp-foot-btn", s.sync_folder ? "Synchroniser" : "Dossier Sync");
        bSync.addEventListener("click", () => send(s.sync_folder ? "sync_now" : "pick_sync_folder"));
        const bOut = el("button", "sp-foot-btn", "Déconnexion");
        bOut.addEventListener("click", () => send("account_signout"));
        btns.appendChild(bSync); btns.appendChild(bOut);
        card.appendChild(btns);
      } else {
        card.appendChild(el("strong", "", "Connecter un compte"));
        const bg = el("button", "sp-btn-primary", "Se connecter avec Google");
        bg.addEventListener("click", () => send("account_signin", { provider: "google" }));
        const bo = el("button", "sp-foot-btn", "Se connecter avec Outlook");
        bo.addEventListener("click", () => send("account_signin", { provider: "outlook" }));
        card.appendChild(bg); card.appendChild(bo);
      }
      bodyEl.appendChild(card);
      bodyEl.appendChild(el("div", "sp-section-label", "Accès rapides"));
      const grid = el("div", "sp-google-grid");
      for (const [ic, lbl, url] of [["G", "Compte", "https://myaccount.google.com"], ["M", "Gmail", "https://mail.google.com"], ["D", "Drive", "https://drive.google.com"], ["▶", "YouTube", "https://www.youtube.com"], ["O", "Outlook", "https://outlook.live.com"], ["C", "Agenda", "https://calendar.google.com"]]) {
        const t = el("button", "sp-google-tile");
        t.appendChild(el("span", "sp-g-ic", ic));
        t.appendChild(el("span", "", lbl));
        t.addEventListener("click", () => send("navigate", { input: url }));
        grid.appendChild(t);
      }
      bodyEl.appendChild(grid);
      setFooter([
        { label: "Exporter JSON", onClick: () => send("export_sync_bundle") },
        { label: "Importer navigateur", onClick: () => send("new_or_focus_internal", { url: "stryx://settings#account" }) }
      ]);
      reportExactHeight(mode);
      return;
    }

    if (mode === "downloads") {
      titleEl.textContent = "Téléchargements";
      const list = state.downloads || [];
      if (!list.length) bodyEl.appendChild(el("div", "sp-empty", "Aucun téléchargement récent."));
      for (const d of list.slice(0, 20)) {
        const item = el("div", "sp-item");
        item.appendChild(el("span", "sp-fav", "↓"));
        const main = el("div", "sp-item-main");
        main.appendChild(el("strong", "", d.filename));
        main.appendChild(el("small", "", `${d.status} • ${d.path || d.url}`));
        item.appendChild(main);
        if (d.path) item.addEventListener("click", () => send("open_path", { path: d.path }));
        bodyEl.appendChild(item);
      }
      setFooter([
        { label: "Ouvrir le dossier", onClick: () => send("open_downloads_folder") },
        { label: "Effacer", onClick: () => send("clear_downloads") }
      ]);
      reportExactHeight(mode);
      return;
    }

    if (mode === "reading") {
      titleEl.textContent = "Liste de lecture";
      const list = state.readingList || [];
      if (!list.length) bodyEl.appendChild(el("div", "sp-empty", "Aucun article sauvegardé."));
      for (const r of list) {
        const item = el("div", "sp-item");
        item.appendChild(faviconBadge(r.url));
        const main = el("div", "sp-item-main");
        const st = el("strong", "", r.title || r.url);
        if (r.read) { st.style.opacity = "0.55"; st.style.textDecoration = "line-through"; }
        main.appendChild(st);
        main.appendChild(el("small", "", getDomain(r.url) || r.url));
        item.appendChild(main);
        const tog = el("button", "sp-mini-act", r.read ? "↺" : "✓");
        tog.addEventListener("click", (e) => { e.stopPropagation(); send("toggle_reading_read", { url: r.url }); });
        const del = el("button", "sp-del", "×");
        del.addEventListener("click", (e) => { e.stopPropagation(); send("remove_reading_item", { url: r.url }); });
        item.appendChild(tog); item.appendChild(del);
        item.addEventListener("click", () => send("navigate", { input: r.url }));
        bodyEl.appendChild(item);
      }
      setFooter([{ label: "+ Ajouter la page active", onClick: () => send("add_reading_item") }]);
      reportExactHeight(mode);
      return;
    }

    if (mode === "notes") {
      titleEl.textContent = "Notes rapides";
      const ta = el("textarea", "sp-notes-area");
      ta.placeholder = "Idées, liens, rappels… (sauvegarde auto)";
      ta.value = s.notes || "";
      let timer = null;
      ta.addEventListener("input", () => {
        clearTimeout(timer);
        timer = setTimeout(() => send("save_notes", { text: ta.value }), 300);
      });
      bodyEl.appendChild(ta);
      reportExactHeight(mode);
      return;
    }

    if (mode === "tabs") {
      titleEl.textContent = `Onglets (${(state.tabs || []).length})`;
      for (const t of state.tabs || []) {
        const item = el("div", "sp-item" + (t.id === state.activeTabId ? " sp-active-tab" : ""));
        item.appendChild(faviconBadge(t.url));
        const main = el("div", "sp-item-main");
        main.appendChild(el("strong", "", (t.pinned ? "📌 " : "") + (t.title || t.displayUrl)));
        main.appendChild(el("small", "", (t.sleeping ? "En veille • " : "") + (t.displayUrl || "")));
        item.appendChild(main);
        const pin = el("button", "sp-mini-act", t.pinned ? "∘" : "📌");
        pin.addEventListener("click", (e) => { e.stopPropagation(); send("toggle_pin_tab", { tabId: t.id }); });
        const cl = el("button", "sp-del", "×");
        cl.addEventListener("click", (e) => { e.stopPropagation(); send("close_tab", { tabId: t.id }); });
        item.appendChild(pin); item.appendChild(cl);
        item.addEventListener("click", () => send("switch_tab", { tabId: t.id }));
        bodyEl.appendChild(item);
      }
      setFooter([
        { label: "+ Nouvel onglet", onClick: () => send("new_tab", { url: "stryx://newtab" }) },
        { label: "Mettre en veille", onClick: () => send("sleep_inactive_tabs") }
      ]);
      reportExactHeight(mode);
      return;
    }

    if (mode === "commands") {
      titleEl.textContent = "Commande rapide";
      const inp = el("input", "sp-cmd-input");
      inp.placeholder = "Action, URL ou recherche…";
      const listEl = el("div", "sp-cmd-list");
      const cmds = [
        ["＋", "Nouvel onglet", () => send("new_tab", { url: "stryx://newtab" })],
        ["◐", "Onglet privé", () => send("new_tab", { url: "stryx://newtab", incognito: true })],
        ["⚙", "Paramètres STRYX", () => send("new_or_focus_internal", { url: "stryx://settings" })],
        ["✦", "Thèmes & Studio", () => send("new_or_focus_internal", { url: "stryx://settings#themes" })],
        ["🧩", "Extensions (Chrome & Edge)", () => send("new_or_focus_internal", { url: "stryx://settings#extensions" })],
        ["⇪", "Importer un navigateur", () => send("new_or_focus_internal", { url: "stryx://settings#account" })],
        ["◷", "Historique complet", () => send("new_or_focus_internal", { url: "stryx://settings#history" })],
        ["☾", "Basculer mode sombre", () => { send("update_settings", { patch: { universal_dark_mode: !s.universal_dark_mode } }); send("close_panel"); }],
        ["◫", "Vue partagée", () => send("toggle_split_view")],
        ["▤", "Mode lecture", () => send("toggle_reader_mode")],
        ["⚡", "Performances", () => send("new_or_focus_internal", { url: "stryx://settings#perf" })],
        ["↻", "Mises à jour", () => send("new_or_focus_internal", { url: "stryx://updates" })]
      ];
      function draw(q) {
        listEl.innerHTML = "";
        const ql = (q || "").trim().toLowerCase();
        for (const [ic, lbl, fn] of cmds.filter((c) => !ql || c[1].toLowerCase().includes(ql))) {
          const b = el("button", "sp-cmd-item");
          b.appendChild(el("span", "sp-cmd-ic", ic));
          b.appendChild(el("span", "sp-cmd-lbl", lbl));
          b.addEventListener("click", fn);
          listEl.appendChild(b);
        }
        if (ql) {
          const go = el("button", "sp-cmd-item");
          go.appendChild(el("span", "sp-cmd-ic", "→"));
          go.appendChild(el("span", "sp-cmd-lbl", `Rechercher « ${q} »`));
          go.addEventListener("click", () => send("navigate", { input: q }));
          listEl.appendChild(go);
        }
      }
      inp.addEventListener("input", () => { draw(inp.value); reportExactHeight(mode); });
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { const first = listEl.querySelector(".sp-cmd-item"); if (first) first.click(); }
      });
      bodyEl.appendChild(inp); bodyEl.appendChild(listEl); draw("");
      setTimeout(() => inp.focus(), 30);
      reportExactHeight(mode);
      return;
    }

    if (mode === "tab_context") {
      const ctx = state.contextData || {};
      const tid = ctx.tabId || state.activeTabId;
      const tab = (state.tabs || []).find((t) => t.id === tid);
      bodyEl.appendChild(menuBtn("↻", "Recharger", "Ctrl+R", () => { send("switch_tab", { tabId: tid }); send("reload"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn("⧉", "Dupliquer", "", () => send("duplicate_tab", { tabId: tid })));
      bodyEl.appendChild(menuBtn("📌", tab && tab.pinned ? "Désépingler" : "Épingler", "", () => { send("toggle_pin_tab", { tabId: tid }); send("close_panel"); }));
      bodyEl.appendChild(menuBtn("◫", "Vue partagée", "", () => { send("switch_tab", { tabId: tid }); send("toggle_split_view"); }));
      bodyEl.appendChild(menuBtn("✦", "Nouveau groupe", "", () => { send("create_tab_group", { name: "Groupe", color: "#7aa2ff", tabId: tid }); send("close_panel"); }));
      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(menuBtn("↺", "Rouvrir fermé", "", () => { send("reopen_closed_tab"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn("✕", "Fermer autres", "", () => send("close_other_tabs", { tabId: tid })));
      bodyEl.appendChild(menuBtn("↦", "Fermer à droite", "", () => send("close_tabs_right", { tabId: tid })));
      bodyEl.appendChild(menuBtn("×", "Fermer", "Ctrl+W", () => { send("close_tab", { tabId: tid }); send("close_panel"); }, true));
      reportExactHeight(mode);
      return;
    }

    if (mode === "context") {
      const ctx = state.contextData || {};
      if (ctx.isNewtab) {
        bodyEl.appendChild(menuBtn("✦", "Personnaliser", "", () => send("new_or_focus_internal", { url: "stryx://settings#themes" })));
        bodyEl.appendChild(menuBtn("⊞", "Importer un thème…", "", () => { send("import_theme_folder"); send("close_panel"); }));
        bodyEl.appendChild(menuBtn("⇪", "Importer un navigateur", "", () => send("new_or_focus_internal", { url: "stryx://settings#account" })));
        bodyEl.appendChild(el("div", "sp-sep"));
        bodyEl.appendChild(menuBtn("＋", "Nouvel onglet", "Ctrl+T", () => send("new_tab", { url: "stryx://newtab" })));
        bodyEl.appendChild(menuBtn("◐", "Onglet privé", "", () => send("new_tab", { url: "stryx://newtab", incognito: true })));
        bodyEl.appendChild(menuBtn("↻", "Actualiser", "Ctrl+R", () => { send("reload"); send("close_panel"); }));
        bodyEl.appendChild(el("div", "sp-sep"));
        bodyEl.appendChild(menuBtn("⚙", "Paramètres", "", () => send("new_or_focus_internal", { url: "stryx://settings" })));
        bodyEl.appendChild(menuBtn("‹/›", "Inspecter", "F12", () => send("toggle_devtools")));
        reportExactHeight(mode);
        return;
      }
      if (ctx.linkUrl) {
        bodyEl.appendChild(menuBtn("↗", "Ouvrir dans un onglet", "", () => send("new_tab", { url: ctx.linkUrl })));
        bodyEl.appendChild(menuBtn("◐", "Ouvrir en privé", "", () => send("new_tab", { url: ctx.linkUrl, incognito: true })));
        bodyEl.appendChild(menuBtn("⧉", "Copier le lien", "", () => { navigator.clipboard && navigator.clipboard.writeText(ctx.linkUrl); send("close_panel"); }));
        bodyEl.appendChild(el("div", "sp-sep"));
      }
      bodyEl.appendChild(menuBtn("←", "Précédent", "Alt+←", () => { send("go_back"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn("→", "Suivant", "Alt+→", () => { send("go_forward"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn("↻", "Recharger", "Ctrl+R", () => { send("reload"); send("close_panel"); }));
      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(menuBtn("★", "Favoris", "Ctrl+D", () => { send("toggle_bookmark"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn("▤", "Mode lecture", "", () => send("toggle_reader_mode")));
      bodyEl.appendChild(menuBtn("🔒", "Infos du site", "", () => send("toggle_panel", { mode: "siteinfo", anchorX: 160 })));
      if (state.activeDomain) {
        bodyEl.appendChild(menuBtn("☾", "Mode sombre ici", "", () => { send("toggle_dark_whitelist", { domain: state.activeDomain }); send("close_panel"); }));
      }
      bodyEl.appendChild(menuBtn("🖨", "Imprimer", "Ctrl+P", () => send("print_page")));
      bodyEl.appendChild(menuBtn("‹/›", "Inspecter", "F12", () => send("toggle_devtools")));
      reportExactHeight(mode);
    }
  }

  window.__stryxPanelState = function (next) {
    state = next;
    render();
  };

  send("panel_ready");
})();
