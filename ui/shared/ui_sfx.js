/* STRYX UI & Keyboard SFX Synthesizer (Web Audio API, 100% local, OFF by default) */
(function () {
  if (window.STRYX_SFX) return;

  let enabled = false;
  let pack = "mechanical";
  let ctx = null;
  let lastKeyAt = 0;

  const ALLOWED_PACKS = new Set(["mechanical", "cyber", "soft", "crystal"]);

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freqStart, freqEnd, duration, type, gainVal) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(Math.max(40, freqStart), now);
    if (freqEnd && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.min(0.14, gainVal || 0.05), now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  function noiseBurst(duration, hpFreq, gainVal) {
    const c = ensureCtx();
    if (!c) return;
    const len = Math.max(1, Math.floor(c.sampleRate * duration));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = hpFreq || 1800;
    const g = c.createGain();
    g.gain.setValueAtTime(Math.min(0.11, gainVal || 0.035), c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(c.destination);
    src.start();
  }

  function play(kind, forcePack) {
    if (!enabled && !forcePack) return;
    const p = ALLOWED_PACKS.has(forcePack) ? forcePack : pack;
    try {
      if (p === "mechanical") {
        if (kind === "key") {
          noiseBurst(0.018, 2200, 0.036);
          tone(210 + Math.random() * 45, 110, 0.022, "triangle", 0.03);
        } else if (kind === "tab_open") {
          noiseBurst(0.022, 1900, 0.03);
          tone(360, 560, 0.048, "triangle", 0.042);
        } else if (kind === "tab_close") {
          tone(390, 175, 0.048, "triangle", 0.042);
        } else if (kind === "switch") {
          tone(280, 380, 0.028, "triangle", 0.032);
        } else if (kind === "hover") {
          tone(680, 620, 0.014, "sine", 0.012);
        } else {
          noiseBurst(0.014, 2400, 0.024);
          tone(420, 260, 0.026, "triangle", 0.03);
        }
      } else if (p === "cyber") {
        if (kind === "key") {
          tone(620 + Math.random() * 90, 280, 0.02, "square", 0.018);
        } else if (kind === "tab_open") {
          tone(440, 880, 0.052, "sawtooth", 0.024);
        } else if (kind === "tab_close") {
          tone(740, 240, 0.052, "sawtooth", 0.024);
        } else if (kind === "switch") {
          tone(520, 760, 0.028, "square", 0.016);
        } else if (kind === "hover") {
          tone(980, 840, 0.012, "sine", 0.011);
        } else {
          tone(780, 390, 0.028, "square", 0.02);
        }
      } else if (p === "soft") {
        if (kind === "key") {
          tone(240 + Math.random() * 25, 160, 0.02, "sine", 0.022);
        } else if (kind === "tab_open") {
          tone(290, 410, 0.055, "sine", 0.035);
        } else if (kind === "tab_close") {
          tone(320, 190, 0.055, "sine", 0.032);
        } else if (kind === "switch") {
          tone(260, 320, 0.03, "sine", 0.025);
        } else if (kind === "hover") {
          tone(420, 400, 0.012, "sine", 0.01);
        } else {
          tone(340, 240, 0.03, "sine", 0.026);
        }
      } else {
        // crystal
        if (kind === "key") {
          tone(1040 + Math.random() * 140, 860, 0.024, "sine", 0.02);
        } else if (kind === "tab_open") {
          tone(784, 1175, 0.055, "sine", 0.032);
        } else if (kind === "tab_close") {
          tone(988, 523, 0.055, "sine", 0.028);
        } else if (kind === "switch") {
          tone(880, 1046, 0.028, "sine", 0.022);
        } else if (kind === "hover") {
          tone(1320, 1240, 0.014, "sine", 0.009);
        } else {
          tone(1100, 880, 0.028, "sine", 0.024);
        }
      }
    } catch (_) {}
  }

  function configure(opts) {
    if (!opts) return;
    if (typeof opts.enabled === "boolean") enabled = opts.enabled;
    if (typeof opts.pack === "string" && ALLOWED_PACKS.has(opts.pack)) {
      pack = opts.pack;
    }
  }

  // Light delegated typing sound inside inputs/textareas when enabled
  document.addEventListener("keydown", function (e) {
    if (!enabled) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const t = e.target;
    if (!t || (t.tagName !== "INPUT" && t.tagName !== "TEXTAREA")) return;
    if (t.type === "checkbox" || t.type === "radio" || t.type === "range") return;
    const isTypingKey = (e.key && e.key.length === 1) || e.key === "Backspace" || e.key === "Enter" || e.key === " ";
    if (!isTypingKey) return;
    const now = performance.now();
    if (now - lastKeyAt < 28) return;
    lastKeyAt = now;
    play("key");
  }, true);

  window.STRYX_SFX = { configure, play };
})();

