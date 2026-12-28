(function () {
  let currentCfg = window.__STRYX_CFG || {
    stryxGoogleStyle: true,
    universalDarkMode: false,
    darkModeWhitelist: [],
    accent: "#ffffff",
    resolvedUiTheme: "dark"
  };

  const SEARCH_PALETTES = {
    dark: {
      scheme: "dark", bg: "#111215", card: "#18191d", input: "#1c1d22",
      border: "rgba(255,255,255,0.11)", text: "#f2f3f5", soft: "#b4b8c4", muted: "#858a98",
      logo: "#ffffff", link: "#8ab4f8", pill: "#202229", hover: "#262932"
    },
    obsidian: {
      scheme: "dark", bg: "#060608", card: "#101114", input: "#131418",
      border: "rgba(255,255,255,0.12)", text: "#f2f3f5", soft: "#b4b8c4", muted: "#858a98",
      logo: "#ffffff", link: "#8ab4f8", pill: "#16171c", hover: "#1e2027"
    },
    light: {
      scheme: "light", bg: "#f2f3f5", card: "#ffffff", input: "#ffffff",
      border: "rgba(0,0,0,0.11)", text: "#141519", soft: "#3e424b", muted: "#646975",
      logo: "#141519", link: "#1a56db", pill: "#e7e9ee", hover: "#dfe2e8"
    },
    rose: {
      scheme: "dark", bg: "#1b1117", card: "#261821", input: "#2d1c26",
      border: "rgba(255,196,224,0.14)", text: "#fceef5", soft: "#d6b8c7", muted: "#a68595",
      logo: "#ffeaf3", link: "#f9a8d4", pill: "#32202b", hover: "#3d2835"
    },
    ocean: {
      scheme: "dark", bg: "#0f161f", card: "#17212e", input: "#1c2736",
      border: "rgba(152,200,255,0.14)", text: "#eaf3ff", soft: "#b3c7de", muted: "#7f96b0",
      logo: "#eaf3ff", link: "#7dd3fc", pill: "#1f2d3e", hover: "#26374b"
    },
    forest: {
      scheme: "dark", bg: "#0f1713", card: "#17241d", input: "#1c2b22",
      border: "rgba(148,230,185,0.13)", text: "#e9f7ef", soft: "#b4cfc0", muted: "#7fa08e",
      logo: "#e9f7ef", link: "#6ee7b7", pill: "#1f3026", hover: "#263b2f"
    },
    violet: {
      scheme: "dark", bg: "#161020", card: "#201933", input: "#271f3d",
      border: "rgba(196,170,255,0.14)", text: "#f2ecff", soft: "#c2b3de", muted: "#9283ad",
      logo: "#f2ecff", link: "#c4b5fd", pill: "#2a2042", hover: "#342852"
    }
  };

  function activePalette() {
    const key = currentCfg.resolvedUiTheme || "dark";
    return SEARCH_PALETTES[key] || SEARCH_PALETTES.dark;
  }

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
    document.addEventListener("pointerdown", function () {
      send("close_omnibox_suggest");
    }, { capture: true, passive: true });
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
    const pal = activePalette();
    const wrap = document.createElement(large ? "div" : "span");
    wrap.className = large ? "stryx-hero-brand" : "stryx-inline-brand";
    wrap.setAttribute("data-stryx-logo", "1");
    if (large) {
      wrap.style.cssText = `display:flex;flex-direction:column;align-items:center;gap:14px;color:${pal.logo};margin:0 auto 22px;padding:10px 0;user-select:none;`;
      wrap.appendChild(makeSvg("0 0 64 64", 54, 54, MARK_PATHS));
      wrap.appendChild(makeSvg("0 0 380 56", 240, 36, WORD_PATHS));
    } else {
      wrap.style.cssText = `display:inline-flex;align-items:center;gap:7px;color:${pal.logo};vertical-align:middle;text-decoration:none;padding:2px 4px;white-space:nowrap;overflow:visible;`;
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

  // Sync search engines seamlessly with STRYX active UI theme (dark/light/obsidian/rose/ocean/forest/violet)
  // Uses Google's native CSS custom properties so AI Overview & layout geometry NEVER break!
  function buildSearchCss(accent) {
    const pal = activePalette();
    const isLight = pal.scheme === "light";
    const linkCol = (accent && accent.toLowerCase() !== "#ffffff" && accent.toLowerCase() !== "#141519")
      ? accent
      : pal.link;
    const borderInputFocus = isLight ? "#141519" : (accent || "#ffffff");
    const aiTint = isLight ? "#f4f6fb" : pal.card;
    const base = `
      :root { color-scheme: ${pal.scheme} !important; }
      html, body {
        background-color: ${pal.bg} !important;
        color: ${pal.text} !important;
      }
      [data-stryx-logo="1"], [data-stryx-logo="1"] svg { color: ${pal.logo} !important; }
    `;

    if (isGoogle) {
      return base + `
        :root {
          --COEmY: ${pal.text} !important;
          --XHdtJb: ${pal.bg} !important;
          --xhUGwc: ${pal.bg} !important;
          --YLNNHc: ${pal.text} !important;
          --bbQxAb: ${pal.soft} !important;
          --uLz37c: ${pal.soft} !important;
          --IXoxUe: ${pal.muted} !important;
          --JKqx2: ${linkCol} !important;
          --EpFNW: ${pal.card} !important;
          --BRLwE: ${pal.card} !important;
          --TMYS9: ${pal.card} !important;
          --cIehld: ${pal.card} !important;
          --sXT6r: ${pal.pill} !important;
          --aYn2S: ${pal.card} !important;
          --vZe0jb: ${pal.hover} !important;
          --jINu6b: ${pal.text} !important;
          --gS5jXb: ${pal.border} !important;
          --mXZkqc: ${pal.border} !important;
          --ZXiaGf: ${pal.card} !important;
          --todMNc: ${pal.bg} !important;
          --p9J9c: ${pal.soft} !important;
          --Pa8Wlb: ${linkCol} !important;
          --m3c1: ${pal.text} !important;
          --m3c2: ${pal.bg} !important;
          --m3c3: ${pal.card} !important;
          --m3c5: ${pal.pill} !important;
          --m3c6: ${pal.card} !important;
          --m3c7: ${pal.hover} !important;
          --m3c9: ${pal.soft} !important;
          --m3c10: ${pal.text} !important;
          --m3c11: ${pal.text} !important;
          --m3c12: ${pal.bg} !important;
          --m3c13: ${pal.pill} !important;
          --m3c14: ${pal.text} !important;
          --m3c15: ${pal.soft} !important;
          --m3c16: ${pal.card} !important;
          --m3c17: ${pal.border} !important;
          --m3c18: ${pal.card} !important;
          --m3c19: ${pal.text} !important;
          --m3c20: ${aiTint} !important;
          --m3c21: ${pal.card} !important;
          --m3c22: ${pal.hover} !important;
          --m3c23: ${pal.border} !important;
        }
        /* Main surfaces & header (preserves Search, Images udm=2, and AI Mode udm=50 geometry!) */
        body, #main, #cnt, #rcnt, #center_col, #searchform, .sfbg, #hdtb, .appbar, #fbar, .fbar, .srp,
        #top_nav, .hdtb-mitem, header, .f6F9Be, .c93Gbe, .L3eUgb, .o3j99, #botstuff, #footcnt {
          background-color: ${pal.bg} !important;
          color: ${pal.text} !important;
        }
        .sfbg, #hdtb { border-bottom: 1px solid ${pal.border} !important; }
        .RNNXgb, .A8SBwf {
          background-color: ${pal.input} !important;
          border: 1px solid ${pal.border} !important;
          box-shadow: none !important;
        }
        .RNNXgb input, .gLFyf, textarea.gLFyf {
          color: ${pal.text} !important;
          caret-color: ${pal.text} !important;
          background: transparent !important;
        }
        .RNNXgb:focus-within { border-color: ${borderInputFocus} !important; }
        #logo, a#logo, .logo, .logocont a {
          position: relative !important;
          z-index: 20 !important;
          width: auto !important;
          min-width: 118px !important;
          overflow: visible !important;
          padding: 0 12px 0 8px !important;
          margin-left: 0 !important;
        }
        a h3, .LC20lb { color: ${linkCol} !important; }
        .VwiC3b, .yXK7lf, .lyLwlc, .st { color: ${pal.soft} !important; }
        cite, .qLRx3b, .tjvcx { color: ${pal.muted} !important; }
        /* Knowledge panels, PAA, AI Overview & AI Mode (udm=50) cards */
        #rhs .kp-wholepage, #rhs .osrp-blk, #rhs .I6TXqe, #rhs .V3FYCf,
        .kp-wholepage-osrp, .liYKde, .TQc1id, .cUnQKe, .related-question-pair,
        .GKS7s, .oIk2Cb, .k8XOCe, .Q71vJc, .xpdopen, .ifM9O,
        [data-attrid="SGE"], [data-sge], [data-attrid="wa:/description"],
        .hdzaWe, .M8OgIe, .wDYxhc, .YzCcne, .pWvJNd, .EyBRub {
          background-color: ${aiTint} !important;
          color: ${pal.text} !important;
          border-color: ${pal.border} !important;
        }
        /* AI Mode (udm=50) citation chips & sticky follow-up bar */
        a[href*="/goto?url="] {
          background-color: ${pal.pill} !important;
          color: ${pal.text} !important;
          border-color: ${pal.border} !important;
        }
        button[aria-label="Good response"], button[aria-label="Bad response"],
        button[aria-label="Bonne réponse"], button[aria-label="Mauvaise réponse"] {
          color: ${pal.soft} !important;
        }
        #rhs a, .related-question-pair a { color: ${linkCol} !important; }
        .GNJvt, .TBC9ub, .o8EB3, .kno-ftr, .MXl0lf, .K7KHPe, .ZFiwCf, .X6JNf, .fLciMb,
        .hdtb-mitem a, [role="navigation"] [role="listitem"] a {
          color: ${pal.text} !important;
          border-color: ${pal.border} !important;
        }
        .GNJvt, .TBC9ub, .o8EB3, .K7KHPe, .ZFiwCf, .X6JNf, .fLciMb {
          background-color: ${pal.pill} !important;
        }
        .aajZCb, .OBMEnb, .UUbT9 {
          background: ${pal.card} !important;
          border-color: ${pal.border} !important;
          color: ${pal.text} !important;
        }
        .sbhl, .sbct:hover { background: ${pal.hover} !important; }
        /* Google Images (udm=2) detail drawer */
        c-wiz, [data-attrid="images universal"], .islrc, .isv-r { background-color: ${pal.bg} !important; color: ${pal.text} !important; }
        .FPdoLc input[type="submit"], .gNO89b, .RNmpXc {
          background-color: ${pal.pill} !important;
          border: 1px solid ${pal.border} !important;
          color: ${pal.text} !important;
        }
        img, video, canvas, iframe, [data-attrid*="map"] img, .gm-style img {
          filter: none !important;
          background: transparent !important;
        }
      `;
    }

    if (isDDG) {
      return base + `
        :root {
          --theme-bg-home: ${pal.bg} !important;
          --theme-bg-header: ${pal.bg} !important;
          --theme-bg-page: ${pal.bg} !important;
          --theme-bg-search-input: ${pal.input} !important;
          --sds-color-background-page: ${pal.bg} !important;
          --sds-color-background-container-01: ${pal.card} !important;
          --sds-color-background-container-02: ${pal.pill} !important;
          --sds-color-background-container-03: ${pal.hover} !important;
          --sds-color-border-primary: ${pal.border} !important;
          --sds-color-text-primary: ${pal.text} !important;
          --sds-color-text-secondary: ${pal.soft} !important;
          --sds-color-text-tertiary: ${pal.muted} !important;
        }
        body, .header-wrap, #header_wrapper, .site-wrapper, .zci-wrapper, .serp__results,
        .react-results--main, .react-results--sidebar, article, .results--sidebar, .footer, #links_wrapper, .zci__main {
          background-color: ${pal.bg} !important;
          color: ${pal.text} !important;
        }
        .header-wrap, #header_wrapper { border-bottom: 1px solid ${pal.border} !important; }
        .header__logo-wrap, [data-testid="header-logo"], #logo_homepage_link {
          width: auto !important; min-width: 118px !important; margin-right: 16px !important; overflow: visible !important; flex-shrink: 0 !important;
        }
        .search--header, .searchbox_input__bEGm3, .searchbox_searchbox__bfbmv, form[role="search"] {
          background-color: ${pal.input} !important; border-color: ${pal.border} !important; color: ${pal.text} !important;
        }
        input[name="q"], .search__input--adv { color: ${pal.text} !important; caret-color: ${pal.text} !important; }
        [data-testid="result-title-a"], .result__a { color: ${linkCol} !important; }
        [data-testid="result-snippet"], .result__snippet { color: ${pal.soft} !important; }
        [data-testid="result-extras-url-link"], .result__url { color: ${pal.muted} !important; }
        [data-testid="about"], .module, .tile, .detail {
          background-color: ${pal.card} !important; border-color: ${pal.border} !important; color: ${pal.text} !important;
        }
        [data-testid="browser-download-prompt"], .atb-banner, .msg--promotion, .ddg-extension-hide { display: none !important; }
        img, video, canvas, iframe { filter: none !important; }
      `;
    }

    if (isBing) {
      return base + `
        body, #b_header, #b_content, #b_results, #b_results > li, .b_scopebar, #b_footer, footer,
        #b_context, .b_pag, .b_ans, .b_algo, .b_ad, #b_copilot_search, .qna_body, .b_rc {
          background-color: ${pal.bg} !important;
          color: ${pal.text} !important;
        }
        #b_header { border-bottom: 1px solid ${pal.border} !important; }
        .b_searchboxForm, #sb_form {
          background-color: ${pal.input} !important;
          border: 1px solid ${pal.border} !important;
          box-shadow: none !important;
        }
        .b_searchboxForm:focus-within { border-color: ${borderInputFocus} !important; }
        #sb_form_q { color: ${pal.text} !important; background: transparent !important; caret-color: ${pal.text} !important; }
        .b_algo h2 a, #b_results h2 a { color: ${linkCol} !important; }
        .b_caption p, .b_snippet, .b_lineclamp2, .b_lineclamp3 { color: ${pal.soft} !important; }
        cite, .b_attribution cite { color: ${pal.muted} !important; }
        #b_context .b_ans, #b_context .b_entityTP, .b_ans .b_vList li, .qna_body, .b_rc, .b_pag a.sb_pagS {
          background-color: ${pal.card} !important;
          border-color: ${pal.border} !important;
          color: ${pal.text} !important;
        }
        .b_scopebar a, .b_scopebar .b_active a { color: ${pal.text} !important; }
        .b_logoArea, #b_logo { width: auto !important; min-width: 118px !important; overflow: visible !important; }
        img, video, canvas, iframe { filter: none !important; }
      `;
    }

    if (isBrave) {
      return base + `
        :root, html[data-theme] {
          --color-page-background: ${pal.bg} !important;
          --color-container-background: ${pal.card} !important;
          --color-searchbar-background: ${pal.input} !important;
          --color-text-primary: ${pal.text} !important;
          --color-text-secondary: ${pal.soft} !important;
          --color-text-tertiary: ${pal.muted} !important;
          --color-divider-subtle: ${pal.border} !important;
          --color-link-default: ${linkCol} !important;
        }
        body, header, main, footer, #results, #sidebar, .main-content, .search-header, .tabs, .footer {
          background-color: ${pal.bg} !important;
          color: ${pal.text} !important;
        }
        header, .search-header { border-bottom: 1px solid ${pal.border} !important; }
        #searchform, #searchbox, .search-box-wrapper, form[role="search"] {
          background-color: ${pal.input} !important;
          border-color: ${pal.border} !important;
          color: ${pal.text} !important;
        }
        #searchbox, input[type="search"], input[type="text"] {
          color: ${pal.text} !important;
          background: transparent !important;
          caret-color: ${pal.text} !important;
        }
        .snippet, .card, .infobox, .summarizer, [data-type="infobox"], #summarizer-container {
          background-color: ${pal.card} !important;
          border-color: ${pal.border} !important;
          color: ${pal.text} !important;
        }
        .snippet-title, .result-header a, h2 a, h3 a { color: ${linkCol} !important; }
        .snippet-description, .snippet p { color: ${pal.soft} !important; }
        .snippet-url, cite, .netloc { color: ${pal.muted} !important; }
        img, video, canvas, iframe { filter: none !important; }
      `;
    }

    if (isEcosia) {
      return base + `
        :root, html[data-theme] {
          --color-background-primary: ${pal.bg} !important;
          --color-background-secondary: ${pal.card} !important;
          --color-background-elevation-1: ${pal.card} !important;
          --color-background-elevation-2: ${pal.pill} !important;
          --color-text-primary: ${pal.text} !important;
          --color-text-secondary: ${pal.soft} !important;
          --color-border-primary: ${pal.border} !important;
        }
        body, header, main, footer, [data-test-id="layout-header"], [data-test-id="mainline"],
        .mainline, .mainline-results, .sidebar, .footer {
          background-color: ${pal.bg} !important;
          color: ${pal.text} !important;
        }
        [data-test-id="layout-header"], header { border-bottom: 1px solid ${pal.border} !important; }
        [data-test-id="search-form"], .search-form, form[role="search"] {
          background-color: ${pal.input} !important;
          border-color: ${pal.border} !important;
          color: ${pal.text} !important;
        }
        [data-test-id="search-form-input"], input[type="search"], input[type="text"] {
          color: ${pal.text} !important;
          background: transparent !important;
          caret-color: ${pal.text} !important;
        }
        [data-test-id="result"], .result, .card, .entity-card {
          background-color: ${pal.card} !important;
          border-color: ${pal.border} !important;
          color: ${pal.text} !important;
        }
        [data-test-id="result-title"], .result__title, h2 a, h3 a { color: ${linkCol} !important; }
        [data-test-id="result-snippet"], .result__snippet { color: ${pal.soft} !important; }
        [data-test-id="result-link"], .result__link { color: ${pal.muted} !important; }
        img, video, canvas, iframe { filter: none !important; }
      `;
    }

    // Startpage
    return base + `
      :root, body[data-theme] {
        --color-bg: ${pal.bg} !important;
        --color-surface: ${pal.card} !important;
        --color-text: ${pal.text} !important;
        --color-text-secondary: ${pal.soft} !important;
        --color-border: ${pal.border} !important;
      }
      body, header, main, footer, .header, .layout-web, .mainline-results, .sidebar-results, .filters, .footer {
        background-color: ${pal.bg} !important;
        color: ${pal.text} !important;
      }
      .header, .search-header { border-bottom: 1px solid ${pal.border} !important; }
      .search-form__form, #search, form[role="search"] {
        background-color: ${pal.input} !important;
        border: 1px solid ${pal.border} !important;
        color: ${pal.text} !important;
      }
      #q, input[type="search"], input[type="text"] {
        color: ${pal.text} !important;
        background: transparent !important;
        caret-color: ${pal.text} !important;
      }
      .w-gl__result, .card, .sp-card, .sidebar-results section {
        background-color: ${pal.card} !important;
        border-color: ${pal.border} !important;
        color: ${pal.text} !important;
      }
      .w-gl__result-title, h2 a, h3 a { color: ${linkCol} !important; }
      .w-gl__description { color: ${pal.soft} !important; }
      .w-gl__result-url, cite { color: ${pal.muted} !important; }
      img, video, canvas, iframe { filter: none !important; }
    `;
  }

  function swapLogos() {
    if (!currentCfg.stryxGoogleStyle) return;
    if (isGoogle) {
      document.querySelectorAll(
        "#logo, a#logo, .logo a, .logocont a, #searchform a[href*='/webhp'], a[title*='Google Home' i], a[title*='accueil Google' i], a[aria-label*='Google Home' i], a[aria-label*='accueil Google' i]"
      ).forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (!el.closest(".k1zIA") && rect.width > 0 && rect.width <= 180 && rect.height <= 68) {
          replaceElementWithLogo(el, false);
        }
      });
      // Update logo color live if user switches dark <-> light theme without reloading
      document.querySelectorAll("[data-stryx-logo='1']").forEach((node) => {
        node.style.color = activePalette().logo;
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
    const wantDark = activePalette().scheme === "dark";
    if (!wantDark || isSearchEngine) {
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
    const pal = activePalette();
    if (isDDG && currentCfg.stryxGoogleStyle) {
      const wantCookie = pal.scheme === "dark" ? "ae=d" : "ae=-1";
      if (!document.cookie.includes(wantCookie)) {
        try {
          document.cookie = `${wantCookie}; path=/; domain=.duckduckgo.com; max-age=31536000`;
        } catch (_) {}
      }
    }
    if ((isBrave || isEcosia || isStartpage) && currentCfg.stryxGoogleStyle && document.documentElement) {
      try {
        document.documentElement.setAttribute("data-theme", pal.scheme);
        if (isStartpage && document.body) document.body.setAttribute("data-theme", pal.scheme);
      } catch (_) {}
    }
    if (isSearchEngine && currentCfg.stryxGoogleStyle) {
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
    const pal = activePalette();
    overlay.style.cssText = `position:fixed;inset:0;z-index:2147483647;background:${pal.bg};color:${pal.text};overflow-y:auto;padding:56px 24px 90px;font-family:'Segoe UI',system-ui,sans-serif;`;
    const wrap = document.createElement("div");
    wrap.style.cssText = "max-width:720px;margin:0 auto;";
    const close = document.createElement("button");
    close.textContent = "✕ Quitter le mode lecture";
    close.style.cssText = `position:fixed;top:18px;right:24px;background:${pal.card};color:${pal.text};border:1px solid ${pal.border};border-radius:999px;padding:8px 16px;cursor:pointer;font-size:13px;`;
    close.onclick = () => window.__stryxToggleReaderMode();
    const h1 = document.createElement("h1");
    h1.textContent = title;
    h1.style.cssText = `font-size:32px;line-height:1.25;margin-bottom:28px;color:${pal.text};font-weight:700;`;
    wrap.appendChild(h1);
    for (const item of paragraphs) {
      const el = document.createElement(item.tag === "li" ? "p" : item.tag);
      el.textContent = item.tag === "li" ? "• " + item.text : item.text;
      el.style.cssText = item.tag === "h2"
        ? `font-size:22px;margin:26px 0 12px;color:${pal.text};`
        : item.tag === "h3"
          ? `font-size:18px;margin:20px 0 10px;color:${pal.text};`
          : item.tag === "blockquote"
            ? `border-left:3px solid ${pal.link};padding-left:16px;color:${pal.soft};margin:18px 0;font-style:italic;`
            : `font-size:17px;line-height:1.72;margin:14px 0;color:${pal.soft};`;
      wrap.appendChild(el);
    }
    overlay.appendChild(close);
    overlay.appendChild(wrap);
    document.body.appendChild(overlay);
    document.body.style.overflow = "hidden";
    return true;
  };
})();
