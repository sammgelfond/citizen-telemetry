<img src="assets/logo.svg" width="88" alt="Logo de Citizen Telemetry : un cadran laiton">

# Citizen Telemetry

**Tableau de bord en direct et panneaux de cockpit pour Star Citizen, sur votre PC et votre téléphone.**

[English](README.md) · [Français](README.fr.md) · [Site](https://sammgelfond.github.io/citizen-telemetry/) · [Feuille de route](ROADMAP.md) · [![Telemetry: LIVE 5.0 active](https://img.shields.io/badge/Telemetry%20%C2%B7%20LIVE%205.0-ACTIVE-2ea043)](ROADMAP.md#telemetry-status) · [![Téléchargements](https://img.shields.io/github/downloads/sammgelfond/citizen-telemetry/total?label=T%C3%A9l%C3%A9chargements&color=2ea043)](https://github.com/sammgelfond/citizen-telemetry/releases) · [Outil de voix](https://github.com/sammgelfond/citizen-telemetry-voices) · [X](https://x.com/CitizenTelemApp) · [TikTok](https://www.tiktok.com/@citizentelemetry) · [![Me soutenir sur Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20me-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/sammgelfond)

[![Voir la vidéo : Citizen Telemetry en 48 secondes](screenshots/video.png)](https://youtu.be/uQ0nOKeJuWk)

**[▶ Voir la vidéo (48 secondes, avec le son, en anglais)](https://youtu.be/uQ0nOKeJuWk)**

Consultez les données de votre vaisseau, les instruments de vol, les boucliers, les systèmes, les armes et plus encore dans une application de bureau locale. Écrite en Rust (Tauri), elle reçoit la télémétrie du jeu en gRPC ; le tableau de bord Svelte s’affiche dans une fenêtre native.

> **Compatibilité :** Star Citizen LIVE 5.0 demande Citizen Telemetry **2.0.0 ou plus récent** : depuis la 5.0, le jeu exige une passphrase que les anciennes versions n’envoient pas. Une mise à jour du jeu peut modifier la compatibilité.

## Aperçu

Les captures montrent des données de démonstration.

| Tableau de bord | Édition de la disposition |
| --- | --- |
| ![Le tableau de bord : le vaisseau au milieu de ses quatre boucliers, les instruments de vol, le carburant, l’énergie, les armes, les missions et la session](screenshots/dashboard.png) | ![Édition de la disposition, avec les dispositions toutes prêtes et les cartes sur une grille de 12 colonnes](screenshots/dashboard-edit.png) |

| STARFIGHTER, un tableau de bord pour commencer | FAST JET, un autre |
| --- | --- |
| ![Le tableau de bord STARFIGHTER : le vaisseau en 3D dans ses boucliers, entre les écrans d’un vaisseau de Star Citizen](screenshots/dashboard-starfighter.png) | ![Le tableau de bord FAST JET : trois écrans d’avion de chasse, avec des noms à presser sur les bords, sous ses voyants](screenshots/dashboard-fast-jet.png) |

| Panneaux Cockpit | Séquences et profils par vaisseau |
| --- | --- |
| ![Le panneau tout prêt COMPLETE : des tuiles avec leur touche et l’état du jeu, à côté de cartes du tableau de bord](screenshots/cockpit.png) | ![Éditeur de bouton séquence et choix du profil par vaisseau](screenshots/cockpit-sequence.png) |

| L’aspect STARFIGHTER pour le COCKPIT | L’aspect FAST JET |
| --- | --- |
| ![Le panneau tout prêt STARFIGHTER : le vaisseau en 3D au milieu, les boutons autour, en verre comme les écrans d’un vaisseau de Star Citizen](screenshots/cockpit-starfighter.png) | ![Le panneau tout prêt FAST JET : un écran d’avion de chasse de chaque côté, et les boutons entre les deux](screenshots/cockpit-fast-jet.png) |

| La galerie | Des HUDs prêts à l’emploi |
| --- | --- |
| ![La GALLERY : nos panneaux de cockpit, chacun avec son image et à quoi il sert](screenshots/gallery.png) | ![Les HUDs de la GALLERY, chacun dessiné avec des valeurs inventées](screenshots/gallery-huds.png) |

| Des titres par-dessus le jeu | Créez votre thème |
| --- | --- |
| ![TITLES dans l’onglet HUDS : le nom du lieu atteint sur l’image de l’écran, et les quatre styles](screenshots/titles.png) | ![Le THEME MAKER : les couleurs d’un côté, le tableau de bord qui les porte de l’autre](screenshots/theme-maker.png) |

| Alertes sonores | Règle d’alerte |
| --- | --- |
| ![ALERTS & SOUNDS : les alertes du joueur, l’éditeur, et les alertes prêtes à ajouter](screenshots/sound-alerts.png) | ![Une alerte qui parle : la phrase Gear down avec la voix de Heart, après un carillon cockpit](screenshots/sound-alert-rule.png) |

| Tableau de bord, style BRIDGE | Statistiques du journal de bord |
| --- | --- |
| ![Le style BRIDGE : le vol dans un bandeau en haut, une carte NOW pour l’atterrissage, la carte du système, le vaisseau dans ses boucliers](screenshots/dashboard-bridge.png) | ![LOGBOOK STATS : heures par semaine, vaisseaux les plus pilotés, missions réussies et échouées](screenshots/logbook-stats.png) |

| HUDs par-dessus le jeu | Journal de bord |
| --- | --- |
| ![L’onglet HUDS : l’écran avec quatre HUDs en place, leur liste, et les façons d’en ajouter un](screenshots/huds.png) | ![Le LOGBOOK : chaque session lue dans les journaux du jeu, avec les totaux](screenshots/logbook.png) |

| Blueprints : quoi fabriquer, et où miner |
| --- |
| ![TO CRAFT, dans l’onglet BLUEPRINTS : les matériaux de trois blueprints, les lieux où les miner, et une recette avec une barre de qualité par matériau](screenshots/blueprints.png) |

| Commerce, avec les prix d’UEX | Routes commerciales |
| --- | --- |
| ![L’onglet TRADE : ce que vous pouvez acheter et vendre sur place, les meilleurs chargements, le carburant et les vaisseaux à louer](screenshots/trade.png) | ![TRADE ROUTES, en aller-retour : quoi emporter vers chaque lieu, quoi ramener, et le total](screenshots/trade-routes.png) |

## Fonctionnalités

- Consultez l’état du vaisseau, les données de vol, les boucliers, le train d’atterrissage, les armes et d’autres données télémétriques.
- Cliquez sur **EDIT LAYOUT** pour façonner le tableau de bord : partez de **STANDARD**, **COMBAT**, **MINIMAL** ou **CLASSIC**, placez les cartes où vous voulez sur une grille de 12 colonnes, redimensionnez-les, ajoutez-en ou retirez-en, et changez leur aspect avec **⋯** (cadran ou nombre, anneaux ou barres…). **UNDO** annule n’importe quel changement, **FIT TO WINDOW** répartit la hauteur pour ne rien faire défiler, et **SAVE AS MINE** garde la vôtre. **EXPORT** met votre disposition dans un fichier pour un autre joueur, qui l’ouvre avec **IMPORT…**.
- Envie d’un autre tableau de bord ? **DASHBOARDS ▾** passe d’**ORIGINAL** à **BRIDGE** ou aux vôtres. BRIDGE a le vol dans un bandeau en haut, et une carte **NOW** qui suit le moment (un combat, un saut, un atterrissage, votre prochain objectif). Chacun garde sa propre disposition. Une tablette ou un autre PC suit votre choix entre les deux ; un petit téléphone affiche ORIGINAL.
- Créez vos propres tableaux de bord, jusqu’à 16, pour le vaisseau ou à pied : partez d’un vide ou d’un de nos neuf dans la **GALLERY**, et disposez-le comme un HUD, avec **EDIT**. Des écrans d’avion de chasse (**FAST JET**) ou de vaisseau de Star Citizen (**STARFIGHTER**) changent de page quand vous appuyez sur un nom au bord, ou tout seuls si vous l’activez : sous le feu, en panne, en saut, près du sol. Votre vaisseau y est en 3D. Ils ne font qu’afficher : les touches restent dans le COCKPIT. Les téléphones et tablettes les ont aussi, chacun avec son choix.
- Repérez d’un coup d’œil ce qui demande votre attention : le cadre d’une carte passe à l’orange puis au rouge quand la coque, les boucliers, le carburant ou le boost sont bas, ou pour une alerte d’un système ou un signe vital.
- Sachez où vous êtes avec la carte **MAP** : votre système en 3D, votre lieu, votre saut en direct, et un drapeau là où une mission vous envoie. Cliquez sur un lieu pour sa distance, zoomez à la molette, regardez Stanton, Pyro ou Nyx. Ajoutez-la avec **EDIT LAYOUT → + ADD CARD** ; elle va aussi dans le cockpit, les HUDs et sur le téléphone. Deux styles dans **⚙ SETTINGS → APPEARANCE**.
- Passez le tableau de bord de **SHIP** à **ON FOOT**. La vue ON FOOT n’affiche que ce qui sert hors d’un siège (votre santé, l’oxygène, la faim et la soif, l’environnement, les missions et l’activité récente), avec sa propre disposition. Avec **AUTO** coché, elle bascule toute seule quand vous vous levez ou vous asseyez. Sur un écran tactile, vous pouvez aussi glisser le doigt de côté.
- Cliquez sur **⛶ FULL SCREEN**, dans la barre du haut, pour afficher le tableau de bord seul sur tout l’écran. Il fait de même pour les pages du COCKPIT.
- Appuyez sur **F11** pour mettre n’importe quelle fenêtre de l’application en plein écran, sans barre de titre ; **F11** ou **Échap** la remet comme avant. Chaque fenêtre se rouvre là où vous l’aviez laissée, en plein écran si elle l’était.
- Affichez des **HUDs** par-dessus le jeu : des fenêtres transparentes que la souris traverse. Dans l’onglet **HUDS**, **ADD A HUD → ★ FROM THE GALLERY** en a 19 à nous (FLIGHT, COMBAT, QUANTUM, LANDING, ON FOOT, MISSION, MAP…), avec leur image. Ou créez le vôtre, décidez quand il s’affiche, et placez-le avec **MOVE HUDS**. Star Citizen doit être en mode de fenêtre **Borderless**.
- Voyez le nom du lieu où vous arrivez, ou du vaisseau où vous montez, quelques secondes par-dessus le jeu : **TITLES**, dans l’onglet **HUDS**. Et ce que vous gagnez : l’argent et les objets d’une mission, un plan reçu. Quatre styles, six sons ou le vôtre, et ce qui est bas dans ce vaisseau. Désactivé tant que vous ne l’activez pas.
- Ajoutez en un clic une des douze alertes toutes prêtes (boucliers bas, carburant bas, train sorti, oxygène bas…), ou créez des alertes sonores à partir des valeurs télémétriques et des événements du jeu, avec répétition et volume par alerte. Tapez dans le champ de recherche de la liste pour trouver une valeur rapidement.
- Faites parler une alerte au lieu d'un bip : choisissez une des 49 phrases prêtes (« Shields down », « Fuel low », « Gear down »…) avec trois voix, seule, après un carillon cockpit ou façon radio. Il vous faut une autre phrase ? Créez-la avec **[Citizen Telemetry Voices](https://github.com/sammgelfond/citizen-telemetry-voices)**, un outil compagnon gratuit avec les mêmes voix : un clic et elle apparaît sous **MY LINES**.
- Entendez votre hauteur quand vous descendez vous poser, avec **LANDING CALLS**, dans **ALERTS & SOUNDS** : de 100 m à 5 m, en anglais, avec « Check gear », « Too fast » et « Pull up » quand il le faut, puis « Touchdown ». Désactivé tant que vous ne l’activez pas.
- Enregistrez et rechargez des profils d’alertes, et coupez tous les sons d’un coup avec **SOUNDS ON**.
- Cliquez sur **⧉**, à côté des onglets, pour ouvrir l’onglet affiché dans sa propre fenêtre, par exemple le COCKPIT sur un second écran. Seule la fenêtre principale s’ouvre au lancement ; une fenêtre détachée se rouvre là où vous l’aviez laissée.
- Créez vos propres panneaux de boutons dans l’onglet **COCKPIT** : chaque bouton appuie sur une de vos touches Star Citizen (appui court ou maintenu, avec Ctrl/Maj/Alt) et s’allume selon l’état réel du jeu, par exemple LANDING GEAR s’allume quand le train est sorti et clignote pendant qu’il bouge.
- Choisissez la touche d’un bouton avec **FROM GAME** au lieu de l’appuyer : l’application lit les touches que vous avez changées dans Star Citizen (`actionmaps.xml`, LIVE ou PTU, en lecture seule) et complète avec les touches par défaut du jeu lui-même, lues dans son `Data.p4k`. Vérifiez-les dans **Options → Keybindings** si une touche semble fausse. Les touches que l’application ne peut pas envoyer (boutons de souris) sont listées mais grisées. Un double appui dans le jeu (affiché **×2**) marche aussi : un appui sur le bouton envoie les deux. Si un bouton tout prêt a encore la touche par défaut du jeu et que vous l’avez changée, le COCKPIT le signale : **USE MY KEYS** met la vôtre.
- Faites appuyer un bouton du COCKPIT sur plusieurs touches à la suite : choisissez **SEQUENCE** dans ses réglages et ajoutez jusqu’à 10 étapes, chacune avec une touche, un appui court ou maintenu, et une attente avant la suivante (10 secondes au total au maximum). La première touche met Star Citizen au premier plan (depuis le téléphone, le jeu doit déjà être au premier plan) ; si vous passez à une autre fenêtre pendant la séquence, elle s’arrête au lieu d’y taper. Appuyez de nouveau sur le bouton pour l’arrêter. Envoyer plusieurs touches avec un seul appui peut tomber sous les règles de CIG sur l’automatisation : à utiliser à votre discrétion.
- Laissez un bouton du COCKPIT demander l’action au jeu lui-même (Star Citizen 5.0) : réglez **SEND** sur **GAME ACTION** et choisissez une action que le jeu autorise (train, VTOL, portes, énergie…). Un appui, une action ; si le jeu ne peut pas la faire, la touche est envoyée à la place. Le jeu n’a pas d’action de ce type pour tirer, lancer des missiles ou des leurres.
- Laissez les pages du COCKPIT s’afficher toutes seules : **SHOW WHEN** montre une page ON FOOT, IN A SHIP, IN A TURRET, en mode NAV ou en mode SCM.
- Donnez à un vaisseau ses propres panneaux COCKPIT : dans l’éditeur, choisissez **+ MARAUDER ONLY** (avec le nom de votre vaisseau) pendant que vous le pilotez. L’application passe sur les panneaux de ce vaisseau chaque fois que vous le pilotez, et utilise les panneaux **ALL SHIPS** pour tous les autres.
- Concevez dans l’éditeur des panneaux COCKPIT, disposés de la même façon sur le PC et le téléphone :
  - des tuiles : une icône, un grand nom, l’état donné par le jeu et une seconde information ; **MAKE TILES** transforme en tuiles un panneau que vous avez déjà ;
  - n’importe quelle carte du DASHBOARD, à la taille voulue ;
  - commandes : interrupteurs, boutons à capot, anneaux à maintenir, basculeurs, boutons rotatifs, sélecteurs 3 positions et pavés de touches ;
  - écrans qui affichent une valeur du jeu en nombre, barre, cadran ou voyant, colorés selon des seuils que vous choisissez ;
  - cadres, textes et images ;
  - jusqu’à 6 pages par panneau, avec huit aspects et vos propres couleurs. **STARFIGHTER** et **FAST JET** sont ceux des tableaux de bord du même nom ; les HUDs les ont aussi.
  Partez d’un panneau tout prêt (**+ PANEL → ★ FROM THE GALLERY** : COMPLETE, SALVAGE, MINING, STARFIGHTER, FAST JET…) ou d’un vide, et remplissez-le avec **INSERT** : glissez un widget sur la grille, et ramenez-le sur INSERT pour le supprimer. Enregistrez vos propres widgets comme modèles, et déplacez un panneau entier, avec ses images, sous forme de fichier avec **EXPORT** et **+ PANEL → IMPORT FROM FILE**.
- Trouvez tout ce qui est prêt à l’emploi dans l’onglet **GALLERY**, les nôtres d’abord, puis ce que les joueurs ont fait : panneaux de cockpit, chacun avec ce que ses boutons envoient, HUDs, tableaux de bord, widgets seuls et thèmes, ajoutés en un clic. Les 58 nôtres viennent avec l’application. **SHARE MINE** envoie le vôtre, sans compte, et **TAKE BACK** le retire. Quand l’auteur d’un panneau que vous avez pris le change, vous comparez et vous choisissez.
- Retrouvez vos partages et vos réglages sur un autre PC avec un compte, si vous en voulez un : **CONNECT WITH DISCORD**, puis **⚙ SETTINGS → CLOUD SAVE** garde vos panneaux, HUDs, tableaux de bord, alertes, thèmes et choix (les 3 dernières sauvegardes). Les images, les phrases et le fichier audio de vos TITLES n’y sont pas, le LOGBOOK seulement si vous l’activez, et rien n’arrive tout seul sur un PC.
- Lisez dans la carte FUEL combien de temps votre hydrogène tiendra, au rythme actuel ou, à l’arrêt, selon votre façon de piloter ce vaisseau, et jusqu’où votre carburant quantique peut encore vous mener, en Gm : mesuré sur vos propres sauts.
- Voyez votre vrai vaisseau vu de dessus dans les cartes SHIP & SHIELDS, SHIELDS et SHIP & SYSTEMS, teinté aux couleurs de l’application ; entouré de ses boucliers, il passe à l’orange puis au rouge selon l’état de la coque. Les images viennent de [FleetYards.net](https://fleetyards.net). Si un vaisseau affiche une mauvaise image ou aucune, cliquez sur **⚙ SETTINGS → CLEAR CACHE**.
- Retrouvez chaque session dans l’onglet **LOGBOOK** : quand et combien de temps vous avez joué, les vaisseaux pilotés et perdus, vos missions et leur issue, les blueprints reçus, les sauts quantiques, les aUEC gagnés ou dépensés quand l’application est ouverte, et ce que vous avez acheté et vendu aux terminaux, avec les totaux en haut et une note à vous sur chaque session. Cherchez un vaisseau ou une mission, et copiez une session pour la coller dans Discord. L’application les lit dans les journaux du jeu (`Game.log` et `logbackups`, en lecture seule), sessions passées comprises : le carnet est rempli dès le premier lancement. Filtrez par branche (LIVE, PTU…) ; relancer le jeu dans les 10 minutes continue la même session, Arena Commander n’est pas compté, et les sessions où il ne s’est rien passé sont masquées, sauf si vous les demandez. Les blueprints demandent le jeu en anglais. Quand vous quittez le jeu, un court résumé de la session s’affiche dans un coin de l’application.
- Voyez comment vous jouez dans **LOGBOOK → STATS** : heures par semaine, vaisseaux les plus pilotés, missions réussies et échouées, et vos meilleures sessions.
- Visez un blueprint dans l’onglet **BLUEPRINTS** : **TO GET** montre ceux que vous avez reçus à côté de ceux que les missions peuvent encore vous donner, par type. Cliquez sur un **☆** et voyez quelles missions le donnent, pour qui, où, et la réputation demandée. Quand vous acceptez une mission qui peut en donner un que vous voulez, l’application vous prévient par un bandeau et un carillon, puis à nouveau quand vous le recevez. Les fichiers du jeu ne disent pas quelles missions sont proposées en ce moment, et une mission donne en général un blueprint parmi plusieurs.
- Fabriquez-le : dans **BLUEPRINTS → TO CRAFT**, choisissez ceux que vous voulez fabriquer. L’application additionne leurs matériaux, vous cochez ce que vous avez, et elle trouve le moins de lieux possible où miner le reste. Chaque recette a une barre par matériau, pour voir ce que sa qualité change. Tout est lu dans les fichiers du jeu.
- Gardez les mêmes blueprints ici et sur [scmdb.net](https://scmdb.net), la base de missions de la communauté, par Krovax : **LINK WITH SCMDB**, dans **BLUEPRINTS**, vous guide en trois étapes. Le site suit alors vos missions et vos blueprints dans cette application au lieu de son propre Log Watcher (avec l’accord de son auteur), et ce que vous cochez là-bas arrive dans l’application. Désactivé tant que vous ne l’activez pas. Ses **OPTIONS** permettent de garder un seul sens, de lire un fichier exporté là-bas, ou d’en écrire un des missions terminées sur LIVE, pour l’import du site.
- Commercez avec les prix d’[UEX](https://uexcorp.space), relevés par ses joueurs, dans l’onglet **TRADE** : ce que votre lieu achète et vend, où vendre ce que vous transportez, les meilleures routes pour votre soute et votre argent, en aller simple ou en aller-retour, les raffineries, le carburant, et où acheter ou louer un vaisseau. Aussi en carte sur le tableau de bord, et sur le téléphone. Désactivé tant que vous n’appuyez pas sur **TURN ON**.
- Sachez ce que votre commerce rapporte vraiment : **TRADE → MY RUNS** réunit chaque achat et sa vente, avec le bénéfice, ce qui reste dans votre soute et vos meilleures routes. Gardez l’application ouverte quand vous commercez, pour qu’elle vérifie que l’argent a bougé.
- **En pause pour le moment : nous [demandons à CIG](https://github.com/cig-oss/starcitizen-sdk/issues/12) si les joueurs peuvent partager leur télémétrie dans un groupe.** Jouez avec vos amis dans l’onglet **SOCIAL** : créez un groupe, donnez-leur son code, et voyez le vaisseau de chacun, ses boucliers, sa coque, sa santé et ses blessures, une carte où chacun se trouve (les vraies planètes et stations du jeu ; **MY POSITION** vous place exactement, après `/showlocation` dans le chat du jeu), la mission suivie et les dernières nouvelles (qui saute, qui est touché, qui arrive). Jusqu’à 16 joueurs, chacun avec l’application, en équipes si vous voulez (Alpha 1, Bravo 1, ou vos propres noms). Vous choisissez ce que vous partagez, et rien ne part en dehors d’un groupe.
- Suivez vos missions dans la carte MISSIONS : l’application lit le `Game.log` du jeu (en lecture seule) et affiche la mission que vous suivez le plus probablement, avec ses objectifs, les blueprints qu’elle peut donner et le descriptif du jeu, puis vos autres missions en cours.
- Voyez les vrais noms de votre vaisseau et de vos armes, et les caractéristiques du vaisseau (carrière et rôle, équipage, taille, vitesses, contenance des réservoirs) dans les cartes SHIP, FLIGHT, FUEL et WEAPONS. L’application les lit dans le `Data.p4k` du jeu sur votre PC ; après une mise à jour, **⚙ SETTINGS → RELOAD GAME DATA** les relit.
- Choisissez l’apparence de toute l’application dans **⚙ SETTINGS → APPEARANCE** : BRASS (par défaut), ou onze autres thèmes sombres, dont un pour Noël. Ou créez le vôtre avec **+ MAKE YOURS** : six couleurs suffisent, vous le voyez en direct sur un tableau de bord, et **FIX IT** corrige ce qui serait illisible. Le téléphone suit le PC. Juste à côté, **TEXT SIZE** agrandit le texte, sur tous les tableaux de bord, sur le PC et sur le téléphone. **Aa**, en haut de la page du téléphone, donne à cet appareil sa propre taille.
- En option, enregistrez les changements de télémétrie dans des fichiers JSONL horodatés.
- Gardez tous vos réglages dans un seul fichier avec **BACKUP**, dans **⚙ SETTINGS → HELP** : cockpit, tableaux de bord, HUDs, alertes, phrases, images et LOGBOOK. Restaurez-le après une erreur ou sur un nouveau PC. La passphrase, vos téléphones, la clé du Stream Deck, votre groupe et votre compte n’y sont jamais. Il contient ce qui prouve que vos partages dans la galerie sont à vous : ne le donnez à personne.
- Activez **START WITH WINDOWS** dans **⚙ SETTINGS → GAME** pour que l’application s’ouvre quand vous ouvrez votre session Windows. Fermer sa fenêtre la ferme toujours.
- Mettez vos boutons COCKPIT, et n’importe quelle valeur du jeu, sur un **Stream Deck** d’Elgato : activez-le dans **⚙ SETTINGS → STREAM DECK**, cliquez sur **INSTALL THE PLUGIN**, puis glissez **COCKPIT BUTTON** ou **VALUE** sur une touche. La touche montre ce que montre le bouton du cockpit. Elle n’agit que si Star Citizen est la fenêtre active.
- Montrez votre vaisseau sur votre stream avec la **STREAM CARD** : en bas de l’onglet **HUDS**, **COPY OBS LINK**, puis ajoutez une source navigateur dans OBS. Boucliers, vitesse, altitude et carburant, des bandeaux pour une mission, un blueprint ou un saut, et un résumé pour la fin du stream. Désactivée tant que vous ne l’activez pas.
- Utilisez votre téléphone (Android ou iPhone) sur le même Wi-Fi comme second écran : cliquez sur **PHONE**, activez l’accès et scannez le QR code. Le téléphone affiche le tableau de bord, vos boutons COCKPIT, le LOGBOOK, BLUEPRINTS et TRADE. Voir [Accès depuis le téléphone](#accès-depuis-le-téléphone).

Lire la télémétrie ne change rien dans le jeu. Un bouton du COCKPIT met la fenêtre de Star Citizen au premier plan et simule la touche que vous avez configurée dans le jeu, comme le ferait votre clavier ; avec **SEND : GAME ACTION**, il demande au jeu de faire une des actions qu’il autorise. Le mieux est de jouer en fenêtre sans bordure avec l’application sur un second écran. Si Star Citizen tourne en administrateur, lancez l’application de la même façon, sinon Windows bloque la touche. L’API ne fournit ni le nombre de munitions ni l’historique des tirs.

## État des fonctionnalités

Ce que le jeu envoie aujourd’hui décide de ce qui s’affiche. Pour Star Citizen LIVE 5.0 :

| Marche | Fonctionnalité |
| --- | --- |
| ✅ | Instruments de vol : vitesse, vitesse verticale, G, altitude, cap, boost, densité de l’air |
| ✅ | Train d’atterrissage et VTOL, systèmes du vaisseau, énergie, carburant et carburant quantique, armes, leurres et brouilleurs |
| ✅ | À pied : constantes du pilote (santé, oxygène, faim, soif, température), environnement, activité récente |
| ✅ | Missions et LOGBOOK (depuis `Game.log`), vrais noms des vaisseaux et des armes, caractéristiques des vaisseaux (depuis `Data.p4k`) |
| ✅ | Boutons et panneaux COCKPIT, raccourcis et actions du jeu, HUD, alertes sonores, téléphone, plein écran, thèmes |
| ✅ | **Nouveau avec la 5.0** : boucliers, coque, mode NAV / SCM, FPS |
| 🧪 | **Nouveau avec la 5.0** : voyage quantique, lieu et CrimeStat, contrat suivi, ping et serveur |
| ❌ | Nombre de munitions et historique des tirs : la télémétrie ne les fournit pas |

🧪 veut dire que l’application est prête et que la télémétrie du jeu contient ces valeurs depuis la 5.0, mais qu’elles ont été peu essayées en jeu : [dites-le-nous](../../issues/new/choose) si l’une reste vide ou semble fausse.

## Installation et lancement

**Prérequis :** Windows 10 ou 11. Rien d’autre à installer.

1. Téléchargez `CitizenTelemetry-VERSION-setup.exe` dans les [releases](../../releases) et lancez-le. La première fois, Windows SmartScreen peut dire qu’il ne connaît pas l’application (elle n’est pas signée) : cliquez sur **Informations complémentaires**, puis **Exécuter quand même**. Il installe pour votre compte Windows seulement (sans administrateur), dans `%LOCALAPPDATA%\Programs\CitizenTelemetry`, ajoute Citizen Telemetry au menu Démarrer et, si vous laissez la case cochée, sur le bureau. Désinstallez-le depuis **Paramètres → Applications** de Windows ; vos réglages restent.
2. Lancez **Citizen Telemetry** depuis son raccourci. La première fois, un écran d’accueil vérifie que le jeu est trouvé et que sa télémétrie répond, et propose d’appairer un téléphone ; **TAKE THE TOUR** montre ensuite à quoi sert chaque onglet, et **SKIP** le ferme (les deux sont aussi dans **⚙ SETTINGS → HELP**).

**Vous préférez ne rien installer ?** Téléchargez plutôt `CitizenTelemetry-VERSION-windows.zip`, décompressez-le où vous voulez (pas dans `Program Files`) et double-cliquez sur `CitizenTelemetry.exe`. Les deux se mettent à jour de la même façon.

3. Activez la télémétrie du jeu (voir ci-dessous), puis entrez dans le jeu. L’application se connecte toute seule, que vous lanciez l’une ou l’autre en premier. Les données sont généralement disponibles après l’apparition de votre personnage.

### Activer la télémétrie du jeu

Le jeu n’envoie aucune télémétrie tant qu’elle n’est pas activée :

1. Dans les options du jeu, tout en bas de **Comms, FOIP, VR & Head Tracking**, activez **Game Telemetry** et laissez **Local Services Access** sur **Local Only** (le téléphone passe par votre PC).
2. Pour utiliser **GAME ACTION** sur les boutons du cockpit, activez aussi **Game Telemetry Actions** au même endroit.

Le jeu crée alors une **passphrase** que les applications doivent envoyer. Citizen Telemetry la lit seule dans les réglages du jeu à chaque connexion : rien à copier. Si elle n’y arrive pas, collez-la dans **⚙ SETTINGS → TELEMETRY**. Après **Regenerate** dans le jeu, l’application réessaie seule.

Si l’application indique encore « THE GAME IS OPEN · WAITING FOR ITS TELEMETRY » alors que vous êtes en jeu, activez aussi le réglage que demandaient les versions du jeu avant la 5.0. Dans PowerShell, lancez cette commande une seule fois, puis fermez et rouvrez le RSI Launcher (seuls les programmes lancés après la voient) :

```powershell
setx GRPC_CLIENT_SERVER_ENABLED true
```

Pour la désactiver : `[Environment]::SetEnvironmentVariable("GRPC_CLIENT_SERVER_ENABLED", $null, "User")`, puis rouvrez le launcher.

Ces réglages appartiennent au jeu, pas à cette application, et un patch peut les changer. Si rien n’y fait, regardez les notes de patch ou les [issues](../../issues).

**Mises à jour :** l’application trouve toute seule les nouvelles versions, les télécharge en arrière-plan et les vérifie, puis affiche **INSTALL & RESTART** en haut. Rien n’est installé tant que vous ne cliquez pas ; l’application se ferme alors, met la nouvelle version en place et se rouvre. Vos réglages et vos exports sont conservés : ils sont dans `%LOCALAPPDATA%\CitizenTelemetry`, pas dans le dossier de l’application (**⚙ SETTINGS → HELP → YOUR FILES** l’ouvre). **⚙ SETTINGS → UPDATES** permet de couper la vérification automatique ou de vérifier tout de suite. Pour mettre à jour à la main, lancez le nouvel installateur, ou décompressez la nouvelle version et supprimez l’ancien dossier.

**Vous venez de la 1.0.0 ou d’avant ?** La 2.0 est la même application, réécrite en Rust. Elle s’installe comme toute mise à jour et garde vos panneaux, HUD, alertes, dispositions et téléphones appairés. La première fois, elle copie vos réglages dans `backup-before-2.0`, dans le dossier des réglages, et vos exports de l’ancien `config\saves` dans `saves`, au même endroit. Si vous utilisez le zip et mettez à jour à la main, placez la nouvelle version dans l’ancien dossier la première fois, pour qu’elle les trouve.

Par défaut, l’application se connecte à `127.0.0.1:2942`. Vous pouvez saisir une autre adresse dans l’application ou la passer au lancement :

```powershell
.\CitizenTelemetry.exe --address 127.0.0.1:2942
```

## Accès depuis le téléphone

1. Dans l’application, cliquez sur **PHONE** (en haut à droite), puis sur **TURN ON**.
2. Cliquez sur **PAIR A PHONE** et scannez le QR code avec l’appareil photo du téléphone, ou ouvrez l’adresse affichée dans Chrome sur le téléphone et tapez le code à 6 chiffres.
3. Le téléphone reste appairé. Vous pouvez le retirer à tout moment depuis le même panneau.

Une tablette ou un autre PC fonctionne de la même façon. Son navigateur doit dater de 2023 ou après (Chrome ou Edge 111, Firefox 113, Safari 16.2) : un plus ancien ne dessine ni le vaisseau ni les jauges. L’écran reste allumé tant que la page est reliée au PC ; sur iPhone, iPad ou dans Safari, touchez d’abord **KEEP SCREEN ON**. **↻**, en haut, recharge la page : il affiche **UPDATE** quand le PC en a une plus récente. Avec un clavier, **← →** changent d’onglet et **↑ ↓** de page dans le COCKPIT.

La première fois, Windows demande si Citizen Telemetry peut utiliser le réseau : autorisez-le sur les **réseaux privés** uniquement. Le téléphone et le PC doivent être sur le même Wi-Fi, et le profil de ce réseau doit être **Privé** dans les paramètres de Windows. Si le PC a plusieurs adresses (par exemple avec un VPN), choisissez celle de votre Wi-Fi (en général `192.168…`).

Depuis le téléphone, vous pouvez consulter la télémétrie, appuyer sur les boutons du COCKPIT (la touche part dès que vous touchez le bouton ; glissez pour changer de page, rien n’est envoyé) et écrire les notes de votre LOGBOOK. Les panneaux, les alertes et la connexion à la télémétrie ne se modifient que sur le PC. Un bouton du téléphone n’appuie sur sa touche que si Star Citizen est la fenêtre active sur le PC ; il ne met jamais le jeu au premier plan.

## Confidentialité et sécurité

En bref, ce qui sort de votre PC, ce qui est gardé et comment le faire effacer : la [page de confidentialité](https://sammgelfond.github.io/citizen-telemetry/privacy.fr.html).

- Le serveur de télémétrie écoute sur `127.0.0.1` par défaut. Gardez-le en local et ne l’exposez pas à votre réseau.
- Les fichiers audio, règles d’alerte et dispositions du tableau de bord sont enregistrés sur votre ordinateur (dans `%LOCALAPPDATA%\CitizenTelemetry`) et restaurés à chaque lancement.
- L’onglet COCKPIT n’envoie que les touches et les actions du jeu enregistrées sur ses boutons, un appui à la fois, et uniquement à Star Citizen.
- La passphrase de la télémétrie ne quitte jamais votre PC : elle n’est ni affichée, ni écrite dans un journal ou le fichier de diagnostic, ni envoyée au téléphone.
- L’application lit certains fichiers de Star Citizen sans jamais les modifier : vos touches (`actionmaps.xml`), les journaux du jeu (`Game.log` et ses `logbackups`) pour les missions et le LOGBOOK, et `Data.p4k` pour les touches par défaut, les descriptifs de mission, les noms, les caractéristiques des vaisseaux et ce que demandent les blueprints. Ce qu’elle lit reste sur votre PC (en cache dans `%LOCALAPPDATA%\CitizenTelemetry\game-data` ; le LOGBOOK dans `logbook.json`, au même endroit). Le LOGBOOK ne garde jamais votre pseudo, vos identifiants de joueur ni les adresses de serveur que le journal contient aussi.
- L’accès depuis le téléphone est désactivé tant que vous ne l’activez pas. Il écoute alors sur le port 2950 de votre réseau local, ne répond qu’aux appareils qui ont une adresse privée (réseau local), et seulement aux téléphones appairés avec un code à usage unique qui expire au bout de 5 minutes ; seule une empreinte de la clé de chaque téléphone est enregistrée. La connexion se fait en HTTP simple sur votre Wi-Fi : utilisez-la sur un réseau de confiance, et désactivez-la quand vous n’en avez pas besoin.
- Images des vaisseaux : l’application télécharge la liste publique des vaisseaux de FleetYards.net environ une fois par semaine, et la vue de dessus d’un vaisseau la première fois que vous le pilotez (avec un de vos tableaux de bord qui les montre, son modèle 3D et sa photo aussi), puis les garde dans `%LOCALAPPDATA%\CitizenTelemetry\ship-images`. Ces requêtes ne contiennent rien sur vous. Pour rester entièrement hors ligne, cliquez sur **⚙ SETTINGS** et décochez **SHIP IMAGES**.
- Mises à jour : l’application empaquetée demande à GitHub (`api.github.com`, puis les serveurs de téléchargement de GitHub) les versions de ce projet au lancement et toutes les 6 heures. Ces requêtes ne contiennent rien sur vous, et un téléchargement n’est installé que quand vous cliquez sur **INSTALL & RESTART**, après avoir vérifié que son empreinte SHA-256 est celle publiée par GitHub. Pour couper, cliquez sur **⚙ SETTINGS** et décochez-la sous **UPDATES**.
- Feedback : quand vous appuyez sur **SEND** dans la fenêtre **FEEDBACK**, votre texte, la version de l’application et celle de Windows partent vers le petit serveur du projet (chez Cloudflare), qui les publie comme une issue sur cette page GitHub. La fenêtre montre tout avant. Contre le spam, le serveur compte les messages par adresse réseau : il garde une forme brouillée de l’adresse jusqu’au lendemain, jamais l’adresse elle-même.
- Groupe (en pause : le serveur ne laisse entrer personne pour le moment) : rien sur vous ni sur votre jeu ne part tant que vous ne créez ou ne rejoignez pas un groupe dans l’onglet **SOCIAL** ; ouvrir l’onglet demande seulement au serveur s’il est ouvert. Seul dedans, seul votre nom part. Avec d’autres, votre nom et ce que vous laissez activé sous **WHAT I SHARE** partent, avec votre équipe, vers le petit serveur du projet (chez Cloudflare), qui les passe aux membres de votre groupe et ne garde rien. Toute personne qui a le code peut entrer : ne le donnez qu’à des gens de confiance.
- Galerie : l’application ne la lit que quand vous l’ouvrez, et n’envoie quelque chose que quand vous appuyez sur **SEND** : le panneau, le HUD, le widget ou le thème, ce que vous avez écrit, et le nom que vous avez tapé, s’il y en a un. Tout le monde peut les voir. Jamais votre nom de joueur, vos réglages ni vos propres images. Le serveur vérifie chaque envoi, puis votre application le vérifie encore avant de l’afficher ; nous regardons nous-mêmes en cas de doute, ou quand un joueur signale. Il ne garde aucune adresse : seulement une forme brouillée, effacée le lendemain, ou une fois le signalement traité.
- Compte et CLOUD SAVE : facultatifs, et rien ne part tant que vous ne vous connectez pas. Discord dit à notre serveur qui vous êtes ; il ne garde qu’une forme brouillée de votre numéro Discord, jamais votre nom, votre image ni votre e-mail. Il faut avoir 13 ans ou plus, ou l’âge demandé par votre pays s’il est plus élevé. Les sauvegardes sont gardées dans l’Union européenne, et aucun autre joueur ne peut les voir ; la personne qui gère le serveur le pourrait techniquement. **DELETE MY ACCOUNT** efface tout.
- Stream Deck : désactivé tant que vous ne l’activez pas. L’application ne répond alors qu’aux programmes de ce PC qui ont une clé, refaite à chaque fois, que le plugin lit dans le dossier des réglages. Rien ne part sur internet.
- Stream card : désactivée tant que vous ne l’activez pas. L’application répond alors sur le port 23470 de ce PC uniquement. Tous ceux qui regardent votre stream voient ce qu’elle affiche : jamais votre nom ni un lieu, sauf dans le titre d’une mission si vous activez ce bandeau.
- TRADE : désactivé tant que vous ne l’activez pas. L’application télécharge alors les listes de prix publiques d’UEX (uexcorp.space), entières et identiques pour tout le monde, seulement quand quelque chose les affiche. Ces requêtes ne contiennent rien sur vous, ni votre lieu ni votre vaisseau. MY RUNS reste sur votre PC.
- SCMDB : désactivé tant que vous n’appuyez pas sur **LINK WITH SCMDB** pour ouvrir le site. L’application répond alors sur le port 23456 de ce PC seulement, et seulement aux pages de scmdb.net, avec ce que le journal du jeu dit de vos missions et blueprints. Jamais votre nom ni la télémétrie. La connexion va de votre navigateur à l’application : l’application elle-même n’envoie rien à scmdb.net. Pour les blueprints que vous cochez là-bas, la page de scmdb.net écrit sur le port 23471 de ce PC, avec un lien qui n’est qu’à vous : ne le partagez pas. Ses messages contiennent aussi votre compte et votre nom SCMDB : l’application lit les blueprints et ne garde jamais le reste.
- L’enregistrement est désactivé jusqu’à ce que vous choisissiez **⚙ SETTINGS → HELP → RECORD TELEMETRY**. Les journaux peuvent contenir votre solde aUEC, le nom du vaisseau et des identifiants fournis par le jeu ; gardez-les privés.

## Dépannage

- **L’application se ferme tout de suite ou affiche une fenêtre vide sous Windows 10 :** installez le **Microsoft Edge WebView2 Runtime**, gratuit, depuis le site de Microsoft (Windows 11 l’a déjà).
- **Windows dit avoir protégé votre PC :** l’application n’est pas signée. Cliquez sur **Informations complémentaires**, puis **Exécuter quand même**.
- **Aucune télémétrie ne s’affiche :** vérifiez que la télémétrie est activée dans le jeu ([Activer la télémétrie du jeu](#activer-la-télémétrie-du-jeu)), que votre version est la 2.0.0 ou plus récente (**⚙ SETTINGS → UPDATES**), que l’adresse est `127.0.0.1:2942`, et que votre personnage est apparu.
- **Le téléphone ne se connecte pas :** vérifiez que les deux appareils sont sur le même Wi-Fi (pas en données mobiles ni sur un réseau invité), que le profil Wi-Fi est Privé dans Windows, et que Citizen Telemetry est autorisé sur les réseaux privés dans le pare-feu Windows (la 2.0 est un nouveau programme pour le pare-feu : Windows peut redemander). Mettez en pause tout VPN sur le téléphone.
- **La fenêtre ne s’ouvre pas :** un message indique ce qui ne va pas, et le détail est dans `%LOCALAPPDATA%\CitizenTelemetry\logs\app.log`.

## Développement

Il faut Node.js 24, [Rust](https://rustup.rs) et les Visual Studio C++ Build Tools. L’interface web est incluse dans le `.exe` : construisez-la d’abord.

```powershell
cd .\web
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run build
cd ..\src-tauri
cargo test
cargo build --release
```

L’application est alors `src-tauri\target\release\CitizenTelemetry.exe`. Construite ainsi, elle garde ses réglages à part, dans `%LOCALAPPDATA%\CitizenTelemetryRust`, et propose seulement un lien vers les nouvelles versions. Pour l’essayer sans le jeu et sans envoyer aucune touche, donnez à `CT_GAME_FOLDER` un dossier vide avant de la lancer.

Construisez la version pour les joueurs, son zip et, quand [Inno Setup 6](https://jrsoftware.org/isinfo.php) est installé (`winget install JRSoftware.InnoSetup`), son installateur depuis Git Bash. Cette version utilise vos vrais réglages et se met à jour :

```bash
tools/build_app.sh OUT_DIR
```

GitHub lance les vérifications à chaque push. L’application Python (1.0.0 et avant) reste sur la branche [`python`](../../tree/python).

## Partager vos panneaux

L’onglet **GALLERY** contient les panneaux, HUDs, tableaux de bord, widgets et thèmes partagés par les joueurs : ajoutez-en un en un clic, et envoyez le vôtre avec **SHARE MINE**, sans compte. Pour un panneau avec ses propres images, passez par un fichier et les [discussions Panels](../../discussions/categories/panels) :

- **Pour en installer un :** téléchargez son fichier, puis dans l’éditeur du COCKPIT cliquez sur **+ PANEL → IMPORT FROM FILE** et **DONE**. Vérifiez ses touches avant de voler : elles peuvent différer de vos propres raccourcis.
- **Pour partager le vôtre :** cliquez sur **EXPORT** dans l’en-tête du panneau (le fichier va dans `saves\panels`, dans le dossier des réglages : **⚙ SETTINGS → HELP → YOUR FILES**), puis [ouvrez une discussion](../../discussions/new?category=panels) et joignez le fichier avec une capture (formulaire en anglais, mais vous pouvez écrire en français).

## Signaler un bug ou proposer une idée

- **Depuis l’application, sans compte :** cliquez sur **FEEDBACK** en haut, écrivez en français ou en anglais, relisez ce qui part, puis **SEND**. Votre message est public.
- **Avec un compte GitHub :** [ouvrez une issue](../../issues/new/choose) et choisissez **Bug report** ou **Idea or request** (formulaires en anglais, mais vous pouvez écrire en français). Le formulaire demande ce qui aide : votre version (**⚙ SETTINGS → UPDATES**), où ça se passe et comment le reproduire. Joignez le fichier de diagnostic de **⚙ SETTINGS → HELP → SAVE DIAGNOSTIC FILE** : il contient le journal et l’état de l’application, sans votre nom d’utilisateur Windows, le nom du PC ni vos adresses. Cachez votre nom d’utilisateur Windows et votre pseudo dans les captures.
- **Ce qui a changé à chaque version :** [CHANGELOG.md](CHANGELOG.md) (en anglais).
- **Ce qui est prévu :** [ROADMAP.md](ROADMAP.md) (en anglais).
- **Un problème de sécurité :** signalez-le en privé, comme l’explique [SECURITY.md](SECURITY.md), et non dans une issue publique.

## Soutenir le projet

Citizen Telemetry est gratuit et le restera, sans fonctions payantes. Si l’application rend vos vols meilleurs, vous pouvez [m’offrir un café sur Ko-fi](https://ko-fi.com/sammgelfond) : ça aide à la maintenir après chaque patch. Les dons sont volontaires, vont à sammgelfond, qui développe l’application, et ne donnent aucune fonction en plus. Cloud Imperium Games et Roberts Space Industries ne les reçoivent pas et ne les soutiennent pas.

[![M’offrir un café sur Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/sammgelfond)

## Crédits

- **[FleetYards.net](https://fleetyards.net)** : les images et les modèles 3D des vaisseaux.
- **[UEX](https://uexcorp.space)** et les joueurs qui y relèvent les prix : les prix de l’onglet TRADE.
- **[SCMDB](https://scmdb.net)**, par Krovax : la base de missions de la communauté, reliée avec l’accord de son auteur.
- **[Kokoro](https://huggingface.co/hexgrad/Kokoro-82M)**, par hexgrad : le modèle de voix des alertes parlées.

## Licence

Citizen Telemetry est gratuit à télécharger et à utiliser pour un usage personnel et non commercial. Ce n’est pas un logiciel open source, mais vous pouvez le modifier et partager gratuitement votre version modifiée, à condition de garder la licence, de citer le projet d’origine avec un lien vers ce dépôt, d’indiquer qu’il s’agit d’une version modifiée et de ne jamais l’utiliser à des fins commerciales (pas de vente, pas d’accès payant, pas de produit ou service payant). Si vous publiez des modifications, l’auteur peut les reprendre dans l’application officielle. Voir [LICENSE](LICENSE) pour les conditions exactes. Les bibliothèques tierces gardent leurs propres licences : voir [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Ce projet communautaire indépendant n’est pas affilié à Cloud Imperium Games.
