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
  const eqBtn = document.getElementById("mbEq");
  const eqWrap = document.getElementById("mbEqWrap");
  const eqDrawer = document.getElementById("mbEqDrawer");
  const eqPresetsEl = document.getElementById("mbEqPresets");
  const eqBal = document.getElementById("mbEqBal");
  const compactBtn = document.getElementById("mbCompact");
  const squareEl = document.getElementById("mbSquare");
  const sqArt = document.getElementById("mbSqArt");
  const sqBadge = document.getElementById("mbSqBadge");
  const sqSiteIcon = document.getElementById("mbSqSiteIcon");
  const sqPlayBtn = document.getElementById("mbSqPlay");
  const sqExpandBtn = document.getElementById("mbExpand");
  const sqIconPause = document.getElementById("mbSqIconPause");
  const sqIconPlay = document.getElementById("mbSqIconPlay");

  let activeTabId = 0;
  let activeSourceKey = "";
  let eqOpen = false;
  let isCompact = false;
  let currentEq = { enabled: false, preset: "flat", balance: 0, gain: 1.0 };
  const siteBadge = siteIcon.closest(".mb-site-badge");
  art.onerror = () => { art.src = "/assets/logo.svg"; };
  sqArt.onerror = () => { sqArt.src = "/assets/logo.svg"; };
  siteIcon.onerror = () => { if (siteBadge) siteBadge.classList.add("hidden"); };
  sqSiteIcon.onerror = () => { if (sqBadge) sqBadge.classList.add("hidden"); };

  function setCompact(next) {
    isCompact = !!next;
    if (isCompact) eqOpen = false;
    shell.classList.toggle("compact", isCompact);
    squareEl.classList.remove("hidden");
    renderEqDrawer();
    send("toggle_bubble_compact", { compact: isCompact });
  }

  const PRESETS = [
    ["flat", "Plat"],
    ["hiphop", "Hip-Hop"],
    ["bass", "Basses"],
    ["rock", "Rock"],
    ["electronic", "Électro"],
    ["vocal", "Voix"],
    ["night", "Nuit"]
  ];

  function renderEqDrawer() {
    eqBtn.classList.toggle("eq-on", eqOpen || !!currentEq.enabled);
    if (eqWrap) eqWrap.classList.toggle("open", eqOpen && !isCompact);
    eqPresetsEl.innerHTML = "";
    for (const [id, label] of PRESETS) {
      const b = document.createElement("button");
      b.className = "mb-eq-chip" + ((currentEq.preset || "flat") === id ? " active" : "");
      b.textContent = label;
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        currentEq.preset = id;
        currentEq.enabled = id !== "flat";
        renderEqDrawer();
        send("set_audio_eq", { preset: id, enabled: id !== "flat" });
      });
      eqPresetsEl.appendChild(b);
    }
    eqBal.value = String(currentEq.balance || 0);
  }

  eqBal.addEventListener("input", (e) => {
    e.stopPropagation();
    currentEq.balance = Number(eqBal.value);
    currentEq.enabled = true;
    send("set_audio_eq", { balance: currentEq.balance, enabled: true });
  });

  window.__stryxMediaUpdate = function (data) {
    if (!data || !data.active) {
      activeTabId = 0;
      activeSourceKey = "";
      shell.classList.remove("playing");
      title.textContent = "Aucun média";
      artist.textContent = "";
      siteName.textContent = "STRYX";
      art.src = "/assets/logo.svg";
      sqArt.src = "/assets/logo.svg";
      if (siteBadge) siteBadge.classList.add("hidden");
      if (sqBadge) sqBadge.classList.add("hidden");
      kindPill.classList.add("hidden");
      srcSwitch.classList.add("hidden");
      iconPause.classList.add("hidden");
      iconPlay.classList.remove("hidden");
      sqIconPause.classList.add("hidden");
      sqIconPlay.classList.remove("hidden");
      return;
    }
    activeTabId = data.tabId || 0;
    activeSourceKey = data.sourceKey || "";
    if (data.audioEq) {
      currentEq = { ...currentEq, ...data.audioEq };
      renderEqDrawer();
    }
    if (data.resolvedUiTheme) window.STRYX_BRAND.applyUiTheme(null, data.resolvedUiTheme);
    if (data.accent) window.STRYX_BRAND.applyAccent(data.accent);
    shell.classList.toggle("playing", !!data.playing);
    iconPause.classList.toggle("hidden", !data.playing);
    iconPlay.classList.toggle("hidden", !!data.playing);
    sqIconPause.classList.toggle("hidden", !data.playing);
    sqIconPlay.classList.toggle("hidden", !!data.playing);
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
    if (data.artwork) {
      art.src = data.artwork;
      sqArt.src = data.artwork;
    }
    if (data.siteIcon) {
      if (siteBadge) siteBadge.classList.remove("hidden");
      if (sqBadge) sqBadge.classList.remove("hidden");
      siteIcon.src = data.siteIcon;
      sqSiteIcon.src = data.siteIcon;
    } else {
      if (siteBadge) siteBadge.classList.add("hidden");
      if (sqBadge) sqBadge.classList.add("hidden");
    }
  };

  document.getElementById("mbPrev").addEventListener("click", () => send("media_control", { action: "prev", tabId: activeTabId, sourceKey: activeSourceKey }));
  document.getElementById("mbPlay").addEventListener("click", () => send("media_control", { action: "play_pause", tabId: activeTabId, sourceKey: activeSourceKey }));
  document.getElementById("mbNext").addEventListener("click", () => send("media_control", { action: "next", tabId: activeTabId, sourceKey: activeSourceKey }));
  eqBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    eqOpen = !eqOpen;
    if (eqOpen && isCompact) {
      isCompact = false;
      shell.classList.remove("compact");
    }
    renderEqDrawer();
    send("toggle_bubble_eq", { open: eqOpen });
  });
  compactBtn.addEventListener("click", (e) => { e.stopPropagation(); setCompact(true); });
  sqExpandBtn.addEventListener("click", (e) => { e.stopPropagation(); setCompact(false); });
  sqPlayBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    send("media_control", { action: "play_pause", tabId: activeTabId, sourceKey: activeSourceKey });
  });
  squareEl.addEventListener("click", () => setCompact(false));
  document.getElementById("mbSrcPrev").addEventListener("click", (e) => { e.stopPropagation(); send("media_select_source", { delta: -1 }); });
  document.getElementById("mbSrcNext").addEventListener("click", (e) => { e.stopPropagation(); send("media_select_source", { delta: 1 }); });
  document.getElementById("mbRestore").addEventListener("click", () => send("restore_main_window", { sourceKey: activeSourceKey }));
  document.getElementById("mbRestoreText").addEventListener("click", (e) => {
    if (e.target.closest(".mb-src-switch")) return;
    send("restore_main_window", { sourceKey: activeSourceKey });
  });
  document.getElementById("mbClose").addEventListener("click", () => send("dismiss_media_bubble"));

  renderEqDrawer();
  send("media_bubble_ready");
})();
