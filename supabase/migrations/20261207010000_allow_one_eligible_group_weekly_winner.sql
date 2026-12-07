begin;

-- Keep signatures and grants. Only results finalized after this change use
-- the new winner rule. Existing awards and pre-rollout summaries are retained.

create or replace function public._group_weekly_snapshot_summary(
  target_challenge_id uuid,
  target_sunday date
)
returns table (
  active_count integer,
  recorded_count integer,
  eligible_count integer,
  outcome text,
  sole_name text,
  winner_count integer,
  winner_names text[],
  winner_details jsonb
)
language sql stable security definer
set search_path = pg_catalog, public
as $$
  with current_rows as (
    select candidate.* from public.group_weekly_candidates as candidate
    where candidate.challenge_id = target_challenge_id
      and candidate.sunday = target_sunday
  ), eligible as (
    select current_row.user_id, current_row.display_name,
      current_row.actual_weight_kg - current_row.baseline_weight_kg as loss_change,
      current_row.baseline_weight_kg as previous_weight,
      current_row.actual_weight_kg as current_weight
    from current_rows as current_row
    where current_row.is_active
      and current_row.actual_weight_kg is not null
      and current_row.baseline_weight_kg is not null
  ), summary as (
    select (select count(*)::integer from current_rows where is_active) as active_count,
      (select count(*)::integer from current_rows
        where is_active and actual_weight_kg is not null) as recorded_count,
      (select count(*)::integer from eligible) as eligible_count,
      (select min(loss_change) from eligible) as best_change
  ), winners as (
    select eligible.* from eligible cross join summary
    where summary.active_count > 1 and eligible.loss_change = summary.best_change
  ), winner_display as (
    select count(*)::integer as winner_count,
      coalesce(array_agg(winner.display_name order by winner.display_name, winner.user_id), '{}') as names,
      coalesce(jsonb_agg(jsonb_build_object(
        'member_key', md5(target_challenge_id::text || ':' || winner.user_id::text),
        'display_name', winner.display_name
      ) order by winner.display_name, winner.user_id), '[]'::jsonb) as details
    from winners as winner
  )
  select summary.active_count, summary.recorded_count, summary.eligible_count,
    case
      when summary.eligible_count = 0 then 'no_eligible_candidates'
      when summary.eligible_count = 1 and summary.active_count = 1 then 'sole_participant'
      when winner_display.winner_count = 1 then 'winner'
      else 'shared_winners'
    end,
    case when summary.eligible_count = 1 and summary.active_count = 1 then (
      select eligible.display_name from eligible limit 1
    ) else null end,
    winner_display.winner_count, winner_display.names, winner_display.details
  from summary cross join winner_display
$$;

create or replace function public._finalize_group_weekly_result_locked(
  target_challenge_id uuid,
  target_sunday date
)
returns boolean language plpgsql volatile security definer
set search_path = pg_catalog, public
as $$
declare
  now_at timestamptz;
  effective_sunday date;
  summary record;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    public._group_weekly_lock_key(target_challenge_id, target_sunday)
  );
  now_at := pg_catalog.clock_timestamp();
  select control.effective_from_sunday into effective_sunday
  from public.group_weekly_result_control as control where control.singleton;
  if effective_sunday is null or target_sunday < effective_sunday
     or now_at < public.group_weekly_cutoff(target_sunday) then
    return false;
  end if;
  if not exists (select 1 from public.challenges as challenge
    where challenge.id = target_challenge_id and challenge.end_date >= target_sunday) then
    return false;
  end if;
  if exists (select 1 from public.group_weekly_results as result
    where result.challenge_id = target_challenge_id and result.sunday = target_sunday) then
    return false;
  end if;
  if not exists (select 1 from public.group_weekly_candidate_weeks as week
    where week.challenge_id = target_challenge_id and week.sunday = target_sunday
      and week.snapshot_ready) then
    return false;
  end if;
  if not exists (select 1 from public.group_weekly_candidate_weeks as week
    where week.challenge_id = target_challenge_id and week.sunday = target_sunday - 7
      and week.snapshot_ready) then
    return false;
  end if;
  select * into summary from public._group_weekly_snapshot_summary(
    target_challenge_id, target_sunday
  );
  insert into public.group_weekly_results(
    challenge_id, sunday, finalized_at, result_outcome,
    active_participant_count, recorded_participant_count,
    eligible_participant_count, winner_count, sole_participant_name
  ) values (
    target_challenge_id, target_sunday, now_at, summary.outcome,
    summary.active_count, summary.recorded_count,
    summary.eligible_count, summary.winner_count, summary.sole_name
  ) on conflict do nothing;
  insert into public.group_weekly_result_winners(
    challenge_id, sunday, user_id, participant_id, member_key, display_name,
    weight_change_kg, previous_weight_kg, current_weight_kg, baseline_source,
    baseline_source_date, baseline_before_date, baseline_before_weight_kg,
    baseline_after_date, baseline_after_weight_kg
  )
  select target_challenge_id, target_sunday, winner.user_id, winner.participant_id,
    md5(target_challenge_id::text || ':' || winner.user_id::text),
    winner.display_name, winner.actual_weight_kg - winner.baseline_weight_kg,
    winner.baseline_weight_kg, winner.actual_weight_kg, winner.baseline_source,
    winner.baseline_source_date, winner.baseline_before_date,
    winner.baseline_before_weight_kg, winner.baseline_after_date,
    winner.baseline_after_weight_kg
  from public.group_weekly_candidates as current_row
  join public.group_weekly_candidates as winner
    on winner.challenge_id = current_row.challenge_id
   and winner.user_id = current_row.user_id and winner.sunday = target_sunday
  where current_row.challenge_id = target_challenge_id
    and current_row.sunday = target_sunday
    and winner.is_active
    and current_row.actual_weight_kg is not null
    and winner.baseline_weight_kg is not null
    and summary.winner_count > 0
    and winner.actual_weight_kg - winner.baseline_weight_kg = (
      select min(best.actual_weight_kg - best.baseline_weight_kg)
      from public.group_weekly_candidates as best
      where best.challenge_id = target_challenge_id and best.sunday = target_sunday
        and best.is_active and best.actual_weight_kg is not null
        and best.baseline_weight_kg is not null
    )
  on conflict do nothing;
  return true;
