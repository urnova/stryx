(function () {
  let currentCfg = window.__STRYX_CFG || {
    stryxGoogleStyle: true,
    universalDarkMode: false,
    darkModeWhitelist: [],
    accent: "#ffffff"
  };

  function send(type, payload) {
    try {
      if (window.ipc && typeof window.ipc.postMessage === "function") {
        window.ipc.postMessage(JSON.stringify(Object.assign({ type }, payload || {})));
      }
    } catch (_) {}
  }

  // Forward browser keyboard shortcuts to native Rust shell once
  if (!window.__STRYX_KEYS_BOUND) {
    window.__STRYX_KEYS_BOUND = true;
    document.addEventListener("keydown", function (e) {
      const ctrl = e.ctrlKey || e.metaKey;
      const k = (e.key || "").toLowerCase();
      if (ctrl && !e.shiftKey && k === "t") { e.preventDefault(); send("new_tab", { url: "stryx://newtab" }); }
      else if (ctrl && e.shiftKey && k === "n") { e.preventDefault(); send("new_tab", { url: "stryx://newtab", incognito: true }); }
      else if (ctrl && e.shiftKey && k === "t") { e.preventDefault(); send("reopen_closed_tab"); }
      else if (ctrl && !e.shiftKey && k === "w") { e.preventDefault(); send("close_active_tab"); }
      else if (ctrl && !e.shiftKey && k === "l") { e.preventDefault(); send("focus_omnibox"); }
      else if (ctrl && !e.shiftKey && k === "k") { e.preventDefault(); send("open_command_palette"); }
      else if (ctrl && !e.shiftKey && k === "r") { e.preventDefault(); send("reload"); }
      else if (ctrl && !e.shiftKey && k === "d") { e.preventDefault(); send("toggle_bookmark"); }
      else if (ctrl && !e.shiftKey && k === "h") { e.preventDefault(); send("toggle_panel", { mode: "history" }); }
      else if (ctrl && !e.shiftKey && k === "j") { e.preventDefault(); send("toggle_panel", { mode: "downloads" }); }
      else if (ctrl && !e.shiftKey && k === "p") { e.preventDefault(); send("print_page"); }
      else if (ctrl && k === "tab") { e.preventDefault(); send("cycle_tab", { reverse: !!e.shiftKey }); }
      else if (e.key === "Escape") { send("close_panel"); }
      else if (e.key === "F12") { e.preventDefault(); send("toggle_devtools"); }
      else if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); send("go_back"); }
      else if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); send("go_forward"); }
    }, true);
  }

  const host = (location.hostname || "").toLowerCase();
  if (!host || host === "stryx.localhost") return;

  const isGoogle = /(^|\.)google\.[a-z.]+$/.test(host)
    && !/^(mail|docs|drive|accounts|calendar|maps|meet|photos|play|studio|cloud|console)\./.test(host);
  const isDDG = /(^|\.)duckduckgo\.com$/.test(host);
  const isBrave = /^search\.brave\.com$/.test(host);
  const isBing = /(^|\.)bing\.com$/.test(host);
  const isEcosia = /(^|\.)ecosia\.org$/.test(host);
  const isStartpage = /(^|\.)startpage\.com$/.test(host);
  const isSearchEngine = isGoogle || isDDG || isBrave || isBing || isEcosia || isStartpage;

  function isDarkWhitelisted() {
    const list = currentCfg.darkModeWhitelist || [];
    return list.some((d) => {
      const dl = String(d || "").toLowerCase();
      return dl && (host === dl || host.endsWith("." + dl));
    });
  }

  function safeMountStyle(id, css) {
    const parent = document.head || document.documentElement;
    if (!parent) {
      requestAnimationFrame(() => safeMountStyle(id, css));
      return;
    }
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement("style");
      el.id = id;
    }
    el.textContent = css;
    // Always move to end so it wins cascade over late-loaded site stylesheets
    parent.appendChild(el);
  }

  function removeStyle(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
  }

  // Parse computed rgb()/rgba() to perceptual luminance [0..1]
  function bgLuminance(el) {
    if (!el) return null;
    try {
      const cs = getComputedStyle(el);
      const m = (cs.backgroundColor || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return null;
      const a = m[4] !== undefined ? parseFloat(m[4]) : 1;
      if (a < 0.15) return null;
      const r = parseInt(m[1], 10) / 255;
      const g = parseInt(m[2], 10) / 255;
      const b = parseInt(m[3], 10) / 255;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    } catch (_) {
      return null;
    }
  }

  function pageLooksAlreadyDark() {
    const bodyLum = bgLuminance(document.body);
    if (bodyLum !== null) return bodyLum < 0.38;
    const htmlLum = bgLuminance(document.documentElement);
    if (htmlLum !== null) return htmlLum < 0.38;
    // Check prominent wrappers
    const mainEl = document.querySelector("main, #app, #root, #__next, ytd-app");
    const mainLum = bgLuminance(mainEl);
    if (mainLum !== null) return mainLum < 0.38;
    // Respect native dark meta tags
    const metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaScheme && /dark/i.test(metaScheme.content || "")) {
      // Only trust "dark" alone, not "light dark" (which might still render light)
      if (!/light/i.test(metaScheme.content || "")) return true;
    }
    return false;
  }

  // 100% Trusted Types safe SVG DOM builder (zero innerHTML!)
  const SVG_NS = "http://www.w3.org/2000/svg";
  function makeSvg(viewBox, w, h, paths) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.setAttribute("fill", "none");
    svg.style.display = "block";
    svg.style.flexShrink = "0";
    for (const p of paths) {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", p.d);
      path.setAttribute("fill", "currentColor");
      svg.appendChild(path);
    }
    return svg;
  }

  const MARK_PATHS = [
    { d: "M11 11L56 11L50.6 21.5L23.4 21.5L20.6 28.5L5.2 28.5Z" },
    { d: "M26 26.5L41.5 26.5L38 37.5L22.5 37.5Z" },
    { d: "M53 53L8 53L13.4 42.5L40.6 42.5L43.4 35.5L58.8 35.5Z" }
  ];
  const WORD_PATHS = [
    { d: "M12 6H64L59 16H19C15.5 16 14 17.6 14 19.8C14 22 15.6 23.2 19.5 23.2H47C56.5 23.2 62 28.4 62 36.8C62 45.2 55.6 50 45.2 50H2L7 40H44.5C48.8 40 50.8 38.6 50.8 36.4C50.8 34.1 48.8 32.8 44.5 32.8H18.5C8.5 32.8 3 27.6 3 19.6C3 11.4 8.5 6 12 6Z" },
    { d: "M74 6H140L135 16H112.5V50H100.5V16H69L74 6Z" },
    { d: "M150 6H197C207.8 6 214.5 12 214.5 21.2C214.5 28.4 210 33.4 202.8 35.4L215.5 50H200.5L189.2 36.2H162V50H150V6ZM162 15.8V26.8H194.2C199.4 26.8 202.4 24.7 202.4 21.2C202.4 17.8 199.4 15.8 194.2 15.8H162Z" },
    { d: "M222 6H236L255.5 27.8L275 6H289L261.5 35.8V50H249.5V35.8L222 6Z" },
    { d: "M298 6H313.5L331.5 22.8L349.5 6H365L340 28L366.5 50H350.5L331.5 33.2L312.5 50H296.5L323 28L298 6Z" }
  ];

  function buildStryxLogoNode(large) {
    const wrap = document.createElement(large ? "div" : "span");
    wrap.className = large ? "stryx-hero-brand" : "stryx-inline-brand";
    wrap.setAttribute("data-stryx-logo", "1");
    if (large) {
      wrap.style.cssText = "display:flex;flex-direction:column;align-items:center;gap:14px;color:#fff;margin:0 auto 22px;padding:10px 0;user-select:none;";
      wrap.appendChild(makeSvg("0 0 64 64", 54, 54, MARK_PATHS));
      wrap.appendChild(makeSvg("0 0 380 56", 240, 36, WORD_PATHS));
    } else {
      wrap.style.cssText = "display:inline-flex;align-items:center;gap:7px;color:#fff;vertical-align:middle;text-decoration:none;padding:2px 4px;white-space:nowrap;overflow:visible;";
      wrap.appendChild(makeSvg("0 0 64 64", 19, 19, MARK_PATHS));
      wrap.appendChild(makeSvg("0 0 380 56", 78, 12, WORD_PATHS));
    }
    return wrap;
  }

  function replaceElementWithLogo(el, large) {
    if (!el || el.dataset.stryxSwapped === "1") return;
    el.dataset.stryxSwapped = "1";
    while (el.firstChild) el.removeChild(el.firstChild);
    el.appendChild(buildStryxLogoNode(large));
    el.style.setProperty("display", large ? "flex" : "inline-flex", "important");
    el.style.setProperty("align-items", "center", "important");
    el.style.setProperty("justify-content", large ? "center" : "flex-start", "important");
    el.style.setProperty("overflow", "visible", "important");
    el.style.setProperty("text-decoration", "none", "important");
    el.style.setProperty("position", "relative", "important");
    el.style.setProperty("z-index", "20", "important");
    if (!large) {
      el.style.setProperty("width", "auto", "important");
      el.style.setProperty("min-width", "116px", "important");
      el.style.setProperty("max-width", "none", "important");
      el.style.setProperty("padding-left", "6px", "important");
      el.style.setProperty("margin-left", "0", "important");
    }
  }

  // Native WebView2 PreferredColorScheme(DARK) puts engines in dark mode when honored,
  // AND our explicit obsidian CSS guarantees dark surfaces even on signed-out light Google SERPs!
  function buildSearchCss(accent) {
    const linkCol = accent === "#ffffff" ? "#8ab4f8" : accent;
    const base = `
      :root { color-scheme: dark !important; }
      html, body {
        background-color: #07090d !important;
        color: #e8edf5 !important;
      }
      [data-stryx-logo="1"], [data-stryx-logo="1"] svg { color: #ffffff !important; }
    `;

    if (isGoogle) {
      return base + `
        :root {
          --COEmY: #f1f5f9 !important;
          --XHdtJb: #07090d !important;
          --xhUGwc: #07090d !important;
          --YLNNHc: #f1f5f9 !important;
          --bbQxAb: #b8c1d1 !important;
          --uLz37c: #cbd5e1 !important;
          --IXoxUe: #9aa3b2 !important;
          --JKqx2: ${linkCol} !important;
          --EpFNW: #0e131e !important;
          --BRLwE: #111726 !important;
          --TMYS9: #111726 !important;
          --cIehld: #0e131e !important;
          --sXT6r: #121928 !important;
          --aYn2S: #0e131e !important;
          --vZe0jb: #182235 !important;
          --jINu6b: #f1f5f9 !important;
          --gS5jXb: rgba(255,255,255,0.12) !important;
          --mXZkqc: rgba(255,255,255,0.10) !important;
        }
        /* Main surfaces, header & left navigation rail */
        body, #main, #cnt, #rcnt, #center_col, #searchform, .sfbg, #hdtb, .appbar, #fbar, .fbar, .srp,
        #top_nav, .hdtb-mitem, header, [role="navigation"], nav, .f6F9Be, .c93Gbe, .L3eUgb, .o3j99 {
          background-color: #07090d !important;
          color: #e8edf5 !important;
        }
        /* Darken fixed left sidebar rail on newer Google Search layouts without clipping STRYX logo */
        div[style*="position: fixed"][style*="left: 0"],
        div[style*="position:fixed"][style*="left:0"] {
          background-color: #080b12 !important;
          border-right: 1px solid rgba(255,255,255,0.08) !important;
          color: #e2e8f0 !important;
        }
        .sfbg, #hdtb { border-bottom: 1px solid rgba(255,255,255,0.08) !important; }
        .RNNXgb, .A8SBwf {
          background-color: #101622 !important;
          border: 1px solid rgba(255,255,255,0.15) !important;
          box-shadow: none !important;
        }
        .RNNXgb input, .gLFyf, textarea.gLFyf { color: #f8fafc !important; caret-color: #fff !important; }
        .RNNXgb:focus-within { border-color: ${accent} !important; }
        #logo, a#logo, .logo {
          position: relative !important;
          z-index: 20 !important;
          width: auto !important;
          min-width: 118px !important;
          overflow: visible !important;
          padding: 0 12px 0 8px !important;
          margin-left: 0 !important;
        }
        /* Headings, snippets & links */
        a h3, .LC20lb { color: ${linkCol} !important; }
        .VwiC3b, .yXK7lf, .MUxGbd, .lEBKkf, span, p, div { border-color: rgba(255,255,255,0.1); }
        .VwiC3b, .yXK7lf, .lyLwlc, .st { color: #c4cddb !important; }
        cite, .qLRx3b, .tjvcx { color: #94a3b8 !important; }
        /* Knowledge Panel (#rhs) cards, weather/transit tiles & pills (zero image/map inversion!) */
        #rhs, #rhs .kp-wholepage, #rhs .osrp-blk, #rhs .wDYxhc, #rhs .I6TXqe, #rhs .V3FYCf, #rhs .g,
        #rhs .kno-rdesc, #rhs .Z1hOCe, #rhs .rVusze, #rhs .w8qArf, #rhs .LrzXr,
        #rhs [class*="card"], #rhs [class*="tile"], #rhs div[role="region"],
        .kp-wholepage-osrp, .liYKde, .TQc1id, .cUnQKe, .iDjcJe, .related-question-pair,
        .A6K0A, .MjjYud .g, .s6JM6d .g, .GKS7s, .oIk2Cb, .k8XOCe, .s75CSd, .Q71vJc,
        .B2VR9, .tF2Cxc, .hlcw0c, .xpdopen, .ifM9O, .YzCcne, .wQiwMc, .zVvuGd {
          background-color: #0e131e !important;
          color: #e8edf5 !important;
          border-color: rgba(255,255,255,0.1) !important;
        }
        #rhs a, .related-question-pair a { color: ${linkCol} !important; }
        #rhs div[style*="background:#fff"], #rhs div[style*="background: #fff"],
        #rhs div[style*="background-color: rgb(255, 255, 255)"],
        #center_col div[style*="background-color: rgb(255, 255, 255)"],
        #center_col span[style*="background-color: rgb(255, 255, 255)"],
        #center_col button[style*="background-color: rgb(255, 255, 255)"] {
          background-color: #131b2b !important;
          color: #f1f5f9 !important;
        }
        /* AI Overview fade gradient & white pills -> smooth obsidian fade */
        div[style*="linear-gradient"][style*="255, 255, 255"],
        div[style*="linear-gradient"][style*="255,255,255"],
        div[style*="linear-gradient"][style*="#fff"] {
          background: linear-gradient(180deg, rgba(7,9,13,0) 0%, #07090d 92%) !important;
        }
        mark, .Yjhzub, .WaaZC, .pWvJNd {
          background: rgba(138, 180, 248, 0.22) !important;
          color: #f8fafc !important;
          border-radius: 4px;
          padding: 0 3px;
        }
        /* Pills, buttons, chips, show-more */
        .GNJvt, .TBC9ub, .o8EB3, .kno-ftr, .MXl0lf, .K7KHPe, .ZFiwCf, .X6JNf, .fLciMb {
          background-color: #121a29 !important;
          color: #e8edf5 !important;
          border-color: rgba(255,255,255,0.14) !important;
        }
        /* Suggestions dropdown */
        .aajZCb, .OBMEnb, .UUbT9 { background: #101622 !important; border-color: rgba(255,255,255,0.14) !important; color: #f1f5f9 !important; }
        .sbhl, .sbct:hover { background: #1a2335 !important; }
        /* Ensure images, thumbnails, favicons & maps tiles stay 100% natural */
        img, video, canvas, iframe, [data-attrid*="map"] img, .gm-style img {
          filter: none !important;
          background: transparent !important;
        }
        /* Google homepage buttons */
        .FPdoLc input[type="submit"], .gNO89b, .RNmpXc {
          background-color: #141c2c !important;
          border: 1px solid rgba(255,255,255,0.14) !important;
          color: #f1f5f9 !important;
        }
      `;
    }

    if (isDDG) {
      return base + `
        :root {
          --theme-bg-home: #07090d !important;
          --theme-bg-header: #07090d !important;
          --theme-bg-page: #07090d !important;
          --theme-bg-search-input: #101520 !important;
          --sds-color-background-page: #07090d !important;
          --sds-color-background-container-01: #101520 !important;
          --sds-color-background-container-02: #141b29 !important;
          --sds-color-text-primary: #f1f5f9 !important;
          --sds-color-text-secondary: #b4bccb !important;
        }
        body, .header-wrap, #header_wrapper, .site-wrapper, .zci-wrapper, .serp__results, .react-results--main, .react-results--sidebar, article {
          background-color: #07090d !important;
          color: #e8edf5 !important;
        }
        .header__logo-wrap, [data-testid="header-logo"], #logo_homepage_link {
          width: auto !important; min-width: 118px !important; margin-right: 16px !important; overflow: visible !important; flex-shrink: 0 !important;
        }
        .search--header, .searchbox_input__bEGm3, .searchbox_searchbox__bfbmv {
          background-color: #101520 !important; border: 1px solid rgba(255,255,255,0.14) !important; color: #f8fafc !important;
        }
        [data-testid="result-title-a"], .result__a { color: ${linkCol} !important; }
        [data-testid="browser-download-prompt"], .atb-banner, .msg--promotion, .ddg-extension-hide { display: none !important; }
      `;
    }

    if (isBing) {
      return base + `
        body, #b_header, #b_content, #b_results, #b_results > li, .b_scopebar, #b_footer, footer, #b_context, .b_pag, .b_ans, .b_algo {
          background-color: #07090d !important;
          color: #e8edf5 !important;
        }
        .b_searchboxForm, #sb_form {
          background-color: #101520 !important;
          border: 1px solid rgba(255,255,255,0.14) !important;
          box-shadow: none !important;
        }
        #sb_form_q { color: #f8fafc !important; background: transparent !important; }
        .b_algo h2 a, #b_results h2 a { color: ${linkCol} !important; }
        .b_caption p, .b_snippet { color: #c4cddb !important; }
        .b_logoArea, #b_logo { width: auto !important; min-width: 118px !important; overflow: visible !important; }
      `;
    }

    // Brave / Ecosia / Startpage
    return base + `
      header, main, footer, .site-header, .search-header, .main-header, .search-results, .results-list, .snippet, .result {
        background-color: #07090d !important;
        color: #e8edf5 !important;
      }
      form[role="search"] input, .search-form-input, .search-box, #searchbox, input[type="search"], input[type="text"] {
        background-color: #101520 !important;
        border: 1px solid rgba(255,255,255,0.14) !important;
        color: #f8fafc !important;
      }
      a, h2 a, h3 a, .result-title { color: ${linkCol} !important; }
    `;
  }

  function swapLogos() {
    if (!currentCfg.stryxGoogleStyle) return;
    if (isGoogle) {
      document.querySelectorAll("#logo, a#logo, .logo a").forEach((el) => {
        if (!el.closest(".k1zIA")) replaceElementWithLogo(el, false);
      });
      if (location.pathname === "/" || location.pathname === "/webhp" || location.search === "") {
        const hero = document.querySelector(".k1zIA, .L3eUgb .o3j99.LLD4me");
        if (hero && hero.dataset.stryxSwapped !== "1") replaceElementWithLogo(hero, true);
        else {
          const img = document.querySelector("svg.lnXdpd, img.lnXdpd, img#hplogo");
          if (img && img.parentElement && img.parentElement.dataset.stryxSwapped !== "1") {
            replaceElementWithLogo(img.parentElement, true);
          }
        }
      }
    } else if (isDDG) {
      document.querySelectorAll(".header__logo-wrap, [data-testid='header-logo'], #logo_homepage_link").forEach((el) => {
        replaceElementWithLogo(el, el.id === "logo_homepage_link" || !!el.closest(".header-wrap--home"));
      });
    } else if (isBing) {
      document.querySelectorAll(".b_logoArea, #b_logo, .hp_logo").forEach((el) => {
        replaceElementWithLogo(el, el.classList.contains("hp_logo"));
      });
    } else if (isBrave) {
      document.querySelectorAll("a[href='/'] svg, .brand-logo, .header-logo").forEach((node) => {
        const target = node.tagName.toLowerCase() === "svg" ? node.parentElement : node;
        if (target && target.dataset.stryxSwapped !== "1") replaceElementWithLogo(target, false);
      });
    } else if (isEcosia) {
      document.querySelectorAll("[data-test-id='header-logo'], .header__logo, .main-header__logo").forEach((el) => {
        replaceElementWithLogo(el, false);
      });
    } else if (isStartpage) {
      document.querySelectorAll(".sp-header__logo, .header-logo, .search-header__logo").forEach((el) => {
        replaceElementWithLogo(el, false);
      });
    }
  }

  let logoObserver = null;
  function applyDarkMode() {
    const whitelisted = isDarkWhitelisted();
    if (!currentCfg.universalDarkMode || isSearchEngine || whitelisted) {
      removeStyle("stryx-universal-dark");
      return;
    }
    // Wait until body exists to measure luminance accurately (prevents inverting already-dark sites!)
    if (!document.body) {
      safeMountStyle("stryx-universal-dark", `:root { color-scheme: dark !important; }`);
      return;
    }
    if (pageLooksAlreadyDark()) {
      // Site already renders dark natively (YouTube, GitHub, Discord, Reddit, X, etc.) — keep it razor-clean!
      safeMountStyle("stryx-universal-dark", `:root { color-scheme: dark !important; }`);
      return;
    }
    // Site is genuinely light-only -> apply smooth smart inversion preserving media & base background
    safeMountStyle("stryx-universal-dark", `
      :root { color-scheme: dark !important; background: #0e1117 !important; }
      html {
        background: #0e1117 !important;
        filter: invert(0.91) hue-rotate(180deg) !important;
      }
      body { background-color: #ffffff; }
      img, video, picture, canvas, iframe, embed, object, svg image,
      [style*="background-image"] {
        filter: invert(1) hue-rotate(180deg) !important;
      }
    `);
  }

  function applyAll() {
    const accent = currentCfg.accent || "#ffffff";
    const isGoogleAiMode = isGoogle && /udm=50/.test(location.search || "");
    if (isDDG && currentCfg.stryxGoogleStyle && !document.cookie.includes("ae=d")) {
      try {
        document.cookie = "ae=d; path=/; domain=.duckduckgo.com; max-age=31536000";
      } catch (_) {}
    }
    if (isSearchEngine && currentCfg.stryxGoogleStyle && !isGoogleAiMode && !isDarkWhitelisted()) {
      safeMountStyle("stryx-search-theme", buildSearchCss(accent));
      swapLogos();
      if (!logoObserver && document.documentElement) {
        logoObserver = new MutationObserver(() => {
          swapLogos();
          const st = document.getElementById("stryx-search-theme");
          if (st && document.head && st.parentElement === document.head && document.head.lastElementChild !== st) {
            document.head.appendChild(st);
          }
        });
        logoObserver.observe(document.documentElement, { childList: true, subtree: true });
        setTimeout(() => { if (logoObserver) { logoObserver.disconnect(); logoObserver = null; } }, 12000);
      }
    } else {
      removeStyle("stryx-search-theme");
    }
    applyDarkMode();
  }

  window.__stryxApplyConfig = function (nextCfg) {
    currentCfg = Object.assign({}, currentCfg, nextCfg || {});
    applyAll();
  };

  applyAll();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyAll, { once: true });
  }
  window.addEventListener("load", () => setTimeout(applyAll, 150), { once: true });

  // Reader mode toggle callable from Rust
  window.__stryxToggleReaderMode = function () {
    const existing = document.getElementById("stryx-reader-overlay");
    if (existing) {
      existing.remove();
      document.body.style.overflow = "";
      return false;
    }
    const article = document.querySelector("article, main, [role='main']") || document.body;
    const title = (document.querySelector("h1") && document.querySelector("h1").innerText) || document.title;
    const paragraphs = Array.from(article.querySelectorAll("p, h2, h3, li, blockquote"))
      .map((el) => ({ tag: el.tagName.toLowerCase(), text: (el.innerText || "").trim() }))
      .filter((item) => item.text.length > 20);
    const overlay = document.createElement("div");
    overlay.id = "stryx-reader-overlay";
    overlay.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#090c12;color:#e8edf5;overflow-y:auto;padding:56px 24px 90px;font-family:'Segoe UI',system-ui,sans-serif;";
    const wrap = document.createElement("div");
    wrap.style.cssText = "max-width:720px;margin:0 auto;";
    const close = document.createElement("button");
    close.textContent = "✕ Quitter le mode lecture";
    close.style.cssText = "position:fixed;top:18px;right:24px;background:#161c28;color:#fff;border:1px solid rgba(255,255,255,0.14);border-radius:999px;padding:8px 16px;cursor:pointer;font-size:13px;";
    close.onclick = () => window.__stryxToggleReaderMode();
    const h1 = document.createElement("h1");
    h1.textContent = title;
    h1.style.cssText = "font-size:32px;line-height:1.25;margin-bottom:28px;color:#fff;font-weight:700;";
    wrap.appendChild(h1);
    for (const item of paragraphs) {
      const el = document.createElement(item.tag === "li" ? "p" : item.tag);
      el.textContent = item.tag === "li" ? "• " + item.text : item.text;
      el.style.cssText = item.tag === "h2"
        ? "font-size:22px;margin:26px 0 12px;color:#fff;"
        : item.tag === "h3"
          ? "font-size:18px;margin:20px 0 10px;color:#e2e8f0;"
          : item.tag === "blockquote"
            ? "border-left:3px solid " + (currentCfg.accent || "#fff") + ";padding-left:16px;color:#cbd5e1;margin:18px 0;font-style:italic;"
            : "font-size:17px;line-height:1.72;margin:14px 0;color:#d6dce6;";
      wrap.appendChild(el);
    }
    overlay.appendChild(close);
    overlay.appendChild(wrap);
    document.body.appendChild(overlay);
    document.body.style.overflow = "hidden";
    return true;
  };
})();
