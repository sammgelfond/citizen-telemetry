# Lecteur de télémétrie Star Citizen

Application Windows en Python qui affiche dans une fenêtre les champs reçus du flux gRPC local du jeu : vaisseau et instruments de vol, état du personnage, armes et événements.

L’application est en lecture seule : elle ne déclenche aucune action dans le jeu. Le schéma protobuf fourni ne décode qu’une sélection de champs utiles; les champs inconnus ou absents de ce schéma ne sont pas affichés. L’API du jeu étant non officielle et susceptible d’évoluer, les champs disponibles peuvent varier selon la version.

## Installation et lancement

Depuis le dossier du projet, dans PowerShell :

```powershell
py -3.15 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe telemetry_app.py
```

Après l’installation, tu peux aussi lancer l’application en double-cliquant sur `lancer.bat`. Le fichier accepte également les options de l’application, par exemple `lancer.bat --address 127.0.0.1:2942`.

Le lecteur se connecte par défaut à `127.0.0.1:2942`. Une autre adresse peut être saisie dans la fenêtre ou passée au lancement :

```powershell
.\.venv\Scripts\python.exe telemetry_app.py --address 127.0.0.1:2942
```

## Journal de télémétrie

Le journal est désactivé au démarrage. Clique sur **Démarrer le log** pour écrire les changements de télémétrie, puis sur **Arrêter le log** pour fermer le fichier. Les journaux sont créés dans `logs/` sous forme de fichiers JSON Lines (`.jsonl`), avec un horodatage par entrée. Seuls les champs qui changent sont écrits; une valeur `null` indique qu’un champ est revenu à sa valeur par défaut et n’est plus transmis. Le fichier est actualisé à chaque entrée et n’est pas ajouté au contrôle de version.

Les journaux peuvent contenir ton solde aUEC, le nom de ton vaisseau et des identifiants fournis par le jeu. Garde-les privés avant de les partager.

## Activer la télémétrie dans le jeu

Le serveur doit être actif dans le client Star Citizen. Les versions et paramètres diffèrent : pour les builds 4.10.x, la référence de recherche mentionne `GRPC_CLIENT_SERVER_ENABLED=true` comme variable d’environnement Windows héritée par le RSI Launcher; des versions 5.0 peuvent utiliser `server.game.telemetry.enabled = 1` dans `USER.cfg`. Consulte les notes de version correspondant à ton build avant de modifier ces paramètres.

L’API de référence écoute normalement sur `127.0.0.1:2942`. Les trames apparaissent après l’apparition du personnage en jeu, pas dans les menus ou pendant le chargement. Aucune authentification n’est utilisée; garde le serveur lié à localhost et ne l’expose pas à ton réseau.

## Développement

Le schéma ciblé est dans `sc_telemetry_v1.proto`. Après sa modification, régénère les modules gRPC/protobuf avec :

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m grpc_tools.protoc -I. --python_out=. --grpc_python_out=. sc_telemetry_v1.proto
```

Lance les tests avec :

```powershell
.\.venv\Scripts\python.exe -m unittest
```
