# NYX-7 Antigrav

Jeu de course de vaisseaux antigravitationnels en 3D, jouable dans le navigateur, sur mobile comme sur ordinateur. Il s'installe comme une application (PWA) et fonctionne hors ligne après la première visite.

**Version 1.1 — prototype jouable + rendu avancé.** Un circuit de 4,48 km traverse une plaine désertique, un canyon, une forêt de cristaux et une zone de roches flottantes, avec onze effets graphiques activables un par un.

## Mettre le jeu en ligne avec GitHub Pages

1. Créez un dépôt sur GitHub (par exemple `nyx7-antigrav`).
2. Déposez **le contenu** de ce dossier à la racine du dépôt (`index.html` doit être à la racine).
   ```bash
   git init
   git add .
   git commit -m "NYX-7 v1.1 : rendu avancé"
   git branch -M main
   git remote add origin https://github.com/<votre-compte>/nyx7-antigrav.git
   git push -u origin main
   ```
3. Dans le dépôt : *Settings → Pages → Build and deployment*, choisissez **Deploy from a branch**, branche `main`, dossier `/ (root)`, puis *Save*.
4. Le jeu est disponible à l'adresse `https://<votre-compte>.github.io/nyx7-antigrav/`.

**Mise à jour d'une version déjà en ligne :** changez la constante `VERSION` en haut de `sw.js` (elle vaut actuellement `nyx7-v1.1.0`). Sinon, les joueurs qui ont déjà le jeu garderont l'ancienne version en cache.

## Tester en local

Les modules JavaScript ne se chargent pas en ouvrant `index.html` directement (`file://`). Il faut passer par un petit serveur local :

```bash
python -m http.server 8000
# puis ouvrir http://localhost:8000
```

## Effets graphiques

Les onze effets se règlent dans *Réglages → Graphismes*. Chacun s'active ou se désactive séparément, et la modification s'applique immédiatement.

| Effet | Mise en œuvre | Où le voir |
|---|---|---|
| Textures procédurales | Calculées au démarrage à partir de bruits fractals et cellulaires, raccordables sans couture | Revêtement (grain, joints, zones humides), roches fissurées et stratifiées, métal à panneaux et rivets, cristaux à facettes |
| Cartes de normales | Déduites de la même carte de hauteur que la couleur | Fissures des roches, joints de la piste, panneaux du vaisseau |
| Cartes de rugosité | Matériaux PBR | Métal poli ou usé, roche sèche, flaques brillantes sur la piste, cristaux lisses |
| Occlusion ambiante | SSAO (passe de three.js), plus une occlusion précalculée dans les creux du terrain et une ombre de contact sous le vaisseau | Sous le vaisseau, au pied des roches |
| Ciel HDR | **Ciel HDR procédural** (aucun fichier HDRI n'est fourni) : deux étoiles très lumineuses, voiles nébuleux, éclairage d'environnement (PMREM). Exposition et brouillard varient selon la région | Partout |
| Ombres douces | Ombres dynamiques filtrées (PCF doux) ; le volume d'ombre suit le vaisseau | Ombre du vaisseau, ombres des falaises sur la piste |
| Réflexions planaires | Miroirs avec effet de Fresnel, limités à deux surfaces : l'océan métallique et une bande vitrifiée sur la ligne droite de départ (rendue exactement plane pour l'accueillir). L'océan n'est calculé que dans la portion du tour où il est visible | Ligne droite de départ, océan entre 5 et 23 % du tour |
| Diffusion sous la surface | Approximation par shader : la lumière de l'étoile traverse les matières translucides et ressort teintée | Cristaux violets et végétation bioluminescente, en contre-jour |
| Particules | Deux systèmes à mémoire préallouée (un seul appel de rendu chacun) | Propulsion, poussière soulevée, étincelles et débris lors des chocs, explosion du boost, anneaux aux points de contrôle, tempête de poussières dans le désert et le canyon |
| Éclairage volumétrique | Rayons de l'étoile calculés à l'écran, faisceaux lumineux dans le canyon et la forêt de cristaux, brouillard en hauteur éclairé du côté de l'étoile | Face à l'étoile, dans le canyon |
| Flou de mouvement | Flou radial dont l'intensité dépend de la vitesse et du boost ; le centre de l'image reste net pour garder la trajectoire lisible | À haute vitesse |

### Profils

