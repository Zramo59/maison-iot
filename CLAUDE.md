# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Projet « Maison IoT » : deux ESP32 (MicroPython) et un dashboard web qui communiquent uniquement via un broker MQTT (Mosquitto). La documentation du projet (README, commentaires) est en français ; garder cette langue. Voir `README.md` pour le câblage, la table complète des topics, la config du broker et l'ACL.

## Commandes

Dashboard (`webapp/`) : pas de linter ni de tests configurés.

```bash
cd webapp && cp .env.example .env   # première fois, puis remplir
npm install
npm run dev      # http://localhost:3000
npm run build    # export statique dans webapp/out
npm start        # sert webapp/out (npx serve)
```

ESP32 (copie sur la carte avec `mpremote`, pas de build) :

```bash
mpremote fs cp esp32_capteurs/main.py :main.py
mpremote fs cp esp32_capteurs/constants.py :constants.py
mpremote mip install ssd1306                      # actionneurs seulement
mpremote fs cp esp32_actionneurs/main.py :main.py
```

Chaque ESP a besoin d'un `constants.py` copié depuis `constants.example.py` (ignoré par git, contient Wi-Fi et identifiants MQTT).

## Architecture

Aucun serveur applicatif : tout passe par les topics `maison/...`.

- **`esp32_capteurs/main.py`** : boucle unique qui lit le DHT11 (5 s), le PIR (front montant) et 2 boutons (MQTT on/off, PIR on/off). Publie l'état en messages retenus et un LWT `offline`.
- **`esp32_actionneurs/main.py`** : buzzer, 3 LED, bouton d'arrêt (GPIO18, agit directement), écran (OLED SSD1306 ou LCD1602, détecté par scan I2C). **C'est lui qui décide de l'alerte** : mouvement reçu ET `maison/surveillance`=1 ET `pir_enabled`. Il publie `alert`/`state` retenus.
- **`esp32_unique/main.py`** : fusion des deux programmes pour un montage sur une seule carte (alternative, jamais en même temps). Un seul LWT sur `maison/unique/status` ; le reducer du dashboard l'applique aux deux états (`cap` et `act`), et chaque programme efface le statut retenu de l'autre montage à sa connexion. Brochage dans le bloc `BROCHES`.
- **`webapp/`** : Next.js (App Router) en `output: 'export'`, déployé avec Coolify (`webapp/Dockerfile` : build puis nginx).
  - `lib/state.ts` : topics et reducer unique qui transforme chaque message MQTT en `State`. Ajouter un topic = un `case` ici (+ abonnement dans `useMqtt.ts`). `availability` combine « ESP en ligne » et « composant détecté » (JSON `components`).
  - `lib/useMqtt.ts` : connexion WebSocket (mqtt.js, import dynamique), abonnements, `publish`. Les alertes ne sont persistées dans Firestore (`lib/firebase.ts`) que si elles sont « live » (le message retenu reçu à l'ouverture est ignoré).
  - `app/page.tsx` : widgets réordonnables/masquables (dnd-kit), disposition dans `localStorage`. `components/` : graphiques chart.js et dialogue de connexion.

## Points à ne pas casser

- **Sécurité** : le mot de passe MQTT de l'utilisateur `web` est saisi dans le navigateur, jamais dans le build ; `next.config.mjs` fait échouer le build de production si `NEXT_PUBLIC_MQTT_URL` contient des identifiants. Tout `NEXT_PUBLIC_*` est public. L'ACL limite `web` à l'écriture sur `maison/surveillance`, `maison/actionneurs/cmd/#` et `maison/capteurs/cmd/pir` : tout nouveau topic de commande côté web demande de mettre à jour l'ACL du broker.
- Les ESP32 se connectent en MQTT/TLS (port 8883), le navigateur en WebSocket ; ce sont deux chemins différents mais le même broker, sur le VPS OVH (`mqtt.matteo-marchiset.fr`).
- `broker/` contient la config Mosquitto du VPS (compose, `mosquitto.conf`, `acl`) ; `config/passwd` n'est jamais versionné.
- Pas de CI : Coolify construit l'image depuis le Dockerfile et reçoit les `NEXT_PUBLIC_*` comme variables de build. Ne pas définir `NEXT_PUBLIC_BASE_PATH` (le site est servi à la racine du domaine).
- `webapp/AGENTS.md` prévient que cette version de Next.js (16) a des changements incompatibles : lire `webapp/node_modules/next/dist/docs/` avant d'écrire du code Next.js.
- Les commentaires de `esp32_actionneurs/main.py` parlent d'une LED RGB, mais le montage réel utilise 3 LED séparées (R=26, G=27, B=14).

## Règles anti-site-IA (webapp)

Design
- Pas de dégradé violet/bleu, pas de glassmorphism, pas d'emojis en guise d'icônes.
- Police et palette définies dans les tokens de `webapp/app/globals.css` (graphite + un seul accent ambre, IBM Plex), jamais les valeurs par défaut.
- Pas de grille de trois cartes identiques en réflexe : varier les compositions.
- Charger le skill `unslop` (ou `frontend-design`) avant de créer ou refaire une page.

Code
- Appeler `modern-web-guidance` avant d'écrire du HTML/CSS/JS côté client.
- Pas de nouvelle dépendance si la plateforme web le fait nativement.
- HTML sémantique, gestion des erreurs et des états vides.

Sécurité
- Appeler `security-review` dès qu'on touche à l'auth, aux entrées utilisateur, aux secrets ou aux API.
- Aucun secret en dur : variables d'environnement (tout `NEXT_PUBLIC_*` est public).
- Valider et assainir toute entrée.

Avant de finir : `verification-loop`.
