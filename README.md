# Maison IoT

Deux ESP32 (MicroPython) et un dashboard web qui parlent via un broker MQTT.

## Dossiers

- `esp32_capteurs/` : DHT11 (kit Keyestudio FKS0001), capteur de mouvement, 2 boutons (MQTT on/off, PIR on/off). Testé sur carte.
- `esp32_actionneurs/` : buzzer, 3 LED (rouge, verte, bleue) en remplacement d'une LED RGB, bouton d'arrêt d'alerte, écran OLED SSD1306. Le bouton d'arrêt (GPIO32) est prévu mais non câblé sur la plaquette actuelle : l'arrêt se fait avec SW3 de la carte capteurs ou depuis le site.
- `esp32_unique/` : les deux montages sur une seule carte (même fonctionnement, un seul programme). À utiliser à la place des deux dossiers ci-dessus, jamais en même temps. Broches modifiables dans le bloc `BROCHES` de `main.py`. Testé sur carte (ESP32 unique, écran LCD 1602, broker du VPS, dashboard en ligne).
- `webapp/` : dashboard Next.js en export statique (React, mqtt, chart.js, dnd-kit, firebase)

## Câblage

Montage à deux cartes (un seul ESP32 : voir plus bas) :

| ESP32 | Composant | Broches |
|---|---|---|
| Capteurs | DHT11 (DHT22 si capteur externe) | GPIO15 |
| Capteurs | PIR | GPIO27 |
| Capteurs | Bouton MQTT on/off | GPIO4 → GND (SW2 sur la carte Keyestudio) |
| Capteurs | Bouton PIR on/off | GPIO17 → GND (SW1 sur la carte Keyestudio) |
| Capteurs | Bouton arrêt alerte | GPIO32 → GND (SW3 sur la carte Keyestudio, publie `maison/actionneurs/cmd/stop`) |
| Actionneurs | Buzzer | GPIO25 |
| Actionneurs | 3 LED séparées (via résistances, cathodes au GND) | R=26, G=12, B=14 |
| Actionneurs | Bouton d'arrêt d'alerte | GPIO32 → GND (facultatif, non câblé sur la plaquette actuelle : l'arrêt se fait avec SW3 de la Keyestudio ou depuis le site) |
| Actionneurs | Écran I2C (OLED SSD1306 ou LCD 1602) | SDA=18, SCL=33 |

Les boutons utilisent la résistance de pull-up interne.

### Montage sur un seul ESP32 (`esp32_unique/`)

Même câblage, avec un conflit réglé : le PIR reste sur GPIO27, la LED verte passe sur GPIO12 et l'écran sur SDA=18 / SCL=33 (carte sans IO21/IO22, IO13 est tirée au GND par la carte).

| Composant | Broche |
|---|---|
| DHT11 | GPIO15 |
| PIR | GPIO27 |
| Boutons MQTT / PIR / arrêt (vers GND) | GPIO4 / GPIO5 / GPIO18 (sur la carte Keyestudio : SW2=IO4, SW1=IO17, SW3=IO32, voir `main.py`) |
| Buzzer | GPIO25 |
| LED rouge / verte / bleue | GPIO26 / GPIO12 / GPIO14 |
| Écran I2C | SDA=18, SCL=33 |

Sur la carte Keyestudio, les LED, boutons, buzzer, DHT11 et PIR ont déjà leurs résistances : il suffit de relier chaque connecteur à sa broche GPIO. Dans ce mode l'ESP publie `maison/unique/status` (le dashboard en déduit l'état des deux « ESP »), et l'alerte se déclenche en local même si MQTT est coupé. Quand on revient à deux cartes, elles effacent ce statut à la connexion.

## Topics MQTT

| Topic | Émetteur | Contenu |
|---|---|---|
| `maison/capteurs/status` | ESP capteurs (LWT) | `online` / `offline` / `paused` |
| `maison/capteurs/components` | ESP capteurs | `{"dht":bool,"pir":bool}` |
| `maison/capteurs/dht` | ESP capteurs | `{"temp":..,"hum":..}` |
| `maison/capteurs/motion` | ESP capteurs | `1` à chaque détection |
| `maison/capteurs/pir_enabled` | ESP capteurs | `1` / `0` |
| `maison/unique/status` | ESP unique (LWT) | `online` / `offline` / `paused` : remplace les deux statuts quand tout est sur une carte |
| `maison/surveillance` | web (retenu) | `1` / `0` |
| `maison/actionneurs/status` | ESP actionneurs (LWT) | `online` / `offline` |
| `maison/actionneurs/components` | ESP actionneurs | `{"buzzer","led","oled","button"}` |
| `maison/actionneurs/alert` | ESP actionneurs | `1` / `0` |
| `maison/actionneurs/state` | ESP actionneurs | `{"alert","buzzer","tone"}` |
| `maison/actionneurs/cmd/stop` | web | arrête l'alerte (le bouton physique agit directement sur l'ESP actionneurs) |
| `maison/actionneurs/cmd/tone` | web | fréquence en Hz |

C'est l'ESP actionneurs qui déclenche l'alerte : mouvement reçu + surveillance active + PIR actif.

## Broker

