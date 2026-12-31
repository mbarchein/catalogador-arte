# shellcheck shell=bash
# Copies a bucket into the dump in progress, reusing what earlier dumps already
# downloaded. Sourced by db-pull.sh and by its test (espejo.test.sh).
#
# The reason is B2's free tier: 1 GB of download a day, and the masters alone are
# about that. An archive file hardly ever changes, so fetching it again on each dump
# spent the day's allowance on bytes that were already on the disk.

# Fills a folder of the new dump with hard links to the earlier dumps' files. Each
# dump goes on being complete and can be deleted without affecting the others, and a
# repeated photograph takes up disk space only once.
#
# ALL the earlier dumps are gone through and not only the last one, which may have
# been made without masters or have been cut short halfway. From oldest to newest, so
# that the most recent version of each file is the one that remains.
sembrar() { # $1 carpeta de volcados  $2 volcado nuevo  $3 subcarpeta
  local previo
  mkdir -p "$2/$3"
  for previo in "$1"/*/; do
    previo=${previo%/}
    if [ "$previo" = "$2" ] || [ ! -d "$previo/$3" ]; then continue; fi
    cp -alf "$previo/$3/." "$2/$3/"
  done
}

# With rclone, and its remote described in environment variables: with no mounted
# configuration file that the container leaves written as root and that afterwards there
# is no way of deleting from the host.
#
# `sync` and not `copy`: what was seeded and is no longer in the bucket has to go, or
# the dump would show files production does not have. It only deletes links in the new
# dump; the earlier ones keep theirs. For the same reason a changed file does not
# alter the old dumps: rclone downloads to a temporary file and renames it. Do not add
# --inplace, which would write through the link.
#
# What decides whether a file is reused is its size and date and, if the date does not
# match, its MD5. Multipart masters have no MD5 in B2: there the date is what counts,
# and that is why the seeding preserves it (cp -a).
#
# `LIST_VERSION` 2 is the listing Supabase and B2 document, and rclone does not choose
# it for «Other».
#
# --user with the uid of whoever calls: what is downloaded has to end up
# owned by its owner and not by root, or `volcados/` becomes undeletable.
espejo() { # $1 endpoint  $2 clave  $3 secreto  $4 región  $5 bucket  $6 carpeta
  sembrar volcados "$destino" "$6"
  docker run --rm \
    ${ESPEJO_RED:+--network "$ESPEJO_RED"} \
    --user "$(id -u):$(id -g)" \
    -e RCLONE_CONFIG_S3_TYPE=s3 \
    -e RCLONE_CONFIG_S3_PROVIDER=Other \
    -e RCLONE_CONFIG_S3_LIST_VERSION=2 \
    -e RCLONE_CONFIG_S3_ENDPOINT="$1" \
    -e RCLONE_CONFIG_S3_ACCESS_KEY_ID="$2" \
    -e RCLONE_CONFIG_S3_SECRET_ACCESS_KEY="$3" \
    -e RCLONE_CONFIG_S3_REGION="$4" \
    -v "$PWD/$destino/$6:/salida" \
    rclone/rclone:1.76.1 sync "s3:$5" /salida \
      --config "" --stats 5s --stats-one-line --stats-log-level NOTICE
}
