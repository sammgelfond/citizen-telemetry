# Citizen Telemetry

**Un tableau de bord Windows en temps réel pour la télémétrie de Star Citizen.**

[English](README.md) · [Français](README.fr.md)

Consultez les données de votre vaisseau, les instruments de vol, les boucliers, les systèmes, les armes et plus encore dans une application de bureau locale. Le serveur Python reçoit la télémétrie en gRPC ; le tableau de bord Svelte s’affiche dans une fenêtre native.

> **Compatibilité :** confirmée par l’utilisateur avec Star Citizen Live, build `13220821`. Une mise à jour du jeu peut modifier la compatibilité.

## Aperçu

Les captures montrent des données de démonstration.

| Tableau de bord | Alertes sonores |
| --- | --- |
| ![Tableau de bord télémétrique](screenshots/dashboard.png) | ![Alertes sonores et profils enregistrés](screenshots/sound-alerts.png) |

| Édition de la disposition | Règle d’alerte |
| --- | --- |
| ![Édition de la disposition sur une grille de 12 colonnes](screenshots/dashboard-edit.png) | ![Répétition et volume des alertes sonores](screenshots/sound-alert-rule.png) |

## Fonctionnalités

- Consultez l’état du vaisseau, les données de vol, les boucliers, le train d’atterrissage, les armes et d’autres données télémétriques.
- Cliquez sur **EDIT LAYOUT** pour placer les cartes où vous voulez sur une grille de 12 colonnes, les redimensionner librement, en ajouter ou en retirer ; la disposition est enregistrée sur votre ordinateur.
- Créez des alertes sonores à partir des valeurs télémétriques et des événements du jeu, avec répétition et volume par alerte.
- Enregistrez et rechargez des profils d’alertes.
- En option, enregistrez les changements de télémétrie dans des fichiers JSONL horodatés.

L’application est **en lecture seule** : elle affiche la télémétrie et n’envoie aucune commande au jeu. L’API ne fournit ni le nombre de munitions ni l’historique des tirs.

## Installation et lancement

**Prérequis :** Windows et Python 3.15 avec le lanceur Python (`py`). Node.js n’est pas nécessaire pour utiliser l’application.

1. Téléchargez ou clonez ce dépôt.
2. Double-cliquez sur `installer.bat` pour créer l’environnement virtuel et installer les dépendances Python.
3. Double-cliquez sur `lancer.bat` pour démarrer le tableau de bord.
4. Activez le serveur de télémétrie du jeu selon votre version, puis entrez dans le jeu. Les données sont généralement disponibles après l’apparition de votre personnage.

Par défaut, l’application se connecte à `127.0.0.1:2942`. Vous pouvez saisir une autre adresse dans l’application ou la passer au lancement :

```powershell
.\lancer.bat --address 127.0.0.1:2942
```

### Installation manuelle

Dans PowerShell, depuis le dossier du dépôt :

```powershell
py -3.15 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe telemetry_app.py
```

## Confidentialité et sécurité

- Le serveur de télémétrie écoute sur `127.0.0.1` par défaut. Gardez-le en local et ne l’exposez pas à votre réseau.
- Les fichiers audio, règles d’alerte et disposition du tableau de bord sont enregistrés sur votre ordinateur (dans `%LOCALAPPDATA%\CitizenTelemetry`) et restaurés à chaque lancement.
- L’enregistrement est désactivé jusqu’à ce que vous choisissiez **START LOG**. Les journaux peuvent contenir votre solde aUEC, le nom du vaisseau et des identifiants fournis par le jeu ; gardez-les privés.

## Dépannage

- **Python est introuvable :** installez Python 3.15 avec le lanceur Python, puis relancez `installer.bat`.
- **Aucune télémétrie ne s’affiche :** vérifiez que le serveur est activé pour votre version du jeu, contrôlez son adresse et son port, puis entrez dans l’univers de jeu.
- **La fenêtre ne s’ouvre pas :** lancez `lancer.bat` depuis un terminal pour afficher le message d’erreur.

## Développement

Le tableau de bord compilé est fourni dans `web/dist`. Node.js est uniquement nécessaire pour modifier l’interface web :

```powershell
cd .\web
npm.cmd install
npm.cmd run check
npm.cmd run build
cd ..
```

Lancez les tests Python avec :

```powershell
.\.venv\Scripts\python.exe -m unittest
```

Ce projet communautaire indépendant n’est pas affilié à Cloud Imperium Games.
