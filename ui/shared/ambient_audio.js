/**
 * STRYX Studio Ambient Audio Engine v2.0
 * - Strictly OFF by default (ambient_sound_enabled: false)
 * - 100% rebuilt with warm algorithmic convolution reverb, Paul Kellet pink/brown noise,
 *   lush lowpass-filtered harmonics, organic rain/crackle/wave modulation & soft master limiter.
 * - Zero harsh raw oscillators or buzzing frequencies!
 * - Seamless looping for custom user audio files (.mp3/.wav/.ogg/.m4a/.flac/.webm)
 */
(function () {
  window.STRYX_AMBIENT_SOUNDS = [
    {
      id: "midnight-rain",
      fr: "Pluie douce (nuit)",
      en: "Soft Night Rain",
      descFr: "Averse feutrée sur vitre & gouttes organiques",
      descEn: "Warm muffled rain on glass with gentle droplets"
    },
    {
      id: "distant-storm",
      fr: "Orage lointain",
      en: "Distant Storm",
      descFr: "Pluie veloutée et roulements de tonnerre sourds",
      descEn: "Velvet rain with soft rolling sub-thunder"
    },
    {
      id: "cozy-fire",
      fr: "Feu de cheminée",
      en: "Fireplace Hearth",
      descFr: "Braise chaude grave et petits crépitements doux",
      descEn: "Warm low ember roar & delicate wood crackles"
    },
    {
      id: "ocean-night",
      fr: "Vagues nocturnes",
      en: "Night Ocean",
      descFr: "Flux et reflux lents filtrés en stéréo",
      descEn: "Slow breathing stereo surf on dark shore"
    },
    {
      id: "obsidian-pad",
      fr: "Lo-Fi Obsidienne",
      en: "Obsidian Pad",
      descFr: "Accords chauds réverbérés et respiration lente",
      descEn: "Lush dark reverb chords & gentle analog drift"
    },
    {
      id: "cosmos-drift",
      fr: "Espace profond",
      en: "Deep Cosmos",
      descFr: "Drone sub-harmonique doux et réverbe cathédrale",
      descEn: "Sub-harmonic velvet drone with hall reverb"
    },
    {
      id: "night-wind",
      fr: "Vent de montagne",
      en: "Alpine Wind",
      descFr: "Souffle brun soyeux et rafales lointaines",
      descEn: "Silky brown-noise breeze through distant pines"
    }
  ];

  class StryxAmbientAudio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.reverb = null;
      this.activeNodes = [];
      this.timers = [];
      this.htmlAudio = null;
      this.activeKey = null;
      this.enabled = false;
      this.soundId = "midnight-rain";
      this.volume = 0.30;
      this.paused = false;
      this.unlockBound = false;
      this.previewTimer = null;
    }

    ensureContext() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();

        // Warm master bus with gentle high-shelf cut + soft dynamics compressor
        const warmCut = this.ctx.createBiquadFilter();
        warmCut.type = "lowpass";
        warmCut.frequency.value = 4200;
        warmCut.Q.value = 0.5;

        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 24;
        comp.ratio.value = 3.5;
        comp.attack.value = 0.04;
        comp.release.value = 0.25;

        this.master = this.ctx.createGain();
        this.master.gain.value = 0.0001;

        this.master.connect(warmCut);
        warmCut.connect(comp);
        comp.connect(this.ctx.destination);

        // Lush dark algorithmic impulse response reverb (2.8s stereo tail)
        this.reverb = this.ctx.createConvolver();
        this.reverb.buffer = this.createDarkReverbIR(this.ctx, 2.8, 2.4);
        const revGain = this.ctx.createGain();
        revGain.gain.value = 0.38;
        this.reverb.connect(revGain);
        revGain.connect(this.master);
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    createDarkReverbIR(ctx, seconds, decay) {
      const rate = ctx.sampleRate;
      const len = Math.floor(rate * seconds);
      const ir = ctx.createBuffer(2, len, rate);
      for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / len;
          const env = Math.pow(1 - t, decay) * Math.min(1, i / (rate * 0.015));
          const white = (Math.random() * 2 - 1) * env;
          // One-pole lowpass so reverb tail is silky dark, never metallic/hissy
          lp = lp * 0.72 + white * 0.28;
          data[i] = lp;
        }
      }
      return ir;
    }

    createNoiseBuffer(ctx, mode) {
      const len = ctx.sampleRate * 5;
      const buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        let lastBrown = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          if (mode === "brown") {
            lastBrown = (lastBrown + 0.024 * w) / 1.024;
            d[i] = lastBrown * 1.45;
          } else {
            // Paul Kellet pink noise
            b0 = 0.99886 * b0 + w * 0.0555179;
            b1 = 0.99332 * b1 + w * 0.0750759;
            b2 = 0.96900 * b2 + w * 0.1538520;
            b3 = 0.86650 * b3 + w * 0.3104856;
            b4 = 0.55000 * b4 + w * 0.5329522;
            b5 = -0.7616 * b5 - w * 0.0168980;
            d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.052;
            b6 = w * 0.115926;
          }
        }
        // Smooth crossfade at loop seam (first/last 4096 samples) — zero clicks!
        const fade = Math.min(4096, Math.floor(len / 8));
        for (let i = 0; i < fade; i++) {
          const a = i / fade;
          d[len - fade + i] = d[len - fade + i] * (1 - a) + d[i] * a;
        }
      }
      return buf;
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
      const nextSound = opts.soundId || "midnight-rain";
      const nextVol = Math.max(0, Math.min(1, typeof opts.volume === "number" ? opts.volume : 0.30));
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
          this.master.gain.setTargetAtTime(Math.max(0.0001, this.volume * 0.55), this.ctx.currentTime, 0.18);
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
      }, durationMs || 4800);
    }

    stop() {
      for (const id of this.timers) {
        clearInterval(id);
        clearTimeout(id);
      }
      this.timers = [];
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
      const id = this.soundId || "midnight-rain";
      this.activeKey = id;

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
      this.master.gain.setValueAtTime(0.0001, ctx.currentTime);
      this.master.gain.setTargetAtTime(Math.max(0.0001, this.volume * 0.55), ctx.currentTime, 0.35);

      if (id === "distant-storm") this.buildStorm(ctx);
      else if (id === "cozy-fire") this.buildFireplace(ctx);
      else if (id === "ocean-night") this.buildOcean(ctx);
      else if (id === "obsidian-pad") this.buildObsidianPad(ctx);
      else if (id === "cosmos-drift") this.buildCosmosDrift(ctx);
      else if (id === "night-wind") this.buildWind(ctx);
      else this.buildRain(ctx);
    }

    playUrl(url) {
      const a = new Audio(url);
      a.loop = true;
      a.volume = Math.max(0, Math.min(1, this.volume));
      this.htmlAudio = a;
      a.play().catch(() => this.bindUnlockOnce());
    }

    addNoiseLayer(ctx, mode, hpFreq, lpFreq, gainVal, toReverb) {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, mode);
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = hpFreq;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = lpFreq;
      lp.Q.value = 0.6;

      const g = ctx.createGain();
      g.gain.value = gainVal;

      src.connect(hp);
      hp.connect(lp);
      lp.connect(g);
      g.connect(this.master);
      if (toReverb && this.reverb) g.connect(this.reverb);
      src.start();
      this.activeNodes.push(src, hp, lp, g);
      return { src, hp, lp, g };
    }

    buildRain(ctx) {
      // Soft brown body + muted pink drizzle + gentle glass droplet pings
      this.addNoiseLayer(ctx, "brown", 60, 420, 0.55, false);
      const mid = this.addNoiseLayer(ctx, "pink", 260, 1850, 0.42, true);
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.frequency.value = 0.08;
      lfoG.gain.value = 320;
      lfo.connect(lfoG);
      lfoG.connect(mid.lp.frequency);
      lfo.start();
      this.activeNodes.push(lfo, lfoG);

      // Subtle random muffled raindrops
      const dropTick = () => {
        if (!this.ctx || !this.reverb || this.activeKey !== "midnight-rain") return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = "sine";
        const f = 520 + Math.random() * 580;
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.exponentialRampToValueAtTime(f * 0.52, now + 0.06);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.014 + Math.random() * 0.016, now + 0.005);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
        osc.connect(env);
        env.connect(this.reverb);
        osc.start(now);
        osc.stop(now + 0.11);
      };
      this.timers.push(setInterval(dropTick, 420));
    }

    buildStorm(ctx) {
      this.addNoiseLayer(ctx, "brown", 45, 360, 0.68, false);
      this.addNoiseLayer(ctx, "pink", 240, 1400, 0.36, true);

      const rumble = () => {
        if (!this.ctx || !this.reverb || this.activeKey !== "distant-storm") return;
        const now = this.ctx.currentTime;
        const dur = 4.2 + Math.random() * 2.5;
        const src = this.ctx.createBufferSource();
        src.buffer = this.createNoiseBuffer(ctx, "brown");
        const lp = this.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(95, now);
        lp.frequency.linearRampToValueAtTime(160, now + 0.7);
        lp.frequency.exponentialRampToValueAtTime(52, now + dur);
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.42, now + 0.85);
        env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        src.connect(lp);
        lp.connect(env);
        env.connect(this.master);
        env.connect(this.reverb);
        src.start(now);
        src.stop(now + dur + 0.1);
      };
      this.timers.push(setTimeout(rumble, 900));
      this.timers.push(setInterval(rumble, 11500));
    }

    buildFireplace(ctx) {
      // Warm deep ember hum
      const bed = this.addNoiseLayer(ctx, "brown", 50, 260, 0.78, false);
      const breath = ctx.createOscillator();
      const bG = ctx.createGain();
      breath.frequency.value = 0.22;
      bG.gain.value = 55;
      breath.connect(bG);
      bG.connect(bed.lp.frequency);
      breath.start();
      this.activeNodes.push(breath, bG);

      // Gentle wood pops/crackles (bandpassed impulse, soft level)
      const crackle = () => {
        if (!this.ctx || !this.master || this.activeKey !== "cozy-fire") return;
        const count = Math.random() < 0.35 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const offset = i * (0.04 + Math.random() * 0.09);
          const now = this.ctx.currentTime + offset;
          const len = Math.floor(this.ctx.sampleRate * 0.028);
          const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
          const d = buf.getChannelData(0);
          for (let j = 0; j < len; j++) {
            d[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / len, 3.8);
          }
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.value = 950 + Math.random() * 1450;
          bp.Q.value = 1.4;
          const g = this.ctx.createGain();
          g.gain.value = 0.09 + Math.random() * 0.14;
          src.connect(bp);
          bp.connect(g);
          g.connect(this.master);
          src.start(now);
        }
      };
      this.timers.push(setInterval(crackle, 310));
    }

    buildOcean(ctx) {
      const low = this.addNoiseLayer(ctx, "brown", 40, 320, 0.58, false);
      const surf = this.addNoiseLayer(ctx, "pink", 180, 1150, 0.28, true);

      // Slow 8.5s breathing wave envelope
      const waveLfo = ctx.createOscillator();
      waveLfo.frequency.value = 0.115;
      const gSurf = ctx.createGain();
      gSurf.gain.value = 0.22;
      const fSurf = ctx.createGain();
      fSurf.gain.value = 480;
      const gLow = ctx.createGain();
      gLow.gain.value = 0.24;

      waveLfo.connect(gSurf);
      gSurf.connect(surf.g.gain);
      waveLfo.connect(fSurf);
      fSurf.connect(surf.lp.frequency);
      waveLfo.connect(gLow);
      gLow.connect(low.g.gain);
      waveLfo.start();
      this.activeNodes.push(waveLfo, gSurf, fSurf, gLow);
    }

    buildObsidianPad(ctx) {
      // Warm velvet minor9 chord progression cycling slowly through lush dark reverb
      const chords = [
        [110.0, 164.81, 196.0, 246.94], // Am9
        [87.31, 130.81, 164.81, 220.0], // Fmaj7
        [98.0, 146.83, 196.0, 220.0],   // G6add9
        [82.41, 123.47, 146.83, 196.0]  // Em7
      ];
      let idx = 0;
      const playChord = () => {
        if (!this.ctx || !this.reverb || this.activeKey !== "obsidian-pad") return;
        const now = this.ctx.currentTime;
        const notes = chords[idx % chords.length];
        idx++;
        const lp = this.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(340, now);
        lp.frequency.linearRampToValueAtTime(620, now + 2.6);
        lp.frequency.exponentialRampToValueAtTime(280, now + 6.4);
        lp.connect(this.reverb);
        lp.connect(this.master);

        notes.forEach((f, i) => {
          const osc = this.ctx.createOscillator();
          osc.type = i === 0 ? "sine" : "triangle";
          osc.frequency.value = f;
          osc.detune.value = (i - 1.5) * 4.5;
          const env = this.ctx.createGain();
          env.gain.setValueAtTime(0.0001, now);
          env.gain.linearRampToValueAtTime(i === 0 ? 0.14 : 0.055, now + 1.8);
          env.gain.exponentialRampToValueAtTime(0.0001, now + 6.6);
          osc.connect(env);
          env.connect(lp);
          osc.start(now);
          osc.stop(now + 6.8);
        });
      };
      playChord();
      this.timers.push(setInterval(playChord, 5800));
    }

    buildCosmosDrift(ctx) {
      // Velvet sub-drone with gentle cathedral reverb (zero harsh buzz)
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 220;
      lp.Q.value = 0.7;
      lp.connect(this.master);
      if (this.reverb) lp.connect(this.reverb);

      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.frequency.value = 0.05;
      lfoG.gain.value = 75;
      lfo.connect(lfoG);
      lfoG.connect(lp.frequency);
      lfo.start();
      this.activeNodes.push(lp, lfo, lfoG);

      [55.0, 82.41, 110.0].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = f;
        osc.detune.value = (i - 1) * 3.5;
        g.gain.value = i === 0 ? 0.22 : 0.08;
        osc.connect(g);
        g.connect(lp);
        osc.start();
        this.activeNodes.push(osc, g);
      });
    }

    buildWind(ctx) {
      const w1 = this.addNoiseLayer(ctx, "brown", 70, 380, 0.62, true);
      const w2 = this.addNoiseLayer(ctx, "pink", 220, 680, 0.16, true);
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = 0.095;
      lg.gain.value = 180;
      lfo.connect(lg);
      lg.connect(w1.lp.frequency);
      lg.connect(w2.lp.frequency);
      lfo.start();
      this.activeNodes.push(lfo, lg);
    }
  }

  window.StryxAmbientAudio = StryxAmbientAudio;
})();
