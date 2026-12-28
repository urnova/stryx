/**
 * STRYX Live Stage Engine v2.0
 * - Strict 3-layer stack:
 *     1. skyCanvas (behind): pure black void, twinkling 4-point/pinpoint stars, shooting stars, controlled halo behind character, 6 procedural 60fps cosmos engines
 *     2. glCanvas  (middle): transparent alpha-masked WebGL2 character (rock-solid body/face, outer hair-only gentle wind sway, smooth blinking eyes)
 *     3. fxCanvas  (top): crisp 4-point diamond cursor sparkles (✦)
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
    uniform vec2 uMouse;
    uniform vec2 uRes;
    uniform vec2 uTexSize;
    uniform vec2 uFaceCenter;
    uniform vec3 uAccent;

    void main() {
      vec2 uv = vec2(vUv.x, 1.0 - vUv.y);

      // Cover scaling anchored left-center
      float canvasAspect = uRes.x / max(uRes.y, 1.0);
      float texAspect = uTexSize.x / max(uTexSize.y, 1.0);
      vec2 baseUv = uv;
      if (canvasAspect > texAspect) {
        float scale = texAspect / canvasAspect;
        baseUv.y = (uv.y - 0.5) * scale + 0.5;
      } else {
        float scale = canvasAspect / texAspect;
        baseUv.x = uv.x * scale;
      }

      // Very subtle uniform camera breathing parallax (NO distortion!)
      baseUv += uMouse * vec2(0.004, 0.0025);

      // Solid head + neck + torso protection mask so her body NEVER wobbles left-right
      float headDist = length((baseUv - uFaceCenter) * vec2(1.55, 1.12));
      float torsoDist = length((baseUv - vec2(uFaceCenter.x - 0.03, 0.78)) * vec2(1.22, 0.75));
      float bodySolid = max(
        1.0 - smoothstep(0.11, 0.21, headDist),
        1.0 - smoothstep(0.18, 0.29, torsoDist)
      );

      // Outer hair-only gentle wind sway mask
      // Active ONLY on outer flowing hair strands outside the solid head/body ellipse
      float outsideBody = 1.0 - bodySolid;
      float leftHair = smoothstep(0.32, 0.02, baseUv.x) * outsideBody;
      float rightHair = smoothstep(0.28, 0.50, baseUv.x) * smoothstep(0.18, 0.52, baseUv.y) * outsideBody;
      float topHair = smoothstep(0.22, 0.05, baseUv.y) * outsideBody;
      float hairOnlyMask = clamp(leftHair + rightHair * 0.95 + topHair * 0.45, 0.0, 1.0);

      // Check luminance at base position so pure black empty space isn't needlessly shifted
      vec3 baseCol = texture2D(uTexOpen, clamp(baseUv, 0.0, 1.0)).rgb;
      float baseLum = max(baseCol.r, max(baseCol.g, baseCol.b));
      hairOnlyMask *= smoothstep(0.03, 0.22, baseLum);

      // Delicate silky breeze displacement (hair tips ONLY, never body!)
      float wave1 = sin(baseUv.y * 9.0 - uTime * 1.55 + baseUv.x * 3.0);
      float wave2 = sin(baseUv.y * 16.0 - uTime * 2.4 + baseUv.x * 5.5) * 0.38;
      float amp = 0.0024 * hairOnlyMask;
      vec2 sampleUv = clamp(baseUv + vec2((wave1 + wave2) * amp, wave2 * amp * 0.25), 0.0, 1.0);

      vec3 cOpen = texture2D(uTexOpen, sampleUv).rgb;
      vec3 cClosed = texture2D(uTexClosed, sampleUv).rgb;
      vec3 col = mix(cOpen, cClosed, clamp(uBlink, 0.0, 1.0));

      float maxC = max(col.r, max(col.g, col.b));

      // Silhouette alpha:
      // - Keep character torso/dress & head core opaque (so stars NEVER poke through dark dress!)
      // - Key out pure pitch-black void outside her silhouette so stars, shooting stars & halo shine BEHIND her!
      float keyedAlpha = smoothstep(0.032, 0.145, maxC);
      float coreOpaque = max(
        1.0 - smoothstep(0.085, 0.125, headDist),
        1.0 - smoothstep(0.14, 0.21, torsoDist)
      );
      float alpha = max(keyedAlpha, coreOpaque);

      // Fade cleanly before the search bar region
      alpha *= (1.0 - smoothstep(0.46, 0.60, uv.x));

      // Very subtle accent edge tint on luminous hair rim
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col += uAccent * (lum * 0.042 * smoothstep(0.18, 0.48, baseUv.x));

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

      // Procedural cosmos pools
      this.diskParticles = Array.from({ length: this.compact ? 220 : 420 }, (_, i) => ({
        radius: 1.15 + Math.pow(Math.random(), 0.72) * 2.15,
        angle: Math.random() * Math.PI * 2,
        speed: 0.45 + Math.random() * 0.5,
        size: 0.7 + Math.random() * 1.9,
        alpha: 0.25 + Math.random() * 0.72,
        tint: i % 5 === 0 ? 1 : 0,
        thick: (Math.random() - 0.5) * 0.11
      }));

      this.ringParticles = Array.from({ length: this.compact ? 110 : 220 }, () => ({
        radius: 1.38 + Math.random() * 0.92,
        angle: Math.random() * Math.PI * 2,
        speed: 0.18 + Math.random() * 0.12,
        size: 0.55 + Math.random() * 1.45,
        alpha: 0.2 + Math.random() * 0.65
      }));

      this.coronaEmbers = Array.from({ length: this.compact ? 36 : 72 }, () => ({
        angle: Math.random() * Math.PI * 2,
        dist: 1.05 + Math.random() * 0.85,
        speed: 0.08 + Math.random() * 0.16,
        size: 0.7 + Math.random() * 1.6,
        phase: Math.random() * Math.PI * 2
      }));

      this.cityLights = Array.from({ length: this.compact ? 34 : 70 }, () => ({
        lon: (Math.random() - 0.15) * 1.3,
        lat: (Math.random() - 0.5) * 1.05,
        size: 0.6 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2
      }));

      this.nebulaBlobs = Array.from({ length: this.compact ? 12 : 20 }, (_, i) => ({
        angle: (i / (this.compact ? 12 : 20)) * Math.PI * 2,
        dist: 0.25 + Math.random() * 1.35,
        r: 0.55 + Math.random() * 0.85,
        speed: 0.04 + Math.random() * 0.09,
        tint: i % 3
      }));

      this.gl = null;
      this.glReady = false;
      this.textures = {};
      this.activeCharKey = null;

      this.charConfigs = {
        "anime-selene": { open: "anime-selene/open.jpg", closed: "anime-selene/closed.jpg", face: [0.27, 0.36], hasBlink: true },
        "anime-vespera": { open: "anime-vespera/open.jpg", closed: "anime-vespera/closed.jpg", face: [0.27, 0.35], hasBlink: true },
        "anime-nyx": { open: "anime-nyx/open.jpg", closed: "anime-nyx/closed.jpg", face: [0.26, 0.36], hasBlink: true },
        "anime-kira": { open: "anime-kira/open.jpg", closed: "anime-kira/open.jpg", face: [0.27, 0.35], hasBlink: false },
        "anime-lyra": { open: "anime-lyra/open.jpg", closed: "anime-lyra/open.jpg", face: [0.27, 0.35], hasBlink: false }
      };

      // Procedural pools for new 60fps scenes
      this.petals = Array.from({ length: this.compact ? 22 : 42 }, () => ({
        x: Math.random(),
        y: Math.random(),
        vx: 0.015 + Math.random() * 0.025,
        vy: 0.022 + Math.random() * 0.032,
        r: 2.2 + Math.random() * 3.4,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 1.4,
        phase: Math.random() * Math.PI * 2
      }));
      this.rainDrops = Array.from({ length: this.compact ? 65 : 130 }, () => ({
        x: Math.random(),
        y: Math.random(),
        len: 10 + Math.random() * 18,
        speed: 0.45 + Math.random() * 0.55,
        a: 0.14 + Math.random() * 0.32
      }));
      this.skyline = Array.from({ length: 18 }, (_, i) => ({
        x: i * 0.042,
        w: 0.03 + (i % 3) * 0.014,
        h: 0.24 + ((i * 37) % 100) / 210,
        seed: i * 19 + 7
      }));
      this.iceShards = Array.from({ length: this.compact ? 18 : 34 }, () => ({
        angle: Math.random() * Math.PI * 2,
        dist: 1.24 + Math.random() * 0.56,
        speed: 0.14 + Math.random() * 0.24,
        size: 1.2 + Math.random() * 2.4
      }));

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

      window.addEventListener("resize", this._onResize);
      window.addEventListener("mousemove", this._onMouseMove);

      this._raf = null;
      this.loop();
    }

    destroy() {
      if (this._raf) cancelAnimationFrame(this._raf);
      window.removeEventListener("resize", this._onResize);
      window.removeEventListener("mousemove", this._onMouseMove);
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
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.prog = prog;

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
      const locPos = gl.getAttribLocation(prog, "aPos");
      gl.enableVertexAttribArray(locPos);
      gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

      this.uni = {
        uTexOpen: gl.getUniformLocation(prog, "uTexOpen"),
        uTexClosed: gl.getUniformLocation(prog, "uTexClosed"),
        uTime: gl.getUniformLocation(prog, "uTime"),
        uBlink: gl.getUniformLocation(prog, "uBlink"),
        uMouse: gl.getUniformLocation(prog, "uMouse"),
        uRes: gl.getUniformLocation(prog, "uRes"),
        uTexSize: gl.getUniformLocation(prog, "uTexSize"),
        uFaceCenter: gl.getUniformLocation(prog, "uFaceCenter"),
        uAccent: gl.getUniformLocation(prog, "uAccent")
      };
      gl.uniform1i(this.uni.uTexOpen, 0);
      gl.uniform1i(this.uni.uTexClosed, 1);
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
        hasBlink: !!opts.hasBlink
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
      if (this.theme === id && changed) {
        this.loadCharTextures(id);
      }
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
      if (doubleBlink) {
        this.blinkQueue.push({ start: now + 260, dur: 170 });
      }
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
        len: (this.compact ? 58 : 95) + Math.random() * 80,
        life: 1,
        decay: 0.015 + Math.random() * 0.01
      });
    }

    resize() {
      const rect = this.skyCanvas.parentElement
        ? this.skyCanvas.parentElement.getBoundingClientRect()
        : { width: window.innerWidth, height: window.innerHeight };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = Math.max(1, rect.width);
      this.h = Math.max(1, rect.height);

      this.skyCanvas.width = Math.floor(this.w * dpr);
      this.skyCanvas.height = Math.floor(this.h * dpr);
      this.skyCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (this.fxCanvas && this.fxCtx) {
        this.fxCanvas.width = Math.floor(this.w * dpr);
        this.fxCanvas.height = Math.floor(this.h * dpr);
        this.fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      if (this.glCanvas) {
        this.glCanvas.width = Math.floor(this.w * dpr);
        this.glCanvas.height = Math.floor(this.h * dpr);
        if (this.glReady && this.gl) {
          this.gl.viewport(0, 0, this.glCanvas.width, this.glCanvas.height);
        }
      }

      const count = this.compact ? 52 : 105;
      this.stars = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        depth: 0.3 + Math.random() * 0.7,
        r: i % 9 === 0 ? 2.4 + Math.random() * 2.2 : 0.45 + Math.random() * 1.15,
        diamond: i % 9 === 0,
        a: 0.22 + Math.random() * 0.68,
        phase: Math.random() * Math.PI * 2,
        speed: 0.7 + Math.random() * 1.6
      }));
    }

    updateBlink(now) {
      const cfg = this.activeCharKey && this.charConfigs[this.activeCharKey];
      if (!cfg || !cfg.hasBlink) {
        this.blinkValue = 0;
        return;
      }
      if (!this.paused && this.homeBlink && now >= this.nextBlinkAt) {
        this.triggerBlink(Math.random() < 0.28);
        this.nextBlinkAt = now + 3200 + Math.random() * 3800;
      }
      let b = 0;
      for (let i = this.blinkQueue.length - 1; i >= 0; i--) {
        const ev = this.blinkQueue[i];
        const p = (now - ev.start) / ev.dur;
        if (p >= 1) {
          this.blinkQueue.splice(i, 1);
          continue;
        }
        if (p >= 0) {
          const val = p < 0.35 ? p / 0.35 : p < 0.55 ? 1 : 1 - (p - 0.55) / 0.45;
          b = Math.max(b, Math.max(0, Math.min(1, val)));
        }
      }
      this.blinkValue = b;
    }

    renderCharacterHalo(ctx) {
      // Soft controlled luminous halo strictly BEHIND the character
      const [ar, ag, ab] = this.accentRgb;
      const hx = this.w * 0.24 + this.mouse.x * 8;
      const hy = this.h * 0.44 + this.mouse.y * 5;
      const rad = Math.min(this.w, this.h) * 0.48;
      const pulse = 0.88 + 0.12 * Math.sin(this.time * 1.1);
      const grad = ctx.createRadialGradient(hx, hy, rad * 0.08, hx, hy, rad);
      grad.addColorStop(0, `rgba(${ar},${ag},${ab},${(0.16 * pulse).toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(${ar},${ag},${ab},${(0.065 * pulse).toFixed(3)})`);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(hx, hy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    renderCharacterGL() {
      if (!this.activeCharKey) return;
      const entry = this.textures[this.activeCharKey];
      if (!entry || !entry.readyOpen) return;

      if (this.glReady && this.gl && entry.openTex) {
        const gl = this.gl;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(this.prog);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, entry.openTex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, entry.closedTex || entry.openTex);

        const face = this.charConfigs[this.activeCharKey].face;
        gl.uniform1f(this.uni.uTime, this.time);
        gl.uniform1f(this.uni.uBlink, this.blinkValue);
        gl.uniform2f(this.uni.uMouse, this.mouse.x, this.mouse.y);
        gl.uniform2f(this.uni.uRes, this.w, this.h);
        gl.uniform2f(this.uni.uTexSize, entry.texW, entry.texH);
        gl.uniform2f(this.uni.uFaceCenter, face[0], face[1]);
        gl.uniform3f(this.uni.uAccent, this.accentRgb[0] / 255, this.accentRgb[1] / 255, this.accentRgb[2] / 255);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        const ctx = this.skyCtx;
        const img = this.blinkValue > 0.5 && entry.readyClosed ? entry.imgClosed : entry.imgOpen;
        const scale = Math.max(this.w / entry.texW, this.h / entry.texH);
        ctx.drawImage(img, 0, (this.h - entry.texH * scale) / 2, entry.texW * scale, entry.texH * scale);
      }
    }

    renderBlackHole(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const cx = this.w * 0.27 + this.mouse.x * 12;
      const cy = this.h * 0.51 + this.mouse.y * 8;
      const R = Math.min(this.w, this.h) * (this.compact ? 0.14 : 0.125);
      const tilt = -0.24;

      const ambient = ctx.createRadialGradient(cx, cy, R * 0.8, cx, cy, R * 3.8);
      ambient.addColorStop(0, `rgba(${ar},${ag},${ab},0.22)`);
      ambient.addColorStop(0.35, `rgba(180,205,255,0.08)`);
      ambient.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = ambient;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 3.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);

      const haloGrad = ctx.createRadialGradient(0, 0, R * 0.96, 0, 0, R * 1.95);
      haloGrad.addColorStop(0, "rgba(255,255,255,0.72)");
      haloGrad.addColorStop(0.22, `rgba(${ar},${ag},${ab},0.34)`);
      haloGrad.addColorStop(0.6, `rgba(${ar},${ag},${ab},0.06)`);
      haloGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.95, 0, Math.PI * 2);
      ctx.fill();

      for (const p of this.diskParticles) {
        const ang = p.angle + this.time * (p.speed / Math.sqrt(p.radius));
        const sinA = Math.sin(ang);
        if (sinA >= 0) continue;
        const px = Math.cos(ang) * p.radius * R * 1.18;
        const py = sinA * p.radius * R * 0.27 + p.thick * R;
        ctx.fillStyle = p.tint ? `rgba(${ar},${ag},${ab},${(p.alpha * 0.85).toFixed(3)})` : `rgba(245,248,255,${(p.alpha * 0.72).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(px, py, p.size * 2.1, p.size * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.scale(1, 0.24);
      for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = i % 2 === 0 ? `rgba(255,255,255,${0.26 - i * 0.05})` : `rgba(${ar},${ag},${ab},${0.22 - i * 0.04})`;
        ctx.lineWidth = R * (0.14 - i * 0.02);
        ctx.beginPath();
        ctx.arc(0, 0, R * (1.35 + i * 0.42), Math.PI, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(255,255,255,0.92)";
      ctx.lineWidth = 2.1;
      ctx.shadowColor = `rgba(${ar},${ag},${ab},0.9)`;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.015, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = "rgba(255,255,255,0.52)";
      ctx.lineWidth = R * 0.06;
      ctx.beginPath();
      ctx.arc(0, -R * 0.05, R * 1.24, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();

      ctx.save();
      ctx.scale(1, 0.25);
      for (let i = 0; i < 5; i++) {
        const g = ctx.createLinearGradient(-R * 2.8, 0, R * 2.8, 0);
        g.addColorStop(0, `rgba(${ar},${ag},${ab},0.05)`);
        g.addColorStop(0.28, `rgba(255,255,255,${0.58 - i * 0.09})`);
        g.addColorStop(0.5, `rgba(255,255,255,${0.72 - i * 0.1})`);
        g.addColorStop(0.75, `rgba(${ar},${ag},${ab},${0.45 - i * 0.07})`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.strokeStyle = g;
        ctx.lineWidth = R * (0.2 - i * 0.025);
        ctx.beginPath();
        ctx.arc(0, 0, R * (1.28 + i * 0.36), 0, Math.PI);
        ctx.stroke();
      }
      ctx.restore();

      for (const p of this.diskParticles) {
        const ang = p.angle + this.time * (p.speed / Math.sqrt(p.radius));
        const sinA = Math.sin(ang);
        if (sinA < 0) continue;
        const cosA = Math.cos(ang);
        const doppler = 0.72 + (1 - cosA) * 0.24;
        const px = cosA * p.radius * R * 1.18;
        const py = sinA * p.radius * R * 0.27 + p.thick * R;
        ctx.fillStyle = p.tint
          ? `rgba(${ar},${ag},${ab},${Math.min(1, p.alpha * doppler).toFixed(3)})`
          : `rgba(255,255,255,${Math.min(1, p.alpha * doppler).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(px, py, p.size * 2.5, p.size * 0.78, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    renderQuasar(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const cx = this.w * 0.27 + this.mouse.x * 12;
      const cy = this.h * 0.50 + this.mouse.y * 8;
      const R = Math.min(this.w, this.h) * (this.compact ? 0.13 : 0.115);
      const tilt = 0.42;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);

      // Twin high-energy relativistic polar jets
      for (const dir of [-1, 1]) {
        const pulse = 0.85 + 0.15 * Math.sin(this.time * 3.8 + dir);
        const jetGrad = ctx.createLinearGradient(0, 0, 0, dir * R * 4.8);
        jetGrad.addColorStop(0, `rgba(255,255,255,${0.92 * pulse})`);
        jetGrad.addColorStop(0.18, `rgba(${ar},${ag},${ab},${0.65 * pulse})`);
        jetGrad.addColorStop(0.55, `rgba(${ar},${ag},${ab},0.14)`);
        jetGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = jetGrad;
        ctx.beginPath();
        ctx.moveTo(-R * 0.12, 0);
        ctx.lineTo(-R * 0.65, dir * R * 4.8);
        ctx.lineTo(R * 0.65, dir * R * 4.8);
        ctx.lineTo(R * 0.12, 0);
        ctx.closePath();
        ctx.fill();

        // Inner intense core jet
        ctx.strokeStyle = `rgba(255,255,255,${0.7 * pulse})`;
        ctx.lineWidth = R * 0.08;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, dir * R * 3.4);
        ctx.stroke();
      }

      // Expanding relativistic shockwaves
      for (let i = 0; i < 3; i++) {
        const ph = (this.time * 0.32 + i / 3) % 1;
        ctx.save();
        ctx.scale(1, 0.28);
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},${((1 - ph) * 0.45).toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, R * (1.1 + ph * 2.8), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Violent swirling plasma vortex
      for (const p of this.diskParticles) {
        const ang = p.angle + this.time * (p.speed * 1.85 / Math.sqrt(p.radius));
        const px = Math.cos(ang) * p.radius * R * 1.15;
        const py = Math.sin(ang) * p.radius * R * 0.26;
        ctx.fillStyle = p.tint ? `rgba(${ar},${ag},${ab},${p.alpha.toFixed(3)})` : `rgba(255,255,255,${(p.alpha * 0.85).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(px, py, p.size * 2.8, p.size * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Blazing core singularity
      const coreGlow = ctx.createRadialGradient(0, 0, R * 0.1, 0, 0, R * 1.55);
      coreGlow.addColorStop(0, "rgba(255,255,255,1)");
      coreGlow.addColorStop(0.28, `rgba(${ar},${ag},${ab},0.85)`);
      coreGlow.addColorStop(0.65, `rgba(${ar},${ag},${ab},0.18)`);
      coreGlow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.62, 0, Math.PI * 2);
      ctx.fill();

      drawFourPointStar(ctx, 0, 0, R * 1.05, this.time * 0.25, "#ffffff", 0.9);
      ctx.restore();
    }

    renderSaturn(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const cx = this.w * 0.25 + this.mouse.x * 11;
      const cy = this.h * 0.52 + this.mouse.y * 7;
      const R = Math.min(this.w, this.h) * (this.compact ? 0.165 : 0.15);
      const tilt = -0.32;

      const neb = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.4, cx, cy, R * 3.1);
      neb.addColorStop(0, `rgba(${ar},${ag},${ab},0.14)`);
      neb.addColorStop(0.5, "rgba(70,90,145,0.06)");
      neb.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = neb;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 3.1, 0, Math.PI * 2);
      ctx.fill();

      const m1Ang = this.time * 0.28 + 0.7;
      const m1x = cx + Math.cos(m1Ang) * R * 2.45;
      const m1y = cy + Math.sin(m1Ang) * R * 0.65 - R * 0.25;
      const m1Front = Math.sin(m1Ang) >= 0;

      const drawMoon = (x, y, mr) => {
        const mg = ctx.createRadialGradient(x - mr * 0.35, y - mr * 0.35, mr * 0.1, x, y, mr);
        mg.addColorStop(0, "#f1f5f9");
        mg.addColorStop(0.6, "#3b4556");
        mg.addColorStop(1, "#05070c");
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(x, y, mr, 0, Math.PI * 2);
        ctx.fill();
      };
      if (!m1Front) drawMoon(m1x, m1y, R * 0.095);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);

      const drawRingHalf = (startA, endA) => {
        ctx.save();
        ctx.scale(1, 0.27);
        const bands = [
          { r: 1.48, lw: 0.15, a: 0.22, accent: true },
          { r: 1.72, lw: 0.22, a: 0.34, accent: false },
          { r: 1.98, lw: 0.07, a: 0.14, accent: false },
          { r: 2.18, lw: 0.18, a: 0.26, accent: true }
        ];
        for (const b of bands) {
          ctx.strokeStyle = b.accent ? `rgba(${ar},${ag},${ab},${b.a})` : `rgba(220,228,240,${b.a})`;
          ctx.lineWidth = R * b.lw;
          ctx.beginPath();
          ctx.arc(0, 0, R * b.r, startA, endA);
          ctx.stroke();
        }
        ctx.restore();
      };

      drawRingHalf(Math.PI, Math.PI * 2);
      for (const p of this.ringParticles) {
        const ang = p.angle + this.time * p.speed;
        const sinA = Math.sin(ang);
        if (sinA >= 0) continue;
        ctx.fillStyle = `rgba(255,255,255,${(p.alpha * 0.7).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * p.radius * R, sinA * p.radius * R * 0.27, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.clip();

      const bodyGrad = ctx.createRadialGradient(-R * 0.36, -R * 0.42, R * 0.1, 0, 0, R * 1.15);
      bodyGrad.addColorStop(0, "#cfd8e6");
      bodyGrad.addColorStop(0.28, `rgba(${Math.round(ar * 0.42 + 45)},${Math.round(ag * 0.42 + 52)},${Math.round(ab * 0.42 + 68)},1)`);
      bodyGrad.addColorStop(0.62, "#111622");
      bodyGrad.addColorStop(1, "#020305");
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(-R, -R, R * 2, R * 2);

      for (let i = -4; i <= 4; i++) {
        const by = i * R * 0.2 + Math.sin(this.time * 0.25 + i) * 3;
        const wave = Math.sin(this.time * 0.35 + i * 1.4) * R * 0.12;
        ctx.strokeStyle = i % 2 === 0 ? "rgba(255,255,255,0.08)" : `rgba(${ar},${ag},${ab},0.07)`;
        ctx.lineWidth = R * 0.11;
        ctx.beginPath();
        ctx.moveTo(-R * 1.2, by + wave * 0.15);
        ctx.quadraticCurveTo(wave, by + R * 0.08, R * 1.2, by - wave * 0.15);
        ctx.stroke();
      }

      const shadow = ctx.createRadialGradient(R * 0.42, R * 0.38, R * 0.12, R * 0.32, R * 0.32, R * 1.1);
      shadow.addColorStop(0, "rgba(0,0,0,0.96)");
      shadow.addColorStop(0.62, "rgba(0,0,0,0.78)");
      shadow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = shadow;
      ctx.fillRect(-R, -R, R * 2, R * 2);
      ctx.restore();

      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = 2.0;
      ctx.shadowColor = `rgba(${ar},${ag},${ab},0.8)`;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(0, 0, R, Math.PI * 0.92, Math.PI * 1.72);
      ctx.stroke();
      ctx.shadowBlur = 0;

      drawRingHalf(0, Math.PI);
      for (const p of this.ringParticles) {
        const ang = p.angle + this.time * p.speed;
        const sinA = Math.sin(ang);
        if (sinA < 0) continue;
        ctx.fillStyle = `rgba(255,255,255,${p.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * p.radius * R, sinA * p.radius * R * 0.27, p.size * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (m1Front) drawMoon(m1x, m1y, R * 0.105);
      const m2Ang = -this.time * 0.42 + 2.4;
      drawMoon(cx + Math.cos(m2Ang) * R * 1.95, cy + Math.sin(m2Ang) * R * 0.85 + R * 0.25, R * 0.055);
    }

    renderExoplanet(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const cx = this.w * 0.25 + this.mouse.x * 11;
      const cy = this.h * 0.52 + this.mouse.y * 7;
      const R = Math.min(this.w, this.h) * (this.compact ? 0.21 : 0.195);

      // Backlit translucent atmosphere halo
      const atmo = ctx.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.48);
      atmo.addColorStop(0, `rgba(${ar},${ag},${ab},0.55)`);
      atmo.addColorStop(0.32, `rgba(${ar},${ag},${ab},0.22)`);
      atmo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = atmo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.48, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();

      // Dark terrestrial twilight sphere
      const body = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.36, R * 0.08, cx, cy, R * 1.12);
      body.addColorStop(0, `rgba(${Math.round(ar * 0.35 + 32)},${Math.round(ag * 0.35 + 42)},${Math.round(ab * 0.35 + 62)},1)`);
      body.addColorStop(0.45, "#0d1320");
      body.addColorStop(0.85, "#030508");
      body.addColorStop(1, "#000000");
      ctx.fillStyle = body;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

      // Slowly rotating night-side city light clusters
      for (const l of this.cityLights) {
        const lon = ((l.lon + this.time * 0.045) % 2.4) - 1.2;
        if (Math.abs(lon) > 0.95) continue;
        const x = cx + Math.sin(lon) * R * 0.92;
        const y = cy + l.lat * R * 0.85;
        const twinkle = 0.35 + 0.65 * Math.sin(this.time * 1.8 + l.phase);
        ctx.fillStyle = `rgba(${ar},${ag},${ab},${(twinkle * 0.55).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, l.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glowing polar aurora ribbons (north & south)
      for (const pole of [-1, 1]) {
        const py = cy + pole * R * 0.72;
        for (let b = 0; b < 3; b++) {
          ctx.strokeStyle = `rgba(${ar},${ag},${ab},${0.22 - b * 0.05})`;
          ctx.lineWidth = R * 0.055;
          ctx.beginPath();
          for (let i = 0; i <= 24; i++) {
            const t = i / 24;
            const ax = cx + (t - 0.5) * R * 1.1;
            const ay = py + Math.sin(t * Math.PI * 3 + this.time * 1.2 + b) * R * 0.055;
            if (i === 0) ctx.moveTo(ax, ay);
            else ctx.lineTo(ax, ay);
          }
          ctx.stroke();
        }
      }

      // Soft terminator shadow
      const term = ctx.createRadialGradient(cx + R * 0.45, cy + R * 0.3, R * 0.1, cx + R * 0.35, cy + R * 0.2, R * 1.2);
      term.addColorStop(0, "rgba(0,0,0,0.86)");
      term.addColorStop(0.65, "rgba(0,0,0,0.55)");
      term.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = term;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      ctx.restore();

      // Atmospheric crescent rim highlight
      ctx.strokeStyle = `rgba(${ar},${ag},${ab},0.85)`;
      ctx.lineWidth = 2.6;
      ctx.shadowColor = `rgba(${ar},${ag},${ab},0.9)`;
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.arc(cx, cy, R, Math.PI * 0.88, Math.PI * 1.66);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Orbiting moon
      const mAng = this.time * 0.26 + 0.3;
      const mx = cx + Math.cos(mAng) * R * 1.65;
      const my = cy + Math.sin(mAng) * R * 0.48 - R * 0.2;
      const mr = R * 0.13;
      const mg = ctx.createRadialGradient(mx - mr * 0.35, my - mr * 0.35, mr * 0.1, mx, my, mr);
      mg.addColorStop(0, "#f8fafc");
      mg.addColorStop(0.65, "#334155");
      mg.addColorStop(1, "#020617");
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }

    renderEclipse(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const cx = this.w * 0.26 + this.mouse.x * 12;
      const cy = this.h * 0.50 + this.mouse.y * 8;
      const R = Math.min(this.w, this.h) * (this.compact ? 0.155 : 0.145);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.time * 0.16 - 0.55);
      for (const dir of [-1, 1]) {
        const beamGrad = ctx.createLinearGradient(0, 0, 0, dir * R * 3.8);
        beamGrad.addColorStop(0, `rgba(${ar},${ag},${ab},0.34)`);
        beamGrad.addColorStop(0.35, `rgba(${ar},${ag},${ab},0.08)`);
        beamGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(-R * 0.09, 0);
        ctx.lineTo(-R * 0.45, dir * R * 3.8);
        ctx.lineTo(R * 0.45, dir * R * 3.8);
        ctx.lineTo(R * 0.09, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      const pulse = 1 + Math.sin(this.time * 1.3) * 0.05;
      const corona = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 2.75 * pulse);
      corona.addColorStop(0, "rgba(255,255,255,0.85)");
      corona.addColorStop(0.14, `rgba(${ar},${ag},${ab},0.48)`);
      corona.addColorStop(0.45, `rgba(${ar},${ag},${ab},0.12)`);
      corona.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 2.75 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + this.time * 0.07;
        const len = R * (1.65 + 0.45 * Math.sin(this.time * 1.7 + i * 2.1));
        ctx.save();
        ctx.rotate(a);
        const sg = ctx.createLinearGradient(R * 0.95, 0, len, 0);
        sg.addColorStop(0, "rgba(255,255,255,0.22)");
        sg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.moveTo(R * 0.92, -R * 0.14);
        ctx.lineTo(len, 0);
        ctx.lineTo(R * 0.92, R * 0.14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      for (const e of this.coronaEmbers) {
        const a = e.angle + this.time * e.speed;
        const dist = e.dist * R + Math.sin(this.time * 1.5 + e.phase) * 8;
        ctx.fillStyle = `rgba(${ar},${ag},${ab},${(0.28 + 0.4 * Math.sin(this.time * 2.2 + e.phase)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, e.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(255,255,255,0.88)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.005, 0, Math.PI * 2);
      ctx.stroke();

      const fx = Math.cos(-0.62) * R;
      const fy = Math.sin(-0.62) * R;
      drawFourPointStar(ctx, fx, fy, R * 0.34 * (0.85 + 0.3 * Math.sin(this.time * 2.6)), this.time * 0.12, "#ffffff", 0.96);
      ctx.restore();
    }

    renderNebula(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const cx = this.w * 0.27 + this.mouse.x * 13;
      const cy = this.h * 0.50 + this.mouse.y * 8;
      const baseR = Math.min(this.w, this.h) * (this.compact ? 0.18 : 0.165);

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const b of this.nebulaBlobs) {
        const a = b.angle + this.time * b.speed;
        const bx = cx + Math.cos(a) * baseR * b.dist;
        const by = cy + Math.sin(a) * baseR * b.dist * 0.72;
        const br = baseR * b.r * (0.92 + 0.12 * Math.sin(this.time * 0.8 + b.angle));
        const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        if (b.tint === 0) {
          g.addColorStop(0, `rgba(${ar},${ag},${ab},0.16)`);
          g.addColorStop(1, "rgba(0,0,0,0)");
        } else if (b.tint === 1) {
          g.addColorStop(0, "rgba(139,92,246,0.12)");
          g.addColorStop(1, "rgba(0,0,0,0)");
        } else {
          g.addColorStop(0, "rgba(56,189,248,0.09)");
          g.addColorStop(1, "rgba(0,0,0,0)");
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Expanding supernova shockwave shells
      for (let i = 0; i < 3; i++) {
        const ph = (this.time * 0.24 + i / 3) % 1;
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},${((1 - ph) * 0.28).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR * (0.25 + ph * 2.1), 0, Math.PI * 2);
        ctx.stroke();
      }

      // Pulsing newborn neutron star
      const p = 0.85 + 0.25 * Math.sin(this.time * 3.1);
      const starGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, baseR * 0.72 * p);
      starGlow.addColorStop(0, "rgba(255,255,255,1)");
      starGlow.addColorStop(0.2, `rgba(${ar},${ag},${ab},0.72)`);
      starGlow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = starGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 0.72 * p, 0, Math.PI * 2);
      ctx.fill();

      drawFourPointStar(ctx, cx, cy, baseR * 0.48 * p, this.time * 0.14, "#ffffff", 0.96);
    }

    renderIcePlanet(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const cx = this.w * 0.27 + this.mouse.x * 10;
      const cy = this.h * 0.51 + this.mouse.y * 7;
      const r = Math.min(this.w, this.h) * (this.compact ? 0.30 : 0.26);

      // Atmospheric frost halo
      const halo = ctx.createRadialGradient(cx, cy, r * 0.85, cx, cy, r * 1.9);
      halo.addColorStop(0, `rgba(${ar},${ag},${ab},0.22)`);
      halo.addColorStop(0.55, `rgba(180,220,255,0.06)`);
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Ringless ice globe
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();

      const body = ctx.createRadialGradient(cx - r * 0.36, cy - r * 0.38, r * 0.08, cx, cy, r * 1.15);
      body.addColorStop(0, "#eef6ff");
      body.addColorStop(0.32, "#9cb2c9");
      body.addColorStop(0.68, "#1e2736");
      body.addColorStop(1, "#04060a");
      ctx.fillStyle = body;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

      // Slowly drifting glacial bands & craters
      const shift = (this.time * 0.05) % 1;
      for (let i = 0; i < 9; i++) {
        const bx = cx - r * 1.2 + (((i * 0.29 + shift) % 1) * r * 2.4);
        const by = cy + Math.sin(i * 2.1) * r * 0.62;
        const cr = r * (0.07 + (i % 3) * 0.045);
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(bx, by, cr, cr * 0.72, 0.3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Specular crescent rim
      ctx.strokeStyle = `rgba(${ar},${ag},${ab},0.55)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI * 0.85, Math.PI * 1.65);
      ctx.stroke();

      // Orbiting ice shards
      for (const s of this.iceShards) {
        const a = s.angle + this.time * s.speed;
        const sx = cx + Math.cos(a) * r * s.dist;
        const sy = cy + Math.sin(a) * r * s.dist * 0.42;
        const alpha = 0.35 + 0.5 * (Math.sin(a) * 0.5 + 0.5);
        drawFourPointStar(ctx, sx, sy, s.size * 1.6, a, "#ffffff", alpha);
      }
    }

    renderBinaryStars(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const cx = this.w * 0.27 + this.mouse.x * 12;
      const cy = this.h * 0.50 + this.mouse.y * 8;
      const orbit = Math.min(this.w, this.h) * (this.compact ? 0.19 : 0.15);
      const ang = this.time * 0.52;

      const x1 = cx + Math.cos(ang) * orbit;
      const y1 = cy + Math.sin(ang) * orbit * 0.45;
      const x2 = cx - Math.cos(ang) * orbit;
      const y2 = cy - Math.sin(ang) * orbit * 0.45;

      // Gravitational glow field
      const field = ctx.createRadialGradient(cx, cy, orbit * 0.2, cx, cy, orbit * 2.5);
      field.addColorStop(0, `rgba(${ar},${ag},${ab},0.16)`);
      field.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = field;
      ctx.beginPath();
      ctx.arc(cx, cy, orbit * 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Luminous tidal plasma bridge between twin stars
      const bridge = ctx.createLinearGradient(x1, y1, x2, y2);
      bridge.addColorStop(0, "rgba(255,255,255,0.85)");
      bridge.addColorStop(0.5, `rgba(${ar},${ag},${ab},0.28)`);
      bridge.addColorStop(1, "rgba(255,255,255,0.85)");
      ctx.strokeStyle = bridge;
      ctx.lineWidth = this.compact ? 4 : 7;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx + Math.sin(this.time * 1.6) * 28, cy + Math.cos(this.time * 1.3) * 28, x2, y2);
      ctx.stroke();

      // Orbit ring trace
      ctx.strokeStyle = `rgba(${ar},${ag},${ab},0.14)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(cx, cy, orbit, orbit * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Draw twin stars
      const drawStar = (sx, sy, sr, tint) => {
        const g = ctx.createRadialGradient(sx, sy, sr * 0.1, sx, sy, sr * 3.1);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.28, tint);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, sr * 3.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      };
      const baseR = this.compact ? 14 : 21;
      drawStar(x1, y1, baseR * 1.08, `rgba(${ar},${ag},${ab},0.75)`);
      drawStar(x2, y2, baseR * 0.82, "rgba(200,225,255,0.75)");
    }

    renderWormhole(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const cx = this.w * 0.27 + this.mouse.x * 16;
      const cy = this.h * 0.50 + this.mouse.y * 12;
      const maxR = Math.min(this.w, this.h) * (this.compact ? 0.52 : 0.48);

      const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, maxR);
      core.addColorStop(0, "#000000");
      core.addColorStop(0.18, `rgba(${ar},${ag},${ab},0.28)`);
      core.addColorStop(0.55, `rgba(${ar},${ag},${ab},0.06)`);
      core.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, this.w, this.h);

      const ringCount = this.compact ? 14 : 22;
      for (let i = 0; i < ringCount; i++) {
        const t = ((i / ringCount) + this.time * 0.28) % 1;
        const rr = Math.pow(t, 2.2) * maxR;
        const alpha = Math.sin(t * Math.PI) * 0.52;
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},${alpha.toFixed(3)})`;
        ctx.lineWidth = 0.8 + t * 2.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rr * 1.06, rr * 0.82, this.time * 0.14 + i * 0.18, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Radial warp streaks
      for (let i = 0; i < (this.compact ? 24 : 44); i++) {
        const ang = (i / (this.compact ? 24 : 44)) * Math.PI * 2 + this.time * 0.08;
        const t = ((i * 0.17) + this.time * 0.65) % 1;
        const r0 = Math.pow(t, 1.9) * maxR * 0.85;
        const r1 = r0 + 14 + t * 34;
        ctx.strokeStyle = `rgba(255,255,255,${((1 - Math.abs(t - 0.5) * 2) * 0.45).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0 * 0.82);
        ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 0.82);
        ctx.stroke();
      }
    }

    renderRoninScene(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const mx = this.w * 0.27 + this.mouse.x * 8;
      const my = this.h * 0.36 + this.mouse.y * 5;
      const mr = Math.min(this.w, this.h) * (this.compact ? 0.24 : 0.22);

      // Luminous monochrome moon behind Torii gate
      const moonHalo = ctx.createRadialGradient(mx, my, mr * 0.7, mx, my, mr * 2.1);
      moonHalo.addColorStop(0, `rgba(${ar},${ag},${ab},0.28)`);
      moonHalo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = moonHalo;
      ctx.beginPath();
      ctx.arc(mx, my, mr * 2.1, 0, Math.PI * 2);
      ctx.fill();

      const moon = ctx.createRadialGradient(mx - mr * 0.25, my - mr * 0.25, 4, mx, my, mr);
      moon.addColorStop(0, "#ffffff");
      moon.addColorStop(0.75, "#cfd6e3");
      moon.addColorStop(1, "#7c879b");
      ctx.fillStyle = moon;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();

      // Torii Gate silhouette centered in front of moon
      const groundY = this.h * 0.82;
      const gx = this.w * 0.27 + this.mouse.x * 12;
      const gw = Math.min(this.w * 0.28, 320);
      const gh = this.h * 0.44;
      const topY = groundY - gh;

      ctx.fillStyle = "#04060a";
      // Pillars
      ctx.fillRect(gx - gw * 0.31, topY + gh * 0.14, gw * 0.075, gh * 0.86);
      ctx.fillRect(gx + gw * 0.235, topY + gh * 0.14, gw * 0.075, gh * 0.86);
      // Lower crossbeam (nuki)
      ctx.fillRect(gx - gw * 0.44, topY + gh * 0.24, gw * 0.88, gh * 0.06);
      // Curved upper lintel (kasagi)
      ctx.beginPath();
      ctx.moveTo(gx - gw * 0.56, topY + gh * 0.02);
      ctx.quadraticCurveTo(gx, topY + gh * 0.12, gx + gw * 0.56, topY + gh * 0.02);
      ctx.lineTo(gx + gw * 0.52, topY + gh * 0.13);
      ctx.quadraticCurveTo(gx, topY + gh * 0.19, gx - gw * 0.52, topY + gh * 0.13);
      ctx.closePath();
      ctx.fill();
      // Center tablet
      ctx.fillRect(gx - gw * 0.045, topY + gh * 0.14, gw * 0.09, gh * 0.14);

      // Subtle planted katana silhouette on right of gate
      ctx.save();
      ctx.translate(gx + gw * 0.48, groundY - 4);
      ctx.rotate(-0.18);
      ctx.fillRect(-1.5, -gh * 0.38, 3, gh * 0.38);
      ctx.fillRect(-9, -gh * 0.29, 18, 3.5);
      ctx.restore();

      // Low horizon ground & drifting mist
      const mist = ctx.createLinearGradient(0, groundY - 40, 0, this.h);
      mist.addColorStop(0, "rgba(0,0,0,0)");
      mist.addColorStop(0.5, `rgba(${ar},${ag},${ab},0.10)`);
      mist.addColorStop(1, "#04060a");
      ctx.fillStyle = mist;
      ctx.fillRect(0, groundY - 40, this.w, this.h - groundY + 40);

      // Drifting 60fps sakura / ash petals
      for (const p of this.petals) {
        if (!this.paused) {
          p.x = (p.x + p.vx * 0.008 + Math.sin(this.time * 1.4 + p.phase) * 0.0008 + 1) % 1;
          p.y = (p.y + p.vy * 0.008) % 1;
          p.rot += p.vrot * 0.016;
        }
        const px = p.x * this.w * 0.72;
        const py = p.y * this.h;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rot);
        ctx.fillStyle = `rgba(${ar},${ag},${ab},0.65)`;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r, p.r * 0.46, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    renderCyberCity(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      // Soft atmospheric city glow
      const glow = ctx.createLinearGradient(0, this.h * 0.35, 0, this.h);
      glow.addColorStop(0, "rgba(0,0,0,0)");
      glow.addColorStop(0.75, `rgba(${ar},${ag},${ab},0.12)`);
      glow.addColorStop(1, `rgba(${ar},${ag},${ab},0.22)`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, this.w * 0.75, this.h);

      // Parallax skyscrapers on left
      for (const b of this.skyline) {
        const bx = b.x * this.w - this.mouse.x * (8 + (b.seed % 14));
        const bw = b.w * this.w;
        const bh = b.h * this.h;
        const by = this.h - bh;
        ctx.fillStyle = "#080b12";
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},0.12)`;
        ctx.strokeRect(bx, by, bw, bh);

        // Glowing sparse window grid
        const cols = Math.max(2, Math.floor(bw / 10));
        const rows = Math.max(4, Math.floor(bh / 14));
        for (let r = 1; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const hash = Math.sin(b.seed + r * 12.9 + c * 78.2) * 43758.5;
            if ((hash - Math.floor(hash)) > 0.72) {
              const flicker = 0.25 + 0.35 * Math.sin(this.time * 1.1 + r + c + b.seed);
              ctx.fillStyle = `rgba(${ar},${ag},${ab},${flicker.toFixed(3)})`;
              ctx.fillRect(bx + 4 + c * 9, by + r * 12, 4, 6);
            }
          }
        }
      }

      // Slanted cyber rain
      ctx.strokeStyle = `rgba(${ar},${ag},${ab},0.24)`;
      ctx.lineWidth = 1;
      for (const d of this.rainDrops) {
        if (!this.paused) {
          d.y = (d.y + d.speed * 0.018) % 1;
          d.x = (d.x - d.speed * 0.002 + 1) % 1;
        }
        const rx = d.x * this.w * 0.78;
        const ry = d.y * this.h;
        ctx.globalAlpha = d.a;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - d.len * 0.16, ry + d.len);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    renderAuroraScene(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      // Undulating silk aurora curtains
      for (let band = 0; band < 3; band++) {
        ctx.save();
        ctx.beginPath();
        const baseY = this.h * (0.28 + band * 0.09);
        ctx.moveTo(0, baseY);
        for (let x = 0; x <= this.w; x += 24) {
          const wave = Math.sin(x * 0.0045 + this.time * (0.45 + band * 0.15) + band * 2.1) * (36 + band * 14);
          const wave2 = Math.cos(x * 0.009 - this.time * 0.35 + band) * 16;
          ctx.lineTo(x, baseY + wave + wave2);
        }
        ctx.lineTo(this.w, baseY + 180);
        ctx.lineTo(0, baseY + 180);
        ctx.closePath();

        const g = ctx.createLinearGradient(0, baseY - 40, 0, baseY + 170);
        const col = band === 1 ? "110,231,183" : `${ar},${ag},${ab}`;
        g.addColorStop(0, `rgba(${col},0)`);
        g.addColorStop(0.28, `rgba(${col},${(0.20 - band * 0.04).toFixed(3)})`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fill();
        ctx.restore();
      }

      // Obsidian mountain ridge silhouette
      const drawRidge = (pts, color) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, this.h);
        for (const [px, py] of pts) {
          ctx.lineTo(px * this.w - this.mouse.x * 10, py * this.h);
        }
        ctx.lineTo(this.w, this.h);
        ctx.closePath();
        ctx.fill();
      };
      drawRidge([[0, 0.78], [0.12, 0.62], [0.24, 0.72], [0.38, 0.56], [0.54, 0.74], [0.72, 0.66], [0.88, 0.77], [1, 0.71]], "#0c111b");
      drawRidge([[0, 0.86], [0.16, 0.73], [0.31, 0.82], [0.46, 0.69], [0.64, 0.84], [0.84, 0.75], [1, 0.86]], "#04060a");
    }

    renderCyberGrid(ctx) {
      const [ar, ag, ab] = this.accentRgb;
      const horizonY = this.h * 0.62;
      const glow = ctx.createRadialGradient(this.w * 0.32, horizonY, 10, this.w * 0.32, horizonY, this.w * 0.48);
      glow.addColorStop(0, `rgba(${ar},${ag},${ab},0.16)`);
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, this.w, this.h);

      for (let i = 0; i < 3; i++) {
        const phase = (this.time * 0.22 + i / 3) % 1;
        const rr = phase * Math.min(this.w, this.h) * 0.46;
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},${((1 - phase) * 0.16).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(this.w * 0.27, this.h * 0.48, rr, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.strokeStyle = `rgba(${ar},${ag},${ab},0.11)`;
      ctx.lineWidth = 1;
      const vanishX = this.w * 0.36 + this.mouse.x * 26;
      for (let i = -10; i <= 10; i++) {
        ctx.beginPath();
        ctx.moveTo(vanishX + i * 24, horizonY);
        ctx.lineTo(vanishX + i * 160, this.h + 20);
        ctx.stroke();
      }
      const speed = (this.time * 0.55) % 1;
      for (let r = 0; r < 12; r++) {
        const t = (r + speed) / 12;
        const y = horizonY + Math.pow(t, 2.2) * (this.h - horizonY + 10);
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},${(t * 0.18).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(this.w, y);
        ctx.stroke();
      }
    }

    renderSkyBehind(ctx) {
      const [ar, ag, ab] = this.accentRgb;

      // Twinkling stars (pinpoint + 4-point diamond stars) BEHIND character
      for (const s of this.stars) {
        const alpha = s.a * (0.48 + 0.52 * Math.sin(this.time * s.speed + s.phase));
        const px = (s.x - this.mouse.x * 16 * s.depth + this.w) % this.w;
        const py = (s.y - this.mouse.y * 10 * s.depth + this.h) % this.h;
        if (s.diamond) {
          drawFourPointStar(ctx, px, py, s.r, s.phase + this.time * 0.08, "#ffffff", alpha);
        } else {
          ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Shooting stars BEHIND character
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
        if (p.diamond) {
          drawFourPointStar(ctx, p.x, p.y, p.r * p.life, p.rot, accentColor, p.life * 0.92);
        } else {
          ctx.fillStyle = `rgba(${ar},${ag},${ab},${(p.life * 0.85).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    loop() {
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      if (!this.paused) this.time += dt;

      this.mouse.x += (this.mouseTarget.x - this.mouse.x) * 0.08;
      this.mouse.y += (this.mouseTarget.y - this.mouse.y) * 0.08;

      this.updateBlink(now);

      const ctx = this.skyCtx;
      ctx.clearRect(0, 0, this.w, this.h);

      // Layer 1: Stars + Shooting Stars + Halo (BEHIND character!)
      this.renderSkyBehind(ctx);
      if (this.activeCharKey) {
        this.renderCharacterHalo(ctx);
        // Layer 2: Alpha-masked WebGL2 character (hair-only sway, rock-solid body!)
        this.renderCharacterGL();
      } else if (this.theme === "cosmos-blackhole") {
        this.renderBlackHole(ctx);
      } else if (this.theme === "cosmos-quasar") {
        this.renderQuasar(ctx);
      } else if (this.theme === "cosmos-saturn") {
        this.renderSaturn(ctx);
      } else if (this.theme === "cosmos-exoplanet") {
        this.renderExoplanet(ctx);
      } else if (this.theme === "cosmos-iceplanet") {
        this.renderIcePlanet(ctx);
      } else if (this.theme === "cosmos-eclipse") {
        this.renderEclipse(ctx);
      } else if (this.theme === "cosmos-nebula") {
        this.renderNebula(ctx);
      } else if (this.theme === "cosmos-binary") {
        this.renderBinaryStars(ctx);
      } else if (this.theme === "cosmos-wormhole") {
        this.renderWormhole(ctx);
      } else if (this.theme === "scene-ronin") {
        this.renderRoninScene(ctx);
      } else if (this.theme === "scene-cybercity") {
        this.renderCyberCity(ctx);
      } else if (this.theme === "scene-aurora") {
        this.renderAuroraScene(ctx);
      } else if (this.theme === "cyber-minimal") {
        this.renderCyberGrid(ctx);
      }

      // Layer 3: Cursor sparkles ON TOP
      if (this.fxCtx) {
        this.fxCtx.clearRect(0, 0, this.w, this.h);
        this.renderSparklesOnTop(this.fxCtx);
      } else {
        this.renderSparklesOnTop(ctx);
      }

      this._raf = requestAnimationFrame(() => this.loop());
    }
  }

  window.StryxLiveStage = LiveStage;
})();
