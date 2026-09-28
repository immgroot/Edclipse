#!/usr/bin/env bash
set -euo pipefail

BASE_DIR="/home/edclipse/Edclipse"
BACKUP_DIR="${BASE_DIR}/backups"
DAILY_DIR="${BACKUP_DIR}/daily"
WEEKLY_DIR="${BACKUP_DIR}/weekly"
MONTHLY_DIR="${BACKUP_DIR}/monthly"
ENV_FILE="${BASE_DIR}/.backup-env"

CONTAINER="edclipse_postgres"
DB_NAME="edclipse_prod"
DB_USER="edclipse_admin"

TIMESTAMP="$(date '+%Y-%m-%d_%H-%M-%S')"
DAY_OF_WEEK="$(date '+%u')"
DAY_OF_MONTH="$(date '+%d')"

source "$ENV_FILE"

mkdir -p "$DAILY_DIR" "$WEEKLY_DIR" "$MONTHLY_DIR"

DAILY_FILE="${DAILY_DIR}/edclipse-${TIMESTAMP}.dump"

# Create daily PostgreSQL backup.
docker exec "$CONTAINER" \
  pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$DAILY_FILE"

chmod 600 "$DAILY_FILE"

# Verify the dump before doing anything else.
docker exec -i "$CONTAINER" \
  pg_restore --list < "$DAILY_FILE" > /dev/null

echo "Daily backup created and verified: $DAILY_FILE"

# Upload daily copy off-server.
curl --fail --silent --show-error \
  --request PUT \
  --header "AccessKey: ${BUNNY_BACKUP_ACCESS_KEY}" \
  --upload-file "$DAILY_FILE" \
  "https://${BUNNY_BACKUP_HOST}/${BUNNY_BACKUP_ZONE}/daily/$(basename "$DAILY_FILE")"

echo
echo "Daily off-server backup uploaded."

# Every Sunday, preserve a weekly copy.
if [ "$DAY_OF_WEEK" = "7" ]; then
  WEEKLY_FILE="${WEEKLY_DIR}/edclipse-${TIMESTAMP}.dump"
  cp "$DAILY_FILE" "$WEEKLY_FILE"
  chmod 600 "$WEEKLY_FILE"

  curl --fail --silent --show-error \
    --request PUT \
    --header "AccessKey: ${BUNNY_BACKUP_ACCESS_KEY}" \
    --upload-file "$WEEKLY_FILE" \
    "https://${BUNNY_BACKUP_HOST}/${BUNNY_BACKUP_ZONE}/weekly/$(basename "$WEEKLY_FILE")"

  echo
  echo "Weekly backup preserved and uploaded."
fi

# On the 1st of each month, preserve a monthly copy.
if [ "$DAY_OF_MONTH" = "01" ]; then
  MONTHLY_FILE="${MONTHLY_DIR}/edclipse-${TIMESTAMP}.dump"
  cp "$DAILY_FILE" "$MONTHLY_FILE"
  chmod 600 "$MONTHLY_FILE"

  curl --fail --silent --show-error \
    --request PUT \
    --header "AccessKey: ${BUNNY_BACKUP_ACCESS_KEY}" \
    --upload-file "$MONTHLY_FILE" \
    "https://${BUNNY_BACKUP_HOST}/${BUNNY_BACKUP_ZONE}/monthly/$(basename "$MONTHLY_FILE")"

  echo
  echo "Monthly backup preserved and uploaded."
fi

# Local retention: keep newest 7 daily, 4 weekly, and 3 monthly backups.
find "$DAILY_DIR" -maxdepth 1 -type f -name 'edclipse-*.dump' -printf '%T@ %p\n' \
  | sort -nr | tail -n +8 | cut -d' ' -f2- | xargs -r rm -f --

find "$WEEKLY_DIR" -maxdepth 1 -type f -name 'edclipse-*.dump' -printf '%T@ %p\n' \
  | sort -nr | tail -n +5 | cut -d' ' -f2- | xargs -r rm -f --

find "$MONTHLY_DIR" -maxdepth 1 -type f -name 'edclipse-*.dump' -printf '%T@ %p\n' \
  | sort -nr | tail -n +4 | cut -d' ' -f2- | xargs -r rm -f --

echo "Local retention applied: 7 daily / 4 weekly / 3 monthly."

# Prune old off-server backups only after this backup cycle succeeded.
bash "${BASE_DIR}/prune-remote-backups.sh"

echo "Backup cycle completed successfully."
