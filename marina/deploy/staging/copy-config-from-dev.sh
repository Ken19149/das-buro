#!/usr/bin/env bash
# One-off: copy the booking configuration (settings, cranes, schedule,
# closures, seasons, prices) and the member list from the dev database into
# an EMPTY staging database. Users, boats and bookings are NOT copied.
# Refuses to run if staging already has settings, to never overwrite real data.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEV=(docker compose -f "$ROOT/docker-compose.yml" exec -T db)
STG=(docker compose -f "$ROOT/deploy/staging/compose.yml" --env-file "$ROOT/deploy/staging/.env.staging" exec -T db)

existing=$("${STG[@]}" psql -U marina -d marina -tA -c 'SELECT count(*) FROM "Settings"')
if [ "$existing" != "0" ]; then
  echo "Staging already has settings; not copying anything."
  exit 1
fi

TABLES=(Settings Crane ScheduleTemplate Closure Season Price)
args=(); for t in "${TABLES[@]}"; do args+=(-t "\"$t\""); done

"${DEV[@]}" pg_dump -U marina -d marina --data-only --no-owner --no-privileges "${args[@]}" \
  | sed '/^SELECT pg_catalog.set_config/d' \
  | "${STG[@]}" psql -q -U marina -d marina -v ON_ERROR_STOP=1 --single-transaction

# Members: without links to dev user accounts (they don't exist on staging),
# and without test members created by scripts (member numbers starting with T).
COLS='id, "createdAt", "updatedAt", "memberNumber", "fullName", email, phone, status, "validUntil", source, "importBatch", notes'
"${DEV[@]}" psql -U marina -d marina -c \
  "\\copy (SELECT $COLS FROM \"Membership\" WHERE \"memberNumber\" NOT LIKE 'T%') TO STDOUT" \
  | "${STG[@]}" psql -q -U marina -d marina -v ON_ERROR_STOP=1 -c "\\copy \"Membership\" ($COLS) FROM STDIN"

TABLES+=(Membership)
for t in "${TABLES[@]}"; do
  printf '%-18s %s rows\n' "$t" "$("${STG[@]}" psql -U marina -d marina -tA -c "SELECT count(*) FROM \"$t\"")"
done
