(function () {
  if (window.__STRYX_MEDIA_BRIDGE_LOADED) return;
  window.__STRYX_MEDIA_BRIDGE_LOADED = true;

  const host = (location.hostname || "").toLowerCase();
  if (!host || host === "stryx.localhost") return;

  function send(payload) {
    try {
      if (window.ipc && typeof window.ipc.postMessage === "function") {
        window.ipc.postMessage(JSON.stringify(payload));
      }
    } catch (_) {}
  }

  function siteName() {
    if (host.includes("music.youtube.com")) return "YouTube Music";
    if (host.includes("youtube.com")) return "YouTube";
    if (host.includes("spotify.com")) return "Spotify";
    if (host.includes("soundcloud.com")) return "SoundCloud";
    if (host.includes("deezer.com")) return "Deezer";
    if (host.includes("twitch.tv")) return "Twitch";
    if (host.includes("music.apple.com")) return "Apple Music";
    return host.replace(/^www\./, "");
  }

  function siteIcon() {
    return "https://www.google.com/s2/favicons?sz=64&domain=" + encodeURIComponent(host);
  }

  function findPrimaryMedia() {
    const els = Array.from(document.querySelectorAll("audio, video"));
    // Prefer actively playing media with non-tiny duration
    const playing = els.find((el) => !el.paused && !el.ended && el.readyState >= 2);
    if (playing) return playing;
    // Otherwise pick the largest or longest loaded media element that has started
    const started = els.filter((el) => (el.currentTime > 0 || el.readyState >= 2) && (el.duration > 5 || isNaN(el.duration)));
    return started.sort((a, b) => (b.duration || 0) - (a.duration || 0))[0] || els[0] || null;
  }

  function readMeta(el) {
    const ms = navigator.mediaSession;
    const md = ms && ms.metadata ? ms.metadata : null;
    let title = (md && md.title) || "";
    let artist = (md && md.artist) || "";
    let artwork = "";
    if (md && md.artwork && md.artwork.length) {
      const sorted = md.artwork.slice().sort((a, b) => {
        const aw = parseInt((a.sizes || "0").split("x")[0], 10) || 0;
        const bw = parseInt((b.sizes || "0").split("x")[0], 10) || 0;
        return bw - aw;
      });
      artwork = (sorted[0] && sorted[0].src) || "";
    }
    if (!title && host.includes("music.youtube.com")) {
      const tEl = document.querySelector(".title.ytmusic-player-bar");
      const aEl = document.querySelector(".byline.ytmusic-player-bar");
      if (tEl) title = (tEl.textContent || "").trim();
      if (aEl) artist = (aEl.textContent || "").trim().split("•")[0].trim();
    }
    if (!title && host.includes("spotify.com")) {
      const tEl = document.querySelector('[data-testid="context-item-info-title"]');
      const aEl = document.querySelector('[data-testid="context-item-info-artist"]');
      if (tEl) title = (tEl.textContent || "").trim();
      if (aEl) artist = (aEl.textContent || "").trim();
    }
    if (!title) {
      title = (document.title || "").replace(/\s*[-|•]\s*(YouTube Music|YouTube|Spotify|SoundCloud|Deezer)$/i, "").trim();
    }
    if (!artist) artist = siteName();
    return {
      title: title || siteName(),
      artist,
      artwork: artwork || siteIcon()
    };
  }

  let lastSig = "";
  let hadActive = false;

  function pushMediaState(force) {
    const el = findPrimaryMedia();
    const msState = navigator.mediaSession ? navigator.mediaSession.playbackState : "none";
    const isPlaying = (el && !el.paused && !el.ended) || msState === "playing";
    const isActive = !!(isPlaying || (navigator.mediaSession && navigator.mediaSession.metadata) || (el && el.currentTime > 0 && (el.duration || 0) > 8));

    if (!isActive && !hadActive && !force) return;
    hadActive = isActive;

    const meta = readMeta(el);
    const payload = {
      type: "media_state",
      tabId: window.__STRYX_TAB_ID || 0,
      active: isActive,
      playing: !!isPlaying,
      title: meta.title,
      artist: meta.artist,
      artwork: meta.artwork,
      siteName: siteName(),
      siteIcon: siteIcon(),
      volume: el ? Math.round(el.volume * 100) / 100 : 1,
      muted: el ? !!el.muted : false,
      currentTime: el && isFinite(el.currentTime) ? el.currentTime : 0,
      duration: el && isFinite(el.duration) ? el.duration : 0
    };

    const sig = [
      payload.active, payload.playing, payload.title, payload.artist,
      payload.artwork, payload.muted, Math.round(payload.volume * 20)
    ].join("|");
    if (!force && sig === lastSig) return;
    lastSig = sig;
    send(payload);
  }

  function clickFirst(selectors) {
    for (const sel of selectors) {
      const btn = document.querySelector(sel);
      if (btn && !btn.disabled) {
        btn.click();
        return true;
      }
    }
    return false;
  }

  window.__stryxMediaCmd = function (action, value) {
    const el = findPrimaryMedia();
    if (action === "play_pause") {
      if (host.includes("music.youtube.com") && clickFirst(["#play-pause-button", "tp-yt-paper-icon-button.play-pause-button"])) {
        setTimeout(() => pushMediaState(true), 120); return;
      }
      if (host.includes("spotify.com") && clickFirst(['[data-testid="control-button-playpause"]'])) {
        setTimeout(() => pushMediaState(true), 120); return;
      }
      if (host.includes("soundcloud.com") && clickFirst([".playControls__play"])) {
        setTimeout(() => pushMediaState(true), 120); return;
      }
      if (host.includes("deezer.com") && clickFirst(['[data-testid="play_button_pause"]', '[data-testid="play_button_play"]'])) {
        setTimeout(() => pushMediaState(true), 120); return;
      }
      if (el) {
        if (el.paused) el.play().catch(() => {});
        else el.pause();
        setTimeout(() => pushMediaState(true), 100);
      }
    } else if (action === "next") {
      if (!clickFirst([
        ".next-button.ytmusic-player-bar",
        ".ytp-next-button",
        '[data-testid="control-button-skip-forward"]',
        ".skipControl__next",
        '[data-testid="next_track_button"]',
        'button[aria-label*="Next" i]',
        'button[aria-label*="Suivant" i]'
      ]) && el && isFinite(el.duration)) {
        el.currentTime = Math.min(el.duration - 1, el.currentTime + 15);
      }
      setTimeout(() => pushMediaState(true), 250);
    } else if (action === "prev") {
      if (!clickFirst([
        ".previous-button.ytmusic-player-bar",
        ".ytp-prev-button",
        '[data-testid="control-button-skip-back"]',
        ".skipControl__previous",
        '[data-testid="previous_track_button"]',
        'button[aria-label*="Previous" i]',
        'button[aria-label*="Précédent" i]'
      ]) && el) {
        el.currentTime = Math.max(0, el.currentTime - 15);
      }
      setTimeout(() => pushMediaState(true), 250);
    } else if (action === "set_volume") {
      const v = Math.max(0, Math.min(1, Number(value)));
      document.querySelectorAll("audio, video").forEach((m) => {
        m.volume = v;
        if (v > 0 && m.muted) m.muted = false;
      });
      setTimeout(() => pushMediaState(true), 60);
    } else if (action === "toggle_mute") {
      if (el) {
        const next = !el.muted;
        document.querySelectorAll("audio, video").forEach((m) => { m.muted = next; });
      }
      setTimeout(() => pushMediaState(true), 60);
    }
  };

  // Listen to HTML5 media lifecycle events
  ["play", "pause", "ended", "volumechange", "loadedmetadata"].forEach((ev) => {
    document.addEventListener(ev, () => pushMediaState(false), true);
  });

  // Gentle heartbeat for metadata changes (SPAs like YouTube Music / Spotify)
  setInterval(() => pushMediaState(false), 1200);
})();

