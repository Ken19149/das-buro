#!/usr/bin/env bash
# Driver det live bookingsystem. Se LAESMIG.md. Kør uden argumenter for hjælp.
# (Code and comments in English, output in Danish.)
set -euo pipefail

ROOT="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
HERE="$ROOT/deploy/production"
ENV_FILE="$HERE/.env"
BACKUPS="$ROOT/backups"
umask 077

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
ok()   { printf '  \033[32mOK\033[0m    %s\n' "$*"; }
warn() { printf '  \033[33mOBS\033[0m   %s\n' "$*"; }
bad()  { printf '  \033[31mFEJL\033[0m  %s\n' "$*"; PROBLEMS=$((PROBLEMS + 1)); }
die()  { printf '\n\033[31mFEJL: %s\033[0m\n' "$*" >&2; exit 1; }
PROBLEMS=0

# Reads one value from .env without running the file as code.
env_get() { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- || true; }

need_env() {
  [ -f "$ENV_FILE" ] || die "Systemet er ikke sat op. Kør: ./setup.sh"
  # Added by newer versions; generated once for installations from before.
  if [ -z "$(env_get BACKUP_TOKEN)" ]; then
    printf '\n# Lets the website use the backup service. Made automatically.\nBACKUP_TOKEN=%s\n' "$(openssl rand -hex 24)" >> "$ENV_FILE"
  fi
}

dc() {
  local args=(-f "$HERE/compose.yml" --env-file "$ENV_FILE")
  [ -n "$(env_get TUNNEL_TOKEN)" ] && args+=(--profile tunnel)
  docker compose "${args[@]}" "$@"
}

# Docker's own installer (Debian and Ubuntu), only if the person says yes.
install_docker() {
  command -v docker >/dev/null && return
  echo "Docker er ikke installeret. Det skal bruges til at køre systemet."
  local _a; read -rp "Installér Docker nu? (j/n) " _a || die "Afbrudt."
  [[ "$_a" =~ ^[jJyY] ]] || die "Installér Docker (se LAESMIG.md, trin 3), og kør ./setup.sh igen."
  command -v curl >/dev/null || die "curl mangler. Kør: sudo apt install curl"
  curl -fsSL https://get.docker.com | sudo sh
  # Start Docker (and with it the system) whenever the server boots.
  sudo systemctl enable --now docker containerd 2>/dev/null || true
  sudo usermod -aG docker "$USER" || true
  echo
  echo "Docker er installeret. Log ud af serveren og ind igen (så du må bruge Docker), og kør ./setup.sh igen."
  exit 0
}

need_docker() {
  command -v docker >/dev/null || die "Docker er ikke installeret. Se LAESMIG.md, trin 3."
  docker info >/dev/null 2>&1 || die "Docker kører ikke, eller du mangler adgang. Se LAESMIG.md, trin 3."
  docker compose version >/dev/null 2>&1 || die "Docker Compose mangler. Se LAESMIG.md, trin 3."
}

local_url() { local p; p="$(env_get WEB_PORT)"; echo "http://127.0.0.1:${p:-8080}"; }
http_code() { curl -s -o /dev/null -m 15 -w '%{http_code}' "$1" 2>/dev/null || true; }

wait_healthy() {
  local u; u="$(local_url)"
  for _ in $(seq 1 60); do
    [ "$(http_code "$u/api/auth/me")" = 200 ] && [ "$(http_code "$u/")" = 200 ] && return 0
    sleep 2
  done
  return 1
}

# Old builds would otherwise fill the disk (about 3 GB each).
clean_up() {
  docker image prune -f >/dev/null || true
  docker builder prune -f --max-used-space 4gb >/dev/null 2>&1 || docker builder prune -f >/dev/null || true
}

psql_db() { dc exec -T db psql -q -U marina -d marina -v ON_ERROR_STOP=1 "$@"; }

