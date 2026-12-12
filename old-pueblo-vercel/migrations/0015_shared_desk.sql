-- One shared desk for every approved account.
--
-- The desk belongs to the admin account (brandon.urena23@gmail.com): every other
-- account's tournaments, players and scores move under it, so everyone sees the same
-- data. Nothing is deleted. If the admin account doesn't exist yet, nothing moves.
-- Undo record: which account each moved row belonged to before the merge.
create table if not exists desk_merge_backup (
  table_name text not null,
  row_id text not null,
  old_user_id text not null,
  moved_at timestamptz not null default now(),
  primary key (table_name, row_id)
);

do $$
declare
  desk_owner text;
begin
  select id into desk_owner from "user" where lower(email) = 'brandon.urena23@gmail.com' limit 1;
  if desk_owner is not null then
    insert into desk_merge_backup (table_name, row_id, old_user_id)
      select 'events', id, user_id from events where user_id <> desk_owner on conflict do nothing;
    update events set user_id = desk_owner where user_id <> desk_owner;
    insert into desk_merge_backup (table_name, row_id, old_user_id)
      select 'players', id, user_id from players where user_id <> desk_owner on conflict do nothing;
    update players set user_id = desk_owner where user_id <> desk_owner;
    insert into desk_merge_backup (table_name, row_id, old_user_id)
      select 'registrations', id, user_id from registrations where user_id <> desk_owner on conflict do nothing;
    update registrations set user_id = desk_owner where user_id <> desk_owner;
    insert into desk_merge_backup (table_name, row_id, old_user_id)
      select 'rounds', id, user_id from rounds where user_id <> desk_owner on conflict do nothing;
    update rounds set user_id = desk_owner where user_id <> desk_owner;
    insert into desk_merge_backup (table_name, row_id, old_user_id)
      select 'matches', id, user_id from matches where user_id <> desk_owner on conflict do nothing;
    update matches set user_id = desk_owner where user_id <> desk_owner;
    insert into desk_merge_backup (table_name, row_id, old_user_id)
      select 'proxy_models', id, user_id from proxy_models where user_id <> desk_owner on conflict do nothing;
    update proxy_models set user_id = desk_owner where user_id <> desk_owner;
    insert into desk_merge_backup (table_name, row_id, old_user_id)
      select 'infractions', id, user_id from infractions where user_id <> desk_owner on conflict do nothing;
    update infractions set user_id = desk_owner where user_id <> desk_owner;
    insert into desk_merge_backup (table_name, row_id, old_user_id)
      select 'notices', id, user_id from notices where user_id <> desk_owner on conflict do nothing;
    update notices set user_id = desk_owner where user_id <> desk_owner;
    insert into desk_merge_backup (table_name, row_id, old_user_id)
      select 'to_logins', id, user_id from to_logins where user_id <> desk_owner on conflict do nothing;
    update to_logins set user_id = desk_owner where user_id <> desk_owner;
  end if;
end $$;

-- Who may use the desk. The admin always may; new sign-ups wait for approval.
create table if not exists desk_access (
  user_id text primary key references "user" ("id") on delete cascade,
  approved boolean not null default false,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

-- Everyone who already has an account keeps access.
insert into desk_access (user_id, approved, approved_at)
select id, true, now() from "user"
on conflict (user_id) do nothing;

-- Judges for each tournament: a JSON list of player ids.
alter table events add column if not exists judge_ids text not null default '[]';
