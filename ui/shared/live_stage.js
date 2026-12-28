/**
 * STRYX Live Stage Engine v5.0 — Per-Theme Lighting, Particles & Real FFT Audio Reactivity
 * Every single theme defines its own bespoke atmosphere:
 *   - ZERO generic halo circle slapped on landscapes or planets!
 *   - Zero wave/ripple distortion on buildings, rings, horizons, or faces.
 *   - Real bass/mid/high FFT energy drives unique per-theme music visuals
 *     (lunar silk waves, accretion flares, aurora curtains, rocket embers,
 *      sweeping lighthouse beam, cherry-blossom bursts, neon rain tempo).
 */
(function () {
  const VERT_SRC = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uTexOpen;
    uniform sampler2D uTexClosed;
    uniform float uTime;
    uniform float uBlink;
    uniform float uMode;      // 0.0 = character, 1.0 = cosmos, 2.0 = scenic
    uniform float uSwayScale; // bespoke hair/motion intensity per character
    uniform float uBass;      // real audio bass energy 0..1
    uniform float uMid;       // real audio mid energy 0..1
    uniform float uHigh;      // real audio high energy 0..1
    uniform vec2 uMouse;
    uniform vec2 uRes;
    uniform vec2 uTexSize;
    uniform vec2 uFaceCenter;
    uniform vec3 uAccent;
    uniform vec3 uThemeTint;

    void main() {
      vec2 uv = vec2(vUv.x, 1.0 - vUv.y);

      float canvasAspect = uRes.x / max(uRes.y, 1.0);
      float texAspect = uTexSize.x / max(uTexSize.y, 1.0);
      vec2 baseUv;
      baseUv.y = uv.y;
      baseUv.x = uv.x * (canvasAspect / texAspect);

      // Gentle overscan anchored at left-center so edges stay clean on wide/ultrawide displays
      baseUv.x = (baseUv.x - 0.015) * 0.965 + 0.02;
      baseUv.y = (baseUv.y - 0.5) * 0.965 + 0.5;
      baseUv += uMouse * vec2(0.0038, 0.0022);

      if (baseUv.x > 0.99 || baseUv.y < -0.02 || baseUv.y > 1.02) {
        gl_FragColor = vec4(0.0);
        return;
      }

      vec2 sampleUv = baseUv;
      float coreOpaque = 0.0;

      if (uMode < 0.5) {
        // CHARACTER MODE: Face, neck, shoulders & torso stay 100% locked; outer hair flows smoothly.
        float headDist = length((baseUv - uFaceCenter) * vec2(1.55, 1.18));
        float torsoDist = length((baseUv - vec2(uFaceCenter.x - 0.015, 0.72)) * vec2(1.38, 0.92));

        float bodySolid = max(
          1.0 - smoothstep(0.105, 0.185, headDist),
          1.0 - smoothstep(0.145, 0.235, torsoDist)
        );
        float outsideBody = 1.0 - bodySolid;

        float leftCascade = smoothstep(0.22, 0.06, baseUv.x) * smoothstep(0.74, 0.56, baseUv.y) * outsideBody;
        float rightTips = smoothstep(0.29, 0.46, baseUv.x) * smoothstep(0.12, 0.42, baseUv.y) * outsideBody;
        float crown = smoothstep(0.20, 0.04, baseUv.y) * outsideBody;
        float swayMask = clamp(leftCascade * 1.15 + rightTips * 1.05 + crown * 0.65, 0.0, 1.0);

        float speedBoost = 1.0 + uBass * 0.35;
        float w1 = sin(baseUv.y * 4.5 - uTime * 1.38 * speedBoost + baseUv.x * 1.8);
        float w2 = sin(baseUv.y * 7.2 - uTime * 2.02 * speedBoost + baseUv.x * 2.6) * 0.24;
        float amp = (0.0044 * uSwayScale) * (1.0 + uBass * 0.25) * swayMask;
        sampleUv = clamp(baseUv + vec2((w1 + w2) * amp, w2 * amp * 0.20), 0.0, 1.0);

        float dressCore = (1.0 - smoothstep(0.13, 0.22, torsoDist)) * smoothstep(0.46, 0.56, baseUv.y);
        coreOpaque = max(1.0 - smoothstep(0.09, 0.14, headDist), dressCore);
      } else if (uMode < 1.5) {
        // COSMOS MODE: Distortion-free cinematic breathing zoom (gentle bass expansion)
        float zoom = 1.0 - sin(uTime * 0.20) * 0.0055 - uBass * 0.012;
        vec2 centered = (baseUv - uFaceCenter) * zoom + uFaceCenter;
        float d = length(centered - uFaceCenter);
        sampleUv = clamp(centered, 0.0, 1.0);
        coreOpaque = 1.0 - smoothstep(0.05, 0.24, d);
      } else {
        // SCENIC MODE: Zero warping on architecture/horizon/water
        sampleUv = clamp(baseUv, 0.0, 1.0);
        coreOpaque = 0.0;
      }

      vec3 cOpen = texture2D(uTexOpen, sampleUv).rgb;
      vec3 cClosed = texture2D(uTexClosed, sampleUv).rgb;
      vec3 col = mix(cOpen, cClosed, clamp(uBlink, 0.0, 1.0));

      float maxC = max(col.r, max(col.g, col.b));
      float keyedAlpha = smoothstep(0.02, 0.16, maxC);
      float alpha = max(keyedAlpha, coreOpaque);

      // Soft right-edge fade into dark void behind search bar
      alpha *= (1.0 - smoothstep(0.47, 0.62, baseUv.x));

      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 tintMix = mix(uThemeTint, uAccent, 0.35);

      if (uMode < 0.5) {
        // Characters: delicate silk hair-highlight sweep + subtle bass rim pulse
        float sweep = sin(baseUv.x * 4.2 + baseUv.y * 2.5 - uTime * 0.90);
        float sheen = smoothstep(0.70, 1.0, sweep) * lum * (0.065 + uHigh * 0.14);
        float rimGlow = lum * (0.035 + uBass * 0.10) * smoothstep(0.14, 0.46, baseUv.x);
        col += tintMix * (rimGlow + sheen);
      } else if (uMode < 1.5) {
        // Cosmos: gentle core brightness bloom synced to bass/mids
        float breath = 0.97 + 0.03 * sin(uTime * 0.72) + uBass * 0.11;
        col *= breath;
        col += tintMix * (lum * (0.04 + uMid * 0.08));
      } else {
        // Scenic: preserve crisp contrast, add only gentle atmospheric sheen on high energy
        col += tintMix * (lum * (0.015 + uHigh * 0.045));
      }

      gl_FragColor = vec4(col, alpha);
    }
  `;

  function hexToRgbTuple(hex) {
    const clean = (hex || "#ffffff").replace("#", "");
    if (clean.length !== 6) return [255, 255, 255];
    return [
      parseInt(clean.slice(0, 2), 16) || 255,
      parseInt(clean.slice(2, 4), 16) || 255,
      parseInt(clean.slice(4, 6), 16) || 255
    ];
  }

  function mixRgb(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }

  function drawFourPointStar(ctx, x, y, r, rot, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = color;
    ctx.beginPath();
    const inner = r * 0.22;
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r : inner;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  class LiveStage {
    constructor(opts) {
      this.skyCanvas = opts.skyCanvas;
      this.glCanvas = opts.glCanvas || null;
      this.fxCanvas = opts.fxCanvas || null;
      this.skyCtx = this.skyCanvas.getContext("2d");
      this.fxCtx = this.fxCanvas ? this.fxCanvas.getContext("2d") : null;

      this.theme = opts.theme || "anime-selene";
      this.accentHex = opts.accent || "#ffffff";
      this.accentRgb = hexToRgbTuple(this.accentHex);
      this.shootingStars = opts.shootingStars !== false;
      this.homeBlink = opts.homeBlink !== false;
      this.cursorSparkles = opts.cursorSparkles !== false;
      this.paused = false;
      this.audioPlaying = false;
      this.compact = !!opts.compact;
      this.characterBasePath = opts.characterBasePath || "/assets/themes";

      // Real FFT energy targets + smoothed values (0..1)
      this.fftTarget = { bass: 0, mid: 0, high: 0, at: 0 };
      this.fft = { bass: 0, mid: 0, high: 0 };

      this.w = 1;
      this.h = 1;
      this.time = 0;
      this.lastFrame = performance.now();
      this.lastRenderAt = 0;
      this.lastInteractionAt = performance.now();
      this.mouseTarget = { x: 0, y: 0 };
      this.mouse = { x: 0, y: 0 };

      this.blinkValue = 0;
      this.blinkQueue = [];
      this.nextBlinkAt = performance.now() + 2600 + Math.random() * 2600;

      this.stars = [];
      this.meteors = [];
      this.sparkles = [];
      this.lastSparkle = 0;

      // Per-theme particle pools
      this.petals = Array.from({ length: this.compact ? 18 : 36 }, () => ({
        x: Math.random() * 0.56, y: Math.random(),
        vx: 0.015 + Math.random() * 0.022, vy: 0.024 + Math.random() * 0.032,
        r: 2.0 + Math.random() * 3.1, rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 1.5, phase: Math.random() * Math.PI * 2
      }));
      this.rainDrops = Array.from({ length: this.compact ? 50 : 120 }, () => ({
        x: Math.random() * 0.58, y: Math.random(),
        len: 10 + Math.random() * 20, speed: 0.48 + Math.random() * 0.58,
        a: 0.14 + Math.random() * 0.30
      }));
      this.snowMist = Array.from({ length: this.compact ? 22 : 48 }, () => ({
        x: Math.random() * 0.58, y: Math.random(),
        vx: 0.008 + Math.random() * 0.014, vy: 0.012 + Math.random() * 0.020,
        r: 1.0 + Math.random() * 2.1, a: 0.22 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2
      }));
      this.embers = Array.from({ length: this.compact ? 18 : 40 }, () => ({
        x: 0.05 + Math.random() * 0.46, y: Math.random(),
        vy: 0.04 + Math.random() * 0.09, r: 0.9 + Math.random() * 2.2,
        drift: 0.01 + Math.random() * 0.03, phase: Math.random() * Math.PI * 2,
        a: 0.3 + Math.random() * 0.65
      }));
      this.orbits = Array.from({ length: this.compact ? 22 : 44 }, (_, i) => ({
        ang: (i / (this.compact ? 22 : 44)) * Math.PI * 2,
        rad: 0.72 + Math.random() * 0.65,
        speed: (0.28 + Math.random() * 0.42) * (i % 2 === 0 ? 1 : -0.6),
        r: 0.8 + Math.random() * 1.9,
        a: 0.28 + Math.random() * 0.62
      }));
      this.motes = Array.from({ length: this.compact ? 16 : 36 }, () => ({
        x: Math.random() * 0.52, y: Math.random(),
        vy: 0.01 + Math.random() * 0.028, r: 0.8 + Math.random() * 2.3,
        phase: Math.random() * Math.PI * 2, a: 0.2 + Math.random() * 0.55
      }));

      this.gl = null;
      this.glReady = false;
      this.textures = {};
      this.activeCharKey = null;

      // Bespoke per-theme visual & music FX configuration
      this.charConfigs = {
        "anime-selene": {
          open: "anime-selene/open.jpg", closed: "anime-selene/closed.jpg",
          face: [0.27, 0.36], hasBlink: true, mode: 0.0, sway: 1.0,
          tint: [208, 224, 255],
          halo: { pos: [0.25, 0.38], rad: 0.46, peak: 0.24 },
          fx: "selene", music: "lunar_waves"
        },
        "anime-vespera": {
          open: "anime-vespera/open.jpg", closed: "anime-vespera/closed.jpg",
          face: [0.27, 0.35], hasBlink: true, mode: 0.0, sway: 0.82,
          tint: [232, 190, 255],
          halo: { pos: [0.28, 0.34], rad: 0.42, peak: 0.20 },
          fx: "vespera", music: "silk_bars"
        },
        "anime-nyx": {
          open: "anime-nyx/open.jpg", closed: "anime-nyx/closed.jpg",
          face: [0.26, 0.36], hasBlink: true, mode: 0.0, sway: 1.15,
          tint: [148, 218, 255],
          halo: { pos: [0.23, 0.40], rad: 0.40, peak: 0.19 },
          fx: "nyx", music: "cyber_wave"
        },
        "cosmos-blackhole": {
          open: "cosmos-blackhole/open.jpg", closed: "cosmos-blackhole/open.jpg",
          face: [0.242, 0.492], hasBlink: false, mode: 1.0, sway: 0.0,
          tint: [255, 206, 152], tilt: 0.34,
          halo: { pos: [0.242, 0.470], rad: 0.34, peak: 0.18 },
          fx: "blackhole", music: "accretion"
        },
        "cosmos-saturn": {
          open: "cosmos-saturn/open.jpg", closed: "cosmos-saturn/open.jpg",
          face: [0.265, 0.485], hasBlink: false, mode: 1.0, sway: 0.0,
          tint: [226, 232, 244], tilt: -0.46,
          halo: null,
          fx: "saturn", music: "ring_pulse"
        },
        "cosmos-exoplanet": {
          open: "cosmos-exoplanet/open.jpg", closed: "cosmos-exoplanet/open.jpg",
          face: [0.262, 0.495], hasBlink: false, mode: 1.0, sway: 0.0,
          tint: [138, 228, 244],
          halo: { pos: [0.16, 0.36], rad: 0.28, peak: 0.11 },
          fx: "exoplanet", music: "limb_glow"
        },
        "cosmos-nebula": {
          open: "cosmos-nebula/open.jpg", closed: "cosmos-nebula/open.jpg",
          face: [0.25, 0.50], hasBlink: false, mode: 1.0, sway: 0.0,
          tint: [198, 148, 255],
          halo: { pos: [0.25, 0.48], rad: 0.44, peak: 0.15 },
          fx: "nebula", music: "cloud_bloom"
        },
        "cosmos-iss": {
          open: "cosmos-iss/open.jpg", closed: "cosmos-iss/open.jpg",
          face: [0.25, 0.45], hasBlink: false, mode: 1.0, sway: 0.0,
          tint: [176, 222, 255],
          halo: null,
          fx: "iss", music: "telemetry"
        },
        "cosmos-starship": {
          open: "cosmos-starship/open.jpg", closed: "cosmos-starship/open.jpg",
          face: [0.20, 0.46], anchor: [0.236, 0.652], hasBlink: false, mode: 1.0, sway: 0.0,
          tint: [186, 220, 255],
          halo: null,
          fx: "starship", music: "thruster"
        },
        "cosmos-jupiter": {
          open: "cosmos-jupiter/open.jpg", closed: "cosmos-jupiter/open.jpg",
          face: [0.215, 0.505], hasBlink: false, mode: 1.0, sway: 0.0,
          tint: [238, 182, 134],
          halo: null,
          fx: "jupiter", music: "jetstream"
        },
        "cosmos-earth": {
          open: "cosmos-earth/open.jpg", closed: "cosmos-earth/open.jpg",
          face: [0.25, 0.48], hasBlink: false, mode: 1.0, sway: 0.0,
          tint: [112, 194, 255],
          halo: null,
          fx: "earth", music: "limb_glow"
        },
        "scene-torii": {
          open: "scene-torii/open.jpg", closed: "scene-torii/open.jpg",
          face: [0.23, 0.45], hasBlink: false, mode: 2.0, sway: 0.0,
          tint: [255, 176, 196],
          halo: null, // ZERO generic halo behind landscapes!
          fx: "torii", music: "torii_petals"
        },
        "scene-cybercity": {
          open: "scene-cybercity/open.jpg", closed: "scene-cybercity/open.jpg",
          face: [0.24, 0.45], hasBlink: false, mode: 2.0, sway: 0.0,
          tint: [120, 226, 255],
          halo: null,
          fx: "cybercity", music: "neon_rain"
        },
        "scene-fuji": {
          open: "scene-fuji/open.jpg", closed: "scene-fuji/open.jpg",
          face: [0.245, 0.365], hasBlink: false, mode: 2.0, sway: 0.0,
          tint: [212, 228, 255],
          halo: null,
          fx: "fuji", music: "horizon_silk"
        },
        "scene-aurora": {
          open: "scene-aurora/open.jpg", closed: "scene-aurora/open.jpg",
          face: [0.24, 0.25], hasBlink: false, mode: 2.0, sway: 0.0,
          tint: [92, 238, 198],
          halo: null,
          fx: "aurora", music: "aurora_curtain"
        },
        "scene-lighthouse": {
          open: "scene-lighthouse/open.jpg", closed: "scene-lighthouse/open.jpg",
          face: [0.114, 0.606], anchor: [0.114, 0.606], hasBlink: false, mode: 2.0, sway: 0.0,
          tint: [232, 238, 255],
          halo: null,
          fx: "lighthouse", music: "beam_pulse"
        }
      };

      this.initGL();
      this.resize();
      this.setTheme(this.theme);

      this._onResize = () => this.resize();
      this._onMouseMove = (e) => {
        const rect = this.skyCanvas.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        this.mouseTarget.x = (cx / Math.max(rect.width, 1)) * 2 - 1;
        this.mouseTarget.y = (cy / Math.max(rect.height, 1)) * 2 - 1;
        this.lastInteractionAt = performance.now();
        if (!this.paused && this.cursorSparkles && cx >= 0 && cy >= 0 && cx <= rect.width && cy <= rect.height) {
          const now = performance.now();
          if (now - this.lastSparkle > 26) {
            this.lastSparkle = now;
            const isDiamond = Math.random() > 0.32;
            this.sparkles.push({
              x: cx + (Math.random() - 0.5) * 8,
              y: cy + (Math.random() - 0.5) * 8,
              vx: (Math.random() - 0.5) * 0.9,
              vy: -0.35 - Math.random() * 0.85,
              r: isDiamond ? 3.2 + Math.random() * 3.8 : 1.1 + Math.random() * 1.4,
              rot: Math.random() * Math.PI,
              vrot: (Math.random() - 0.5) * 0.08,
              diamond: isDiamond,
              life: 1
            });
          }
        }
      };

      this._onVisibility = () => {
        if (!document.hidden && !this._raf && !this._destroyed) {
          this.lastFrame = performance.now();
          this.loop();
        }
      };
      this._destroyed = false;
      window.addEventListener("resize", this._onResize);
      window.addEventListener("mousemove", this._onMouseMove);
      document.addEventListener("visibilitychange", this._onVisibility);

      this._raf = null;
      this.loop();
    }

    destroy() {
      this._destroyed = true;
      if (this._raf) cancelAnimationFrame(this._raf);
      window.removeEventListener("resize", this._onResize);
      window.removeEventListener("mousemove", this._onMouseMove);
      document.removeEventListener("visibilitychange", this._onVisibility);
    }

    setAudioPlaying(isPlaying) {
      this.audioPlaying = !!isPlaying;
    }

    setAudioBands(bass, mid, high) {
      this.fftTarget = {
        bass: Math.max(0, Math.min(1, Number(bass) || 0)),
        mid: Math.max(0, Math.min(1, Number(mid) || 0)),
        high: Math.max(0, Math.min(1, Number(high) || 0)),
        at: performance.now()
      };
    }

    updateAudioBands(now) {
      if (!this.audioPlaying) {
        this.fft.bass += (0 - this.fft.bass) * 0.08;
        this.fft.mid += (0 - this.fft.mid) * 0.08;
        this.fft.high += (0 - this.fft.high) * 0.08;
        return;
      }
      // Use real FFT whenever fresh (< 500ms); otherwise gentle organic multi-harmonic pulse
      const fresh = now - this.fftTarget.at < 500;
      const tb = fresh ? this.fftTarget.bass : (0.34 + 0.28 * Math.pow(0.5 + 0.5 * Math.sin(this.time * 4.3), 2));
      const tm = fresh ? this.fftTarget.mid : (0.28 + 0.22 * (0.5 + 0.5 * Math.sin(this.time * 6.7 + 1.1)));
      const th = fresh ? this.fftTarget.high : (0.22 + 0.20 * (0.5 + 0.5 * Math.cos(this.time * 10.2 + 0.4)));
      const atk = tb > this.fft.bass ? 0.34 : 0.11;
      this.fft.bass += (tb - this.fft.bass) * atk;
      this.fft.mid += (tm - this.fft.mid) * 0.2;
      this.fft.high += (th - this.fft.high) * 0.24;
    }

    initGL() {
      if (!this.glCanvas) return;
      const glOpts = { alpha: true, antialias: true, premultipliedAlpha: false };
      const gl = this.glCanvas.getContext("webgl2", glOpts) || this.glCanvas.getContext("webgl", glOpts);
      if (!gl) return;
      this.gl = gl;

      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
      };
      const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
      const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!vs || !fs) return;

      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const aPos = gl.getAttribLocation(prog, "aPos");
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      this.uLoc = {
        texOpen: gl.getUniformLocation(prog, "uTexOpen"),
        texClosed: gl.getUniformLocation(prog, "uTexClosed"),
        time: gl.getUniformLocation(prog, "uTime"),
        blink: gl.getUniformLocation(prog, "uBlink"),
        mode: gl.getUniformLocation(prog, "uMode"),
        swayScale: gl.getUniformLocation(prog, "uSwayScale"),
        bass: gl.getUniformLocation(prog, "uBass"),
        mid: gl.getUniformLocation(prog, "uMid"),
        high: gl.getUniformLocation(prog, "uHigh"),
        mouse: gl.getUniformLocation(prog, "uMouse"),
        res: gl.getUniformLocation(prog, "uRes"),
        texSize: gl.getUniformLocation(prog, "uTexSize"),
        faceCenter: gl.getUniformLocation(prog, "uFaceCenter"),
        accent: gl.getUniformLocation(prog, "uAccent"),
        themeTint: gl.getUniformLocation(prog, "uThemeTint")
      };
      this.glReady = true;
    }

    resolveAssetUrl(src) {
      if (!src) return "";
      if (src.startsWith("/") || src.startsWith("http://") || src.startsWith("https://") || src.startsWith("./") || src.startsWith("data:")) {
        return src;
      }
      return `${this.characterBasePath}/${src}`;
    }

    registerCustomTheme(id, opts) {
      const mode = typeof opts.mode === "number" ? opts.mode : 0.0;
      const next = {
        open: opts.openUrl,
        closed: opts.closedUrl || opts.openUrl,
        face: Array.isArray(opts.face) && opts.face.length === 2 ? opts.face : [0.27, 0.35],
        hasBlink: !!opts.hasBlink,
        mode,
        sway: mode < 0.5 ? 1.0 : 0.0,
        tint: [220, 226, 255],
        halo: mode < 0.5 ? { pos: [0.26, 0.38], rad: 0.42, peak: 0.18 } : null,
        fx: mode < 0.5 ? "selene" : (mode < 1.5 ? "nebula" : "fuji"),
        music: mode < 0.5 ? "lunar_waves" : "horizon_silk"
      };
      const prev = this.charConfigs[id];
      const changed = !prev || prev.open !== next.open || prev.closed !== next.closed;
      this.charConfigs[id] = next;
      if (changed && this.textures[id]) {
        if (this.gl) {
          if (this.textures[id].openTex) this.gl.deleteTexture(this.textures[id].openTex);
          if (this.textures[id].closedTex) this.gl.deleteTexture(this.textures[id].closedTex);
        }
        delete this.textures[id];
      }
      if (this.theme === id && changed) this.loadCharTextures(id);
    }

    loadCharTextures(themeId) {
      const cfg = this.charConfigs[themeId];
      if (!cfg || this.textures[themeId]) return;

      const entry = {
        openTex: null, closedTex: null,
        imgOpen: new Image(), imgClosed: new Image(),
        texW: 1376, texH: 774, readyOpen: false, readyClosed: false
      };
      this.textures[themeId] = entry;

      const upload = (img, isOpen) => {
        if (this.glReady && this.gl) {
          const gl = this.gl;
          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          if (isOpen) entry.openTex = tex;
          else entry.closedTex = tex;
        }
        if (isOpen) {
          entry.texW = img.naturalWidth || 1376;
          entry.texH = img.naturalHeight || 774;
          entry.readyOpen = true;
        } else {
          entry.readyClosed = true;
        }
      };

      entry.imgOpen.crossOrigin = "anonymous";
      entry.imgClosed.crossOrigin = "anonymous";
      entry.imgOpen.onload = () => upload(entry.imgOpen, true);
      entry.imgClosed.onload = () => upload(entry.imgClosed, false);
      entry.imgOpen.src = this.resolveAssetUrl(cfg.open);
      entry.imgClosed.src = this.resolveAssetUrl(cfg.closed);
    }

    setTheme(themeId) {
      this.theme = themeId || "anime-selene";
      if (this.charConfigs[this.theme]) {
        this.activeCharKey = this.theme;
        this.loadCharTextures(this.theme);
        // Evict inactive GPU textures to keep VRAM lean!
        for (const k of Object.keys(this.textures)) {
          if (k !== this.theme) {
            const old = this.textures[k];
            if (this.gl) {
              if (old.openTex) this.gl.deleteTexture(old.openTex);
              if (old.closedTex) this.gl.deleteTexture(old.closedTex);
            }
            delete this.textures[k];
          }
        }
        if (this.glCanvas) this.glCanvas.style.opacity = "1";
      } else {
        this.activeCharKey = null;
        if (this.glReady && this.gl) {
          this.gl.clearColor(0, 0, 0, 0);
          this.gl.clear(this.gl.COLOR_BUFFER_BIT);
        }
        if (this.glCanvas) this.glCanvas.style.opacity = "0";
      }
    }

    setOptions(opts) {
      if (opts.accent) {
        this.accentHex = opts.accent;
        this.accentRgb = hexToRgbTuple(opts.accent);
      }
      if (typeof opts.shootingStars === "boolean") this.shootingStars = opts.shootingStars;
      if (typeof opts.homeBlink === "boolean") this.homeBlink = opts.homeBlink;
      if (typeof opts.cursorSparkles === "boolean") this.cursorSparkles = opts.cursorSparkles;
      if (typeof opts.paused === "boolean") {
        const wasPaused = this.paused;
        this.paused = opts.paused;
        if (wasPaused && !this.paused && !this._raf && !this._destroyed && !document.hidden) {
          this.lastFrame = performance.now();
          this.loop();
        }
      }
      if (opts.theme) this.setTheme(opts.theme);
    }

    triggerBlink(doubleBlink) {
      const cfg = this.activeCharKey && this.charConfigs[this.activeCharKey];
      if (!cfg || !cfg.hasBlink) return;
      const now = performance.now();
      this.blinkQueue.push({ start: now, dur: 175 });
      if (doubleBlink) this.blinkQueue.push({ start: now + 260, dur: 170 });
    }

    spawnShootingStar() {
      const fromRight = Math.random() > 0.18;
      const x = fromRight ? this.w * (0.52 + Math.random() * 0.5) : this.w * (0.12 + Math.random() * 0.4);
      const y = Math.random() * this.h * 0.44;
      const speed = (this.compact ? 6.5 : 10.5) + Math.random() * 7;
      const angle = Math.PI * (0.76 + Math.random() * 0.13);
      this.meteors.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        len: (this.compact ? 65 : 120) + Math.random() * 95,
        life: 1,
        decay: 0.015 + Math.random() * 0.012
      });
    }

    resize() {
      const rect = this.skyCanvas.parentElement
        ? this.skyCanvas.parentElement.getBoundingClientRect()
        : { width: window.innerWidth, height: window.innerHeight };
      this.w = Math.max(1, Math.round(rect.width));
      this.h = Math.max(1, Math.round(rect.height));
      const dprGl = Math.min(window.devicePixelRatio || 1, 1.35);
      if (this.skyCanvas) {
        this.skyCanvas.width = this.w;
        this.skyCanvas.height = this.h;
      }
      if (this.fxCanvas) {
        this.fxCanvas.width = this.w;
        this.fxCanvas.height = this.h;
      }
      if (this.glCanvas) {
        this.glCanvas.width = Math.round(this.w * dprGl);
        this.glCanvas.height = Math.round(this.h * dprGl);
      }
      this.skyCtx.setTransform(1, 0, 0, 1, 0, 0);
      if (this.fxCtx) this.fxCtx.setTransform(1, 0, 0, 1, 0, 0);
      if (this.gl) this.gl.viewport(0, 0, this.glCanvas.width, this.glCanvas.height);

      const count = this.compact ? 42 : 98;
      this.stars = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        r: i % 10 === 0 ? 3.2 + Math.random() * 2.5 : 0.65 + Math.random() * 1.45,
        diamond: i % 10 === 0,
        a: 0.25 + Math.random() * 0.72,
        speed: 0.6 + Math.random() * 1.9,
        phase: Math.random() * Math.PI * 2,
        depth: 0.2 + Math.random() * 0.8
      }));
    }

    updateBlink(now) {
      if (this.homeBlink && !this.paused && this.activeCharKey && this.charConfigs[this.activeCharKey]?.hasBlink && now >= this.nextBlinkAt) {
        this.triggerBlink(Math.random() < 0.24);
        this.nextBlinkAt = now + 2900 + Math.random() * 3400;
      }
      let v = 0;
      for (let i = this.blinkQueue.length - 1; i >= 0; i--) {
        const b = this.blinkQueue[i];
        const elapsed = now - b.start;
        if (elapsed >= b.dur) {
          this.blinkQueue.splice(i, 1);
          continue;
        }
        if (elapsed >= 0) {
          const t = elapsed / b.dur;
          const k = t < 0.30 ? (t / 0.30) : (t < 0.50 ? 1.0 : (1.0 - (t - 0.50) / 0.50));
          v = Math.max(v, k * k * (3 - 2 * k));
        }
      }
      this.blinkValue = v;
    }

    themeTint(cfg) {
      return mixRgb(cfg && cfg.tint ? cfg.tint : [220, 226, 255], this.accentRgb, 0.35);
    }

    /**
     * Exact inverse of the WebGL2 vertex/fragment UV transform so beams, flares, orbits
     * and plumes lock pixel-accurately onto the artwork across EVERY screen aspect ratio!
     */
    texToScreen(tx, ty) {
      const entry = this.activeCharKey && this.textures[this.activeCharKey];
      const texAspect = entry ? (entry.texW / Math.max(entry.texH, 1)) : (1344 / 756);
      const canvasAspect = this.w / Math.max(this.h, 1);
      const adjTx = tx - this.mouse.x * 0.0038;
      const adjTy = ty - this.mouse.y * 0.0022;
      const uvX = (((adjTx - 0.02) / 0.965) + 0.015) * (texAspect / Math.max(canvasAspect, 0.1));
      const uvY = ((adjTy - 0.5) / 0.965) + 0.5;
      return { x: uvX * this.w, y: uvY * this.h };
    }

    /**
     * Bespoke BEHIND-subject atmosphere & music visuals (never slapped uniformly on every theme!).
     */
    renderAtmosphereBehind(ctx) {
      const cfg = this.charConfigs[this.activeCharKey];
      if (!cfg) return;
      const [tr, tg, tb] = this.themeTint(cfg);
      const { bass, mid, high } = this.fft;

      // 1. Placed glow ONLY on themes where rim lighting belongs (zero circle on landscapes!)
      if (cfg.halo) {
        const hp = this.texToScreen(cfg.halo.pos[0], cfg.halo.pos[1]);
        const hx = hp.x;
        const hy = hp.y;
        const baseR = Math.min(this.w, this.h) * cfg.halo.rad;
        const rad = baseR * (1.0 + bass * 0.22 + 0.04 * Math.sin(this.time * 1.1));
        const peak = Math.min(0.55, cfg.halo.peak * (0.9 + 0.1 * Math.sin(this.time * 1.1) + bass * 0.95));
        const halo = ctx.createRadialGradient(hx, hy, rad * 0.06, hx, hy, rad);
        halo.addColorStop(0, `rgba(${tr},${tg},${tb},${peak.toFixed(3)})`);
        halo.addColorStop(0.45, `rgba(${tr},${tg},${tb},${(peak * 0.38).toFixed(3)})`);
        halo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(hx, hy, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Per-theme music visual (NO generic spinning ring!)
      if (!this.audioPlaying || this.compact) return;
      const cp = this.texToScreen(cfg.halo ? cfg.halo.pos[0] : cfg.face[0], cfg.halo ? cfg.halo.pos[1] : cfg.face[1]);
      const cx = cp.x;
      const cy = cp.y;
      const minD = Math.min(this.w, this.h);

      if (cfg.music === "lunar_waves") {
        ctx.save();
        for (let k = 0; k < 3; k++) {
          const ph = (this.time * 0.42 + k * 0.33) % 1;
          const r = minD * (0.16 + ph * 0.32 + bass * 0.06);
          const a = (1 - ph) * (0.14 + bass * 0.34);
          ctx.strokeStyle = `rgba(${tr},${tg},${tb},${a.toFixed(3)})`;
          ctx.lineWidth = 1.1 + bass * 1.8;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      } else if (cfg.music === "accretion" || cfg.music === "ring_pulse") {
        const tilt = typeof cfg.tilt === "number" ? cfg.tilt : -0.46;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.globalCompositeOperation = "lighter";
        for (let k = 0; k < 2; k++) {
          const rx = minD * ((cfg.music === "accretion" ? 0.42 : 0.46) + k * 0.055 + bass * 0.04);
          const ry = rx * (cfg.music === "accretion" ? 0.16 : 0.25);
          ctx.strokeStyle = `rgba(${tr},${tg},${tb},${((0.12 + bass * 0.28) * (k === 0 ? 1 : 0.5)).toFixed(3)})`;
          ctx.lineWidth = (k === 0 ? 3.5 : 1.8) + bass * 2.5;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      } else if (cfg.music === "cloud_bloom") {
        for (let k = 0; k < 3; k++) {
          const ox = cx + Math.sin(this.time * 0.5 + k * 2.1) * minD * 0.09;
          const oy = cy + Math.cos(this.time * 0.4 + k * 2.4) * minD * 0.09;
          const r = minD * (0.20 + bass * 0.14);
          const g = ctx.createRadialGradient(ox, oy, 4, ox, oy, r);
          g.addColorStop(0, `rgba(${tr},${tg},${tb},${(0.10 + mid * 0.18).toFixed(3)})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(ox, oy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (cfg.music === "thruster") {
        // Starship Raptor plume aligned to exact engine bells [0.236, 0.652] — smooth zero-edge fade!
        const ep = this.texToScreen(0.236, 0.652);
        const r = minD * (0.16 + bass * 0.14);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.translate(ep.x, ep.y);
        ctx.rotate(1.18);
        ctx.scale(1.8, 0.58);
        const g = ctx.createRadialGradient(r * 0.16, 0, 1, r * 0.16, 0, r * 0.55);
        g.addColorStop(0.0, `rgba(240,248,255,${(0.45 + bass * 0.42).toFixed(3)})`);
        g.addColorStop(0.32, `rgba(148,198,255,${(0.22 + mid * 0.24).toFixed(3)})`);
        g.addColorStop(0.75, `rgba(110,165,245,${(0.05 + bass * 0.08).toFixed(3)})`);
        g.addColorStop(1.0, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(r * 0.16, 0, r * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (cfg.music === "aurora_curtain") {
        const bands = 2;
        for (let b = 0; b < bands; b++) {
          const grad = ctx.createLinearGradient(0, this.h * 0.04, 0, this.h * 0.48);
          grad.addColorStop(0, "rgba(0,0,0,0)");
          grad.addColorStop(0.5, `rgba(${tr},${tg},${tb},${(0.11 + mid * 0.22 + bass * 0.14).toFixed(3)})`);
          grad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          const baseH = this.h * (0.20 + b * 0.08);
          ctx.moveTo(0, baseH);
          for (let x = 0; x <= this.w * 0.58; x += 24) {
            const y = baseH + Math.sin(x * 0.008 + this.time * (0.9 + b * 0.35)) * (20 + bass * 34)
              + Math.cos(x * 0.017 - this.time * 0.7) * (8 + high * 14);
            ctx.lineTo(x, y);
          }
          ctx.lineTo(this.w * 0.58, this.h * 0.48);
          ctx.lineTo(0, this.h * 0.48);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    renderCharacterGL() {
      const key = this.activeCharKey;
      if (!key) return;
      const entry = this.textures[key];
      const cfg = this.charConfigs[key];
      if (!entry || !cfg || !entry.readyOpen) return;

      if (this.glReady && this.gl && entry.openTex) {
        const gl = this.gl;
        const t = this.themeTint(cfg);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, entry.openTex);
        gl.uniform1i(this.uLoc.texOpen, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, entry.closedTex || entry.openTex);
        gl.uniform1i(this.uLoc.texClosed, 1);
        gl.uniform1f(this.uLoc.time, this.time);
        gl.uniform1f(this.uLoc.blink, cfg.hasBlink ? this.blinkValue : 0.0);
        gl.uniform1f(this.uLoc.mode, typeof cfg.mode === "number" ? cfg.mode : 0.0);
        gl.uniform1f(this.uLoc.swayScale, typeof cfg.sway === "number" ? cfg.sway : 1.0);
        gl.uniform1f(this.uLoc.bass, this.fft.bass);
        gl.uniform1f(this.uLoc.mid, this.fft.mid);
        gl.uniform1f(this.uLoc.high, this.fft.high);
        gl.uniform2f(this.uLoc.mouse, this.mouse.x, this.mouse.y);
        gl.uniform2f(this.uLoc.res, this.glCanvas.width, this.glCanvas.height);
        gl.uniform2f(this.uLoc.texSize, entry.texW, entry.texH);
        gl.uniform2f(this.uLoc.faceCenter, cfg.face[0], cfg.face[1]);
        gl.uniform3f(this.uLoc.accent, this.accentRgb[0] / 255, this.accentRgb[1] / 255, this.accentRgb[2] / 255);
        gl.uniform3f(this.uLoc.themeTint, t[0] / 255, t[1] / 255, t[2] / 255);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        const ctx = this.skyCtx;
        const img = this.blinkValue > 0.5 && entry.readyClosed ? entry.imgClosed : entry.imgOpen;
        const scale = Math.max(this.w / entry.texW, this.h / entry.texH);
        ctx.drawImage(img, 0, (this.h - entry.texH * scale) / 2, entry.texW * scale, entry.texH * scale);
      }
    }

    /**
     * Bespoke FOREGROUND theme particles & music-reactive elements.
     */
    renderScenicOverlay(ctx) {
      const cfg = this.charConfigs[this.activeCharKey];
      if (!cfg) return;
      const [tr, tg, tb] = this.themeTint(cfg);
      const { bass, mid, high } = this.fft;
      const speedMult = 1.0 + bass * 1.45;

      // Per-theme signature ambient motion
      if (cfg.fx === "torii") {
        for (const p of this.petals) {
          if (!this.paused) {
            p.x = (p.x + p.vx * 0.008 * speedMult + Math.sin(this.time * 1.4 + p.phase) * 0.0009 + 0.56) % 0.56;
            p.y = (p.y + p.vy * 0.008 * speedMult) % 1;
            p.rot += p.vrot * 0.016 * speedMult;
          }
          ctx.save();
          ctx.translate(p.x * this.w, p.y * this.h);
          ctx.rotate(p.rot);
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${(0.45 + high * 0.42).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r, p.r * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (cfg.fx === "cybercity") {
        ctx.strokeStyle = `rgba(${tr},${tg},${tb},${(0.24 + high * 0.25).toFixed(3)})`;
        ctx.lineWidth = 1;
        for (const d of this.rainDrops) {
          if (!this.paused) {
            d.y = (d.y + d.speed * 0.018 * (1 + bass * 0.7)) % 1;
            d.x = (d.x - d.speed * 0.002 + 0.58) % 0.58;
          }
          const rx = d.x * this.w;
          const ry = d.y * this.h;
          ctx.globalAlpha = Math.min(1, d.a * (1 + bass * 0.6));
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - d.len * 0.16, ry + d.len * (1 + bass * 0.25));
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else if (cfg.fx === "fuji" || cfg.fx === "aurora") {
        // Gentle alpine snow / polar mist wisps
        for (const s of this.snowMist) {
          if (!this.paused) {
            s.x = (s.x + s.vx * 0.005 * (1 + mid * 0.9) + Math.sin(this.time + s.phase) * 0.0005 + 0.58) % 0.58;
            s.y = (s.y + s.vy * 0.005 * (1 + bass * 0.6)) % 1;
          }
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${(s.a * (0.65 + high * 0.55)).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(s.x * this.w, s.y * this.h, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (cfg.fx === "lighthouse") {
        // Exact pixel-locked lantern dome [0.114, 0.606] via texToScreen()!
        // Soft atmospheric Fresnel glow + dual feathered misty beam (zero hard triangle edges!)
        const lp = this.texToScreen(0.114, 0.606);
        const len = Math.min(this.w, this.h) * (0.44 + bass * 0.08);
        const sweep = -0.10 + Math.sin(this.time * 0.52) * 0.18;
        const flareR = (this.compact ? 14 : 26) + bass * 16;

        ctx.save();
        ctx.globalCompositeOperation = "lighter";

        // 1) Rotating soft volumetric beam (two layered feathered cones, fading smoothly to zero)
        const drawSoftBeam = (angle, reach, alphaPeak) => {
          ctx.save();
          ctx.translate(lp.x, lp.y);
          ctx.rotate(angle);
          const halfSpread = reach * 0.115;
          const beam = ctx.createRadialGradient(0, 0, 2, 0, 0, reach);
          beam.addColorStop(0.0, `rgba(245,248,255,${alphaPeak.toFixed(3)})`);
          beam.addColorStop(0.28, `rgba(225,234,250,${(alphaPeak * 0.42).toFixed(3)})`);
          beam.addColorStop(0.68, `rgba(205,216,238,${(alphaPeak * 0.11).toFixed(3)})`);
          beam.addColorStop(1.0, "rgba(0,0,0,0)");
          // Vertical feather mask via soft rounded cone layers
          ctx.fillStyle = beam;
          for (const mult of [1.0, 0.58]) {
            ctx.globalAlpha = mult === 1.0 ? 0.55 : 0.72;
            ctx.beginPath();
            ctx.moveTo(0, -1.5);
            ctx.quadraticCurveTo(reach * 0.45, -halfSpread * mult, reach, -halfSpread * mult * 1.15);
            ctx.arc(0, 0, reach, -Math.atan2(halfSpread * mult * 1.15, reach), Math.atan2(halfSpread * mult * 1.15, reach));
            ctx.quadraticCurveTo(reach * 0.45, halfSpread * mult, 0, 1.5);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        };

        const intensity = 0.22 + 0.08 * Math.sin(this.time * 1.04) + bass * 0.18;
        drawSoftBeam(sweep, len, intensity);
        drawSoftBeam(sweep + Math.PI, len * 0.42, intensity * 0.45);

        // 2) Crisp lantern lens bloom + subtle glint right on the real tower dome
        ctx.globalAlpha = 1;
        const flare = ctx.createRadialGradient(lp.x, lp.y, 1, lp.x, lp.y, flareR);
        flare.addColorStop(0, `rgba(255,255,255,${(0.55 + bass * 0.35).toFixed(3)})`);
        flare.addColorStop(0.32, `rgba(220,232,255,${(0.20 + mid * 0.18).toFixed(3)})`);
        flare.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = flare;
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, flareR, 0, Math.PI * 2);
        ctx.fill();
        drawFourPointStar(ctx, lp.x, lp.y, this.compact ? 6 : 11 + high * 7, 0, "#ffffff", 0.58 + high * 0.32);

        // 3) Occasional faint storm-cloud shimmer behind lightning on strong music bass drops
        if (this.audioPlaying && bass > 0.45) {
          const skyPt = this.texToScreen(0.08, 0.34);
          const flash = ctx.createRadialGradient(skyPt.x, skyPt.y, 8, skyPt.x, skyPt.y, Math.min(this.w, this.h) * 0.38);
          flash.addColorStop(0, `rgba(235,242,255,${((bass - 0.45) * 0.32).toFixed(3)})`);
          flash.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = flash;
          ctx.beginPath();
          ctx.arc(skyPt.x, skyPt.y, Math.min(this.w, this.h) * 0.38, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (cfg.fx === "starship" || cfg.fx === "vespera") {
        // Rising embers (aligned around Raptor engine [0.236, 0.652] for Starship, velvet motes for Vespera)
        const baseColor = cfg.fx === "starship" ? [204, 228, 255] : [tr, tg, tb];
        for (const e of this.embers) {
          if (!this.paused) {
            e.y = (e.y - e.vy * 0.012 * (1 + bass * 1.4) + 1) % 1;
            e.x += Math.sin(this.time * 1.4 + e.phase) * e.drift * 0.01;
          }
          const alpha = e.a * (0.45 + bass * 0.65);
          ctx.fillStyle = `rgba(${baseColor[0]},${baseColor[1]},${baseColor[2]},${Math.min(1, alpha).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(e.x * this.w, e.y * this.h, e.r * (1 + bass * 0.35), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (cfg.fx === "blackhole" || cfg.fx === "saturn") {
        // Orbiting dust/lensing sparks locked to EXACT center & tilt angle via texToScreen()!
        const cp = this.texToScreen(cfg.face[0], cfg.face[1]);
        const tilt = typeof cfg.tilt === "number" ? cfg.tilt : -0.34;
        const minD = Math.min(this.w, this.h);
        ctx.save();
        ctx.translate(cp.x, cp.y);
        ctx.rotate(tilt);
        for (const o of this.orbits) {
          if (!this.paused) o.ang += o.speed * 0.009 * (1 + bass * 1.1);
          const rx = minD * (cfg.fx === "blackhole" ? 0.36 : 0.40) * o.rad;
          const ry = rx * (cfg.fx === "blackhole" ? 0.16 : 0.25);
          const px = Math.cos(o.ang) * rx;
          const py = Math.sin(o.ang) * ry;
          if (Math.sin(o.ang) < 0 && cfg.fx === "saturn") continue;
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${Math.min(1, o.a * (0.55 + high * 0.7)).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, o.r * (1 + bass * 0.35), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (cfg.fx === "selene" || cfg.fx === "nyx" || cfg.fx === "nebula" || cfg.fx === "exoplanet") {
        // Delicate drifting stardust motes floating upward gently
        for (const m of this.motes) {
          if (!this.paused) {
            m.y = (m.y - m.vy * 0.012 * (1 + mid * 0.9) + 1) % 1;
          }
          const mx = (m.x + Math.sin(this.time * 0.8 + m.phase) * 0.012) * this.w;
          const my = m.y * this.h;
          const alpha = m.a * (0.4 + high * 0.65);
          if (m.r > 1.8) drawFourPointStar(ctx, mx, my, m.r * (1.2 + high * 0.5), this.time * 0.4, `rgb(${tr},${tg},${tb})`, alpha);
          else {
            ctx.fillStyle = `rgba(${tr},${tg},${tb},${Math.min(1, alpha).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(mx, my, m.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Bespoke music foreground filaments (silk bars, cyber wave, telemetry, horizon silk)
      if (!this.audioPlaying || this.compact) return;
      if (cfg.music === "cyber_wave" || cfg.music === "jetstream") {
        // Smooth dual sine waveform across lower-left reacting to bass/mid/high
        ctx.save();
        for (let line = 0; line < 2; line++) {
          ctx.strokeStyle = `rgba(${tr},${tg},${tb},${(line === 0 ? 0.32 + bass * 0.42 : 0.16 + high * 0.32).toFixed(3)})`;
          ctx.lineWidth = line === 0 ? 1.8 : 1.1;
          ctx.beginPath();
          const baseY = this.h * (cfg.music === "jetstream" ? 0.50 + line * 0.04 : 0.87 + line * 0.02);
          const maxW = this.w * 0.46;
          for (let x = 20; x <= maxW; x += 6) {
            const env = Math.sin(((x - 20) / (maxW - 20)) * Math.PI);
            const amp = (8 + bass * 28 + mid * 14) * env * (line === 0 ? 1 : 0.62);
            const y = baseY + Math.sin(x * (0.028 + line * 0.015) - this.time * (5.2 - line)) * amp;
            if (x === 20) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      } else if (cfg.music === "silk_bars" || cfg.music === "telemetry" || cfg.music === "horizon_silk") {
        // Clean minimalist vertical/horizontal harmonic silk bars along bottom-left (NOT a circle!)
        const count = cfg.music === "telemetry" ? 28 : 22;
        const startX = 28;
        const span = Math.min(this.w * 0.38, 420);
        const gap = span / count;
        const baseY = this.h - 26;
        ctx.save();
        ctx.lineCap = "round";
        for (let i = 0; i < count; i++) {
          const norm = i / count;
          const bandEnergy = norm < 0.33 ? bass : (norm < 0.68 ? mid : high);
          const wave = Math.abs(Math.sin(this.time * 4.2 + i * 0.48)) * 0.55 + 0.45;
          const barH = 3 + (18 + 38 * bandEnergy) * wave * (0.35 + bandEnergy);
          ctx.strokeStyle = `rgba(${tr},${tg},${tb},${(0.18 + bandEnergy * 0.55).toFixed(3)})`;
          ctx.lineWidth = cfg.music === "telemetry" ? 2.0 : 2.6;
          ctx.beginPath();
          ctx.moveTo(startX + i * gap, baseY);
          ctx.lineTo(startX + i * gap, baseY - barH);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    renderSkyBehind(ctx) {
      const cfg = this.charConfigs[this.activeCharKey];
      const [ar, ag, ab] = this.themeTint(cfg);
      const musicBoost = this.audioPlaying ? (1.0 + this.fft.bass * 0.55 + this.fft.high * 0.35) : 1.0;
      for (const s of this.stars) {
        const alpha = Math.min(1, s.a * (0.48 + 0.52 * Math.sin(this.time * s.speed * (this.audioPlaying ? 1.55 : 1.0) + s.phase)) * musicBoost);
        const px = (s.x - this.mouse.x * 16 * s.depth + this.w) % this.w;
        const py = (s.y - this.mouse.y * 10 * s.depth + this.h) % this.h;
        const rNow = s.r * (this.audioPlaying ? (1.0 + this.fft.high * 0.25) : 1.0);
        if (s.diamond) drawFourPointStar(ctx, px, py, rNow, s.phase + this.time * 0.08, "#ffffff", alpha);
        else {
          ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, rNow, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const meteorChance = this.audioPlaying ? (0.015 + this.fft.high * 0.032) : 0.012;
      if (!this.paused && this.shootingStars && Math.random() < meteorChance && this.meteors.length < (this.audioPlaying ? 4 : 3)) {
        this.spawnShootingStar();
      }
      for (let i = this.meteors.length - 1; i >= 0; i--) {
        const m = this.meteors[i];
        if (!this.paused) {
          m.x += m.vx;
          m.y += m.vy;
          m.life -= m.decay;
        }
        if (m.life <= 0) {
          this.meteors.splice(i, 1);
          continue;
        }
        const mag = Math.hypot(m.vx, m.vy) || 1;
        const nx = m.vx / mag;
        const ny = m.vy / mag;
        const grad = ctx.createLinearGradient(m.x, m.y, m.x - nx * m.len, m.y - ny * m.len);
        grad.addColorStop(0, `rgba(${ar},${ag},${ab},${(m.life * 0.96).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${ar},${ag},${ab},0)`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = this.compact ? 1.3 : 1.7;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x - nx * m.len, m.y - ny * m.len);
        ctx.stroke();
        drawFourPointStar(ctx, m.x, m.y, this.compact ? 2.5 : 3.6, this.time, "#ffffff", m.life);
      }
    }

    renderSparklesOnTop(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const accentColor = `rgb(${ar},${ag},${ab})`;
      for (let i = this.sparkles.length - 1; i >= 0; i--) {
        const p = this.sparkles[i];
        if (!this.paused) {
          p.x += p.vx;
          p.y += p.vy;
          p.rot += p.vrot;
          p.life -= 0.028;
        }
        if (p.life <= 0) {
          this.sparkles.splice(i, 1);
          continue;
        }
        if (p.diamond) drawFourPointStar(ctx, p.x, p.y, p.r * p.life, p.rot, accentColor, p.life * 0.92);
        else {
          ctx.fillStyle = `rgba(${ar},${ag},${ab},${(p.life * 0.85).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    loop() {
      if (this._destroyed || document.hidden || (this.paused && this.sparkles.length === 0)) {
        this._raf = null;
        return;
      }
      const now = performance.now();
      // Adaptive FPS pacing: 60fps during audio/cursor sparkles, silky 30fps ambient idle (cuts GPU/CPU in half!)
      const activeMotion = this.audioPlaying || (now - this.lastInteractionAt < 1200) || this.sparkles.length > 0 || this.blinkQueue.length > 0;
      const minDeltaMs = activeMotion ? 16 : 33;
      if (now - this.lastRenderAt < minDeltaMs) {
        this._raf = requestAnimationFrame(() => this.loop());
        return;
      }
      this.lastRenderAt = now;
      const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      if (!this.paused) this.time += dt;

      this.mouse.x += (this.mouseTarget.x - this.mouse.x) * 0.08;
      this.mouse.y += (this.mouseTarget.y - this.mouse.y) * 0.08;
      this.updateBlink(now);
      this.updateAudioBands(now);

      const ctx = this.skyCtx;
      ctx.clearRect(0, 0, this.w, this.h);

      this.renderSkyBehind(ctx);
      if (this.activeCharKey) {
        this.renderAtmosphereBehind(ctx);
        this.renderCharacterGL();
      }

      if (this.fxCtx) {
        this.fxCtx.clearRect(0, 0, this.w, this.h);
        this.renderScenicOverlay(this.fxCtx);
        this.renderSparklesOnTop(this.fxCtx);
      } else {
        this.renderScenicOverlay(ctx);
        this.renderSparklesOnTop(ctx);
      }

      this._raf = requestAnimationFrame(() => this.loop());
    }
  }

  window.StryxLiveStage = LiveStage;
})();
