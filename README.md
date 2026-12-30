# Myautoapp-apk

Automatisation quotidienne d'application Android (`app.apk`) via **GitHub Actions** et **UIAutomator2 / ADB** pour lancer l'application et cliquer automatiquement sur les boutons d'audit vidéo.

## Architecture du dépôt

- `app.apk` — Application Android cible placée à la racine du dépôt.
- `.github/workflows/apk-audit-bot.yml` — Pipeline GitHub Actions qui démarre un émulateur Android (API 33), installe `app.apk` et exécute la séquence.
- `automation/audit_bot.py` — Script Python pilotant l'émulateur via `uiautomator2` et `adb`.
- `automation/record_actions.py` — Enregistreur local via ADB (`adb shell getevent`) pour capturer vos clics manuels réels sur téléphone/émulateur et remplir `automation/config.json`.
- `automation/config.json` — Paramètres de l'application et séquence d'actions d'audit vidéo.
- `automation/requirements.txt` — Dépendances Python requises sur le runner.
- `src/` — Studio web interactif permettant d'analyser votre `app.apk` (détection automatique du Package ID et de l'Activity), d'importer des captures d'écran de l'app pour enregistrer vos clics manuellement et d'exporter les fichiers mis à jour.

## Enregistrer vos clics réels (2 méthodes)

### Méthode 1 — Depuis vos captures d'écran dans le Studio Web
1. Déposez `app.apk` dans la zone **Analyser app.apk** du studio pour extraire automatiquement son `package_name` et son `main_activity`.
2. Chargez une capture d'écran de votre application dans le simulateur, activez **Enregistrer mes clics**, puis cliquez sur les boutons dans l'ordre habituel.
3. Téléchargez le ZIP mis à jour et poussez-le sur `lera-quelin/Myautoapp-apk`.

### Méthode 2 — Directement via ADB avec votre téléphone Android
```bash
pip install -r automation/requirements.txt
python automation/record_actions.py --apk app.apk
```
Effectuez vos clics manuellement sur l'écran, puis appuyez sur `Ctrl+C` : `automation/config.json` est généré automatiquement.
