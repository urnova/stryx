(function () {
  if (window.__STRYX_INJECTED) return;
  window.__STRYX_INJECTED = true;

  const cfg = window.__STRYX_CFG || {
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

  // Forward browser keyboard shortcuts to native Rust shell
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

  const host = (location.hostname || "").toLowerCase();
  const isInternal = host === "stryx.localhost";
  if (isInternal) return;

  const isGoogle = /(^|\.)google\.[a-z.]+$/.test(host) && !host.startsWith("mail.") && !host.startsWith("docs.") && !host.startsWith("drive.") && !host.startsWith("accounts.") && !host.startsWith("calendar.") && !host.startsWith("maps.");
  const isDDG = /(^|\.)duckduckgo\.com$/.test(host);
  const isBrave = /^search\.brave\.com$/.test(host);
  const isBing = /(^|\.)bing\.com$/.test(host);

  const STRYX_LOGO_HTML = `
    <span class="stryx-injected-brand" style="display:inline-flex;align-items:center;gap:8px;color:#ffffff;text-decoration:none;vertical-align:middle;">
      <svg viewBox="0 0 64 64" width="22" height="22" fill="none" style="flex-shrink:0">
        <path d="M8 14L27.5 14L22.5 29L30 49L20.5 49L8 14Z" fill="currentColor"/>
        <path d="M56 14L36.5 14L41.5 29L34 49L43.5 49L56 14Z" fill="currentColor"/>
        <path d="M32 23L36.5 34L32 45L27.5 34L32 23Z" fill="currentColor" opacity="0.92"/>
      </svg>
      <svg viewBox="0 0 380 56" width="84" height="13" fill="none" style="display:block">
        <path d="M12 6H64L59 16H19C15.5 16 14 17.6 14 19.8C14 22 15.6 23.2 19.5 23.2H47C56.5 23.2 62 28.4 62 36.8C62 45.2 55.6 50 45.2 50H2L7 40H44.5C48.8 40 50.8 38.6 50.8 36.4C50.8 34.1 48.8 32.8 44.5 32.8H18.5C8.5 32.8 3 27.6 3 19.6C3 11.4 8.5 6 12 6Z" fill="currentColor"/>
        <path d="M74 6H140L135 16H112.5V50H100.5V16H69L74 6Z" fill="currentColor"/>
        <path d="M150 6H197C207.8 6 214.5 12 214.5 21.2C214.5 28.4 210 33.4 202.8 35.4L215.5 50H200.5L189.2 36.2H162V50H150V6ZM162 15.8V26.8H194.2C199.4 26.8 202.4 24.7 202.4 21.2C202.4 17.8 199.4 15.8 194.2 15.8H162Z" fill="currentColor"/>
        <path d="M222 6H236L255.5 27.8L275 6H289L261.5 35.8V50H249.5V35.8L222 6Z" fill="currentColor"/>
        <path d="M298 6H313.5L331.5 22.8L349.5 6H365L340 28L366.5 50H350.5L331.5 33.2L312.5 50H296.5L323 28L298 6Z" fill="currentColor"/>
      </svg>
    </span>`;

  const STRYX_HERO_LOGO_HTML = `
    <div class="stryx-hero-brand" style="display:flex;flex-direction:column;align-items:center;gap:14px;color:#fff;margin-bottom:20px;">
      <svg viewBox="0 0 64 64" width="52" height="52" fill="none">
        <path d="M8 14L27.5 14L22.5 29L30 49L20.5 49L8 14Z" fill="currentColor"/>
        <path d="M56 14L36.5 14L41.5 29L34 49L43.5 49L56 14Z" fill="currentColor"/>
        <path d="M32 23L36.5 34L32 45L27.5 34L32 23Z" fill="currentColor" opacity="0.92"/>
      </svg>
      <svg viewBox="0 0 380 56" width="230" height="34" fill="none">
        <path d="M12 6H64L59 16H19C15.5 16 14 17.6 14 19.8C14 22 15.6 23.2 19.5 23.2H47C56.5 23.2 62 28.4 62 36.8C62 45.2 55.6 50 45.2 50H2L7 40H44.5C48.8 40 50.8 38.6 50.8 36.4C50.8 34.1 48.8 32.8 44.5 32.8H18.5C8.5 32.8 3 27.6 3 19.6C3 11.4 8.5 6 12 6Z" fill="currentColor"/>
        <path d="M74 6H140L135 16H112.5V50H100.5V16H69L74 6Z" fill="currentColor"/>
        <path d="M150 6H197C207.8 6 214.5 12 214.5 21.2C214.5 28.4 210 33.4 202.8 35.4L215.5 50H200.5L189.2 36.2H162V50H150V6ZM162 15.8V26.8H194.2C199.4 26.8 202.4 24.7 202.4 21.2C202.4 17.8 199.4 15.8 194.2 15.8H162Z" fill="currentColor"/>
        <path d="M222 6H236L255.5 27.8L275 6H289L261.5 35.8V50H249.5V35.8L222 6Z" fill="currentColor"/>
        <path d="M298 6H313.5L331.5 22.8L349.5 6H365L340 28L366.5 50H350.5L331.5 33.2L312.5 50H296.5L323 28L298 6Z" fill="currentColor"/>
      </svg>
    </div>`;

  function injectStyle(id, css) {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement("style");
      el.id = id;
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = css;
  }

  function applySearchTheme() {
    if (!cfg.stryxGoogleStyle) return;
    const accent = cfg.accent || "#ffffff";
    if (isGoogle || isDDG || isBrave || isBing) {
      injectStyle("stryx-search-theme", `
        :root { color-scheme: dark !important; }
        html, body, #searchform, .sfbg, .appbar, #hdtbSum, .yg51vc, #cnt, #rcnt, #center_col, #rhs, .fbar, #fbar, header, .header-wrap {
          background: #07090d !important;
          background-color: #07090d !important;
          color: #eef1f6 !important;
        }
        .RNNXgb, form[role="search"] > div > div, .search__input, #sb_form {
          background: #10151f !important;
          border: 1px solid rgba(255,255,255,0.12) !important;
          box-shadow: none !important;
          border-radius: 999px !important;
        }
        .RNNXgb:focus-within {
          border-color: ${accent} !important;
        }
        a, a h3, .LC20lb, h3.LC20lb {
          color: ${accent === "#ffffff" ? "#a5c3ff" : accent} !important;
        }
        a:visited, a:visited h3 {
          color: #c4b5fd !important;
        }
        .VwiC3b, .st, cite, span, p, div {
          color: inherit;
        }
        .MBeuO, .VuuXrf {
          color: #e2e8f0 !important;
        }
        .VwiC3b {
          color: #9aa3b2 !important;
        }
        .g, .MjjYud > div, .card-section, .osrp-blk, [data-snf] {
          border-color: rgba(255,255,255,0.06) !important;
        }
        .sfbg, .yg51vc, #hdtb, .hdtb-mitem {
          border-bottom-color: rgba(255,255,255,0.07) !important;
        }
      `);
    }

    const swapLogo = () => {
      if (isGoogle) {
        const headerLogo = document.querySelector("#logo, a.logo, .logo a");
        if (headerLogo && !headerLogo.dataset.stryxSwapped) {
          headerLogo.dataset.stryxSwapped = "1";
          headerLogo.innerHTML = STRYX_LOGO_HTML;
          headerLogo.style.display = "inline-flex";
          headerLogo.style.alignItems = "center";
        }
        if (location.pathname === "/" || location.pathname === "/webhp") {
          const heroLogo = document.querySelector("svg.lnXdpd, img.lnXdpd, .k1zIA");
          if (heroLogo && !heroLogo.dataset.stryxSwapped) {
            heroLogo.dataset.stryxSwapped = "1";
            const wrap = document.createElement("div");
            wrap.innerHTML = STRYX_HERO_LOGO_HTML;
            heroLogo.replaceWith(wrap.firstElementChild);
          }
        }
      } else if (isDDG) {
        const logo = document.querySelector(".header__logo-wrap, #logo_homepage_link");
        if (logo && !logo.dataset.stryxSwapped) {
          logo.dataset.stryxSwapped = "1";
          logo.innerHTML = STRYX_LOGO_HTML;
        }
      }
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", swapLogo, { once: true });
    } else {
      swapLogo();
    }
    const mo = new MutationObserver(swapLogo);
    mo.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => mo.disconnect(), 8000);
  }

  function applyUniversalDark() {
    if (!cfg.universalDarkMode || isGoogle || isDDG || isBrave || isBing) return;
    injectStyle("stryx-universal-dark", `
      html { filter: invert(0.92) hue-rotate(180deg) !important; background: #111 !important; }
      img, video, picture, canvas, svg image, [style*="background-image"] {
        filter: invert(1) hue-rotate(180deg) !important;
      }
    `);
  }

  applySearchTheme();
  applyUniversalDark();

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
      .map(el => ({ tag: el.tagName.toLowerCase(), text: (el.innerText || "").trim() }))
      .filter(item => item.text.length > 20);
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
            ? "border-left:3px solid " + (cfg.accent || "#fff") + ";padding-left:16px;color:#cbd5e1;margin:18px 0;font-style:italic;"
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

