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
    // Personnages Féminins (3 — clignement IA natif)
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
    // Légendes du gaming (13 — clignement IA natif)
    {
      id: "gaming-miku", folder: "gaming-miku", group: "gaming", isCharacter: true, hasBlink: true,
      fr: { name: "Hatsune Miku", desc: "Couettes iconiques turquoise, clignement IA et vent doux WebGL2", previewBtn: "La voir cligner des yeux" },
      en: { name: "Hatsune Miku", desc: "Iconic cyan twin-tails, AI blink & gentle wind sway", previewBtn: "Watch her blink" },
      img: "/assets/themes/gaming-miku/open.jpg", closedImg: "/assets/themes/gaming-miku/closed.jpg"
    },
    {
      id: "gaming-teto", folder: "gaming-teto", group: "gaming", isCharacter: true, hasBlink: true,
      fr: { name: "Kasane Teto", desc: "Couettes rouge cramoisi (#e63946) fidèles et clignement IA", previewBtn: "La voir cligner des yeux" },
      en: { name: "Kasane Teto", desc: "Faithful crimson twin-drills (#e63946) & AI eye blink", previewBtn: "Watch her blink" },
      img: "/assets/themes/gaming-teto/open.jpg", closedImg: "/assets/themes/gaming-teto/closed.jpg"
    },
    {
      id: "gaming-v", folder: "gaming-v", group: "gaming", isCharacter: true, hasBlink: true,
      fr: { name: "V — Cyberpunk 2077", desc: "Col Samurai lumineux, implants cyber et regard clignant", previewBtn: "La voir cligner des yeux" },
      en: { name: "V — Cyberpunk 2077", desc: "Glowing Samurai collar, chrome cyberware & AI blink", previewBtn: "Watch her blink" },
      img: "/assets/themes/gaming-v/open.jpg", closedImg: "/assets/themes/gaming-v/closed.jpg"
    },
    {
      id: "gaming-chief", folder: "gaming-chief", group: "gaming", isArt: true,
      fr: { name: "Master Chief — Halo", desc: "Armure Mjolnir monochrome et visière dorée emblématique", previewBtn: "Étoiles filantes" },
      en: { name: "Master Chief — Halo", desc: "Monochrome Mjolnir armor with iconic gold visor", previewBtn: "Shooting stars" },
      img: "/assets/themes/gaming-chief/open.jpg"
    },
    {
      id: "gaming-2b", folder: "gaming-2b", group: "gaming", isCharacter: true, hasBlink: true,
      fr: { name: "2B — NieR: Automata", desc: "Cheveux argentés, style gothique encre et clignement IA", previewBtn: "La voir cligner des yeux" },
      en: { name: "2B — NieR: Automata", desc: "Silver bob, gothic ink dress & AI eye blink", previewBtn: "Watch her blink" },
      img: "/assets/themes/gaming-2b/open.jpg", closedImg: "/assets/themes/gaming-2b/closed.jpg"
    },
    {
      id: "gaming-geralt", folder: "gaming-geralt", group: "gaming", isCharacter: true, hasBlink: true,
      fr: { name: "Geralt — The Witcher", desc: "Cicatrice alignée, médaillon du loup et clignement IA", previewBtn: "Le voir cligner des yeux" },
      en: { name: "Geralt — The Witcher", desc: "Scarred monochrome ink portrait, wolf medallion & AI blink", previewBtn: "Watch him blink" },
      img: "/assets/themes/gaming-geralt/open.jpg", closedImg: "/assets/themes/gaming-geralt/closed.jpg"
    },
    {
      id: "gaming-jason", folder: "gaming-jason", group: "gaming", isCharacter: true, hasBlink: true,
      fr: { name: "Jason — GTA 6", desc: "Portrait noir Vice City et clignement IA", previewBtn: "Le voir cligner des yeux" },
      en: { name: "Jason — GTA 6", desc: "Vice City noir ink portrait & AI eye blink", previewBtn: "Watch him blink" },
      img: "/assets/themes/gaming-jason/open.jpg", closedImg: "/assets/themes/gaming-jason/closed.jpg"
    },
    {
      id: "gaming-lucia", folder: "gaming-lucia", group: "gaming", isCharacter: true, hasBlink: true,
      fr: { name: "Lucia — GTA 6", desc: "Portrait noir Vice City, créole dorée et clignement IA", previewBtn: "La voir cligner des yeux" },
      en: { name: "Lucia — GTA 6", desc: "Vice City noir portrait, gold hoop & AI eye blink", previewBtn: "Watch her blink" },
      img: "/assets/themes/gaming-lucia/open.jpg", closedImg: "/assets/themes/gaming-lucia/closed.jpg"
    },
    {
      id: "gaming-trevor", folder: "gaming-trevor", group: "gaming", isCharacter: true, hasBlink: true,
      fr: { name: "Trevor — GTA 5", desc: "Encre comic contrastée Los Santos et clignement IA", previewBtn: "Le voir cligner des yeux" },
      en: { name: "Trevor — GTA 5", desc: "Gritty Los Santos ink portrait & AI eye blink", previewBtn: "Watch him blink" },
      img: "/assets/themes/gaming-trevor/open.jpg", closedImg: "/assets/themes/gaming-trevor/closed.jpg"
    },
    {
      id: "gaming-michael", folder: "gaming-michael", group: "gaming", isCharacter: true, hasBlink: true,
      fr: { name: "Michael — GTA 5", desc: "Costume sombre Los Santos et clignement IA", previewBtn: "Le voir cligner des yeux" },
      en: { name: "Michael — GTA 5", desc: "Tailored noir suit portrait & AI eye blink", previewBtn: "Watch him blink" },
      img: "/assets/themes/gaming-michael/open.jpg", closedImg: "/assets/themes/gaming-michael/closed.jpg"
    },
    {
      id: "gaming-franklin", folder: "gaming-franklin", group: "gaming", isCharacter: true, hasBlink: true,
      fr: { name: "Franklin — GTA 5", desc: "Reflet émeraude Los Santos et clignement IA", previewBtn: "Le voir cligner des yeux" },
      en: { name: "Franklin — GTA 5", desc: "Emerald rim Los Santos portrait & AI eye blink", previewBtn: "Watch him blink" },
      img: "/assets/themes/gaming-franklin/open.jpg", closedImg: "/assets/themes/gaming-franklin/closed.jpg"
    },
    {
      id: "gaming-steve", folder: "gaming-steve", group: "gaming", isCharacter: true, hasBlink: true,
      fr: { name: "Steve — Minecraft", desc: "Rendu voxel cinématique sombre et clignement pixel", previewBtn: "Le voir cligner des yeux" },
      en: { name: "Steve — Minecraft", desc: "Moody voxel render with pixel blink", previewBtn: "Watch him blink" },
      img: "/assets/themes/gaming-steve/open.jpg", closedImg: "/assets/themes/gaming-steve/closed.jpg"
    },
    {
      id: "gaming-alex", folder: "gaming-alex", group: "gaming", isCharacter: true, hasBlink: true,
      fr: { name: "Alex — Minecraft", desc: "Rendu voxel cinématique sombre et clignement pixel", previewBtn: "La voir cligner des yeux" },
      en: { name: "Alex — Minecraft", desc: "Moody voxel render with pixel blink", previewBtn: "Watch her blink" },
      img: "/assets/themes/gaming-alex/open.jpg", closedImg: "/assets/themes/gaming-alex/closed.jpg"
    },
    // Voitures & Motos (8 — îlot asphalte mouillé fondu sur noir pur)
    {
      id: "car-gtr-r34", folder: "car-gtr-r34", group: "cars", isArt: true,
      fr: { name: "Nissan Skyline GT-R R34", desc: "Asphalte humide Tokyo Rain et reflets estompés sur noir", previewBtn: "Étoiles filantes" },
      en: { name: "Nissan Skyline GT-R R34", desc: "Tokyo Rain wet asphalt spotlight pool on pure black", previewBtn: "Shooting stars" },
      img: "/assets/themes/car-gtr-r34/open.jpg"
    },
    {
      id: "car-porsche-gt3rs", folder: "car-porsche-gt3rs", group: "cars", isArt: true,
      fr: { name: "Porsche 911 GT3 RS", desc: "Carbone obsidienne et spot zénithal sur fond noir pur", previewBtn: "Étoiles filantes" },
      en: { name: "Porsche 911 GT3 RS", desc: "Obsidian carbon coupe under dark spotlight pool", previewBtn: "Shooting stars" },
      img: "/assets/themes/car-porsche-gt3rs/open.jpg"
    },
    {
      id: "car-supra-mk4", folder: "car-supra-mk4", group: "cars", isArt: true,
      fr: { name: "Toyota Supra MK4", desc: "Feux rubis Midnight et halo réfléchissant sur noir", previewBtn: "Étoiles filantes" },
      en: { name: "Toyota Supra MK4", desc: "Midnight ruby tail lights over wet obsidian pool", previewBtn: "Shooting stars" },
      img: "/assets/themes/car-supra-mk4/open.jpg"
    },
    {
      id: "car-lambo-revuelto", folder: "car-lambo-revuelto", group: "cars", isArt: true,
      fr: { name: "Lamborghini Revuelto", desc: "Furtive noire satinée et signature LED en Y", previewBtn: "Étoiles filantes" },
      en: { name: "Lamborghini Revuelto", desc: "Satin-black hypercar with glowing Y-shaped DRLs", previewBtn: "Shooting stars" },
      img: "/assets/themes/car-lambo-revuelto/open.jpg"
    },
    {
      id: "car-rx7-fd", folder: "car-rx7-fd", group: "cars", isArt: true,
      fr: { name: "Mazda RX-7 FD", desc: "Silhouette anthracite et reflets ambre nocturnes", previewBtn: "Étoiles filantes" },
      en: { name: "Mazda RX-7 FD", desc: "Charcoal Spirit R with warm amber reflections", previewBtn: "Shooting stars" },
      img: "/assets/themes/car-rx7-fd/open.jpg"
    },
    {
      id: "car-jesko", folder: "car-jesko", group: "cars", isArt: true,
      fr: { name: "Koenigsegg Jesko", desc: "Carbone brut sur miroir obsidienne et reflets argent", previewBtn: "Étoiles filantes" },
      en: { name: "Koenigsegg Jesko", desc: "Raw carbon hypercar over liquid obsidian mirror", previewBtn: "Shooting stars" },
      img: "/assets/themes/car-jesko/open.jpg"
    },
    {
      id: "car-cyber-muscle", folder: "car-cyber-muscle", group: "cars", isArt: true,
      fr: { name: "Muscle Car Cyber-Noir", desc: "Barre LED ambre et carrosserie large sur bitume humide", previewBtn: "Étoiles filantes" },
      en: { name: "Cyber-Noir Muscle Car", desc: "Amber LED lightbar widebody on wet spotlight pool", previewBtn: "Shooting stars" },
      img: "/assets/themes/car-cyber-muscle/open.jpg"
    },
    {
      id: "car-stealth-bike", folder: "car-stealth-bike", group: "cars", isArt: true,
      fr: { name: "Moto Sportive Stealth", desc: "Superbike carbone mat et halo LED nocturne", previewBtn: "Étoiles filantes" },
      en: { name: "Stealth Superbike", desc: "Matte-black carbon superbike on dark halo pool", previewBtn: "Shooting stars" },
      img: "/assets/themes/car-stealth-bike/open.jpg"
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
      fr: { name: "Starship — Espace", desc: "Vaisseau Starship monochrome dérivant dans le vide étoilé", previewBtn: "Étoiles filantes" },
      en: { name: "Starship — Deep Space", desc: "Monochrome Starship cruising through the starry void", previewBtn: "Shooting stars" },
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
    // Décors & Paysages monochromes (5)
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
    {
      id: "scene-aurora",
      folder: "scene-aurora",
      group: "scenic",
      isArt: true,
      fr: { name: "Aurore Boréale — Fjord", desc: "Fjord arctique monochrome illuminé par la lune et une aurore boréale", previewBtn: "Étoiles filantes" },
      en: { name: "Aurora Fjord", desc: "Monochrome arctic fjord bathed in moonlight and aurora", previewBtn: "Shooting stars" },
      img: "/assets/themes/scene-aurora/open.jpg"
    },
    {
      id: "scene-lighthouse",
      folder: "scene-lighthouse",
      group: "scenic",
      isArt: true,
      fr: { name: "Phare — Tempête d'Argent", desc: "Phare isolé face aux éclairs nocturnes et vagues monochromes", previewBtn: "Étoiles filantes" },
      en: { name: "Storm Lighthouse", desc: "Solitary lighthouse illuminated by lightning over monochrome seas", previewBtn: "Shooting stars" },
      img: "/assets/themes/scene-lighthouse/open.jpg"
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

  uiThemes: [
    { id: "dark", label: "Sombre mat", swatch: "#18191d" },
    { id: "light", label: "Clair", swatch: "#eef0f4" },
    { id: "system", label: "Système PC", swatch: "linear-gradient(135deg,#18191d 50%,#eef0f4 50%)" },
    { id: "obsidian", label: "Obsidienne", swatch: "#060608" },
    { id: "rose", label: "Rose nuit", swatch: "#2a1923" },
    { id: "ocean", label: "Océan", swatch: "#172330" },
    { id: "forest", label: "Forêt", swatch: "#17261f" },
    { id: "violet", label: "Violet", swatch: "#241b36" }
  ],

  applyUiTheme(pref, resolved) {
    let eff = resolved;
    if (!eff) {
      if (pref === "system") {
        eff = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
      } else {
        eff = pref || "dark";
      }
    }
    if (!["dark", "light", "obsidian", "rose", "ocean", "forest", "violet"].includes(eff)) {
      eff = "dark";
    }
    document.documentElement.dataset.uiTheme = eff;
    try { localStorage.setItem("stryx_ui_theme", eff); } catch (_) {}
    return eff;
  },

  applyAccent(hex) {
    if (!hex || typeof hex !== "string") hex = "#ffffff";
    const clean = hex.replace("#", "");
    let r = 255, g = 255, b = 255;
    if (clean.length === 6) {
      r = parseInt(clean.slice(0, 2), 16) || 255;
      g = parseInt(clean.slice(2, 4), 16) || 255;
      b = parseInt(clean.slice(4, 6), 16) || 255;
    }
    const isLight = document.documentElement.dataset.uiTheme === "light";
    // On light mode, keep white accent legible as dark charcoal ink!
    const effHex = (isLight && hex.toLowerCase() === "#ffffff") ? "#141519" : hex;
    const ec = effHex.replace("#", "");
    r = parseInt(ec.slice(0, 2), 16) || 20;
    g = parseInt(ec.slice(2, 4), 16) || 21;
    b = parseInt(ec.slice(4, 6), 16) || 25;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    document.documentElement.style.setProperty("--accent", effHex);
    document.documentElement.style.setProperty("--accent-rgb", `${r}, ${g}, ${b}`);
    document.documentElement.style.setProperty("--accent-ink", lum > 0.58 ? "#0f1013" : "#f8fafc");
    try { localStorage.setItem("stryx_ui_accent", hex); } catch (_) {}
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
