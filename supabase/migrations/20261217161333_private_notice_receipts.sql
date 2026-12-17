-- Receipts never change a room transition's player preimage.
create table public.mafia_notice_receipts (
  room_code text not null,
  match_id uuid not null,
  player_id text not null,
  notice_id text not null check (notice_id ~ '^[a-f0-9]{64}$'),
  read_at timestamptz not null default now(),
  primary key (room_code,match_id,player_id,notice_id),
  foreign key (room_code,player_id) references public.mafia_players(room_code,id) on delete cascade
);
alter table public.mafia_notice_receipts enable row level security;
revoke all on public.mafia_notice_receipts from public, anon, authenticated;
grant select,insert,update on public.mafia_notice_receipts to service_role;
