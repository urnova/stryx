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
    // Personnages Féminins (5)
    {
      id: "anime-selene",
      folder: "anime-selene",
      group: "female",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Sélène — Anime Céleste", desc: "Profil 3/4 argenté, cheveux ondulant au vent et clignement des yeux", previewBtn: "La voir cligner des yeux" },
      en: { name: "Sélène — Celestial Anime", desc: "3/4 silver side glance, flowing hair wind sway & eye blinking", previewBtn: "Watch her blink" },
      img: "/assets/themes/anime-selene/open.jpg",
      closedImg: "/assets/themes/anime-selene/closed.jpg"
    },
    {
      id: "anime-vespera",
      folder: "anime-vespera",
      group: "female",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Vespera — Cyber Sombre", desc: "Portrait cyber-noir monochrome, cheveux animés et regard clignant", previewBtn: "La voir cligner des yeux" },
      en: { name: "Vespera — Cyber Noir", desc: "Monochrome cyber-noir portrait, hair sway & eye blink", previewBtn: "Watch her blink" },
      img: "/assets/themes/anime-vespera/open.jpg",
      closedImg: "/assets/themes/anime-vespera/closed.jpg"
    },
    {
      id: "anime-nyx",
      folder: "anime-nyx",
      group: "female",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Nyx — Éclipse Gothique", desc: "Croissant de lune, chevelure ondoyante et ciel étoilé derrière", previewBtn: "La voir cligner des yeux" },
      en: { name: "Nyx — Gothic Eclipse", desc: "Crescent hairpin, windswept waves & starry sky behind", previewBtn: "Watch her blink" },
      img: "/assets/themes/anime-nyx/open.jpg",
      closedImg: "/assets/themes/anime-nyx/closed.jpg"
    },
    {
      id: "anime-kira",
      folder: "anime-kira",
      group: "female",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Kira — Samouraï Astral", desc: "Queue de cheval argentée animée, haori sombre brodé et clignement", previewBtn: "La voir cligner des yeux" },
      en: { name: "Kira — Astral Samurai", desc: "Silver ponytail sway, dark embroidered haori & eye blink", previewBtn: "Watch her blink" },
      img: "/assets/themes/anime-kira/open.jpg",
      closedImg: "/assets/themes/anime-kira/closed.jpg"
    },
    {
      id: "anime-lyra",
      folder: "anime-lyra",
      group: "female",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Lyra — Néon Valkyrie", desc: "Coupe futuriste argentée, oreillette tech et clignement", previewBtn: "La voir cligner des yeux" },
      en: { name: "Lyra — Neon Valkyrie", desc: "Sleek layered hair, futuristic earpiece & eye blink", previewBtn: "Watch her blink" },
      img: "/assets/themes/anime-lyra/open.jpg",
      closedImg: "/assets/themes/anime-lyra/closed.jpg"
    },
    {
      id: "anime-nova",
      folder: "anime-nova",
      group: "female",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Nova — Netrunner Cyber", desc: "Visière futuriste relevée, carré argenté et clignement", previewBtn: "La voir cligner des yeux" },
      en: { name: "Nova — Cyber Netrunner", desc: "Pushed-up visor, windswept silver bob & eye blink", previewBtn: "Watch her blink" },
      img: "/assets/themes/anime-nova/open.jpg",
      closedImg: "/assets/themes/anime-nova/closed.jpg"
    },
    // Personnages Masculins (6)
    {
      id: "anime-ren",
      folder: "anime-ren",
      group: "male",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Ren — Ronin Astral", desc: "Samouraï 3/4 monochrome, katana au dos et clignement", previewBtn: "Le voir cligner des yeux" },
      en: { name: "Ren — Astral Ronin", desc: "Monochrome 3/4 samurai, katana hilt & eye blink", previewBtn: "Watch him blink" },
      img: "/assets/themes/anime-ren/open.jpg",
      closedImg: "/assets/themes/anime-ren/closed.jpg"
    },
    {
      id: "anime-kage",
      folder: "anime-kage",
      group: "male",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Kage — Shinobi de l'Ombre", desc: "Ninja masqué au regard perçant, écharpe flottante et clignement", previewBtn: "Le voir cligner des yeux" },
      en: { name: "Kage — Shadow Shinobi", desc: "Masked ninja, piercing silver eyes & eye blink", previewBtn: "Watch him blink" },
      img: "/assets/themes/anime-kage/open.jpg",
      closedImg: "/assets/themes/anime-kage/closed.jpg"
    },
    {
      id: "anime-raiden",
      folder: "anime-raiden",
      group: "male",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Raiden — Cyber-Noir", desc: "Manteau techwear col haut, oreillette futuriste et clignement", previewBtn: "Le voir cligner des yeux" },
      en: { name: "Raiden — Cyber-Noir", desc: "High-collar techwear coat, earpiece & eye blink", previewBtn: "Watch him blink" },
      img: "/assets/themes/anime-raiden/open.jpg",
      closedImg: "/assets/themes/anime-raiden/closed.jpg"
    },
    {
      id: "anime-orion",
      folder: "anime-orion",
      group: "male",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Orion — Capitaine Spatial", desc: "Combinaison orbitale col haut, cheveux argentés et clignement", previewBtn: "Le voir cligner des yeux" },
      en: { name: "Orion — Starship Captain", desc: "High-collar orbital suit, silver hair & eye blink", previewBtn: "Watch him blink" },
      img: "/assets/themes/anime-orion/open.jpg",
      closedImg: "/assets/themes/anime-orion/closed.jpg"
    },
    {
      id: "anime-solaris",
      folder: "anime-solaris",
      group: "male",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Solaris — Agent Tactique", desc: "Buste 3/4 monochrome, longue écharpe au vent et clignement", previewBtn: "Le voir cligner des yeux" },
      en: { name: "Solaris — Tactical Operative", desc: "Monochrome 3/4 bust, flowing scarf & eye blink", previewBtn: "Watch him blink" },
      img: "/assets/themes/anime-solaris/open.jpg",
      closedImg: "/assets/themes/anime-solaris/closed.jpg"
    },
    {
      id: "anime-kuro",
      folder: "anime-kuro",
      group: "male",
      isCharacter: true,
      hasBlink: true,
      fr: { name: "Kuro — Chevalier Nocturne", desc: "Armure gothique obsidienne, cape déchirée et clignement", previewBtn: "Le voir cligner des yeux" },
      en: { name: "Kuro — Dark Knight", desc: "Gothic obsidian plate armor, billowing cloak & eye blink", previewBtn: "Watch him blink" },
      img: "/assets/themes/anime-kuro/open.jpg",
      closedImg: "/assets/themes/anime-kuro/closed.jpg"
    },
    // Cosmos, Planètes & Vaisseaux (8 — illustrations réalistes & NASA)
    {
      id: "cosmos-blackhole",
      folder: "cosmos-blackhole",
      group: "cosmos",
      isArt: true,
      fr: { name: "Gargantua — Trou Noir", desc: "Rendu réaliste cinéma du disque d'accrétion avec shimmer WebGL2", previewBtn: "Étoiles filantes" },
      en: { name: "Gargantua — Black Hole", desc: "Photorealistic accretion disk with live WebGL2 shimmer", previewBtn: "Shooting stars" },
      img: "/assets/themes/cosmos-blackhole/open.jpg"
    },
    {
      id: "cosmos-saturn",
      folder: "cosmos-saturn",
      group: "cosmos",
      isArt: true,
      fr: { name: "Géante aux Anneaux", desc: "Planète gazeuse sombre, anneaux argentés et dérive stellaire WebGL2", previewBtn: "Étoiles filantes" },
      en: { name: "Ringed Giant", desc: "Dark gas giant, silver rings & live atmospheric drift", previewBtn: "Shooting stars" },
      img: "/assets/themes/cosmos-saturn/open.jpg"
    },
    {
      id: "cosmos-exoplanet",
      folder: "cosmos-exoplanet",
      group: "cosmos",
      isArt: true,
      fr: { name: "Exoplanète Glacée", desc: "Planète sans anneaux à aurore polaire, halo argenté et ciel étoilé", previewBtn: "Étoiles filantes" },
      en: { name: "Ice Exoplanet", desc: "Ringless frozen world with polar aurora & starry backdrop", previewBtn: "Shooting stars" },
      img: "/assets/themes/cosmos-exoplanet/open.jpg"
    },
    {
      id: "cosmos-nebula",
      folder: "cosmos-nebula",
      group: "cosmos",
      isArt: true,
      fr: { name: "Nébuleuse Obsidienne", desc: "Filaments d'argent et cœur stellaire naissant en dérive WebGL2", previewBtn: "Étoiles filantes" },
      en: { name: "Obsidian Nebula", desc: "Silver ink cosmic filaments & glowing core in slow drift", previewBtn: "Shooting stars" },
      img: "/assets/themes/cosmos-nebula/open.jpg"
    },
    {
      id: "cosmos-iss",
      folder: "cosmos-iss",
      group: "cosmos",
      isArt: true,
      fr: { name: "ISS — Station Spatiale", desc: "Station spatiale internationale en orbite basse sur horizon terrestre", previewBtn: "Étoiles filantes" },
      en: { name: "ISS — Space Station", desc: "International Space Station floating above Earth's glowing horizon", previewBtn: "Shooting stars" },
      img: "/assets/themes/cosmos-iss/open.jpg"
    },
    {
      id: "cosmos-starship",
      folder: "cosmos-starship",
      group: "cosmos",
      isArt: true,
      fr: { name: "Starship V3 & Mechazilla", desc: "Booster Super Heavy capturé par la tour Mechazilla (monochrome argent)", previewBtn: "Étoiles filantes" },
      en: { name: "Starship V3 & Mechazilla", desc: "Super Heavy Booster caught by Mechazilla launch tower chopsticks", previewBtn: "Shooting stars" },
      img: "/assets/themes/cosmos-starship/open.jpg"
    },
    {
      id: "cosmos-jupiter",
      folder: "cosmos-jupiter",
      group: "cosmos",
      isArt: true,
      fr: { name: "Jupiter & Sonde Juno", desc: "Photo NASA monochrome : la sonde Juno survolant Jupiter", previewBtn: "Étoiles filantes" },
      en: { name: "Jupiter & Juno Probe", desc: "NASA monochrome capture of Juno flying over Jupiter", previewBtn: "Shooting stars" },
      img: "/assets/themes/cosmos-jupiter/open.jpg"
    },
    {
      id: "cosmos-earth",
      folder: "cosmos-earth",
      group: "cosmos",
      isArt: true,
      fr: { name: "Terre — Aube Orbitale", desc: "Courbe argentée de l'atmosphère vue depuis l'orbite basse", previewBtn: "Étoiles filantes" },
      en: { name: "Earth — Orbital Sunrise", desc: "Luminous silver atmospheric limb from low Earth orbit", previewBtn: "Shooting stars" },
      img: "/assets/themes/cosmos-earth/open.jpg"
    },
    // Décors & Paysages monochromes (3)
    {
      id: "scene-torii",
      folder: "scene-torii",
      group: "scenic",
      isArt: true,
      fr: { name: "Sanctuaire Torii Nocturne", desc: "Estampe sumi-e monochrome, pleine lune, ronin et pétales dérivants", previewBtn: "Étoiles filantes" },
      en: { name: "Moonlit Torii Sanctuary", desc: "Monochrome sumi-e Torii gate, bright moon & drifting petals", previewBtn: "Shooting stars" },
      img: "/assets/themes/scene-torii/open.jpg"
    },
    {
      id: "scene-cybercity",
      folder: "scene-cybercity",
      group: "scenic",
      isArt: true,
      fr: { name: "Néo-Tokyo Noir", desc: "Toits cyberpunk monochromes sous la pluie argentée en direct", previewBtn: "Étoiles filantes" },
      en: { name: "Neo-Tokyo Noir", desc: "Monochrome rain-slicked cyberpunk skyline with live silver rain", previewBtn: "Shooting stars" },
      img: "/assets/themes/scene-cybercity/open.jpg"
    },
    {
      id: "scene-fuji",
      folder: "scene-fuji",
      group: "scenic",
      isArt: true,
      fr: { name: "Mont Fuji — Lac Nocturne", desc: "Reflet miroir du Mont Fuji sous les étoiles et brume argentée", previewBtn: "Étoiles filantes" },
      en: { name: "Mount Fuji — Moonlit Lake", desc: "Mirror reflection of Mount Fuji beneath stars and silver mist", previewBtn: "Shooting stars" },
      img: "/assets/themes/scene-fuji/open.jpg"
    },
    // Fond personnalisé / import de dossier
    {
      id: "custom",
      group: "pro",
      fr: { name: "Fond personnalisé", desc: "Image, vidéo en boucle ou animation WebGL2 avec clignement", previewBtn: "Changer le média" },
      en: { name: "Custom Media", desc: "Image, looping video or WebGL2 animation with blink frame", previewBtn: "Choose media" },
      img: "/assets/custom-wallpaper"
    }
  ],

  googleServices: [
    { name: "Compte Google", url: "https://myaccount.google.com", icon: "G", desc: "Gérer votre compte & sécurité" },
    { name: "Gmail", url: "https://mail.google.com", icon: "M", desc: "Messagerie Google" },
    { name: "Google Drive", url: "https://drive.google.com", icon: "D", desc: "Stockage & fichiers cloud" },
    { name: "YouTube", url: "https://www.youtube.com", icon: "Y", desc: "Vidéos & abonnements" },
    { name: "Google Calendar", url: "https://calendar.google.com", icon: "C", desc: "Agenda & rappels" },
    { name: "Google Docs", url: "https://docs.google.com", icon: "T", desc: "Documents collaboratifs" },
    { name: "Google Keep", url: "https://keep.google.com", icon: "K", desc: "Notes synchronisées" },
    { name: "Google Photos", url: "https://photos.google.com", icon: "P", desc: "Galerie photo cloud" },
    { name: "Google Maps", url: "https://maps.google.com", icon: "L", desc: "Cartes & itinéraires" },
    { name: "Gemini", url: "https://gemini.google.com", icon: "✦", desc: "Assistant IA Google" }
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
    tabGoogle: "Compte Google",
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
    appearance: "Apparence et animations",
    accentColor: "Couleur d'accent",
    shootingStars: "Étoiles filantes",
    homeBlink: "Animation sur l'accueil",
    cursorSparkles: "Étincelles derrière le curseur",
    showIntro: "Afficher l'intro au démarrage",
    stryxGoogle: "Style STRYX sur les moteurs de recherche",
    stryxGoogleDesc: "Google, DuckDuckGo, Bing, Brave, Ecosia & Startpage adoptent le thème sombre et le logo STRYX.",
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
    updatesTagline: "Un navigateur Rust natif avec son propre ciel",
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
    httpsOnlyTitle: "HTTPS prioritaire",
    httpsOnlyDesc: "Convertit automatiquement http:// en https://.",
    clearData: "Effacer les données",
    clearHistory: "Historique",
    clearDownloads: "Téléchargements",
    clearWhitelist: "Vider la liste blanche",
    sleepNow: "Mettre en veille les onglets inactifs",
    unloadNow: "Décharger les onglets inactifs",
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
    notes: "Notes",
    readingList: "À lire plus tard",
    manageTabs: "Gérer les onglets",
    commands: "Commande rapide"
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
    tabGoogle: "Google Account",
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
    appearance: "Appearance & animations",
    accentColor: "Accent color",
    shootingStars: "Shooting stars",
    homeBlink: "Home screen animation",
    cursorSparkles: "Cursor sparkles",
    showIntro: "Show startup intro",
    stryxGoogle: "STRYX style for search engines",
    stryxGoogleDesc: "Google, DuckDuckGo, Bing, Brave, Ecosia & Startpage adopt STRYX dark theme and logo.",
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
    updatesTagline: "A native Rust browser with its own sky",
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
    httpsOnlyTitle: "HTTPS-first",
    httpsOnlyDesc: "Upgrades typed http:// URLs to https:// automatically.",
    clearData: "Clear data",
    clearHistory: "History",
    clearDownloads: "Downloads",
    clearWhitelist: "Clear whitelist",
    sleepNow: "Sleep inactive tabs",
    unloadNow: "Unload inactive tabs",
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
    notes: "Notes",
    readingList: "Reading list",
    manageTabs: "Manage tabs",
    commands: "Quick command"
  }
};

window.t = function (key, lang) {
  const l = lang || window.__STRYX_LANG || "fr";
  return (window.STRYX_I18N[l] && window.STRYX_I18N[l][key]) || window.STRYX_I18N.fr[key] || key;
};