# ---------------------------------------------------------------------------
# Own names with _, so they can't hide the caller's variable.
ask() { # variable, question, default, pattern, hint
  local _q="$2" _def="$3" _pat="$4" _hint="$5" _v
  while true; do
    if [ -n "$_def" ]; then read -rp "$_q [$_def]: " _v || die "Afbrudt."; _v="${_v:-$_def}"
    else read -rp "$_q: " _v || die "Afbrudt."; fi
    _v="$(printf '%s' "$_v" | tr -d '\r' | sed 's/^ *//; s/ *$//')"
    if [[ "$_v" =~ $_pat ]] && [[ "$_v" != *[\'\"\$\`\\#]* ]]; then printf -v "$1" '%s' "$_v"; return; fi
    echo "  Det ser ikke rigtigt ud. $_hint"
  done
}

cmd_opsaet() {
  install_docker
  need_docker
  mkdir -p "$BACKUPS"
  if [ -f "$ENV_FILE" ]; then
    echo "Indstillingerne findes allerede ($ENV_FILE). De bliver brugt igen."
    echo "Vil du svare på spørgsmålene forfra, så flyt filen først."
  else
    echo "Tre spørgsmål. Svarene gemmes i $ENV_FILE."
    echo "Nøgler til betaling (Stripe) og e-mail (Resend) indtaster du bagefter på hjemmesiden."
    echo
    local url admins tunnel
    ask url    "Adressen på bookingsiden" "" '^https://[A-Za-z0-9.-]+$' "Eksempel: https://kran.eksempel.dk (uden / til sidst). Æ, ø og å skrives som xn--, se LAESMIG.md."
    ask admins "Din e-mail (du bliver systemansvarlig). Flere: adskil med komma" "" '^[^@ ]+@[^ ]+$' "Eksempel: kontor@eksempel.dk"
    ask tunnel "Cloudflare tunnel-nøgle (lang tekst, begynder med ey)" "" '^(ey[A-Za-z0-9+/=_-]+)?$' "Kopiér kun selve nøglen. Tom = ingen tunnel (kun til en prøve)."
    local db jwt token
    db="$(openssl rand -hex 24)"; jwt="$(openssl rand -hex 32)"; token="$(openssl rand -hex 24)"
    # Written whole, then renamed, so a broken-off setup leaves no half file.
    cat > "$ENV_FILE.tmp" <<EOF
# Hemmelig. Gem en kopi i en adgangskodemanager. Forklaring: env.example
PUBLIC_URL=$url
ALLOW_SEARCH_ENGINES=false
ADMIN_EMAILS=$admins
TUNNEL_TOKEN=$tunnel
DB_PASSWORD=$db
JWT_SECRET=$jwt
BACKUP_TOKEN=$token
OFFSITE_ENDPOINT=
OFFSITE_BUCKET=
OFFSITE_KEY_ID=
OFFSITE_SECRET=
OFFSITE_PASSWORD=
BACKUP_KEEP_DAYS=30
EOF
    mv "$ENV_FILE.tmp" "$ENV_FILE"
  fi
  step "Bygger systemet (5-15 minutter første gang)"
  dc build
  step "Starter"
  dc up -d
  wait_healthy || { dc logs --tail 40 server; die "Systemet startede ikke. Se loggen ovenfor."; }
  if [ "$(psql_db -tAc 'SELECT count(*) FROM "Settings"')" = 0 ]; then
    step "Lægger priser, kraner og ugeskema ind"
    psql_db < "$HERE/initial-data.sql"
    # The server reads the language setting when it starts.
    dc restart server
    wait_healthy || die "Systemet svarer ikke. Kør: ./marina.sh log"
  fi
  step "Første backup"
  dc exec -T backup marina-backup "marina-opsaetning-$(date +%F-%H%M).dump"
  clean_up
  cat <<EOF

Færdig. Systemet kører og starter selv igen, hvis serveren genstarter.

Nu på hjemmesiden ($(env_get PUBLIC_URL)):
  1. Opret en konto med $(env_get ADMIN_EMAILS | cut -d, -f1). Den bliver systemansvarlig.
  2. Min konto → Login med app: sæt en godkendelses-app op.
  3. Havnekontor → System: indsæt nøglerne til Stripe og Resend, og vælg afsender.
  4. Tjek bagefter med: ./marina.sh tjek

Gem en kopi af $ENV_FILE i en adgangskodemanager.
EOF
}

cmd_start() { need_docker; need_env; dc up -d; wait_healthy && echo "Systemet kører." || die "Systemet svarer ikke. Kør: ./marina.sh log"; }
cmd_stop() { need_env; dc stop; echo "Systemet er stoppet. Data er bevaret. Start igen: ./marina.sh start"; }
cmd_status() { need_env; dc ps; }
cmd_log() { need_env; dc logs --tail 200 -f "$@"; }

cmd_byg() {
  need_docker; need_env
  step "Bygger med de nuværende indstillinger"
  dc build server web
  step "Starter"
  dc up -d
  wait_healthy || die "Systemet svarer ikke. Kør: ./marina.sh log"
  clean_up
  echo "Færdig."
}

cmd_backup() {
  need_env
  dc exec -T backup marina-backup "marina-manuel-$(date +%F-%H%M%S).dump"
  echo "Ligger i $BACKUPS"
}

load_dump() { # a dump file → the database. Server must be stopped.
  # A fresh database, so nothing from a newer version is left behind.
  dc exec -T db dropdb -U marina --force marina
  dc exec -T db createdb -U marina marina
  dc exec -T db pg_restore -U marina -d marina --no-owner --exit-on-error < "$1"
}

cmd_gendan() {
  need_docker; need_env
  local file="${1:-}" plain
  [ -n "$file" ] || { echo "Brug: ./marina.sh gendan backups/FIL"; echo; ls -1t "$BACKUPS" 2>/dev/null | head -20; exit 1; }
  [ -f "$file" ] || die "Filen findes ikke: $file"
  plain="$file"
  if [[ "$file" == *.enc ]]; then
    plain="$BACKUPS/.gendan-$$.dump"
    trap "rm -f '$plain'" EXIT
    OFFSITE_PASSWORD="$(env_get OFFSITE_PASSWORD)" openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
      -pass env:OFFSITE_PASSWORD -in "$file" -out "$plain" || die "Filen kan ikke åbnes. Er OFFSITE_PASSWORD i .env den rigtige?"
  fi
  dc up -d --wait db
  dc exec -T db pg_restore --list < "$plain" >/dev/null 2>&1 || die "Filen er ikke en brugbar backup."
  echo "ADVARSEL: Alle nuværende data erstattes med: $file"
  read -rp "Skriv GENDAN for at fortsætte: " answer
  [ "$answer" = GENDAN ] || die "Afbrudt. Intet er ændret."
  step "Gemmer de nuværende data først"
  dc up -d backup
  dc exec -T backup marina-backup "marina-foer-gendan-$(date +%F-%H%M%S).dump"
  step "Gendanner"
  dc stop server
  load_dump "$plain"
  dc up -d
  wait_healthy || die "Systemet svarer ikke. Kør: ./marina.sh log"
  echo "Færdig. Data er gendannet."
}

# New code is built while the old version keeps running. Then: stop, back up,
# start the new one. If it doesn't answer, the old version AND the data from
# just before are put back.
cmd_opdater() {
  need_docker; need_env
  local pkg="${1:-}" new="$ROOT" from_pkg=""
  if [ -n "$pkg" ]; then
    [ -f "$pkg" ] || die "Filen findes ikke: $pkg"
    from_pkg=1; new="$ROOT/.opdatering"
    rm -rf "$new"; mkdir -p "$new"
    tar -xzf "$pkg" -C "$new" --strip-components=1 || die "Pakken kan ikke pakkes ud."
    chmod -R u+rwX,go+rX "$new"
    [ -f "$new/app/main.wasp.ts" ] && [ -f "$new/deploy/production/compose.yml" ] || die "Det er ikke en pakke til dette system."
  elif git -C "$ROOT" rev-parse >/dev/null 2>&1; then
    step "Henter ny kode"
    git -C "$ROOT" pull --ff-only
  else
    die "Brug: ./marina.sh opdater PAKKE.tar.gz"
  fi
  step "Bygger den nye version (systemet kører imens)"
  MARINA_SRC="$new" MARINA_TAG=ny dc build server web
  local i dump
  for i in server web; do docker tag "marina-$i:aktuel" "marina-$i:forrige"; done
  step "Backup (bookingsiden er nede i ca. 1 minut)"
  dc up -d db backup
  dc stop web server
  dump="marina-foer-opdatering-$(date +%F-%H%M%S).dump"
  if ! dc exec -T backup marina-backup "$dump"; then
    dc up -d; die "Backup mislykkedes. Opdateringen er afbrudt, og den gamle version kører igen."
  fi
  step "Starter den nye version"
  for i in server web; do docker tag "marina-$i:ny" "marina-$i:aktuel"; done
  dc up -d || true
  if wait_healthy; then
    if [ -n "$from_pkg" ]; then
      rm -rf "$ROOT/.forrige-app"; mv "$ROOT/app" "$ROOT/.forrige-app"; mv "$new/app" "$ROOT/app"
      cp -R "$new/deploy/." "$ROOT/deploy/"
      (cd "$new" && find . -maxdepth 1 -type f ! -name marina.sh -exec cp {} "$ROOT/" \;)
      # A new file, not written over: this script is running.
      cp "$new/marina.sh" "$ROOT/.marina.sh.ny" && chmod 755 "$ROOT/.marina.sh.ny" && mv "$ROOT/.marina.sh.ny" "$ROOT/marina.sh"
      rm -rf "$new" "$ROOT/.forrige-app"
    fi
    dc build backup >/dev/null && dc up -d
    clean_up
    echo; echo "Færdig. Den nye version kører."
  else
    dc logs --tail 40 server || true
    step "Den nye version virker ikke. Går tilbage til den gamle"
    [ -z "$from_pkg" ] || rm -rf "$new"
    for i in server web; do docker tag "marina-$i:forrige" "marina-$i:aktuel"; done
    dc stop server
    load_dump "$BACKUPS/$dump"
    dc up -d
    wait_healthy && die "Opdateringen mislykkedes. Den gamle version kører igen, og ingen data er tabt. Send loggen ovenfor til udvikleren."
    die "Også den gamle version svarer ikke. Kør ./marina.sh log og kontakt en tekniker. Data ligger i backups/$dump"
  fi
}

# For when nobody can get in: whoever has access to the server is trusted.
find_user() { # email → user id (dies if none)
  local _e _id
  _e="$(printf '%s' "$1" | tr 'A-Z' 'a-z' | tr -cd 'a-z0-9@._+-')"
  [ -n "$_e" ] || die "Skriv en e-mail."
  _id="$(psql_db -tAc "SELECT id FROM \"User\" WHERE email = '$_e' AND \"deletedAt\" IS NULL")"
  [ -n "$_id" ] || die "Ingen konto med e-mailen $_e"
  printf '%s' "$_id"
}

cmd_systemansvarlig() {
  need_docker; need_env
  [ -n "${1:-}" ] || die "Brug: ./marina.sh systemansvarlig E-MAIL"
  local id; id="$(find_user "$1")"
  psql_db <<SQL
UPDATE "User" SET role = 'OWNER' WHERE id = '$id';
INSERT INTO "AuditLog"(id, action, "entityType", "entityId", data)
VALUES (gen_random_uuid()::text, 'user.role.update', 'User', '$id', '{"role":"OWNER","by":"marina.sh"}');
SQL
  echo "$1 er nu systemansvarlig. (Log ud og ind igen på hjemmesiden.)"
}

cmd_nulstil_app() {
  need_docker; need_env
  [ -n "${1:-}" ] || die "Brug: ./marina.sh nulstil-app E-MAIL"
  local id; id="$(find_user "$1")"
  psql_db <<SQL
DELETE FROM "TwoFactor" WHERE "userId" = '$id';
INSERT INTO "AuditLog"(id, action, "entityType", "entityId", data)
VALUES (gen_random_uuid()::text, 'auth.totp.reset', 'User', '$id', '{"by":"marina.sh"}');
SQL
  echo "Login med app er slået fra for $1. Login godkendes nu via e-mail; appen kan sættes op igen under Min konto."
}

# ---------------------------------------------------------------------------
cmd_tjek() {
  need_docker; need_env
  local url code key
  url="$(env_get PUBLIC_URL)"
  step "Systemet"
  if command -v systemctl >/dev/null && [ -d /run/systemd/system ]; then
    systemctl is-enabled -q docker 2>/dev/null && ok "Docker starter når serveren tænder" \
      || bad "Docker starter ikke når serveren tænder. Kør: sudo systemctl enable docker"
  fi
  local s
  for s in db server web backup; do
    [ "$(dc ps --status running -q "$s" | wc -l)" = 1 ] && ok "$s kører" || bad "$s kører ikke (./marina.sh start)"
  done
  [ "$(http_code "$(local_url)/api/auth/me")" = 200 ] && ok "Systemet svarer på serveren" || bad "Systemet svarer ikke (./marina.sh log)"
  [ "$(psql_db -tAc 'SELECT count(*) FROM "Settings"' 2>/dev/null)" = 1 ] && ok "Priser og regler er lagt ind" || bad "Databasen er ikke sat op (./marina.sh opsaet)"
  local owners; owners="$(psql_db -tAc "SELECT count(*) FROM \"User\" WHERE role='OWNER' AND \"deletedAt\" IS NULL" 2>/dev/null || true)"
  if [ "${owners:-0}" -ge 2 ] 2>/dev/null; then ok "Systemansvarlige: $owners"
  elif [ "${owners:-0}" = 1 ]; then warn "Kun én systemansvarlig. Giv en mere rollen, så I ikke er låst ude"
  else warn "Ingen systemansvarlig endnu. Opret en konto med en e-mail fra ADMIN_EMAILS (eller ./marina.sh systemansvarlig E-MAIL)"; fi

  step "Internet (Cloudflare)"
  if [ -n "$(env_get TUNNEL_TOKEN)" ]; then
    [ "$(dc ps --status running -q cloudflared | wc -l)" = 1 ] && ok "Tunnelen kører" || bad "Tunnelen kører ikke (./marina.sh log cloudflared)"
    code="$(http_code "$url/api/auth/me")"
    [ "$code" = 200 ] && ok "$url virker" || bad "$url svarer ikke rigtigt (kode $code). Se LAESMIG.md, trin 2"
  else
    warn "TUNNEL_TOKEN er tom: siden kan ikke ses fra internettet"
  fi

  # Keys set in the website are encrypted in the database; only the website
  # (System) can test those. Keys in .env are tested here.
  local web_keys; web_keys=",$(psql_db -tAc 'SELECT string_agg(key, $$,$$) FROM "SystemSetting"' 2>/dev/null || true),"

  step "E-mail (Resend)"
  key="$(env_get RESEND_API_KEY)"
  if [[ "$web_keys" == *",resend.apiKey,"* ]]; then
    ok "Nøglen er sat på hjemmesiden. Test den under System: Send en test-e-mail"
    [[ "$web_keys" == *",mail.fromAddress,"* ]] && ok "Afsender er valgt" || bad "Ingen afsender. Vælg den under System på hjemmesiden"
  elif [ -z "$key" ]; then bad "Ingen nøgle. Indtast den under System på hjemmesiden"
  else
    local out; out="$(printf 'header = "Authorization: Bearer %s"\n' "$key" | curl -s -m 15 -K - https://api.resend.com/domains || true)"
    local domain; domain="$(env_get MAIL_FROM_ADDRESS)"; domain="${domain#*@}"
    if [[ "$out" == *restricted_api_key* ]]; then ok "Nøglen virker (kun afsendelse). Se selv i Resend, at $domain er Verified"
    elif [[ "$out" == *'"data"'* ]]; then
      ok "Nøglen virker"
      local d="${out#*\"name\":\"$domain\"}"
      if [ "$d" = "$out" ]; then bad "Domænet $domain findes ikke i Resend"
      elif [[ "${d%%\}*}" == *'"status":"verified"'* ]]; then ok "Domænet $domain er godkendt"
      else bad "Domænet $domain er ikke godkendt i Resend endnu"; fi
    else bad "Resend-nøglen virker ikke"; fi

  fi

  step "Betaling (Stripe)"
  key="$(env_get STRIPE_API_KEY)"
  if [[ "$web_keys" == *",stripe.secretKey,"* ]]; then
    ok "Nøglen er sat på hjemmesiden (se status under System)"
    [[ "$web_keys" == *",stripe.webhookSecret,"* ]] && ok "Webhook-nøglen er sat" || bad "Webhook mangler. Indtast Stripe-nøglen igen under System"
  elif [ -z "$key" ]; then bad "Ingen nøgle. Indtast den under System på hjemmesiden"
  else
    [[ "$key" == sk_live_* ]] && ok "Rigtige betalinger (live)" || warn "TESTNØGLE: der kommer ingen rigtige penge"
    out="$(printf 'header = "Authorization: Bearer %s"\n' "$key" | curl -s -m 15 -K - 'https://api.stripe.com/v1/webhook_endpoints?limit=100' || true)"
    if [[ "$out" != *'"data"'* ]]; then bad "Stripe-nøglen virker ikke"
    else
      ok "Nøglen virker"
      if [[ "$out" == *"$url/api/payments/stripe-webhook"* ]]; then
        ok "Webhook findes"
        local e
        for e in completed async_payment_succeeded async_payment_failed expired; do
          [[ "$out" == *"\"checkout.session.$e\""* || "$out" == *'"*"'* ]] || bad "Webhook mangler hændelsen checkout.session.$e"
        done
      else bad "Webhook mangler: $url/api/payments/stripe-webhook"; fi
      out="$(printf 'header = "Authorization: Bearer %s"\n' "$key" | curl -s -m 15 -K - 'https://api.stripe.com/v1/payment_method_configurations?limit=10' || true)"
      # Each configuration has a block "mobilepay": {"available": …}.
      if printf '%s' "$out" | tr -d ' \n' | grep -qE '"mobilepay":\{"available":true'; then ok "MobilePay er slået til"
      else warn "Kunne ikke se, at MobilePay er slået til. Tjek Stripe → Settings → Payment methods"; fi
    fi
  fi

  step "Backup og plads"
  local last; last="$(find "$BACKUPS" -maxdepth 1 -name 'marina-*.dump' -mtime -2 2>/dev/null | head -1)"
  [ -n "$last" ] && ok "Der er en backup fra de sidste 2 dage" || bad "Ingen backup fra de sidste 2 dage (./marina.sh log backup)"
  if [ -z "$(env_get OFFSITE_BUCKET)" ]; then warn "Ingen kopi uden for serveren. Se LAESMIG.md, Backup"
  elif [ -n "$(find "$BACKUPS" -name .offsite-ok -mtime -2 2>/dev/null)" ]; then ok "Kopi uden for serveren er ny"
  else bad "Kopien uden for serveren er gammel eller mangler (./marina.sh log backup)"; fi
  local used; used="$(df --output=pcent "$ROOT" | tail -1 | tr -dc 0-9)"
  if [ "$used" -lt 85 ]; then ok "Disken er $used % fuld"; else bad "Disken er $used % fuld. Kør: docker builder prune"; fi

  echo
  if [ "$PROBLEMS" = 0 ]; then echo "Alt ser godt ud."; else echo "$PROBLEMS problem(er) fundet. Se FEJL ovenfor."; exit 1; fi
}

hjaelp() {
  cat <<'EOF'
Brug: ./marina.sh KOMMANDO      (de engelske navne i [ ] virker også / English names work too)

  opsaet    [setup]          Sæt systemet op første gang (det samme som ./setup.sh)
  tjek      [check]          Undersøg, om alt virker (gør ingen skade)
  start | stop               Start eller stop systemet (data bevares)
  status                     Vis, hvad der kører
  log [DEL]                  Se loggen (DEL: server, web, db, backup, cloudflared). Stop med Ctrl+C
  backup                     Tag en backup nu
  gendan    [restore] FIL    Erstat alle data med en backup
  opdater   [update] [PAKKE] Installér en ny version (tager backup og går selv tilbage ved fejl)
  byg       [build]          Byg igen efter ændring af adresse eller søgemaskiner

Hvis ingen kan komme ind på hjemmesiden:
  systemansvarlig [make-owner] E-MAIL  Gør kontoen til systemansvarlig
  nulstil-app     [reset-app]  E-MAIL  Slå login med app fra (mistet telefon og reservekoder)

  hjaelp    [help]           Vis denne hjælp
EOF
}

main() {
  local c="${1:-}"; shift || true
  # English names for the commands.
  case "$c" in
    setup) c=opsaet ;;
    check) c=tjek ;;
    restore) c=gendan ;;
    update) c=opdater ;;
    build) c=byg ;;
    make-owner) c=systemansvarlig ;;
    reset-app) c=nulstil-app ;;
  esac
  case "$c" in
    opsaet|tjek|start|stop|status|log|backup|gendan|opdater|byg|systemansvarlig) "cmd_$c" "$@" ;;
    nulstil-app) cmd_nulstil_app "$@" ;;
    hjaelp|help|-h|--help) hjaelp ;;
    *) hjaelp; [ -z "$c" ] || exit 1 ;;
  esac
}
main "$@"; exit $?
