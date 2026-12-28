(function () {
  const send = window.STRYX_BRAND.send;
  document.getElementById("mbBrandMark").innerHTML = window.STRYX_BRAND.markSvg;

  const shell = document.getElementById("mbShell");
  const art = document.getElementById("mbArt");
  const siteIcon = document.getElementById("mbSiteIcon");
  const siteName = document.getElementById("mbSiteName");
  const kindPill = document.getElementById("mbKindPill");
  const srcSwitch = document.getElementById("mbSrcSwitch");
  const srcCount = document.getElementById("mbSrcCount");
  const title = document.getElementById("mbTitle");
  const artist = document.getElementById("mbArtist");
  const iconPause = document.getElementById("mbIconPause");
  const iconPlay = document.getElementById("mbIconPlay");

  let activeTabId = 0;
  let activeSourceKey = "";
  const siteBadge = siteIcon.closest(".mb-site-badge");
  art.onerror = () => { art.src = "/assets/logo.svg"; };
  siteIcon.onerror = () => { if (siteBadge) siteBadge.classList.add("hidden"); };

  window.__stryxMediaUpdate = function (data) {
    if (!data || !data.active) {
      activeTabId = 0;
      activeSourceKey = "";
      shell.classList.remove("playing");
      title.textContent = "Aucun média";
      artist.textContent = "";
      siteName.textContent = "STRYX";
      art.src = "/assets/logo.svg";
      if (siteBadge) siteBadge.classList.add("hidden");
      kindPill.classList.add("hidden");
      srcSwitch.classList.add("hidden");
      iconPause.classList.add("hidden");
      iconPlay.classList.remove("hidden");
      return;
    }
    activeTabId = data.tabId || 0;
    activeSourceKey = data.sourceKey || "";
    if (data.resolvedUiTheme) window.STRYX_BRAND.applyUiTheme(null, data.resolvedUiTheme);
    if (data.accent) window.STRYX_BRAND.applyAccent(data.accent);
    shell.classList.toggle("playing", !!data.playing);
    iconPause.classList.toggle("hidden", !data.playing);
    iconPlay.classList.toggle("hidden", !!data.playing);
    title.textContent = data.title || "Lecture en cours";
    artist.textContent = data.artist || data.siteName || "";
    siteName.textContent = data.siteName || "STRYX";
    const count = data.sourcesCount || 1;
    const idx = data.sourceIndex || 0;
    kindPill.classList.toggle("hidden", count < 2 && data.kind !== "app");
    kindPill.textContent = data.kind === "app" ? "APP" : "ONGLET";
    srcSwitch.classList.toggle("hidden", count < 2);
    if (count >= 2) {
      srcCount.textContent = `${idx + 1}/${count}`;
    }
    if (data.artwork) art.src = data.artwork;
    if (data.siteIcon) {
      if (siteBadge) siteBadge.classList.remove("hidden");
      siteIcon.src = data.siteIcon;
    } else if (siteBadge) {
      siteBadge.classList.add("hidden");
    }
  };

  document.getElementById("mbPrev").addEventListener("click", () => send("media_control", { action: "prev", tabId: activeTabId, sourceKey: activeSourceKey }));
  document.getElementById("mbPlay").addEventListener("click", () => send("media_control", { action: "play_pause", tabId: activeTabId, sourceKey: activeSourceKey }));
  document.getElementById("mbNext").addEventListener("click", () => send("media_control", { action: "next", tabId: activeTabId, sourceKey: activeSourceKey }));
  const mbEq = document.getElementById("mbEq");
  if (mbEq) mbEq.addEventListener("click", () => {
    send("restore_main_window", { sourceKey: activeSourceKey });
    send("toggle_panel", { mode: "audio_mixer" });
  });
  document.getElementById("mbSrcPrev").addEventListener("click", (e) => { e.stopPropagation(); send("media_select_source", { delta: -1 }); });
  document.getElementById("mbSrcNext").addEventListener("click", (e) => { e.stopPropagation(); send("media_select_source", { delta: 1 }); });
  document.getElementById("mbRestore").addEventListener("click", () => send("restore_main_window", { sourceKey: activeSourceKey }));
  document.getElementById("mbRestoreText").addEventListener("click", (e) => {
    if (e.target.closest(".mb-src-switch")) return;
    send("restore_main_window", { sourceKey: activeSourceKey });
  });
  document.getElementById("mbClose").addEventListener("click", () => send("dismiss_media_bubble"));

  send("media_bubble_ready");
})();
