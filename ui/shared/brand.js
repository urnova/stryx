window.STRYX_BRAND = {
  markSvg: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <path d="M11 11L56 11L50.6 21.5L23.4 21.5L20.6 28.5L5.2 28.5Z" fill="currentColor"/>
    <path d="M26 26.5L41.5 26.5L38 37.5L22.5 37.5Z" fill="currentColor"/>
    <path d="M53 53L8 53L13.4 42.5L40.6 42.5L43.4 35.5L58.8 35.5Z" fill="currentColor"/>
  </svg>`,
  wordmarkSvg: `<svg viewBox="0 0 380 56" fill="none" role="img" aria-label="STRYX">
    <path d="M12 6H64L59 16H19C15.5 16 14 17.6 14 19.8C14 22 15.6 23.2 19.5 23.2H47C56.5 23.2 62 28.4 62 36.8C62 45.2 55.6 50 45.2 50H2L7 40H44.5C48.8 40 50.8 38.6 50.8 36.4C50.8 34.1 48.8 32.8 44.5 32.8H18.5C8.5 32.8 3 27.6 3 19.6C3 11.4 8.5 6 12 6Z" fill="currentColor"/>
    <path d="M74 6H140L135 16H112.5V50H100.5V16H69L74 6Z" fill="currentColor"/>
    <path d="M150 6H197C207.8 6 214.5 12 214.5 21.2C214.5 28.4 210 33.4 202.8 35.4L215.5 50H200.5L189.2 36.2H162V50H150V6ZM162 15.8V26.8H194.2C199.4 26.8 202.4 24.7 202.4 21.2C202.4 17.8 199.4 15.8 194.2 15.8H162Z" fill="currentColor"/>
    <path d="M222 6H236L255.5 27.8L275 6H289L261.5 35.8V50H249.5V35.8L222 6Z" fill="currentColor"/>
    <path d="M298 6H313.5L331.5 22.8L349.5 6H365L340 28L366.5 50H350.5L331.5 33.2L312.5 50H296.5L323 28L298 6Z" fill="currentColor"/>
  </svg>`,

  accentPresets: [
    { hex: "#ffffff", name: "Starlight" },
    { hex: "#7aa2ff", name: "Pulsar" },
    { hex: "#a78bfa", name: "Nebula" },
    { hex: "#6ee7b7", name: "Aurora" },
    { hex: "#f472b6", name: "Nova" },
    { hex: "#fbbf24", name: "Solar" }
  ],

  themes: [
    {
      id: "anime-selene",
      folder: "anime-selene",
      group: "character",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Sélène — Anime Céleste", desc: "Profil 3/4 argenté, cheveux externes animés au vent (WebGL2) et clignement des yeux", previewBtn: "La voir cligner des yeux" },
      en: { name: "Sélène — Celestial Anime", desc: "3/4 silver side glance, outer hair wind sway and eye blinking", previewBtn: "Watch her blink" },
      img: "/assets/themes/anime-selene/open.jpg"
    },
    {
      id: "anime-vespera",
      folder: "anime-vespera",
      group: "character",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Vespera — Cyber Sombre", desc: "Style cyber-noir monochrome, cheveux animés et regard clignant", previewBtn: "La voir cligner des yeux" },
      en: { name: "Vespera — Cyber Noir", desc: "Monochrome cyber-noir portrait, hair sway & eye blink", previewBtn: "Watch her blink" },
      img: "/assets/themes/anime-vespera/open.jpg"
    },
    {
      id: "anime-nyx",
      folder: "anime-nyx",
      group: "character",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Nyx — Éclipse Gothique", desc: "Épingle croissant de lune, chevelure ondoyante et ciel étoilé derrière", previewBtn: "La voir cligner des yeux" },
      en: { name: "Nyx — Gothic Eclipse", desc: "Crescent hairpin, windswept waves & starry sky behind", previewBtn: "Watch her blink" },
      img: "/assets/themes/anime-nyx/open.jpg"
    },
    {
      id: "anime-kira",
      folder: "anime-kira",
      group: "character",
      isCharacter: true,
      hasBlink: false,
      fr: { name: "Kira — Samouraï Astral", desc: "Queue de cheval argentée animée, haori sombre brodé et fond pur", previewBtn: "Aperçu de l'animation" },
      en: { name: "Kira — Astral Samurai", desc: "Silver high ponytail sway, dark embroidered haori & pure black backdrop", previewBtn: "Preview animation" },
      img: "/assets/themes/anime-kira/open.jpg"
    },
    {
      id: "anime-lyra",
      folder: "anime-lyra",
      group: "character",
      isCharacter: true,
      hasBlink: false,
      fr: { name: "Lyra — Néon Valkyrie", desc: "Coupe futuriste argent & sombre, oreillette tech et manteau ajusté", previewBtn: "Aperçu de l'animation" },
      en: { name: "Lyra — Neon Valkyrie", desc: "Sleek layered hair, futuristic earpiece & nocturnal tailored coat", previewBtn: "Preview animation" },
      img: "/assets/themes/anime-lyra/open.jpg"
    },
    {
      id: "cosmos-blackhole",
      folder: "cosmos-blackhole",
      group: "cosmos",
      fr: { name: "Gargantua (60fps)", desc: "Disque d'accrétion procédural, 420 particules Kepler et lentille gravitationnelle", previewBtn: "Étoiles filantes" },
      en: { name: "Gargantua (60fps)", desc: "Procedural accretion disk, 420 Keplerian particles & lensing halo", previewBtn: "Shooting stars" },
      img: ""
    },
    {
      id: "cosmos-quasar",
      folder: "cosmos-quasar",
      group: "cosmos",
      fr: { name: "Quasar Relativiste (60fps)", desc: "Vortex plasma incandescent, jets polaires jumeaux et ondes de choc", previewBtn: "Étoiles filantes" },
      en: { name: "Relativistic Quasar (60fps)", desc: "Blazing plasma vortex, twin polar jets & expanding shockwaves", previewBtn: "Shooting stars" },
      img: ""
    },
    {
      id: "cosmos-saturn",
      folder: "cosmos-saturn",
      group: "cosmos",
      fr: { name: "Géante aux Anneaux (60fps)", desc: "Planète 3D animée, anneaux translucides en rotation et lunes en orbite", previewBtn: "Étoiles filantes" },
      en: { name: "Ringed Giant (60fps)", desc: "Animated 3D gas giant, rotating translucent rings & orbiting moons", previewBtn: "Shooting stars" },
      img: ""
    },
    {
      id: "cosmos-exoplanet",
      folder: "cosmos-exoplanet",
      group: "cosmos",
      fr: { name: "Exoplanète Nocturne (60fps)", desc: "Planète sans anneaux avec aurores polaires mouvantes et lumières nocturnes", previewBtn: "Étoiles filantes" },
      en: { name: "Night Exoplanet (60fps)", desc: "Ringless exoplanet with shifting polar auroras & glowing limb", previewBtn: "Shooting stars" },
      img: ""
    },
    {
      id: "cosmos-iceplanet",
      folder: "cosmos-iceplanet",
      group: "cosmos",
      fr: { name: "Planète Glacée (60fps)", desc: "Monde glaciaire sans anneaux, reflets givrés, cratères et débris orbitaux", previewBtn: "Étoiles filantes" },
      en: { name: "Ice World (60fps)", desc: "Ringless frosted moon, crisp specular rim, craters & ice shards", previewBtn: "Shooting stars" },
      img: ""
    },
    {
      id: "cosmos-eclipse",
      folder: "cosmos-eclipse",
      group: "cosmos",
      fr: { name: "Éclipse & Pulsar (60fps)", desc: "Faisceaux pulsar rotatifs, couronne solaire vivante et éclat diamant", previewBtn: "Étoiles filantes" },
      en: { name: "Eclipse & Pulsar (60fps)", desc: "Rotating pulsar beams, living solar corona & diamond-ring flare", previewBtn: "Shooting stars" },
      img: ""
    },
    {
      id: "cosmos-nebula",
      folder: "cosmos-nebula",
      group: "cosmos",
      fr: { name: "Nébuleuse & Supernova (60fps)", desc: "Nuages cosmiques lumineux, étoile à neutrons pulsante et ondes de choc", previewBtn: "Étoiles filantes" },
      en: { name: "Nebula & Supernova (60fps)", desc: "Drifting cosmic gas clouds, pulsing neutron star & shockwave shells", previewBtn: "Shooting stars" },
      img: ""
    },
    {
      id: "cosmos-binary",
      folder: "cosmos-binary",
      group: "cosmos",
      fr: { name: "Étoiles Binaires (60fps)", desc: "Deux étoiles en orbite rapprochée, pont de plasma et halo gravitationnel", previewBtn: "Étoiles filantes" },
      en: { name: "Binary Stars (60fps)", desc: "Orbiting twin stars, luminous plasma bridge & gravitational shimmer", previewBtn: "Shooting stars" },
      img: ""
    },
    {
      id: "cosmos-wormhole",
      folder: "cosmos-wormhole",
      group: "cosmos",
      fr: { name: "Trou de Ver Warp (60fps)", desc: "Tunnel spatial 3D en profondeur, anneaux relativistes et étoiles filantes", previewBtn: "Étoiles filantes" },
      en: { name: "Warp Wormhole (60fps)", desc: "3D relativistic tunnel, concentric warp rings & starlight streaks", previewBtn: "Shooting stars" },
      img: ""
    },
    {
      id: "scene-ronin",
      folder: "scene-ronin",
      group: "scenic",
      fr: { name: "Sanctuaire Ronin (60fps)", desc: "Portail Torii monochrome, pleine lune, silhouette katana et pétales dérivants", previewBtn: "Étoiles filantes" },
      en: { name: "Ronin Sanctuary (60fps)", desc: "Monochrome Torii gate, bright moon, katana silhouette & drifting petals", previewBtn: "Shooting stars" },
      img: ""
    },
    {
      id: "scene-cybercity",
      folder: "scene-cybercity",
      group: "scenic",
      fr: { name: "Néo-Tokyo Rain (60fps)", desc: "Gratte-ciel en parallaxe sombre, fenêtres allumées et pluie cyber oblique", previewBtn: "Étoiles filantes" },
      en: { name: "Neo-Tokyo Rain (60fps)", desc: "Dark parallax skyline, glowing window grid & slanted cyber rain", previewBtn: "Shooting stars" },
      img: ""
    },
    {
      id: "scene-aurora",
      folder: "scene-aurora",
      group: "scenic",
      fr: { name: "Aurores & Sommets (60fps)", desc: "Montagnes d'obsidienne, rideaux d'aurores boréales soyeux et ciel étoilé", previewBtn: "Étoiles filantes" },
      en: { name: "Aurora Peaks (60fps)", desc: "Obsidian ridges, flowing silk aurora curtains & deep starfield", previewBtn: "Shooting stars" },
      img: ""
    },
    {
      id: "cyber-minimal",
      folder: "cyber-minimal",
      group: "scenic",
      fr: { name: "Cyber Minimal Pro", desc: "Obsidienne pure, grille en perspective animée et impulsions radar", previewBtn: "Impulsion grille" },
      en: { name: "Cyber Minimal Pro", desc: "Pure obsidian, animated perspective grid & radar pulses", previewBtn: "Pulse grid" },
      img: ""
    },
    {
      id: "custom",
      group: "pro",
      fr: { name: "Fond personnalisé", desc: "Image, vidéo en boucle ou animation WebGL2 (avec clignement optionnel)", previewBtn: "Changer le média" },
      en: { name: "Custom Media", desc: "Image, looping video or WebGL2 animation (optional blink frame)", previewBtn: "Choose media" },
      img: "/assets/custom-wallpaper"
    }
  ],

  applyAccent(hex) {
    if (!hex || typeof hex !== "string") hex = "#ffffff";
    const clean = hex.replace("#", "");
    let r = 255, g = 255, b = 255;
    if (clean.length === 6) {
      r = parseInt(clean.slice(0, 2), 16) || 255;
      g = parseInt(clean.slice(2, 4), 16) || 255;
      b = parseInt(clean.slice(4, 6), 16) || 255;
    }
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    document.documentElement.style.setProperty("--accent", hex);
    document.documentElement.style.setProperty("--accent-rgb", `${r}, ${g}, ${b}`);
    document.documentElement.style.setProperty("--accent-ink", lum > 0.58 ? "#07090d" : "#f8fafc");
  },

  send(type, payload = {}) {
    if (window.ipc && typeof window.ipc.postMessage === "function") {
      window.ipc.postMessage(JSON.stringify({ type, ...payload }));
    }
  }
};

window.STRYX_I18N = {
  fr: {
    newTab: "Nouvel onglet",
    privateTab: "Onglet privé",
    searchPlaceholder: "Rechercher ou saisir une adresse",
    add: "Ajouter",
    customize: "Personnaliser",
    settings: "Paramètres",
    updates: "Mises à jour",
    home: "Page d'accueil",
    tabGeneral: "Général",
    tabThemes: "Thèmes",
    tabPerf: "Performances",
    tabPrivacy: "Confidentialité",
    tabUpdates: "Mises à jour",
    navigation: "Navigation",
    language: "Langue",
    searchEngine: "Moteur de recherche",
    restoreTabs: "Rouvrir les onglets précédents",
    restoreTabsDesc: "Ils se chargent au clic, le démarrage reste rapide.",
    savePasswords: "Proposer d'enregistrer les mots de passe",
    savePasswordsDesc: "WebView2 les garde dans votre profil STRYX, protégés par Windows.",
    defaultBrowser: "Navigateur par défaut",
    defaultBrowserDesc: "Windows vous demande de confirmer dans ses propres paramètres.",
    windowsSettings: "Paramètres Windows",
    inactiveTabs: "Onglets inactifs",
    sleepAfter: "Mettre en veille après",
    sleepAfterDesc: "Met la page en pause. Elle se réveille aussitôt.",
    unloadAfter: "Décharger après",
    unloadAfterDesc: "Libère sa mémoire. Se recharge au clic.",
    never: "Jamais",
    min1: "1 minute",
    min5: "5 minutes",
    min15: "15 minutes",
    min30: "30 minutes",
    hour1: "1 heure",
    appearance: "Apparence et animations",
    accentColor: "Couleur d'accent",
    shootingStars: "Étoiles filantes",
    homeBlink: "Animation sur l'accueil",
    cursorSparkles: "Étincelles derrière le curseur",
    showIntro: "Afficher l'intro au démarrage",
    stryxGoogle: "Style STRYX sur les moteurs de recherche",
    stryxGoogleDesc: "Google, DuckDuckGo, Bing, Brave, Ecosia & Startpage adoptent le thème et le logo STRYX.",
    universalDark: "Mode sombre universel",
    universalDarkDesc: "Assombrit les sites web encore clairs.",
    keyboard: "Clavier",
    kbNewTab: "Nouvel onglet",
    kbPrivate: "Onglet privé",
    kbCloseTab: "Fermer l'onglet",
    kbReopen: "Rouvrir l'onglet",
    kbAddress: "Barre d'adresse",
    kbReload: "Recharger",
    kbBookmark: "Ajouter aux favoris",
    kbHistory: "Historique",
    kbDownloads: "Téléchargements",
    kbSplit: "Vue partagée",
    kbDevtools: "Console / DevTools",
    installed: "Installé",
    updatesTagline: "Un navigateur Rust natif avec son propre ciel — Fait par Astral",
    whatsNew: "Nouveau",
    getUpdate: "Obtenir une nouvelle version",
    getUpdateDesc: "STRYX vérifie lui-même les releases GitHub, les télécharge et les installe proprement. Vos onglets, favoris et paramètres sont conservés.",
    checkUpdates: "Rechercher des mises à jour",
    installRestart: "Installer et redémarrer",
    manageInstall: "Gérer l'installation",
    upToDate: "Vous utilisez la dernière version.",
    checking: "Vérification sur GitHub…",
    updateAvailable: "Nouvelle version disponible",
    downloading: "Téléchargement…",
    chooseWallpaper: "Choisir une image…",
    removeWallpaper: "Réinitialiser",
    adblockTitle: "Bouclier antipub & traceurs",
    adblockDesc: "Bloque nativement les domaines publicitaires et traceurs tiers.",
    httpsOnlyTitle: "HTTPS prioritaire",
    httpsOnlyDesc: "Convertit automatiquement http:// en https:// quand c'est saisi.",
    clearData: "Effacer les données",
    clearHistory: "Historique",
    clearDownloads: "Téléchargements",
    clearWhitelist: "Vider la liste blanche",
    sleepNow: "Mettre en veille les onglets inactifs",
    active: "Actif",
    sleeping: "En veille",
    unloaded: "Déchargé",
    bookmarks: "Favoris",
    history: "Historique",
    downloads: "Téléchargements",
    shield: "Bouclier",
    menu: "Menu",
    splitView: "Vue partagée",
    readerMode: "Mode lecture",
    devtools: "DevTools",
    aboutStryx: "À propos de STRYX"
  },
  en: {
    newTab: "New Tab",
    privateTab: "Private Tab",
    searchPlaceholder: "Search or enter address",
    add: "Add",
    customize: "Customize",
    settings: "Settings",
    updates: "Updates",
    home: "Home",
    tabGeneral: "General",
    tabThemes: "Themes",
    tabPerf: "Performance",
    tabPrivacy: "Privacy",
    tabUpdates: "Updates",
    navigation: "Navigation",
    language: "Language",
    searchEngine: "Search engine",
    restoreTabs: "Restore previous tabs",
    restoreTabsDesc: "Tabs load on click so startup stays instant.",
    savePasswords: "Offer to save passwords",
    savePasswordsDesc: "WebView2 stores them inside your STRYX profile, protected by Windows.",
    defaultBrowser: "Default browser",
    defaultBrowserDesc: "Windows will ask you to confirm in system settings.",
    windowsSettings: "Windows Settings",
    inactiveTabs: "Inactive tabs",
    sleepAfter: "Sleep after",
    sleepAfterDesc: "Pauses the page and wakes it instantly.",
    unloadAfter: "Unload after",
    unloadAfterDesc: "Frees memory. Reloads when clicked.",
    never: "Never",
    min1: "1 minute",
    min5: "5 minutes",
    min15: "15 minutes",
    min30: "30 minutes",
    hour1: "1 hour",
    appearance: "Appearance & animations",
    accentColor: "Accent color",
    shootingStars: "Shooting stars",
    homeBlink: "Home screen animation",
    cursorSparkles: "Cursor sparkles",
    showIntro: "Show startup intro",
    stryxGoogle: "STRYX style for search engines",
    stryxGoogleDesc: "Google, DuckDuckGo, Bing, Brave, Ecosia & Startpage use STRYX theme and logo.",
    universalDark: "Universal dark mode",
    universalDarkDesc: "Darkens bright websites automatically.",
    keyboard: "Keyboard",
    kbNewTab: "New tab",
    kbPrivate: "Private tab",
    kbCloseTab: "Close tab",
    kbReopen: "Reopen tab",
    kbAddress: "Address bar",
    kbReload: "Reload",
    kbBookmark: "Bookmark page",
    kbHistory: "History",
    kbDownloads: "Downloads",
    kbSplit: "Split view",
    kbDevtools: "Console / DevTools",
    installed: "Installed",
    updatesTagline: "A native Rust browser with its own sky — Made by Astral",
    whatsNew: "What's new",
    getUpdate: "Get a new version",
    getUpdateDesc: "STRYX checks GitHub Releases automatically, downloads and installs updates cleanly. Your tabs, bookmarks and settings are preserved.",
    checkUpdates: "Check for updates",
    installRestart: "Install & restart",
    manageInstall: "Manage installation",
    upToDate: "You are on the latest version.",
    checking: "Checking GitHub…",
    updateAvailable: "Update available",
    downloading: "Downloading…",
    chooseWallpaper: "Choose image…",
    removeWallpaper: "Reset",
    adblockTitle: "Ad & tracker shield",
    adblockDesc: "Natively blocks third-party ad and tracking domains.",
    httpsOnlyTitle: "HTTPS-first",
    httpsOnlyDesc: "Upgrades typed http:// URLs to https:// automatically.",
    clearData: "Clear data",
    clearHistory: "History",
    clearDownloads: "Downloads",
    clearWhitelist: "Clear whitelist",
    sleepNow: "Sleep inactive tabs now",
    active: "Active",
    sleeping: "Sleeping",
    unloaded: "Unloaded",
    bookmarks: "Bookmarks",
    history: "History",
    downloads: "Downloads",
    shield: "Shield",
    menu: "Menu",
    splitView: "Split view",
    readerMode: "Reader mode",
    devtools: "DevTools",
    aboutStryx: "About STRYX"
  }
};

window.t = function (key, lang) {
  const l = lang || window.__STRYX_LANG || "fr";
  return (window.STRYX_I18N[l] && window.STRYX_I18N[l][key]) || window.STRYX_I18N.fr[key] || key;
};
