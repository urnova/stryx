(function () {
  const send = window.STRYX_BRAND.send;
  const shell = document.getElementById("popShell");
  const head = document.getElementById("spHead");
  const titleEl = document.getElementById("spTitle");
  const bodyEl = document.getElementById("spBody");
  const footEl = document.getElementById("spFoot");
  document.getElementById("spClose").addEventListener("click", () => send("close_panel"));

  let state = null;
  let lastMode = null;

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

  function render() {
    if (!state) return;
    const mode = state.mode || "menu";
    const s = state.settings || {};
    window.STRYX_BRAND.applyAccent(s.accent_color || "#ffffff");

    // Re-trigger smooth entrance when switching popover mode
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
    }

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
        { label: `STRYX v${state.version || "0.5.0"}`, onClick: () => send("new_or_focus_internal", { url: "stryx://updates" }) },
        { label: "Assistant", onClick: () => send("relaunch_onboarding") }
      ]);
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
          ? "🔒 Connexion sécurisée (HTTPS). Vos échanges sont chiffrés."
          : "⚠ Connexion non sécurisée (HTTP). Évitez d'y saisir des mots de passe."));
      bodyEl.appendChild(hero);

      if (!isInternal && dom) {
        const abWl = (s.adblock_whitelist || []).some((d) => d.toLowerCase() === dom.toLowerCase());
        const dkWl = (s.dark_mode_whitelist || []).some((d) => d.toLowerCase() === dom.toLowerCase());

        const rowShield = el("div", "sp-row");
        rowShield.appendChild(el("span", "", `Bouclier (${state.activeBlocked || 0} bloqués)`));
        const bSh = el("button", "sp-foot-btn", abWl ? "En pause" : "Actif");
        bSh.style.flex = "0 0 auto"; bSh.style.padding = "0 10px"; bSh.style.height = "26px";
        bSh.addEventListener("click", () => send("toggle_adblock_whitelist", { domain: dom }));
        rowShield.appendChild(bSh);
        bodyEl.appendChild(rowShield);

        const rowDark = el("div", "sp-row");
        rowDark.appendChild(el("span", "", "Thème sombre sur ce site"));
        const bDk = el("button", "sp-foot-btn", dkWl ? "Exclu" : (s.universal_dark_mode ? "Actif" : "Auto"));
        bDk.style.flex = "0 0 auto"; bDk.style.padding = "0 10px"; bDk.style.height = "26px";
        bDk.addEventListener("click", () => send("toggle_dark_whitelist", { domain: dom }));
        rowDark.appendChild(bDk);
        bodyEl.appendChild(rowDark);

        bodyEl.appendChild(el("div", "sp-section-label", "Permissions pour ce site"));
        const sitePerms = (s.site_permissions && s.site_permissions[dom.toLowerCase()]) || {};
        const defs = [
          ["camera", "Caméra"],
          ["mic", "Microphone"],
          ["location", "Localisation"],
          ["notifications", "Notifications"],
          ["clipboard", "Presse-papiers"]
        ];
        for (const [key, label] of defs) {
          const r = el("div", "sp-row");
          r.appendChild(el("span", "", label));
          const sel = el("select", "sp-select");
          for (const [val, txt] of [["ask", "Demander"], ["allow", "Autoriser"], ["deny", "Bloquer"]]) {
            const opt = el("option", "", txt);
            opt.value = val;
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
        r.appendChild(el("span", "", wl ? "Bouclier en pause ici" : "Bouclier actif ici"));
        const bt = el("button", "sp-foot-btn", wl ? "Réactiver" : "Mettre en pause");
        bt.style.flex = "0 0 auto"; bt.style.padding = "0 10px"; bt.style.height = "26px";
        bt.addEventListener("click", () => send("toggle_adblock_whitelist", { domain: dom }));
        r.appendChild(bt);
        bodyEl.appendChild(r);
      }

      setFooter([{ label: "Gérer dans Paramètres", onClick: () => send("new_or_focus_internal", { url: "stryx://settings#privacy" }) }]);
      return;
    }

    if (mode === "account") {
      titleEl.textContent = "Compte & Sync";
      const card = el("div", "sp-account-card");
      if (s.account_provider) {
        const label = s.account_provider === "outlook" ? "Compte Microsoft Outlook" : "Compte Google";
        card.appendChild(el("span", "sp-badge-ok", `● Connecté (${label})`));
        card.appendChild(el("strong", "", s.account_email || "Session active dans le navigateur"));
        card.appendChild(el("small", "", s.last_sync_at ? `Dernière sync dossier : ${new Date(s.last_sync_at).toLocaleString("fr-FR")}` : "Aucune sauvegarde dossier exécutée."));
        const btns = el("div", "sp-btn-row");
        const bOut = el("button", "sp-foot-btn", "Se déconnecter");
        bOut.addEventListener("click", () => send("account_signout"));
        const bSync = el("button", "sp-foot-btn", s.sync_folder ? "Synchroniser" : "Dossier Sync");
        bSync.addEventListener("click", () => send(s.sync_folder ? "sync_now" : "pick_sync_folder"));
        btns.appendChild(bSync); btns.appendChild(bOut);
        card.appendChild(btns);
      } else {
        card.appendChild(el("strong", "", "Connecter un compte"));
        card.appendChild(el("small", "", "Ouvre la connexion officielle directement dans STRYX (session persistante)."));
        const bg = el("button", "sp-btn-primary", "Se connecter avec Google");
        bg.addEventListener("click", () => send("account_signin", { provider: "google" }));
        const bo = el("button", "sp-foot-btn", "Se connecter avec Outlook / Microsoft");
        bo.addEventListener("click", () => send("account_signin", { provider: "outlook" }));
        card.appendChild(bg); card.appendChild(bo);
      }
      bodyEl.appendChild(card);

      bodyEl.appendChild(el("div", "sp-note-box", "Google bloque l'API propriétaire Chrome Sync aux navigateurs tiers. STRYX garde votre session Google/Outlook active partout et propose une vraie synchronisation locale/cloud (dossier OneDrive, Google Drive ou export JSON)."));

      bodyEl.appendChild(el("div", "sp-section-label", "Services rapides"));
      const grid = el("div", "sp-google-grid");
      const apps = [
        ["G", "Compte", "https://myaccount.google.com"],
        ["M", "Gmail", "https://mail.google.com"],
        ["D", "Drive", "https://drive.google.com"],
        ["▶", "YouTube", "https://www.youtube.com"],
        ["O", "Outlook", "https://outlook.live.com"],
        ["C", "Agenda", "https://calendar.google.com"]
      ];
      for (const [ic, lbl, url] of apps) {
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
      return;
    }

    if (mode === "bookmarks") {
      titleEl.textContent = "Favoris";
      const list = state.bookmarks || [];
      if (!list.length) {
        bodyEl.appendChild(el("div", "sp-empty", "Aucun favori pour l'instant (Ctrl+D)."));
      } else {
        for (const b of list.slice(0, 40)) {
          const item = el("div", "sp-item");
          const main = el("div", "sp-item-main");
          main.appendChild(el("strong", "", b.title || b.url));
          main.appendChild(el("small", "", b.url));
          item.appendChild(main);
          const del = el("button", "sp-del", "×");
          del.addEventListener("click", (e) => { e.stopPropagation(); send("remove_bookmark", { url: b.url }); });
          item.appendChild(del);
          item.addEventListener("click", () => send("navigate", { input: b.url }));
          bodyEl.appendChild(item);
        }
      }
      setFooter([
        { label: "Ajouter cette page", onClick: () => send("toggle_bookmark") },
        { label: "Gérer les favoris", onClick: () => send("new_or_focus_internal", { url: "stryx://settings#bookmarks" }) }
      ]);
      return;
    }

    if (mode === "history") {
      titleEl.textContent = "Historique";
      const list = state.history || [];
      if (!list.length) {
        bodyEl.appendChild(el("div", "sp-empty", "Historique vide."));
      } else {
        for (const h of list.slice(0, 35)) {
          const item = el("div", "sp-item");
          const main = el("div", "sp-item-main");
          main.appendChild(el("strong", "", h.title || h.url));
          main.appendChild(el("small", "", h.url));
          item.appendChild(main);
          item.addEventListener("click", () => send("navigate", { input: h.url }));
          bodyEl.appendChild(item);
        }
      }
      setFooter([
        { label: "Effacer", onClick: () => send("clear_history") },
        { label: "Gérer l'historique", onClick: () => send("new_or_focus_internal", { url: "stryx://settings#history" }) }
      ]);
      return;
    }

    if (mode === "downloads") {
      titleEl.textContent = "Téléchargements";
      const list = state.downloads || [];
      if (!list.length) bodyEl.appendChild(el("div", "sp-empty", "Aucun téléchargement récent."));
      for (const d of list.slice(0, 25)) {
        const item = el("div", "sp-item");
        const main = el("div", "sp-item-main");
        main.appendChild(el("strong", "", d.filename));
        main.appendChild(el("small", "", `${d.status} • ${d.path || d.url}`));
        item.appendChild(main);
        if (d.path) item.addEventListener("click", () => send("open_path", { path: d.path }));
        bodyEl.appendChild(item);
      }
      setFooter([
        { label: "Ouvrir le dossier", onClick: () => send("open_downloads_folder") },
        { label: "Effacer liste", onClick: () => send("clear_downloads") }
      ]);
      return;
    }

    if (mode === "reading") {
      titleEl.textContent = "Liste de lecture";
      const list = state.readingList || [];
      if (!list.length) bodyEl.appendChild(el("div", "sp-empty", "Ajoutez des articles à lire plus tard."));
      for (const r of list) {
        const item = el("div", "sp-item");
        const main = el("div", "sp-item-main");
        const st = el("strong", "", r.title || r.url);
        if (r.read) { st.style.opacity = "0.55"; st.style.textDecoration = "line-through"; }
        main.appendChild(st);
        main.appendChild(el("small", "", r.url));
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
      return;
    }

    if (mode === "notes") {
      titleEl.textContent = "Notes rapides";
      const ta = el("textarea", "sp-notes-area");
      ta.placeholder = "Écrivez vos idées, liens ou rappels (sauvegardés automatiquement)...";
      ta.value = s.notes || "";
      let timer = null;
      ta.addEventListener("input", () => {
        clearTimeout(timer);
        timer = setTimeout(() => send("save_notes", { text: ta.value }), 300);
      });
      bodyEl.appendChild(ta);
      return;
    }

    if (mode === "tabs") {
      titleEl.textContent = `Onglets (${(state.tabs || []).length})`;
      for (const t of state.tabs || []) {
        const item = el("div", "sp-item" + (t.id === state.activeTabId ? " sp-active-tab" : ""));
        const main = el("div", "sp-item-main");
        main.appendChild(el("strong", "", (t.pinned ? "📌 " : "") + (t.title || t.displayUrl)));
        main.appendChild(el("small", "", (t.sleeping ? "En veille • " : "") + (t.displayUrl || "")));
        item.appendChild(main);
        const pin = el("button", "sp-mini-act", t.pinned ? "∘" : "📌");
        pin.title = t.pinned ? "Désépingler" : "Épingler";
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
      return;
    }

    if (mode === "commands") {
      titleEl.textContent = "Commande rapide";
      const inp = el("input", "sp-cmd-input");
      inp.placeholder = "Tapez une action, une URL ou une recherche...";
      const listEl = el("div", "sp-cmd-list");
      const cmds = [
        ["＋", "Nouvel onglet", () => send("new_tab", { url: "stryx://newtab" })],
        ["◐", "Nouvel onglet privé", () => send("new_tab", { url: "stryx://newtab", incognito: true })],
        ["⚙", "Paramètres STRYX", () => send("new_or_focus_internal", { url: "stryx://settings" })],
        ["✦", "Thèmes & Apparence", () => send("new_or_focus_internal", { url: "stryx://settings#themes" })],
        ["🧩", "Extensions (Chrome & Edge)", () => send("new_or_focus_internal", { url: "stryx://settings#extensions" })],
        ["⇪", "Importer un navigateur", () => send("new_or_focus_internal", { url: "stryx://settings#account" })],
        ["☾", "Basculer mode sombre universel", () => { send("update_settings", { patch: { universal_dark_mode: !s.universal_dark_mode } }); send("close_panel"); }],
        ["◫", "Basculer vue partagée", () => send("toggle_split_view")],
        ["▤", "Mode lecture", () => send("toggle_reader_mode")],
        ["⚡", "Performances & Mémoire", () => send("new_or_focus_internal", { url: "stryx://settings#perf" })],
        ["↻", "Vérifier les mises à jour", () => send("new_or_focus_internal", { url: "stryx://updates" })],
        ["‹/›", "Outils développeur (F12)", () => send("toggle_devtools")]
      ];
      function draw(q) {
        listEl.innerHTML = "";
        const ql = (q || "").trim().toLowerCase();
        const filtered = cmds.filter((c) => !ql || c[1].toLowerCase().includes(ql));
        for (const [ic, lbl, fn] of filtered) {
          const b = el("button", "sp-cmd-item");
          b.appendChild(el("span", "sp-cmd-ic", ic));
          b.appendChild(el("span", "sp-cmd-lbl", lbl));
          b.addEventListener("click", fn);
          listEl.appendChild(b);
        }
        if (ql) {
          const go = el("button", "sp-cmd-item");
          go.appendChild(el("span", "sp-cmd-ic", "→"));
          go.appendChild(el("span", "sp-cmd-lbl", `Ouvrir ou rechercher « ${q} »`));
          go.addEventListener("click", () => send("navigate", { input: q }));
          listEl.appendChild(go);
        }
      }
      inp.addEventListener("input", () => draw(inp.value));
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          const first = listEl.querySelector(".sp-cmd-item");
          if (first) first.click();
        }
      });
      bodyEl.appendChild(inp);
      bodyEl.appendChild(listEl);
      draw("");
      setTimeout(() => inp.focus(), 40);
      return;
    }

    if (mode === "tab_context") {
      const ctx = state.contextData || {};
      const tid = ctx.tabId || state.activeTabId;
      const tab = (state.tabs || []).find((t) => t.id === tid);
      bodyEl.appendChild(menuBtn("↻", "Recharger", "Ctrl+R", () => { send("switch_tab", { tabId: tid }); send("reload"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn("⧉", "Dupliquer l'onglet", "", () => send("duplicate_tab", { tabId: tid })));
      bodyEl.appendChild(menuBtn("📌", tab && tab.pinned ? "Désépingler" : "Épingler l'onglet", "", () => { send("toggle_pin_tab", { tabId: tid }); send("close_panel"); }));
      bodyEl.appendChild(menuBtn("◫", "Ouvrir en vue partagée", "", () => { send("switch_tab", { tabId: tid }); send("toggle_split_view"); }));
      bodyEl.appendChild(menuBtn("✦", "Nouveau groupe", "", () => { send("create_tab_group", { name: "Groupe", color: "#7aa2ff", tabId: tid }); send("close_panel"); }));
      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(menuBtn("↺", "Rouvrir onglet fermé", "", () => { send("reopen_closed_tab"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn("✕", "Fermer les autres", "", () => send("close_other_tabs", { tabId: tid })));
      bodyEl.appendChild(menuBtn("↦", "Fermer à droite", "", () => send("close_tabs_right", { tabId: tid })));
      bodyEl.appendChild(menuBtn("×", "Fermer l'onglet", "Ctrl+W", () => { send("close_tab", { tabId: tid }); send("close_panel"); }, true));
      return;
    }

    if (mode === "context") {
      const ctx = state.contextData || {};
      if (ctx.isNewtab) {
        bodyEl.appendChild(menuBtn("✦", "Personnaliser STRYX", "", () => send("new_or_focus_internal", { url: "stryx://settings#themes" })));
        bodyEl.appendChild(menuBtn("⊞", "Importer un thème animé…", "", () => { send("import_theme_folder"); send("close_panel"); }));
        bodyEl.appendChild(menuBtn("⇪", "Importer un navigateur", "", () => send("new_or_focus_internal", { url: "stryx://settings#account" })));
        bodyEl.appendChild(el("div", "sp-sep"));
        bodyEl.appendChild(menuBtn("＋", "Nouvel onglet", "Ctrl+T", () => send("new_tab", { url: "stryx://newtab" })));
        bodyEl.appendChild(menuBtn("◐", "Nouvel onglet privé", "", () => send("new_tab", { url: "stryx://newtab", incognito: true })));
        bodyEl.appendChild(menuBtn("↻", "Actualiser", "Ctrl+R", () => { send("reload"); send("close_panel"); }));
        bodyEl.appendChild(el("div", "sp-sep"));
        bodyEl.appendChild(menuBtn("⚙", "Paramètres", "", () => send("new_or_focus_internal", { url: "stryx://settings" })));
        bodyEl.appendChild(menuBtn("‹/›", "Inspecter", "F12", () => send("toggle_devtools")));
        return;
      }
      if (ctx.linkUrl) {
        bodyEl.appendChild(menuBtn("↗", "Ouvrir le lien dans un nouvel onglet", "", () => send("new_tab", { url: ctx.linkUrl })));
        bodyEl.appendChild(menuBtn("◐", "Ouvrir le lien en privé", "", () => send("new_tab", { url: ctx.linkUrl, incognito: true })));
        bodyEl.appendChild(menuBtn("⧉", "Copier le lien", "", () => { navigator.clipboard && navigator.clipboard.writeText(ctx.linkUrl); send("close_panel"); }));
        bodyEl.appendChild(el("div", "sp-sep"));
      }
      bodyEl.appendChild(menuBtn("←", "Précédent", "Alt+←", () => { send("go_back"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn("→", "Suivant", "Alt+→", () => { send("go_forward"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn("↻", "Recharger", "Ctrl+R", () => { send("reload"); send("close_panel"); }));
      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(menuBtn("★", "Ajouter aux favoris", "Ctrl+D", () => { send("toggle_bookmark"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn("▤", "Mode lecture", "", () => send("toggle_reader_mode")));
      bodyEl.appendChild(menuBtn("🔒", "Infos du site & permissions", "", () => send("toggle_panel", { mode: "siteinfo", anchorX: 160 })));
      if (state.activeDomain) {
        bodyEl.appendChild(menuBtn("☾", "Basculer mode sombre sur ce site", "", () => { send("toggle_dark_whitelist", { domain: state.activeDomain }); send("close_panel"); }));
      }
      bodyEl.appendChild(menuBtn("🖨", "Imprimer", "Ctrl+P", () => send("print_page")));
      bodyEl.appendChild(menuBtn("‹/›", "Inspecter (DevTools)", "F12", () => send("toggle_devtools")));
    }
  }

  window.__stryxPanelState = function (next) {
    state = next;
    render();
  };

  send("panel_ready");
})();
