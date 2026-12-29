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
  let lastPanelSeq = -1;
  let lastReportedH = 0;
  let historyTab = "all";
  let historySearchOpen = false;
  let historyFilter = "";
  let bmFilter = "";

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") send("close_panel");
  });

  window.__stryxPanelClosing = function () {
    lastMode = null;
    lastPanelSeq = -1;
    lastReportedH = 0;
    shell.classList.add("closing");
  };

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function menuBtn(icSvg, label, kbd, onClick, danger) {
    const b = el("button", "sp-menu-btn" + (danger ? " danger" : ""));
    const left = el("span", "left");
    const ic = el("span", "ic");
    ic.innerHTML = icSvg;
    left.appendChild(ic);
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
  const IC = {
    plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
    incog: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 12h18M6 12l2-6h8l2 6"/><circle cx="9" cy="17" r="2.5"/><circle cx="15" cy="17" r="2.5"/></svg>`,
    reopen: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`,
    star: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m12 3 2.85 5.77L21 9.67l-4.5 4.38 1.06 6.19L12 17.32l-5.56 2.92L7.5 14.05 3 9.67l6.15-.9L12 3Z"/></svg>`,
    hist: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3.5 2"/></svg>`,
    dl: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`,
    book: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 5a2 2 0 0 1 2-2h5a3 3 0 0 1 3 3v14a2.5 2.5 0 0 0-2.5-2.5H4a2 2 0 0 1-2-2V5Z"/><path d="M22 5a2 2 0 0 0-2-2h-5a3 3 0 0 0-3 3v14a2.5 2.5 0 0 1 2.5-2.5H20a2 2 0 0 0 2-2V5Z"/></svg>`,
    note: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
    ext: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9h3.2a2.2 2.2 0 1 1 3.6 0H15a2 2 0 0 1 2 2v2.2a2.2 2.2 0 1 1 0 3.6V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"/></svg>`,
    life: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="m6.5 6.5 3 3M14.5 14.5l3 3M17.5 6.5l-3 3M9.5 14.5l-3 3"/></svg>`,
    power: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3v9M6.2 6.8a8 8 0 1 0 11.6 0"/></svg>`,
    win: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/></svg>`,
    fullscr: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>`,
    trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>`,
    zoom: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/></svg>`,
    moon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>`,
    sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/></svg>`,
    split: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>`,
    print: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7"/></svg>`,
    cmd: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m7 17 5-5-5-5M13 17h4"/></svg>`,
    code: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m8 9-4 3 4 3m8-6 4 3-4 3m-2-9-4 12"/></svg>`,
    gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`,
    spark: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9L12 3Z"/></svg>`,
    sync: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`,
    lock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
    pin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5M9 10.8 7 15h10l-2-4.2V6h1V4H8v2h1v4.8Z"/></svg>`,
    mute: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="m22 9-6 6M16 9l6 6"/></svg>`,
    vol: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>`,
    copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
    close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
    back: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>`,
    fwd: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`,
    ext_open: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>`,
    imp: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`,
    bolt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M13 2 3 14h8l-1 8 10-12h-8l1-8Z"/></svg>`,
    vtabs: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M5.5 8h1.5M5.5 11.5h1.5"/></svg>`,
    bmbar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M6.5 6.5h2M10.5 6.5h2"/></svg>`,
    sidebar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg>`,
    camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="3.5"/></svg>`,
    qr: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3M14 20h6"/></svg>`,
    translate: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h9M8.5 3v2M6 5c0 4 2.5 7 6 8.5M11 5c-.5 3.5-2.8 6.8-6.5 9M14 20l4-10 4 10M15.3 17h5.4"/></svg>`,
    pip: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><rect x="12" y="12" width="7" height="5" rx="1" fill="currentColor" stroke="none"/></svg>`,
    install: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 8v5m0 0-2.5-2.5M12 13l2.5-2.5M8 21h8"/></svg>`
  };

  function faviconBadge(url) {
    const box = el("span", "sp-fav");
    if (isSearchUrl(url)) {
      box.innerHTML = SVG_SEARCH;
      return box;
    }
    const u = String(url || "");
    if (u.startsWith("stryx://settings") || u.includes("/settings")) {
      box.innerHTML = IC.gear;
      return box;
    }
    if (u.startsWith("stryx://updates") || u.includes("/updates")) {
      box.innerHTML = IC.sync;
      return box;
    }
    const dom = getDomain(url);
    if (dom && dom !== "stryx.localhost") {
      const img = document.createElement("img");
      img.src = `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(dom)}`;
      img.onerror = () => { box.innerHTML = SVG_GLOBE; };
      box.appendChild(img);
    } else {
      box.innerHTML = window.STRYX_BRAND.markSvg;
      const svg = box.querySelector("svg");
      if (svg) { svg.style.width = "13px"; svg.style.height = "13px"; }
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
      const btn = el("button", "sp-foot-btn" + (def.primary ? " primary" : ""));
      if (def.icon) {
        const ic = el("span", "");
        ic.style.display = "inline-flex";
        ic.innerHTML = def.icon;
        btn.appendChild(ic);
      }
      btn.appendChild(document.createTextNode(def.label));
      btn.addEventListener("click", def.onClick);
      footEl.appendChild(btn);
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
      return "Compte Google";
    }
    return s;
  }

  function makeAvatarNode(url, fallbackChar, cls) {
    const fb = () => el("span", "sp-gacct-fallback", (fallbackChar || "G").charAt(0).toUpperCase());
    if (!url) return fb();
    const img = document.createElement("img");
    img.className = cls || "sp-gacct-img";
    img.referrerPolicy = "no-referrer";
    img.src = url;
    img.onload = () => {
      if (img.naturalWidth < 8 || img.naturalHeight < 8) img.replaceWith(fb());
    };
    img.onerror = () => img.replaceWith(fb());
    return img;
  }

  function measureNaturalHeight(mode) {
    const isCtx = mode === "context" || mode === "tab_context" || mode === "edit_context" || mode === "chrome_context" || mode === "omnibox_suggest" || mode === "tab_preview";
    const isMenu = mode === "menu";
    const headH = (isCtx || isMenu) ? 0 : head.offsetHeight;
    const footH = footEl.classList.contains("hidden") ? 0 : footEl.offsetHeight;
    const cs = getComputedStyle(bodyEl);
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const gap = parseFloat(cs.rowGap || cs.gap) || 0;
    const kids = Array.from(bodyEl.children);
    let contentH = 0;
    let visibleCount = 0;
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      const ks = getComputedStyle(k);
      if (ks.display === "none") continue;
      const mt = parseFloat(ks.marginTop) || 0;
      const mb = parseFloat(ks.marginBottom) || 0;
      const kh = Math.ceil(k.getBoundingClientRect().height);
      contentH += kh + mt + mb + (visibleCount > 0 ? gap : 0);
      visibleCount++;
    }
    return headH + Math.ceil(padY) + contentH + footH + (isCtx ? 12 : isMenu ? 10 : 6);
  }

  function reportExactHeight(mode, forceReveal, openSeq) {
    const seq = openSeq !== undefined ? openSeq : lastPanelSeq;
    requestAnimationFrame(() => {
      if (seq >= 0 && seq !== lastPanelSeq) return;
      const isCtx = mode === "context" || mode === "tab_context" || mode === "edit_context" || mode === "chrome_context";
      const natural = measureNaturalHeight(mode);
      const maxWin = Math.max(180, (window.screen ? window.screen.availHeight - 90 : 760));
      const capped = mode === "omnibox_suggest"
        ? Math.min(Math.max(natural, 58), 350)
        : mode === "tab_preview"
          ? Math.min(Math.max(natural, 68), 244)
        : mode === "history" || mode === "bookmarks" || mode === "tabs"
          ? Math.min(Math.max(natural, 180), 470)
          : mode === "menu"
            ? Math.min(Math.max(natural, 260), Math.min(820, maxWin))
            : mode === "audio_mixer"
              ? Math.min(Math.max(natural, 420), 560)
              : mode === "notes"
                ? 360
                : mode === "qrcode"
                  ? 344
                  : isCtx
                    ? Math.min(Math.max(natural, 64), maxWin)
                    : Math.min(Math.max(natural, 60), 600);
      if (isCtx) {
        bodyEl.style.overflowY = natural > maxWin ? "auto" : "hidden";
      } else {
        bodyEl.style.overflowY = "";
      }
      const nextH = Math.ceil(capped);
      if (!forceReveal && Math.abs(nextH - lastReportedH) < 2) return;
      lastReportedH = nextH;
      send("resize_popover", { height: nextH, reveal: !!forceReveal, seq: seq >= 0 ? seq : null });
    });
    if (forceReveal) {
      setTimeout(() => {
        if (lastMode !== mode || (seq >= 0 && seq !== lastPanelSeq)) return;
        const natural = measureNaturalHeight(mode);
        const maxCap = mode === "menu" ? 820 : 620;
        const nextH = Math.ceil(Math.min(Math.max(natural, 60), maxCap));
        if (Math.abs(nextH - lastReportedH) >= 2) {
          lastReportedH = nextH;
          send("resize_popover", { height: nextH, reveal: true, seq: seq >= 0 ? seq : null });
        }
      }, 36);
    }
  }

  // Minimal deterministic QR-like SVG? NO — real standard QR encoding helper (tiny byte-mode v1-v4?)
  // Wait: let's embed a compact standards-compliant QR generator (version 1..6 byte mode) or use clean fallback.
  function renderQrSvg(url) {
    const isLight = document.documentElement.dataset.uiTheme === "light";
    const bg = isLight ? "ffffff" : "18191d";
    const fg = isLight ? "141519" : "ffffff";
    const img = document.createElement("img");
    img.src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&bgcolor=${bg}&color=${fg}&margin=8&data=${encodeURIComponent(url)}`;
    img.alt = "QR Code";
    img.style.cssText = `width:200px;height:200px;border-radius:12px;border:1px solid var(--border-strong);display:block;margin:8px auto;background:#${bg};`;
    return img;
  }

  function render() {
    if (!state) return;
    const mode = state.mode || "menu";
    const s = state.settings || {};
    window.STRYX_BRAND.applyUiTheme(s.ui_theme || "dark", state.resolvedUiTheme);
    window.STRYX_BRAND.applyAccent(s.accent_color || "#ffffff");
    if (window.STRYX_SFX) {
      window.STRYX_SFX.configure({ enabled: !!s.ui_sfx_enabled, pack: s.ui_sfx_pack || "mechanical" });
    }

    shell.classList.remove("closing");
    const isCtx = mode === "context" || mode === "tab_context" || mode === "edit_context" || mode === "chrome_context";
    const isSug = mode === "omnibox_suggest";
    const isPrev = mode === "tab_preview";
    const isMenu = mode === "menu";
    shell.classList.toggle("context-mode", isCtx);
    shell.classList.toggle("suggest-mode", isSug);
    shell.classList.toggle("preview-mode", isPrev);
    shell.classList.toggle("menu-mode", isMenu);
    head.style.display = (isCtx || isSug || isPrev || isMenu) ? "none" : "flex";
    bodyEl.classList.toggle("compact", isCtx || isSug || isPrev || isMenu);
    if (mode !== lastMode || isCtx) {
      if (!isSug) {
        shell.classList.remove("mode-enter");
        void shell.offsetWidth;
        shell.classList.add("mode-enter");
      }
      lastMode = mode;
      lastReportedH = 0;
      if (mode !== "history") { historySearchOpen = false; historyFilter = ""; }
      if (mode !== "bookmarks") bmFilter = "";
    }

    headActs.innerHTML = "";
    bodyEl.innerHTML = "";
    setFooter([]);

    if (mode === "tab_preview") {
      const p = state.previewTab || {};
      const card = el("div", "sp-tp-card");
      if (p.preview) {
        const th = el("div", "sp-tp-thumb");
        const img = document.createElement("img");
        img.src = p.preview;
        img.alt = "";
        th.appendChild(img);
        card.appendChild(th);
      } else {
        const th = el("div", "sp-tp-thumb");
        th.style.height = "84px";
        const fb = el("div", "sp-tp-fallback");
        fb.innerHTML = p.incognito ? IC.incog : window.STRYX_BRAND.markSvg;
        const domTxt = el("span", "", p.displayUrl || p.domain || "stryx://newtab");
        fb.appendChild(domTxt);
        th.appendChild(fb);
        card.appendChild(th);
      }
      const meta = el("div", "sp-tp-meta");
      meta.appendChild(el("div", "sp-tp-title", p.title || "Nouvel onglet"));
      if (p.displayUrl) meta.appendChild(el("div", "sp-tp-url", p.displayUrl));
      const badges = el("div", "sp-tp-badges");
      if (p.active) badges.appendChild(el("span", "sp-tp-badge accent", "Onglet actif"));
      if (p.isPlayingAudio) badges.appendChild(el("span", "sp-tp-badge accent", "Audio actif"));
      if (p.sleeping || p.unloaded) badges.appendChild(el("span", "sp-tp-badge", "En veille"));
      if (p.pinned) badges.appendChild(el("span", "sp-tp-badge", "Épinglé"));
      if (p.incognito) badges.appendChild(el("span", "sp-tp-badge", "Privé"));
      if (badges.children.length) meta.appendChild(badges);
      card.appendChild(meta);
      bodyEl.appendChild(card);
      reportExactHeight(mode);
      return;
    }

    if (mode === "omnibox_suggest") {
      const items = Array.isArray(state.suggestions) ? state.suggestions : [];
      if (!items.length) {
        bodyEl.appendChild(el("div", "sp-empty", "Aucune suggestion."));
      } else {
        bodyEl.style.overflowY = items.length > 6 ? "auto" : "hidden";
        items.slice(0, 6).forEach((it, idx) => {
          const row = el("button", "sp-sug-row");
          row.dataset.sugIdx = String(idx);
          const ic = el("span", "sp-sug-ic " + (it.kind || "search"));
          if ((it.kind === "history" || it.kind === "bookmark" || it.kind === "url") && /^https?:\/\//i.test(it.value || "")) {
            const dom = getDomain(it.value);
            if (dom) {
              const img = document.createElement("img");
              img.src = `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(dom)}`;
              img.referrerPolicy = "no-referrer";
              img.style.cssText = "width:14px;height:14px;border-radius:3px;display:block;";
              img.onerror = () => { ic.innerHTML = it.kind === "bookmark" ? IC.star : it.kind === "history" ? IC.hist : SVG_GLOBE; };
              ic.appendChild(img);
            } else {
              ic.innerHTML = it.kind === "bookmark" ? IC.star : it.kind === "history" ? IC.hist : SVG_GLOBE;
            }
          } else {
            ic.innerHTML = it.kind === "bookmark" ? IC.star
              : it.kind === "history" ? IC.hist
              : it.kind === "url" ? SVG_GLOBE
              : SVG_SEARCH;
          }
          const meta = el("div", "sp-sug-meta");
          meta.appendChild(el("strong", "", it.title || it.value));
          if (it.subtitle) meta.appendChild(el("small", "", it.subtitle));
          row.appendChild(ic);
          row.appendChild(meta);
          if (it.kind === "bookmark" || it.kind === "history") {
            row.appendChild(el("span", "sp-sug-tag", it.kind === "bookmark" ? "Favori" : "Historique"));
          }
          row.addEventListener("mousedown", (e) => {
            e.preventDefault(); // Keep focus out of popup so click completes cleanly!
            send("navigate", { input: it.value });
          });
          bodyEl.appendChild(row);
        });
      }
      reportExactHeight(mode);
      return;
    }

    if (mode === "menu") {
      const switchBtn = (icSvg, label, isOn, onClick) => {
        const b = el("button", "sp-menu-btn");
        const left = el("span", "left");
        const ic = el("span", "ic"); ic.innerHTML = icSvg;
        left.appendChild(ic);
        left.appendChild(el("span", "", label));
        b.appendChild(left);
        const sw = el("span", "sp-edge-switch" + (isOn ? " on" : ""));
        b.appendChild(sw);
        b.addEventListener("click", onClick);
        return b;
      };
      const metaBtn = (icSvg, label, metaText, onClick) => {
        const b = el("button", "sp-menu-btn");
        const left = el("span", "left");
        const ic = el("span", "ic"); ic.innerHTML = icSvg;
        left.appendChild(ic);
        left.appendChild(el("span", "", label));
        b.appendChild(left);
        if (metaText) b.appendChild(el("span", "sp-menu-meta", metaText));
        b.addEventListener("click", onClick);
        return b;
      };

      // Group 1 — Tabs & Windows
      bodyEl.appendChild(menuBtn(IC.plus, "Nouvel onglet", "Ctrl+T", () => send("new_tab", { url: "stryx://newtab" })));
      bodyEl.appendChild(menuBtn(IC.win, "Nouvelle fenêtre", "Ctrl+N", () => send("new_window")));
      bodyEl.appendChild(menuBtn(IC.incog, "Onglet privé", "Ctrl+Maj+N", () => send("new_tab", { url: "stryx://newtab", incognito: true })));
      bodyEl.appendChild(menuBtn(IC.reopen, "Rouvrir l'onglet fermé", "Ctrl+Maj+T", () => { send("reopen_closed_tab"); send("close_panel"); }));
      bodyEl.appendChild(el("div", "sp-sep"));

      // Inline Zoom row (Edge style)
      const zRow = el("div", "sp-zoom-row");
      const zLeft = el("div", "sp-zoom-left");
      const zIc = el("span", "ic"); zIc.innerHTML = IC.zoom;
      zLeft.appendChild(zIc);
      zLeft.appendChild(el("span", "", "Zoom"));
      zRow.appendChild(zLeft);
      const zCtrls = el("div", "sp-zoom-ctrls");
      const zOut = el("button", "sp-zoom-btn", "−");
      zOut.title = "Zoom arrière";
      zOut.addEventListener("click", () => send("zoom_out"));
      const zVal = el("button", "sp-zoom-pct", `${Math.round((state.activeZoom || 1) * 100)}%`);
      zVal.title = "Réinitialiser le zoom (Ctrl+0)";
      zVal.addEventListener("click", () => send("zoom_reset"));
      const zIn = el("button", "sp-zoom-btn", "+");
      zIn.title = "Zoom avant";
      zIn.addEventListener("click", () => send("zoom_in"));
      const zFs = el("button", "sp-zoom-fs");
      zFs.title = "Plein écran (F11)";
      zFs.innerHTML = IC.fullscr;
      zFs.addEventListener("click", () => { send("toggle_fullscreen"); send("close_panel"); });
      zCtrls.appendChild(zOut); zCtrls.appendChild(zVal); zCtrls.appendChild(zIn); zCtrls.appendChild(zFs);
      zRow.appendChild(zCtrls);
      bodyEl.appendChild(zRow);
      bodyEl.appendChild(el("div", "sp-sep"));

      // Group 2 — Core Browser Panels
      bodyEl.appendChild(menuBtn(IC.star, "Favoris", "Ctrl+Maj+O", () => send("toggle_panel", { mode: "bookmarks" })));
      bodyEl.appendChild(menuBtn(IC.hist, "Historique", "Ctrl+H", () => send("toggle_panel", { mode: "history" })));
      bodyEl.appendChild(menuBtn(IC.dl, "Téléchargements", "Ctrl+J", () => send("toggle_panel", { mode: "downloads" })));
      bodyEl.appendChild(menuBtn(IC.ext, "Extensions", "", () => send("toggle_panel", { mode: "extensions" })));
      bodyEl.appendChild(menuBtn(IC.book, "Liste de lecture", "", () => send("toggle_panel", { mode: "reading" })));
      bodyEl.appendChild(menuBtn(IC.note, "Notes rapides", "", () => send("toggle_panel", { mode: "notes" })));
      bodyEl.appendChild(el("div", "sp-sep"));

      // Group 3 — Compact Display Switches
      bodyEl.appendChild(switchBtn(IC.vtabs, "Onglets verticaux", !!s.vertical_tabs, () => send("toggle_vertical_tabs")));
      const bmOn = !!(s.bookmarks_bar_mode && s.bookmarks_bar_mode !== "never");
      bodyEl.appendChild(switchBtn(IC.bmbar, "Barre des favoris", bmOn, () => send("toggle_bookmarks_bar")));
      bodyEl.appendChild(switchBtn(IC.sidebar, "Barre latérale", !!s.sidebar_dock_enabled, () => send("toggle_sidebar_dock")));
      bodyEl.appendChild(switchBtn(IC.split, "Vue partagée", !!state.splitTabId, () => send("toggle_split_view")));
      bodyEl.appendChild(el("div", "sp-sep"));

      // Group 4 — Page Tools & Actions
      bodyEl.appendChild(menuBtn(IC.trash, "Supprimer les données", "Ctrl+Maj+Suppr", () => send("new_or_focus_internal", { url: "stryx://settings#privacy" })));
      bodyEl.appendChild(menuBtn(IC.print, "Imprimer", "Ctrl+P", () => send("print_page")));
      bodyEl.appendChild(menuBtn(IC.translate, "Traduire la page", "", () => send("trigger_translate_page")));
      bodyEl.appendChild(menuBtn(IC.camera, "Capture d'écran", "Ctrl+Maj+S", () => send("capture_screenshot")));
      bodyEl.appendChild(menuBtn(SVG_SEARCH, "Rechercher sur la page", "Ctrl+F", () => send("open_find_in_page")));
      bodyEl.appendChild(menuBtn(IC.install, "Installer comme application", "", () => send("install_current_site_as_app")));
      bodyEl.appendChild(menuBtn(IC.qr, "Partager (QR Code)", "", () => send("toggle_panel", { mode: "qrcode" })));
      bodyEl.appendChild(menuBtn(IC.code, "Outils développeur", "F12", () => send("toggle_devtools")));
      bodyEl.appendChild(el("div", "sp-sep"));

      // Group 5 — Settings, Eva Support, Updates & Quit
      bodyEl.appendChild(menuBtn(IC.gear, "Paramètres", "", () => send("new_or_focus_internal", { url: "stryx://settings" })));
      bodyEl.appendChild(menuBtn(IC.life, "Aide et support (Eva)", "", () => send("new_or_focus_internal", { url: "stryx://settings#support" })));
      bodyEl.appendChild(metaBtn(IC.sync, "Mises à jour", `v${state.version || "0.10.3"}`, () => send("new_or_focus_internal", { url: "stryx://settings#updates" })));
      bodyEl.appendChild(menuBtn(IC.power, "Fermer STRYX", "", () => send("quit_app"), true));
      reportExactHeight(mode);
      return;
    }

    if (mode === "qrcode") {
      titleEl.textContent = "Partager (QR Code)";
      const url = state.activeUrl || "https://stryx.astraltechnologie.fr/";
      const card = el("div", "sp-hero-card");
      card.style.textAlign = "center";
      card.appendChild(renderQrSvg(url));
      const uTxt = el("small", "", url);
      uTxt.style.cssText = "word-break:break-all;font-size:11px;color:var(--text-soft);";
      card.appendChild(uTxt);
      bodyEl.appendChild(card);
      setFooter([
        { label: "Copier le lien", onClick: () => { navigator.clipboard && navigator.clipboard.writeText(url); send("close_panel"); } }
      ]);
      reportExactHeight(mode);
      return;
    }

    if (mode === "extensions") {
      titleEl.textContent = "Extensions";
      const list = s.installed_extensions || [];
      if (!list.length) {
        bodyEl.appendChild(el("div", "sp-empty", "Aucune extension active dans WebView2."));
      } else {
        const activeExts = list.filter((e) => e.enabled);
        const disabledExts = list.filter((e) => !e.enabled);
        const renderExtRow = (ext) => {
          const item = el("div", "sp-item ext-row" + (ext.enabled ? "" : " disabled"));
          const ic = el("span", "sp-fav");
          if (ext.icon_data) {
            const img = document.createElement("img"); img.src = ext.icon_data; ic.appendChild(img);
          } else {
            ic.innerHTML = IC.ext;
          }
          item.appendChild(ic);
          const main = el("div", "sp-item-main");
          main.appendChild(el("strong", "", ext.name || ext.id));
          main.appendChild(el("small", "", ext.enabled ? (ext.popup_path ? "Ouvrir en popup" : "Active") : "Désactivée"));
          item.appendChild(main);
          const pinBtn = el("button", "sp-pin-btn" + (ext.pinned ? " pinned" : ""));
          pinBtn.title = ext.pinned ? "Détacher de la barre" : "Épingler dans la barre";
          pinBtn.innerHTML = IC.pin;
          pinBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            send("toggle_pin_extension", { id: ext.id });
          });
          item.appendChild(pinBtn);
          item.addEventListener("click", () => send("open_extension_popup", { id: ext.id, page: ext.popup_path || ext.options_path || "" }));
          bodyEl.appendChild(item);
        };
        activeExts.forEach(renderExtRow);
        if (disabledExts.length) {
          bodyEl.appendChild(el("div", "sp-ext-group-lbl", `Désactivées (${disabledExts.length})`));
          disabledExts.forEach(renderExtRow);
        }
      }
      setFooter([
        { label: "Gérer les extensions", onClick: () => send("new_or_focus_internal", { url: "stryx://settings#extensions" }) },
        { label: "Charger…", onClick: () => send("install_extension_folder") }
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

      // Single clean history footer link — NEVER show STRYX/Assistant badges inside History!
      setFooter([
        { label: "Ouvrir tout l'historique", onClick: () => send("new_or_focus_internal", { url: "stryx://settings#history" }) }
      ]);
      reportExactHeight(mode);
      return;
    }

    if (mode === "bookmarks" || mode === "bookmarks_overflow" || mode === "bookmark_folder") {
      const targetFolder = mode === "bookmark_folder" ? (state.folder || "") : null;
      titleEl.textContent = mode === "bookmark_folder"
        ? `📁 ${targetFolder}`
        : mode === "bookmarks_overflow"
          ? "Tous les favoris"
          : "Favoris";
      const inp = el("input", "sp-cmd-input");
      inp.placeholder = "Filtrer les favoris…";
      inp.value = bmFilter;
      inp.addEventListener("input", () => { bmFilter = inp.value; drawBm(); });
      if (mode !== "bookmark_folder") bodyEl.appendChild(inp);

      const listWrap = el("div", "sp-cmd-list");
      bodyEl.appendChild(listWrap);

      function drawBm() {
        listWrap.innerHTML = "";
        const q = bmFilter.trim().toLowerCase();
        const all = state.bookmarks || [];
        const list = all.filter((b) => {
          if (targetFolder !== null && (b.folder || "").trim() !== targetFolder) return false;
          if (!q) return true;
          return `${b.title} ${b.url} ${b.folder || ""}`.toLowerCase().includes(q);
        });
        if (!list.length) {
          listWrap.appendChild(el("div", "sp-empty", "Aucun favori ici."));
          return;
        }
        for (const b of list.slice(0, 100)) {
          const item = el("div", "sp-item");
          item.appendChild(faviconBadge(b.url));
          const main = el("div", "sp-item-main");
          main.appendChild(el("strong", "", b.title || b.url));
          main.appendChild(el("small", "", `${b.folder && targetFolder === null ? `[${b.folder}] ` : ""}${getDomain(b.url) || b.url}`));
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

    if (mode === "audio_mixer") {
      titleEl.textContent = "Mélangeur audio & EQ";
      const eq = s.audio_eq || { enabled: false, preset: "flat", balance: 0, gain: 1.0, bands: [0, 0, 0, 0, 0] };
      const bands = Array.isArray(eq.bands) && eq.bands.length === 5 ? eq.bands : [0, 0, 0, 0, 0];

      const topRow = el("div", "sp-row");
      const meta = el("div", "sp-item-main");
      const am = state.activeMedia || {};
      meta.appendChild(el("strong", "", am.active ? (am.title || "Lecture en cours") : "Égaliseur global WebView2"));
      meta.appendChild(el("small", "", am.active ? (am.artist || am.siteName || "Média actif") : "Actif sur tous les onglets audio/vidéo"));
      topRow.appendChild(meta);
      const tog = el("button", "sp-toggle-mini" + (eq.enabled ? " on" : ""));
      tog.title = eq.enabled ? "Désactiver l'égaliseur" : "Activer l'égaliseur";
      tog.addEventListener("click", () => send("set_audio_eq", { enabled: !eq.enabled }));
      topRow.appendChild(tog);
      bodyEl.appendChild(topRow);

      bodyEl.appendChild(el("div", "sp-section-label", "Préréglages"));
      const presetsWrap = el("div", "sp-eq-presets");
      for (const [id, lbl] of [
        ["flat", "Plat"], ["hiphop", "Hip-Hop"], ["bass", "Basses"], ["rock", "Rock"],
        ["electronic", "Électro"], ["vocal", "Voix"], ["night", "Nuit"], ["custom", "Perso"]
      ]) {
        const b = el("button", "sp-eq-pill" + ((eq.preset || "flat") === id ? " active" : ""), lbl);
        b.addEventListener("click", () => {
          if (id === "custom") return;
          send("set_audio_eq", { preset: id, enabled: id !== "flat" });
        });
        presetsWrap.appendChild(b);
      }
      bodyEl.appendChild(presetsWrap);

      bodyEl.appendChild(el("div", "sp-section-label", "Bandes de fréquences"));
      const bandsWrap = el("div", "sp-eq-bands");
      const labels = ["60 Hz", "230 Hz", "910 Hz", "3.6 kHz", "14 kHz"];
      labels.forEach((lbl, idx) => {
        const col = el("div", "sp-eq-band");
        const dbVal = Number(bands[idx] || 0);
        const dbEl = el("span", "sp-eq-db", `${dbVal > 0 ? "+" : ""}${dbVal.toFixed(0)}dB`);
        const vwrap = el("div", "sp-eq-vwrap");
        const sl = document.createElement("input");
        sl.type = "range";
        sl.className = "sp-eq-vslider";
        sl.min = "-12"; sl.max = "12"; sl.step = "0.5";
        sl.value = String(dbVal);
        sl.addEventListener("input", () => {
          const v = Number(sl.value);
          dbEl.textContent = `${v > 0 ? "+" : ""}${v.toFixed(0)}dB`;
        });
        sl.addEventListener("change", () => {
          const next = bands.slice();
          next[idx] = Number(sl.value);
          send("set_audio_eq", { bands: next, enabled: true });
        });
        vwrap.appendChild(sl);
        col.appendChild(dbEl);
        col.appendChild(vwrap);
        col.appendChild(el("span", "sp-eq-hz", lbl));
        bandsWrap.appendChild(col);
      });
      bodyEl.appendChild(bandsWrap);

      // Left / Right Balance
      const bal = Number(eq.balance || 0);
      const balBox = el("div", "sp-eq-hrow");
      const balTop = el("div", "sp-eq-hrow-top");
      balTop.appendChild(el("span", "", "Balance Gauche / Droite"));
      const balLbl = el("strong", "", bal < -0.05 ? `G ${Math.round(-bal * 100)}%` : bal > 0.05 ? `D ${Math.round(bal * 100)}%` : "Centre");
      balTop.appendChild(balLbl);
      const balSl = document.createElement("input");
      balSl.type = "range"; balSl.min = "-1"; balSl.max = "1"; balSl.step = "0.05"; balSl.value = String(bal);
      balSl.addEventListener("input", () => {
        const v = Number(balSl.value);
        balLbl.textContent = v < -0.05 ? `G ${Math.round(-v * 100)}%` : v > 0.05 ? `D ${Math.round(v * 100)}%` : "Centre";
      });
      balSl.addEventListener("change", () => send("set_audio_eq", { balance: Number(balSl.value), enabled: true }));
      balBox.appendChild(balTop); balBox.appendChild(balSl);
      bodyEl.appendChild(balBox);

      // Gain / Preamp boost
      const gain = Number(eq.gain ?? 1.0);
      const gBox = el("div", "sp-eq-hrow");
      const gTop = el("div", "sp-eq-hrow-top");
      gTop.appendChild(el("span", "", "Amplification / Volume"));
      const gLbl = el("strong", "", `${Math.round(gain * 100)}%`);
      gTop.appendChild(gLbl);
      const gSl = document.createElement("input");
      gSl.type = "range"; gSl.min = "0"; gSl.max = "1.5"; gSl.step = "0.05"; gSl.value = String(gain);
      gSl.addEventListener("input", () => { gLbl.textContent = `${Math.round(Number(gSl.value) * 100)}%`; });
      gSl.addEventListener("change", () => send("set_audio_eq", { gain: Number(gSl.value), enabled: true }));
      gBox.appendChild(gTop); gBox.appendChild(gSl);
      bodyEl.appendChild(gBox);

      setFooter([
        { label: "Réinitialiser", onClick: () => send("set_audio_eq", { reset: true }) }
      ]);
      reportExactHeight(mode);
      return;
    }

    if (mode === "account") {
      titleEl.textContent = "Profils & Compte";
      const refreshBtn = el("button", "sp-icon-btn");
      refreshBtn.title = "Actualiser les comptes Google";
      refreshBtn.innerHTML = IC.sync;
      refreshBtn.addEventListener("click", () => send("refresh_google_accounts"));
      headActs.appendChild(refreshBtn);

      const gAccts = Array.isArray(s.google_accounts) ? s.google_accounts : [];
      const card = el("div", "sp-account-card");
      if (gAccts.length > 0) {
        const primary = gAccts[0];
        const pName = cleanGoogleName(primary.name, primary.email);
        const hero = el("div", "sp-acct-hero");
        const ring = el("span", "sp-acct-avatar-ring");
        ring.appendChild(makeAvatarNode(primary.avatar_url, pName || primary.email || "G", "sp-gacct-img"));
        hero.appendChild(ring);
        const hm = el("div", "sp-gacct-meta");
        hm.appendChild(el("strong", "", pName));
        hm.appendChild(el("small", "", primary.email || "Session active"));
        hm.appendChild(el("span", "sp-acct-chip ok", "● Google"));
        hero.appendChild(hm);
        card.appendChild(hero);
        if (gAccts.length > 1) {
          card.appendChild(el("div", "sp-sep"));
          for (const ga of gAccts.slice(1)) {
            const gName = cleanGoogleName(ga.name, ga.email);
            const row = el("div", "sp-gacct-row");
            row.appendChild(makeAvatarNode(ga.avatar_url, gName || ga.email || "G", "sp-gacct-img"));
            const m = el("div", "sp-gacct-meta");
            m.appendChild(el("strong", "", gName));
            m.appendChild(el("small", "", ga.email || "Session secondaire"));
            row.appendChild(m);
            row.addEventListener("click", () => {
              send("navigate", { input: `https://myaccount.google.com/?authuser=${ga.auth_index || 0}` });
              send("close_panel");
            });
            card.appendChild(row);
          }
        }
        const btns = el("div", "sp-btn-row");
        const bAdd = el("button", "sp-foot-btn", "+ Ajouter");
        bAdd.addEventListener("click", () => send("add_google_account"));
        const bOut = el("button", "sp-foot-btn", "Déconnexion");
        bOut.addEventListener("click", () => send("account_signout"));
        btns.appendChild(bAdd); btns.appendChild(bOut);
        card.appendChild(btns);
      } else if (s.account_provider) {
        const pName = cleanGoogleName(s.account_name, s.account_email);
        const hero = el("div", "sp-acct-hero");
        const ring = el("span", "sp-acct-avatar-ring");
        ring.appendChild(makeAvatarNode(s.account_avatar_url, pName || s.account_email || "S", "sp-gacct-img"));
        hero.appendChild(ring);
        const hm = el("div", "sp-gacct-meta");
        hm.appendChild(el("strong", "", s.account_provider === "outlook" ? (s.account_name || s.account_email || "Outlook") : pName));
        hm.appendChild(el("small", "", s.account_email || "Session active — actualisez pour la photo"));
        hm.appendChild(el("span", "sp-acct-chip ok", `● ${s.account_provider === "outlook" ? "Outlook" : "Google"}`));
        hero.appendChild(hm);
        card.appendChild(hero);
        const btns = el("div", "sp-btn-row");
        const bAdd = el("button", "sp-foot-btn", "+ Ajouter");
        bAdd.addEventListener("click", () => send("add_google_account"));
        const bOut = el("button", "sp-foot-btn", "Déconnexion");
        bOut.addEventListener("click", () => send("account_signout"));
        btns.appendChild(bAdd); btns.appendChild(bOut);
        card.appendChild(btns);
      } else {
        const hero = el("div", "sp-acct-hero");
        const ring = el("span", "sp-acct-avatar-ring");
        const fb = el("span", "sp-gacct-fallback", "");
        fb.innerHTML = window.STRYX_BRAND.markSvg;
        const svg = fb.querySelector("svg");
        if (svg) { svg.style.width = "16px"; svg.style.height = "16px"; }
        ring.appendChild(fb);
        hero.appendChild(ring);
        const hm = el("div", "sp-gacct-meta");
        hm.appendChild(el("strong", "", "Session locale STRYX"));
        hm.appendChild(el("small", "", "Connectez Google ou Outlook pour synchroniser"));
        hero.appendChild(hm);
        card.appendChild(hero);
        const bg = el("button", "sp-btn-primary", "Continuer avec Google");
        bg.addEventListener("click", () => send("account_signin", { provider: "google" }));
        const bo = el("button", "sp-foot-btn", "Continuer avec Outlook");
        bo.addEventListener("click", () => send("account_signin", { provider: "outlook" }));
        card.appendChild(bg); card.appendChild(bo);
      }
      bodyEl.appendChild(card);

      // Multi-profile quick switcher
      const profs = Array.isArray(state.profiles) ? state.profiles : [];
      bodyEl.appendChild(el("div", "sp-section-label", "Profils STRYX"));
      for (const p of profs) {
        const isCur = p.id === (state.activeProfileId || "default");
        const row = el("div", "sp-profile-row" + (isCur ? " active" : ""));
        const dot = el("span", "sp-prof-dot", (p.name || "P").charAt(0).toUpperCase());
        dot.style.background = p.avatar_color || "#7aa2ff";
        row.appendChild(dot);
        const pm = el("div", "sp-prof-meta");
        pm.appendChild(el("strong", "", p.name));
        pm.appendChild(el("small", "", isCur ? "Fenêtre active" : "Ouvrir dans une fenêtre"));
        row.appendChild(pm);
        if (isCur) row.appendChild(el("span", "sp-sug-tag", "Actif"));
        if (!isCur) {
          row.addEventListener("click", () => send("open_profile_window", { id: p.id }));
        }
        bodyEl.appendChild(row);
      }

      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(el("div", "sp-section-label", "Services rapides"));
      const grid = el("div", "sp-google-grid");
      for (const [dom, lbl, url] of [
        ["myaccount.google.com", "Compte", "https://myaccount.google.com"],
        ["mail.google.com", "Gmail", "https://mail.google.com"],
        ["drive.google.com", "Drive", "https://drive.google.com"],
        ["youtube.com", "YouTube", "https://www.youtube.com"],
        ["outlook.live.com", "Outlook", "https://outlook.live.com"],
        ["calendar.google.com", "Agenda", "https://calendar.google.com"]
      ]) {
        const t = el("button", "sp-google-tile");
        const ic = el("span", "sp-g-ic");
        const img = document.createElement("img");
        img.src = `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(dom)}`;
        img.onerror = () => { ic.textContent = lbl.charAt(0); };
        ic.appendChild(img);
        t.appendChild(ic);
        t.appendChild(el("span", "", lbl));
        t.addEventListener("click", () => send("navigate", { input: url }));
        grid.appendChild(t);
      }
      bodyEl.appendChild(grid);
      setFooter([
        { label: "Écran profils", onClick: () => { send("close_panel"); send("open_profile_picker"); } },
        { label: "Gérer", onClick: () => send("new_or_focus_internal", { url: "stryx://settings#account" }) }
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
        [IC.plus, "Nouvel onglet", () => send("new_tab", { url: "stryx://newtab" })],
        [IC.incog, "Onglet privé", () => send("new_tab", { url: "stryx://newtab", incognito: true })],
        [IC.gear, "Paramètres STRYX", () => send("new_or_focus_internal", { url: "stryx://settings" })],
        [IC.spark, "Thèmes & Studio", () => send("new_or_focus_internal", { url: "stryx://settings#themes" })],
        [IC.ext, "Extensions", () => send("new_or_focus_internal", { url: "stryx://settings#extensions" })],
        [IC.imp, "Importer un navigateur", () => send("new_or_focus_internal", { url: "stryx://settings#account" })],
        [IC.hist, "Historique complet", () => send("new_or_focus_internal", { url: "stryx://settings#history" })],
        [s.ui_theme === "light" ? IC.moon : IC.sun, "Basculer thème clair/sombre", () => {
          send("update_settings", { patch: { ui_theme: s.ui_theme === "light" ? "dark" : "light" } });
          send("close_panel");
        }],
        [IC.split, "Vue partagée", () => send("toggle_split_view")],
        [IC.book, "Mode lecture", () => send("toggle_reader_mode")],
        [IC.bolt, "Système & Performances", () => send("new_or_focus_internal", { url: "stryx://settings#perf" })],
        [IC.sync, "Mises à jour", () => send("new_or_focus_internal", { url: "stryx://settings#updates" })]
      ];
      function draw(q) {
        listEl.innerHTML = "";
        const ql = (q || "").trim().toLowerCase();
        for (const [icSvg, lbl, fn] of cmds.filter((c) => !ql || c[1].toLowerCase().includes(ql))) {
          const b = el("button", "sp-cmd-item");
          const ic = el("span", "sp-cmd-ic"); ic.innerHTML = icSvg;
          b.appendChild(ic);
          b.appendChild(el("span", "sp-cmd-lbl", lbl));
          b.addEventListener("click", fn);
          listEl.appendChild(b);
        }
        if (ql) {
          const go = el("button", "sp-cmd-item");
          const ic = el("span", "sp-cmd-ic"); ic.innerHTML = IC.fwd;
          go.appendChild(ic);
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
      bodyEl.appendChild(menuBtn(IC.sync, "Recharger", "Ctrl+R", () => { send("switch_tab", { tabId: tid }); send("reload"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn(IC.copy, "Dupliquer", "", () => send("duplicate_tab", { tabId: tid })));
      bodyEl.appendChild(menuBtn(IC.pin, tab && tab.pinned ? "Désépingler" : "Épingler", "", () => { send("toggle_pin_tab", { tabId: tid }); send("close_panel"); }));
      bodyEl.appendChild(menuBtn(tab && tab.muted ? IC.vol : IC.mute, tab && tab.muted ? "Réactiver le son" : "Couper le son", "", () => { send("toggle_mute_tab", { tabId: tid }); send("close_panel"); }));
      bodyEl.appendChild(menuBtn(IC.split, "Vue partagée", "", () => { send("switch_tab", { tabId: tid }); send("toggle_split_view"); }));
      bodyEl.appendChild(menuBtn(IC.spark, "Nouveau groupe", "", () => { send("create_tab_group", { name: "Groupe", color: "#7aa2ff", tabId: tid }); send("close_panel"); }));
      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(menuBtn(IC.reopen, "Rouvrir fermé", "", () => { send("reopen_closed_tab"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn(IC.close, "Fermer autres", "", () => send("close_other_tabs", { tabId: tid })));
      bodyEl.appendChild(menuBtn(IC.fwd, "Fermer à droite", "", () => send("close_tabs_right", { tabId: tid })));
      bodyEl.appendChild(menuBtn(IC.close, "Fermer", "Ctrl+W", () => { send("close_tab", { tabId: tid }); send("close_panel"); }, true));
      reportExactHeight(mode);
      return;
    }

    if (mode === "edit_context") {
      const ctx = state.contextData || {};
      const sel = ctx.selectedText || "";
      if (sel) {
        bodyEl.appendChild(menuBtn(IC.copy, "Couper", "Ctrl+X", () => send("context_action", { action: "cut", value: sel, chrome: true })));
        bodyEl.appendChild(menuBtn(IC.copy, "Copier", "Ctrl+C", () => send("context_action", { action: "copy_text", value: sel, chrome: true })));
      }
      if (ctx.hasClipboard) {
        bodyEl.appendChild(menuBtn(IC.note, "Coller", "Ctrl+V", () => send("context_action", { action: "paste", chrome: true })));
        bodyEl.appendChild(menuBtn(IC.fwd, "Coller et accéder", "", () => send("context_action", { action: "paste_and_go", chrome: true })));
      }
      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(menuBtn(IC.cmd, "Tout sélectionner", "Ctrl+A", () => send("context_action", { action: "select_all", chrome: true })));
      reportExactHeight(mode);
      return;
    }

    if (mode === "chrome_context") {
      bodyEl.appendChild(menuBtn(IC.plus, "Nouvel onglet", "Ctrl+T", () => send("new_tab", { url: "stryx://newtab" })));
      bodyEl.appendChild(menuBtn(IC.incog, "Nouvel onglet privé", "Ctrl+Shift+N", () => send("new_tab", { url: "stryx://newtab", incognito: true })));
      bodyEl.appendChild(menuBtn(IC.reopen, "Rouvrir fermé", "Ctrl+Shift+T", () => { send("reopen_closed_tab"); send("close_panel"); }));
      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(menuBtn(IC.star, s.bookmarks_bar_mode && s.bookmarks_bar_mode !== "never" ? "Masquer barre favoris" : "Afficher barre favoris", "Ctrl+Shift+B", () => { send("toggle_bookmarks_bar"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn(IC.vtabs, s.vertical_tabs ? "Onglets horizontaux" : "Onglets verticaux", "Ctrl+Shift+V", () => { send("toggle_vertical_tabs"); send("close_panel"); }));
      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(menuBtn(IC.gear, "Paramètres", "", () => send("new_or_focus_internal", { url: "stryx://settings" })));
      reportExactHeight(mode);
      return;
    }

    if (mode === "context") {
      const ctx = state.contextData || {};
      const sel = (ctx.selectedText || "").trim();
      if (sel) {
        bodyEl.appendChild(menuBtn(IC.copy, "Copier", "Ctrl+C", () => send("context_action", { action: "copy_text", value: sel })));
        const shortSel = sel.length > 22 ? sel.slice(0, 21) + "…" : sel;
        bodyEl.appendChild(menuBtn(SVG_SEARCH, `Rechercher « ${shortSel} »`, "", () => send("context_action", { action: "search_selection", value: sel })));
        bodyEl.appendChild(menuBtn(IC.spark, "Traduire la page", "", () => send("trigger_translate_page")));
        bodyEl.appendChild(el("div", "sp-sep"));
      }
      if (ctx.isEditable) {
        bodyEl.appendChild(menuBtn(IC.copy, "Couper", "Ctrl+X", () => send("context_action", { action: "cut", value: sel })));
        bodyEl.appendChild(menuBtn(IC.copy, "Copier", "Ctrl+C", () => send("context_action", { action: "copy_text", value: sel })));
        if (ctx.hasClipboard) {
          bodyEl.appendChild(menuBtn(IC.note, "Coller", "Ctrl+V", () => send("context_action", { action: "paste" })));
        }
        bodyEl.appendChild(menuBtn(IC.cmd, "Tout sélectionner", "Ctrl+A", () => send("context_action", { action: "select_all" })));
        bodyEl.appendChild(el("div", "sp-sep"));
      }
      if (ctx.isNewtab) {
        bodyEl.appendChild(menuBtn(IC.spark, "Personnaliser", "", () => send("new_or_focus_internal", { url: "stryx://settings#themes" })));
        bodyEl.appendChild(menuBtn(IC.imp, "Importer un thème…", "", () => { send("import_theme_folder"); send("close_panel"); }));
        bodyEl.appendChild(menuBtn(IC.sync, "Importer un navigateur", "", () => send("new_or_focus_internal", { url: "stryx://settings#account" })));
        bodyEl.appendChild(el("div", "sp-sep"));
        bodyEl.appendChild(menuBtn(IC.plus, "Nouvel onglet", "Ctrl+T", () => send("new_tab", { url: "stryx://newtab" })));
        bodyEl.appendChild(menuBtn(IC.incog, "Onglet privé", "", () => send("new_tab", { url: "stryx://newtab", incognito: true })));
        bodyEl.appendChild(menuBtn(IC.sync, "Actualiser", "Ctrl+R", () => { send("reload"); send("close_panel"); }));
        bodyEl.appendChild(el("div", "sp-sep"));
        bodyEl.appendChild(menuBtn(IC.gear, "Paramètres", "", () => send("new_or_focus_internal", { url: "stryx://settings" })));
        bodyEl.appendChild(menuBtn(IC.code, "Inspecter", "F12", () => send("toggle_devtools")));
        reportExactHeight(mode);
        return;
      }
      if (ctx.linkUrl) {
        bodyEl.appendChild(menuBtn(IC.ext_open, "Ouvrir dans un onglet", "", () => send("new_tab", { url: ctx.linkUrl })));
        bodyEl.appendChild(menuBtn(IC.incog, "Ouvrir en privé", "", () => send("new_tab", { url: ctx.linkUrl, incognito: true })));
        bodyEl.appendChild(menuBtn(IC.copy, "Copier le lien", "", () => send("context_action", { action: "copy_text", value: ctx.linkUrl })));
        bodyEl.appendChild(el("div", "sp-sep"));
      }
      if (ctx.imageUrl) {
        bodyEl.appendChild(menuBtn(IC.ext_open, "Ouvrir l'image", "", () => send("new_tab", { url: ctx.imageUrl })));
        bodyEl.appendChild(menuBtn(IC.copy, "Copier l'adresse image", "", () => send("context_action", { action: "copy_text", value: ctx.imageUrl })));
        bodyEl.appendChild(menuBtn(SVG_SEARCH, "Rechercher avec Lens", "", () => send("context_action", { action: "lens_image", value: ctx.imageUrl })));
        bodyEl.appendChild(el("div", "sp-sep"));
      }
      bodyEl.appendChild(menuBtn(IC.back, "Précédent", "Alt+←", () => { send("go_back"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn(IC.fwd, "Suivant", "Alt+→", () => { send("go_forward"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn(IC.sync, "Recharger", "Ctrl+R", () => { send("reload"); send("close_panel"); }));
      bodyEl.appendChild(el("div", "sp-sep"));
      bodyEl.appendChild(menuBtn(IC.star, "Favoris", "Ctrl+D", () => { send("toggle_bookmark"); send("close_panel"); }));
      bodyEl.appendChild(menuBtn(IC.book, "Mode lecture", "", () => send("toggle_reader_mode")));
      bodyEl.appendChild(menuBtn(IC.spark, "Traduire la page", "", () => send("trigger_translate_page")));
      bodyEl.appendChild(menuBtn(IC.copy, "Capture PNG", "Ctrl+Shift+S", () => send("capture_screenshot")));
      bodyEl.appendChild(menuBtn(IC.lock, "Infos du site", "", () => send("toggle_panel", { mode: "siteinfo", anchorX: 160 })));
      bodyEl.appendChild(menuBtn(IC.print, "Imprimer", "Ctrl+P", () => send("print_page")));
      bodyEl.appendChild(menuBtn(IC.code, "Inspecter", "F12", () => send("toggle_devtools")));
      reportExactHeight(mode);
    }
  }

    window.__stryxSuggestSelect = function (idx) {
      bodyEl.querySelectorAll(".sp-sug-row").forEach((elRow) => {
        elRow.classList.toggle("selected", idx !== null && Number(elRow.dataset.sugIdx) === idx);
      });
    };

    window.__stryxPanelState = function (next) {
      const prevMode = lastMode;
      const nextMode = (next && next.mode) || "menu";
      const nextSeq = (next && typeof next.panelSeq === "number") ? next.panelSeq : lastPanelSeq;
      const isNewOpen = nextSeq !== lastPanelSeq;
      const isCtx = nextMode === "context" || nextMode === "tab_context" || nextMode === "edit_context" || nextMode === "chrome_context";
      if (isNewOpen) {
        lastPanelSeq = nextSeq;
        lastReportedH = 0;
      }
      state = next;
      render();
      if (isNewOpen || prevMode !== nextMode || isCtx) {
        reportExactHeight(nextMode, true, nextSeq);
      }
    };

  send("panel_ready");
})();
