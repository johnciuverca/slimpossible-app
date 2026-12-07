begin;

-- Keep the existing RPC signature and privileges. The live comparison is
-- independent of the frozen Sunday awards and never writes to those tables.
create or replace function public.get_provisional_group_leader_summary(
  target_challenge_id uuid,
  target_current_date date
)
returns table (
  challenge_id uuid,
  current_week_start date,
  current_week_end date,
  previous_sunday date,
  active_participant_count bigint,
  eligible_participant_count bigint,
  leader_count bigint,
  leader_names text[],
  leader_latest_dates date[],
  state text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  bucharest_today date := (statement_timestamp() at time zone 'Europe/Bucharest')::date;
  week_start date;
  week_end date;
  baseline_date date;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Sign-in required.';
  end if;
  if target_current_date is null or target_current_date > bucharest_today then
    raise exception using errcode = '22023', message = 'A current or past Bucharest date is required.';
  end if;
  if not exists (
    select 1
    from public.challenges as challenge
    where challenge.id = target_challenge_id
      and challenge.challenge_kind is distinct from 'personal'
      and (
        challenge.owner_id = auth.uid()
        or exists (
          select 1 from public.participants as member
          where member.challenge_id = challenge.id
            and member.user_id = auth.uid()
            and member.status = 'active'
        )
      )
  ) then
    raise exception using errcode = '42501', message = 'Group membership required.';
  end if;

  week_start := target_current_date - (extract(isodow from target_current_date)::integer - 1);
  week_end := week_start + 6;
  baseline_date := week_start - 1;

  return query
  with active_participants as (
    select participant.id, participant.user_id, participant.display_name, participant.joined_at
    from public.participants as participant
    where participant.challenge_id = target_challenge_id
      and participant.status = 'active'
  ), latest_current_week as (
    select distinct on (participant.id) participant.id,
      personal.recorded_date, personal.weight_kg
    from active_participants as participant
    join public.personal_weigh_ins as personal
      on personal.user_id = participant.user_id
    join public.personal_weigh_in_group_shares as share
      on share.personal_weigh_in_id = personal.id
     and share.challenge_id = target_challenge_id
    where personal.recorded_date between week_start and week_end
      and personal.recorded_date <= target_current_date
      and personal.recorded_date >= (participant.joined_at at time zone 'Europe/Bucharest')::date
      and greatest(personal.created_at, personal.updated_at) >= participant.joined_at
    order by participant.id, personal.recorded_date desc
  ), candidates as (
    select participant.display_name, latest.recorded_date as latest_date,
      latest.weight_kg - baseline.weight_kg as weight_change
    from active_participants as participant
    join public.personal_weigh_ins as baseline
      on baseline.user_id = participant.user_id
     and baseline.recorded_date = baseline_date
     and baseline.recorded_date >= (participant.joined_at at time zone 'Europe/Bucharest')::date
     and greatest(baseline.created_at, baseline.updated_at) >= participant.joined_at
    join public.personal_weigh_in_group_shares as baseline_share
      on baseline_share.personal_weigh_in_id = baseline.id
     and baseline_share.challenge_id = target_challenge_id
    join latest_current_week as latest on latest.id = participant.id
  ), counts as (
    select (select count(*) from active_participants) as active_count,
      (select count(*) from candidates) as eligible_count
  ), best_change as (
    select min(candidate.weight_change) as weight_change from candidates as candidate
  ), leaders as (
    select candidate.display_name, candidate.latest_date
    from candidates as candidate
    cross join best_change as best
    where candidate.weight_change = best.weight_change
  ), leader_arrays as (
    select count(*) as count,
      coalesce(array_agg(leader.display_name order by leader.display_name), array[]::text[]) as names,
      coalesce(array_agg(leader.latest_date order by leader.display_name), array[]::date[]) as dates
    from leaders as leader
  )
  select target_challenge_id, week_start, week_end, baseline_date,
    counts.active_count, counts.eligible_count,
    case when counts.eligible_count < 2 then 0 else leader_arrays.count end,
    case when counts.eligible_count < 2 then array[]::text[] else leader_arrays.names end,
    case when counts.eligible_count < 2 then array[]::date[] else leader_arrays.dates end,
    case when counts.active_count <= 1 then 'solo-challenge'
      when counts.eligible_count < 2 then 'no-eligible-candidates' else 'leaders' end
  from counts cross join leader_arrays;
end;
$$;

commit;
