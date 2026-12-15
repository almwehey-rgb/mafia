-- Optional companion service for Mafia. No client privileges on credentials or endpoints.
create table public.mafia_device_keys (
 id text primary key, account text not null, public_key text not null,
 counter bigint not null check(counter>=0), created_at timestamptz not null default now()
);
create index mafia_device_keys_account on public.mafia_device_keys(account);
create table public.mafia_device_challenges (
 id uuid primary key default gen_random_uuid(), challenge text not null, purpose text not null,
 binding text not null, expires_at timestamptz not null default now()+interval '3 minutes'
);
create index mafia_device_expiry on public.mafia_device_challenges(expires_at);
create table public.mafia_device_push (
 endpoint text primary key, room_code text not null references public.mafia_rooms(code) on delete cascade,
 seat text not null, seat_hash text not null, expires_at timestamptz not null default now()+interval '12 hours'
);
create index mafia_device_room on public.mafia_device_push(room_code);
create table public.mafia_device_topics (
 room_code text primary key references public.mafia_rooms(code) on delete cascade,
 signal uuid not null default gen_random_uuid(), chat uuid not null default gen_random_uuid()
);
do $$
declare tbl text;
begin
 foreach tbl in array array['mafia_device_keys','mafia_device_challenges','mafia_device_push','mafia_device_topics'] loop
   execute format('alter table public.%I enable row level security',tbl);
   execute format('revoke all on public.%I from public,anon,authenticated',tbl);
   execute format('grant select, insert, update, delete on public.%I to service_role',tbl);
 end loop;
end $$;

-- One-use challenges, single monotonic counter update and session issuance.
create function public.mafia_device_login(p_id text,p_counter bigint,p_next bigint,p_hash text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare a text; code_id uuid;
begin
 if p_next<0 or (p_counter>0 and p_next<=p_counter) or length(p_hash)<>64 then return false; end if;
 select account into a from public.mafia_device_keys where id=p_id and counter=p_counter for update;
 if not found then return false; end if;
 if a<>'owner' then
   select id into code_id from public.mafia_host_codes where id::text=a and active and bound_profile is not null for update;
   if not found then return false; end if;
 end if;
 update public.mafia_device_keys set counter=p_next where id=p_id;
 insert into public.mafia_host_sessions(token_hash,expires_at,access_code_id)
 values(p_hash,now()+interval '90 days',code_id);
 return true;
end $$;
revoke all on function public.mafia_device_login(text,bigint,bigint,text) from public,anon,authenticated;
grant execute on function public.mafia_device_login(text,bigint,bigint,text) to service_role;

-- Keep the push signing key inside Vault. The worker initializes it once; the database serializes first use.
create function public.mafia_device_config(p_initial text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare secret text; signer text;
begin
 select decrypted_secret into secret from vault.decrypted_secrets where name='mafia_device_hook';
 select decrypted_secret into signer from vault.decrypted_secrets where name='mafia_device_signer';
 if signer is null and p_initial is not null then
   perform pg_advisory_xact_lock(hashtext('mafia_device_signer'));
   select decrypted_secret into signer from vault.decrypted_secrets where name='mafia_device_signer';
   if signer is null then
     perform vault.create_secret(p_initial,'mafia_device_signer');
     signer:=p_initial;
   end if;
 end if;
 return jsonb_build_object('hook',secret,'signer',signer);
end $$;
revoke all on function public.mafia_device_config(text) from public,anon,authenticated;
grant execute on function public.mafia_device_config(text) to service_role;
do $$ begin
 if not exists(select from vault.secrets where name='mafia_device_hook') then
   perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'mafia_device_hook');
 end if;
end $$;
-- Broadcast only a refresh hint. Clients always reload their own authorized view.
create function public.mafia_device_notify()
returns trigger language plpgsql security definer set search_path='' as $$
declare c text; topic uuid; hook text; stamp text; msg boolean:=tg_table_name='mafia_messages';
begin
 if tg_table_name='mafia_rooms' then
   c:=new.code;
   if (new.phase,new.round,new.enabled_roles,new.host_player_id,new.match_id,new.jailed_player,new.accused_player)
     is not distinct from (old.phase,old.round,old.enabled_roles,old.host_player_id,old.match_id,old.jailed_player,old.accused_player) then return null; end if;
   if (new.phase,new.match_id) is distinct from (old.phase,old.match_id) then
     delete from public.mafia_device_push where room_code=c and (expires_at<now() or new.phase in ('finished','lobby'));
     if new.phase not in ('paused','finished','lobby') and exists(select from public.mafia_device_push where room_code=c) then
       select decrypted_secret into hook from vault.decrypted_secrets where name='mafia_device_hook';
       if hook is not null then
         perform net.http_post(url:='https://unsxzbrpqvppecjnirqx.supabase.co/functions/v1/mafia-device',
           headers:=jsonb_build_object('Content-Type','application/json','x-mafia-hook',hook),
           body:=jsonb_build_object('action','dispatch','code',c,'matchId',new.match_id,'phase',new.phase,'round',new.round),timeout_milliseconds:=10000);
       end if;
     end if;
   end if;
 elsif msg then
   c:=new.room_code;
 else
   if tg_op='DELETE' then c:=old.room_code; else c:=new.room_code; end if;
   if tg_op='UPDATE' and (old.role,old.alive,old.vote_target,old.action_target,old.role_state,old.left_at,old.name,old.session_token)
     is not distinct from (new.role,new.alive,new.vote_target,new.action_target,new.role_state,new.left_at,new.name,new.session_token) then return null; end if;
 end if;
 -- Collapse multi-row operations into one signal per channel in a transaction.
 stamp:='mafia_device.'||case when msg then 'chat' else 'state' end;
 if current_setting(stamp,true)=c then return null; end if;
 select case when msg then chat else signal end into topic from public.mafia_device_topics where room_code=c;
 if topic is not null then
   perform set_config(stamp,c,true);
   perform realtime.send('{}'::jsonb,'refresh','mafia-'||topic::text,false);
 end if;
 return null;
exception when others then
 -- Optional notifications must never abort a game transaction.
 raise warning 'mafia device notification skipped (%)',sqlstate;
 return null;
end $$;
revoke all on function public.mafia_device_notify() from public,anon,authenticated;
create trigger mafia_signal_phase after update of phase,round,enabled_roles,host_player_id,match_id,jailed_player,accused_player
 on public.mafia_rooms for each row execute function public.mafia_device_notify();
create trigger mafia_signal_player after insert or delete or update of role,alive,vote_target,action_target,role_state,left_at,name,session_token
 on public.mafia_players for each row execute function public.mafia_device_notify();
create trigger mafia_signal_chat after insert on public.mafia_messages for each row execute function public.mafia_device_notify();
