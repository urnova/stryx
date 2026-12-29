/**
 * STRYX Live Stage Engine v6.0 — Clean Ambient FX & REAL Windows WASAPI 24-Band FFT Visualizer
 *   - ZERO fake sine-wave audio reactivity! Bars react strictly to real Windows system audio.
 *   - ZERO clipped green aurora blobs, cheesy tilted rings, or rubbery hair distortion.
 *   - Unified minimalist 24-bar visualizer positioned cleanly right of the bottom-left controls.
 *   - Subtle, tasteful ambient particles per theme + natural character eye blink.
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

  // Dedicated subdivided mesh shader for separated hair strands:
  // Root stays 100% locked (bend = 0.0), tips sway smoothly, NEVER touches face/body/uniform!
  const STRAND_VERT_SRC = `
    attribute vec2 aGrid;
    varying vec2 vStrandUv;
    varying float vBaseX;
    uniform vec4 uRect;      // x0, y0, w, h in normalized texture space
    uniform float uRootY;    // normalized Y anchor (0 movement at or above uRootY)
    uniform float uTipY;     // normalized Y tip (full swing at or below uTipY)
    uniform float uAmp;      // horizontal sway amplitude in normalized texture X
    uniform float uSpeed;
    uniform float uPhase;
    uniform float uTime;
    uniform vec2 uMouse;
    uniform vec2 uRes;
    uniform vec2 uTexSize;

    void main() {
      vec2 tex = vec2(uRect.x + aGrid.x * uRect.z, uRect.y + aGrid.y * uRect.w);
      float span = max(0.001, uTipY - uRootY);
      float bend = clamp((tex.y - uRootY) / span, 0.0, 1.0);
      float flex = pow(bend, 1.75);
      float wave = sin(uTime * uSpeed + uPhase - bend * 1.35)
                 + 0.24 * sin(uTime * (uSpeed * 1.58) + uPhase * 1.7 - bend * 2.2);
      tex.x += wave * uAmp * flex;
      tex.y += cos(uTime * uSpeed + uPhase) * uAmp * 0.06 * flex;

      float canvasAspect = uRes.x / max(uRes.y, 1.0);
      float texAspect = uTexSize.x / max(uTexSize.y, 1.0);
      vec2 adj = tex - uMouse * vec2(0.0038, 0.0022);
      float uvX = (((adj.x - 0.02) / 0.965) + 0.015) * (texAspect / max(canvasAspect, 0.1));
      float uvY = ((adj.y - 0.5) / 0.965) + 0.5;
      gl_Position = vec4(uvX * 2.0 - 1.0, 1.0 - uvY * 2.0, 0.0, 1.0);
      vStrandUv = aGrid;
      vBaseX = adj.x;
    }
  `;

  const STRAND_FRAG_SRC = `
    precision highp float;
    varying vec2 vStrandUv;
    varying float vBaseX;
    uniform sampler2D uStrandTex;
    void main() {
      vec4 c = texture2D(uStrandTex, vStrandUv);
      float fade = 1.0 - smoothstep(0.47, 0.62, vBaseX);
      gl_FragColor = vec4(c.rgb, c.a * fade);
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
    uniform float uHasLayers; // 1.0 = true separated hair layers (disable sheen so base stays 0/255 identical!)
    uniform float uPaperMode; // 1.0 = light paper mode (use baked scanline alpha, keep black ink intact!)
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
        // CHARACTER MODE: Face, neck, shoulders & torso stay 100% locked; ultra-gentle feathered edge breeze (zero rubbery seam!).
        float headDist = length((baseUv - uFaceCenter) * vec2(1.45, 1.12));
        float torsoDist = length((baseUv - vec2(uFaceCenter.x - 0.015, 0.72)) * vec2(1.32, 0.88));

        float bodySolid = max(
          1.0 - smoothstep(0.115, 0.255, headDist),
          1.0 - smoothstep(0.155, 0.295, torsoDist)
        );
        float outsideBody = 1.0 - bodySolid;

        float leftCascade = smoothstep(0.24, 0.04, baseUv.x) * smoothstep(0.78, 0.52, baseUv.y) * outsideBody;
        float rightTips = smoothstep(0.28, 0.48, baseUv.x) * smoothstep(0.10, 0.44, baseUv.y) * outsideBody;
        float crown = smoothstep(0.22, 0.02, baseUv.y) * outsideBody;
        float swayMask = smoothstep(0.0, 1.0, clamp(leftCascade * 0.95 + rightTips * 0.90 + crown * 0.48, 0.0, 1.0));

        float w1 = sin(baseUv.y * 3.4 - uTime * 1.28 + baseUv.x * 1.6);
        float w2 = sin(baseUv.y * 5.6 - uTime * 1.92 + baseUv.x * 2.5) * 0.28;
        float amp = (0.0040 * uSwayScale) * swayMask;
        sampleUv = clamp(baseUv + vec2((w1 + w2) * amp, w2 * amp * 0.14), 0.0, 1.0);

        float dressCore = (1.0 - smoothstep(0.13, 0.22, torsoDist)) * smoothstep(0.46, 0.56, baseUv.y);
        coreOpaque = max(1.0 - smoothstep(0.09, 0.14, headDist), dressCore);
      } else if (uMode < 1.5) {
        // COSMOS MODE: Distortion-free cinematic slow breathing zoom
        float zoom = 1.0 - sin(uTime * 0.18) * 0.004;
        vec2 centered = (baseUv - uFaceCenter) * zoom + uFaceCenter;
        float d = length(centered - uFaceCenter);
        sampleUv = clamp(centered, 0.0, 1.0);
        coreOpaque = 1.0 - smoothstep(0.05, 0.24, d);
      } else {
        // SCENIC MODE: Zero warping on architecture/horizon/water
        sampleUv = clamp(baseUv, 0.0, 1.0);
        coreOpaque = 0.0;
      }

      vec4 tOpen = texture2D(uTexOpen, sampleUv);
      vec4 tClosed = texture2D(uTexClosed, sampleUv);
      vec3 col = mix(tOpen.rgb, tClosed.rgb, clamp(uBlink, 0.0, 1.0));
      float bakedAlpha = mix(tOpen.a, tClosed.a, clamp(uBlink, 0.0, 1.0));

      float alpha = 0.0;
      if (uPaperMode > 0.5) {
        // Light manga-paper mode: exact scanline exterior alpha preserves 100% of black dress, outlines & eyes!
        alpha = bakedAlpha;
      } else {
        float maxC = max(col.r, max(col.g, col.b));
        float keyedAlpha = smoothstep(0.02, 0.16, maxC);
        alpha = max(keyedAlpha, coreOpaque);
      }

      // Soft right-edge fade into void/paper behind search bar
      alpha *= (1.0 - smoothstep(0.47, 0.62, baseUv.x));

      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 tintMix = mix(uThemeTint, uAccent, 0.35);

      if (uMode < 0.5) {
        if (uPaperMode < 0.5 && uHasLayers < 0.5) {
          // Dark mode non-layered characters: delicate pure-ambient silk sheen
          float sweep = sin(baseUv.x * 4.0 + baseUv.y * 2.2 - uTime * 0.80);
          float sheen = smoothstep(0.76, 1.0, sweep) * lum * 0.042;
          float rimGlow = lum * 0.015 * smoothstep(0.16, 0.46, baseUv.x);
          col += tintMix * (rimGlow + sheen);
        }
      } else if (uMode < 1.5) {
        // Cosmos: gentle natural starlight breath (NO music reactivity!)
        float breath = 0.988 + 0.012 * sin(uTime * 0.55);
        col *= breath;
      } else {
        // Scenic: preserve crisp original contrast
        col += tintMix * (lum * 0.01);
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
      this.paperMode = !!opts.paperMode;
      this.ecoMode = !!opts.ecoMode;
      this.windowBlurred = false;
      this._fxDirty = true;
      this.paused = false;
      this.audioPlaying = false;
      this.compact = !!opts.compact;
      this.characterBasePath = opts.characterBasePath || "/assets/themes";

      // REAL Windows WASAPI loopback 24-band FFT spectrum (zero fake sine waves!)
      this.realBands = new Float32Array(24);
      this.realSmooth = new Float32Array(24);
      this.realAt = 0;
      this.realActive = false;
      this.fftTarget = { bass: 0, mid: 0, high: 0, at: 0 };
      this.fft = { bass: 0, mid: 0, high: 0 };

      this.w = 1;
      this.h = 1;
      // Shared wall-clock phase so every New Tab stays identically synchronized when switching tabs!
      this.time = (Date.now() % 86400000) / 1000;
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
          face: [0.27, 0.36], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [208, 224, 255],
          halo: { pos: [0.25, 0.38], rad: 0.46, peak: 0.24 },
          fx: "selene", music: "lunar_waves"
        },
        "anime-vespera": {
          open: "anime-vespera/base_open.jpg", closed: "anime-vespera/base_closed.jpg",
          face: [0.27, 0.35], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [232, 190, 255],
          halo: { pos: [0.28, 0.34], rad: 0.42, peak: 0.20 },
          fx: "vespera", music: "silk_bars",
          layers: [
            { src: "anime-vespera/strand_left.png", rect: [0.0335, 0.1918, 0.1726, 0.3638], rootY: 0.23, tipY: 0.54, amp: 0.0058, speed: 1.28, phase: 0.3 }
          ]
        },
        "anime-nyx": {
          open: "anime-nyx/open.jpg", closed: "anime-nyx/closed.jpg",
          face: [0.26, 0.36], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [148, 218, 255],
          halo: { pos: [0.23, 0.40], rad: 0.40, peak: 0.19 },
          fx: "nyx", music: "cyber_wave"
        },
        // Gaming Legends (13)
        "gaming-miku": {
          open: "gaming-miku/base_open.jpg", closed: "gaming-miku/base_closed.jpg",
          face: [0.27, 0.36], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [57, 197, 187], halo: { pos: [0.25, 0.38], rad: 0.44, peak: 0.20 }, fx: "nyx",
          layers: [
            { src: "gaming-miku/strand_left.png", rect: [0.0, 0.1111, 0.2068, 0.8175], rootY: 0.16, tipY: 0.88, amp: 0.0082, speed: 1.18, phase: 0.0 },
            { src: "gaming-miku/strand_right.png", rect: [0.4033, 0.4709, 0.0714, 0.2976], rootY: 0.49, tipY: 0.74, amp: 0.0038, speed: 1.32, phase: 1.2 }
          ]
        },
        // Teto: TRUE Live2D-style layered hair rig!
        // Face, bangs, hairclips, neck & uniform live on rigid base_open/base_closed (0 deformation EVER).
        // ONLY the two separated outer drills animate on their own subdivided meshes BEHIND the fixed base!
        "gaming-teto": {
          open: "gaming-teto/base_open.jpg", closed: "gaming-teto/base_closed.jpg",
          face: [0.27, 0.36], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [230, 57, 70], halo: { pos: [0.25, 0.38], rad: 0.44, peak: 0.20 }, fx: "vespera",
          layers: [
            { src: "gaming-teto/strand_left.png", rect: [0.0089, 0.0503, 0.2217, 0.6402], rootY: 0.14, tipY: 0.66, amp: 0.0085, speed: 1.25, phase: 0.0 },
            { src: "gaming-teto/strand_right.png", rect: [0.4070, 0.1296, 0.0707, 0.3466], rootY: 0.15, tipY: 0.46, amp: 0.0038, speed: 1.38, phase: 1.1 }
          ]
        },
        "gaming-v": {
          open: "gaming-v/open.jpg", closed: "gaming-v/closed.jpg",
          face: [0.27, 0.36], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [248, 128, 86], halo: { pos: [0.26, 0.38], rad: 0.42, peak: 0.18 }, fx: "vespera"
        },
        "gaming-chief": {
          open: "gaming-chief/open.jpg", closed: "gaming-chief/open.jpg",
          face: [0.26, 0.38], hasBlink: false, mode: 1.0, sway: 0.0,
          tint: [245, 178, 66], halo: null, fx: "none"
        },
        "gaming-2b": {
          open: "gaming-2b/open.jpg", closed: "gaming-2b/closed.jpg",
          face: [0.27, 0.36], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [220, 228, 245], halo: { pos: [0.25, 0.38], rad: 0.43, peak: 0.20 }, fx: "selene"
        },
        "gaming-geralt": {
          open: "gaming-geralt/base_open.jpg", closed: "gaming-geralt/base_closed.jpg",
          face: [0.27, 0.36], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [216, 224, 238], halo: { pos: [0.25, 0.38], rad: 0.42, peak: 0.17 }, fx: "selene",
          layers: [
            { src: "gaming-geralt/strand_left.png", rect: [0.0089, 0.2315, 0.1481, 0.3677], rootY: 0.26, tipY: 0.56, amp: 0.0068, speed: 1.15, phase: 0.4 }
          ]
        },
        "gaming-jason": {
          open: "gaming-jason/open.jpg", closed: "gaming-jason/closed.jpg",
          face: [0.27, 0.36], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [164, 212, 255], halo: null, fx: "none"
        },
        "gaming-lucia": {
          open: "gaming-lucia/base_open.jpg", closed: "gaming-lucia/base_closed.jpg",
          face: [0.26, 0.35], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [240, 214, 176], halo: { pos: [0.25, 0.37], rad: 0.42, peak: 0.18 }, fx: "vespera",
          layers: [
            { src: "gaming-lucia/strand_left.png", rect: [0.0387, 0.2817, 0.1339, 0.3664], rootY: 0.31, tipY: 0.62, amp: 0.0072, speed: 1.22, phase: 0.2 }
          ]
        },
        "gaming-trevor": {
          open: "gaming-trevor/open.jpg", closed: "gaming-trevor/closed.jpg",
          face: [0.27, 0.36], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [210, 214, 222], halo: null, fx: "none"
        },
        "gaming-michael": {
          open: "gaming-michael/open.jpg", closed: "gaming-michael/closed.jpg",
          face: [0.27, 0.36], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [204, 214, 232], halo: null, fx: "none"
        },
        "gaming-franklin": {
          open: "gaming-franklin/open.jpg", closed: "gaming-franklin/closed.jpg",
          face: [0.27, 0.36], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [110, 231, 183], halo: null, fx: "none"
        },
        "gaming-steve": {
          open: "gaming-steve/open.jpg", closed: "gaming-steve/closed.jpg",
          face: [0.27, 0.38], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [72, 202, 228], halo: null, fx: "none"
        },
        "gaming-alex": {
          open: "gaming-alex/open.jpg", closed: "gaming-alex/closed.jpg",
          face: [0.27, 0.38], hasBlink: true, mode: 0.0, sway: 0.0,
          tint: [124, 218, 134], halo: null, fx: "none"
        },
        // Cars & Bikes (8 — clean distortion-free spotlight vignette on pure #000000)
        "car-gtr-r34": { open: "car-gtr-r34/open.jpg", closed: "car-gtr-r34/open.jpg", face: [0.28, 0.54], hasBlink: false, mode: 1.0, sway: 0.0, tint: [125, 211, 252], halo: null, fx: "none" },
        "car-porsche-gt3rs": { open: "car-porsche-gt3rs/open.jpg", closed: "car-porsche-gt3rs/open.jpg", face: [0.28, 0.54], hasBlink: false, mode: 1.0, sway: 0.0, tint: [220, 226, 236], halo: null, fx: "none" },
        "car-supra-mk4": { open: "car-supra-mk4/open.jpg", closed: "car-supra-mk4/open.jpg", face: [0.28, 0.54], hasBlink: false, mode: 1.0, sway: 0.0, tint: [248, 113, 113], halo: null, fx: "none" },
        "car-lambo-revuelto": { open: "car-lambo-revuelto/open.jpg", closed: "car-lambo-revuelto/open.jpg", face: [0.28, 0.54], hasBlink: false, mode: 1.0, sway: 0.0, tint: [228, 234, 244], halo: null, fx: "none" },
        "car-rx7-fd": { open: "car-rx7-fd/open.jpg", closed: "car-rx7-fd/open.jpg", face: [0.28, 0.54], hasBlink: false, mode: 1.0, sway: 0.0, tint: [251, 191, 36], halo: null, fx: "none" },
        "car-jesko": { open: "car-jesko/open.jpg", closed: "car-jesko/open.jpg", face: [0.28, 0.54], hasBlink: false, mode: 1.0, sway: 0.0, tint: [165, 228, 255], halo: null, fx: "none" },
        "car-cyber-muscle": { open: "car-cyber-muscle/open.jpg", closed: "car-cyber-muscle/open.jpg", face: [0.28, 0.54], hasBlink: false, mode: 1.0, sway: 0.0, tint: [251, 191, 108], halo: null, fx: "none" },
        "car-stealth-bike": { open: "car-stealth-bike/open.jpg", closed: "car-stealth-bike/open.jpg", face: [0.28, 0.54], hasBlink: false, mode: 1.0, sway: 0.0, tint: [226, 232, 240], halo: null, fx: "none" },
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
        if (!this.paused && !this._raf && !this._destroyed && !document.hidden) {
          this.lastFrame = performance.now();
          this.loop();
        }
      };

      this._onVisibility = () => {
        if (!document.hidden && !this._raf && !this._destroyed) {
          this.lastFrame = performance.now();
          this.loop();
        }
      };
      this._onBlur = () => {
        this.windowBlurred = true;
      };
      this._onFocus = () => {
        this.windowBlurred = false;
        this.lastInteractionAt = performance.now();
        if (!this._raf && !this._destroyed && !document.hidden && !this.paused) {
          this.lastFrame = performance.now();
          this.loop();
        }
      };
      this._destroyed = false;
      window.addEventListener("resize", this._onResize);
      window.addEventListener("mousemove", this._onMouseMove);
      window.addEventListener("blur", this._onBlur);
      window.addEventListener("focus", this._onFocus);
      document.addEventListener("visibilitychange", this._onVisibility);

      this._raf = null;
      this.loop();
    }

    destroy() {
      this._destroyed = true;
      if (this._raf) cancelAnimationFrame(this._raf);
      window.removeEventListener("resize", this._onResize);
      window.removeEventListener("mousemove", this._onMouseMove);
      window.removeEventListener("blur", this._onBlur);
      window.removeEventListener("focus", this._onFocus);
      document.removeEventListener("visibilitychange", this._onVisibility);
      if (this.gl) {
        for (const k of Object.keys(this.textures)) {
          const t = this.textures[k];
          if (t.openTex) this.gl.deleteTexture(t.openTex);
          if (t.closedTex) this.gl.deleteTexture(t.closedTex);
        }
        this.textures = {};
        const ext = this.gl.getExtension("WEBGL_lose_context");
        if (ext) ext.loseContext();
        this.gl = null;
      }
    }

    setAudioPlaying(isPlaying) {
      this.audioPlaying = !!isPlaying;
    }

    setRealSpectrum(bands, bass, mid, high) {
      if (Array.isArray(bands)) {
        const len = Math.min(24, bands.length);
        for (let i = 0; i < len; i++) {
          this.realBands[i] = Math.max(0, Math.min(1, Number(bands[i]) || 0));
        }
      }
      this.fftTarget = {
        bass: Math.max(0, Math.min(1, Number(bass) || 0)),
        mid: Math.max(0, Math.min(1, Number(mid) || 0)),
        high: Math.max(0, Math.min(1, Number(high) || 0)),
        at: performance.now()
      };
      this.realAt = this.fftTarget.at;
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
      // Strictly driven by real WASAPI system audio — NEVER synthesizes fake sine-wave motion!
      const fresh = (now - this.realAt) < 380;
      let maxVal = 0;
      for (let i = 0; i < 24; i++) {
        const target = fresh ? this.realBands[i] : 0;
        const alpha = target > this.realSmooth[i] ? 0.50 : 0.18;
        this.realSmooth[i] += (target - this.realSmooth[i]) * alpha;
        if (this.realSmooth[i] < 0.004) this.realSmooth[i] = 0;
        if (this.realSmooth[i] > maxVal) maxVal = this.realSmooth[i];
      }
      this.realActive = maxVal > 0.008;

      const tb = fresh ? this.fftTarget.bass : 0;
      const tm = fresh ? this.fftTarget.mid : 0;
      const th = fresh ? this.fftTarget.high : 0;
      const atk = tb > this.fft.bass ? 0.42 : 0.14;
      this.fft.bass += (tb - this.fft.bass) * atk;
      this.fft.mid += (tm - this.fft.mid) * 0.22;
      this.fft.high += (th - this.fft.high) * 0.24;
    }

    initGL() {
      if (!this.glCanvas) return;
      const glOpts = {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: "low-power"
      };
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

      this.baseProg = prog;
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      this.baseBuf = buf;
      this.basePosLoc = gl.getAttribLocation(prog, "aPos");

      // Compile subdivided hair-strand mesh program (root locked, tip sways!)
      const svs = compile(gl.VERTEX_SHADER, STRAND_VERT_SRC);
      const sfs = compile(gl.FRAGMENT_SHADER, STRAND_FRAG_SRC);
      if (svs && sfs) {
        const sp = gl.createProgram();
        gl.attachShader(sp, svs);
        gl.attachShader(sp, sfs);
        gl.linkProgram(sp);
        if (gl.getProgramParameter(sp, gl.LINK_STATUS)) {
          this.strandProg = sp;
          const segs = 28;
          const verts = [];
          for (let i = 0; i <= segs; i++) {
            const t = i / segs;
            verts.push(0.0, t, 1.0, t);
          }
          this.strandBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, this.strandBuf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
          this.strandVertCount = (segs + 1) * 2;
          this.strandGridLoc = gl.getAttribLocation(sp, "aGrid");
          this.sLoc = {
            tex: gl.getUniformLocation(sp, "uStrandTex"),
            rect: gl.getUniformLocation(sp, "uRect"),
            rootY: gl.getUniformLocation(sp, "uRootY"),
            tipY: gl.getUniformLocation(sp, "uTipY"),
            amp: gl.getUniformLocation(sp, "uAmp"),
            speed: gl.getUniformLocation(sp, "uSpeed"),
            phase: gl.getUniformLocation(sp, "uPhase"),
            time: gl.getUniformLocation(sp, "uTime"),
            mouse: gl.getUniformLocation(sp, "uMouse"),
            res: gl.getUniformLocation(sp, "uRes"),
            texSize: gl.getUniformLocation(sp, "uTexSize")
          };
        }
      }

      gl.useProgram(this.baseProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.baseBuf);
      gl.enableVertexAttribArray(this.basePosLoc);
      gl.vertexAttribPointer(this.basePosLoc, 2, gl.FLOAT, false, 0, 0);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      this.uLoc = {
        texOpen: gl.getUniformLocation(prog, "uTexOpen"),
        texClosed: gl.getUniformLocation(prog, "uTexClosed"),
        time: gl.getUniformLocation(prog, "uTime"),
        blink: gl.getUniformLocation(prog, "uBlink"),
        mode: gl.getUniformLocation(prog, "uMode"),
        swayScale: gl.getUniformLocation(prog, "uSwayScale"),
        hasLayers: gl.getUniformLocation(prog, "uHasLayers"),
        paperMode: gl.getUniformLocation(prog, "uPaperMode"),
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

    buildPaperCanvas(img) {
      const tw = img.naturalWidth || 1376;
      const th = img.naturalHeight || 774;
      // Scale moderately (max 960px wide) so 4-way scanline cutout executes in <15ms with crisp edges
      const sc = Math.min(1, 960 / tw);
      const W = Math.max(1, Math.round(tw * sc));
      const H = Math.max(1, Math.round(th * sc));
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, W, H);
      const idata = ctx.getImageData(0, 0, W, H);
      const d = idata.data;
      const lum = (i) => { const k = i * 4; return Math.max(d[k], d[k + 1], d[k + 2]); };
      const THR = 28;
      const bg = new Uint8Array(W * H);

      for (let y = 0; y < H; y++) {
        for (let x = W - 1; x >= 0; x--) {
          const i = y * W + x;
          if (lum(i) <= THR) bg[i] = 1;
          else break;
        }
      }
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          if (bg[i]) break;
          if (lum(i) <= THR) bg[i] = 1;
          else break;
        }
      }
      for (let x = 0; x < W; x++) {
        for (let y = 0; y < H; y++) {
          const i = y * W + x;
          if (bg[i]) continue;
          if (lum(i) <= THR) bg[i] = 1;
          else break;
        }
      }
      const alpha = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) alpha[i] = bg[i] ? 0 : 1;
      for (let pass = 0; pass < 2; pass++) {
        const prev = alpha.slice();
        for (let y = 1; y < H - 1; y++) {
          for (let x = 1; x < W - 1; x++) {
            const i = y * W + x;
            if (prev[i] === 0) continue;
            const adj = prev[i - 1] < 0.2 || prev[i + 1] < 0.2 || prev[i - W] < 0.2 || prev[i + W] < 0.2;
            if (!adj) continue;
            const l = lum(i);
            if (l < 42) alpha[i] = 0;
            else if (l < 78) alpha[i] = Math.min(prev[i], (l - 30) / 70);
          }
        }
      }
      for (let i = 0; i < W * H; i++) d[i * 4 + 3] = Math.round(alpha[i] * 255);
      ctx.putImageData(idata, 0, 0);
      return c;
    }

    uploadEntryTexture(entry, isOpen, cfg) {
      if (!this.glReady || !this.gl) return;
      const img = isOpen ? entry.imgOpen : entry.imgClosed;
      if (!img || !img.complete || !img.naturalWidth) return;
      const wantPaper = !!(this.paperMode && cfg && cfg.mode === 0.0);
      let source = img;
      if (wantPaper) {
        source = this.buildPaperCanvas(img);
      }
      const gl = this.gl;
      const prevTex = isOpen ? entry.openTex : entry.closedTex;
      if (prevTex) gl.deleteTexture(prevTex);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      source = null;
      if (isOpen) {
        entry.paperOpen = null;
        entry.openTex = tex;
        entry.paperTexOpen = wantPaper;
      } else {
        entry.paperClosed = null;
        entry.closedTex = tex;
        entry.paperTexClosed = wantPaper;
      }
    }

    loadCharTextures(themeId) {
      const cfg = this.charConfigs[themeId];
      if (!cfg) return;
      if (this.textures[themeId]) {
        const entry = this.textures[themeId];
        const wantPaper = !!(this.paperMode && cfg.mode === 0.0);
        if (entry.readyOpen && entry.paperTexOpen !== wantPaper) this.uploadEntryTexture(entry, true, cfg);
        if (entry.readyClosed && entry.paperTexClosed !== wantPaper) this.uploadEntryTexture(entry, false, cfg);
        return;
      }

      const entry = {
        openTex: null, closedTex: null,
        paperOpen: null, paperClosed: null,
        paperTexOpen: false, paperTexClosed: false,
        imgOpen: new Image(), imgClosed: new Image(),
        texW: 1376, texH: 774, readyOpen: false, readyClosed: false
      };
      this.textures[themeId] = entry;

      const onLoad = (isOpen) => {
        const img = isOpen ? entry.imgOpen : entry.imgClosed;
        if (isOpen) {
          entry.texW = img.naturalWidth || 1376;
          entry.texH = img.naturalHeight || 774;
          entry.readyOpen = true;
        } else {
          entry.readyClosed = true;
        }
        this.uploadEntryTexture(entry, isOpen, cfg);
      };

      entry.imgOpen.crossOrigin = "anonymous";
      entry.imgClosed.crossOrigin = "anonymous";
      entry.imgOpen.onload = () => onLoad(true);
      entry.imgClosed.onload = () => onLoad(false);
      entry.imgOpen.src = this.resolveAssetUrl(cfg.open);
      entry.imgClosed.src = this.resolveAssetUrl(cfg.closed);

      // Load separated hair-strand layers once and cache GPU textures
      entry.strands = [];
      if (Array.isArray(cfg.layers)) {
        for (const layerDef of cfg.layers) {
          const sEntry = { def: layerDef, tex: null, img: new Image(), ready: false };
          entry.strands.push(sEntry);
          sEntry.img.crossOrigin = "anonymous";
          sEntry.img.onload = () => {
            if (!this.glReady || !this.gl) return;
            const gl = this.gl;
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sEntry.img);
            sEntry.tex = tex;
            sEntry.ready = true;
          };
          sEntry.img.src = this.resolveAssetUrl(layerDef.src);
        }
      }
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
              if (Array.isArray(old.strands)) {
                for (const s of old.strands) {
                  if (s.tex) this.gl.deleteTexture(s.tex);
                }
              }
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
      if (typeof opts.paperMode === "boolean" && opts.paperMode !== this.paperMode) {
        this.paperMode = opts.paperMode;
        if (this.activeCharKey) this.loadCharTextures(this.activeCharKey);
      }
      if (typeof opts.ecoMode === "boolean" && opts.ecoMode !== this.ecoMode) {
        this.ecoMode = opts.ecoMode;
        this.resize();
      }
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
      const dprGl = this.ecoMode ? 0.85 : 1.0;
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
      // Deterministic seeded PRNG so EVERY New Tab renders the EXACT same starfield positions!
      let seed = 0x57525958;
      const rand = () => {
        seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      this.stars = Array.from({ length: count }, (_, i) => ({
        x: rand() * this.w,
        y: rand() * this.h,
        r: i % 10 === 0 ? 3.2 + rand() * 2.5 : 0.65 + rand() * 1.45,
        diamond: i % 10 === 0,
        a: 0.25 + rand() * 0.72,
        speed: 0.6 + rand() * 1.9,
        phase: rand() * Math.PI * 2,
        depth: 0.2 + rand() * 0.8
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

    isInkPaper() {
      const cfg = this.charConfigs[this.activeCharKey];
      return !!(this.paperMode && cfg && cfg.mode === 0.0);
    }

    themeTint(cfg) {
      if (this.paperMode && cfg && cfg.mode === 0.0) {
        return [20, 22, 28];
      }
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
     * Subtle BEHIND-subject soft ambient rim halo ONLY where it belongs (never slapped on landscapes!).
     */
    renderAtmosphereBehind(ctx) {
      const cfg = this.charConfigs[this.activeCharKey];
      if (!cfg || !cfg.halo || this.isInkPaper()) return;
      const [tr, tg, tb] = this.themeTint(cfg);
      const hp = this.texToScreen(cfg.halo.pos[0], cfg.halo.pos[1]);
      const baseR = Math.min(this.w, this.h) * cfg.halo.rad;
      const rad = baseR * (1.0 + 0.022 * Math.sin(this.time * 0.85));
      const peak = Math.min(0.28, cfg.halo.peak * (0.90 + 0.08 * Math.sin(this.time * 0.85)));
      const halo = ctx.createRadialGradient(hp.x, hp.y, rad * 0.06, hp.x, hp.y, rad);
      halo.addColorStop(0, `rgba(${tr},${tg},${tb},${peak.toFixed(3)})`);
      halo.addColorStop(0.45, `rgba(${tr},${tg},${tb},${(peak * 0.32).toFixed(3)})`);
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, rad, 0, Math.PI * 2);
      ctx.fill();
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

        // Pass 1: Draw separated hair-strand meshes BEHIND the rigid fixed base!
        if (this.strandProg && Array.isArray(entry.strands) && entry.strands.length) {
          gl.useProgram(this.strandProg);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.strandBuf);
          gl.enableVertexAttribArray(this.strandGridLoc);
          gl.vertexAttribPointer(this.strandGridLoc, 2, gl.FLOAT, false, 0, 0);
          gl.activeTexture(gl.TEXTURE0);
          gl.uniform1i(this.sLoc.tex, 0);
          gl.uniform1f(this.sLoc.time, this.time);
          gl.uniform2f(this.sLoc.mouse, this.mouse.x, this.mouse.y);
          gl.uniform2f(this.sLoc.res, this.glCanvas.width, this.glCanvas.height);
          gl.uniform2f(this.sLoc.texSize, entry.texW, entry.texH);
          for (const s of entry.strands) {
            if (!s.ready || !s.tex) continue;
            const d = s.def;
            gl.bindTexture(gl.TEXTURE_2D, s.tex);
            gl.uniform4f(this.sLoc.rect, d.rect[0], d.rect[1], d.rect[2], d.rect[3]);
            gl.uniform1f(this.sLoc.rootY, d.rootY);
            gl.uniform1f(this.sLoc.tipY, d.tipY);
            gl.uniform1f(this.sLoc.amp, d.amp);
            gl.uniform1f(this.sLoc.speed, d.speed);
            gl.uniform1f(this.sLoc.phase, d.phase);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.strandVertCount);
          }
        }

        // Pass 2: Draw the RIGID fixed base (face, bangs, clips, neck, uniform) — ZERO warp math!
        gl.useProgram(this.baseProg);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.baseBuf);
        gl.enableVertexAttribArray(this.basePosLoc);
        gl.vertexAttribPointer(this.basePosLoc, 2, gl.FLOAT, false, 0, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, entry.openTex);
        gl.uniform1i(this.uLoc.texOpen, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, entry.closedTex || entry.openTex);
        gl.uniform1i(this.uLoc.texClosed, 1);
        gl.uniform1f(this.uLoc.time, this.time);
        gl.uniform1f(this.uLoc.blink, cfg.hasBlink ? this.blinkValue : 0.0);
        gl.uniform1f(this.uLoc.mode, typeof cfg.mode === "number" ? cfg.mode : 0.0);
        const hasLayers = Array.isArray(entry.strands) && entry.strands.length > 0;
        gl.uniform1f(this.uLoc.swayScale, typeof cfg.sway === "number" ? cfg.sway : 0.0);
        gl.uniform1f(this.uLoc.hasLayers, hasLayers ? 1.0 : 0.0);
        gl.uniform1f(this.uLoc.paperMode, this.isInkPaper() ? 1.0 : 0.0);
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
     * Pure subtle ambient theme particles + the ONE unified real WASAPI 24-bar audio visualizer.
     */
    renderScenicOverlay(ctx) {
      const cfg = this.charConfigs[this.activeCharKey];
      if (!cfg) return;
      const [tr, tg, tb] = this.themeTint(cfg);

      // Per-theme signature ambient motion (strictly non-musical!)
      if (cfg.fx === "torii") {
        for (const p of this.petals) {
          if (!this.paused) {
            p.x = (p.x + p.vx * 0.008 + Math.sin(this.time * 1.4 + p.phase) * 0.0009 + 0.56) % 0.56;
            p.y = (p.y + p.vy * 0.008) % 1;
            p.rot += p.vrot * 0.016;
          }
          ctx.save();
          ctx.translate(p.x * this.w, p.y * this.h);
          ctx.rotate(p.rot);
          ctx.fillStyle = `rgba(${tr},${tg},${tb},0.48)`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r, p.r * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (cfg.fx === "cybercity") {
        ctx.strokeStyle = `rgba(${tr},${tg},${tb},0.26)`;
        ctx.lineWidth = 1;
        for (const d of this.rainDrops) {
          if (!this.paused) {
            d.y = (d.y + d.speed * 0.018) % 1;
            d.x = (d.x - d.speed * 0.002 + 0.58) % 0.58;
          }
          const rx = d.x * this.w;
          const ry = d.y * this.h;
          ctx.globalAlpha = d.a;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - d.len * 0.16, ry + d.len);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else if (cfg.fx === "fuji" || cfg.fx === "aurora") {
        // Gentle alpine snow / polar mist wisps
        for (const s of this.snowMist) {
          if (!this.paused) {
            s.x = (s.x + s.vx * 0.005 + Math.sin(this.time + s.phase) * 0.0005 + 0.58) % 0.58;
            s.y = (s.y + s.vy * 0.005) % 1;
          }
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${(s.a * 0.72).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(s.x * this.w, s.y * this.h, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (cfg.fx === "lighthouse") {
        // Delicate pixel-locked lantern lens glow & glint at [0.114, 0.606] (zero musical FX!)
        const lp = this.texToScreen(0.114, 0.606);
        const flareR = this.compact ? 12 : 22;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const flare = ctx.createRadialGradient(lp.x, lp.y, 1, lp.x, lp.y, flareR);
        flare.addColorStop(0, "rgba(255,255,255,0.48)");
        flare.addColorStop(0.35, "rgba(220,232,255,0.16)");
        flare.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = flare;
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, flareR, 0, Math.PI * 2);
        ctx.fill();
        drawFourPointStar(ctx, lp.x, lp.y, this.compact ? 5 : 9, 0, "#ffffff", 0.52);
        ctx.restore();
      } else if (cfg.fx === "starship") {
        // Subtle pixel-locked Raptor bell glow glint + gentle ambient sparks
        const ep = this.texToScreen(0.236, 0.652);
        const r = Math.min(this.w, this.h) * 0.045;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createRadialGradient(ep.x, ep.y, 1, ep.x, ep.y, r);
        g.addColorStop(0, "rgba(235,246,255,0.34)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        for (const e of this.embers) {
          if (!this.paused) {
            e.y = (e.y - e.vy * 0.008 + 1) % 1;
            e.x += Math.sin(this.time * 1.2 + e.phase) * e.drift * 0.006;
          }
          ctx.fillStyle = `rgba(204,228,255,${(e.a * 0.35).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(e.x * this.w, e.y * this.h, e.r * 0.75, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (cfg.fx === "vespera") {
        for (const e of this.embers) {
          if (!this.paused) {
            e.y = (e.y - e.vy * 0.006 + 1) % 1;
            e.x += Math.sin(this.time * 1.1 + e.phase) * e.drift * 0.006;
          }
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${(e.a * 0.32).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(e.x * this.w, e.y * this.h, e.r * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (cfg.fx === "blackhole" || cfg.fx === "saturn") {
        // Orbiting dust sparks locked to exact center & tilt angle via texToScreen()!
        const cp = this.texToScreen(cfg.face[0], cfg.face[1]);
        const tilt = typeof cfg.tilt === "number" ? cfg.tilt : -0.34;
        const minD = Math.min(this.w, this.h);
        ctx.save();
        ctx.translate(cp.x, cp.y);
        ctx.rotate(tilt);
        for (const o of this.orbits) {
          if (!this.paused) o.ang += o.speed * 0.009;
          const rx = minD * (cfg.fx === "blackhole" ? 0.36 : 0.40) * o.rad;
          const ry = rx * (cfg.fx === "blackhole" ? 0.16 : 0.25);
          const px = Math.cos(o.ang) * rx;
          const py = Math.sin(o.ang) * ry;
          if (Math.sin(o.ang) < 0 && cfg.fx === "saturn") continue;
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${(o.a * 0.58).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, o.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (cfg.fx === "selene" || cfg.fx === "nyx" || cfg.fx === "nebula" || cfg.fx === "exoplanet") {
        // Delicate drifting stardust motes floating upward gently
        for (const m of this.motes) {
          if (!this.paused) {
            m.y = (m.y - m.vy * 0.012 + 1) % 1;
          }
          const mx = (m.x + Math.sin(this.time * 0.8 + m.phase) * 0.012) * this.w;
          const my = m.y * this.h;
          const alpha = m.a * 0.46;
          if (m.r > 1.8) drawFourPointStar(ctx, mx, my, m.r * 1.2, this.time * 0.4, `rgb(${tr},${tg},${tb})`, alpha);
          else {
            ctx.fillStyle = `rgba(${tr},${tg},${tb},${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(mx, my, m.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Unified minimalist 24-bar REAL Windows WASAPI FFT visualizer:
      // Positioned cleanly RIGHT of the circular || & mute controls (startX = 126px — zero overlap!).
      // Collapses to zero when silent — ZERO fake animation!
      if (!this.compact && this.realActive) {
        const count = 24;
        const startX = 126;
        const maxSpan = Math.min(276, Math.max(120, this.w * 0.25));
        const gap = maxSpan / (count - 1);
        const baseY = this.h - 24;
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineWidth = 2.6;
        for (let i = 0; i < count; i++) {
          const v = this.realSmooth[i];
          if (v <= 0.008) continue;
          const barH = 3 + Math.pow(v, 0.92) * 38;
          const alpha = Math.min(0.88, 0.22 + v * 0.66);
          ctx.strokeStyle = `rgba(${tr},${tg},${tb},${alpha.toFixed(3)})`;
          const x = startX + i * gap;
          ctx.beginPath();
          ctx.moveTo(x, baseY);
          ctx.lineTo(x, baseY - barH);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    renderSkyBehind(ctx) {
      const cfg = this.charConfigs[this.activeCharKey];
      const ink = this.isInkPaper();
      const [ar, ag, ab] = this.themeTint(cfg);
      const starRgb = ink ? "20,22,28" : "255,255,255";
      const starHex = ink ? "#14161c" : "#ffffff";
      for (const s of this.stars) {
        const alpha = Math.min(1, s.a * (ink ? 0.42 : 1.0) * (0.48 + 0.52 * Math.sin(this.time * s.speed + s.phase)));
        const px = (s.x - this.mouse.x * 16 * s.depth + this.w) % this.w;
        const py = (s.y - this.mouse.y * 10 * s.depth + this.h) % this.h;
        if (s.diamond) drawFourPointStar(ctx, px, py, s.r, s.phase + this.time * 0.08, starHex, alpha);
        else {
          ctx.fillStyle = `rgba(${starRgb},${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (!this.paused && this.shootingStars && Math.random() < 0.012 && this.meteors.length < 3) {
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
        grad.addColorStop(0, `rgba(${ar},${ag},${ab},${(m.life * (ink ? 0.65 : 0.96)).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${ar},${ag},${ab},0)`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = this.compact ? 1.3 : 1.7;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x - nx * m.len, m.y - ny * m.len);
        ctx.stroke();
        drawFourPointStar(ctx, m.x, m.y, this.compact ? 2.5 : 3.6, this.time, starHex, m.life * (ink ? 0.72 : 1.0));
      }
    }

    renderSparklesOnTop(ctx) {
      const ink = this.isInkPaper();
      const [ar, ag, ab] = ink ? [20, 22, 28] : this.accentRgb;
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
      // Adaptive FPS pacing: silky smooth even when unfocused (no choppy 4fps freeze on hover!),
      // pauses cleanly when hidden/minimized (document.hidden -> 0% CPU/GPU).
      const activeMotion = this.realActive || (now - this.lastInteractionAt < 1200) || this.sparkles.length > 0 || this.blinkQueue.length > 0;
      let minDeltaMs;
      if (this.ecoMode && !activeMotion) {
        minDeltaMs = this.windowBlurred ? 200 : 120;
      } else {
        minDeltaMs = activeMotion ? 22 : 33;
      }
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
        const cfg = this.charConfigs[this.activeCharKey];
        const hasFx = (cfg && cfg.fx && cfg.fx !== "none") || this.realActive || this.sparkles.length > 0;
        if (hasFx) {
          this.fxCtx.clearRect(0, 0, this.w, this.h);
          this.renderScenicOverlay(this.fxCtx);
          this.renderSparklesOnTop(this.fxCtx);
          this._fxDirty = true;
        } else if (this._fxDirty) {
          this.fxCtx.clearRect(0, 0, this.w, this.h);
          this._fxDirty = false;
        }
      } else {
        this.renderScenicOverlay(ctx);
        this.renderSparklesOnTop(ctx);
      }

      this._raf = requestAnimationFrame(() => this.loop());
    }
  }

  window.StryxLiveStage = LiveStage;
})();