end;
$$;

create or replace function public._get_group_weekly_result(
  target_challenge_id uuid,
  target_current_sunday date
)
returns table (participant_id uuid, display_name text, is_winner boolean)
language sql stable security definer
set search_path = pg_catalog, public
as $$
  with control as (
    select effective_from_sunday from public.group_weekly_result_control where singleton
  ), provisional as (
    select current_row.user_id, current_row.participant_id, current_row.display_name,
      current_row.actual_weight_kg - current_row.baseline_weight_kg as change_kg
    from public.group_weekly_candidates as current_row
    where current_row.challenge_id = target_challenge_id
      and current_row.sunday = target_current_sunday and current_row.is_active
      and current_row.actual_weight_kg is not null
      and current_row.baseline_weight_kg is not null
      and (select effective_from_sunday from control) <= target_current_sunday
  ), ranks as (
    select provisional.*,
      min(provisional.change_kg) over () as best_change,
      (select count(*) from public.group_weekly_candidates as member
        where member.challenge_id = target_challenge_id
          and member.sunday = target_current_sunday and member.is_active) as active_count
    from provisional
  )
  select rank.participant_id, rank.display_name,
    case when exists (select 1 from public.group_weekly_results as result
      where result.challenge_id = target_challenge_id and result.sunday = target_current_sunday)
      then exists (select 1 from public.group_weekly_result_winners as winner
        where winner.challenge_id = target_challenge_id
          and winner.sunday = target_current_sunday and winner.user_id = rank.user_id)
      else rank.active_count > 1 and rank.change_kg = rank.best_change
    end
  from ranks as rank
  where exists (select 1 from control where effective_from_sunday <= target_current_sunday)
  union all
  select legacy.participant_id, legacy.display_name, legacy.is_winner
  from public._get_group_weekly_result_legacy(target_challenge_id, target_current_sunday) as legacy
  where not exists (select 1 from control where effective_from_sunday <= target_current_sunday);
$$;

