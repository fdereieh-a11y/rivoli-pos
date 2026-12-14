#!/usr/bin/env bash
# جهازان يبيعان آخر قطعة في نفس اللحظة: يجب أن تنجح عملية واحدة فقط.
set -uo pipefail
PSQL="$1"
EMP=22222222-2222-2222-2222-222222222222
PID=$($PSQL -At -c "select id from products where name='شال قطعة أخيرة'")
sale() {
  $PSQL -At -c "set role authenticated; select set_config('request.jwt.claim.sub', '$EMP', false);
    select invoice_no from public.create_sale(jsonb_build_array(jsonb_build_object('product_id','$PID','qty',1)),
      'ILS','cash',0,null,null,null,gen_random_uuid());" 2>&1
}
sale > /tmp/claude_conc_a.txt & sale > /tmp/claude_conc_b.txt & wait
ok=$(grep -c '^R-' /tmp/claude_conc_a.txt /tmp/claude_conc_b.txt | awk -F: '{s+=$2} END {print s}')
qty=$($PSQL -At -c "select qty_on_hand from products where id='$PID'")
echo "A: $(tail -1 /tmp/claude_conc_a.txt)"; echo "B: $(tail -1 /tmp/claude_conc_b.txt)"
rm -f /tmp/claude_conc_a.txt /tmp/claude_conc_b.txt
if [ "$ok" = 1 ] && [ "$qty" = 0 ]; then echo "ok: last piece sold exactly once under concurrency"; else echo "FAIL: concurrency ok=$ok qty=$qty"; exit 1; fi