Mosquitto 2 dans Docker (`broker/docker-compose.yml`, `broker/config/mosquitto.conf`, `broker/config/acl`, `broker/config/passwd` non versionné), authentification obligatoire, pas de connexion anonyme. Les ESP32 se connectent en MQTT sur TLS (port 8883), le navigateur en WebSocket.

Tout est sur le VPS OVH (`mqtt.matteo-marchiset.fr`) : les ESP32 se connectent en MQTT sur TLS (port 8883) et le dashboard en WSS sur le port 8884. L'URL du dashboard est donc `wss://mqtt.matteo-marchiset.fr:8884` (variable `NEXT_PUBLIC_MQTT_URL`). Le broker tourne dans `~/mosquitto` sur le VPS (`broker/` en est une copie : compose, `mosquitto.conf`, `acl`, `renew.sh`). Les certificats sont copiés dans `certs/` par `renew.sh`.

Le certificat Let's Encrypt est renouvelé sur le VPS OVH avec `broker/renew.sh` (certbot, challenge DNS OVH). Pour changer un mot de passe MQTT, utiliser `broker/set-password.sh <utilisateur>` ; les mots de passe ne sont jamais dans le dépôt (`constants.py`, `.env` et `*.ini` sont ignorés).

## Mise en route

1. Broker : voir la section « Broker » ci-dessous (Mosquitto en Docker, TLS, deux utilisateurs `maison` et `web`).
2. Sur chaque ESP : copier `constants.example.py` en `constants.py` et le remplir.
3. Flasher MicroPython, puis copier les fichiers :

```bash
mpremote fs cp esp32_capteurs/main.py :main.py
mpremote fs cp esp32_capteurs/constants.py :constants.py
# pour l'ESP actionneurs :
mpremote mip install ssd1306
mpremote fs cp esp32_actionneurs/main.py :main.py
mpremote fs cp esp32_actionneurs/constants.py :constants.py
```

4. Webapp : `cd webapp && cp .env.example .env`, remplir, puis `npm install && npm run dev` (http://localhost:3000). `npm run build` produit le site statique dans `webapp/out`. Le navigateur demande le mot de passe de l'utilisateur MQTT `web` (gardé dans le navigateur, jamais dans le build). Le build de production refuse une `NEXT_PUBLIC_MQTT_URL` qui contient des identifiants.
5. Firebase : créer un projet, activer Firestore en mode production et publier ces règles (écriture seule, sans serveur ni authentification), puis mettre les clés web dans `.env`. Les alertes reçues pendant que la page est ouverte sont écrites dans la collection `alertes` (`date` en heure locale avec décalage, `createdAt` en horodatage serveur).

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /alertes/{id} {
      allow create: if request.resource.data.keys().hasAll(['date'])
                    && request.resource.data.date is string;
      allow read, update, delete: if false;
    }
  }
}
```

## Sécurité du broker

Le dashboard est public et son mot de passe est saisi par l'utilisateur, donc l'utilisateur `web` est limité par une ACL Mosquitto : il lit `maison/#` et n'écrit que sur `maison/surveillance`, `maison/actionneurs/cmd/#` et `maison/capteurs/cmd/pir`. L'utilisateur `maison` (ESP32) garde tous les droits.

```
user maison
topic readwrite #

user web
topic read maison/#
topic write maison/surveillance
topic write maison/actionneurs/cmd/#
topic write maison/capteurs/cmd/pir
```

## Publication du dashboard

Le dashboard est déployé avec Coolify sur le VPS OVH, à partir du `webapp/Dockerfile` (build pack Dockerfile, base directory `/webapp`, port 80). Dans Coolify, déclarer comme variables de build `NEXT_PUBLIC_MQTT_URL` (`wss://mqtt.matteo-marchiset.fr:8884`) et les quatre `NEXT_PUBLIC_FIREBASE_*`. Ce ne sont pas des secrets : tout ce qui est dans le build est public.

## Auto-évaluation

Les deux cartes et le dashboard ont été testés ensemble sur le matériel. Écarts avec l'énoncé : DHT11 au lieu du DHT22, trois LED séparées au lieu d'une LED RGB. La tonalité ne change que si le buzzer est passif. Barème de l'énoncé : dashboard (1+1+1+1+1+3), surveillance (3), MQTT (1), en ligne (2).

| Critère | Points | État du code | Testé sur carte |
|---|---|---|---|
| Tonalité du buzzer | 1 | fait | oui (la note ne change que sur buzzer passif) |
| Graphique temp/humidité | 1 | fait | oui |
| Histogramme jour/nuit | 1 | fait | oui |
| Persistance Firebase | – | fait | oui (document dans `alertes`) |
| Température moyenne | 1 | fait | oui |
| Dashboard personnalisable | 1 | fait (drag & drop, masquage) | oui |
| État des composants | 3 | fait | oui |
| Surveillance et alerte | 3 | fait (arrêt par SW3 de la carte capteurs ou depuis le site) | oui sur le montage à une seule carte ; le montage à deux cartes n'a pas été retesté depuis le déplacement du bouton |
| MQTT | 1 | fait | oui |
| Broker, BDD et UI en ligne | 2 | fait (broker sur le VPS, Firestore, dashboard sur Coolify) | oui (dashboard sur `maison.matteo-marchiset.fr`) |
