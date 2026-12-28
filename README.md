# STRYX Browser

<p align="center">
  <img src="./website/assets/logo.svg" width="64" alt="STRYX Logo">
</p>

<p align="center">
  <strong>Un navigateur Windows natif en Rust + WebView2, avec son propre ciel — Fait par Astral.</strong><br>
  <a href="https://urnova.github.io/stryx/">Site officiel & Téléchargements</a> •
  <a href="https://github.com/urnova/stryx/releases">Releases GitHub</a>
</p>

---

## Fonctionnalités

- **Moteur natif ultra-léger** : Rust (`tao` + `wry`) + Microsoft Edge WebView2 (aucun Chromium empaqueté de 300 Mo).
- **13 thèmes animés en 60fps dès la v0.2.0** :
  - **5 personnages manga 3/4 monochrome** (**Sélène**, **Vespera**, **Nyx** avec clignement des yeux, **Kira**, **Lyra**) animés en temps réel via WebGL2 (cheveux externes au vent, corps fixe, étoiles et halo **derrière** le personnage)
  - **6 cosmos & planètes procéduraux live** (**Gargantua**, **Quasar**, **Géante aux Anneaux**, **Exoplanète Nocturne**, **Éclipse & Pulsar**, **Nébuleuse & Supernova**)
  - **Cyber Minimal Pro** — grille en perspective animée et impulsions radar
  - **Fond personnalisé** — importez votre propre image ou vidéo en boucle (`PNG`, `JPG`, `WebP`, `GIF`, `MP4`, `WebM`)
- **Studio de personnalisation live** intégré dans `stryx://settings#themes`.
- **Style STRYX pour les moteurs de recherche** : Google, DuckDuckGo, Bing, Brave Search, Ecosia et Startpage adoptent le thème sombre et le logo STRYX (désactivable en un clic dans `stryx://settings`).
- **Bouclier antipub & traceurs natif** : filtrage réseau WebView2 `WebResourceRequested`, compteur live et liste blanche par domaine.
- **Productivité** : multi-onglets natifs, **Vue partagée**, **onglets privés**, mise en veille automatique (`TrySuspend`), déchargement mémoire, mode lecture, favoris, historique et téléchargements.
- **Mises à jour automatiques via GitHub Releases** : vérification, téléchargement avec barre de progression et remplacement propre sans perdre vos données.
- **Bilingue** : Français / English.

## Installation

Téléchargez depuis [la page des Releases](https://github.com/urnova/stryx/releases/latest) ou le [site officiel](https://urnova.github.io/stryx/) :
- **`STRYX-Setup-x64.exe`** — Installateur & désinstallateur Windows personnalisés STRYX (raccourcis, protocole `stryx://`, navigateur par défaut, mises à jour automatiques **Stable** ou **Bêta** opt-in).

## Déploiement Web (Vercel / GitHub Pages)

Le dossier `website/` est déployé automatiquement sur GitHub Pages et prêt pour Vercel grâce à `vercel.json` (`outputDirectory: "website"`).

## Compiler depuis les sources

Prérequis : Rust stable (`x86_64-pc-windows-msvc`), MSVC Build Tools, WebView2 Runtime.

```powershell
cargo test
.\scripts\build-release.ps1
```

Les exécutables générés se trouvent dans `dist/`.

## Licence

Distribué sous licence [MIT](LICENSE).
