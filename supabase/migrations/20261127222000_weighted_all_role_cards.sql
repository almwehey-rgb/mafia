begin;

alter table public.mafia_last_role_draw add column initial_role text;

create function public.mafia_previous_role_draws(p_room text)
returns table(player_id text, initial_role text, started_as_mafia boolean)
language sql stable set search_path = '' as $$
  select p.id, d.initial_role, d.started_as_mafia
  from public.mafia_players p
  join public.mafia_last_role_draw d
    on d.player_key = public.mafia_role_draw_key(p.room_code, p.id, case when not p.is_bot then p.profile_token end)
  where p.room_code = p_room and p.left_at is null;
$$;
revoke all on function public.mafia_previous_role_draws(text) from public, anon, authenticated;
grant execute on function public.mafia_previous_role_draws(text) to service_role;

create or replace function public.mafia_record_initial_roles()
returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.mafia_last_role_draw(player_key, initial_role, started_as_mafia, drawn_at)
  select distinct on (player_key) player_key, role, role in ('mafia', 'mafia_boss'), new.phase_started_at
  from (
    select public.mafia_role_draw_key(p.room_code, p.id, case when not p.is_bot then p.profile_token end) as player_key, p.role, p.id
    from public.mafia_players p
    where p.room_code = new.code and p.left_at is null and p.role is not null
  ) seats
  order by player_key, (role in ('mafia', 'mafia_boss')) desc, id
  on conflict (player_key) do update
    set initial_role = excluded.initial_role,
        started_as_mafia = excluded.started_as_mafia, drawn_at = excluded.drawn_at
    where mafia_last_role_draw.drawn_at <= excluded.drawn_at;
  return null;
end;
$$;

-- Recover the earliest saved role for the last known draw. The recruitment flag
-- identifies a player who was originally a citizen even after they joined Mafia.
with evidence as (
  select r.match_id::text as match_id, r.phase_started_at as observed_at,
    public.mafia_role_draw_key(p.room_code, p.id, case when not p.is_bot then p.profile_token end) as player_key,
    case when p.role_state->>'recruited' = 'true' then 'citizen'
         when p.role = 'mafia_boss' and p.role_state->>'promotedBoss' = 'true' then 'mafia'
         else p.role end as initial_role
  from public.mafia_rooms r join public.mafia_players p on p.room_code = r.code
  where r.match_id is not null and p.role is not null
  union all
  select s.room_state->>'match_id', coalesce((s.room_state->>'phase_started_at')::timestamptz, s.created_at),
    public.mafia_role_draw_key(s.room_code, p->>'id', case when p->>'is_bot' is distinct from 'true' then p->>'profile_token' end),
    case when p#>>'{role_state,recruited}' = 'true' then 'citizen'
         when p->>'role' = 'mafia_boss' and p#>>'{role_state,promotedBoss}' = 'true' then 'mafia'
         else p->>'role' end
  from public.mafia_snapshots s cross join lateral jsonb_array_elements(s.players_state) p
  where s.room_state->>'match_id' is not null and p->>'role' is not null and p->>'id' is not null
), first_evidence as (
  select distinct on (player_key, match_id) player_key, match_id, initial_role
  from evidence order by player_key, match_id, observed_at, initial_role
), match_dates as (
  select match_id, min(observed_at) as first_observed, max(observed_at) as last_observed
  from evidence group by match_id
), latest as (
  select distinct on (e.player_key) e.player_key, e.initial_role, d.last_observed
  from first_evidence e join match_dates d using (match_id)
  order by e.player_key, d.first_observed desc, e.match_id
)
update public.mafia_last_role_draw d
set initial_role = latest.initial_role
from latest
where d.player_key = latest.player_key
  and d.initial_role is null and d.drawn_at <= latest.last_observed
  and d.started_as_mafia = (latest.initial_role in ('mafia', 'mafia_boss'));

commit;
