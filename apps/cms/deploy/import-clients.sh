#!/usr/bin/env bash
# Imports the clients of the old client files into Clients, as clients of your own company, and marks the contacts
# reviewed for EDMs (README: "Importing the old client files").
#
#   apps/cms/deploy/import-clients.sh ~/clients.csv --edm ~/edm.csv --client-of "Example Gems" --dry-run   # only check
#   apps/cms/deploy/import-clients.sh ~/clients.csv --edm ~/edm.csv --client-of "Example Gems"             # import
#
# Clients imported before are kept as they are, so running it again is safe. Delete both files from the server
# afterwards: they hold personal data.
#
# Runs scripts/import-clients.ts in the image's build stage, which has the Payload CLI (the running container only has
# the compiled server). Right after a deploy, that stage comes from the build cache.
set -euo pipefail

usage() {
  echo "Usage: $0 <clients.csv> [--edm <edm.csv>] [--client-of <company>] [--update-checks] [--dry-run]" >&2
  exit 1
}

# Absolute, before changing directory
absolute() {
  if [[ ! -f "$1" ]]; then
    echo "No such file: $1" >&2
    exit 1
  fi
  echo "$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
}

[[ -n "${1:-}" && "$1" != --* ]] || usage
master="$(absolute "$1")"
shift

# Mounted read-only; nothing of them stays in the image
mounts=(--volume "$master:/import/clients.csv:ro")
options=()

while [[ $# -gt 0 ]]; do
  if [[ "$1" == --edm ]]; then
    [[ -n "${2:-}" ]] || usage
    edm="$(absolute "$2")"
    mounts+=(--volume "$edm:/import/edm.csv:ro")
    options+=(--edm /import/edm.csv)
    shift 2
  else
    options+=("$1")
    shift
  fi
done

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

# shellcheck source=SCRIPTDIR/lib.sh
source "$APP_DIR/deploy/lib.sh"
require_env_file

image=payload-cms-tools
trap 'docker image rm "$image" >/dev/null 2>&1 || true' EXIT

echo "==> Preparing the import tool (takes ~5-10 minutes if the code changed since the last deploy)"
docker build --quiet --file Dockerfile --target builder --tag "$image" ../.. >/dev/null

docker run --rm --network host --add-host host.docker.internal:host-gateway \
  --env DATABASE_URL="$(env_value DATABASE_URL)" \
  --env PAYLOAD_SECRET="$(env_value PAYLOAD_SECRET)" \
  --env SERVER_URL="$(env_value SERVER_URL)" \
  "${mounts[@]}" \
  "$image" pnpm --silent payload run scripts/import-clients.ts /import/clients.csv ${options[@]+"${options[@]}"}
