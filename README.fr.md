<img src="assets/logo.svg" width="88" alt="Logo de Citizen Telemetry : un cadran laiton">

# Citizen Telemetry

**Tableau de bord en direct et panneaux de cockpit pour Star Citizen, sur votre PC et votre téléphone.**

[English](README.md) · [Français](README.fr.md) · [Feuille de route](ROADMAP.md) · [![Telemetry: LIVE 4.10 active](https://img.shields.io/badge/Telemetry%20%C2%B7%20LIVE%204.10-ACTIVE-2ea043)](ROADMAP.md#telemetry-status) · [![Telemetry: PTU 5.0 active](https://img.shields.io/badge/Telemetry%20%C2%B7%20PTU%205.0-ACTIVE-2ea043)](ROADMAP.md#telemetry-status) · [Outil de voix](https://github.com/sammgelfond/citizen-telemetry-voices) · [![Me soutenir sur Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20me-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/sammgelfond)

https://github.com/user-attachments/assets/d4108955-4509-4c8d-be7f-8c3f2d3e6972

Consultez les données de votre vaisseau, les instruments de vol, les boucliers, les systèmes, les armes et plus encore dans une application de bureau locale. Le serveur Python reçoit la télémétrie en gRPC ; le tableau de bord Svelte s’affiche dans une fenêtre native.

> **Compatibilité :** confirmée par l’utilisateur avec Star Citizen Live, build `13220821`. Une mise à jour du jeu peut modifier la compatibilité.

## Aperçu

Les captures montrent des données de démonstration.

| Tableau de bord | Édition de la disposition |
| --- | --- |
| ![Tableau de bord avec l’image du vaisseau, le train et le VTOL, et les jauges de carburant](screenshots/dashboard.png) | ![Édition de la disposition sur une grille de 12 colonnes](screenshots/dashboard-edit.png) |

| Panneaux Cockpit | Séquences et profils par vaisseau |
| --- | --- |
| ![Panneaux Cockpit du vaisseau piloté, avec touches et voyants d’état](screenshots/cockpit.png) | ![Éditeur de bouton séquence et choix du profil par vaisseau](screenshots/cockpit-sequence.png) |

| Alertes sonores | Règle d’alerte |
| --- | --- |
| ![Alertes sonores et profils enregistrés](screenshots/sound-alerts.png) | ![Une alerte qui parle : la phrase Gear down avec la voix de Heart, après un carillon cockpit](screenshots/sound-alert-rule.png) |

| HUDs par-dessus le jeu | Journal de bord |
| --- | --- |
| ![L’onglet HUDS : un HUD FLIGHT transparent, la touche des HUDs et les HUDs prêts à l’emploi](screenshots/huds.png) | ![Le LOGBOOK : chaque session lue dans les journaux du jeu, avec les totaux](screenshots/logbook.png) |

## Fonctionnalités

- Consultez l’état du vaisseau, les données de vol, les boucliers, le train d’atterrissage, les armes et d’autres données télémétriques.
- Cliquez sur **EDIT LAYOUT** pour placer les cartes où vous voulez sur une grille de 12 colonnes, les redimensionner librement, en ajouter ou en retirer ; la disposition est enregistrée sur votre ordinateur.
- Passez le tableau de bord de **SHIP** à **ON FOOT**. La vue ON FOOT n’affiche que ce qui sert hors d’un siège (votre santé, l’oxygène, la faim et la soif, l’environnement, les missions et l’activité récente), avec sa propre disposition. Avec **AUTO** coché, elle bascule toute seule quand vous vous levez ou vous asseyez. Sur un écran tactile, vous pouvez aussi glisser le doigt de côté.
- Cliquez sur **⛶ FULL SCREEN** pour afficher le tableau de bord seul sur tout l’écran, comme les pages du COCKPIT.
- Appuyez sur **F11** (ou cliquez sur **⛶ F11** en haut à droite) pour mettre n’importe quelle fenêtre de l’application en plein écran, sans barre de titre ; **F11** ou **Échap** la remet comme avant. Chaque fenêtre se rouvre là où vous l’aviez laissée, en plein écran si elle l’était.
- Créez des alertes sonores à partir des valeurs télémétriques et des événements du jeu, avec répétition et volume par alerte. Tapez dans le champ de recherche de la liste pour trouver une valeur rapidement.
- Faites parler une alerte au lieu d'un bip : choisissez une des 49 phrases prêtes (« Shields down », « Fuel low », « Gear down »…) avec trois voix, seule, après un carillon cockpit ou façon radio. Il vous faut une autre phrase ? Créez-la avec **[Citizen Telemetry Voices](https://github.com/sammgelfond/citizen-telemetry-voices)**, un outil compagnon gratuit avec les mêmes voix : un clic et elle apparaît sous **MY LINES**.
- Enregistrez et rechargez des profils d’alertes.
- Cliquez sur **⧉ OPEN … IN NEW WINDOW** pour ouvrir un onglet dans sa propre fenêtre, par exemple le COCKPIT sur un second écran. Seule la fenêtre principale s’ouvre au lancement ; une fenêtre détachée se rouvre là où vous l’aviez laissée.
- Créez vos propres panneaux de boutons dans l’onglet **COCKPIT** : chaque bouton appuie sur une de vos touches Star Citizen (appui court ou maintenu, avec Ctrl/Maj/Alt) et s’allume selon l’état réel du jeu, par exemple LANDING GEAR s’allume quand le train est sorti et clignote pendant qu’il bouge.
- Choisissez la touche d’un bouton avec **FROM GAME KEYBINDS** au lieu de l’appuyer : l’application lit les touches que vous avez changées dans Star Citizen (`actionmaps.xml`, LIVE ou PTU, en lecture seule) et complète avec les touches par défaut du jeu lui-même, lues dans son `Data.p4k`. Vérifiez-les dans **Options → Keybindings** si une touche semble fausse. Les touches que l’application ne peut pas envoyer (boutons de souris, doubles appuis) sont listées mais grisées.
- Faites appuyer un bouton du COCKPIT sur plusieurs touches à la suite : choisissez **SEQUENCE** dans ses réglages et ajoutez jusqu’à 10 étapes, chacune avec une touche, un appui court ou maintenu, et une attente avant la suivante (10 secondes au total au maximum). La première touche met Star Citizen au premier plan (depuis le téléphone, le jeu doit déjà être au premier plan) ; si vous passez à une autre fenêtre pendant la séquence, elle s’arrête au lieu d’y taper. Appuyez de nouveau sur le bouton pour l’arrêter. Envoyer plusieurs touches avec un seul appui peut tomber sous les règles de CIG sur l’automatisation : à utiliser à votre discrétion.
- Donnez à un vaisseau ses propres panneaux COCKPIT : dans l’éditeur, choisissez **+ MARAUDER ONLY** (avec le nom de votre vaisseau) pendant que vous le pilotez. L’application passe sur les panneaux de ce vaisseau chaque fois que vous le pilotez, et utilise les panneaux **ALL SHIPS** pour tous les autres.
- Concevez dans l’éditeur des panneaux COCKPIT, disposés de la même façon sur le PC et le téléphone :
  - n’importe quelle carte du DASHBOARD, à la taille voulue ;
  - commandes : interrupteurs, boutons à capot, anneaux à maintenir, basculeurs, boutons rotatifs, sélecteurs 3 positions et pavés de touches ;
  - écrans qui affichent une valeur du jeu en nombre, barre, cadran ou voyant, colorés selon des seuils que vous choisissez ;
  - cadres, textes et images ;
  - jusqu’à 6 pages par panneau, avec des thèmes et vos propres couleurs.
  Partez d’un panneau tout prêt (FLIGHT, COMBAT, SYSTEMS) ou de la galerie **INSERT** : glissez un widget sur la grille, et ramenez-le sur INSERT pour le supprimer. Enregistrez vos propres widgets comme modèles, et partagez un panneau entier sous forme de fichier avec **EXPORT** et **+ PANEL → IMPORT FROM FILE**.
- Lisez dans la carte FUEL combien de temps votre hydrogène tiendra au rythme actuel, et combien de sauts quantiques comme le dernier le réservoir permet encore.
- Voyez votre vrai vaisseau vu de dessus dans les cartes SHIELDS et SHIP & SYSTEMS, teinté aux couleurs de l’application ; dans SHIELDS, il passe au vert, à l’ambre ou au rouge selon le niveau des boucliers. Les images viennent de [FleetYards.net](https://fleetyards.net). Si un vaisseau affiche une mauvaise image ou aucune, cliquez sur **⚙ SETTINGS → CLEAR CACHE**.
- Retrouvez chaque session dans l’onglet **LOGBOOK** : quand et combien de temps vous avez joué, les vaisseaux pilotés et perdus, vos missions et leur issue, les sauts quantiques, et ce que vous avez acheté et vendu aux terminaux, avec les totaux en haut et une note à vous sur chaque session. L’application les lit dans les journaux du jeu (`Game.log` et `logbackups`, en lecture seule), sessions passées comprises : le carnet est rempli dès le premier lancement. Filtrez par branche (LIVE, PTU…) ; les sessions qui ne sont jamais entrées dans l’univers sont masquées, sauf si vous les demandez. Les récompenses de mission en aUEC ne sont pas dans les journaux du jeu.
- Suivez vos missions dans la carte MISSIONS : l’application lit le `Game.log` du jeu (en lecture seule) et affiche la mission que vous suivez le plus probablement, avec ses objectifs et le descriptif du jeu, puis vos autres missions en cours.
- Voyez les vrais noms de votre vaisseau et de vos armes, et les caractéristiques du vaisseau (carrière et rôle, équipage, taille, vitesses, contenance des réservoirs) dans les cartes SHIP, FLIGHT, FUEL et WEAPONS. L’application les lit dans le `Data.p4k` du jeu sur votre PC ; après une mise à jour, **⚙ SETTINGS → RELOAD GAME DATA** les relit.
- Choisissez l’apparence de toute l’application dans **⚙ SETTINGS → THEME** : BRASS (par défaut), cinq autres thèmes sombres et deux clairs. Le téléphone suit le PC.
- En option, enregistrez les changements de télémétrie dans des fichiers JSONL horodatés.
- Utilisez un téléphone Android sur le même Wi-Fi comme second écran : cliquez sur **PHONE**, activez l’accès et scannez le QR code. Le téléphone affiche le tableau de bord, vos boutons COCKPIT et le LOGBOOK. Voir [Accès depuis le téléphone](#accès-depuis-le-téléphone).

L’API de télémétrie est **en lecture seule**. L’onglet COCKPIT ne s’en sert pas pour piloter le jeu : il met la fenêtre de Star Citizen au premier plan et simule la touche que vous avez configurée dans le jeu, comme le ferait votre clavier. Le mieux est de jouer en fenêtre sans bordure avec l’application sur un second écran. Si Star Citizen tourne en administrateur, lancez l’application de la même façon, sinon Windows bloque la touche. L’API ne fournit ni le nombre de munitions ni l’historique des tirs.

## État des fonctionnalités

Ce que le jeu envoie aujourd’hui décide de ce qui s’affiche. Vérifié sur Star Citizen LIVE, build `13220821` :

| Marche | Fonctionnalité |
| --- | --- |
| ✅ | Instruments de vol : vitesse, vitesse verticale, G, altitude, cap, boost, densité de l’air |
| ✅ | Train d’atterrissage et VTOL, systèmes du vaisseau, énergie, carburant et carburant quantique, armes, leurres et brouilleurs |
| ✅ | À pied : constantes du pilote (santé, oxygène, faim, soif, température), environnement, activité récente |
| ✅ | Missions et LOGBOOK (depuis `Game.log`), vrais noms des vaisseaux et des armes, caractéristiques des vaisseaux (depuis `Data.p4k`) |
| ✅ | Boutons et panneaux COCKPIT, raccourcis du jeu, alertes sonores, téléphone, plein écran, thèmes |
| ⏳ | **Boucliers** : la carte SHIELDS, la barre de bouclier de SHIP & SYSTEMS, la teinte du vaisseau selon le bouclier, les alertes et écrans de bouclier restent vides |
| ⏳ | **Coque** : la barre de coque de SHIP & SYSTEMS, les alertes et écrans de coque restent vides |
| ⏳ | **Mode NAV / SCM** : pas de badge de mode dans FLIGHT, et le cadran de vitesse ne peut pas suivre le mode ; un interrupteur NAV MODE envoie toujours sa touche mais son voyant reste éteint |
| ❌ | Nombre de munitions et historique des tirs : la télémétrie ne les fournit pas |

⏳ veut dire que l’application est prête mais que le jeu n’envoie pas encore ces valeurs : elles s’afficheront d’elles-mêmes si un patch les ajoute. Ce tableau est revérifié après chaque patch du jeu.

## Installation et lancement

**Prérequis :** Windows 10 ou 11. Rien d’autre à installer.

1. Téléchargez `CitizenTelemetry-VERSION-setup.exe` dans les [releases](../../releases) et lancez-le. La première fois, Windows SmartScreen peut dire qu’il ne connaît pas l’application (elle n’est pas signée) : cliquez sur **Informations complémentaires**, puis **Exécuter quand même**. Il installe pour votre compte Windows seulement (sans administrateur), dans `%LOCALAPPDATA%\Programs\CitizenTelemetry`, ajoute Citizen Telemetry au menu Démarrer et, si vous laissez la case cochée, sur le bureau. Désinstallez-le depuis **Paramètres → Applications** de Windows ; vos réglages restent.
2. Lancez **Citizen Telemetry** depuis son raccourci. La première fois, un écran d’accueil vérifie que le jeu est trouvé et que sa télémétrie répond, et propose d’appairer un téléphone ; **SKIP** le ferme (**⚙ SETTINGS → HELP → WELCOME SCREEN** le réaffiche).

**Vous préférez ne rien installer ?** Téléchargez plutôt `CitizenTelemetry-VERSION-windows.zip`, décompressez-le où vous voulez (pas dans `Program Files`) et double-cliquez sur `CitizenTelemetry.exe`. Les deux se mettent à jour de la même façon.

3. Activez la télémétrie du jeu (voir ci-dessous), puis entrez dans le jeu. Les données sont généralement disponibles après l’apparition de votre personnage.

### Activer la télémétrie du jeu

Le jeu n’envoie aucune télémétrie tant qu’elle n’est pas activée, et la méthode dépend de la branche :

- **LIVE :** dans PowerShell, lancez cette commande une seule fois, puis fermez et rouvrez le RSI Launcher (seuls les programmes lancés après la voient) :

  ```powershell
  setx GRPC_CLIENT_SERVER_ENABLED true
  ```

  Pour la désactiver : `[Environment]::SetEnvironmentVariable("GRPC_CLIENT_SERVER_ENABLED", $null, "User")`, puis rouvrez le launcher.
- **PTU :** ajoutez cette ligne dans `StarCitizen\PTU\user.cfg` (créez le fichier s’il n’existe pas) :

  ```text
  server.game.telemetry.enabled=1
  ```

- **Star Citizen 5.0 et après :** activez **Game Telemetry** dans les options du jeu (Local Services) et laissez **Local Services Access** sur **Local Only** (le téléphone passe par votre PC). Le jeu crée alors une **passphrase** que les applications doivent envoyer. Citizen Telemetry la lit seule dans les réglages du jeu à chaque connexion : rien à copier. Si elle n’y arrive pas, collez-la dans **⚙ SETTINGS → TELEMETRY**. Après **Regenerate** dans le jeu, l’application réessaie seule.

Ces réglages appartiennent au jeu, pas à cette application, et un patch peut les changer. Si l’application indique « No gRPC server responded » alors que vous êtes en jeu, regardez les notes de patch ou les [issues](../../issues).

**Mises à jour :** l’application trouve toute seule les nouvelles versions, les télécharge en arrière-plan et les vérifie, puis affiche **INSTALL & RESTART** en haut. Rien n’est installé tant que vous ne cliquez pas ; l’application se ferme alors, met la nouvelle version en place et se rouvre. Vos réglages (gardés dans `%LOCALAPPDATA%\CitizenTelemetry`) et les fichiers de son dossier `config\saves` sont conservés. **⚙ SETTINGS → UPDATES** permet de couper la vérification automatique ou de vérifier tout de suite. Pour mettre à jour à la main, décompressez la nouvelle version et supprimez l’ancien dossier (gardez son `config\saves` si vous y avez exporté des profils d’alertes, des modèles ou des panneaux).

Par défaut, l’application se connecte à `127.0.0.1:2942`. Vous pouvez saisir une autre adresse dans l’application ou la passer au lancement :

```powershell
.\CitizenTelemetry.exe --address 127.0.0.1:2942
```

### Lancer depuis les fichiers sources

Avec Python 3.15 et son lanceur (`py`) : téléchargez ou clonez ce dépôt, double-cliquez sur `installer.bat`, puis sur `lancer.bat`. Ou dans PowerShell, depuis le dossier du dépôt :

```powershell
py -3.15 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app\telemetry_app.py
```

## Accès depuis le téléphone

1. Dans l’application, cliquez sur **PHONE** (en haut à droite), puis sur **TURN ON**.
2. Cliquez sur **PAIR A PHONE** et scannez le QR code avec l’appareil photo du téléphone, ou ouvrez l’adresse affichée dans Chrome sur le téléphone et tapez le code à 6 chiffres.
3. Le téléphone reste appairé. Vous pouvez le retirer à tout moment depuis le même panneau.

La première fois, Windows demande si Citizen Telemetry (Python, depuis les fichiers sources) peut utiliser le réseau : autorisez-le sur les **réseaux privés** uniquement. Le téléphone et le PC doivent être sur le même Wi-Fi, et le profil de ce réseau doit être **Privé** dans les paramètres de Windows. Si le PC a plusieurs adresses (par exemple avec un VPN), choisissez celle de votre Wi-Fi (en général `192.168…`).

Depuis le téléphone, vous pouvez consulter la télémétrie et appuyer sur les boutons du COCKPIT. Les panneaux, les alertes et la connexion à la télémétrie ne se modifient que sur le PC. Un bouton du téléphone n’appuie sur sa touche que si Star Citizen est la fenêtre active sur le PC ; il ne met jamais le jeu au premier plan.

## Confidentialité et sécurité

- Le serveur de télémétrie écoute sur `127.0.0.1` par défaut. Gardez-le en local et ne l’exposez pas à votre réseau.
- Les fichiers audio, règles d’alerte et dispositions du tableau de bord sont enregistrés sur votre ordinateur (dans `%LOCALAPPDATA%\CitizenTelemetry`) et restaurés à chaque lancement.
- L’onglet COCKPIT n’envoie que les touches enregistrées sur ses boutons, et uniquement à la fenêtre de Star Citizen.
- L’application lit certains fichiers de Star Citizen sans jamais les modifier : vos touches (`actionmaps.xml`), les journaux du jeu (`Game.log` et ses `logbackups`) pour les missions et le LOGBOOK, et `Data.p4k` pour les touches par défaut, les descriptifs de mission, les noms et les caractéristiques des vaisseaux. Ce qu’elle lit reste sur votre PC (en cache dans `%LOCALAPPDATA%\CitizenTelemetry\game-data` ; le LOGBOOK dans `logbook.json`, au même endroit). Le LOGBOOK ne garde jamais votre pseudo, vos identifiants de joueur ni les adresses de serveur que le journal contient aussi.
- L’accès depuis le téléphone est désactivé tant que vous ne l’activez pas. Il écoute alors sur le port 2950 de votre réseau local, ne répond qu’aux appareils qui ont une adresse privée (réseau local), et seulement aux téléphones appairés avec un code à usage unique qui expire au bout de 5 minutes ; seule une empreinte de la clé de chaque téléphone est enregistrée. La connexion se fait en HTTP simple sur votre Wi-Fi : utilisez-la sur un réseau de confiance, et désactivez-la quand vous n’en avez pas besoin.
- Images des vaisseaux : l’application télécharge la liste publique des vaisseaux de FleetYards.net environ une fois par semaine, et la vue de dessus d’un vaisseau la première fois que vous le pilotez, puis les garde dans `%LOCALAPPDATA%\CitizenTelemetry\ship-images`. Ces requêtes ne contiennent rien sur vous. Pour rester entièrement hors ligne, cliquez sur **⚙ SETTINGS** et décochez **SHIP IMAGES**.
- Mises à jour : l’application empaquetée demande à GitHub (`api.github.com`, puis les serveurs de téléchargement de GitHub) les versions de ce projet au lancement et toutes les 6 heures. Ces requêtes ne contiennent rien sur vous, et un téléchargement n’est installé que quand vous cliquez sur **INSTALL & RESTART**, après avoir vérifié que son empreinte SHA-256 est celle publiée par GitHub. Pour couper, cliquez sur **⚙ SETTINGS** et décochez-la sous **UPDATES**.
- L’enregistrement est désactivé jusqu’à ce que vous choisissiez **⚙ SETTINGS → HELP → RECORD TELEMETRY**. Les journaux peuvent contenir votre solde aUEC, le nom du vaisseau et des identifiants fournis par le jeu ; gardez-les privés.

## Dépannage

- **L’application se ferme tout de suite ou affiche une fenêtre vide sous Windows 10 :** installez le **Microsoft Edge WebView2 Runtime**, gratuit, depuis le site de Microsoft (Windows 11 l’a déjà).
- **Windows dit avoir protégé votre PC :** l’application n’est pas signée. Cliquez sur **Informations complémentaires**, puis **Exécuter quand même**.
- **Python est introuvable** (fichiers sources seulement) : installez Python 3.15 avec le lanceur Python, puis relancez `installer.bat`.
- **Aucune télémétrie ne s’affiche :** vérifiez que la télémétrie est activée pour votre branche ([Activer la télémétrie du jeu](#activer-la-télémétrie-du-jeu)), que le launcher a été rouvert après `setx`, que l’adresse est `127.0.0.1:2942`, et que votre personnage est apparu.
- **Le téléphone ne se connecte pas :** vérifiez que les deux appareils sont sur le même Wi-Fi (pas en données mobiles ni sur un réseau invité), que le profil Wi-Fi est Privé dans Windows, et que Citizen Telemetry (ou Python) est autorisé sur les réseaux privés dans le pare-feu Windows. Mettez en pause tout VPN sur le téléphone.
- **La fenêtre ne s’ouvre pas :** un message indique ce qui ne va pas, et le détail est dans `logs\app.log` à côté de `CitizenTelemetry.exe`. Depuis les fichiers sources, lancez `lancer.bat` depuis un terminal pour voir l’erreur.

## Développement

Le tableau de bord compilé est fourni dans `web/dist`. Node.js est uniquement nécessaire pour modifier l’interface web :

```powershell
cd .\web
npm.cmd install
npm.cmd run check
npm.cmd test
npm.cmd run build
cd ..
```

Lancez les tests Python avec :

```powershell
.\.venv\Scripts\python.exe -m unittest
```

Construisez `CitizenTelemetry.exe`, son zip et, quand [Inno Setup 6](https://jrsoftware.org/isinfo.php) est installé (`winget install JRSoftware.InnoSetup`), son installateur (il faut `requirements-dev.txt` dans `.venv`) depuis Git Bash :

```bash
tools/build_exe.sh OUT_DIR
```

GitHub lance ces vérifications à chaque push. `tools/perf` mesure le travail de la page et sa mémoire avec un faux jeu (voir son README).

## Partager vos panneaux

Les joueurs partagent leurs panneaux COCKPIT dans les [discussions Panels](../../discussions/categories/panels).

- **Pour en installer un :** téléchargez son fichier, puis dans l’éditeur du COCKPIT cliquez sur **+ PANEL → IMPORT FROM FILE** et **DONE**. Vérifiez ses touches avant de voler : elles peuvent différer de vos propres raccourcis.
- **Pour partager le vôtre :** cliquez sur **EXPORT** dans l’en-tête du panneau (le fichier va dans `config\saves\panels`), puis [ouvrez une discussion](../../discussions/new?category=panels) et joignez le fichier avec une capture (formulaire en anglais, mais vous pouvez écrire en français).

## Signaler un bug ou proposer une idée

- **Un bug ou une idée :** [ouvrez une issue](../../issues/new/choose) et choisissez **Bug report** ou **Idea or request** (formulaires en anglais, mais vous pouvez écrire en français). Le formulaire demande ce qui aide : votre version (**⚙ SETTINGS → UPDATES**), où ça se passe et comment le reproduire. Joignez le fichier de diagnostic de **⚙ SETTINGS → HELP → SAVE DIAGNOSTIC FILE** : il contient le journal et l’état de l’application, sans votre nom d’utilisateur Windows, le nom du PC ni vos adresses. Cachez votre nom d’utilisateur Windows et votre pseudo dans les captures.
- **Ce qui a changé à chaque version :** [CHANGELOG.md](CHANGELOG.md) (en anglais).
- **Ce qui est prévu :** [ROADMAP.md](ROADMAP.md) (en anglais).
- **Un problème de sécurité :** signalez-le en privé, comme l’explique [SECURITY.md](SECURITY.md), et non dans une issue publique.

## Soutenir le projet

Citizen Telemetry est gratuit et le restera, sans fonctions payantes. Si l’application rend vos vols meilleurs, vous pouvez [m’offrir un café sur Ko-fi](https://ko-fi.com/sammgelfond) : ça aide à la maintenir après chaque patch.

[![M’offrir un café sur Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/sammgelfond)

## Licence

Citizen Telemetry est gratuit à télécharger et à utiliser pour un usage personnel et non commercial. Ce n’est pas un logiciel open source, mais vous pouvez le modifier et partager gratuitement votre version modifiée, à condition de garder la licence, de citer le projet d’origine avec un lien vers ce dépôt, d’indiquer qu’il s’agit d’une version modifiée et de ne jamais l’utiliser à des fins commerciales (pas de vente, pas d’accès payant, pas de produit ou service payant). Si vous publiez des modifications, l’auteur peut les reprendre dans l’application officielle. Voir [LICENSE](LICENSE) pour les conditions exactes. Les bibliothèques tierces gardent leurs propres licences : voir [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Ce projet communautaire indépendant n’est pas affilié à Cloud Imperium Games.
