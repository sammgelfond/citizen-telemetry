# Lecteur de télémétrie Star Citizen

Application Windows en Python avec un tableau de bord sombre inspiré d’une tablette de vaisseau. Elle affiche les données du flux gRPC local : identification du vaisseau, instruments de vol et train, systèmes et voyants, boucliers, armes et contre-mesures, état du pilote, événements, retour de force et tourelle.

L’application est en lecture seule : elle n’envoie aucune commande au jeu. Les valeurs sont rangées en panneaux et les booléens/états sont présentés de manière lisible. Le schéma protobuf reprend les groupes de télémétrie de la référence non officielle; les champs disponibles varient selon le build du jeu.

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
