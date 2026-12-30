#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
for tool in initdb pg_ctl psql; do
    command -v "$tool" >/dev/null || { echo "Missing $tool on PATH" >&2; exit 1; }
done
# Private socket and fresh data directory. Never use the developer's database.
tmp=$(mktemp -d /tmp/subtotal.XXXXXXXX)
cleanup() {
    if [[ -f "$tmp/data/postmaster.pid" ]]; then
        pg_ctl -D "$tmp/data" -m fast -w stop || return 1
    fi
    rm -rf "$tmp"
}
trap cleanup EXIT
unset PGSERVICE PGOPTIONS
initdb -D "$tmp/data" -U postgres -E UTF8 --locale=C -A trust >/dev/null
pg_ctl -D "$tmp/data" -l "$tmp/server.log" -o "-k $tmp -c listen_addresses='' -p 5419" -w start
db=(psql -X -v ON_ERROR_STOP=1 -h "$tmp" -p 5419 -U postgres -d postgres)
"${db[@]}" -f tests/database/bootstrap.sql
for migration in supabase/migrations/*.sql; do
    if [[ "$migration" == *20261230000100_internal_identity.sql ]]; then
        "${db[@]}" -1 -f tests/database/identity-before.sql
    fi
    "${db[@]}" -1 -f "$migration"
done
"${db[@]}" -f tests/database/reminders.sql
"${db[@]}" -f tests/database/resend.sql
"${db[@]}" -f tests/database/identity.sql
"${db[@]}" -f tests/database/exit.sql
"${db[@]}" -f tests/database/hardening.sql
"${db[@]}" -f tests/database/batch.sql
"${db[@]}" -f tests/database/ownership.sql
"${db[@]}" -f tests/database/websites.sql
"${db[@]}" -f tests/database/concurrency.sql
"${db[@]}" -f tests/database/reminder-workers.sql
"${db[@]}" -f tests/database/clerk.sql
echo 'Database identity, ownership, website and concurrency checks passed'
