(function () {
  // Always guard re-injection while allowing live config updates
  let currentCfg = window.__STRYX_CFG || {
    stryxGoogleStyle: true,
    universalDarkMode: false,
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
      else if (ctrl && !e.shiftKey && k === "r") { e.preventDefault(); send("reload"); }
      else if (ctrl && !e.shiftKey && k === "d") { e.preventDefault(); send("toggle_bookmark"); }
      else if (ctrl && !e.shiftKey && k === "h") { e.preventDefault(); send("toggle_panel", { mode: "history" }); }
      else if (ctrl && !e.shiftKey && k === "j") { e.preventDefault(); send("toggle_panel", { mode: "downloads" }); }
      else if (ctrl && k === "tab") { e.preventDefault(); send("cycle_tab", { reverse: !!e.shiftKey }); }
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

  // Safe DOM style injection (never crashes at document_start when head/documentElement is null!)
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
    // Keep at end of <head> so site CSS never overrides STRYX theme
    parent.appendChild(el);
  }

  function removeStyle(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
  }

  // 100% Trusted Types Safe SVG DOM builder (ZERO innerHTML — bypasses Google CSP cleanly!)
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
      if (p.op) path.setAttribute("opacity", p.op);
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
      wrap.style.cssText = "display:flex;flex-direction:column;align-items:center;gap:14px;color:#fff;margin:0 auto 22px;padding:12px 0;user-select:none;";
      wrap.appendChild(makeSvg("0 0 64 64", 54, 54, MARK_PATHS));
      wrap.appendChild(makeSvg("0 0 380 56", 240, 36, WORD_PATHS));
    } else {
      wrap.style.cssText = "display:inline-flex;align-items:center;gap:8px;color:#fff;vertical-align:middle;text-decoration:none;padding:2px 4px;";
      wrap.appendChild(makeSvg("0 0 64 64", 22, 22, MARK_PATHS));
      wrap.appendChild(makeSvg("0 0 380 56", 88, 13, WORD_PATHS));
    }
    return wrap;
  }

  function replaceElementWithLogo(el, large) {
    if (!el || el.dataset.stryxSwapped === "1") return;
    el.dataset.stryxSwapped = "1";
    while (el.firstChild) el.removeChild(el.firstChild);
    el.appendChild(buildStryxLogoNode(large));
    el.style.display = large ? "flex" : "inline-flex";
    el.style.alignItems = "center";
    el.style.justifyContent = large ? "center" : "flex-start";
    el.style.textDecoration = "none";
  }

  function buildSearchCss(accent) {
    const linkCol = accent === "#ffffff" ? "#93b4ff" : accent;
    return `
      :root {
        color-scheme: dark !important;
        --COEmY: #eef1f6 !important;
        --XHdtJb: #07090d !important;
        --xhUGwc: #07090d !important;
        --bbQxAb: #9aa3b2 !important;
        --IXoxUe: #8b95a7 !important;
        --JKqx2: ${linkCol} !important;
        --YLNNHc: #f1f5f9 !important;
        --theme-bg-home: #07090d !important;
        --theme-bg-header: #07090d !important;
        --theme-bg-page: #07090d !important;
        --theme-col-txt-title: ${linkCol} !important;
        --theme-col-txt-snippet: #9aa3b2 !important;
        --theme-col-txt-url: #6ee7b7 !important;
        --color-page-background: #07090d !important;
      }
      html, body, main, #main, #cnt, #rcnt, #center_col, #rhs,
      #searchform, .sfbg, .appbar, #hdtbSum, #hdtb, .yg51vc, .fbar, #fbar,
      .header-wrap, #header_wrapper, .site-wrapper, .zci-wrapper, .serp__results,
      #b_header, #b_content, #b_results, .b_scopebar, footer, #b_footer,
      .layout, .main-page, .search-results, .results-list, .w-gl__result,
      #page, .search-home, .search-header {
        background: #07090d !important;
        background-color: #07090d !important;
        color: #eef1f6 !important;
      }
      /* Rounded obsidian search bar */
      .RNNXgb, form[role="search"] > div > div, .search__input, .searchbox_input__bEGm3,
      #sb_form, .search-form-input, .input-wrapper, .search-box, #searchbox {
        background: #10151f !important;
        background-color: #10151f !important;
        border: 1px solid rgba(255,255,255,0.14) !important;
        box-shadow: none !important;
        color: #f8fafc !important;
      }
      .RNNXgb:focus-within, #sb_form:focus-within, #searchbox:focus-within {
        border-color: ${accent} !important;
        box-shadow: 0 0 0 2px rgba(255,255,255,0.08) !important;
      }
      input[type="text"], input[type="search"], textarea.gLFyf {
        color: #f8fafc !important;
        caret-color: ${accent} !important;
      }
      /* Results cards subtle dark elevation */
      .MjjYud > div, #b_results > li.b_algo, article[data-testid="result"], .result, .snippet, .w-gl__result {
        background: transparent !important;
        border-color: rgba(255,255,255,0.07) !important;
      }
      a, a h3, .LC20lb, h3.LC20lb, [data-testid="result-title-a"], .b_algo h2 a, .result__a, .w-gl__result-title h3 {
        color: ${linkCol} !important;
      }
      a:visited, a:visited h3 { color: #c4b5fd !important; }
      .VwiC3b, .st, [data-result="snippet"], .b_caption p, .result__snippet, .w-gl__description {
        color: #9aa3b2 !important;
      }
      cite, .MBeuO, .VuuXrf, .result__url { color: #cbd5e1 !important; }
      .sfbg, .yg51vc, #hdtb, .header-wrap, #b_header {
        border-bottom: 1px solid rgba(255,255,255,0.07) !important;
      }
      /* Hide default brand doodles cleanly when swapped */
      [data-stryx-logo="1"] svg { color: #ffffff !important; }
    `;
  }

  function swapLogos() {
    if (!currentCfg.stryxGoogleStyle) return;
    if (isGoogle) {
      document.querySelectorAll("#logo, a#logo, .logo a, div.logo").forEach((el) => {
        if (!el.closest(".k1zIA")) replaceElementWithLogo(el, false);
      });
      if (location.pathname === "/" || location.pathname === "/webhp" || location.search === "") {
        const hero = document.querySelector(".k1zIA, .L3eUgb .o3j99.LLD4me");
        if (hero && hero.dataset.stryxSwapped !== "1") {
          replaceElementWithLogo(hero, true);
        } else {
          const img = document.querySelector("svg.lnXdpd, img.lnXdpd, img#hplogo");
          if (img && img.parentElement && img.parentElement.dataset.stryxSwapped !== "1") {
            replaceElementWithLogo(img.parentElement, true);
          }
        }
      }
    } else if (isDDG) {
      document.querySelectorAll(".header__logo-wrap, [data-testid='header-logo'], #logo_homepage_link, .js-logo-ddg").forEach((el) => {
        const isHome = el.id === "logo_homepage_link" || el.closest(".header-wrap--home");
        replaceElementWithLogo(el, !!isHome);
      });
    } else if (isBing) {
      document.querySelectorAll(".b_logoArea, #b_logo, .b_logo, .hp_logo").forEach((el) => {
        replaceElementWithLogo(el, el.classList.contains("hp_logo"));
      });
    } else if (isBrave) {
      document.querySelectorAll("a[href='/'] svg, .brand-logo, .header-logo").forEach((node) => {
        const target = node.tagName.toLowerCase() === "svg" ? node.parentElement : node;
        if (target && target.dataset.stryxSwapped !== "1") replaceElementWithLogo(target, false);
      });
    } else if (isEcosia) {
      document.querySelectorAll("[data-test-id='header-logo'], .header__logo, .main-header__logo, a[aria-label='Ecosia']").forEach((el) => {
        replaceElementWithLogo(el, false);
      });
    } else if (isStartpage) {
      document.querySelectorAll(".sp-header__logo, .header-logo, a.logo, .search-header__logo").forEach((el) => {
        replaceElementWithLogo(el, false);
      });
    }
  }

  let logoObserver = null;
  function applyAll() {
    const accent = currentCfg.accent || "#ffffff";
    if (isSearchEngine && currentCfg.stryxGoogleStyle) {
      safeMountStyle("stryx-search-theme", buildSearchCss(accent));
      swapLogos();
      if (!logoObserver && document.documentElement) {
        logoObserver = new MutationObserver(swapLogos);
        logoObserver.observe(document.documentElement, { childList: true, subtree: true });
        setTimeout(() => { if (logoObserver) { logoObserver.disconnect(); logoObserver = null; } }, 12000);
      }
    } else {
      removeStyle("stryx-search-theme");
    }

    if (currentCfg.universalDarkMode && !isSearchEngine) {
      safeMountStyle("stryx-universal-dark", `
        html { filter: invert(0.92) hue-rotate(180deg) !important; background: #111 !important; }
        img, video, picture, canvas, svg image, [style*="background-image"] {
          filter: invert(1) hue-rotate(180deg) !important;
        }
      `);
    } else {
      removeStyle("stryx-universal-dark");
    }
  }

  window.__stryxApplyConfig = function (nextCfg) {
    currentCfg = Object.assign({}, currentCfg, nextCfg || {});
    applyAll();
  };

  applyAll();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyAll, { once: true });
  }
  window.addEventListener("load", applyAll, { once: true });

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