-- A separate response version keeps the existing RPC shape and grants.
-- Every displayed leader shares the same best change, including ties.
create function public.get_provisional_group_leader_summary_v2(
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
  state text,
  leader_change_kg numeric,
  leader_estimated_baselines boolean[]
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
  ), comparisons as (
    select participant.id, participant.display_name, latest.recorded_date as latest_date,
      latest.weight_kg as latest_weight,
      before_or_actual.recorded_date < baseline_date as estimated_baseline,
      case
        when before_or_actual.recorded_date = baseline_date then before_or_actual.weight_kg
        -- Same strictly bracketed dates and 0.05 kg rounding as Group Charts.
        -- Match the chart's double precision arithmetic, including half-step rounding.
        when after_sunday.recorded_date <= week_start + 1
          and after_sunday.recorded_date >= (participant.joined_at at time zone 'Europe/Bucharest')::date
          and after_sunday.last_saved_at >= participant.joined_at
        then (floor(estimate.steps)
          + case when estimate.steps - floor(estimate.steps) >= 0.5 then 1 else 0 end) / 20
      end as baseline_weight
    from active_participants as participant
    join latest_current_week as latest on latest.id = participant.id
    join lateral (
      select personal.recorded_date, personal.weight_kg,
        greatest(personal.created_at, personal.updated_at) as last_saved_at
      from public.personal_weigh_ins as personal
      join public.personal_weigh_in_group_shares as share
        on share.personal_weigh_in_id = personal.id and share.challenge_id = target_challenge_id
      where personal.user_id = participant.user_id and personal.recorded_date <= baseline_date
      order by personal.recorded_date desc
      limit 1
    ) as before_or_actual on
      before_or_actual.recorded_date >= (participant.joined_at at time zone 'Europe/Bucharest')::date
      and before_or_actual.last_saved_at >= participant.joined_at
    left join lateral (
      select personal.recorded_date, personal.weight_kg,
        greatest(personal.created_at, personal.updated_at) as last_saved_at
      from public.personal_weigh_ins as personal
      join public.personal_weigh_in_group_shares as share
        on share.personal_weigh_in_id = personal.id and share.challenge_id = target_challenge_id
      where personal.user_id = participant.user_id
        and personal.recorded_date between week_start and least(target_current_date, week_start + 1)
      order by personal.recorded_date
      limit 1
    ) as after_sunday on before_or_actual.recorded_date < baseline_date
    left join lateral (
      select ((before_or_actual.weight_kg::double precision +
        ((after_sunday.weight_kg::double precision - before_or_actual.weight_kg::double precision)
          * (baseline_date - before_or_actual.recorded_date))
        / (after_sunday.recorded_date - before_or_actual.recorded_date))
        + 2.220446049250313e-16::double precision) * 20 as steps
    ) as estimate on after_sunday.recorded_date is not null
  ), candidates as (
    select comparison.id, comparison.display_name, comparison.latest_date,
      comparison.latest_weight - round(comparison.baseline_weight::numeric, 2) as weight_change,
      comparison.estimated_baseline
    from comparisons as comparison
    where comparison.baseline_weight is not null
  ), counts as (
    select (select count(*) from active_participants) as active_count,
      (select count(*) from candidates) as eligible_count
  ), best_change as (
    select min(candidate.weight_change) as weight_change from candidates as candidate
  ), leaders as (
    select candidate.id, candidate.display_name, candidate.latest_date, candidate.estimated_baseline
    from candidates as candidate
    cross join best_change as best
    where candidate.weight_change = best.weight_change
  ), leader_arrays as (
    select count(*) as count,
      coalesce(array_agg(leader.display_name order by leader.display_name, leader.id), array[]::text[]) as names,
      coalesce(array_agg(leader.latest_date order by leader.display_name, leader.id), array[]::date[]) as dates,
      coalesce(array_agg(leader.estimated_baseline order by leader.display_name, leader.id), array[]::boolean[]) as estimated_baselines
    from leaders as leader
  )
  select target_challenge_id, week_start, week_end, baseline_date,
    counts.active_count, counts.eligible_count,
    case when counts.active_count <= 1 then 0 else leader_arrays.count end,
    case when counts.active_count <= 1 then array[]::text[] else leader_arrays.names end,
    case when counts.active_count <= 1 then array[]::date[] else leader_arrays.dates end,
    case when counts.active_count <= 1 then 'solo-challenge'
      when counts.eligible_count = 0 then 'no-eligible-candidates' else 'leaders' end,
    case when counts.active_count > 1 then best.weight_change end,
    case when counts.active_count <= 1 then array[]::boolean[] else leader_arrays.estimated_baselines end
  from counts cross join leader_arrays cross join best_change as best;
end;
$$;
revoke all on function public.get_provisional_group_leader_summary_v2(uuid, date)
  from public, anon, authenticated;
grant execute on function public.get_provisional_group_leader_summary_v2(uuid, date)
  to authenticated;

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
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select summary.challenge_id, summary.current_week_start, summary.current_week_end,
    summary.previous_sunday, summary.active_participant_count,
    summary.eligible_participant_count, summary.leader_count, summary.leader_names,
    summary.leader_latest_dates, summary.state
  from public.get_provisional_group_leader_summary_v2(
    target_challenge_id, target_current_date
  ) as summary
$$;

commit;
