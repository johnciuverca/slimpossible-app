#!/usr/bin/env bash
# LOCAL ONLY: a fresh disposable PostgreSQL cluster on a Unix socket.
set -euo pipefail
pg_bin="${SLIMPOSSIBLE_LOCAL_PG_BIN:-/opt/homebrew/opt/postgresql@16/bin}"
cd "$(git rev-parse --show-toplevel)"
cluster="$(mktemp -d /private/tmp/slimpossible-488.XXXXXX)"
trap '"$pg_bin/pg_ctl" -D "$cluster/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$cluster"' EXIT
mkdir "$cluster/socket"
"$pg_bin/initdb" -D "$cluster/data" -U postgres -A trust --no-locale >"$cluster/init.log"
"$pg_bin/pg_ctl" -D "$cluster/data" -l "$cluster/server.log" \
  -o "-k $cluster/socket -p 55488 -c listen_addresses=''" -w start
sql=("$pg_bin/psql" -X -v ON_ERROR_STOP=1 -h "$cluster/socket" -p 55488 -U postgres -d postgres)

"${sql[@]}" -f supabase/tests/local_auth_compatibility_setup.sql >/dev/null
rpc_acl="select proowner, proacl from pg_proc where oid = 'public.save_personal_weigh_in(uuid,date,numeric,text,uuid[])'::regprocedure"
for migration in supabase/migrations/*.sql; do
  if [[ "$migration" == *20261205000000* ]]; then
    before_acl="$("${sql[@]}" -Atc "$rpc_acl")"
  fi
  "${sql[@]}" -f "$migration" >/dev/null 2>"$cluster/migration.log" ||
    { cat "$cluster/migration.log" >&2; exit 1; }
done
[[ "$before_acl" == "$("${sql[@]}" -Atc "$rpc_acl")" ]]

owner=00000000-0000-4000-8000-000000000001
outsider=00000000-0000-4000-8000-000000000002
group=48800000-0000-4000-8000-000000000001
day="$("${sql[@]}" -Atc 'select current_date - 3')"
"${sql[@]}" >/dev/null <<SQL
insert into public.profiles(id, display_name) values
  ('$owner', 'Conflict fixture'), ('$outsider', 'Unenrolled fixture');
insert into public.challenges(id, owner_id, created_by, name, start_date, end_date, status, challenge_kind)
values ('$group', '$owner', '$owner', 'Original share', current_date - 30, current_date + 30, 'active', 'group');
SQL
sign_in="set role authenticated; select set_config('request.jwt.claim.sub', '$owner', false);"
winning_payload="null, '$day', 84, 'original private note', array['$group'::uuid]"
losing_payload="null, '$day', 83, 'different private note', array[]::uuid[]"

# Keep the winner uncommitted until pg_stat_activity confirms the loser is
# waiting on a lock. This tests real overlap without relying on fixed sleeps.
mkfifo "$cluster/winner.sql"
exec 3<>"$cluster/winner.sql"
"${sql[@]}" -At <&3 >"$cluster/winner.log" 2>&1 3<&- &
winner_pid=$!
printf '%s\n' "begin; $sign_in select id from public.save_personal_weigh_in($winning_payload);" \
  "\\! touch '$cluster/winner-ready'" >&3
for ((i = 0; i < 100; i++)); do
  [[ ! -f "$cluster/winner-ready" ]] || break
  sleep .05
done
[[ -f "$cluster/winner-ready" ]] || { cat "$cluster/winner.log" >&2; exit 1; }

PGAPPNAME=slimpossible_488_loser "${sql[@]}" -v VERBOSITY=verbose \
  -c "$sign_in select id from public.save_personal_weigh_in($losing_payload)" \
  >"$cluster/loser.log" 2>&1 &
loser_pid=$!
waiting=0
for ((i = 0; i < 100; i++)); do
  waiting="$("${sql[@]}" -Atc "select count(*) from pg_stat_activity where application_name = 'slimpossible_488_loser' and wait_event_type = 'Lock'")"
  [[ "$waiting" == 0 ]] || break
  sleep .05
done
[[ "$waiting" == 1 ]] || { cat "$cluster/loser.log" >&2; exit 1; }
printf '%s\n' 'commit;' '\q' >&3
exec 3>&-
wait "$winner_pid"
if wait "$loser_pid"; then
  printf 'Competing create succeeded unexpectedly\n' >&2
  exit 1
fi
rg -q 'ERROR:  23505:' "$cluster/loser.log"

# Even an exact retry is non-mutating and directs the caller to the saved date.
if "${sql[@]}" -v VERBOSITY=verbose \
  -c "$sign_in select id from public.save_personal_weigh_in($winning_payload)" \
  >"$cluster/retry.log" 2>&1; then
  printf 'Duplicate retry succeeded unexpectedly\n' >&2
  exit 1
fi
rg -q 'ERROR:  23505:' "$cluster/retry.log"

winner_id="$(sed -n '4p' "$cluster/winner.log")"
row="$("${sql[@]}" -Atc "select id, weight_kg, note, (created_at = updated_at) from public.personal_weigh_ins where user_id = '$owner' and recorded_date = '$day'")"
[[ "$row" == "$winner_id|84.00|original private note|t" ]]
shares="$("${sql[@]}" -Atc "select challenge_id from public.personal_weigh_in_group_shares where personal_weigh_in_id = '$winner_id'")"
[[ "$shares" == "$group" ]]

outsider_sign_in="set role authenticated; select set_config('request.jwt.claim.sub', '$outsider', false);"
[[ "$("${sql[@]}" -Atc "$outsider_sign_in select count(*) from public.personal_weigh_ins where id = '$winner_id'" | tail -n 1)" == 0 ]]
for rejected in \
  "'$winner_id', '$day', 80, null, array[]::uuid[]" \
  "null, '$day', 80, null, array['$group'::uuid]"; do
  if "${sql[@]}" -v VERBOSITY=verbose \
    -c "$outsider_sign_in select id from public.save_personal_weigh_in($rejected)" \
    >"$cluster/denied.log" 2>&1; then
    printf 'Unauthorized save succeeded unexpectedly\n' >&2
    exit 1
  fi
  rg -q 'ERROR:  42501:' "$cluster/denied.log"
done
[[ "$("${sql[@]}" -Atc "select count(*) from public.personal_weigh_ins where user_id = '$outsider'")" == 0 ]]

"${sql[@]}" -Atc "$sign_in select id from public.save_personal_weigh_in('$winner_id', '$day', 82, 'explicit correction', array['$group'::uuid])" >"$cluster/edit.log"
[[ "$(tail -n 1 "$cluster/edit.log")" == "$winner_id" ]]
[[ "$("${sql[@]}" -Atc "select weight_kg, note from public.personal_weigh_ins where id = '$winner_id'")" == '82.00|explicit correction' ]]
[[ "$("${sql[@]}" -Atc "select challenge_id from public.personal_weigh_in_group_shares where personal_weigh_in_id = '$winner_id'")" == "$group" ]]
printf 'PASS concurrent create, exact retry, explicit edit, share preservation, authorization, RLS and RPC ACL\n'
