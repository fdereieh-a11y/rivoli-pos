#!/usr/bin/env bash
# يختبر ملف قاعدة البيانات على Postgres محلي مؤقت، مع محاكاة بسيطة لـ Supabase Auth.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
TMP=$(mktemp -d)
trap '"$BIN/pg_ctl" -D "$TMP/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
chown -R postgres "$TMP" 2>/dev/null || true
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
as_pg "$BIN/initdb -D $TMP/data -A trust -U postgres >/dev/null"
as_pg "$BIN/pg_ctl -D $TMP/data -o '-k $TMP -p 55432 -c listen_addresses=' -l $TMP/log start >/dev/null"
PSQL="psql -h $TMP -p 55432 -U postgres -v ON_ERROR_STOP=1 -q -X"
$PSQL -f supabase/tests/auth_stub.sql
$PSQL -f supabase/migrations/0001_stores_profiles_roles.sql
$PSQL -f supabase/migrations/0001_stores_profiles_roles.sql   # يجب أن يعمل مرتين دون خطأ
$PSQL -f supabase/migrations/0002_setup_user.sql
$PSQL -f supabase/migrations/0003_setup_user_email.sql
$PSQL -f supabase/tests/0001_rls_test.sql
$PSQL -f supabase/migrations/0004_products_inventory.sql
$PSQL -f supabase/migrations/0004_products_inventory.sql
$PSQL -f supabase/tests/0004_products_test.sql
$PSQL -f supabase/migrations/0005_sales.sql
$PSQL -f supabase/migrations/0005_sales.sql
$PSQL -f supabase/migrations/0006_sale_price_override.sql
$PSQL -f supabase/migrations/0006_sale_price_override.sql
$PSQL -f supabase/tests/0005_sales_test.sql
$PSQL -f supabase/tests/0006_price_test.sql
supabase/tests/concurrency_last_piece.sh "psql -h $TMP -p 55432 -U postgres -v ON_ERROR_STOP=1 -q -X"
echo "DB TESTS PASSED"
