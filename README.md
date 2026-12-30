# Myautoapp-apk

Automatisation quotidienne d'application Android (`.apk`) via **GitHub Actions** et **UIAutomator2 / ADB** pour lancer l'application et cliquer automatiquement sur les boutons d'audit vidéo.

## Architecture du dépôt

- `.github/workflows/apk-audit-bot.yml` — Pipeline GitHub Actions qui démarre un émulateur Android (API 33), installe l'APK et exécute la séquence.
- `automation/audit_bot.py` — Script Python pilotant l'émulateur via `uiautomator2` et `adb`.
- `automation/config.json` — Paramètres de l'application et séquence d'actions d'audit vidéo.
- `automation/requirements.txt` — Dépendances Python requises sur le runner.
- `src/` — Studio web interactif permettant de configurer le scénario, placer les coordonnées X/Y, simuler les clics et exporter les fichiers mis à jour.

## Mise en route sur GitHub (`lera-quelin/Myautoapp-apk`)

1. Ouvrez **Settings → Secrets and variables → Actions** dans [`lera-quelin/Myautoapp-apk`](https://github.com/lera-quelin/Myautoapp-apk).
2. Créez un nouveau secret nommé `APK_DOWNLOAD_URL` contenant l'URL directe de téléchargement de votre fichier `.apk`.
3. Adaptez `automation/config.json` avec le vrai `package_name` de votre APK et le texte ou les coordonnées du bouton d'audit.
4. Dans l'onglet **Actions**, sélectionnez **Daily APK Video Audit** puis cliquez sur **Run workflow** pour effectuer un test immédiat.

## Planification automatique

- **Fréquence Cron** : `0 8 * * *` (UTC, tous les jours à 08:00)
- **Artefacts** : Les captures d'écran de preuve sont conservées 14 jours dans les artefacts du workflow.
