#!/bin/sh
# Usage : ./set-password.sh <utilisateur>   (crée ou met à jour config/passwd, puis redémarre le broker)
set -e
[ -n "$1" ] || { echo "usage: $0 <utilisateur>"; exit 1; }
cd "$(dirname "$0")"
touch config/passwd
docker run --rm -it -v "$PWD/config:/c" eclipse-mosquitto:2 mosquitto_passwd -b /c/passwd "$1" "$(printf 'Mot de passe: ' >&2; stty -echo; read p; stty echo; echo >&2; echo "$p")"
docker compose restart mosquitto 2>/dev/null || true
