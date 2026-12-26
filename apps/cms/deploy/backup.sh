#!/usr/bin/env bash
# Backs up the CMS: its MongoDB database (DATABASE_URL in .env, wherever it runs) and, while uploads are stored on this
# server (no S3_BUCKET), the media volume. Checks that each backup can be read, and deletes old ones.
#
#   ./deploy/backup.sh                   # back up now
#   ./deploy/backup.sh --restore         # says how to restore; changes nothing
#
# Nightly, from `crontab -e` on the app server:
#
#   15 4 * * * $HOME/payloadcms/apps/cms/deploy/backup.sh >> $HOME/backups/cms.log 2>&1
#
# Settings, in .env:
#   BACKUP_DIR      where they go; ~/backups/cms by default
#   BACKUP_DAYS     how long they're kept there; 14 by default
#   BACKUP_S3_URI   e.g. s3://my-backups/cms: also copied there, with the AWS CLI (private bucket; its lifecycle rules
#                   delete the old ones). Without it, losing this server loses the backups on it.
#
# A backup holds everything in the CMS, private records included: keep it as private as the database.
set -euo pipefail
umask 077

cd "$(dirname "${BASH_SOURCE[0]}")/.."
# shellcheck source=lib.sh
source deploy/lib.sh
require_env_file

# mongodump and mongorestore of the MongoDB tools; they work with older and newer servers
MONGO_IMAGE=mongo:8.0
MEDIA_VOLUME=payload-cms_media

if [[ "${1:-}" == --restore ]]; then
  cat <<TEXT
Restoring replaces what's there now: back that up first. In $(pwd), with the CMS stopped (docker compose stop cms):

  Database (DATABASE_URL's user needs write access to it):
    source deploy/lib.sh
    docker run --rm -i -v FILE.archive.gz:/backup.gz:ro --add-host host.docker.internal:host-gateway \\
      --entrypoint mongorestore $MONGO_IMAGE --config /dev/stdin --archive=/backup.gz --gzip --drop \\
      <<< "uri: \\"\$(env_value DATABASE_URL)\\""

  Media:
    docker run --rm -i -v $MEDIA_VOLUME:/media busybox tar xzf - -C /media < FILE.media.tgz

Then: docker compose up -d cms
TEXT
  exit 0
fi

database_url="$(env_value DATABASE_URL)"
dir="$(env_value BACKUP_DIR)"
dir="${dir:-$HOME/backups/cms}"
dir="${dir/#\~/$HOME}"
days="$(env_value BACKUP_DAYS)"
days="${days:-14}"
s3="$(env_value BACKUP_S3_URI)"

if [[ -z "$database_url" || "$database_url" == *CHANGE_ME* ]]; then
  echo "DATABASE_URL must be set in .env" >&2
  exit 1
fi
if [[ ! "$days" =~ ^[1-9][0-9]*$ ]]; then
  echo "BACKUP_DAYS must be a number of days, 1 or more: $days" >&2
  exit 1
fi

mkdir -p "$dir"
name="$dir/cms-$(date +%Y%m%d-%H%M%S)"
trap 'rm -f "$name".*.part' EXIT

keep() {
  mv "$1.part" "$1"
  echo "$(date -Is) Backed up to $1 ($(du -h "$1" | cut -f1))"
  if [[ -n "$s3" ]]; then
    aws s3 cp --only-show-errors "$1" "${s3%/}/$(basename "$1")"
  fi
}

# The connection string goes through standard input, so it isn't in the list of running programs
database="$name.archive.gz"
if ! log="$(docker run --rm -i --add-host host.docker.internal:host-gateway --entrypoint mongodump "$MONGO_IMAGE" \
  --config /dev/stdin --archive --gzip <<<"uri: \"$database_url\"" 2>&1 >"$database.part")"; then
  echo "$(date -Is) mongodump failed:" >&2
  sed -E 's#://[^@ ]+@#://***@#g' <<<"$log" | tail -n 5 >&2
  exit 1
fi

# A backup cut short, or without the CMS's users, doesn't count, and never pushes a good one out
if ! gzip -t "$database.part" 2>/dev/null \
  || ! gzip -dc "$database.part" | grep -aq 'users'; then
  echo "$(date -Is) The database backup can't be read back: not kept, and no older one was deleted." >&2
  exit 1
fi
keep "$database"

if [[ -z "$(env_value S3_BUCKET)" ]]; then
  media="$name.media.tgz"
  docker run --rm -v "$MEDIA_VOLUME:/media:ro" busybox tar czf - -C /media . >"$media.part"
  gzip -t "$media.part"
  keep "$media"
fi

[[ -n "$s3" ]] || echo "Note: BACKUP_S3_URI is empty, so these backups are only on this server." >&2

find "$dir" -maxdepth 1 -type f \( -name 'cms-????????-??????.archive.gz' -o -name 'cms-????????-??????.media.tgz' \) \
  -mtime "+$days" -print -delete
