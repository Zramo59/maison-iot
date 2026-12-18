# Fiche oral : esp32_unique/main.py

**En une phrase** : un ESP32 lit la température et le mouvement, commande buzzer, LED et écran, et parle en MQTT avec un site web. L'alerte marche même sans réseau.

## Le déroulé (5 min)
1. Matériel et broches (bloc `BROCHES`, tout en haut).
2. Une boucle `while True` qui vérifie tout à chaque tour.
3. MQTT : publier, s'abonner, messages retenus.
4. L'alerte : mouvement, buzzer, LED, arrêt.
5. Fiabilité : reconnexion et `ping`.

## Les blocs à retenir
| Bloc | Ce qu'il fait |
|---|---|
| `Pin(..., PULL_UP)` | Bouton vers GND : 1 au repos, 0 appuyé |
| `PWM` | Buzzer (fréquence = la note) et LED (`duty`) |
| `i2c.scan()` | Trouve l'écran : `0x3C` OLED, `0x27`/`0x3F` LCD |
| `wifi()` | Se connecte et attend `isconnected()` |
| `pub()` | Envoie seulement si `client` existe, `retain=True` pour garder le dernier état |
| `on_message()` | Reçoit surveillance, arrêt, tonalité (bornée 100 à 5000 Hz) |
| `connect()` | Dernière volonté `offline`, abonnements, puis `online` |
| `pressed()` | Front descendant + anti-rebond de 30 ms |
| `stop_alert()` | Coupe buzzer et LED d'abord, publie ensuite |
| boucle | Boutons, alerte, écran, DHT (5 s), mouvement, MQTT, dans un `try/except` |

## Les mots à savoir dire
- **Front montant** : mouvement 0 → 1, une seule alerte par passage.
- **`ticks_ms` / `ticks_diff`** : comparer des horloges au lieu de bloquer avec `sleep`. `ticks_diff` gère le retour à zéro du compteur.
- **Messages retenus** : le site qui s'ouvre reçoit tout de suite l'état courant.
- **Dernière volonté** : si la carte disparaît, le broker publie `offline` à sa place.
- **keepalive 30 s + `ping()` toutes les 15 s** : sinon le broker coupe un client silencieux après 45 s.
- **`client` rempli seulement après `connect()`** : évite l'erreur `ENOTCONN`.

## Python et MicroPython
Même langage, version réduite pour 520 Ko de RAM. Modules propres à la carte : `machine`, `network`, `umqtt.simple`. Un seul fil d'exécution, donc une boucle qui vérifie des temps (scrutation).

## Réponses courtes
- **Pourquoi MQTT ?** Léger, abonnement, messages retenus, détection de panne.
- **Wi-Fi coupé ?** L'alerte continue en local, reconnexion toutes les 5 s.
- **Pourquoi `b"1"` ?** MQTT transporte des octets.
- **Sécurité ?** TLS (port 8883), identifiants, droits limités par une ACL, mots de passe hors du dépôt.

## Limites à assumer
DHT11 lent et peu précis. Pas de chien de garde (`WDT`). Scrutation toutes les 20 ms au lieu d'interruptions. Note du buzzer variable seulement s'il est passif. Mouvement publié même surveillance coupée, pour l'histogramme.
