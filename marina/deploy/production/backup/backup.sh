#!/usr/bin/env bash
# One backup now ("marina-backup NAME"), one every night at 03:30 ("loop", which
# also starts the service for the website, service.py), or replace all data
# with a backup ("marina-backup restore NAME").
# A backup is only given its final name once it is complete and readable.
set -euo pipefail
umask 077

one() {
  local name="$1" tmp
  tmp="/backups/.$name.tmp"
  trap 'rm -f "${tmp:-}"; trap - RETURN' RETURN
  pg_dump -Fc -f "$tmp"
  pg_restore --list "$tmp" >/dev/null
  mv "$tmp" "/backups/$name"
  # Owned like the folder, so whoever runs marina.sh can read it.
  chown "$(stat -c %u:%g /backups)" "/backups/$name"
  echo "Backup: $name ($(du -h "/backups/$name" | cut -f1))"
  if [ -n "${OFFSITE_BUCKET:-}" ]; then
    # Encrypted before it leaves the machine: the file holds personal data.
    : "${OFFSITE_PASSWORD:?OFFSITE_PASSWORD missing}"
    openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt \
      -pass env:OFFSITE_PASSWORD -in "/backups/$name" \
      | rclone rcat "offsite:$OFFSITE_BUCKET/$name.enc"
    echo "Offsite: $name.enc"
    date +%s > /backups/.offsite-ok
  fi
}

# Restore into a new database first. Only when that worked, and the backup is
# not from a newer version of the system, are the two swapped. The data from
# just before stays as a backup (marina-foer-gendan-…) and as the database
# marina_forrige until the next restore. Exit 3: the backup is newer.
restore() {
  local file="/backups/$1" migrations="SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY 1"
  [ -f "$file" ] || { echo "No such backup: $1" >&2; exit 1; }
  pg_restore --list "$file" >/dev/null
  one "marina-foer-gendan-$(date +%F-%H%M%S).dump"
  dropdb --if-exists --force marina_ny
  createdb marina_ny
  if ! pg_restore -d marina_ny --no-owner --exit-on-error "$file"; then
    dropdb --force marina_ny; echo "Restore failed, nothing was changed" >&2; exit 1
  fi
  local newer
  newer="$(comm -23 <(psql -d marina_ny -tAc "$migrations" 2>/dev/null) <(psql -d marina -tAc "$migrations"))"
  if [ -n "$newer" ]; then
    dropdb --force marina_ny
    echo "The backup is from a newer version (migrations: $newer)" >&2; exit 3
  fi
  psql -d postgres -v ON_ERROR_STOP=1 -q <<'SQL'
DROP DATABASE IF EXISTS marina_forrige WITH (FORCE);
ALTER DATABASE marina WITH ALLOW_CONNECTIONS false;
SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname = 'marina' AND pid <> pg_backend_pid();
ALTER DATABASE marina RENAME TO marina_forrige;
ALTER DATABASE marina_ny RENAME TO marina;
ALTER DATABASE marina_forrige WITH ALLOW_CONNECTIONS true;
SQL
  echo "Restored: $1"
}

if [ "${1:-}" = restore ]; then restore "$2"; exit 0; fi

if [ "${1:-loop}" = loop ]; then
  python3 /usr/local/bin/marina-backup-service &
  while true; do
    now=$(date +%s)
    next=$(date -d "today 03:30" +%s)
    [ "$next" -gt "$now" ] || next=$(date -d "tomorrow 03:30" +%s)
    sleep $((next - now))
    one "marina-$(date +%F-%H%M).dump" || echo "BACKUP FAILED" >&2
    # Only the nightly ones; backups made by hand or before an update stay.
    find /backups -maxdepth 1 -name 'marina-20*.dump' -mtime "+$BACKUP_KEEP_DAYS" -delete
    [ -z "${OFFSITE_BUCKET:-}" ] \
      || rclone delete "offsite:$OFFSITE_BUCKET" --include 'marina-20*.dump.enc' --min-age "${BACKUP_KEEP_DAYS}d" \
      || echo "Deleting old offsite backups failed" >&2
  done
fi
one "$1"
