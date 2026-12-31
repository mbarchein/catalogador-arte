#!/usr/bin/env bash
# Test of the reuse of files between dumps (RNF-113), against a real S3 in a
# container: what matters here is what rclone decides to download again, and a
# simulated rclone would not say. It needs neither the stack nor credentials.
#
# How it is known that a file was NOT downloaded: it is the same inode as in the
# earlier dump. A download always creates a new one.
#
#   make volcado-test
set -euo pipefail

cd "$(dirname "$0")"
# shellcheck source=docker/espejo.sh
. ./espejo.sh

RED="espejo-test-$$"
SERVIDOR="espejo-test-s3-$$"
trabajo=$(mktemp -d)
limpiar() {
  docker rm -f "$SERVIDOR" > /dev/null 2>&1 || true
  docker network rm "$RED" > /dev/null 2>&1 || true
  rm -rf "$trabajo"
}
trap limpiar EXIT
cd "$trabajo"

fallos=0
comprobar() { # $1 descripción  $2… orden que ha de cumplirse
  local descripcion=$1
  shift
  if "$@"; then
    echo "  ✓ $descripcion"
  else
    echo "  ✗ $descripcion" >&2
    fallos=$((fallos + 1))
  fi
}
contiene() { [ "$(cat "$1" 2>/dev/null)" = "$2" ]; }
no_existe() { ! [ -e "$1" ]; }

docker network create "$RED" > /dev/null
docker run -d --name "$SERVIDOR" --network "$RED" --entrypoint sh \
  -e ROOT_ACCESS_KEY=clave -e ROOT_SECRET_KEY=secreto-de-test \
  versity/versitygw:v1.12.0 \
  -c 'mkdir -p /data/cubo && exec versitygw --port :9000 --region local --health /health posix /data' \
  > /dev/null
for _ in $(seq 30); do
  docker exec "$SERVIDOR" wget -qO- http://127.0.0.1:9000/health > /dev/null 2>&1 && break
  sleep 1
done

# Uploads the «cubo» folder as it is. In parts from 5 MB on and without rclone's own
# MD5, which is how the application leaves the large masters.
subir() {
  docker run --rm --network "$RED" \
    -e RCLONE_CONFIG_S3_TYPE=s3 -e RCLONE_CONFIG_S3_PROVIDER=Other \
    -e RCLONE_CONFIG_S3_ENDPOINT="http://$SERVIDOR:9000" \
    -e RCLONE_CONFIG_S3_ACCESS_KEY_ID=clave \
    -e RCLONE_CONFIG_S3_SECRET_ACCESS_KEY=secreto-de-test \
    -e RCLONE_CONFIG_S3_REGION=local \
    -v "$trabajo/cubo:/entrada:ro" \
    rclone/rclone:1.76.1 sync /entrada s3:cubo --config "" --log-level ERROR \
      --s3-upload-cutoff 5M --s3-chunk-size 5M --s3-disable-checksum
}
volcar() { # $1 nombre del volcado
  destino="volcados/$1"
  ESPEJO_RED="$RED" espejo "http://$SERVIDOR:9000" clave secreto-de-test local cubo masters \
    > "$trabajo/rclone.log" 2>&1 || { cat "$trabajo/rclone.log" >&2; exit 1; }
}

mkdir -p cubo/AR-0001
echo igual > cubo/AR-0001/igual.jpg
echo antes > cubo/AR-0001/cambia.jpg
echo retirado > cubo/AR-0001/retirado.jpg
head -c 11000000 /dev/urandom > cubo/AR-0001/partes.dng
subir

echo "→ RNF-113: un volcado reutiliza los ficheros de los anteriores"
volcar 20260101-0000
v1=volcados/20260101-0000/masters/AR-0001
comprobar "el primer volcado lo descarga todo" cmp -s cubo/AR-0001/partes.dng "$v1/partes.dng"

# A more recent dump, cut short: without most of the files and with a half-finished one.
v2=volcados/20260102-0000/masters/AR-0001
mkdir -p "$v2"
echo medio > "$v2/partes.dng.abcd1234.partial"
# And another with no photographs at all.
mkdir -p volcados/20260103-0000

echo despues > cubo/AR-0001/cambia.jpg
echo nuevo > cubo/AR-0001/nuevo.jpg
rm cubo/AR-0001/retirado.jpg
subir
volcar 20260104-0000
v4=volcados/20260104-0000/masters/AR-0001

comprobar "lo que no ha cambiado no se descarga" test "$v1/igual.jpg" -ef "$v4/igual.jpg"
comprobar "tampoco un máster subido por partes, que no tiene MD5" \
  test "$v1/partes.dng" -ef "$v4/partes.dng"
comprobar "lo nuevo se descarga" contiene "$v4/nuevo.jpg" nuevo
comprobar "lo que ha cambiado se descarga" contiene "$v4/cambia.jpg" despues
comprobar "y el volcado anterior conserva su versión" contiene "$v1/cambia.jpg" antes
comprobar "lo retirado del bucket no aparece en el volcado nuevo" no_existe "$v4/retirado.jpg"
comprobar "y el volcado anterior lo conserva" contiene "$v1/retirado.jpg" retirado
comprobar "los restos de una descarga cortada no se heredan" \
  no_existe "$v4/partes.dng.abcd1234.partial"

rm -r volcados/20260101-0000
comprobar "borrar un volcado antiguo no afecta al nuevo" \
  cmp -s cubo/AR-0001/partes.dng "$v4/partes.dng"

echo
if [ "$fallos" -gt 0 ]; then
  echo "Tests de la copia de ficheros: $fallos fallo(s)" >&2
  exit 1
fi
echo "Tests de la copia de ficheros OK"
