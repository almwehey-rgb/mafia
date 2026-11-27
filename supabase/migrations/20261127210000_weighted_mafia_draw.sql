begin;

create table public.mafia_last_role_draw (
  player_key text primary key,
  started_as_mafia boolean not null,
  drawn_at timestamptz not null
);
alter table public.mafia_last_role_draw enable row level security;
revoke all on public.mafia_last_role_draw from public, anon, authenticated;
grant select, insert, update on public.mafia_last_role_draw to service_role;

create function public.mafia_role_draw_key(p_room text, p_id text, p_profile text)
returns text language sql immutable set search_path = '' as $$
  select case when nullif(p_profile, '') is not null
    then 'profile:' || encode(sha256(convert_to(p_profile, 'UTF8')), 'hex')
    else 'seat:' || p_room || ':' || p_id
  end;
$$;
revoke all on function public.mafia_role_draw_key(text,text,text) from public, anon, authenticated;
grant execute on function public.mafia_role_draw_key(text,text,text) to service_role;

create function public.mafia_previous_mafia_players(p_room text)
returns table(player_id text) language sql stable set search_path = '' as $$
  select p.id
  from public.mafia_players p
  join public.mafia_last_role_draw d
    on d.player_key = public.mafia_role_draw_key(p.room_code, p.id, case when not p.is_bot then p.profile_token end)
  where p.room_code = p_room and p.left_at is null and d.started_as_mafia;
$$;
revoke all on function public.mafia_previous_mafia_players(text) from public, anon, authenticated;
grant execute on function public.mafia_previous_mafia_players(text) to service_role;

create function public.mafia_record_initial_roles()
returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.mafia_last_role_draw(player_key, started_as_mafia, drawn_at)
  select public.mafia_role_draw_key(p.room_code, p.id, case when not p.is_bot then p.profile_token end),
    bool_or(p.role in ('mafia', 'mafia_boss')), new.phase_started_at
  from public.mafia_players p
  where p.room_code = new.code and p.left_at is null and p.role is not null
  group by 1
  on conflict (player_key) do update
    set started_as_mafia = excluded.started_as_mafia, drawn_at = excluded.drawn_at
    where mafia_last_role_draw.drawn_at <= excluded.drawn_at;
  return null;
end;
$$;
revoke all on function public.mafia_record_initial_roles() from public, anon, authenticated;
grant execute on function public.mafia_record_initial_roles() to service_role;

create trigger mafia_record_initial_roles
  after update of match_id on public.mafia_rooms
  for each row when (new.phase = 'reveal' and new.match_id is not null and old.match_id is distinct from new.match_id)
  execute function public.mafia_record_initial_roles();

-- Earlier matches can be inferred from saved player states. Recruits were not initially Mafia.
with evidence as (
  select r.match_id::text as match_id, r.phase_started_at as observed_at,
    public.mafia_role_draw_key(p.room_code, p.id, case when not p.is_bot then p.profile_token end) as player_key,
    p.role in ('mafia', 'mafia_boss') and (p.role_state->>'recruited') is distinct from 'true' as started_as_mafia
  from public.mafia_rooms r join public.mafia_players p on p.room_code = r.code
  where r.match_id is not null and p.role is not null
  union all
  select s.room_state->>'match_id', coalesce((s.room_state->>'phase_started_at')::timestamptz, s.created_at),
    public.mafia_role_draw_key(s.room_code, p->>'id', case when p->>'is_bot' is distinct from 'true' then p->>'profile_token' end),
    p->>'role' in ('mafia', 'mafia_boss') and (p#>>'{role_state,recruited}') is distinct from 'true'
  from public.mafia_snapshots s cross join lateral jsonb_array_elements(s.players_state) p
  where s.room_state->>'match_id' is not null and p->>'role' is not null and p->>'id' is not null
), first_evidence as (
  select distinct on (player_key, match_id) player_key, match_id, observed_at, started_as_mafia
  from evidence order by player_key, match_id, observed_at, started_as_mafia
), match_dates as (
  select match_id, min(observed_at) as drawn_at from evidence group by match_id
)
insert into public.mafia_last_role_draw(player_key, started_as_mafia, drawn_at)
select distinct on (e.player_key) e.player_key, e.started_as_mafia, d.drawn_at
from first_evidence e join match_dates d using (match_id)
order by e.player_key, d.drawn_at desc, e.match_id
on conflict (player_key) do nothing;

commit;
