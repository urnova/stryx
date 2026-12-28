(function () {
  const send = window.STRYX_BRAND.send;
  document.getElementById("heroWordmark").innerHTML = window.STRYX_BRAND.wordmarkSvg;

  let settings = {};
  let version = "0.1.0";
  let updateState = { status: "idle" };

  const heroImg = document.getElementById("heroImg");
  const heroVersion = document.getElementById("heroVersion");
  const previewBtnText = document.getElementById("previewBtnText");
  const updaterStatus = document.getElementById("updaterStatus");
  const progressWrap = document.getElementById("progressWrap");
  const progressBar = document.getElementById("progressBar");
  const releaseNotes = document.getElementById("releaseNotes");
  const checkBtn = document.getElementById("checkBtn");
  const downloadBtn = document.getElementById("downloadBtn");
  const installBtn = document.getElementById("installBtn");
  const betaToggle = document.getElementById("betaToggle");

  function syncThemeArt() {
    const lang = settings.language || "fr";
    const themeId = settings.theme || "anime-selene";
    const th = window.STRYX_BRAND.themes.find((x) => x.id === themeId) || window.STRYX_BRAND.themes[0];
    const copy = th[lang] || th.fr;
    previewBtnText.textContent = copy.previewBtn;
    if (th.isCharacter && th.img) {
      heroImg.src = th.img;
      heroImg.style.display = "block";
    } else if (th.id === "custom") {
      heroImg.src = `/assets/custom-wallpaper?v=${Date.now()}`;
      heroImg.style.display = "block";
    } else {
      heroImg.style.display = "none";
    }
  }

  function syncUpdater() {
    const s = updateState || { status: "idle" };
    const lang = settings.language || "fr";
    progressWrap.classList.add("hidden");
    releaseNotes.classList.add("hidden");
    downloadBtn.style.display = "none";
    installBtn.classList.add("hidden");

    if (s.status === "checking") {
      updaterStatus.textContent = window.t("checking", lang);
    } else if (s.status === "up_to_date") {
      updaterStatus.textContent = window.t("upToDate", lang);
    } else if (s.status === "available") {
      const chTag = s.is_prerelease ? " [BÊTA]" : " [Stable]";
      updaterStatus.textContent = `${window.t("updateAvailable", lang)}${chTag} : v${s.version}`;
      if (s.notes) {
        releaseNotes.textContent = s.notes;
        releaseNotes.classList.remove("hidden");
      }
      downloadBtn.style.display = "inline-flex";
      downloadBtn.textContent = lang === "en" ? `Download v${s.version}` : `Télécharger v${s.version}`;
    } else if (s.status === "downloading") {
      const pct = Math.max(0, Math.min(100, s.progress || 0));
      updaterStatus.textContent = `${window.t("downloading", lang)} ${pct}%`;
      progressWrap.classList.remove("hidden");
      progressBar.style.width = `${pct}%`;
    } else if (s.status === "ready") {
      updaterStatus.textContent = lang === "en" ? `v${s.version} ready to install.` : `v${s.version} prête à être installée.`;
      installBtn.classList.remove("hidden");
    } else if (s.status === "error") {
      updaterStatus.textContent = s.message || "Erreur lors de la vérification.";
    } else {
      updaterStatus.textContent = lang === "en"
        ? "Ready to check GitHub Releases (urnova/stryx)."
        : "Prêt à vérifier sur GitHub Releases (urnova/stryx).";
    }
  }

  function syncUi() {
    const lang = settings.language || "fr";
    window.__STRYX_LANG = lang;
    window.STRYX_BRAND.applyAccent(settings.accent_color || "#ffffff");
    heroVersion.textContent = version;
    document.getElementById("pageTitle").textContent = window.t("updates", lang);
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = window.t(el.dataset.i18n, lang);
    });
    document.querySelectorAll(".toggle[data-key]").forEach((btn) => {
      const val = !!settings[btn.dataset.key];
      btn.setAttribute("aria-checked", String(val));
      btn.classList.toggle("on", val);
    });
    if (betaToggle) {
      const isBeta = settings.update_channel === "beta";
      betaToggle.setAttribute("aria-checked", String(isBeta));
      betaToggle.classList.toggle("on", isBeta);
    }
    syncThemeArt();
    syncUpdater();
  }

  window.__stryxApplyState = function (data) {
    if (!data) return;
    if (data.settings) settings = data.settings;
    if (data.version) version = data.version;
    if (data.updater) updateState = data.updater;
    syncUi();
  };

  window.__stryxUpdaterEvent = function (ev) {
    updateState = ev;
    syncUpdater();
  };

  document.getElementById("homeBtn").addEventListener("click", () => send("navigate", { input: "stryx://newtab" }));
  document.querySelectorAll(".subtab[data-nav]").forEach((b) => {
    b.addEventListener("click", () => send("navigate", { input: b.dataset.nav }));
  });
  function blinkHeroBanner() {
    const themeId = settings.theme || "anime-selene";
    const th = window.STRYX_BRAND.themes.find((x) => x.id === themeId) || window.STRYX_BRAND.themes[0];
    if (th && th.closedImg) {
      // Smooth double-blink right inside the banner — never redirects to home!
      const openSrc = th.img;
      const closedSrc = th.closedImg;
      heroImg.src = closedSrc;
      setTimeout(() => { heroImg.src = openSrc; }, 165);
      setTimeout(() => { heroImg.src = closedSrc; }, 340);
      setTimeout(() => { heroImg.src = openSrc; }, 510);
    } else {
      heroImg.style.transition = "filter 0.25s ease, transform 0.35s ease";
      heroImg.style.filter = "brightness(1.38)";
      heroImg.style.transform = "scale(1.035)";
      setTimeout(() => {
        heroImg.style.filter = "";
        heroImg.style.transform = "";
      }, 360);
    }
  }

  document.getElementById("previewBtn").addEventListener("click", blinkHeroBanner);
  checkBtn.addEventListener("click", () => send("check_updates"));
  if (betaToggle) {
    betaToggle.addEventListener("click", () => {
      const next = settings.update_channel === "beta" ? "stable" : "beta";
      settings.update_channel = next;
      betaToggle.setAttribute("aria-checked", String(next === "beta"));
      betaToggle.classList.toggle("on", next === "beta");
      send("update_settings", { patch: { update_channel: next } });
    });
  }
  downloadBtn.addEventListener("click", () => send("download_update"));
  installBtn.addEventListener("click", () => send("install_update"));
  document.getElementById("manageBtn").addEventListener("click", () => send("open_install_folder"));

  document.querySelectorAll(".toggle[data-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.key;
      const next = !settings[key];
      settings[key] = next;
      btn.setAttribute("aria-checked", String(next));
      btn.classList.toggle("on", next);
      send("update_settings", { patch: { [key]: next } });
    });
  });

  send("internal_ready", { page: "updates" });
})();