| | Performance | Équilibré | Ultra |
|---|---|---|---|
| Effets actifs | Textures, ciel HDR, diffusion sous la surface, particules | Tous sauf la SSAO | Tous |
| Taille des textures | 256 | 512 | 1024 |
| Ombres | — | 1024 | 2048 |
| Lissage (MSAA) | non | oui | oui |

Équilibré est le profil par défaut. La **résolution dynamique** baisse la définition sous 45 FPS et la remonte au-dessus de 57 FPS. Le lissage, la taille des textures et le détail du terrain s'appliquent au lancement suivant.

### Limites connues

- La SSAO travaille sur une image non lissée : de légers crénelages peuvent apparaître sur les arêtes en profil Ultra.
- Les rayons volumétriques sont calculés à l'écran : ils disparaissent quand l'étoile sort du champ.
- La diffusion sous la surface et le flou de mouvement sont des approximations, pas des simulations physiques.

## Commandes

| Action | Tactile | Clavier | Manette |
|---|---|---|---|
| Diriger | Glisser sur la moitié gauche (ou inclinaison, en option) | Q / A et D, ou flèches | Stick gauche |
| Accélérer | Automatique (option) ou bouton GAZ | Z / W ou ↑ | Gâchette droite ou A |
| Freiner | Bouton FREIN | S ou ↓ | Gâchette gauche |
| Dérapage | FREIN + virage | S + direction | — |
| Boost | Bouton BOOST | Espace | X ou RB |
| Pause | Bouton ⏸ | Échap | — |
| Recommencer | Menu pause | R | — |

## Structure du projet

```
index.html                 Page unique : HUD, commandes tactiles, menus, réglages
manifest.webmanifest       Manifeste PWA
sw.js                      Service worker (cache hors ligne)
css/style.css              Interface responsive
js/main.js                 Point d'entrée : scène, boucle, écrans, application des effets
js/config.js               Paramètres de jeu, liste des effets, profils, réglages sauvegardés
js/input.js                Clavier, manette, tactile, inclinaison
js/track.js                Circuit (et ligne droite plane)
js/terrain.js              Terrain, occlusion précalculée
js/ship.js                 Vaisseau et physique antigravitationnelle
js/camera.js               Caméra de poursuite
js/race.js                 Tours, points de contrôle, chronos
js/hud.js                  Affichage en course, mini-carte
js/noise.js                Bruits procéduraux
js/fx/textures.js          Textures procédurales, cartes de normales et de rugosité
js/fx/sky.js               Ciel HDR, brouillard en hauteur, ambiances par région
js/fx/sss.js               Diffusion sous la surface
js/fx/particles.js         Systèmes et émetteurs de particules
js/fx/decor.js             Roches, cristaux, végétation, faisceaux, miroirs, ombre de contact
js/fx/post.js              Post-traitement : SSAO, rayons volumétriques, flou, conversion sRGB
vendor/three.module.js     Three.js r149 (licence MIT, vendor/three.LICENSE)
vendor/jsm/                Modules complémentaires de three.js (post-traitement, Reflector)
icons/                     Icônes de l'application
```

## État des vérifications

Vérifié automatiquement dans Chromium avec un rendu logiciel (sans carte graphique) :

- aucune erreur JavaScript ni de compilation de shader, tous effets actifs ou coupés ;
- chaque effet rendu seul puis comparé à l'image sans effet ;
- trois tours au pilote automatique sans anomalie physique (hauteur de vol entre 1,17 et 1,57 m) ;
- changement de profil et d'effets à chaud ;
- réglages lisibles sur mobile, en portrait et en paysage.

Non vérifié :

- **la fluidité réelle** : le rendu de test passe par le processeur, ses temps d'image ne disent rien des performances sur une vraie carte graphique. Activez *Afficher les FPS* dans les réglages pour mesurer sur votre appareil ;
- le comportement sur de vrais téléphones Android et iPhone ;
- la manette et la direction par inclinaison.

## Feuille de route

- Tunnel extraterrestre et ligne droite finale spectaculaire (décors restants du circuit).
- Adversaires pilotés par l'IA, classement, progression.
- Profilage sur appareils réels et réglages fins par effet.

## Licences

Three.js et ses modules complémentaires sont distribués sous licence MIT (`vendor/three.LICENSE`). La licence du code du jeu reste à choisir par l'auteur du dépôt.
