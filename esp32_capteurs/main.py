# ESP32 n°1 : capteurs (DHT11 du kit FKS0001, PIR, 2 boutons)
# Cablage : DHT11 -> GPIO15 | PIR -> GPIO27
#           Bouton MQTT on/off -> GPIO4 (vers GND) | Bouton PIR on/off -> GPIO17 (vers GND)
import time
import json
import network
import dht
from machine import Pin
from umqtt.simple import MQTTClient
from constants import *

T = "maison/capteurs/"
dht_sensor = dht.DHT11(Pin(15))   # le kit FKS0001 a un DHT11 (mettre DHT22 si capteur externe)
pir = Pin(27, Pin.IN)
btn_mqtt = Pin(4, Pin.IN, Pin.PULL_UP)
btn_pir = Pin(17, Pin.IN, Pin.PULL_UP)
btn_stop = Pin(32, Pin.IN, Pin.PULL_UP)   # SW3 de la Keyestudio : arrete l'alerte (ordre envoye a l'ESP actionneurs)

mqtt_enabled = True
pir_enabled = True
dht_ok = False
last_pir = 0
client = None


def wifi():
    sta = network.WLAN(network.STA_IF)
    sta.active(True)
    if not sta.isconnected():
        sta.connect(WIFI_SSID, WIFI_PASSWORD)
        while not sta.isconnected():
            time.sleep(0.2)
    print("WiFi", sta.ifconfig()[0])


def on_message(topic, msg):
    # cet ESP ne recoit rien d'essentiel, mais accepte un ordre distant pour le PIR
    global pir_enabled
    if topic.decode() == T + "cmd/pir":
        pir_enabled = msg == b"1"
        publish_state()


def connect():
    global client
    c = MQTTClient(MQTT_CLIENT_ID + "-cap", MQTT_BROKER, port=MQTT_PORT,
                   user=MQTT_USER, password=MQTT_PASSWORD, ssl=MQTT_SSL,
                   keepalive=30)
    c.set_last_will((T + "status").encode(), b"offline", retain=True)
    c.set_callback(on_message)
    c.connect()
    client = c   # affecte seulement si la connexion a reussi (sinon client mort -> ENOTCONN)
    client.subscribe((T + "cmd/pir").encode())
    client.publish(b"maison/unique/status", b"", retain=True)   # efface le statut du montage a un ESP
    client.publish((T + "status").encode(), b"online", retain=True)
    publish_state()
    print("MQTT connecte")


def disconnect(reason=b"paused"):
    global client
    try:
        client.publish((T + "status").encode(), reason, retain=True)
        client.disconnect()
    except Exception:
        pass
    client = None


def publish_state():
    if client is None:
        return
    client.publish((T + "components").encode(),
                   json.dumps({"dht": dht_ok, "pir": pir_enabled}), retain=True)
    client.publish((T + "pir_enabled").encode(), b"1" if pir_enabled else b"0", retain=True)


def pressed(pin, state):
    """detecte un front descendant avec anti-rebond"""
    if pin.value() == 0 and not state["down"]:
        state["down"] = True
        time.sleep_ms(30)
        return True
    if pin.value() == 1:
        state["down"] = False
    return False


s_mqtt, s_pir, s_stop = {"down": False}, {"down": False}, {"down": False}
wifi()
try:
    connect()
except Exception as e:
    print("connexion KO", e)
last_dht = last_try = last_ping = 0


def lost():
    global client
    print("MQTT perdu, reconnexion")
    client = None


while True:
    now = time.ticks_ms()
    try:
        if pressed(btn_mqtt, s_mqtt):
            mqtt_enabled = not mqtt_enabled
            print("MQTT", mqtt_enabled)
            if mqtt_enabled:
                last_try = 0   # reconnexion immediate ci-dessous
            else:
                disconnect()

        if pressed(btn_stop, s_stop) and client:
            client.publish(b"maison/actionneurs/cmd/stop", b"1")
            print("Arret alerte demande")

        if pressed(btn_pir, s_pir):
            pir_enabled = not pir_enabled
            print("PIR", pir_enabled)
            publish_state()

        # --- mesure DHT toutes les 5 s
        if time.ticks_diff(now, last_dht) > 5000:
            last_dht = now
            try:
                dht_sensor.measure()
                ok = True
                t, h = dht_sensor.temperature(), dht_sensor.humidity()
            except OSError:
                ok = False
            if ok and client:
                client.publish((T + "dht").encode(), json.dumps({"temp": t, "hum": h}))
            if ok != dht_ok:
                dht_ok = ok
                publish_state()

        # --- mouvement : on publie sur front montant
        v = pir.value()
        if pir_enabled and v == 1 and last_pir == 0 and client:
            client.publish((T + "motion").encode(), b"1")
        last_pir = v

        # --- reception / maintien de connexion
        if client:
            if time.ticks_diff(now, last_ping) > 15000:   # keepalive : sinon le broker coupe apres 45 s
                last_ping = now
                client.ping()
            client.check_msg()
        elif mqtt_enabled and time.ticks_diff(now, last_try) > 5000:
            last_try = now
            wifi()
            connect()
    except Exception as e:
        # toute erreur (reseau, MQTT refuse)  : on abandonne ce client et on reessaie dans 5 s
        if client:
            lost()
        else:
            print("connexion KO", e)
    time.sleep_ms(50)
