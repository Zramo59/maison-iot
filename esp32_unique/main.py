# ESP32 unique : capteurs + actionneurs sur la meme carte (montage sans deuxieme plaquette).
# Pour deux cartes separees, utiliser esp32_capteurs/ et esp32_actionneurs/.
#
# Cablage (modifier le bloc BROCHES si la carte est cablee autrement) :
#   DHT11 -> GPIO15 | PIR -> GPIO27
#   Boutons de la carte Keyestudio : SW2 -> GPIO4 (MQTT on/off), SW1 -> GPIO17 (PIR on/off), SW3 -> GPIO32 (arret alerte)
#   Buzzer -> GPIO25 | LED rouge -> GPIO26, verte -> GPIO12, bleue -> GPIO14
#   Ecran I2C -> SDA=GPIO18, SCL=GPIO33 (OLED SSD1306 0x3C : mpremote mip install ssd1306,
#                                         ou LCD 1602 avec adaptateur I2C 0x27 / 0x3F)
import time
import json
import network
import dht
from machine import Pin, PWM, SoftI2C
from umqtt.simple import MQTTClient
from constants import *

# ---------- BROCHES ----------
PIN_DHT = 15
PIN_PIR = 27
PIN_BTN_MQTT = 4     # SW2 (jaune)
PIN_BTN_PIR = 17     # SW1 (rouge)
PIN_BTN_STOP = 32    # SW3 (vert)
PIN_BUZZER = 25
PINS_LED = (26, 12, 14)   # rouge, verte, bleue
PIN_SDA = 18
PIN_SCL = 33
# -----------------------------

C = "maison/capteurs/"
A = "maison/actionneurs/"
U = "maison/unique/"
SURV = "maison/surveillance"

dht_sensor = dht.DHT11(Pin(PIN_DHT))   # mettre DHT22 si capteur externe
pir = Pin(PIN_PIR, Pin.IN)
btn_mqtt = Pin(PIN_BTN_MQTT, Pin.IN, Pin.PULL_UP)
btn_pir = Pin(PIN_BTN_PIR, Pin.IN, Pin.PULL_UP)
btn_stop = Pin(PIN_BTN_STOP, Pin.IN, Pin.PULL_UP)
buzzer = PWM(Pin(PIN_BUZZER), freq=1000, duty=0)
rgb = [PWM(Pin(p), freq=1000, duty=0) for p in PINS_LED]
COLORS = [(1, 0, 0), (0, 1, 0), (0, 0, 1), (1, 1, 0), (1, 0, 1), (0, 1, 1)]


class LCD1602:
    """LCD HD44780 derriere un PCF8574 (RS=P0, E=P2, backlight=P3, data=P4..P7)"""

    def __init__(self, i2c, addr):
        self.i2c, self.addr = i2c, addr
        time.sleep_ms(50)
        for n in (0x30, 0x30, 0x30, 0x20):
            self._nibble(n, 0)
            time.sleep_ms(5)
        for cmd in (0x28, 0x0C, 0x06, 0x01):
            self._send(cmd, 0)
            time.sleep_ms(2)

    def _nibble(self, n, rs):
        for v in (n | rs | 0x08 | 0x04, n | rs | 0x08):
            self.i2c.writeto(self.addr, bytes([v]))
            time.sleep_us(60)

    def _send(self, val, rs):
        self._nibble(val & 0xF0, rs)
        self._nibble((val << 4) & 0xF0, rs)

    def lines(self, l0, l1):
        for row, text in enumerate((l0, l1)):
            self._send(0x80 | (0x40 if row else 0), 0)
            for ch in (text + " " * 16)[:16]:
                self._send(ord(ch), 1)


class OLED:
    def __init__(self, i2c):
        import ssd1306
        self.d = ssd1306.SSD1306_I2C(128, 64, i2c)

    def lines(self, l0, l1):
        self.d.fill(0)
        self.d.text(l0, 0, 10)
        self.d.text(l1, 0, 34)
        self.d.show()


# detection de l'ecran : annonce a l'application seulement s'il repond
screen = None
try:
    i2c = SoftI2C(scl=Pin(PIN_SCL), sda=Pin(PIN_SDA), freq=100000)
    addrs = i2c.scan()
    if 0x3C in addrs:
        screen = OLED(i2c)
    elif 0x27 in addrs or 0x3F in addrs:
        screen = LCD1602(i2c, 0x27 if 0x27 in addrs else 0x3F)
except Exception as e:
    print("Ecran KO", e)

mqtt_enabled = True
pir_enabled = True
surveillance = False
alert = False
buzzer_on = False
tone = 1000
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


def pub(topic, msg, retain=False):
    if client:
        client.publish(topic.encode(), msg, retain=retain)


def publish_components():
    pub(C + "components", json.dumps({"dht": dht_ok, "pir": pir_enabled}), True)
    pub(A + "components", json.dumps(
        {"buzzer": True, "led": True, "oled": screen is not None, "button": True}), True)


def publish_alert_state():
    pub(A + "alert", b"1" if alert else b"0", True)
    pub(A + "state", json.dumps({"alert": alert, "buzzer": buzzer_on, "tone": tone}), True)


def publish_all():
    publish_components()
    pub(C + "pir_enabled", b"1" if pir_enabled else b"0", True)
    publish_alert_state()


def set_rgb(c):
    for pwm, v in zip(rgb, c):
        pwm.duty(1023 if v else 0)


