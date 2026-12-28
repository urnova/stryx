(function () {
  const send = window.STRYX_BRAND.send;
  document.getElementById("appMark").innerHTML = window.STRYX_BRAND.markSvg;
  const appIcon = document.getElementById("appIcon");
  const appTitle = document.getElementById("appTitle");
  appIcon.onerror = () => { appIcon.style.display = "none"; };

  window.__stryxAppMeta = function (meta) {
    if (!meta) return;
    if (meta.resolvedUiTheme) window.STRYX_BRAND.applyUiTheme(null, meta.resolvedUiTheme);
    appTitle.textContent = meta.name || "STRYX App";
    if (meta.domain) {
      appIcon.style.display = "";
      appIcon.src = `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(meta.domain)}`;
    }
  };

  document.getElementById("abBack").onclick = () => send("app_back");
  document.getElementById("abReload").onclick = () => send("app_reload");
  document.getElementById("abOpenBrowser").onclick = () => send("app_open_in_browser");
  document.getElementById("abUninstall").onclick = () => {
    if (confirm("Désinstaller cette application STRYX et supprimer ses raccourcis ?")) {
      send("app_uninstall");
    }
  };
  document.getElementById("abMin").onclick = () => send("window_minimize");
  document.getElementById("abMax").onclick = () => send("window_maximize");
  document.getElementById("abClose").onclick = () => send("window_close");
  document.getElementById("appDrag").addEventListener("mousedown", (e) => {
    if (e.button === 0) send("window_drag");
  });
  document.getElementById("appDrag").addEventListener("dblclick", () => send("window_maximize"));
  send("app_ready");
})();
