# Fiche code : esp32_unique/main.py

Le programme tourne sur l'ESP32 en MicroPython. Il tient en trois temps : **préparer** (broches, écran), **se connecter** (Wi-Fi, MQTT), puis **boucler** pour toujours.

## 1. Préparer : les entrées et sorties

```python
btn_stop = Pin(PIN_BTN_STOP, Pin.IN, Pin.PULL_UP)
buzzer = PWM(Pin(PIN_BUZZER), freq=1000, duty=0)
rgb = [PWM(Pin(p), freq=1000, duty=0) for p in PINS_LED]
```

- `Pin.IN` + `PULL_UP` : un bouton relié au GND. Valeur **1** au repos, **0** quand on appuie.
- `PWM` : un signal qui alterne vite entre 0 et 1. La **fréquence** donne la note du buzzer, le **duty** (0 à 1023) donne l'intensité. `duty=0` : silence ou LED éteinte.
- La liste `rgb` est construite en une ligne (compréhension de liste) : une PWM par LED.

## 2. Se connecter : le MQTT

```python
c = MQTTClient(MQTT_CLIENT_ID + "-all", MQTT_BROKER, port=MQTT_PORT,
               user=MQTT_USER, password=MQTT_PASSWORD, ssl=MQTT_SSL, keepalive=30)
c.set_last_will((U + "status").encode(), b"offline", retain=True)
c.set_callback(on_message)
c.connect()
client = c
```

- `set_last_will` : si la carte disparaît, le broker publie `offline` à sa place.
- `set_callback` : `on_message` sera appelée à chaque message reçu.
- `client = c` vient **après** `c.connect()`. Si la connexion échoue, `client` reste vide et on évite l'erreur `ENOTCONN`.
- `retain=True` : le broker garde le dernier message pour le site qui s'ouvre plus tard.
- Les messages sont des **octets** (`b"1"`) ou du JSON : `json.dumps({"temp": t, "hum": h})`.

## 3. Recevoir : le callback

```python
def on_message(topic, msg):
    t = topic.decode()
    if t == SURV:
        surveillance = msg == b"1"
    elif t == A + "cmd/stop":
        stop_alert()
    elif t == A + "cmd/tone":
        tone = max(100, min(5000, int(msg)))
```

- `topic.decode()` : on passe des octets à du texte pour comparer.
- `max(100, min(5000, …))` : la note reste entre 100 et 5000 Hz, même si le site envoie n'importe quoi.
- `global` est nécessaire dans la vraie fonction pour **modifier** `surveillance`, `tone`…

## 4. Le bouton avec anti-rebond

```python
def pressed(pin, state):
    if pin.value() == 0 and not state["down"]:
        state["down"] = True
        time.sleep_ms(30)
        return True
    if pin.value() == 1:
        state["down"] = False
    return False
```

- Retourne `True` **une seule fois** par appui (front descendant).
- `state["down"]` retient « le bouton est déjà enfoncé ». Il se réarme au relâchement.
- `sleep_ms(30)` ignore les rebonds du contact.
- Un dictionnaire par bouton (`s_stop`, `s_mqtt`, `s_pir`) garde cet état.

## 5. La boucle principale

```python
while True:
    now = time.ticks_ms()
    try:
        if time.ticks_diff(now, last_dht) > 5000:   # toutes les 5 s
            last_dht = now
            ...
    except Exception as e:
        lost(e)
    time.sleep_ms(20)
```

- Pas de `sleep(5)` : on **compare des horloges**. Le programme reste réactif (boutons, alerte, réseau) pendant que le DHT attend ses 5 s.
- `ticks_diff` est obligatoire : `ticks_ms` repart de zéro après un moment, la soustraction directe serait fausse.
- Le `try/except` autour de tout : une erreur réseau n'arrête pas le programme, elle déclenche une reconnexion dans 5 s.
- `sleep_ms(20)` laisse respirer le processeur.

## 6. Le mouvement et l'alerte

```python
v = pir.value()
if pir_enabled and v == 1 and last_pir == 0:   # front montant
    if surveillance:
        start_alert()
    pub(C + "motion", b"1")
last_pir = v
```

- On compare avec la valeur du tour précédent (`last_pir`) pour ne réagir qu'au **passage** de 0 à 1.
- L'alerte démarre **en local** : elle marche sans réseau.
- Pendant l'alerte, toutes les 250 ms : `set_rgb(COLORS[step % len(COLORS)])` change la couleur, et `buzzer_on = step % 2 == 0` alterne son et silence. Le `%` (modulo) fait boucler l'indice.
- `stop_alert()` coupe buzzer et LED **avant** de publier l'état.

## 7. Garder la connexion

```python
if time.ticks_diff(now, last_ping) > 15000:
    last_ping = now
    client.ping()
client.check_msg()
```

- `keepalive=30` : le broker coupe un client silencieux après 45 s.
- `ping()` toutes les 15 s prouve que la carte est vivante.
- `check_msg()` lit **sans bloquer** les messages arrivés, et appelle `on_message`.

## À retenir

| Idée | Où |
|---|---|
| Une boucle, pas de threads | `while True` |
| Le temps se compare, il ne se bloque pas | `ticks_ms`, `ticks_diff` |
| Rien ne plante sur une erreur réseau | `try/except` + `lost()` |
| L'alerte ne dépend pas du réseau | `start_alert()` local |
| L'état est gardé pour le site | `retain=True` |

## MicroPython contre Python

Même langage, version réduite. Modules propres à la carte : `machine` (broches, PWM, I2C), `network` (Wi-Fi), `umqtt.simple` (MQTT). Pas de threads ici, pas de `time.time()` précis : on utilise `ticks_ms`.
