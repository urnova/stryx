/**
 * STRYX Ambient Audio Engine
 * - Strictly OFF by default (ambient_sound_enabled: false)
 * - 5 offline procedural Web Audio API soundscapes (zero heavy MP3 bloat)
 * - Seamless looping playback for custom user audio files (.mp3/.wav/.ogg/.m4a/.flac/.webm)
 * - Silent autoplay unlock on first user gesture when enabled
 */
(function () {
  window.STRYX_AMBIENT_SOUNDS = [
    { id: "cosmos-drift", fr: "Espace Profond", en: "Deep Cosmos", descFr: "Nappe grave céleste & drone spatial", descEn: "Warm celestial sub-drone & pad" },
    { id: "midnight-rain", fr: "Pluie Nocturne", en: "Midnight Rain", descFr: "Pluie douce filtrée façon lo-fi", descEn: "Soft filtered lo-fi rainfall" },
    { id: "cyber-pulse", fr: "Néon Cyber", en: "Cyber Neon", descFr: "Synthé sombre pulsant & filtre lent", descEn: "Dark pulsing synth & slow LFO filter" },
    { id: "celestial-chimes", fr: "Carillons Stellaires", en: "Stellar Chimes", descFr: "Notes cristallines pentatoniques espacées", descEn: "Spaced pentatonic crystalline chimes" },
    { id: "stellar-wind", fr: "Vent Solaire", en: "Solar Wind", descFr: "Souffle cosmique aérien en stéréo", descEn: "Airy sweeping stereo cosmic breeze" }
  ];

  class StryxAmbientAudio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.activeNodes = [];
      this.chimeTimer = null;
      this.htmlAudio = null;
      this.activeKey = null;
      this.enabled = false;
      this.soundId = "cosmos-drift";
      this.volume = 0.35;
      this.paused = false;
      this.unlockBound = false;
      this.previewTimer = null;
    }

    ensureContext() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.0001;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    bindUnlockOnce() {
      if (this.unlockBound) return;
      this.unlockBound = true;
      const unlock = () => {
        if (this.enabled && !this.paused) {
          this.ensureContext();
          this.startCurrent();
        }
        window.removeEventListener("pointerdown", unlock);
        window.removeEventListener("keydown", unlock);
        this.unlockBound = false;
      };
      window.addEventListener("pointerdown", unlock, { passive: true });
      window.addEventListener("keydown", unlock, { passive: true });
    }

    configure(opts) {
      const nextEnabled = !!opts.enabled;
      const nextSound = opts.soundId || "cosmos-drift";
      const nextVol = Math.max(0, Math.min(1, typeof opts.volume === "number" ? opts.volume : 0.35));
      const nextPaused = !!opts.paused;

      const changedSound = nextSound !== this.soundId;
      this.enabled = nextEnabled;
      this.soundId = nextSound;
      this.volume = nextVol;
      this.paused = nextPaused;

      if (!this.enabled || this.paused) {
        this.stop();
        return;
      }

      if (this.master && this.ctx) {
        try {
          this.master.gain.setTargetAtTime(Math.max(0.0001, this.volume * 0.48), this.ctx.currentTime, 0.14);
        } catch (_) {}
      }
      if (this.htmlAudio) {
        this.htmlAudio.volume = Math.max(0, Math.min(1, this.volume));
      }

      if (changedSound || this.activeKey !== nextSound) {
        this.startCurrent();
      }
      this.bindUnlockOnce();
    }

    preview(soundId, volume, durationMs) {
      const prevEnabled = this.enabled;
      const prevSound = this.soundId;
      const prevVol = this.volume;
      clearTimeout(this.previewTimer);
      this.soundId = soundId || this.soundId;
      this.volume = Math.max(0, Math.min(1, typeof volume === "number" ? volume : this.volume));
      this.startCurrent();
      this.previewTimer = setTimeout(() => {
        if (!prevEnabled) {
          this.stop();
          this.soundId = prevSound;
          this.volume = prevVol;
        } else if (prevSound !== this.soundId) {
          this.soundId = prevSound;
          this.volume = prevVol;
          this.startCurrent();
        }
      }, durationMs || 4500);
    }

    stop() {
      if (this.chimeTimer) {
        clearInterval(this.chimeTimer);
        this.chimeTimer = null;
      }
      for (const n of this.activeNodes) {
        try {
          if (typeof n.stop === "function") n.stop();
          if (typeof n.disconnect === "function") n.disconnect();
        } catch (_) {}
      }
      this.activeNodes = [];
      if (this.htmlAudio) {
        try {
          this.htmlAudio.pause();
          this.htmlAudio.src = "";
        } catch (_) {}
        this.htmlAudio = null;
      }
      this.activeKey = null;
    }

    startCurrent() {
      this.stop();
      const id = this.soundId || "cosmos-drift";
      this.activeKey = id;

      // Custom audio file or theme-pack embedded audio
      if (id.startsWith("user-sound:")) {
        const filename = id.slice("user-sound:".length);
        this.playUrl(`/assets/user-sounds/${encodeURIComponent(filename)}`);
        return;
      }
      if (id.startsWith("theme-sound:")) {
        const rel = id.slice("theme-sound:".length);
        this.playUrl(rel);
        return;
      }

      const ctx = this.ensureContext();
      if (!ctx || !this.master) return;
      this.master.gain.setTargetAtTime(Math.max(0.0001, this.volume * 0.48), ctx.currentTime, 0.2);

      if (id === "midnight-rain") this.buildRain(ctx);
      else if (id === "cyber-pulse") this.buildCyberPulse(ctx);
      else if (id === "celestial-chimes") this.buildChimes(ctx);
      else if (id === "stellar-wind") this.buildWind(ctx);
      else this.buildCosmosDrift(ctx);
    }

    playUrl(url) {
      const a = new Audio(url);
      a.loop = true;
      a.volume = Math.max(0, Math.min(1, this.volume));
      this.htmlAudio = a;
      a.play().catch(() => {
        this.bindUnlockOnce();
      });
    }

    createNoiseBuffer(ctx, pink) {
      const len = ctx.sampleRate * 3;
      const buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = buf.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          if (pink) {
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.065;
            b6 = white * 0.115926;
          } else {
            data[i] = white * 0.16;
          }
        }
      }
      return buf;
    }

    buildCosmosDrift(ctx) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 340;
      lp.Q.value = 1.2;
      lp.connect(this.master);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.07;
      lfoGain.gain.value = 140;
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start();
      this.activeNodes.push(lp, lfo, lfoGain);

      const freqs = [55, 82.41, 110, 164.81];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx % 2 === 0 ? "sine" : "triangle";
        osc.frequency.value = f;
        osc.detune.value = (idx - 1.5) * 6;
        g.gain.value = idx === 0 ? 0.36 : 0.12;
        osc.connect(g);
        g.connect(lp);
        osc.start();
        this.activeNodes.push(osc, g);
      });
    }

    buildRain(ctx) {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, true);
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 280;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2400;

      const g = ctx.createGain();
      g.gain.value = 0.9;

      src.connect(hp);
      hp.connect(lp);
      lp.connect(g);
      g.connect(this.master);
      src.start();
      this.activeNodes.push(src, hp, lp, g);
    }

    buildCyberPulse(ctx) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 460;
      filter.Q.value = 5.0;
      filter.connect(this.master);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.25;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.activeNodes.push(filter, lfo, lfoGain);

      [49, 73.42, 98.0].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx === 2 ? "sawtooth" : "triangle";
        osc.frequency.value = f;
        osc.detune.value = idx === 2 ? 7 : -4;
        g.gain.value = idx === 2 ? 0.08 : 0.24;
        osc.connect(g);
        g.connect(filter);
        osc.start();
        this.activeNodes.push(osc, g);
      });
    }

    buildWind(ctx) {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, true);
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 420;
      bp.Q.value = 2.4;

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.09;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain);
      lfoGain.connect(bp.frequency);
      lfo.start();

      const g = ctx.createGain();
      g.gain.value = 1.15;

      src.connect(bp);
      bp.connect(g);
      g.connect(this.master);
      src.start();
      this.activeNodes.push(src, bp, lfo, lfoGain, g);
    }

    buildChimes(ctx) {
      // Soft space bed
      const bed = ctx.createOscillator();
      const bedG = ctx.createGain();
      bed.type = "sine";
      bed.frequency.value = 110;
      bedG.gain.value = 0.08;
      bed.connect(bedG);
      bedG.connect(this.master);
      bed.start();
      this.activeNodes.push(bed, bedG);

      const scale = [392.0, 440.0, 523.25, 659.25, 783.99, 880.0];
      const strike = () => {
        if (!this.ctx || !this.master) return;
        const now = this.ctx.currentTime;
        const f = scale[Math.floor(Math.random() * scale.length)];
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = f;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(0.18, now + 0.05);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);
        osc.connect(env);
        env.connect(this.master);
        osc.start(now);
        osc.stop(now + 3.4);
      };
      strike();
      this.chimeTimer = setInterval(strike, 2600);
    }
  }

  window.StryxAmbientAudio = StryxAmbientAudio;
})();

