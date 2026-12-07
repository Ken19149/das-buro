#!/usr/bin/env bash
# Package the committed code for the marina: everything needed to set up or
# update the live system, without Git history, secrets or staging.
#   ./deploy/make-release.sh   →  marina-DATE-COMMIT.tar.gz next to the repository's marina/ folder
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$(git -C "$ROOT" rev-parse --show-toplevel)"
NAME="marina-$(date +%Y%m%d)-$(git -C "$REPO" rev-parse --short HEAD)"
OUT="${1:-$REPO}/$NAME.tar.gz"
[ -z "$(git -C "$REPO" status --porcelain -- marina)" ] || echo "Note: uncommitted changes are NOT in the package."
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
git -C "$REPO" archive HEAD:marina | tar -x -C "$TMP"
git -C "$REPO" archive HEAD LICENSE THIRD_PARTY_NOTICES.md | tar -x -C "$TMP"
rm -rf "$TMP/deploy/staging" "$TMP/deploy/make-release.sh" "$TMP/app/.agents" "$TMP/app/.claude"
tar -C "$TMP" --transform "s,^\.,marina," --owner=0 --group=0 -czf "$OUT" .
echo "$OUT"
