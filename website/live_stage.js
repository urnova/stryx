/**
 * STRYX Live Stage Engine v4.0 — Real Art + Visible Silky WebGL2 Animation
 * ZERO ugly coded 2D canvas shapes! Every single theme uses curated high-contrast artwork
 * with a strict 3-layer stack:
 *   1. skyCanvas (behind): pure black void, twinkling pinpoint & 4-point stars, shooting stars, soft halo
 *   2. glCanvas  (middle): WebGL2 shader (visible silky outer hair/scarf sway for characters, subtle living
 *                          cosmic/nebula drift for space art, atmospheric depth for scenes — rock-solid faces!)
 *   3. fxCanvas  (top): crisp 4-point diamond cursor sparkles + subtle drifting petals/rain on scenic art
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
    uniform float uMode; // 0.0 = character (hair sway), 1.0 = cosmos (slow drift/shimmer), 2.0 = scenic (mist drift)
    uniform vec2 uMouse;
    uniform vec2 uRes;
    uniform vec2 uTexSize;
    uniform vec2 uFaceCenter;
    uniform vec3 uAccent;

    void main() {
      vec2 uv = vec2(vUv.x, 1.0 - vUv.y);

      float canvasAspect = uRes.x / max(uRes.y, 1.0);
      float texAspect = uTexSize.x / max(uTexSize.y, 1.0);
      // Unified height-anchored framing: NEVER crop head, crown hair or shoulders on wide/fullscreen/ultrawide monitors!
      vec2 baseUv;
      baseUv.y = uv.y;
      baseUv.x = uv.x * (canvasAspect / texAspect);

      // Gentle overscan anchored at left-center so x=0 never clamps/smears while keeping full height visible
      baseUv.x = (baseUv.x - 0.015) * 0.965 + 0.02;
      baseUv.y = (baseUv.y - 0.5) * 0.965 + 0.5;
      // Subtle camera parallax well inside overscan margin
      baseUv += uMouse * vec2(0.0040, 0.0024);

      if (baseUv.x > 0.99 || baseUv.y < -0.02 || baseUv.y > 1.02) {
        gl_FragColor = vec4(0.0);
        return;
      }

      vec2 sampleUv = baseUv;
      float coreOpaque = 0.0;

      if (uMode < 0.5) {
        // CHARACTER MODE:
        // - Face, eyes, neck, BOTH shoulders, bra strap, lace & chest stay 100% rock-solid!
        // - Outer hair strands (far-left cascade, crown & right floating tips) sway visibly & smoothly.
        float headDist = length((baseUv - uFaceCenter) * vec2(1.55, 1.18));
        // Tight horizontal shoulder/chest shield: locks x ~ 0.14..0.41, y ~ 0.48..1.0
        // while keeping the long left cascading hair (x < 0.13) free to flow!
        float torsoDist = length((baseUv - vec2(uFaceCenter.x - 0.015, 0.72)) * vec2(1.38, 0.92));

        float bodySolid = max(
          1.0 - smoothstep(0.105, 0.185, headDist),
          1.0 - smoothstep(0.145, 0.235, torsoDist)
        );
        float outsideBody = 1.0 - bodySolid;

        // Free flowing outer hair zones:
        // 1) Left outer cascade (now safe at x=0 because overscan leaves real pixels past the edge!)
        //    Fade out below y=0.58..0.74 so far-left shoulder, strap & lace sleeve stay 100% locked.
        float leftCascade = smoothstep(0.22, 0.06, baseUv.x) * smoothstep(0.74, 0.56, baseUv.y) * outsideBody;
        // 2) Right floating tips behind/beside face & shoulder
        float rightTips = smoothstep(0.29, 0.46, baseUv.x) * smoothstep(0.12, 0.42, baseUv.y) * outsideBody;
        // 3) Upper crown locks
        float crown = smoothstep(0.20, 0.04, baseUv.y) * outsideBody;
        // Purely smooth spatial mask — NEVER multiply UV displacement by per-pixel luminance,
        // or thin strands and black ink outlines shred into dashed/dotted lines!
        float swayMask = clamp(leftCascade * 1.15 + rightTips * 1.05 + crown * 0.65, 0.0, 1.0);

        // Silky anime-OP breeze: clearly visible yet C∞-smooth (every strand moves as one intact ribbon)
        float w1 = sin(baseUv.y * 4.6 - uTime * 1.45 + baseUv.x * 1.8);
        float w2 = sin(baseUv.y * 7.4 - uTime * 2.10 + baseUv.x * 2.8) * 0.25;
        float amp = 0.0048 * swayMask;
        sampleUv = clamp(baseUv + vec2((w1 + w2) * amp, w2 * amp * 0.22), 0.0, 1.0);

        // Keep dark dress interior opaque so background stars never poke through lace or shoulders
        float dressCore = (1.0 - smoothstep(0.13, 0.22, torsoDist)) * smoothstep(0.46, 0.56, baseUv.y);
        coreOpaque = max(1.0 - smoothstep(0.09, 0.14, headDist), dressCore);
      } else if (uMode < 1.5) {
        // COSMOS MODE: Pure, distortion-free cinematic zoom & parallax (zero wave/ripple bending on rings or horizons!)
        float zoom = 1.0 - sin(uTime * 0.20) * 0.006;
        vec2 centered = (baseUv - uFaceCenter) * zoom + uFaceCenter;
        float d = length(centered - uFaceCenter);
        sampleUv = clamp(centered, 0.0, 1.0);
        coreOpaque = 1.0 - smoothstep(0.05, 0.24, d);
      } else {
        // SCENIC MODE: Zero warping on architecture/torii/water — crisp parallax + petals/rain/stars FX layer
        sampleUv = clamp(baseUv, 0.0, 1.0);
        coreOpaque = 0.0;
      }

      vec3 cOpen = texture2D(uTexOpen, sampleUv).rgb;
      vec3 cClosed = texture2D(uTexClosed, sampleUv).rgb;
      vec3 col = mix(cOpen, cClosed, clamp(uBlink, 0.0, 1.0));

      float maxC = max(col.r, max(col.g, col.b));
      float keyedAlpha = smoothstep(0.02, 0.16, maxC);
      float alpha = max(keyedAlpha, coreOpaque);

      // Soft right-edge fade into pure void behind search bar (anchored in texture space so ultrawide stays crisp!)
      alpha *= (1.0 - smoothstep(0.47, 0.62, baseUv.x));

      // Subtle living light shimmer gliding across hair highlights (crisp & zero distortion!)
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      float sheen = 0.0;
      if (uMode < 0.5) {
        float sweep = sin(baseUv.x * 4.5 + baseUv.y * 2.6 - uTime * 0.95);
        sheen = smoothstep(0.68, 1.0, sweep) * lum * 0.07;
      }
      col += uAccent * (lum * (uMode < 0.5 ? 0.04 : 0.075) * smoothstep(0.14, 0.48, baseUv.x) + sheen);

      // Subtle living pulse for cosmos cores
      if (uMode > 0.5 && uMode < 1.5) {
        float breath = 0.965 + 0.035 * sin(uTime * 0.8);
        col *= breath;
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
      this.ecoMode = !!opts.ecoMode;
      this.windowBlurred = false;
      this.lastRenderAt = 0;
      this.lastInteractionAt = performance.now();
      this.audioPlaying = false;
      this.compact = !!opts.compact;
      this.characterBasePath = opts.characterBasePath || "/assets/themes";

      this.w = 1;
      this.h = 1;
      this.time = 0;
      this.lastFrame = performance.now();
      this.mouseTarget = { x: 0, y: 0 };
      this.mouse = { x: 0, y: 0 };

      this.blinkValue = 0;
      this.blinkQueue = [];
      this.nextBlinkAt = performance.now() + 2600 + Math.random() * 2600;

      this.stars = [];
      this.meteors = [];
      this.sparkles = [];
      this.lastSparkle = 0;

      // Ambient drifting particles ONLY on real scenic art (subtle petals for Torii, silver rain for Neo-Tokyo)
      this.petals = Array.from({ length: this.compact ? 18 : 34 }, () => ({
        x: Math.random() * 0.56,
        y: Math.random(),
        vx: 0.014 + Math.random() * 0.022,
        vy: 0.025 + Math.random() * 0.032,
        r: 2.0 + Math.random() * 3.0,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 1.4,
        phase: Math.random() * Math.PI * 2
      }));
      this.rainDrops = Array.from({ length: this.compact ? 55 : 110 }, () => ({
        x: Math.random() * 0.58,
        y: Math.random(),
        len: 10 + Math.random() * 18,
        speed: 0.45 + Math.random() * 0.55,
        a: 0.14 + Math.random() * 0.28
      }));

      this.gl = null;
      this.glReady = false;
      this.textures = {};
      this.activeCharKey = null;

      this.charConfigs = {
        "anime-selene":    { open: "anime-selene/open.jpg",    closed: "anime-selene/closed.jpg",    face: [0.27, 0.36], hasBlink: true,  mode: 0.0 },
        "anime-vespera":   { open: "anime-vespera/open.jpg",   closed: "anime-vespera/closed.jpg",   face: [0.27, 0.35], hasBlink: true,  mode: 0.0 },
        "anime-nyx":       { open: "anime-nyx/open.jpg",       closed: "anime-nyx/closed.jpg",       face: [0.26, 0.36], hasBlink: true,  mode: 0.0 },
        "cosmos-blackhole":{ open: "cosmos-blackhole/open.jpg",closed: "cosmos-blackhole/open.jpg",  face: [0.26, 0.50], hasBlink: false, mode: 1.0 },
        "cosmos-saturn":   { open: "cosmos-saturn/open.jpg",   closed: "cosmos-saturn/open.jpg",     face: [0.27, 0.50], hasBlink: false, mode: 1.0 },
        "cosmos-exoplanet":{ open: "cosmos-exoplanet/open.jpg",closed: "cosmos-exoplanet/open.jpg",  face: [0.26, 0.49], hasBlink: false, mode: 1.0 },
        "cosmos-nebula":   { open: "cosmos-nebula/open.jpg",   closed: "cosmos-nebula/open.jpg",     face: [0.25, 0.50], hasBlink: false, mode: 1.0 },
        "cosmos-iss":      { open: "cosmos-iss/open.jpg",      closed: "cosmos-iss/open.jpg",        face: [0.25, 0.45], hasBlink: false, mode: 1.0 },
        "cosmos-starship": { open: "cosmos-starship/open.jpg", closed: "cosmos-starship/open.jpg",   face: [0.24, 0.48], hasBlink: false, mode: 1.0 },
        "cosmos-jupiter":  { open: "cosmos-jupiter/open.jpg",  closed: "cosmos-jupiter/open.jpg",    face: [0.26, 0.50], hasBlink: false, mode: 1.0 },
        "cosmos-earth":    { open: "cosmos-earth/open.jpg",    closed: "cosmos-earth/open.jpg",      face: [0.25, 0.48], hasBlink: false, mode: 1.0 },
        "scene-torii":     { open: "scene-torii/open.jpg",     closed: "scene-torii/open.jpg",       face: [0.23, 0.45], hasBlink: false, mode: 2.0 },
        "scene-cybercity": { open: "scene-cybercity/open.jpg", closed: "scene-cybercity/open.jpg",   face: [0.24, 0.45], hasBlink: false, mode: 2.0 },
        "scene-fuji":      { open: "scene-fuji/open.jpg",      closed: "scene-fuji/open.jpg",        face: [0.24, 0.45], hasBlink: false, mode: 2.0 },
        "scene-aurora":    { open: "scene-aurora/open.jpg",    closed: "scene-aurora/open.jpg",      face: [0.24, 0.46], hasBlink: false, mode: 2.0 },
        "scene-lighthouse":{ open: "scene-lighthouse/open.jpg",closed: "scene-lighthouse/open.jpg",  face: [0.24, 0.46], hasBlink: false, mode: 2.0 }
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
      this._onBlur = () => { this.windowBlurred = true; };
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
        mouse: gl.getUniformLocation(prog, "uMouse"),
        res: gl.getUniformLocation(prog, "uRes"),
        texSize: gl.getUniformLocation(prog, "uTexSize"),
        faceCenter: gl.getUniformLocation(prog, "uFaceCenter"),
        accent: gl.getUniformLocation(prog, "uAccent")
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
      const next = {
        open: opts.openUrl,
        closed: opts.closedUrl || opts.openUrl,
        face: Array.isArray(opts.face) && opts.face.length === 2 ? opts.face : [0.27, 0.35],
        hasBlink: !!opts.hasBlink,
        mode: typeof opts.mode === "number" ? opts.mode : 0.0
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
        openTex: null,
        closedTex: null,
        imgOpen: new Image(),
        imgClosed: new Image(),
        texW: 1376,
        texH: 774,
        readyOpen: false,
        readyClosed: false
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
      if (typeof opts.paused === "boolean") this.paused = opts.paused;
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
      const dpr = this.ecoMode ? 0.85 : 1.0;

      for (const c of [this.skyCanvas, this.glCanvas, this.fxCanvas]) {
        if (!c) continue;
        c.width = Math.round(this.w * dpr);
        c.height = Math.round(this.h * dpr);
      }
      this.skyCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (this.fxCtx) this.fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (this.gl) this.gl.viewport(0, 0, this.glCanvas.width, this.glCanvas.height);

      const count = this.compact ? 58 : 138;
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
          // Natural human eyelid envelope: quick close (30%), brief shut hold (20%), soft open (50%)
          const t = elapsed / b.dur;
          const k = t < 0.30 ? (t / 0.30) : (t < 0.50 ? 1.0 : (1.0 - (t - 0.50) / 0.50));
          v = Math.max(v, k * k * (3 - 2 * k));
        }
      }
      this.blinkValue = v;
    }

    renderCharacterHalo(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const hx = this.w * 0.27 + this.mouse.x * 10;
      const hy = this.h * 0.44 + this.mouse.y * 6;
      const hr = Math.min(this.w, this.h) * (this.compact ? 0.52 : 0.48);
      const beat = this.audioPlaying
        ? (0.5 + 0.5 * Math.sin(this.time * 5.2)) * 0.65 + (0.5 + 0.5 * Math.sin(this.time * 11.4)) * 0.35
        : 0;
      const pulse = this.audioPlaying
        ? (0.95 + beat * 0.36)
        : (0.90 + 0.10 * Math.sin(this.time * 1.15));
      const radiusNow = hr * (this.audioPlaying ? (1.0 + beat * 0.16) : 1.0);
      const halo = ctx.createRadialGradient(hx, hy, radiusNow * 0.08, hx, hy, radiusNow);
      const peakA = this.audioPlaying ? (0.34 + beat * 0.18) : 0.24;
      halo.addColorStop(0, `rgba(${ar},${ag},${ab},${Math.min(0.62, peakA * pulse).toFixed(3)})`);
      halo.addColorStop(0.45, `rgba(${ar},${ag},${ab},${(0.11 * pulse).toFixed(3)})`);
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(hx, hy, radiusNow, 0, Math.PI * 2);
      ctx.fill();

      // Subtle living audio-reactive halo ring & spectrum ticks behind character/cosmos
      if (this.audioPlaying && !this.compact) {
        const ringR = Math.min(this.w, this.h) * (0.29 + beat * 0.032);
        ctx.save();
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},${(0.14 + beat * 0.16).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(hx, hy, ringR, 0, Math.PI * 2);
        ctx.stroke();

        const bars = 40;
        for (let i = 0; i < bars; i++) {
          const ang = (i / bars) * Math.PI * 2 + this.time * 0.18;
          const wave = Math.abs(Math.sin(this.time * 4.5 + i * 0.55)) * 0.7 + Math.abs(Math.cos(this.time * 8.1 + i * 0.9)) * 0.3;
          const len = 5 + wave * 18 * (0.65 + beat * 0.55);
          const x1 = hx + Math.cos(ang) * (ringR + 4);
          const y1 = hy + Math.sin(ang) * (ringR + 4);
          const x2 = hx + Math.cos(ang) * (ringR + 4 + len);
          const y2 = hy + Math.sin(ang) * (ringR + 4 + len);
          ctx.strokeStyle = `rgba(${ar},${ag},${ab},${(0.12 + wave * 0.30).toFixed(3)})`;
          ctx.lineWidth = 1.8;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.restore();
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
        gl.uniform2f(this.uLoc.mouse, this.mouse.x, this.mouse.y);
        gl.uniform2f(this.uLoc.res, this.glCanvas.width, this.glCanvas.height);
        gl.uniform2f(this.uLoc.texSize, entry.texW, entry.texH);
        gl.uniform2f(this.uLoc.faceCenter, cfg.face[0], cfg.face[1]);
        gl.uniform3f(this.uLoc.accent, this.accentRgb[0] / 255, this.accentRgb[1] / 255, this.accentRgb[2] / 255);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        const ctx = this.skyCtx;
        const img = this.blinkValue > 0.5 && entry.readyClosed ? entry.imgClosed : entry.imgOpen;
        const scale = Math.max(this.w / entry.texW, this.h / entry.texH);
        const dw = entry.texW * scale;
        const dh = entry.texH * scale;
        ctx.drawImage(img, 0, (this.h - dh) / 2, dw, dh);
      }
    }

    renderScenicOverlay(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      if (this.theme === "scene-torii") {
        for (const p of this.petals) {
          if (!this.paused) {
            p.x = (p.x + p.vx * 0.008 + Math.sin(this.time * 1.4 + p.phase) * 0.0008 + 0.56) % 0.56;
            p.y = (p.y + p.vy * 0.008) % 1;
            p.rot += p.vrot * 0.016;
          }
          const px = p.x * this.w;
          const py = p.y * this.h;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(p.rot);
          ctx.fillStyle = `rgba(${ar},${ag},${ab},0.62)`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r, p.r * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (this.theme === "scene-cybercity") {
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},0.28)`;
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
      }
    }

    renderSkyBehind(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const isLight = document.documentElement.dataset.uiTheme === "light";
      const starRgb = isLight ? "30,36,52" : "255,255,255";
      const meteorRgb = isLight ? [20, 24, 34] : [ar, ag, ab];
      const musicBoost = this.audioPlaying ? (1.0 + 0.45 * (0.5 + 0.5 * Math.sin(this.time * 6.4))) : 1.0;
      for (const s of this.stars) {
        const baseA = isLight ? s.a * 0.28 : s.a;
        const alpha = Math.min(1, baseA * (0.48 + 0.52 * Math.sin(this.time * s.speed * (this.audioPlaying ? 1.8 : 1.0) + s.phase)) * musicBoost);
        const px = (s.x - this.mouse.x * 16 * s.depth + this.w) % this.w;
        const py = (s.y - this.mouse.y * 10 * s.depth + this.h) % this.h;
        const rNow = s.r * (this.audioPlaying ? 1.18 : 1.0);
        if (s.diamond) drawFourPointStar(ctx, px, py, rNow, s.phase + this.time * 0.08, `rgb(${starRgb})`, alpha);
        else {
          ctx.fillStyle = `rgba(${starRgb},${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, rNow, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const meteorChance = this.audioPlaying ? 0.028 : 0.013;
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
        grad.addColorStop(0, `rgba(${meteorRgb[0]},${meteorRgb[1]},${meteorRgb[2]},${(m.life * (isLight ? 0.42 : 0.96)).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${meteorRgb[0]},${meteorRgb[1]},${meteorRgb[2]},0)`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = this.compact ? 1.3 : 1.7;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x - nx * m.len, m.y - ny * m.len);
        ctx.stroke();
        drawFourPointStar(ctx, m.x, m.y, this.compact ? 2.5 : 3.6, this.time, `rgb(${starRgb})`, m.life * (isLight ? 0.5 : 1.0));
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
      if (this._destroyed || document.hidden || this.paused) {
        this._raf = null;
        return;
      }
      const now = performance.now();
      const activeMotion = (now - this.lastInteractionAt < 1000) || this.sparkles.length > 0 || this.blinkQueue.length > 0;
      const minDeltaMs = this.windowBlurred ? 250 : (activeMotion ? 22 : 50);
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

      const ctx = this.skyCtx;
      ctx.clearRect(0, 0, this.w, this.h);

      this.renderSkyBehind(ctx);
      if (this.activeCharKey) {
        this.renderCharacterHalo(ctx);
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
