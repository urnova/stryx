(function () {
  const send = window.STRYX_BRAND.send;
  document.getElementById("mbBrandMark").innerHTML = window.STRYX_BRAND.markSvg;

  const shell = document.getElementById("mbShell");
  const art = document.getElementById("mbArt");
  const siteIcon = document.getElementById("mbSiteIcon");
  const siteName = document.getElementById("mbSiteName");
  const title = document.getElementById("mbTitle");
  const artist = document.getElementById("mbArtist");
  const iconPause = document.getElementById("mbIconPause");
  const iconPlay = document.getElementById("mbIconPlay");

  window.__stryxMediaUpdate = function (data) {
    if (!data) return;
    if (data.accent) window.STRYX_BRAND.applyAccent(data.accent);
    shell.classList.toggle("playing", !!data.playing);
    iconPause.classList.toggle("hidden", !data.playing);
    iconPlay.classList.toggle("hidden", !!data.playing);
    title.textContent = data.title || "Lecture en cours";
    artist.textContent = data.artist || data.siteName || "";
    siteName.textContent = data.siteName || "STRYX";
    if (data.artwork) art.src = data.artwork;
    if (data.siteIcon) siteIcon.src = data.siteIcon;
  };

  document.getElementById("mbPrev").addEventListener("click", () => send("media_control", { action: "prev" }));
  document.getElementById("mbPlay").addEventListener("click", () => send("media_control", { action: "play_pause" }));
  document.getElementById("mbNext").addEventListener("click", () => send("media_control", { action: "next" }));
  document.getElementById("mbRestore").addEventListener("click", () => send("restore_main_window"));
  document.getElementById("mbRestoreText").addEventListener("click", () => send("restore_main_window"));
  document.getElementById("mbClose").addEventListener("click", () => send("dismiss_media_bubble"));

  send("media_bubble_ready");
})();

