(function () {
  const send = window.STRYX_BRAND.send;

  document.getElementById("brandBtn").innerHTML = window.STRYX_BRAND.markSvg;
  document.getElementById("splashMark").innerHTML = window.STRYX_BRAND.markSvg;
  document.getElementById("splashWordmark").innerHTML = window.STRYX_BRAND.wordmarkSvg;

  const tabsScroll = document.getElementById("tabsScroll");
  const omniboxInput = document.getElementById("omniboxInput");
  const omniIcon = document.getElementById("omniIcon");
  const omniIconBtn = document.getElementById("omniIconBtn");
  const bookmarkBtn = document.getElementById("bookmarkBtn");
  const shieldBadge = document.getElementById("shieldBadge");
  const shieldBtn = document.getElementById("shieldBtn");
  const splitBtn = document.getElementById("splitBtn");
  const versionPill = document.getElementById("versionPill");
  const versionText = document.getElementById("versionText");
  const backBtn = document.getElementById("backBtn");
  const fwdBtn = document.getElementById("fwdBtn");
  const splash = document.getElementById("splash");

  let state = {
    tabs: [],
    activeTabId: 0,
    splitTabId: null,
    activeUrl: "",
    displayUrl: "",
    isBookmarked: false,
    blockedCount: 0,
    adblockEnabled: true,
    version: "0.7.0",
    updateAvailable: false,
    latestVersion: null,
    panelMode: null,
    accountProvider: null,
    accountEmail: null,
    installedExtensions: [],
    edgeFrame: true,
    accent: "#ffffff",
    lang: "fr",
    maximized: false
  };

  let omniboxFocused = false;

  const iconSparkle = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9L12 3Z"/></svg>`;
  const iconIncognito = `<svg viewBox="0 0 24 24" fill="none" stroke="#c4b5fd" stroke-width="1.9" stroke-linecap="round"><path d="M3 12h18"/><path d="M6 12l2-6h8l2 6"/><circle cx="9" cy="17" r="2.5"/><circle cx="15" cy="17" r="2.5"/></svg>`;
  const iconClose = `<svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;
  const iconLock = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;
  const iconGlobe = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18"/></svg>`;
  const iconBrandMini = window.STRYX_BRAND.markSvg;

  function openBubble(mode, btnEl) {
    const r = btnEl.getBoundingClientRect();
    const anchorX = mode === "siteinfo" ? r.left : r.right;
    send("toggle_panel", { mode, anchorX });
  }

  function renderTabs() {
    tabsScroll.innerHTML = "";
    for (const tab of state.tabs) {
      const el = document.createElement("div");
      const cls = ["tab"];
      if (tab.id === state.activeTabId) cls.push("active");
      if (state.splitTabId && tab.id === state.splitTabId) cls.push("split-secondary");
      if (tab.incognito) cls.push("incognito");
      if (tab.sleeping) cls.push("sleeping");
      if (tab.unloaded) cls.push("unloaded");
      if (tab.pinned) cls.push("pinned");
      el.className = cls.join(" ");
      el.title = tab.title || tab.displayUrl || "STRYX";

      if (tab.groupId && Array.isArray(state.groups)) {
        const g = state.groups.find((x) => x.id === tab.groupId);
        if (g) el.style.boxShadow = `inset 0 2px 0 ${g.color}`;
      }

      let iconHtml = iconSparkle;
      if (tab.incognito) {
        iconHtml = iconIncognito;
      } else if (tab.url && /^https?:\/\//i.test(tab.url) && !tab.url.includes("stryx.localhost")) {
        try {
          const u = new URL(tab.url);
          iconHtml = `<img src="https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(u.hostname)}" onerror="this.style.display='none'">`;
        } catch {
          iconHtml = iconGlobe;
        }
      }

      const sleepDot = (tab.sleeping || tab.unloaded) ? `<span class="tab-sleep-dot" title="En veille"></span>` : "";
      const closeBtn = document.createElement("button");
      closeBtn.className = "tab-close";
      closeBtn.innerHTML = iconClose;
      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        send("close_tab", { tabId: tab.id });
      });

      el.innerHTML = `<span class="tab-icon">${iconHtml}</span><span class="tab-title"></span>${sleepDot}`;
      el.querySelector(".tab-title").textContent = tab.title || (tab.incognito ? window.t("privateTab", state.lang) : window.t("newTab", state.lang));
      if (tab.pinned) {
        el.title = `📌 ${tab.title || tab.displayUrl || "STRYX"}`;
      } else {
        el.appendChild(closeBtn);
      }
      el.addEventListener("click", () => send("switch_tab", { tabId: tab.id }));
      el.addEventListener("auxclick", (e) => {
        if (e.button === 1) send("close_tab", { tabId: tab.id });
      });
      el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        send("open_tab_context_menu", { tabId: tab.id, x: e.clientX, y: 40 });
      });
      tabsScroll.appendChild(el);
    }
  }

  function renderChrome() {
    window.__STRYX_LANG = state.lang || "fr";
    window.STRYX_BRAND.applyAccent(state.accent || "#ffffff");
    document.body.classList.toggle("no-frame", state.edgeFrame === false);
    document.body.classList.toggle("maximized", !!state.maximized);
    const splitSlot = document.getElementById("splitSlot");
    if (splitSlot) splitSlot.classList.toggle("hidden", !state.splitTabId);
    omniboxInput.placeholder = window.t("searchPlaceholder", state.lang);
    versionText.textContent = state.version || "0.7.0";
    versionPill.classList.toggle("has-update", !!state.updateAvailable);
    if (state.updateAvailable && state.latestVersion) {
      versionPill.title = `${window.t("updateAvailable", state.lang)}: ${state.latestVersion}`;
    } else {
      versionPill.title = window.t("updates", state.lang);
    }

    splitBtn.classList.toggle("active", !!state.splitTabId);
    bookmarkBtn.classList.toggle("bookmarked", !!state.isBookmarked);
    omniIconBtn.classList.toggle("active", state.panelMode === "siteinfo");
    shieldBtn.classList.toggle("active", state.panelMode === "shield");
    document.getElementById("cmdBtn").classList.toggle("active", state.panelMode === "commands");
    document.getElementById("tabsMgrBtn").classList.toggle("active", state.panelMode === "tabs");
    const googleBtn = document.getElementById("googleBtn");
    googleBtn.classList.toggle("active", state.panelMode === "account");
    googleBtn.title = state.accountProvider
      ? `Compte ${state.accountProvider === "outlook" ? "Outlook" : "Google"} connecté`
      : "Compte Google / Outlook & Sync";
    googleBtn.style.color = state.accountProvider ? "#6ee7b7" : "";
    document.getElementById("bookmarksPanelBtn").classList.toggle("active", state.panelMode === "bookmarks");
    document.getElementById("historyPanelBtn").classList.toggle("active", state.panelMode === "history");
    document.getElementById("extPanelBtn").classList.toggle("active", state.panelMode === "extensions");
    document.getElementById("menuBtn").classList.toggle("active", state.panelMode === "menu");

    // Render pinned active WebView2 extension icons right beside the puzzle button
    const extBar = document.getElementById("extBar");
    if (extBar) {
      extBar.innerHTML = "";
      for (const ext of (state.installedExtensions || []).slice(0, 6)) {
        const b = document.createElement("button");
        b.className = "ext-bar-btn";
        b.title = ext.name || "Extension";
        if (ext.icon_data) {
          const img = document.createElement("img");
          img.src = ext.icon_data;
          img.alt = ext.name || "";
          b.appendChild(img);
        } else {
          b.textContent = (ext.name || "E").charAt(0).toUpperCase();
        }
        b.addEventListener("click", () => {
          send("open_extension_popup", { id: ext.id, page: ext.popup_path || ext.options_path || "" });
        });
        extBar.appendChild(b);
      }
    }

    if (state.blockedCount > 0 && state.adblockEnabled) {
      shieldBadge.textContent = state.blockedCount > 99 ? "99+" : String(state.blockedCount);
      shieldBadge.classList.add("show");
    } else {
      shieldBadge.classList.remove("show");
    }

    const disp = state.displayUrl || "";
    if (disp.startsWith("stryx://")) {
      omniIcon.className = "omni-icon internal";
      omniIcon.innerHTML = iconBrandMini;
    } else if (state.activeUrl && state.activeUrl.startsWith("https://")) {
      omniIcon.className = "omni-icon secure";
      omniIcon.innerHTML = iconLock;
    } else {
      omniIcon.className = "omni-icon";
      omniIcon.innerHTML = iconGlobe;
    }

    if (!omniboxFocused) {
      omniboxInput.value = disp === "stryx://newtab" ? "" : disp;
    }

    backBtn.disabled = !state.canGoBack;
    fwdBtn.disabled = !state.canGoForward;

    renderTabs();
  }

  window.__stryxUpdateChrome = function (next) {
    state = { ...state, ...next };
    renderChrome();
  };

  window.__stryxFocusOmnibox = function () {
    omniboxInput.focus();
    omniboxInput.select();
  };

  let splashTimer = null;
  function dismissSplash() {
    if (splash.classList.contains("hidden") || splash.classList.contains("fading")) return;
    if (splashTimer) clearTimeout(splashTimer);
    splash.classList.add("fading");
    setTimeout(() => {
      splash.classList.add("hidden");
      splash.classList.remove("fading");
      send("splash_done");
    }, 360);
  }

  window.__stryxShowSplash = function (durationMs = 1150) {
    splash.classList.remove("hidden", "fading");
    if (splashTimer) clearTimeout(splashTimer);
    splashTimer = setTimeout(dismissSplash, durationMs);
  };

  splash.addEventListener("click", dismissSplash);

  // Events
  document.getElementById("brandBtn").addEventListener("click", () => send("navigate", { input: "stryx://newtab" }));
  document.getElementById("addTabBtn").addEventListener("click", () => send("new_tab", { url: "stryx://newtab", incognito: false }));
  document.getElementById("versionPill").addEventListener("click", () => send("new_or_focus_internal", { url: "stryx://updates" }));
  document.getElementById("cmdBtn").addEventListener("click", () => send("open_command_palette"));
  document.getElementById("tabsMgrBtn").addEventListener("click", (e) => openBubble("tabs", e.currentTarget));
  document.getElementById("splitBtn").addEventListener("click", () => send("toggle_split_view"));
  document.getElementById("googleBtn").addEventListener("click", (e) => openBubble("account", e.currentTarget));
  document.getElementById("winMin").addEventListener("click", () => send("window_minimize"));
  document.getElementById("winMax").addEventListener("click", () => send("window_maximize"));
  document.getElementById("winClose").addEventListener("click", () => send("window_close"));

  backBtn.addEventListener("click", () => send("go_back"));
  fwdBtn.addEventListener("click", () => send("go_forward"));
  document.getElementById("reloadBtn").addEventListener("click", () => send("reload"));
  document.getElementById("homeBtn").addEventListener("click", () => send("navigate", { input: "stryx://newtab" }));
  document.getElementById("readerBtn").addEventListener("click", () => send("toggle_reader_mode"));
  bookmarkBtn.addEventListener("click", () => send("toggle_bookmark"));
  omniIconBtn.addEventListener("click", (e) => openBubble("siteinfo", e.currentTarget));
  shieldBtn.addEventListener("click", (e) => openBubble("shield", e.currentTarget));
  document.getElementById("bookmarksPanelBtn").addEventListener("click", (e) => openBubble("bookmarks", e.currentTarget));
  document.getElementById("historyPanelBtn").addEventListener("click", (e) => openBubble("history", e.currentTarget));
  document.getElementById("extPanelBtn").addEventListener("click", (e) => openBubble("extensions", e.currentTarget));
  document.getElementById("menuBtn").addEventListener("click", (e) => openBubble("menu", e.currentTarget));

  omniboxInput.addEventListener("focus", () => {
    omniboxFocused = true;
    setTimeout(() => omniboxInput.select(), 0);
  });
  omniboxInput.addEventListener("blur", () => {
    omniboxFocused = false;
    omniboxInput.value = state.displayUrl === "stryx://newtab" ? "" : (state.displayUrl || "");
  });
  document.getElementById("omniboxForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const val = omniboxInput.value.trim();
    if (!val) return;
    omniboxInput.blur();
    send("navigate", { input: val });
  });

  // Drag window from empty tabbar space
  const dragTargets = [document.getElementById("dragSpacer"), document.getElementById("tabbar")];
  for (const target of dragTargets) {
    target.addEventListener("mousedown", (e) => {
      if (e.target !== target || e.button !== 0) return;
      send("window_drag");
    });
    target.addEventListener("dblclick", (e) => {
      if (e.target !== target) return;
      send("window_maximize");
    });
  }

  // Frameless window edge resize handles
  document.querySelectorAll(".resize-handle").forEach((el) => {
    el.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      send("window_resize", { direction: el.dataset.dir });
    });
  });

  // Keyboard shortcuts from chrome
  document.addEventListener("keydown", (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key.toLowerCase() === "t" && !e.shiftKey) {
      e.preventDefault(); send("new_tab", { url: "stryx://newtab" });
    } else if (ctrl && e.shiftKey && e.key.toLowerCase() === "n") {
      e.preventDefault(); send("new_tab", { url: "stryx://newtab", incognito: true });
    } else if (ctrl && e.shiftKey && e.key.toLowerCase() === "t") {
      e.preventDefault(); send("reopen_closed_tab");
    } else if (ctrl && e.key.toLowerCase() === "w") {
      e.preventDefault(); send("close_active_tab");
    } else if (ctrl && e.key.toLowerCase() === "l") {
      e.preventDefault(); omniboxInput.focus(); omniboxInput.select();
    } else if (ctrl && e.key.toLowerCase() === "k") {
      e.preventDefault(); send("open_command_palette");
    } else if (ctrl && e.key.toLowerCase() === "r") {
      e.preventDefault(); send("reload");
    } else if (ctrl && e.key.toLowerCase() === "d") {
      e.preventDefault(); send("toggle_bookmark");
    } else if (ctrl && e.key.toLowerCase() === "h") {
      e.preventDefault(); send("toggle_panel", { mode: "history" });
    } else if (ctrl && e.key.toLowerCase() === "j") {
      e.preventDefault(); send("toggle_panel", { mode: "downloads" });
    } else if (ctrl && (e.key === "=" || e.key === "+")) {
      e.preventDefault(); send("zoom_in");
    } else if (ctrl && e.key === "-") {
      e.preventDefault(); send("zoom_out");
    } else if (ctrl && e.key === "0") {
      e.preventDefault(); send("zoom_reset");
    } else if (e.key === "Escape") {
      send("close_panel");
    } else if (e.key === "F12") {
      e.preventDefault(); send("toggle_devtools");
    }
  });

  send("chrome_ready");
})();
