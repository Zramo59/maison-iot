#!/bin/sh
# Renouvelle le certificat (certbot, challenge DNS OVH) et le copie pour Mosquitto (uid 1883).
# ovh.ini contient les identifiants de l'API OVH : jamais dans le dépôt.
cd "$(dirname "$0")" || exit 1
docker run --rm -v $PWD/letsencrypt:/etc/letsencrypt -v $PWD/ovh.ini:/ovh.ini:ro certbot/dns-ovh renew --dns-ovh --dns-ovh-credentials /ovh.ini --dns-ovh-propagation-seconds 60 -q
D=letsencrypt/live/mqtt.matteo-marchiset.fr
sudo mkdir -p certs
sudo cp -L $D/fullchain.pem $D/privkey.pem certs/
sudo chown -R 1883:1883 certs
sudo chmod 600 certs/privkey.pem
docker restart mosquitto >/dev/null 2>&1 || true
