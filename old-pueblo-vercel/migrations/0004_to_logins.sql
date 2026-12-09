create table if not exists to_logins (
  id text primary key,
  user_id text not null,
  name text not null,
  email text not null default '',
  signed_in_at timestamptz not null default now()
);

create index if not exists to_logins_user_idx on to_logins (user_id, signed_in_at desc);
