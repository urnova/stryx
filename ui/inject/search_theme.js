/* STRYX search_theme.js v2 — moteur de surcouche des moteurs de recherche
 * Architecture :
 *  1. Registre d'adaptateurs (Google, DDG, Bing, Brave, Ecosia, Startpage) : detect() + mode()
 *  2. Palette = variables CSS --sx-* sur :root. Changer de theme ne regenere plus de CSS.
 *  3. Mode de page (web / images / ai / video / news / maps / shopping ...) recalcule a chaque navigation,
 *     y compris les navigations SPA (pushState, popstate, hashchange) -> plus de bug en Mode IA.
 *  4. En Mode IA / pages inconnues : CSS "sobre" (variables natives + fond), sans selecteurs obfusques fragiles.
 *  5. Observer permanent, throttle par requestAnimationFrame, avec garde anti-boucle.
 *  6. Chaque etape est isolee dans try/catch : une erreur ne casse jamais la page.
 */
(function () {
  "use strict";
  let currentCfg = window.__STRYX_CFG || {
    stryxGoogleStyle: true, universalDarkMode: false, darkModeWhitelist: [],
    accent: "#ffffff", resolvedUiTheme: "dark"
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


  const CSS_GOOGLE_VARS = `
        :root {
          --COEmY: var(--sx-text) !important;
          --XHdtJb: var(--sx-bg) !important;
          --xhUGwc: var(--sx-bg) !important;
          --YLNNHc: var(--sx-text) !important;
          --bbQxAb: var(--sx-soft) !important;
          --uLz37c: var(--sx-soft) !important;
          --IXoxUe: var(--sx-muted) !important;
          --JKqx2: var(--sx-link) !important;
          --EpFNW: var(--sx-card) !important;
          --BRLwE: var(--sx-card) !important;
          --TMYS9: var(--sx-card) !important;
          --cIehld: var(--sx-card) !important;
          --sXT6r: var(--sx-pill) !important;
          --aYn2S: var(--sx-card) !important;
          --vZe0jb: var(--sx-hover) !important;
          --jINu6b: var(--sx-text) !important;
          --gS5jXb: var(--sx-border) !important;
          --mXZkqc: var(--sx-border) !important;
          --ZXiaGf: var(--sx-card) !important;
          --todMNc: var(--sx-bg) !important;
          --p9J9c: var(--sx-soft) !important;
          --Pa8Wlb: var(--sx-link) !important;
          --m3c1: var(--sx-text) !important;
          --m3c2: var(--sx-bg) !important;
          --m3c3: var(--sx-card) !important;
          --m3c5: var(--sx-pill) !important;
          --m3c6: var(--sx-card) !important;
          --m3c7: var(--sx-hover) !important;
          --m3c9: var(--sx-soft) !important;
          --m3c10: var(--sx-text) !important;
          --m3c11: var(--sx-text) !important;
          --m3c12: var(--sx-bg) !important;
          --m3c13: var(--sx-pill) !important;
          --m3c14: var(--sx-text) !important;
          --m3c15: var(--sx-soft) !important;
          --m3c16: var(--sx-card) !important;
          --m3c17: var(--sx-border) !important;
          --m3c18: var(--sx-card) !important;
          --m3c19: var(--sx-text) !important;
          --m3c20: var(--sx-ai) !important;
          --m3c21: var(--sx-card) !important;
          --m3c22: var(--sx-hover) !important;
          --m3c23: var(--sx-border) !important;
        }
        `;
  const CSS_GOOGLE_CLASSIC = `/* Main surfaces & header (preserves Search, Images udm=2, and AI Mode udm=50 geometry!) */
        body, #main, #cnt, #rcnt, #center_col, #searchform, .sfbg, #hdtb, .appbar, #fbar, .fbar, .srp,
        #top_nav, .hdtb-mitem, header, .f6F9Be, .c93Gbe, .L3eUgb, .o3j99, #botstuff, #footcnt {
          background-color: var(--sx-bg) !important;
          color: var(--sx-text) !important;
        }
        .sfbg, #hdtb { border-bottom: 1px solid var(--sx-border) !important; }
        .RNNXgb, .A8SBwf {
          background-color: var(--sx-input) !important;
          border: 1px solid var(--sx-border) !important;
          box-shadow: none !important;
        }
        .RNNXgb input, .gLFyf, textarea.gLFyf {
          color: var(--sx-text) !important;
          caret-color: var(--sx-text) !important;
          background: transparent !important;
        }
        .RNNXgb:focus-within { border-color: var(--sx-focus) !important; }
        #logo, a#logo, .logo, .logocont a {
          position: relative !important;
          z-index: 20 !important;
          width: auto !important;
          min-width: 118px !important;
          overflow: visible !important;
          padding: 0 12px 0 8px !important;
          margin-left: 0 !important;
        }
        a h3, .LC20lb { color: var(--sx-link) !important; }
        .VwiC3b, .yXK7lf, .lyLwlc, .st { color: var(--sx-soft) !important; }
        cite, .qLRx3b, .tjvcx { color: var(--sx-muted) !important; }
        /* Knowledge panels, PAA, AI Overview & AI Mode (udm=50) cards */
        #rhs .kp-wholepage, #rhs .osrp-blk, #rhs .I6TXqe, #rhs .V3FYCf,
        .kp-wholepage-osrp, .liYKde, .TQc1id, .cUnQKe, .related-question-pair,
        .GKS7s, .oIk2Cb, .k8XOCe, .Q71vJc, .xpdopen, .ifM9O,
        [data-attrid="SGE"], [data-sge], [data-attrid="wa:/description"],
        .hdzaWe, .M8OgIe, .wDYxhc, .YzCcne, .pWvJNd, .EyBRub {
          background-color: var(--sx-ai) !important;
          color: var(--sx-text) !important;
          border-color: var(--sx-border) !important;
        }
        /* AI Mode (udm=50) citation chips & sticky follow-up bar */
        a[href*="/goto?url="] {
          background-color: var(--sx-pill) !important;
          color: var(--sx-text) !important;
          border-color: var(--sx-border) !important;
        }
        button[aria-label="Good response"], button[aria-label="Bad response"],
        button[aria-label="Bonne réponse"], button[aria-label="Mauvaise réponse"] {
          color: var(--sx-soft) !important;
        }
        #rhs a, .related-question-pair a { color: var(--sx-link) !important; }
        .GNJvt, .TBC9ub, .o8EB3, .kno-ftr, .MXl0lf, .K7KHPe, .ZFiwCf, .X6JNf, .fLciMb,
        .hdtb-mitem a, [role="navigation"] [role="listitem"] a {
          color: var(--sx-text) !important;
          border-color: var(--sx-border) !important;
        }
        .GNJvt, .TBC9ub, .o8EB3, .K7KHPe, .ZFiwCf, .X6JNf, .fLciMb {
          background-color: var(--sx-pill) !important;
        }
        .aajZCb, .OBMEnb, .UUbT9 {
          background: var(--sx-card) !important;
          border-color: var(--sx-border) !important;
          color: var(--sx-text) !important;
        }
        .sbhl, .sbct:hover { background: var(--sx-hover) !important; }
        /* Google Images (udm=2) detail drawer */
        c-wiz, [data-attrid="images universal"], .islrc, .isv-r { background-color: var(--sx-bg) !important; color: var(--sx-text) !important; }
        .FPdoLc input[type="submit"], .gNO89b, .RNmpXc {
          background-color: var(--sx-pill) !important;
          border: 1px solid var(--sx-border) !important;
          color: var(--sx-text) !important;
        }
        img, video, canvas, iframe, [data-attrid*="map"] img, .gm-style img {
          filter: none !important;
          background: transparent !important;
        }
      `;
  const CSS_DDG = `
        :root {
          --theme-bg-home: var(--sx-bg) !important;
          --theme-bg-header: var(--sx-bg) !important;
          --theme-bg-page: var(--sx-bg) !important;
          --theme-bg-search-input: var(--sx-input) !important;
          --sds-color-background-page: var(--sx-bg) !important;
          --sds-color-background-container-01: var(--sx-card) !important;
          --sds-color-background-container-02: var(--sx-pill) !important;
          --sds-color-background-container-03: var(--sx-hover) !important;
          --sds-color-border-primary: var(--sx-border) !important;
          --sds-color-text-primary: var(--sx-text) !important;
          --sds-color-text-secondary: var(--sx-soft) !important;
          --sds-color-text-tertiary: var(--sx-muted) !important;
        }
        body, .header-wrap, #header_wrapper, .site-wrapper, .zci-wrapper, .serp__results,
        .react-results--main, .react-results--sidebar, article, .results--sidebar, .footer, #links_wrapper, .zci__main {
          background-color: var(--sx-bg) !important;
          color: var(--sx-text) !important;
        }
        .header-wrap, #header_wrapper { border-bottom: 1px solid var(--sx-border) !important; }
        .header__logo-wrap, [data-testid="header-logo"], #logo_homepage_link {
          width: auto !important; min-width: 118px !important; margin-right: 16px !important; overflow: visible !important; flex-shrink: 0 !important;
        }
        .search--header, .searchbox_input__bEGm3, .searchbox_searchbox__bfbmv, form[role="search"] {
          background-color: var(--sx-input) !important; border-color: var(--sx-border) !important; color: var(--sx-text) !important;
        }
        input[name="q"], .search__input--adv { color: var(--sx-text) !important; caret-color: var(--sx-text) !important; }
        [data-testid="result-title-a"], .result__a { color: var(--sx-link) !important; }
        [data-testid="result-snippet"], .result__snippet { color: var(--sx-soft) !important; }
        [data-testid="result-extras-url-link"], .result__url { color: var(--sx-muted) !important; }
        [data-testid="about"], .module, .tile, .detail {
          background-color: var(--sx-card) !important; border-color: var(--sx-border) !important; color: var(--sx-text) !important;
        }
        [data-testid="browser-download-prompt"], .atb-banner, .msg--promotion, .ddg-extension-hide { display: none !important; }
        img, video, canvas, iframe { filter: none !important; }
      `;
  const CSS_BING = `
        #b_results .b_algo, #b_results .b_algo *:not(img):not(svg):not(path):not(video):not(canvas) { background-color: transparent !important; }
        #b_results .b_algo, #b_results .b_algo p, #b_results .b_algo span, #b_results .b_algo div, #b_results .b_algo li, #b_results .b_algo strong { color: var(--sx-soft) !important; opacity: 1 !important; }
        #b_results .b_algo cite, #b_results .b_algo .tptxt, #b_results .b_algo .b_attribution { color: var(--sx-muted) !important; }
        #b_results .b_algo a, #b_results .b_algo a * { color: var(--sx-link) !important; opacity: 1 !important; }
        #b_results .b_algo a cite, #b_results .b_algo a .tptxt { color: var(--sx-muted) !important; }
        #b_context, #b_context *:not(img):not(svg) { opacity: 1 !important; }
        #b_context, #b_context p, #b_context span, #b_context li, #b_context a { color: var(--sx-text) !important; }

        body, #b_header, #b_content, #b_results, #b_results > li, .b_scopebar, #b_footer, footer,
        #b_context, .b_pag, .b_ans, .b_algo, .b_ad, #b_copilot_search, .qna_body, .b_rc {
          background-color: var(--sx-bg) !important;
          color: var(--sx-text) !important;
        }
        #b_header { border-bottom: 1px solid var(--sx-border) !important; }
        .b_searchboxForm, #sb_form {
          background-color: var(--sx-input) !important;
          border: 1px solid var(--sx-border) !important;
          box-shadow: none !important;
        }
        .b_searchboxForm:focus-within { border-color: var(--sx-focus) !important; }
        #sb_form_q { color: var(--sx-text) !important; background: transparent !important; caret-color: var(--sx-text) !important; }
        .b_algo h2 a, #b_results h2 a { color: var(--sx-link) !important; }
        .b_caption p, .b_snippet, .b_lineclamp2, .b_lineclamp3 { color: var(--sx-soft) !important; }
        cite, .b_attribution cite { color: var(--sx-muted) !important; }
        #b_context .b_ans, #b_context .b_entityTP, .b_ans .b_vList li, .qna_body, .b_rc, .b_pag a.sb_pagS {
          background-color: var(--sx-card) !important;
          border-color: var(--sx-border) !important;
          color: var(--sx-text) !important;
        }
        .b_scopebar a, .b_scopebar .b_active a { color: var(--sx-text) !important; }
        .b_logoArea, #b_logo { width: auto !important; min-width: 118px !important; overflow: visible !important; }
        img, video, canvas, iframe { filter: none !important; }
      `;
  const CSS_BRAVE = `
        :root, html[data-theme] {
          --color-page-background: var(--sx-bg) !important;
          --color-container-background: var(--sx-card) !important;
          --color-searchbar-background: var(--sx-input) !important;
          --color-text-primary: var(--sx-text) !important;
          --color-text-secondary: var(--sx-soft) !important;
          --color-text-tertiary: var(--sx-muted) !important;
          --color-divider-subtle: var(--sx-border) !important;
          --color-link-default: var(--sx-link) !important;
        }
        body, header, main, footer, #results, #sidebar, .main-content, .search-header, .tabs, .footer {
          background-color: var(--sx-bg) !important;
          color: var(--sx-text) !important;
        }
        header, .search-header { border-bottom: 1px solid var(--sx-border) !important; }
        #searchform, #searchbox, .search-box-wrapper, form[role="search"] {
          background-color: var(--sx-input) !important;
          border-color: var(--sx-border) !important;
          color: var(--sx-text) !important;
        }
        #searchbox, input[type="search"], input[type="text"] {
          color: var(--sx-text) !important;
          background: transparent !important;
          caret-color: var(--sx-text) !important;
        }
        .snippet, .card, .infobox, .summarizer, [data-type="infobox"], #summarizer-container {
          background-color: var(--sx-card) !important;
          border-color: var(--sx-border) !important;
          color: var(--sx-text) !important;
        }
        .snippet-title, .result-header a, h2 a, h3 a { color: var(--sx-link) !important; }
        .snippet-description, .snippet p { color: var(--sx-soft) !important; }
        .snippet-url, cite, .netloc { color: var(--sx-muted) !important; }
        img, video, canvas, iframe { filter: none !important; }
      `;
  const CSS_ECOSIA = `
        :root, html[data-theme] {
          --color-background-primary: var(--sx-bg) !important;
          --color-background-secondary: var(--sx-card) !important;
          --color-background-elevation-1: var(--sx-card) !important;
          --color-background-elevation-2: var(--sx-pill) !important;
          --color-text-primary: var(--sx-text) !important;
          --color-text-secondary: var(--sx-soft) !important;
          --color-border-primary: var(--sx-border) !important;
        }
        body, header, main, footer, [data-test-id="layout-header"], [data-test-id="mainline"],
        .mainline, .mainline-results, .sidebar, .footer {
          background-color: var(--sx-bg) !important;
          color: var(--sx-text) !important;
        }
        [data-test-id="layout-header"], header { border-bottom: 1px solid var(--sx-border) !important; }
        [data-test-id="search-form"], .search-form, form[role="search"] {
          background-color: var(--sx-input) !important;
          border-color: var(--sx-border) !important;
          color: var(--sx-text) !important;
        }
        [data-test-id="search-form-input"], input[type="search"], input[type="text"] {
          color: var(--sx-text) !important;
          background: transparent !important;
          caret-color: var(--sx-text) !important;
        }
        [data-test-id="result"], .result, .card, .entity-card {
          background-color: var(--sx-card) !important;
          border-color: var(--sx-border) !important;
          color: var(--sx-text) !important;
        }
        [data-test-id="result-title"], .result__title, h2 a, h3 a { color: var(--sx-link) !important; }
        [data-test-id="result-snippet"], .result__snippet { color: var(--sx-soft) !important; }
        [data-test-id="result-link"], .result__link { color: var(--sx-muted) !important; }
        img, video, canvas, iframe { filter: none !important; }
      `;
  const CSS_STARTPAGE = `
      :root, body[data-theme] {
        --color-bg: var(--sx-bg) !important;
        --color-surface: var(--sx-card) !important;
        --color-text: var(--sx-text) !important;
        --color-text-secondary: var(--sx-soft) !important;
        --color-border: var(--sx-border) !important;
      }
      body, header, main, footer, .header, .layout-web, .mainline-results, .sidebar-results, .filters, .footer {
        background-color: var(--sx-bg) !important;
        color: var(--sx-text) !important;
      }
      .header, .search-header { border-bottom: 1px solid var(--sx-border) !important; }
      .search-form__form, #search, form[role="search"] {
        background-color: var(--sx-input) !important;
        border: 1px solid var(--sx-border) !important;
        color: var(--sx-text) !important;
      }
      #q, input[type="search"], input[type="text"] {
        color: var(--sx-text) !important;
        background: transparent !important;
        caret-color: var(--sx-text) !important;
      }
      .w-gl__result, .card, .sp-card, .sidebar-results section {
        background-color: var(--sx-card) !important;
        border-color: var(--sx-border) !important;
        color: var(--sx-text) !important;
      }
      .w-gl__result-title, h2 a, h3 a { color: var(--sx-link) !important; }
      .w-gl__description { color: var(--sx-soft) !important; }
      .w-gl__result-url, cite { color: var(--sx-muted) !important; }
      img, video, canvas, iframe { filter: none !important; }
    `;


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


  // ---------------------------------------------------------------- adaptateurs
  const IS_FRAME = (function () { try { return window.top !== window.self; } catch (_) { return true; } })();
  const host = (location.hostname || "").toLowerCase();
  if (!host || host === "stryx.localhost") return;

  const GOOGLE_NON_SEARCH = /^(mail|docs|drive|accounts|calendar|maps|meet|photos|play|studio|cloud|console|myaccount|news|translate|sites|classroom|contacts|keep|chat|business|support|developers|firebase|colab|lens)\./;

  function qp(name) {
    try { return new URLSearchParams(location.search).get(name) || ""; } catch (_) { return ""; }
  }

  const ENGINES = [
    {
      id: "google",
      detect: () => /(^|\.)google\.[a-z.]+$/.test(host) && !GOOGLE_NON_SEARCH.test(host)
        && /^\/(search|webhp|imghp)?$/.test(location.pathname.replace(/\/+$/, "") || "/"),
      mode: () => {
        const udm = qp("udm"), tbm = qp("tbm");
        if (udm === "50") return "ai";
        if (udm === "2" || tbm === "isch") return "images";
        if (udm === "7" || tbm === "vid") return "video";
        if (udm === "12" || tbm === "nws") return "news";
        if (udm === "28" || tbm === "shop") return "shopping";
        return "web";
      },
      css: () => CSS_GOOGLE_VARS,
      classic: () => CSS_GOOGLE_CLASSIC,
      logoSel: "#logo, a#logo, .logo a, .logocont a, #searchform a[href*='/webhp'], a[title*='Google Home' i], a[title*='accueil Google' i], a[aria-label*='Google Home' i], a[aria-label*='accueil Google' i], a[aria-label='Google'][href*='/'], header a[href='/?'], header a[href^='/webhp']",
      heroSel: ".k1zIA, .L3eUgb .o3j99.LLD4me",
      heroFallback: "svg.lnXdpd, img.lnXdpd, img#hplogo",
      isHome: () => location.pathname === "/" || location.pathname === "/webhp" || (!qp("q") && !qp("udm")),
      inlineMaxW: 180, inlineMaxH: 68
    },
    { id: "ddg", detect: () => /(^|\.)duckduckgo\.com$/.test(host),
      mode: () => qp("ia") === "chat" ? "ai"
        : qp("iax") === "images" || qp("ia") === "images" ? "images" : qp("iar") === "news" ? "news" : "web",
      css: () => CSS_DDG, logoSel: ".header__logo-wrap, [data-testid='header-logo'], #logo_homepage_link",
      heroSel: "#logo_homepage_link", isHome: () => !qp("q") },
    { id: "bing", detect: () => /(^|\.)bing\.com$/.test(host),
      mode: () => /^\/images/.test(location.pathname) ? "images" : /^\/videos/.test(location.pathname) ? "video"
        : /^\/(chat|copilotsearch)/.test(location.pathname) || qp("showconv") === "1" ? "ai" : /^\/news/.test(location.pathname) ? "news" : "web",
      css: () => CSS_BING, logoSel: ".b_logoArea, #b_logo, .hp_logo", heroSel: ".hp_logo", isHome: () => !qp("q") },
    { id: "brave", detect: () => /^search\.brave\.com$/.test(host),
      mode: () => /^\/ask/.test(location.pathname) || qp("summary") === "1" ? "ai" : /^\/images/.test(location.pathname) ? "images"
        : /^\/videos/.test(location.pathname) ? "video" : /^\/news/.test(location.pathname) ? "news" : "web",
      css: () => CSS_BRAVE, logoSel: "a[href='/'] svg, .brand-logo, .header-logo", isHome: () => !qp("q") },
    { id: "ecosia", detect: () => /(^|\.)ecosia\.org$/.test(host),
      mode: () => /^\/(chat|ai)/.test(location.pathname) ? "ai" : /^\/images/.test(location.pathname) ? "images" : "web",
      css: () => CSS_ECOSIA, logoSel: "[data-test-id='header-logo'], .header__logo, .main-header__logo", isHome: () => !qp("q") },
    { id: "startpage", detect: () => /(^|\.)startpage\.com$/.test(host),
      mode: () => qp("cat") === "pics" ? "images" : qp("cat") === "video" ? "video" : qp("cat") === "news" ? "news" : "web",
      css: () => CSS_STARTPAGE, logoSel: ".sp-header__logo, .header-logo, .search-header__logo", isHome: () => !qp("query") }
  ];

  const engine = ENGINES.find((e) => { try { return e.detect(); } catch (_) { return false; } }) || null;
  const isDDG = !!engine && engine.id === "ddg";
  const isSearchEngine = !!engine;

  function currentMode() { try { return engine ? engine.mode() : ""; } catch (_) { return "web"; } }

  function isDarkWhitelisted() {
    const list = currentCfg.darkModeWhitelist || [];
    return list.some((d) => {
      const dl = String(d || "").toLowerCase();
      return dl && (host === dl || host.endsWith("." + dl));
    });
  }

  // ---------------------------------------------------------------- styles
  let ownMutation = false;
  let observer = null;
  let reappendBudget = 40;
  function safeMountStyle(id, css) {
    const parent = document.head || document.documentElement;
    if (!parent) { requestAnimationFrame(() => safeMountStyle(id, css)); return; }
    let el = document.getElementById(id);
    ownMutation = true;
    if (!el) { el = document.createElement("style"); el.id = id; }
    if (el.textContent !== css) el.textContent = css;
    if (el.parentElement !== parent || parent.lastElementChild !== el) parent.appendChild(el);
    ownMutation = false;
    if (observer) observer.takeRecords();
  }
  function removeStyle(id) {
    const el = document.getElementById(id);
    if (el) { el.remove(); if (observer) observer.takeRecords(); }
  }

  // Google suit prefers-color-scheme : si le webview est en sombre et la palette sombre, on laisse le theme NATIF
  // (panneaux IA, puces de citation corrects). Bing NE le suit PAS (reste blanc) -> toujours le mode palette pour Bing.
  function prefersDark() {
    try { return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches); } catch (_) { return false; }
  }
  function useNativeTheme() {
    if (!engine || engine.id !== "google") return false;
    if (currentCfg.forcePalette) return false;
    return (activePalette().scheme === "dark") === prefersDark();
  }

  function paletteVars(accent) {
    const pal = activePalette();
    const isLight = pal.scheme === "light";
    const a = String(accent || "").toLowerCase();
    const link = (a && a !== "#ffffff" && a !== "#141519") ? accent : pal.link;
    const focus = isLight ? "#141519" : (accent || "#ffffff");
    const ai = isLight ? "#f4f6fb" : pal.card;
    return `:root {
      color-scheme: ${pal.scheme} !important;
      --sx-bg:${pal.bg}; --sx-card:${pal.card}; --sx-input:${pal.input}; --sx-border:${pal.border};
      --sx-text:${pal.text}; --sx-soft:${pal.soft}; --sx-muted:${pal.muted}; --sx-logo:${pal.logo};
      --sx-link:${link}; --sx-pill:${pal.pill}; --sx-hover:${pal.hover}; --sx-ai:${ai}; --sx-focus:${focus};
    }
    html, body { background-color: var(--sx-bg) !important; color: var(--sx-text) !important; }
    [data-stryx-logo="1"], [data-stryx-logo="1"] svg { color: var(--sx-logo) !important; }`;
  }

  // Mode IA : sobre, base uniquement sur variables natives et elements generiques
  const CSS_VISITED = `
    a:visited:not([data-stryx-swapped]) { color: color-mix(in srgb, var(--sx-link) 72%, var(--sx-text)) !important; }
  `;
  const CSS_AI_SAFE = `
    textarea, input[type="text"], input[type="search"], [contenteditable="true"], [role="textbox"] { color: var(--sx-text) !important; caret-color: var(--sx-text) !important; }
    ::placeholder { color: var(--sx-muted) !important; opacity: 1 !important; }
    a { color: var(--sx-link); }
    img, video, canvas, picture, svg image { filter: none !important; }
  `;

  // ---------------------------------------------------------------- logos
  const SVG_NS = "http://www.w3.org/2000/svg";
  function makeSvg(viewBox, w, h, paths) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");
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

  function buildStryxLogoNode(large, markOnly) {
    const wrap = document.createElement(large ? "div" : "span");
    wrap.className = large ? "stryx-hero-brand" : "stryx-inline-brand";
    wrap.setAttribute("data-stryx-logo", "1");
    if (markOnly) {
      wrap.style.cssText = "display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;user-select:none;";
      wrap.appendChild(makeSvg("0 0 64 64", 28, 28, MARK_PATHS));
    } else if (large) {
      wrap.style.cssText = "display:flex;flex-direction:column;align-items:center;gap:14px;margin:0 auto 22px;padding:10px 0;user-select:none;";
      wrap.appendChild(makeSvg("0 0 64 64", 54, 54, MARK_PATHS));
      wrap.appendChild(makeSvg("0 0 380 56", 240, 36, WORD_PATHS));
    } else {
      wrap.style.cssText = "display:inline-flex;align-items:center;gap:7px;vertical-align:middle;text-decoration:none;padding:2px 4px;white-space:nowrap;overflow:visible;";
      wrap.appendChild(makeSvg("0 0 64 64", 19, 19, MARK_PATHS));
      wrap.appendChild(makeSvg("0 0 380 56", 78, 12, WORD_PATHS));
    }
    return wrap;
  }

  function replaceElementWithLogo(el, large, markOnly) {
    if (!el || el.dataset.stryxSwapped === "1") return;
    if (el.querySelector && el.querySelector("[data-stryx-logo]")) { el.dataset.stryxSwapped = "1"; return; }
    el.dataset.stryxSwapped = "1";
    while (el.firstChild) el.removeChild(el.firstChild);
    el.appendChild(buildStryxLogoNode(large, markOnly));
    const set = (k, v) => el.style.setProperty(k, v, "important");
    set("display", large ? "flex" : "inline-flex");
    set("align-items", "center");
    set("justify-content", large ? "center" : "flex-start");
    set("overflow", "visible");
    set("text-decoration", "none");
    set("position", "relative");
    set("z-index", "20");
    if (markOnly) { set("width", "auto"); set("min-width", "0"); set("max-width", "none"); }
    else if (!large) { set("width", "auto"); set("min-width", "116px"); set("max-width", "none"); set("padding-left", "6px"); }
  }

  // Un logo dont le noeud a ete re-rendu par le site perd son contenu : on le detecte et on re-swappe
  function logoStillPresent(el) { return !!(el && el.querySelector && el.querySelector("[data-stryx-logo]")); }

  // Filet de securite : trouve le logo d'en-tete par heuristique (lien vers la racine, avec svg/img, en haut a gauche)
  const ROOT_PATHS = /^\/(webhp|home|sp\/home|sp)?\/?$/i;
  function swapHeaderLogoHeuristic() {
    const anchors = Array.from(document.querySelectorAll("a[href]")).slice(0, 60);
    for (const a of anchors) {
      if (a.dataset.stryxSwapped === "1" && logoStillPresent(a)) continue;
      if (a.dataset.stryxSwapped === "1") delete a.dataset.stryxSwapped;
      if (!a.querySelector("svg, img")) continue;
      let u;
      try { u = new URL(a.getAttribute("href"), location.href); } catch (_) { continue; }
      if (u.hostname !== location.hostname && !(engine.id === "google" && /(^|\.)google\./.test(u.hostname))) continue;
      if (/(^|[?&])(q|query|udm|tbm)=/i.test(u.search)) continue;
      const relaxed = engine.id === "startpage" || engine.id === "brave";
      const r = a.getBoundingClientRect();
      if (relaxed) {
        if (r.width < 60 || r.width > 220 || r.height < 12 || r.height > 72 || r.top < -2 || r.top > 130 || r.left > 200) continue;
        if (a.closest && a.closest("form")) continue;
      } else {
        if (!ROOT_PATHS.test(u.pathname)) continue;
        if (r.width < 18 || r.width > 220 || r.height < 12 || r.height > 72 || r.top < -2 || r.top > 130 || r.left > 300) continue;
      }
      replaceElementWithLogo(a, false, r.width < 72);
    }
  }

  function swapLogos() {
    if (!engine || !currentCfg.stryxGoogleStyle) return;
    try { swapHeaderLogoHeuristic(); } catch (_) {}
    const mode = currentMode();
    const wide = engine.id === "google" ? engine.inlineMaxW : 9999;
    const high = engine.id === "google" ? engine.inlineMaxH : 9999;
    document.querySelectorAll(engine.logoSel).forEach((el) => {
      if (el.dataset.stryxSwapped === "1" && !logoStillPresent(el)) delete el.dataset.stryxSwapped;
      if (engine.id === "google") {
        if (el.closest(".k1zIA")) return;
        const r = el.getBoundingClientRect();
        if (!(r.width > 0 && r.width <= wide && r.height <= high)) return;
      }
      let target = el;
      if (engine.id === "brave" && el.tagName.toLowerCase() === "svg") target = el.parentElement;
      const large = engine.id === "ddg" ? (el.id === "logo_homepage_link" || !!el.closest(".header-wrap--home"))
        : engine.id === "bing" ? el.classList.contains("hp_logo") : false;
      if (target) replaceElementWithLogo(target, large);
    });
    if (engine.heroSel && engine.id === "google" && engine.isHome() && mode === "web") {
      const hero = document.querySelector(engine.heroSel);
      if (hero) {
        if (hero.dataset.stryxSwapped === "1" && !logoStillPresent(hero)) delete hero.dataset.stryxSwapped;
        replaceElementWithLogo(hero, true);
      } else {
        const img = document.querySelector(engine.heroFallback);
        if (img && img.parentElement) {
          if (img.parentElement.dataset.stryxSwapped === "1" && !logoStillPresent(img.parentElement)) delete img.parentElement.dataset.stryxSwapped;
          replaceElementWithLogo(img.parentElement, true);
        }
      }
    }
  }

  // ---------------------------------------------------------------- mode sombre universel
  function bgLuminance(el) {
    if (!el) return null;
    try {
      const cs = getComputedStyle(el);
      const m = (cs.backgroundColor || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return null;
      const a = m[4] !== undefined ? parseFloat(m[4]) : 1;
      if (a < 0.15) return null;
      return 0.2126 * (+m[1] / 255) + 0.7152 * (+m[2] / 255) + 0.0722 * (+m[3] / 255);
    } catch (_) { return null; }
  }

  function pageLooksAlreadyDark() {
    const bodyLum = bgLuminance(document.body);
    if (bodyLum !== null) return bodyLum < 0.38;
    const htmlLum = bgLuminance(document.documentElement);
    if (htmlLum !== null) return htmlLum < 0.38;
    const mainLum = bgLuminance(document.querySelector("main, #app, #root, #__next, ytd-app"));
    if (mainLum !== null) return mainLum < 0.38;
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta && /dark/i.test(meta.content || "") && !/light/i.test(meta.content || "")) return true;
    return false;
  }

  function applyDarkMode() {
    const wantDark = activePalette().scheme === "dark";
    if (!wantDark || isSearchEngine || IS_FRAME) { removeStyle("stryx-universal-dark"); return; }
    if (!document.body) { safeMountStyle("stryx-universal-dark", ":root { color-scheme: dark !important; }"); return; }
    if (pageLooksAlreadyDark()) { safeMountStyle("stryx-universal-dark", ":root { color-scheme: dark !important; }"); return; }
    safeMountStyle("stryx-universal-dark", `
      :root { color-scheme: dark !important; background: #0e1117 !important; }
      html { background: #0e1117 !important; filter: invert(0.91) hue-rotate(180deg) !important; }
      body { background-color: #ffffff; }
      img, video, picture, canvas, iframe, embed, object, svg image, [style*="background-image"] {
        filter: invert(1) hue-rotate(180deg) !important;
      }
    `);
  }

  function keepStylesLast() {
    const parent = document.head || document.documentElement;
    if (!parent || reappendBudget <= 0) return;
    ["stryx-search-theme", "stryx-search-theme-classic"].forEach((id) => {
      const el = document.getElementById(id);
      if (el && parent.lastElementChild !== el && parent.contains(el)) {
        reappendBudget--;
        parent.appendChild(el);
        if (observer) observer.takeRecords();
      }
    });
  }

  // ---------------------------------------------------------------- application
  let lastSig = "";
  function applyAll(force) {
    try {
      const accent = currentCfg.accent || "#ffffff";
      const pal = activePalette();
      const mode = currentMode();
      const native = isSearchEngine && useNativeTheme();
      const sig = [location.href, pal.bg, accent, currentCfg.stryxGoogleStyle, mode, native].join("|");
      const root = document.documentElement;

      if (isSearchEngine && currentCfg.stryxGoogleStyle && root) {
        if (root.getAttribute("data-stryx-engine") !== engine.id) root.setAttribute("data-stryx-engine", engine.id);
        if (root.getAttribute("data-stryx-mode") !== mode) root.setAttribute("data-stryx-mode", mode);

        if (isDDG && !document.cookie.includes(pal.scheme === "dark" ? "ae=d" : "ae=-1")) {
          try { document.cookie = `${pal.scheme === "dark" ? "ae=d" : "ae=-1"}; path=/; domain=.duckduckgo.com; max-age=31536000`; } catch (_) {}
        }
        if (engine.id === "brave" || engine.id === "ecosia" || engine.id === "startpage") {
          if (root.getAttribute("data-theme") !== pal.scheme) root.setAttribute("data-theme", pal.scheme);
          if (engine.id === "startpage" && document.body && document.body.getAttribute("data-theme") !== pal.scheme) document.body.setAttribute("data-theme", pal.scheme);
        }

        if (force || sig !== lastSig) {
          const aiLike = mode === "ai";
          if (native) {
            safeMountStyle("stryx-search-theme", `:root { color-scheme: ${pal.scheme} !important; --sx-logo: ${pal.logo}; }
              [data-stryx-logo="1"], [data-stryx-logo="1"] svg { color: ${pal.logo} !important; }`);
            removeStyle("stryx-search-theme-classic");
          } else {
            safeMountStyle("stryx-search-theme", paletteVars(accent) + CSS_VISITED + (engine.css ? engine.css() : "") + (aiLike ? CSS_AI_SAFE : ""));
            if (engine.classic && !aiLike) safeMountStyle("stryx-search-theme-classic", engine.classic());
            else removeStyle("stryx-search-theme-classic");
          }
          lastSig = sig;
        }
        keepStylesLast();
        swapLogos();
      } else {
        removeStyle("stryx-search-theme");
        removeStyle("stryx-search-theme-classic");
        if (root) { root.removeAttribute("data-stryx-engine"); root.removeAttribute("data-stryx-mode"); }
        lastSig = "";
      }
      applyDarkMode();
    } catch (e) { /* ne jamais casser la page */ }
  }

  // ---------------------------------------------------------------- reactivite (SPA + rendu tardif)
  let scheduled = false;
  function schedule(force) {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; applyAll(!!force); });
  }

  function hookHistory() {
    if (window.__STRYX_HISTORY_HOOKED) return;
    window.__STRYX_HISTORY_HOOKED = true;
    ["pushState", "replaceState"].forEach((fn) => {
      const orig = history[fn];
      if (typeof orig !== "function") return;
      history[fn] = function () {
        const ret = orig.apply(this, arguments);
        setTimeout(() => schedule(true), 0);
        setTimeout(() => schedule(true), 400);
        return ret;
      };
    });
    window.addEventListener("popstate", () => { schedule(true); setTimeout(() => schedule(true), 400); });
    window.addEventListener("hashchange", () => schedule(true));
    window.addEventListener("pageshow", () => schedule(true));
  }

  function startObserver() {
    if (observer || !document.documentElement || !isSearchEngine) return;
    observer = new MutationObserver(() => { if (!ownMutation) schedule(false); });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  window.__stryxApplyConfig = function (nextCfg) {
    currentCfg = Object.assign({}, currentCfg, nextCfg || {});
    applyAll(true);
  };

  hookHistory();
  applyAll(true);
  startObserver();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { applyAll(true); startObserver(); }, { once: true });
  }
  window.addEventListener("load", () => setTimeout(() => applyAll(true), 150), { once: true });
  try {
    const mq = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)");
    if (mq && mq.addEventListener) mq.addEventListener("change", () => schedule(true));
  } catch (_) {}
  document.addEventListener("visibilitychange", () => { if (!document.hidden) schedule(true); });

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
