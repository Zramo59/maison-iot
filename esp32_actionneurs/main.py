# ESP32 n°2 : actionneurs (kit LAFVIN, montage sur breadboard)
#   Buzzer             -> GPIO25 (l'autre patte au GND)
#   LED RGB            -> R=GPIO26, G=GPIO12, B=GPIO14 (via 220 ohms, patte commune au GND = cathode commune)
#   Bouton d'arret     -> GPIO32 (l'autre patte au GND, pull-up interne)
#   Ecran (facultatif) -> SDA=GPIO18, SCL=GPIO33, VCC 3.3V, GND
#       OLED SSD1306 (adresse 0x3C, lib : mpremote mip install ssd1306)
#       ou LCD 1602 avec adaptateur I2C (adresse 0x27 / 0x3F)
import time
import json
import network
from machine import Pin, PWM, SoftI2C
from umqtt.simple import MQTTClient
from constants import *

C = "maison/capteurs/"
A = "maison/actionneurs/"
SURV = "maison/surveillance"

btn_stop = Pin(32, Pin.IN, Pin.PULL_UP)
buzzer = PWM(Pin(25), freq=1000, duty=0)
rgb = [PWM(Pin(p), freq=1000, duty=0) for p in (26, 12, 14)]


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
    i2c = SoftI2C(scl=Pin(33), sda=Pin(18), freq=100000)
    addrs = i2c.scan()
    if 0x3C in addrs:
        screen = OLED(i2c)
    elif 0x27 in addrs or 0x3F in addrs:
        screen = LCD1602(i2c, 0x27 if 0x27 in addrs else 0x3F)
except Exception as e:
    print("Ecran KO", e)

surveillance = False
pir_enabled = True
alert = False
tone = 1000
buzzer_on = False
client = None
COLORS = [(1, 0, 0), (0, 1, 0), (0, 0, 1), (1, 1, 0), (1, 0, 1), (0, 1, 1)]


def wifi():
    sta = network.WLAN(network.STA_IF)
    sta.active(True)
    if not sta.isconnected():
        sta.connect(WIFI_SSID, WIFI_PASSWORD)
        while not sta.isconnected():
            time.sleep(0.2)


def set_rgb(c):
    for pwm, v in zip(rgb, c):
        pwm.duty(1023 if v else 0)


def pub(topic, msg, retain=False):
    if client:
        client.publish(topic.encode(), msg, retain=retain)


def publish_state():
    pub(A + "alert", b"1" if alert else b"0", True)
    pub(A + "state", json.dumps({"alert": alert, "buzzer": buzzer_on, "tone": tone}), True)


def start_alert():
    global alert
    if not alert:
        alert = True
        publish_state()


def stop_alert():
    global alert, buzzer_on
    if alert:
        alert = False
        buzzer_on = False
        buzzer.duty(0)
        set_rgb((0, 0, 0))
        publish_state()


def on_message(topic, msg):
    global surveillance, pir_enabled, tone
    t = topic.decode()
    if t == SURV:
        surveillance = msg == b"1"
        if not surveillance:
            stop_alert()
    elif t == C + "pir_enabled":
        pir_enabled = msg == b"1"
    elif t == C + "motion":
        if surveillance and pir_enabled:
            start_alert()
    elif t == A + "cmd/stop":
        stop_alert()
    elif t == A + "cmd/tone":
        try:
            tone = max(100, min(5000, int(msg)))
            publish_state()
        except ValueError:
            pass


def connect():
    global client
    client = MQTTClient(MQTT_CLIENT_ID + "-act", MQTT_BROKER, port=MQTT_PORT,
                        user=MQTT_USER, password=MQTT_PASSWORD, ssl=MQTT_SSL,
                        keepalive=30)
    client.set_last_will((A + "status").encode(), b"offline", retain=True)
    client.set_callback(on_message)
    client.connect()
    for t in (SURV, C + "pir_enabled", C + "motion", A + "cmd/stop", A + "cmd/tone"):
        client.subscribe(t.encode())
    client.publish(b"maison/unique/status", b"", retain=True)   # efface le statut du montage a un ESP
    client.publish((A + "status").encode(), b"online", retain=True)
    client.publish((A + "components").encode(),
                   json.dumps({"buzzer": True, "led": True, "oled": screen is not None, "button": False}),
                   retain=True)
    publish_state()


def draw():
    if not screen:
        return
    screen.lines(("ALERTE!" if alert else "RAS") + " Surv:" + ("ON" if surveillance else "OFF"),
                 "Bz:" + ("ON " if buzzer_on else "OFF") + " %dHz" % tone)


wifi()
connect()
last_draw = last_step = last_ping = 0
btn_down = False
step = 0

while True:
    now = time.ticks_ms()

    # alerte : couleurs qui defilent + bip intermittent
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

    # bouton d'arret local : agit directement, sans passer par MQTT
    if btn_stop.value() == 0 and not btn_down:
        btn_down = True
        time.sleep_ms(30)
        stop_alert()
    elif btn_stop.value() == 1:
        btn_down = False

    if time.ticks_diff(now, last_draw) > 500:
        last_draw = now
        try:
            draw()
        except OSError:
            pass

    try:
        if time.ticks_diff(now, last_ping) > 15000:   # keepalive : sinon le broker coupe apres 45 s
            last_ping = now
            client.ping()
        client.check_msg()
    except Exception:
        print("MQTT perdu, reconnexion")
        client = None
        try:
            wifi()
            connect()
        except Exception:
            time.sleep(2)
    time.sleep_ms(20)
