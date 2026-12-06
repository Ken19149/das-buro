#!/usr/bin/env bash
# Sætter bookingsystemet op på denne server. Se LAESMIG.md.
#   git clone … && cd marina && ./setup.sh
# Kan køres igen uden skade: det, der allerede er sat op, bliver brugt igen.
exec "$(dirname "$(readlink -f "$0")")/marina.sh" opsaet "$@"
