# Packs de thèmes STRYX

Chaque thème possède désormais **son propre dossier** (`<id>/`) pour garder toutes ses ressources bien classées :

```text
assets/themes/
├── anime-selene/
│   ├── open.jpg       # Portrait yeux ouverts
│   ├── closed.jpg     # Portrait yeux fermés (clignement optionnel)
│   └── theme.json     # Métadonnées, centre visage, drapeaux blink/hairSway
├── cosmos-saturn/
│   └── theme.json     # Thème procédural 60fps (planète avec anneaux)
├── cosmos-iceplanet/
│   └── theme.json     # Planète glacée sans anneaux
├── scene-ronin/
│   └── theme.json     # Sanctuaire Torii monochrome & pétales
└── ...
```

## Importer ton propre dossier animé

Dans **STRYX → Paramètres → Thèmes**, clique sur **« Importer un dossier de thème… »** et sélectionne un dossier contenant :

- **`open.jpg` / `.png` / `.webp`** — image principale (ou une vidéo `.mp4` / `.webm`)
- **`closed.jpg` / `.png` / `.webp`** *(optionnel)* — frame yeux fermés pour activer le clignement automatique
- **`ambient.mp3` / `.wav` / `.ogg` / `.m4a` / `.flac`** *(optionnel)* — ambiance sonore propre au thème
- **`theme.json`** *(optionnel)* :

```json
{
  "name": "Mon Samouraï",
  "desc": "Fond animé personnalisé avec clignement",
  "mode": "character",
  "hasBlink": true,
  "hairSway": true,
  "faceCenter": [0.27, 0.35]
}
```

Les thèmes importés sont stockés dans `%LOCALAPPDATA%\STRYX\themes\<slug>\`, et les sons ajoutés dans `%LOCALAPPDATA%\STRYX\sounds\`.

