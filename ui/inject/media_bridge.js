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

  // === Real-time 5-band Web Audio EQ + Balance + Gain + FFT Analyser ===
  const EQ_FREQS = [60, 230, 910, 3600, 14000];
  let currentEq = (window.__STRYX_CFG && window.__STRYX_CFG.audioEq) || {
    enabled: false,
    preset: "flat",
    balance: 0,
    gain: 1.0,
    bands: [0, 0, 0, 0, 0]
  };
  let audioCtx = null;
  let eqFilters = [];
  let eqPanner = null;
  let eqGain = null;
  let eqAnalyser = null;
  let fftBins = null;
  const hookedElements = new WeakSet();
  let eqActive = false;

  function eqIsModified(eq) {
    if (!eq) return false;
    return !!(
      eq.enabled ||
      (eq.preset && eq.preset !== "flat") ||
      Math.abs(eq.balance || 0) > 0.01 ||
      Math.abs((eq.gain ?? 1) - 1) > 0.01 ||
      (Array.isArray(eq.bands) && eq.bands.some((b) => Math.abs(b || 0) > 0.1))
    );
  }

  function ensureAudioGraph() {
    if (audioCtx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      audioCtx = new AC();
      eqFilters = EQ_FREQS.map((freq, idx) => {
        const f = audioCtx.createBiquadFilter();
        f.type = idx === 0 ? "lowshelf" : idx === EQ_FREQS.length - 1 ? "highshelf" : "peaking";
        f.frequency.value = freq;
        f.Q.value = idx === 0 || idx === EQ_FREQS.length - 1 ? 0.7 : 1.1;
        f.gain.value = 0;
        return f;
      });
      eqPanner = audioCtx.createStereoPanner ? audioCtx.createStereoPanner() : null;
      eqGain = audioCtx.createGain();
      eqAnalyser = audioCtx.createAnalyser();
      eqAnalyser.fftSize = 128;
      eqAnalyser.smoothingTimeConstant = 0.72;
      fftBins = new Uint8Array(eqAnalyser.frequencyBinCount);

      for (let i = 0; i < eqFilters.length - 1; i++) {
        eqFilters[i].connect(eqFilters[i + 1]);
      }
      let tail = eqFilters[eqFilters.length - 1];
      if (eqPanner) {
        tail.connect(eqPanner);
        tail = eqPanner;
      }
      tail.connect(eqGain);
      eqGain.connect(eqAnalyser);
      eqAnalyser.connect(audioCtx.destination);
      applyEqNodes();
      return true;
    } catch (_) {
      audioCtx = null;
      return false;
    }
  }

  function applyEqNodes() {
    if (!audioCtx || !eqGain) return;
    const now = audioCtx.currentTime;
    const on = !!currentEq.enabled;
    const bands = Array.isArray(currentEq.bands) ? currentEq.bands : [0, 0, 0, 0, 0];
    eqFilters.forEach((f, idx) => {
      const target = on ? Math.max(-12, Math.min(12, Number(bands[idx]) || 0)) : 0;
      f.gain.setTargetAtTime(target, now, 0.04);
    });
    if (eqPanner) {
      const bal = on ? Math.max(-1, Math.min(1, Number(currentEq.balance) || 0)) : 0;
      eqPanner.pan.setTargetAtTime(bal, now, 0.04);
    }
    const g = on ? Math.max(0, Math.min(1.5, Number(currentEq.gain ?? 1))) : 1.0;
    eqGain.gain.setTargetAtTime(g, now, 0.04);
    eqActive = on;
  }

  function isCorsSafeMedia(el) {
    const src = (el.currentSrc || el.src || "").toLowerCase();
    if (!src || src.startsWith("blob:") || src.startsWith("data:")) return true;
    if (el.crossOrigin) return true;
    try {
      const u = new URL(src, location.href);
      return u.origin === location.origin;
    } catch (_) {
      return false;
    }
  }

  function hookElementToGraph(el) {
    if (!el || hookedElements.has(el)) return hookedElements.has(el);
    if (!isCorsSafeMedia(el)) {
      return false;
    }
    if (!ensureAudioGraph()) return false;
    try {
      const src = audioCtx.createMediaElementSource(el);
      src.connect(eqFilters[0]);
      hookedElements.add(el);
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function hookAllMediaElements() {
    let anyHooked = false;
    let anyBlocked = false;
    const els = Array.from(document.querySelectorAll("audio, video"));
    for (const el of els) {
      if (el.readyState < 1 && !el.currentSrc && !el.src) continue;
      if (hookElementToGraph(el)) anyHooked = true;
      else if (!isCorsSafeMedia(el)) anyBlocked = true;
    }
    return { anyHooked, anyBlocked, found: els.length };
  }

  // Unlock AudioContext on any genuine user interaction inside the media page
  ["pointerdown", "keydown", "click"].forEach((ev) => {
    document.addEventListener(ev, () => {
      if (audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      if (eqIsModified(currentEq)) {
        hookAllMediaElements();
        applyEqNodes();
      }
    }, { capture: true, passive: true });
  });

  window.__stryxApplyAudioEq = function (eq) {
    if (!eq) return;
    currentEq = eq;
    if (eqIsModified(eq)) {
      hookAllMediaElements();
      const el = findPrimaryMedia();
      if (el) hookElementToGraph(el);
    }
    if (audioCtx) {
      if (audioCtx.state === "suspended" && eq.enabled) {
        audioCtx.resume().catch(() => {});
      }
      applyEqNodes();
    }
  };

  let lastFftAt = 0;
  function emitFftIfPlaying(el) {
    const tabId = window.__STRYX_TAB_ID || 0;
    if (!tabId || !el || el.paused || el.ended) return;
    const now = performance.now();
    if (now - lastFftAt < 85) return;
    lastFftAt = now;
    if (!eqAnalyser || !fftBins || !hookedElements.has(el)) return;
    try {
      eqAnalyser.getByteFrequencyData(fftBins);
      const avg = (from, to) => {
        let sum = 0, n = 0;
        for (let i = from; i < Math.min(to, fftBins.length); i++) { sum += fftBins[i]; n++; }
        return n ? Math.round((sum / n / 255) * 100) / 100 : 0;
      };
      const bass = avg(0, 5);
      const mid = avg(5, 18);
      const high = avg(18, 44);
      if (bass > 0.005 || mid > 0.005 || high > 0.005) {
        send({ type: "media_fft", tabId, bass, mid, high });
      }
    } catch (_) {}
  }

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

    // Keep showing a paused player in the Home dock ONLY if it actually played within the last 3 minutes.
    // Never keep idle/never-played pages stuck as "active" media sessions!
    const hasFreshPause = !isPlaying && !el.ended && lastPlayingAt > 0 && (now - lastPlayingAt < 3 * 60 * 1000);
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

  let fftTimer = null;
  function syncFftTimer() {
    const el = findPrimaryMedia();
    const shouldRun = eqIsModified(currentEq) && el && !el.paused && !el.ended;
    if (shouldRun && !fftTimer) {
      fftTimer = setInterval(() => {
        const cur = findPrimaryMedia();
        if (!cur || cur.paused || cur.ended || !eqIsModified(currentEq)) {
          clearInterval(fftTimer);
          fftTimer = null;
          return;
        }
        emitFftIfPlaying(cur);
      }, 110);
    } else if (!shouldRun && fftTimer) {
      clearInterval(fftTimer);
      fftTimer = null;
    }
  }

  // Lifecycle listeners (HTML5 + SPA navigation + unloading!)
  ["play", "playing", "pause", "ended", "emptied", "abort", "volumechange", "loadedmetadata"].forEach((ev) => {
    document.addEventListener(ev, (evt) => {
      if ((ev === "play" || ev === "playing") && evt.target && (evt.target.tagName === "AUDIO" || evt.target.tagName === "VIDEO")) {
        if (eqIsModified(currentEq)) {
          hookElementToGraph(evt.target);
          if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
          applyEqNodes();
        }
      }
      pushMediaState(ev === "ended" || ev === "emptied" || ev === "abort");
      syncFftTimer();
    }, true);
  });
  ["pagehide", "beforeunload"].forEach((ev) => {
    window.addEventListener(ev, () => {
      if (fftTimer) { clearInterval(fftTimer); fftTimer = null; }
      sendInactive();
    });
  });
  ["popstate", "hashchange", "yt-navigate-finish", "yt-page-data-updated"].forEach((ev) => {
    window.addEventListener(ev, () => setTimeout(() => { pushMediaState(true); syncFftTimer(); }, 120));
  });

  // Lean heartbeat: 2.5s instead of constant 90ms polling on silent tabs!
  setInterval(() => { pushMediaState(false); syncFftTimer(); }, 2500);
})();
