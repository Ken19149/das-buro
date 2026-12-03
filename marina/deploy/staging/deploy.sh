#!/usr/bin/env bash
# Build the current code and (re)deploy staging at marina.beready.agency.
#
#   ./deploy/staging/deploy.sh        (or `npm run staging:deploy` in app/)
#
# Builds from a snapshot copy of app/ in .staging-build/, so it never touches
# a dev server that is running in app/ at the same time.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"   # marina/
HERE="$ROOT/deploy/staging"
SNAP="$ROOT/.staging-build/app"
ENV_FILE="$HERE/.env.staging"
COMPOSE=(docker compose -f "$HERE/compose.yml" --env-file "$ENV_FILE")

[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE (copy .env.staging.example)"; exit 1; }
PUBLIC_URL="$(grep -E '^PUBLIC_URL=' "$ENV_FILE" | cut -d= -f2-)"

# npm exports this to child processes; it breaks Wasp's internal npm install.
unset npm_config_allow_scripts

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

step "Snapshot app/ (without node_modules, build output and local env files)"
mkdir -p "$SNAP"
find "$SNAP" -mindepth 1 -maxdepth 1 ! -name node_modules -exec rm -rf {} +
(cd "$ROOT/app" && tar --exclude=./node_modules --exclude=./.wasp \
  --exclude='./.env.server*' --exclude='./.env.client*' -cf - .) | tar -xf - -C "$SNAP"

step "Build server (wasp build)"
cd "$SNAP"
wasp install >/dev/null
wasp build

step "Build website for $PUBLIC_URL"
REACT_APP_API_URL="$PUBLIC_URL/api" npx vite build --logLevel warn

step "Publish website files"
WWW="$HERE/www"
mkdir -p "$WWW/assets"
BUILD="$SNAP/.wasp/out/web-app/build"
# Assets have content hashes in their names: add the new ones and keep old
# ones, so a page opened before this deploy can still load its chunks.
cp -n "$BUILD"/assets/* "$WWW/assets/"
for f in "$BUILD"/*; do
  [ -f "$f" ] || continue
  cp "$f" "$WWW/.$(basename "$f").tmp" && mv "$WWW/.$(basename "$f").tmp" "$WWW/$(basename "$f")"
done
# Drop assets older than 14 days (no open tab is that old).
find "$WWW/assets" -type f -mtime +14 -delete

step "Start / update containers"
"${COMPOSE[@]}" up -d --build --wait

step "Health check"
for _ in $(seq 1 30); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/auth/me)" = "200" ] && break
  sleep 2
done
echo "website: $(curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/)  api: $(curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/auth/me)"
echo "Deployed to $PUBLIC_URL"
