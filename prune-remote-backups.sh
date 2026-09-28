#!/usr/bin/env bash
set -euo pipefail

BASE_DIR="/home/edclipse/Edclipse"
ENV_FILE="${BASE_DIR}/.backup-env"

source "$ENV_FILE"

prune_remote_folder() {
  FOLDER="$1"
  KEEP="$2"

  RESPONSE="$(curl --fail --silent --show-error \
    --header "AccessKey: ${BUNNY_BACKUP_ACCESS_KEY}" \
    "https://${BUNNY_BACKUP_HOST}/${BUNNY_BACKUP_ZONE}/${FOLDER}/")"

  mapfile -t FILES < <(
    printf '%s' "$RESPONSE" |
      python3 -c '
import json
import sys

items = json.load(sys.stdin)

files = [
    item for item in items
    if not item.get("IsDirectory", False)
    and item.get("ObjectName", "").startswith("edclipse-")
    and item.get("ObjectName", "").endswith(".dump")
]

files.sort(
    key=lambda item: item.get("DateCreated", ""),
    reverse=True
)

for item in files:
    print(item["ObjectName"])
'
  )

  if (( ${#FILES[@]} <= KEEP )); then
    echo "${FOLDER}: ${#FILES[@]} backup(s), nothing to prune."
    return
  fi

  for FILE in "${FILES[@]:KEEP}"; do
    echo "Deleting old remote ${FOLDER} backup: ${FILE}"

    curl --fail --silent --show-error \
      --request DELETE \
      --header "AccessKey: ${BUNNY_BACKUP_ACCESS_KEY}" \
      "https://${BUNNY_BACKUP_HOST}/${BUNNY_BACKUP_ZONE}/${FOLDER}/${FILE}"

    echo
  done

  echo "${FOLDER}: remote retention complete."
}

prune_remote_folder "daily" 7
prune_remote_folder "weekly" 4
prune_remote_folder "monthly" 3

echo "Remote retention applied: 7 daily / 4 weekly / 3 monthly."
