(function () {
  const send = window.STRYX_BRAND.send;
  const sfx = (kind) => window.STRYX_SFX && window.STRYX_SFX.play(kind);

  document.getElementById("brandBtn").innerHTML = window.STRYX_BRAND.markSvg;
  document.getElementById("brandBtnV").innerHTML = window.STRYX_BRAND.markSvg;
  const versionMark = document.getElementById("versionMark");
  if (versionMark) versionMark.innerHTML = window.STRYX_BRAND.markSvg;
  document.getElementById("splashMark").innerHTML = window.STRYX_BRAND.markSvg;
  document.getElementById("splashWordmark").innerHTML = window.STRYX_BRAND.wordmarkSvg;

  const tabbar = document.getElementById("tabbar");
  const tabsScroll = document.getElementById("tabsScroll");
  const addTabBtn = document.getElementById("addTabBtn");
  const vrail = document.getElementById("verticalTabsRail");
  const vrailList = document.getElementById("vrailList");
  const bookmarksBar = document.getElementById("bookmarksBar");
  const bookmarksScroll = document.getElementById("bookmarksScroll");
  const sidebarDock = document.getElementById("sidebarDock");
  const dockApps = document.getElementById("dockApps");
  const dropHint = document.getElementById("dropHint");
  const dropHintIcon = document.getElementById("dropHintIcon");
  const dropHintText = document.getElementById("dropHintText");

  const omniboxInput = document.getElementById("omniboxInput");
  const omniIcon = document.getElementById("omniIcon");
  const omniIconBtn = document.getElementById("omniIconBtn");
  const installAppBtn = document.getElementById("installAppBtn");
  const audioMixerBtn = document.getElementById("audioMixerBtn");
  const translateBtn = document.getElementById("translateBtn");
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
    groups: [],
    bookmarks: [],
    webApps: [],
    activeTabId: 0,
    splitTabId: null,
    activeUrl: "",
    displayUrl: "",
    isBookmarked: false,
    blockedCount: 0,
    adblockEnabled: true,
    version: "0.10.3",
    updateAvailable: false,
    latestVersion: null,
    panelMode: null,
    accountProvider: null,
    accountEmail: null,
    accountName: null,
    accountAvatarUrl: null,
    audioEqModified: false,
    hasActiveMedia: false,
    installedExtensions: [],
    edgeFrame: true,
    accent: "#ffffff",
    lang: "fr",
    maximized: false,
    bookmarksBarVisible: false,
    bookmarksBarMode: "never",
    bookmarksBarIconsOnly: false,
    verticalTabs: false,
    verticalTabsCollapsed: false,
    verticalTabsAutoRetract: false,
    sidebarDockEnabled: false,
    sidebarDockSide: "right",
    uiSfxEnabled: false,
    uiSfxPack: "mechanical"
  };

  let omniboxFocused = false;
  let omniboxSuggestSeq = 0;
  let omniboxSuggestTimer = null;
  let omniboxBlurTimer = null;
  let omniboxSuggestItems = [];
  let omniboxSuggestIdx = -1;
  let tabHoverTimer = null;
  let tabDrag = null;
  let suppressTabClickUntil = 0;

  const iconGear = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`;
  const iconUpdate = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`;
  const iconIncognito = `<svg viewBox="0 0 24 24" fill="none" stroke="#c4b5fd" stroke-width="1.9" stroke-linecap="round"><path d="M3 12h18"/><path d="M6 12l2-6h8l2 6"/><circle cx="9" cy="17" r="2.5"/><circle cx="15" cy="17" r="2.5"/></svg>`;
  const iconFile = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/></svg>`;
  const iconClose = `<svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;
  const iconAudioOn = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>`;
  const iconAudioMute = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="m22 9-6 6M16 9l6 6"/></svg>`;
  const iconLock = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;
  const iconGlobe = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18"/></svg>`;
  const iconBrandMini = window.STRYX_BRAND.markSvg;

  function openBubble(mode, btnEl) {
    sfx("click");
    // Cancel any pending omnibox suggest trigger so toolbar buttons never flash suggestions!
    clearTimeout(omniboxSuggestTimer);
    clearTimeout(omniboxBlurTimer);
    omniboxFocused = false;
    omniboxSuggestItems = [];
    omniboxSuggestIdx = -1;
    const r = btnEl.getBoundingClientRect();
    const anchorX = mode === "siteinfo" ? Math.round(r.left) : Math.round(r.right);
    send("toggle_panel", { mode, anchorX });
  }

  const iconSearchMini = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;

  function setTabIcon(iconEl, tab) {
    if (tab.incognito) {
      iconEl.innerHTML = iconIncognito;
      return;
    }
    const uStr = tab.url || "";
    const disp = tab.displayUrl || "";
    if (disp.startsWith("stryx://settings") || uStr.includes("/settings")) {
      iconEl.innerHTML = iconGear;
      return;
    }
    if (disp.startsWith("stryx://updates") || uStr.includes("/updates")) {
      iconEl.innerHTML = iconUpdate;
      return;
    }
    if (disp.startsWith("stryx://search") || uStr.includes("/search")) {
      iconEl.innerHTML = iconSearchMini;
      return;
    }
    if (uStr.startsWith("file://")) {
      iconEl.innerHTML = iconFile;
      return;
    }
    if (uStr && /^https?:\/\//i.test(uStr) && !uStr.includes("stryx.localhost")) {
      try {
        const u = new URL(uStr);
        const fav = `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(u.hostname)}`;
        const img = document.createElement("img");
        img.src = fav;
        img.referrerPolicy = "no-referrer";
        img.alt = "";
        img.onerror = () => {
          iconEl.innerHTML = iconGlobe;
        };
        iconEl.innerHTML = "";
        iconEl.appendChild(img);
        return;
      } catch {
        iconEl.innerHTML = iconGlobe;
        return;
      }
    }
    iconEl.innerHTML = iconBrandMini;
  }

  function clearTabDragVisuals() {
    document.querySelectorAll(".tab.dragging, .tab.drag-over, .tab.drop-before, .tab.drop-after").forEach((n) => {
      n.classList.remove("dragging", "drag-over", "drop-before", "drop-after");
    });
    if (tabDrag && tabDrag.ghost) tabDrag.ghost.remove();
    dropHint.classList.add("hidden");
  }

  function createTabNode(tab) {
    const el = document.createElement("div");
    el.dataset.tabId = String(tab.id);
    el.draggable = false;

    const iconEl = document.createElement("span");
    iconEl.className = "tab-icon";
    const titleEl = document.createElement("span");
    titleEl.className = "tab-title";
    const sleepEl = document.createElement("span");
    sleepEl.className = "tab-sleep-dot";
    sleepEl.title = "En veille";
    const audioBtn = document.createElement("button");
    audioBtn.className = "tab-audio-btn";
    audioBtn.style.display = "none";
    audioBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      sfx("click");
      send("toggle_mute_tab", { tabId: Number(el.dataset.tabId) });
    });
    const closeBtn = document.createElement("button");
    closeBtn.className = "tab-close";
    closeBtn.innerHTML = iconClose;
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      sfx("tab_close");
      send("close_tab", { tabId: Number(el.dataset.tabId) });
    });

    el.appendChild(iconEl);
    el.appendChild(titleEl);
    el.appendChild(sleepEl);
    el.appendChild(audioBtn);
    el.appendChild(closeBtn);

    el.addEventListener("click", () => {
      clearTimeout(tabHoverTimer);
      send("hide_tab_preview");
      if (Date.now() < suppressTabClickUntil) return;
      sfx("switch");
      send("switch_tab", { tabId: Number(el.dataset.tabId) });
    });
    el.addEventListener("mouseenter", () => {
      if (tabDrag || el.closest("#vrailList")) return;
      clearTimeout(tabHoverTimer);
      tabHoverTimer = setTimeout(() => {
        if (tabDrag || state.panelMode && state.panelMode !== "tab_preview") return;
        const r = el.getBoundingClientRect();
        send("show_tab_preview", {
          tabId: Number(el.dataset.tabId),
          anchorX: Math.round(r.left + r.width / 2)
        });
      }, 340);
    });
    el.addEventListener("mouseleave", () => {
      clearTimeout(tabHoverTimer);
      send("hide_tab_preview");
    });
    el.addEventListener("auxclick", (e) => {
      if (e.button === 1) {
        sfx("tab_close");
        send("close_tab", { tabId: Number(el.dataset.tabId) });
      }
    });
    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      send("open_tab_context_menu", {
        tabId: Number(el.dataset.tabId),
        x: e.clientX,
        y: e.clientY
      });
    });

    // Edge-style Pointer Drag Engine: precise before/after reorder + tear-off to new window / merge into another STRYX window
    el.addEventListener("pointerdown", (e) => {
      clearTimeout(tabHoverTimer);
      send("hide_tab_preview");
      if (e.button !== 0) return;
      if (e.target.closest(".tab-close") || e.target.closest(".tab-audio-btn")) return;
      const tabId = Number(el.dataset.tabId);
      const isVertical = !!el.closest("#vrailList");
      tabDrag = {
        tabId,
        el,
        pointerId: e.pointerId,
        isVertical,
        startX: e.clientX,
        startY: e.clientY,
        active: false,
        detached: false,
        targetId: null,
        after: false,
        ghost: null
      };
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
    });
    el.addEventListener("pointermove", (e) => {
      if (!tabDrag || tabDrag.pointerId !== e.pointerId || tabDrag.el !== el) return;
      const dx = e.clientX - tabDrag.startX;
      const dy = e.clientY - tabDrag.startY;
      if (!tabDrag.active) {
        if (Math.hypot(dx, dy) < 6) return;
        tabDrag.active = true;
        el.classList.add("dragging");
        const ghost = document.createElement("div");
        ghost.className = "tab-drag-ghost";
        ghost.textContent = (el.querySelector(".tab-title")?.textContent || "Onglet").slice(0, 32);
        document.body.appendChild(ghost);
        tabDrag.ghost = ghost;
      }
      if (tabDrag.ghost) {
        tabDrag.ghost.style.left = `${e.clientX + 12}px`;
        tabDrag.ghost.style.top = `${e.clientY - 14}px`;
      }
      const stripEl = tabDrag.isVertical ? vrail : tabbar;
      const sr = stripEl.getBoundingClientRect();
      const outOfStrip = tabDrag.isVertical
        ? (e.clientX < sr.left - 34 || e.clientX > sr.right + 44 || e.clientY < sr.top - 40 || e.clientY > sr.bottom + 40)
        : (e.clientY < sr.top - 36 || e.clientY > sr.bottom + 40 || e.clientX < sr.left - 40 || e.clientX > sr.right + 40);

      document.querySelectorAll(".tab.drop-before, .tab.drop-after").forEach((n) => {
        n.classList.remove("drop-before", "drop-after");
      });
      tabDrag.targetId = null;
      tabDrag.detached = outOfStrip;

      if (outOfStrip) {
        dropHintIcon.textContent = "↗";
        dropHintText.textContent = "Relâcher pour détacher ou fusionner dans une fenêtre STRYX";
        dropHint.classList.remove("hidden");
        return;
      }
      dropHint.classList.add("hidden");

      const container = tabDrag.isVertical ? vrailList : tabsScroll;
      const siblings = Array.from(container.querySelectorAll(".tab"));
      let best = null;
      let bestDist = Infinity;
      let bestAfter = false;
      for (const s of siblings) {
        const sid = Number(s.dataset.tabId);
        if (sid === tabDrag.tabId) continue;
        const r = s.getBoundingClientRect();
        const center = tabDrag.isVertical ? (r.top + r.height / 2) : (r.left + r.width / 2);
        const cur = tabDrag.isVertical ? e.clientY : e.clientX;
        const d = Math.abs(cur - center);
        if (d < bestDist) {
          bestDist = d;
          best = s;
          bestAfter = cur >= center;
        }
      }
      if (best) {
        best.classList.add(bestAfter ? "drop-after" : "drop-before");
        tabDrag.targetId = Number(best.dataset.tabId);
        tabDrag.after = bestAfter;
      }
    });
    const finishDrag = (e, cancelled) => {
      if (!tabDrag || tabDrag.pointerId !== e.pointerId || tabDrag.el !== el) return;
      const d = tabDrag;
      try { el.releasePointerCapture(e.pointerId); } catch (_) {}
      clearTabDragVisuals();
      tabDrag = null;
      if (!d.active || cancelled) return;
      suppressTabClickUntil = Date.now() + 260;
      if (d.detached) {
        send("detach_or_merge_tab", {
          tabId: d.tabId,
          screenX: Math.round(e.screenX || 0),
          screenY: Math.round(e.screenY || 0)
        });
      } else if (d.targetId !== null && d.targetId !== d.tabId) {
        send("reorder_tab_at", {
          fromId: d.tabId,
          targetId: d.targetId,
          after: !!d.after
        });
      }
    };
    el.addEventListener("pointerup", (e) => finishDrag(e, false));
    el.addEventListener("pointercancel", (e) => finishDrag(e, true));

    el.classList.add("tab-enter");
    el.addEventListener("animationend", () => el.classList.remove("tab-enter"), { once: true });
    return el;
  }

  function updateTabNode(el, tab, densityClass) {
    const cls = ["tab"];
    if (el.classList.contains("tab-enter")) cls.push("tab-enter");
    if (tab.id === state.activeTabId) cls.push("active");
    if (state.splitTabId && tab.id === state.splitTabId) cls.push("split-secondary");
    if (tab.incognito) cls.push("incognito");
    if (tab.sleeping) cls.push("sleeping");
    if (tab.unloaded) cls.push("unloaded");
    if (tab.pinned) cls.push("pinned");
    if (!tab.pinned && densityClass) cls.push(densityClass);
    const nextClass = cls.join(" ");
    if (el.className !== nextClass) el.className = nextClass;

    const label = tab.title || (tab.incognito ? window.t("privateTab", state.lang) : window.t("newTab", state.lang));
    // Native OS tooltip removed: replaced with sleek Edge-style hover preview card!
    el.removeAttribute("title");

    if (tab.groupId && Array.isArray(state.groups)) {
      const g = state.groups.find((x) => x.id === tab.groupId);
      el.style.boxShadow = g ? `inset 0 2px 0 ${g.color}` : "";
    } else {
      el.style.boxShadow = "";
    }

    const iconKey = tab.incognito ? "incog" : (tab.url || "");
    const iconEl = el.querySelector(".tab-icon");
    if (iconEl.dataset.key !== iconKey) {
      iconEl.dataset.key = iconKey;
      setTabIcon(iconEl, tab);
    }

    const titleEl = el.querySelector(".tab-title");
    if (titleEl.textContent !== label) titleEl.textContent = label;

    const sleepEl = el.querySelector(".tab-sleep-dot");
    sleepEl.style.display = (tab.sleeping || tab.unloaded) && !tab.pinned ? "" : "none";

    const audioBtn = el.querySelector(".tab-audio-btn");
    const showAudio = !!(tab.isPlayingAudio || tab.muted);
    audioBtn.style.display = showAudio && !tab.pinned ? "" : "none";
    if (showAudio) {
      audioBtn.innerHTML = tab.muted ? iconAudioMute : iconAudioOn;
      audioBtn.title = tab.muted ? "Réactiver le son" : "Couper le son de l'onglet";
      audioBtn.classList.toggle("muted", !!tab.muted);
    }

    const closeBtn = el.querySelector(".tab-close");
    closeBtn.style.display = tab.pinned ? "none" : "";
  }

  function computeHorizontalDensity() {
    const unpinnedCount = state.tabs.filter((t) => !t.pinned).length;
    if (!unpinnedCount) return "";
    // Measure from PARENT tabbar width (NEVER tabsScroll.clientWidth, which shrinks to fit content and creates a square-tab feedback loop!)
    const pinnedW = state.tabs.filter((t) => t.pinned).length * 38;
    const actionsEl = tabbar.querySelector(".tabbar-actions");
    const actionsW = actionsEl ? actionsEl.offsetWidth : 280;
    const barW = tabbar.clientWidth || window.innerWidth || 1200;
    const avail = Math.max(220, barW - actionsW - 118 - pinnedW);
    const avg = avail / unpinnedCount;
    if (unpinnedCount >= 10 && avg < 58) return "icon-only";
    if (unpinnedCount >= 2 && avg < 216) return "compact";
    return "";
  }

  function reconcileTabContainer(container, densityClass) {
    const existing = new Map();
    for (const child of Array.from(container.children)) {
      if (child.dataset && child.dataset.tabId) {
        existing.set(Number(child.dataset.tabId), child);
      }
    }
    const seen = new Set();
    let cursor = container.firstElementChild;
    const tabsArr = state.tabs || [];
    for (let i = 0; i < tabsArr.length; i++) {
      const tab = tabsArr[i];
      seen.add(tab.id);
      let node = existing.get(tab.id);
      if (!node) node = createTabNode(tab);
      updateTabNode(node, tab, densityClass);
      const nextIsActive = i + 1 < tabsArr.length && tabsArr[i + 1].id === state.activeTabId;
      node.classList.toggle("has-active-next", nextIsActive);
      if (node !== cursor) {
        container.insertBefore(node, cursor);
      } else {
        cursor = cursor ? cursor.nextElementSibling : null;
      }
    }
    for (const [id, node] of existing.entries()) {
      if (!seen.has(id)) node.remove();
    }
  }

  function renderTabs() {
    const density = state.verticalTabs ? "" : computeHorizontalDensity();
    reconcileTabContainer(tabsScroll, density);
    if (state.verticalTabs) {
      reconcileTabContainer(vrailList, "");
    }
  }

  // Smooth wheel scrolling for overflowing horizontal tabs
  tabsScroll.addEventListener("wheel", (e) => {
    if (tabsScroll.scrollWidth <= tabsScroll.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      tabsScroll.scrollLeft += e.deltaY * 1.1;
    }
  }, { passive: false });

  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      if (!state.verticalTabs) renderTabs();
    }).observe(tabbar);
  }

  // === Edge-style Drag & Drop onto empty tab bar / + button / vertical rail ===
  const IMG_EXT_RE = /\.(png|jpe?g|webp|gif|avif|bmp)(\?|#|$)/i;
  function extractDropPayload(dt) {
    if (!dt) return null;
    if (dt.types && Array.from(dt.types).includes("application/x-stryx-tab")) {
      return null; // Internal tab reorder
    }
    const html = dt.getData ? dt.getData("text/html") : "";
    if (html) {
      const m = html.match(/<img[^>]+src=["']([^"']+)["']/i);
      if (m && m[1] && /^https?:\/\//i.test(m[1])) {
        return { kind: "image", value: m[1], icon: "⌖", label: "Rechercher cette image" };
      }
    }
    const uriList = dt.getData ? dt.getData("text/uri-list") : "";
    const firstUri = uriList.split(/\r?\n/).map((s) => s.trim()).find((s) => s && !s.startsWith("#"));
    if (firstUri) {
      if (IMG_EXT_RE.test(firstUri)) {
        return { kind: "image", value: firstUri, icon: "⌖", label: "Rechercher cette image" };
      }
      return { kind: "url", value: firstUri, icon: "+", label: "Ouvrir le lien dans un nouvel onglet" };
    }
    const txt = (dt.getData ? dt.getData("text/plain") : "").trim();
    if (txt) {
      if (/^https?:\/\/\S+$/i.test(txt)) {
        if (IMG_EXT_RE.test(txt)) {
          return { kind: "image", value: txt, icon: "⌖", label: "Rechercher cette image" };
        }
        return { kind: "url", value: txt, icon: "+", label: "Ouvrir le lien dans un nouvel onglet" };
      }
      return { kind: "text", value: txt, icon: "⌕", label: `Rechercher « ${txt.slice(0, 28)}${txt.length > 28 ? "…" : ""} »` };
    }
    // Generic dragover hint when browsers hide data until drop
    if (dt.types && dt.types.length > 0) {
      const types = Array.from(dt.types);
      if (types.includes("Files")) return { kind: "file", value: "", icon: "+", label: "Ouvrir le fichier dans un nouvel onglet" };
      if (types.includes("text/uri-list")) return { kind: "url", value: "", icon: "+", label: "Ouvrir le lien dans un nouvel onglet" };
      if (types.includes("text/plain")) return { kind: "text", value: "", icon: "⌕", label: "Rechercher ou ouvrir" };
    }
    return null;
  }

  function bindDropZone(el) {
    if (!el) return;
    let enterDepth = 0;
    el.addEventListener("dragenter", (e) => {
      if (tabDrag !== null) return;
      const hint = extractDropPayload(e.dataTransfer);
      if (!hint) return;
      enterDepth++;
      e.preventDefault();
      el.classList.add("drop-active");
      dropHintIcon.textContent = hint.icon;
      dropHintText.textContent = hint.label;
      dropHint.classList.remove("hidden");
    });
    el.addEventListener("dragover", (e) => {
      if (tabDrag !== null) return;
      const hint = extractDropPayload(e.dataTransfer);
      if (!hint) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    });
    el.addEventListener("dragleave", () => {
      enterDepth = Math.max(0, enterDepth - 1);
      if (enterDepth === 0) {
        el.classList.remove("drop-active");
        dropHint.classList.add("hidden");
      }
    });
    el.addEventListener("drop", (e) => {
      enterDepth = 0;
      el.classList.remove("drop-active");
      dropHint.classList.add("hidden");
      if (tabDrag !== null) return;
      const payload = extractDropPayload(e.dataTransfer);
      if (!payload || !payload.value) return;
      e.preventDefault();
      e.stopPropagation();
      sfx("tab_open");
      send("open_dropped_item", { kind: payload.kind, value: payload.value });
    });
  }
  bindDropZone(tabbar);
  bindDropZone(addTabBtn);
  bindDropZone(vrail);

  function renderBookmarksBar() {
    bookmarksBar.classList.toggle("hidden", !state.bookmarksBarVisible);
    bookmarksBar.classList.toggle("icons-only", !!state.bookmarksBarIconsOnly);
    const moreBtn = document.getElementById("bmBarMoreBtn");
    if (!state.bookmarksBarVisible) return;
    const list = Array.isArray(state.bookmarks) ? state.bookmarks : [];
    const sig = list.map((b) => `${b.folder || ""}|${b.url}|${b.title}`).join(";;");
    if (bookmarksScroll.dataset.sig === sig) {
      if (moreBtn) moreBtn.classList.toggle("hidden", bookmarksScroll.scrollWidth <= bookmarksScroll.clientWidth + 4);
      return;
    }
    bookmarksScroll.dataset.sig = sig;
    bookmarksScroll.innerHTML = "";
    if (!list.length) {
      const empty = document.createElement("span");
      empty.style.cssText = "font-size:11px;color:var(--text-muted);padding-left:4px;";
      empty.textContent = "Barre des favoris — utilisez l'étoile ★ dans la barre d'adresse pour ajouter un site";
      bookmarksScroll.appendChild(empty);
      if (moreBtn) moreBtn.classList.add("hidden");
      return;
    }
    const folders = [];
    const folderSet = new Set();
    const loose = [];
    for (const bm of list) {
      const f = (bm.folder || "").trim();
      if (f) {
        if (!folderSet.has(f)) { folderSet.add(f); folders.push(f); }
      } else {
        loose.push(bm);
      }
    }
    for (const fname of folders) {
      const btn = document.createElement("button");
      btn.className = "bm-pill bm-folder-pill";
      btn.title = `Dossier : ${fname}`;
      btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/></svg>`;
      const sp = document.createElement("span");
      sp.textContent = fname;
      btn.appendChild(sp);
      btn.addEventListener("click", (e) => {
        sfx("click");
        const r = e.currentTarget.getBoundingClientRect();
        send("toggle_panel", { mode: "bookmark_folder", folder: fname, anchorX: r.left });
      });
      bookmarksScroll.appendChild(btn);
    }
    for (const bm of loose) {
      const btn = document.createElement("button");
      btn.className = "bm-pill";
      // Short clean tooltip (never long multiline URL cards overlapping native popups!)
      btn.title = (bm.title || bm.url || "").slice(0, 42);
      try {
        const host = new URL(bm.url).hostname;
        const img = document.createElement("img");
        img.src = `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(host)}`;
        img.onerror = () => { img.style.display = "none"; };
        btn.appendChild(img);
      } catch (_) {}
      const sp = document.createElement("span");
      sp.textContent = bm.title || bm.url;
      btn.appendChild(sp);
      btn.addEventListener("click", () => { sfx("click"); send("navigate", { input: bm.url }); });
      btn.addEventListener("auxclick", (e) => {
        if (e.button === 1) send("new_tab", { url: bm.url });
      });
      bookmarksScroll.appendChild(btn);
    }
    requestAnimationFrame(() => {
      if (moreBtn) moreBtn.classList.toggle("hidden", bookmarksScroll.scrollWidth <= bookmarksScroll.clientWidth + 4);
    });
  }

  bookmarksScroll.addEventListener("wheel", (e) => {
    if (bookmarksScroll.scrollWidth <= bookmarksScroll.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      bookmarksScroll.scrollLeft += e.deltaY * 1.1;
    }
  }, { passive: false });

  function renderDockApps() {
    sidebarDock.classList.toggle("hidden", !state.sidebarDockEnabled);
    document.body.classList.toggle("dock-enabled", !!state.sidebarDockEnabled);
    document.body.classList.toggle("dock-left", !!state.sidebarDockEnabled && state.sidebarDockSide === "left");
    if (!state.sidebarDockEnabled) return;
    const apps = Array.isArray(state.webApps) ? state.webApps.slice(0, 8) : [];
    const sig = apps.map((a) => a.id).join(",");
    if (dockApps.dataset.sig === sig) return;
    dockApps.dataset.sig = sig;
    dockApps.innerHTML = "";
    if (apps.length) {
      const sep = document.createElement("div");
      sep.className = "dock-sep";
      dockApps.appendChild(sep);
    }
    for (const app of apps) {
      const btn = document.createElement("button");
      btn.className = "dock-btn";
      btn.title = app.name;
      if (app.icon_data) {
        const img = document.createElement("img");
        img.src = app.icon_data;
        img.alt = app.name;
        btn.appendChild(img);
      } else {
        btn.textContent = (app.name || "A").charAt(0).toUpperCase();
        btn.style.fontWeight = "700";
        btn.style.fontSize = "12px";
      }
      btn.addEventListener("click", () => { sfx("click"); send("launch_web_app", { id: app.id }); });
      dockApps.appendChild(btn);
    }
    if (apps.length) {
      const sep2 = document.createElement("div");
      sep2.className = "dock-sep";
      dockApps.appendChild(sep2);
    }
  }

  function renderChrome() {
    window.__STRYX_LANG = state.lang || "fr";
    window.STRYX_BRAND.applyUiTheme(state.uiTheme || "dark", state.resolvedUiTheme);
    window.STRYX_BRAND.applyAccent(state.accent || "#ffffff");
    if (window.STRYX_SFX) {
      window.STRYX_SFX.configure({
        enabled: !!state.uiSfxEnabled,
        pack: state.uiSfxPack || "mechanical"
      });
    }

    document.body.classList.toggle("no-frame", state.edgeFrame === false);
    document.body.classList.toggle("maximized", !!state.maximized);
    document.body.classList.toggle("mode-vertical-tabs", !!state.verticalTabs);
    document.body.classList.toggle("dock-enabled", !!state.sidebarDockEnabled);
    vrail.classList.toggle("hidden", !state.verticalTabs);
    vrail.classList.toggle("collapsed", !!state.verticalTabsCollapsed);

    // Hide duplicate buttons & redundant separator when Sidebar Dock is ON (zero clutter, single Settings gear!)
    const dockOn = !!state.sidebarDockEnabled;
    const bmTop = document.getElementById("bookmarksPanelBtn");
    const histTop = document.getElementById("historyPanelBtn");
    const vrailGear = document.getElementById("vrailSettingsBtn");
    const toolSep2 = document.getElementById("toolSep2");
    if (bmTop) bmTop.classList.toggle("hidden", dockOn);
    if (histTop) histTop.classList.toggle("hidden", dockOn);
    if (vrailGear) vrailGear.classList.toggle("hidden", dockOn);
    if (toolSep2) toolSep2.classList.toggle("hidden", dockOn);

    // Active Google photo OR clean profile monogram/icon (never leave an empty hollow ring!)
    const prof = state.activeProfile;
    const pImg = document.getElementById("profileAvatarImg");
    const pDot = document.getElementById("profileAvatarDot");
    const pSvg = document.getElementById("profileAvatarSvg");
    const showAvatarFallback = () => {
      if (pImg) { pImg.classList.add("hidden"); pImg.removeAttribute("src"); }
      if (state.accountProvider || (prof && prof.id && prof.id !== "default")) {
        const ch = (state.accountName || state.accountEmail || (prof && prof.name) || "S").charAt(0).toUpperCase();
        if (pDot) {
          pDot.classList.remove("hidden");
          pDot.textContent = ch;
          pDot.style.background = (prof && prof.avatar_color) || "#7aa2ff";
        }
        if (pSvg) pSvg.classList.add("hidden");
      } else {
        if (pDot) pDot.classList.add("hidden");
        if (pSvg) pSvg.classList.remove("hidden");
      }
    };
    const avUrl = (state.accountAvatarUrl || "").trim();
    if (avUrl && pImg) {
      pImg.referrerPolicy = "no-referrer";
      pImg.onload = () => {
        if (pImg.naturalWidth < 8 || pImg.naturalHeight < 8) showAvatarFallback();
      };
      pImg.onerror = showAvatarFallback;
      if (pImg.getAttribute("src") !== avUrl) pImg.src = avUrl;
      pImg.classList.remove("hidden");
      if (pDot) pDot.classList.add("hidden");
      if (pSvg) pSvg.classList.add("hidden");
    } else {
      showAvatarFallback();
    }

    const splitSlot = document.getElementById("splitSlot");
    if (splitSlot) splitSlot.classList.toggle("hidden", !state.splitTabId);
    omniboxInput.placeholder = window.t("searchPlaceholder", state.lang);
    renderProfilePicker();
    const uStatus = state.updateStatus || "idle";
    const uProg = Number(state.updateProgress || 0);
    versionPill.classList.toggle("has-update", !!state.updateAvailable);
    versionPill.classList.toggle("is-ready", uStatus === "ready");
    versionPill.classList.toggle("is-downloading", uStatus === "downloading");
    if (uStatus === "ready") {
      versionText.textContent = state.lang === "en" ? "Restart" : "Redémarrer";
      versionPill.title = state.latestVersion
        ? `Redémarrer pour installer STRYX v${state.latestVersion}`
        : "Redémarrer pour mettre à jour STRYX";
    } else if (uStatus === "downloading") {
      versionText.textContent = `${uProg}%`;
      versionPill.title = state.latestVersion
        ? `Téléchargement de STRYX v${state.latestVersion} (${uProg}%)`
        : "Téléchargement de la mise à jour…";
    } else {
      versionText.textContent = state.version || "0.10.3";
      versionPill.title = state.updateAvailable && state.latestVersion
        ? `${window.t("updateAvailable", state.lang)}: ${state.latestVersion}`
        : window.t("updates", state.lang);
    }

    const isWeb = /^https?:\/\//i.test(state.activeUrl || "") && !(state.activeUrl || "").includes("stryx.localhost");
    installAppBtn.classList.toggle("hidden", !isWeb);
    translateBtn.classList.toggle("hidden", !isWeb);
    if (audioMixerBtn) {
      const showEq = !!state.hasActiveMedia || !!state.audioEqModified;
      audioMixerBtn.classList.toggle("hidden", !showEq);
      audioMixerBtn.classList.toggle("eq-active", !!state.audioEqModified || state.panelMode === "audio_mixer");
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
    googleBtn.style.color = state.accountProvider ? "var(--success)" : "";
    document.getElementById("bookmarksPanelBtn").classList.toggle("active", state.panelMode === "bookmarks");
    document.getElementById("historyPanelBtn").classList.toggle("active", state.panelMode === "history");
    document.getElementById("extPanelBtn").classList.toggle("active", state.panelMode === "extensions");
    document.getElementById("menuBtn").classList.toggle("active", state.panelMode === "menu");

    document.querySelectorAll(".dock-btn[data-dock-panel]").forEach((b) => {
      b.classList.toggle("active", state.panelMode === b.dataset.dockPanel);
    });

    // Extension bar icons
    const extBar = document.getElementById("extBar");
    if (extBar) {
      const exts = (state.installedExtensions || []).slice(0, 6);
      const sig = exts.map((e) => e.id).join(",");
      if (extBar.dataset.sig !== sig) {
        extBar.dataset.sig = sig;
        extBar.innerHTML = "";
        for (const ext of exts) {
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
          b.addEventListener("click", (e) => {
            sfx("click");
            const r = e.currentTarget.getBoundingClientRect();
            send("open_extension_popup", { id: ext.id, page: ext.popup_path || ext.options_path || "", anchorX: r.right });
          });
          extBar.appendChild(b);
        }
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
    renderBookmarksBar();
    renderDockApps();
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
  let splashStarted = false;
  let splashDismissed = false;
  function dismissSplash() {
    if (splashDismissed || splash.classList.contains("fading")) return;
    if (splash.classList.contains("hidden") && !document.documentElement.classList.contains("boot-splash")) return;
    splashDismissed = true;
    if (splashTimer) clearTimeout(splashTimer);
    // Reveal chrome smoothly underneath while splash fades out
    document.documentElement.classList.remove("boot-splash");
    splash.classList.remove("hidden");
    splash.classList.add("fading");
    setTimeout(() => {
      splash.classList.add("hidden");
      splash.classList.remove("fading");
      send("splash_done");
    }, 280);
  }

  window.__stryxShowSplash = function (durationMs = 1150) {
    if (splashStarted || splashDismissed) return;
    splashStarted = true;
    splash.classList.remove("hidden", "fading");
    if (splashTimer) clearTimeout(splashTimer);
    splashTimer = setTimeout(dismissSplash, durationMs);
  };
  splash.addEventListener("click", dismissSplash);

  // If Rust marked boot intro ON, lock splash immediately on Frame 0 (zero browser flash!)
  if (window.__STRYX_BOOT_INTRO === true) {
    window.__stryxShowSplash(1150);
  }

  // Events
  document.getElementById("brandBtn").addEventListener("click", () => send("navigate", { input: "stryx://newtab" }));
  document.getElementById("brandBtnV").addEventListener("click", () => send("navigate", { input: "stryx://newtab" }));
  document.getElementById("vrailCollapseBtn").addEventListener("click", () => { sfx("click"); send("toggle_vertical_tabs_collapse"); });
  document.getElementById("vrailAddBtn").addEventListener("click", () => { sfx("tab_open"); send("new_tab", { url: "stryx://newtab" }); });
  document.getElementById("vrailCmdBtn").addEventListener("click", () => { sfx("click"); send("open_command_palette"); });
  document.getElementById("vrailSplitBtn").addEventListener("click", () => { sfx("click"); send("toggle_split_view"); });
  document.getElementById("vrailSettingsBtn").addEventListener("click", () => { sfx("click"); send("new_or_focus_internal", { url: "stryx://settings" }); });

    const bmBarAddBtn = document.getElementById("bmBarAddBtn");
    if (bmBarAddBtn) bmBarAddBtn.addEventListener("click", () => { sfx("click"); send("toggle_bookmark"); });
    const bmBarMoreBtn = document.getElementById("bmBarMoreBtn");
    if (bmBarMoreBtn) bmBarMoreBtn.addEventListener("click", (e) => openBubble("bookmarks_overflow", e.currentTarget));
    const bmBarManageBtn = document.getElementById("bmBarManageBtn");
    if (bmBarManageBtn) bmBarManageBtn.addEventListener("click", () => { sfx("click"); send("new_or_focus_internal", { url: "stryx://settings#bookmarks" }); });

  // Vertical Tabs Auto-Retract on hover / leave
  let vrailLeaveTimer = null;
  vrail.addEventListener("mouseenter", () => {
    clearTimeout(vrailLeaveTimer);
    if (state.verticalTabs && state.verticalTabsAutoRetract) {
      send("vrail_hover", { hovered: true });
    }
  });
  vrail.addEventListener("mouseleave", () => {
    clearTimeout(vrailLeaveTimer);
    if (state.verticalTabs && state.verticalTabsAutoRetract) {
      vrailLeaveTimer = setTimeout(() => send("vrail_hover", { hovered: false }), 160);
    }
  });

  document.querySelectorAll(".dock-btn[data-dock-panel]").forEach((btn) => {
    btn.addEventListener("click", (e) => openBubble(btn.dataset.dockPanel, e.currentTarget));
  });
  document.getElementById("dockTranslateBtn").addEventListener("click", () => { sfx("click"); send("trigger_translate_page"); });
  document.getElementById("dockShotBtn").addEventListener("click", () => { sfx("click"); send("capture_screenshot"); });
  document.getElementById("dockSettingsBtn").addEventListener("click", () => { sfx("click"); send("new_or_focus_internal", { url: "stryx://settings" }); });

  addTabBtn.addEventListener("click", () => { sfx("tab_open"); send("new_tab", { url: "stryx://newtab", incognito: false }); });
  versionPill.addEventListener("click", () => {
    sfx("click");
    if (state.updateStatus === "ready") {
      send("restart_to_update");
    } else {
      send("new_or_focus_internal", { url: "stryx://updates" });
    }
  });
  document.getElementById("cmdBtn").addEventListener("click", () => { sfx("click"); send("open_command_palette"); });
  document.getElementById("tabsMgrBtn").addEventListener("click", (e) => openBubble("tabs", e.currentTarget));
  splitBtn.addEventListener("click", () => { sfx("click"); send("toggle_split_view"); });
  document.getElementById("googleBtn").addEventListener("click", (e) => openBubble("account", e.currentTarget));

  ["winMin", "winMinV"].forEach((id) => document.getElementById(id).addEventListener("click", () => send("window_minimize")));
  ["winMax", "winMaxV"].forEach((id) => document.getElementById(id).addEventListener("click", () => send("window_maximize")));
  ["winClose", "winCloseV"].forEach((id) => document.getElementById(id).addEventListener("click", () => send("window_close")));

  backBtn.addEventListener("click", () => { sfx("click"); send("go_back"); });
  fwdBtn.addEventListener("click", () => { sfx("click"); send("go_forward"); });
  document.getElementById("reloadBtn").addEventListener("click", () => { sfx("click"); send("reload"); });
  document.getElementById("homeBtn").addEventListener("click", () => { sfx("click"); send("navigate", { input: "stryx://newtab" }); });
  installAppBtn.addEventListener("click", () => { sfx("click"); send("install_current_site_as_app"); });
  if (audioMixerBtn) audioMixerBtn.addEventListener("click", (e) => openBubble("audio_mixer", e.currentTarget));
  translateBtn.addEventListener("click", () => { sfx("click"); send("trigger_translate_page"); });
  document.getElementById("readerBtn").addEventListener("click", () => { sfx("click"); send("toggle_reader_mode"); });
  bookmarkBtn.addEventListener("click", () => { sfx("click"); send("toggle_bookmark"); });
  omniIconBtn.addEventListener("click", (e) => openBubble("siteinfo", e.currentTarget));
  shieldBtn.addEventListener("click", (e) => openBubble("shield", e.currentTarget));
  document.getElementById("bookmarksPanelBtn").addEventListener("click", (e) => openBubble("bookmarks", e.currentTarget));
  document.getElementById("historyPanelBtn").addEventListener("click", (e) => openBubble("history", e.currentTarget));
  document.getElementById("extPanelBtn").addEventListener("click", (e) => openBubble("extensions", e.currentTarget));
  document.getElementById("menuBtn").addEventListener("click", (e) => openBubble("menu", e.currentTarget));

  function requestOmniboxSuggestions(delayMs) {
    clearTimeout(omniboxSuggestTimer);
    omniboxSuggestTimer = setTimeout(() => {
      if (!omniboxFocused) return;
      omniboxSuggestSeq += 1;
      const omni = document.getElementById("omniboxForm");
      const r = omni.getBoundingClientRect();
      send("query_suggestions", {
        source: "omnibox",
        query: omniboxInput.value,
        seq: omniboxSuggestSeq,
        rect: { x: Math.round(r.left), y: Math.round(r.bottom), w: Math.round(r.width) }
      });
    }, delayMs);
  }

  window.__stryxOmniboxSuggestions = function (payload) {
    if (!payload || payload.seq < omniboxSuggestSeq) return;
    omniboxSuggestItems = Array.isArray(payload.items) ? payload.items : [];
    omniboxSuggestIdx = -1;
  };

  omniboxInput.addEventListener("focus", () => {
    clearTimeout(omniboxBlurTimer);
    omniboxFocused = true;
    setTimeout(() => omniboxInput.select(), 0);
    requestOmniboxSuggestions(40);
  });
  omniboxInput.addEventListener("input", () => {
    omniboxSuggestIdx = -1;
    requestOmniboxSuggestions(75);
  });
  omniboxInput.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && omniboxSuggestItems.length) {
      e.preventDefault();
      const picked = omniboxSuggestItems[omniboxSuggestIdx >= 0 ? omniboxSuggestIdx : 0];
      if (picked && picked.value) omniboxInput.value = picked.value;
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!omniboxSuggestItems.length) return;
      e.preventDefault();
      const delta = e.key === "ArrowDown" ? 1 : -1;
      if (omniboxSuggestIdx < 0) {
        omniboxSuggestIdx = delta > 0 ? 0 : omniboxSuggestItems.length - 1;
      } else {
        omniboxSuggestIdx = (omniboxSuggestIdx + delta + omniboxSuggestItems.length) % omniboxSuggestItems.length;
      }
      const picked = omniboxSuggestItems[omniboxSuggestIdx];
      if (picked && picked.value) omniboxInput.value = picked.value;
      send("suggest_select", { index: omniboxSuggestIdx });
    } else if (e.key === "Escape") {
      clearTimeout(omniboxSuggestTimer);
      omniboxSuggestItems = [];
      omniboxSuggestIdx = -1;
      send("close_omnibox_suggest");
    }
  });
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".omnibox") && !e.target.closest("#omniboxInput")) {
      clearTimeout(omniboxSuggestTimer);
      omniboxSuggestItems = [];
      omniboxSuggestIdx = -1;
      send("close_omnibox_suggest");
    }
  }, true);
  window.addEventListener("blur", () => {
    clearTimeout(omniboxSuggestTimer);
    omniboxFocused = false;
    setTimeout(() => {
      if (!omniboxFocused) {
        omniboxSuggestItems = [];
        omniboxSuggestIdx = -1;
        send("close_omnibox_suggest");
      }
    }, 110);
  });

  omniboxInput.addEventListener("blur", () => {
    omniboxFocused = false;
    clearTimeout(omniboxSuggestTimer);
    omniboxBlurTimer = setTimeout(() => {
      omniboxSuggestItems = [];
      omniboxSuggestIdx = -1;
      send("close_omnibox_suggest");
      if (!omniboxFocused) {
        omniboxInput.value = state.displayUrl === "stryx://newtab" ? "" : (state.displayUrl || "");
      }
    }, 120);
  });
  document.getElementById("omniboxForm").addEventListener("submit", (e) => {
    e.preventDefault();
    clearTimeout(omniboxSuggestTimer);
    clearTimeout(omniboxBlurTimer);
    const chosen = (omniboxSuggestIdx >= 0 && omniboxSuggestItems[omniboxSuggestIdx])
      ? omniboxSuggestItems[omniboxSuggestIdx].value
      : omniboxInput.value.trim();
    if (!chosen) return;
    sfx("click");
    omniboxSuggestItems = [];
    omniboxSuggestIdx = -1;
    send("close_omnibox_suggest");
    omniboxInput.blur();
    send("navigate", { input: chosen });
  });

  // Drag window from empty tabbar/toolbar space
  const dragTargets = [document.getElementById("dragSpacer"), tabbar, document.getElementById("toolbar")];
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
    const k = (e.key || "").toLowerCase();
    if (ctrl && k === "t" && !e.shiftKey) {
      e.preventDefault(); sfx("tab_open"); send("new_tab", { url: "stryx://newtab" });
    } else if (ctrl && !e.shiftKey && k === "n") {
      e.preventDefault(); send("new_window");
    } else if (ctrl && e.shiftKey && k === "n") {
      e.preventDefault(); sfx("tab_open"); send("new_tab", { url: "stryx://newtab", incognito: true });
    } else if (ctrl && e.shiftKey && k === "t") {
      e.preventDefault(); send("reopen_closed_tab");
    } else if (ctrl && e.shiftKey && k === "b") {
      e.preventDefault(); send("toggle_bookmarks_bar");
    } else if (ctrl && e.shiftKey && k === "v") {
      e.preventDefault(); send("toggle_vertical_tabs");
    } else if (ctrl && e.shiftKey && k === "s") {
      e.preventDefault(); send("capture_screenshot");
    } else if (ctrl && e.shiftKey && k === "c") {
      e.preventDefault();
      if (state.displayUrl && navigator.clipboard) {
        navigator.clipboard.writeText(state.displayUrl).catch(() => {});
      }
    } else if (ctrl && e.shiftKey && (k === "delete" || k === "backspace")) {
      e.preventDefault(); send("new_or_focus_internal", { url: "stryx://settings#privacy" });
    } else if (ctrl && !e.shiftKey && k === "f") {
      e.preventDefault(); send("open_find_in_page");
    } else if (ctrl && k === "w") {
      e.preventDefault(); sfx("tab_close"); send("close_active_tab");
    } else if (ctrl && k === "l") {
      e.preventDefault(); omniboxInput.focus(); omniboxInput.select();
    } else if (ctrl && k === "k") {
      e.preventDefault(); send("open_command_palette");
    } else if (ctrl && k === "r") {
      e.preventDefault(); send("reload");
    } else if (ctrl && k === "d") {
      e.preventDefault(); send("toggle_bookmark");
    } else if (ctrl && k === "h") {
      e.preventDefault(); send("toggle_panel", { mode: "history" });
    } else if (ctrl && k === "j") {
      e.preventDefault(); send("toggle_panel", { mode: "downloads" });
    } else if (ctrl && (e.key === "=" || e.key === "+")) {
      e.preventDefault(); send("zoom_in");
    } else if (ctrl && e.key === "-") {
      e.preventDefault(); send("zoom_out");
    } else if (ctrl && e.key === "0") {
      e.preventDefault(); send("zoom_reset");
    } else if (e.key === "F11") {
      e.preventDefault(); send("toggle_fullscreen");
    } else if (e.key === "Escape") {
      if (state.showProfilePicker) send("dismiss_profile_picker");
      else send("close_panel");
    } else if (e.key === "F12") {
      e.preventDefault(); send("toggle_devtools");
    }
  });

  // Native-free custom right-click menus across ALL of STRYX chrome & omnibox!
  window.__stryxOmniEdit = function (action, text) {
    omniboxInput.focus();
    const s = omniboxInput.selectionStart ?? 0;
    const e = omniboxInput.selectionEnd ?? 0;
    if (action === "select_all") {
      omniboxInput.select();
    } else if (action === "copy") {
      const sel = omniboxInput.value.slice(s, e) || omniboxInput.value;
      if (navigator.clipboard && sel) navigator.clipboard.writeText(sel).catch(() => {});
    } else if (action === "cut") {
      if (e > s) {
        const next = omniboxInput.value.slice(0, s) + omniboxInput.value.slice(e);
        omniboxInput.value = next;
        omniboxInput.setSelectionRange(s, s);
      }
    } else if (action === "paste" && typeof text === "string") {
      omniboxInput.setRangeText(text, s, e, "end");
    }
  };

  document.addEventListener("contextmenu", (e) => {
    if (e.target.closest(".tab")) return; // Tabs already open tab_context
    e.preventDefault();
    const omni = e.target.closest("#omniboxInput");
    if (omni) {
      const s = omni.selectionStart ?? 0;
      const en = omni.selectionEnd ?? 0;
      const selectedText = en > s ? omni.value.slice(s, en) : "";
      send("open_chrome_context_menu", {
        kind: "edit",
        x: e.clientX,
        y: e.clientY,
        selectedText
      });
      return;
    }
    send("open_chrome_context_menu", {
      kind: "chrome",
      x: e.clientX,
      y: e.clientY
    });
  });

  // ── Startup Profile Picker Overlay ("Qui utilise STRYX ?") ──
  const ppOverlay = document.getElementById("profilePickerOverlay");
  const ppGrid = document.getElementById("ppGrid");
  const ppCreateBox = document.getElementById("ppCreateBox");
  const ppNewName = document.getElementById("ppNewName");
  const ppNewColors = document.getElementById("ppNewColors");
  const ppShowCheck = document.getElementById("ppShowOnStartup");
  const PP_COLORS = ["#7aa2ff", "#c084fc", "#f472b6", "#34d399", "#fbbf24", "#fb7185", "#38bdf8", "#a3e635"];
  let ppChosenColor = PP_COLORS[0];

  if (ppOverlay) {
    const ppLogo = document.getElementById("ppLogo");
    const ppWm = document.getElementById("ppWordmark");
    if (ppLogo) ppLogo.innerHTML = window.STRYX_BRAND.markSvg;
    if (ppWm) ppWm.innerHTML = window.STRYX_BRAND.wordmarkSvg;
    if (ppShowCheck) {
      ppShowCheck.addEventListener("change", () => {
        send("set_profile_picker_startup", { enabled: !!ppShowCheck.checked });
      });
    }
    const gBtn = document.getElementById("ppGuestBtn");
    if (gBtn) gBtn.addEventListener("click", () => {
      send("dismiss_profile_picker");
      send("new_tab", { url: "stryx://newtab", incognito: true });
    });
    const cBtn = document.getElementById("ppContinueBtn");
    if (cBtn) cBtn.addEventListener("click", () => send("dismiss_profile_picker"));
    const cancelBtn = document.getElementById("ppCreateCancel");
    if (cancelBtn) cancelBtn.addEventListener("click", () => ppCreateBox.classList.add("hidden"));
    const confirmBtn = document.getElementById("ppCreateConfirm");
    if (confirmBtn) confirmBtn.addEventListener("click", () => {
      const name = (ppNewName.value || "").trim();
      if (!name) { ppNewName.focus(); return; }
      send("create_profile", { name, color: ppChosenColor, icon: "user", openNow: true });
      ppNewName.value = "";
      ppCreateBox.classList.add("hidden");
    });
    if (ppNewName) {
      ppNewName.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && confirmBtn) confirmBtn.click();
      });
    }
  }

  function renderProfilePicker() {
    if (!ppOverlay || !ppGrid) return;
    const show = !!state.showProfilePicker;
    ppOverlay.classList.toggle("hidden", !show);
    if (!show) return;
    if (ppShowCheck) ppShowCheck.checked = state.showPickerOnStartup !== false;
    if (ppNewColors) {
      ppNewColors.innerHTML = "";
      for (const hex of PP_COLORS) {
        const d = document.createElement("button");
        d.type = "button";
        d.className = "pp-color-dot" + (ppChosenColor === hex ? " active" : "");
        d.style.background = hex;
        d.addEventListener("click", () => { ppChosenColor = hex; renderProfilePicker(); });
        ppNewColors.appendChild(d);
      }
    }
    const list = Array.isArray(state.profiles) ? state.profiles : [];
    const curId = (state.activeProfile && state.activeProfile.id) || "default";
    ppGrid.innerHTML = "";
    for (const p of list) {
      const card = document.createElement("div");
      card.className = "pp-card" + (p.id === curId ? " active" : "");
      if (p.id === curId) {
        const b = document.createElement("span");
        b.className = "pp-badge";
        b.textContent = "Actif";
        card.appendChild(b);
      }
      if (p.id !== "default") {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "pp-del";
        del.title = "Supprimer ce profil";
        del.textContent = "×";
        del.addEventListener("click", (ev) => {
          ev.stopPropagation();
          if (confirm(`Supprimer le profil « ${p.name} » et toutes ses données ?`)) {
            send("delete_profile", { id: p.id });
          }
        });
        card.appendChild(del);
      }
      const av = document.createElement("div");
      av.className = "pp-avatar";
      av.style.background = p.avatar_color || "#7aa2ff";
      const avSrc = p.avatar_url || (p.id === curId ? state.accountAvatarUrl : "") || "";
      if (avSrc) {
        const img = document.createElement("img");
        img.referrerPolicy = "no-referrer";
        img.src = avSrc;
        img.onload = () => { if (img.naturalWidth < 8) { img.remove(); av.textContent = (p.name || "P").charAt(0).toUpperCase(); } };
        img.onerror = () => { img.remove(); av.textContent = (p.name || "P").charAt(0).toUpperCase(); };
        av.appendChild(img);
      } else {
        av.textContent = (p.name || "P").charAt(0).toUpperCase();
      }
      card.appendChild(av);
      const nm = document.createElement("div");
      nm.className = "pp-name";
      nm.textContent = p.name || "Profil";
      card.appendChild(nm);
      const em = document.createElement("div");
      em.className = "pp-email";
      em.textContent = p.email || (p.id === curId && state.accountEmail) || (p.id === "default" ? "Session locale" : "Profil isolé");
      card.appendChild(em);
      card.addEventListener("click", () => {
        send("select_startup_profile", { id: p.id, keepCurrent: p.id !== curId });
      });
      ppGrid.appendChild(card);
    }
    const addCard = document.createElement("div");
    addCard.className = "pp-card";
    addCard.innerHTML = `<div class="pp-avatar add">+</div><div class="pp-name">Ajouter</div><div class="pp-email">Nouveau profil</div>`;
    addCard.addEventListener("click", () => {
      if (ppCreateBox) {
        ppCreateBox.classList.remove("hidden");
        if (ppNewName) ppNewName.focus();
      }
    });
    ppGrid.appendChild(addCard);
  }

  send("chrome_ready");
})();
