(function () {
  if (window.__STRYX_MEDIA_BRIDGE_LOADED) return;
  window.__STRYX_MEDIA_BRIDGE_LOADED = true;

  const host = (location.hostname || "").toLowerCase();
  if (!host || host === "stryx.localhost") return;
  // Run only in top-level tab document so iframes never fight over tabId
  if (window !== window.top) return;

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

  function isYouTubeNonWatchPage() {
    if (!host.includes("youtube.com") || host.includes("music.youtube.com")) return false;
    const p = location.pathname || "/";
    return !(p.startsWith("/watch") || p.startsWith("/shorts") || p.startsWith("/live") || p.startsWith("/embed"));
  }

  function findPrimaryMedia() {
    const els = Array.from(document.querySelectorAll("audio, video"));
    // 1. Actively playing media (non-muted or audio element or watch video)
    const playing = els.find((el) => {
      if (el.paused || el.ended || el.readyState < 2) return false;
      // Ignore tiny hover-preview silent videos on YouTube feed cards
      if (isYouTubeNonWatchPage() && el.muted && el.tagName === "VIDEO") return false;
      return true;
    });
    if (playing) return playing;

    // 2. Paused media that genuinely has a loaded track (NOT cleared/ended, NOT YouTube home feed preview!)
    if (isYouTubeNonWatchPage()) return null;
    const pausedReal = els.filter((el) => {
      if (el.ended || el.readyState < 1) return false;
      const hasSrc = !!(el.currentSrc || el.src);
      const validDur = (isFinite(el.duration) && el.duration > 10) || el.tagName === "AUDIO";
      return hasSrc && validDur && (el.currentTime > 0 || host.includes("music.youtube.com") || host.includes("spotify.com") || host.includes("deezer.com"));
    });
    return pausedReal.sort((a, b) => (b.duration || 0) - (a.duration || 0))[0] || null;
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
    if (host.includes("music.youtube.com")) {
      const tEl = document.querySelector(".title.ytmusic-player-bar");
      const aEl = document.querySelector(".byline.ytmusic-player-bar");
      if (tEl && tEl.textContent.trim()) title = tEl.textContent.trim();
      if (aEl && aEl.textContent.trim()) artist = aEl.textContent.trim().split("•")[0].trim();
    } else if (host.includes("spotify.com")) {
      const tEl = document.querySelector('[data-testid="context-item-info-title"]');
      const aEl = document.querySelector('[data-testid="context-item-info-artist"]');
      if (tEl && tEl.textContent.trim()) title = tEl.textContent.trim();
      if (aEl && aEl.textContent.trim()) artist = aEl.textContent.trim();
    }
    if (!title) {
      title = (document.title || "").replace(/\s*[-|•]\s*(YouTube Music|YouTube|Spotify|SoundCloud|Deezer|Twitch)$/i, "").trim();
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
  let lastPlayingAt = 0;

  function sendInactive() {
    if (!hadActive) return;
    hadActive = false;
    lastSig = "inactive";
    send({
      type: "media_state",
      tabId: window.__STRYX_TAB_ID || 0,
      active: false,
      playing: false,
      title: "",
      artist: "",
      artwork: "",
      siteName: siteName(),
      siteIcon: siteIcon(),
      volume: 1,
      muted: false
    });
  }

  function pushMediaState(force) {
    const tabId = window.__STRYX_TAB_ID || 0;
    if (!tabId) return;

    const el = findPrimaryMedia();
    if (!el) {
      sendInactive();
      return;
    }

    const msState = navigator.mediaSession ? navigator.mediaSession.playbackState : "none";
    const isPlaying = (!el.paused && !el.ended && el.readyState >= 2) || (msState === "playing" && !el.ended);
    const now = Date.now();
    if (isPlaying) lastPlayingAt = now;

    // Only keep showing a paused player if it was actually playing recently (within 8 min)
    // OR on dedicated music streaming apps with an active track loaded.
    const isDedicatedMusic = host.includes("music.youtube.com") || host.includes("spotify.com") || host.includes("deezer.com") || host.includes("soundcloud.com") || host.includes("music.apple.com");
    const hasFreshPause = !isPlaying && !el.ended && el.currentTime > 0 && (now - lastPlayingAt < 8 * 60 * 1000 || isDedicatedMusic);
    const isActive = isPlaying || hasFreshPause;

    if (!isActive) {
      sendInactive();
      return;
    }
    hadActive = true;

    const meta = readMeta(el);
    const payload = {
      type: "media_state",
      tabId,
      active: true,
      playing: !!isPlaying,
      title: meta.title,
      artist: meta.artist,
      artwork: meta.artwork,
      siteName: siteName(),
      siteIcon: siteIcon(),
      volume: isFinite(el.volume) ? Math.round(el.volume * 100) / 100 : 1,
      muted: !!el.muted,
      currentTime: isFinite(el.currentTime) ? el.currentTime : 0,
      duration: isFinite(el.duration) ? el.duration : 0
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
        setTimeout(() => pushMediaState(true), 140); return;
      }
      if (host.includes("spotify.com") && clickFirst(['[data-testid="control-button-playpause"]'])) {
        setTimeout(() => pushMediaState(true), 140); return;
      }
      if (host.includes("soundcloud.com") && clickFirst([".playControls__play"])) {
        setTimeout(() => pushMediaState(true), 140); return;
      }
      if (host.includes("deezer.com") && clickFirst(['[data-testid="play_button_pause"]', '[data-testid="play_button_play"]'])) {
        setTimeout(() => pushMediaState(true), 140); return;
      }
      if (el) {
        if (el.paused) el.play().catch(() => {});
        else el.pause();
        setTimeout(() => pushMediaState(true), 120);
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
      setTimeout(() => pushMediaState(true), 280);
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
      setTimeout(() => pushMediaState(true), 280);
    } else if (action === "set_volume") {
      const v = Math.max(0, Math.min(1, Number(value)));
      document.querySelectorAll("audio, video").forEach((m) => {
        m.volume = v;
        if (v > 0 && m.muted) m.muted = false;
      });
      setTimeout(() => pushMediaState(true), 80);
    } else if (action === "toggle_mute") {
      if (el) {
        const next = !el.muted;
        document.querySelectorAll("audio, video").forEach((m) => { m.muted = next; });
      }
      setTimeout(() => pushMediaState(true), 80);
    }
  };

  // Lifecycle listeners (HTML5 + SPA navigation + unloading!)
  ["play", "playing", "pause", "ended", "emptied", "abort", "volumechange", "loadedmetadata"].forEach((ev) => {
    document.addEventListener(ev, () => pushMediaState(ev === "ended" || ev === "emptied" || ev === "abort"), true);
  });
  ["pagehide", "beforeunload"].forEach((ev) => {
    window.addEventListener(ev, sendInactive);
  });
  ["popstate", "hashchange", "yt-navigate-finish", "yt-page-data-updated"].forEach((ev) => {
    window.addEventListener(ev, () => setTimeout(() => pushMediaState(true), 120));
  });

  // Gentle heartbeat for metadata changes & clearing stopped players
  setInterval(() => pushMediaState(false), 1200);
})();
