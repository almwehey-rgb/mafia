-- Only the device edge service can exchange temporary WebRTC descriptions.
create table public.mafia_voice (
 room_code text references public.mafia_rooms(code) on delete cascade,
 seat text not null, call_id uuid not null unique, scope text not null,
 seen timestamptz not null default now(), primary key(room_code,seat)
);
create index mafia_voice_seen on public.mafia_voice(seen);
create table public.mafia_voice_packets(
 src uuid references public.mafia_voice(call_id) on delete cascade,
 dst uuid references public.mafia_voice(call_id) on delete cascade,
 packet jsonb not null, primary key(src,dst)
);
create index mafia_voice_to on public.mafia_voice_packets(dst);
create table public.mafia_metrics(
 at_time timestamptz not null default now(), lcp int, inp int, cls int, rtt int,
 script int not null, network int not null, rejected int not null
);
create index mafia_metrics_time on public.mafia_metrics(at_time);
do $$ declare tab text;
begin
 foreach tab in array array['mafia_voice','mafia_voice_packets','mafia_metrics'] loop
  execute format('alter table public.%I enable row level security',tab);
  execute format('revoke all on public.%I from public, anon, authenticated',tab);
  execute format('grant select,insert,update,delete on public.%I to service_role',tab);
 end loop;
end $$;

create function public.mafia_voice_tick(p_code text,p_match uuid,p_seat text,p_token text,
 p_phase text,p_round int,p_channel text,p_call uuid,p_leave boolean,p_packets jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare scope_key text; msg jsonb; members uuid[]; result jsonb;
begin
 if p_leave then
   delete from public.mafia_voice where room_code=p_code and seat=p_seat and call_id=p_call;
   return '{}'::jsonb;
 end if;
 if not exists(
   select from public.mafia_rooms r join public.mafia_players p on p.room_code=r.code
   where r.code=p_code and r.match_id=p_match and r.phase=p_phase and r.round=p_round
    and p.id=p_seat and p.session_token=p_token and p.left_at is null and p.alive and not p.is_bot
    and (p.role_state->>'muted') is distinct from 'true'
    and (r.enabled_roles->>'kids_mode') is distinct from 'true'
    and ((p_channel='table' and r.phase in ('lobby','day'))
       or (p_channel='team' and r.phase in ('day','night') and p.role in ('mafia','mafia_boss')))
 ) then return null;end if;
 scope_key:=p_match::text||'/'||p_phase||'/'||p_round||'/'||p_channel;
 delete from public.mafia_voice where room_code=p_code and (seen<now()-interval '10 seconds'
   or (seat=p_seat and (call_id<>p_call or scope<>scope_key)));
 insert into public.mafia_voice(room_code,seat,call_id,scope) values(p_code,p_seat,p_call,scope_key)
 on conflict(room_code,seat) do update set seen=now() where mafia_voice.call_id=p_call;
 if not found then return null;end if;
 select coalesce(array_agg(v.call_id),'{}') into members from public.mafia_voice v
 join public.mafia_players p on p.room_code=v.room_code and p.id=v.seat
 where v.room_code=p_code and v.scope=scope_key and v.call_id<>p_call and p.alive and p.left_at is null
   and (p.role_state->>'muted') is distinct from 'true' and (p_channel='table' or p.role in ('mafia','mafia_boss'));
 for msg in select jsonb_array_elements(p_packets) loop
  if (msg->>'to')::uuid=any(members) then
   insert into public.mafia_voice_packets values(p_call,(msg->>'to')::uuid,msg->'description')
   on conflict(src,dst) do update set packet=excluded.packet;
  end if;
 end loop;
 with received as (delete from public.mafia_voice_packets where dst=p_call and src=any(members) returning src,packet)
 select jsonb_build_object('peers',members,'messages',coalesce(jsonb_object_agg(src,packet),'{}')) into result from received;
 return result;
end $$;
create function public.mafia_live_summary() returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object(
 'online',(select count(*) from public.mafia_players where last_seen>now()-interval '12 seconds' and not is_bot and left_at is null),
 'rooms',(select count(distinct room_code) from public.mafia_players where last_seen>now()-interval '12 seconds' and not is_bot and left_at is null),
 'samples',count(*),'lcp',percentile_disc(.75) within group(order by lcp),
 'inp',percentile_disc(.75) within group(order by inp),'cls',percentile_disc(.75) within group(order by cls),
 'rtt',percentile_disc(.75) within group(order by rtt),
 'script',coalesce(sum(script),0),'network',coalesce(sum(network),0),'rejected',coalesce(sum(rejected),0))
 from public.mafia_metrics where at_time>now()-interval '1 hour'
$$;
revoke all on function public.mafia_voice_tick(text,uuid,text,text,text,int,text,uuid,boolean,jsonb),public.mafia_live_summary() from public,anon,authenticated;
grant execute on function public.mafia_voice_tick(text,uuid,text,text,text,int,text,uuid,boolean,jsonb),public.mafia_live_summary() to service_role;
select cron.schedule('mafia-live-expire','* * * * *',$cleanup$
 delete from public.mafia_voice where seen<now()-interval '12 seconds';
 delete from public.mafia_metrics where at_time<now()-interval '24 hours';
$cleanup$);