def start_alert():
    global alert
    if not alert:
        alert = True
        publish_alert_state()


def stop_alert():
    global alert, buzzer_on
    if alert:
        # effets locaux d'abord : l'arret doit marcher meme sans reseau
        alert = False
        buzzer_on = False
        buzzer.duty(0)
        set_rgb((0, 0, 0))
        publish_alert_state()


def on_message(topic, msg):
    global surveillance, pir_enabled, tone
    t = topic.decode()
    if t == SURV:
        surveillance = msg == b"1"
        if not surveillance:
            stop_alert()
    elif t == C + "cmd/pir":
        pir_enabled = msg == b"1"
        publish_components()
        pub(C + "pir_enabled", b"1" if pir_enabled else b"0", True)
    elif t == A + "cmd/stop":
        stop_alert()
    elif t == A + "cmd/tone":
        try:
            tone = max(100, min(5000, int(msg)))
            publish_alert_state()
        except ValueError:
            pass


def connect():
    global client
    c = MQTTClient(MQTT_CLIENT_ID + "-all", MQTT_BROKER, port=MQTT_PORT,
                   user=MQTT_USER, password=MQTT_PASSWORD, ssl=MQTT_SSL,
                   keepalive=30)
    c.set_last_will((U + "status").encode(), b"offline", retain=True)
    c.set_callback(on_message)
    c.connect()
    client = c   # affecte seulement si la connexion a reussi (sinon client mort -> ENOTCONN)
    for t in (SURV, C + "cmd/pir", A + "cmd/stop", A + "cmd/tone"):
        client.subscribe(t.encode())
    # le statut unique remplace ceux des deux cartes : on efface leurs messages retenus
    client.publish((C + "status").encode(), b"", retain=True)
    client.publish((A + "status").encode(), b"", retain=True)
    client.publish((U + "status").encode(), b"online", retain=True)
    publish_all()
    print("MQTT connecte")


def disconnect(reason=b"paused"):
    global client
    try:
        client.publish((U + "status").encode(), reason, retain=True)
        client.disconnect()
    except Exception:
        pass
    client = None


def lost(e=None):
    global client
    print("MQTT perdu, reconnexion", repr(e))
    client = None


def pressed(pin, state):
    """detecte un front descendant avec anti-rebond"""
    if pin.value() == 0 and not state["down"]:
        state["down"] = True
        time.sleep_ms(30)
        return True
    if pin.value() == 1:
        state["down"] = False
    return False


def draw():
    if not screen:
        return
    screen.lines(("ALERTE!" if alert else "RAS") + " Surv:" + ("ON" if surveillance else "OFF"),
                 "Bz:" + ("ON " if buzzer_on else "OFF") + " %dHz" % tone)


s_mqtt, s_pir, s_stop = {"down": False}, {"down": False}, {"down": False}
wifi()
try:
    connect()
except Exception as e:
    print("connexion KO", e)
last_dht = last_try = last_draw = last_step = last_ping = 0
step = 0

while True:
    now = time.ticks_ms()
    try:
        # --- boutons
        if pressed(btn_stop, s_stop):
            print("Arret alerte")
            stop_alert()

        if pressed(btn_mqtt, s_mqtt):
            mqtt_enabled = not mqtt_enabled
            print("MQTT", mqtt_enabled)
            if mqtt_enabled:
                last_try = 0   # reconnexion immediate ci-dessous
            else:
                disconnect()

        if pressed(btn_pir, s_pir):
            pir_enabled = not pir_enabled
            print("PIR", pir_enabled)
            publish_components()
            pub(C + "pir_enabled", b"1" if pir_enabled else b"0", True)

        # --- alerte : couleurs qui defilent + bip intermittent
        if alert and time.ticks_diff(now, last_step) > 250:
            last_step = now
            step += 1
            set_rgb(COLORS[step % len(COLORS)])
            buzzer_on = step % 2 == 0
            if buzzer_on:
                buzzer.freq(tone)
                buzzer.duty(512)
            else:
                buzzer.duty(0)

        # --- ecran
        if time.ticks_diff(now, last_draw) > 500:
            last_draw = now
            try:
                draw()
            except OSError:
                pass

        # --- mesure DHT toutes les 5 s
        if time.ticks_diff(now, last_dht) > 5000:
            last_dht = now
            try:
                dht_sensor.measure()
                ok = True
                t, h = dht_sensor.temperature(), dht_sensor.humidity()
            except OSError:
                ok = False
            if ok:
                pub(C + "dht", json.dumps({"temp": t, "hum": h}))
            if ok != dht_ok:
                dht_ok = ok
                publish_components()

        # --- mouvement : front montant. L'alerte est locale (marche meme sans MQTT)
        v = pir.value()
        if pir_enabled and v == 1 and last_pir == 0:
            if surveillance:
                start_alert()
            pub(C + "motion", b"1")
        last_pir = v

        # --- reception / maintien de connexion
        if client:
            # keepalive de 30 s : sans PINGREQ le broker coupe apres 45 s si rien n'est publie
            if time.ticks_diff(now, last_ping) > 15000:
                last_ping = now
                client.ping()
            client.check_msg()
        elif mqtt_enabled and time.ticks_diff(now, last_try) > 5000:
            last_try = now
            wifi()
            connect()
    except Exception as e:
        # toute erreur (reseau, MQTT refuse) : on abandonne ce client et on reessaie dans 5 s
        if client:
            lost(e)
        else:
            print("connexion KO", e)
    time.sleep_ms(20)
