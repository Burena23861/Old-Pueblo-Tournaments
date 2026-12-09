create table if not exists events (
  id text primary key,
  user_id text not null,
  name text not null,
  game text not null default 'Warhammer 40,000',
  venue text not null default '',
  starts_on date,
  registration_cap int not null default 32,
  status text not null default 'upcoming',
  round_minutes int not null default 150,
  current_round int not null default 0,
  timer_status text not null default 'idle',
  timer_ends_at timestamptz,
  timer_remaining_sec int,
  floor_code text not null,
  cast_token text not null,
  warned_30 boolean not null default false,
  warned_15 boolean not null default false,
  warned_5 boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists events_floor_code_idx on events (floor_code);
create unique index if not exists events_cast_token_idx on events (cast_token);
create index if not exists events_user_idx on events (user_id);

create table if not exists players (
  id text primary key,
  user_id text not null,
  display_name text not null,
  email text not null default '',
  phone text not null default '',
  faction text not null default '',
  bcp_linked boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists players_user_idx on players (user_id);
create index if not exists players_email_idx on players (user_id, email);

create table if not exists registrations (
  id text primary key,
  user_id text not null,
  event_id text not null references events (id),
  player_id text not null references players (id),
  status text not null default 'registered',
  list_name text not null default '',
  locked_list text not null default '',
  created_at timestamptz not null default now(),
  dropped_at timestamptz,
  unique (event_id, player_id)
);

create index if not exists registrations_event_idx on registrations (event_id, status);

create table if not exists rounds (
  id text primary key,
  user_id text not null,
  event_id text not null references events (id),
  round_number int not null,
  status text not null default 'idle',
  started_at timestamptz,
  ends_at timestamptz,
  unique (event_id, round_number)
);

create table if not exists matches (
  id text primary key,
  user_id text not null,
  event_id text not null references events (id),
  round_number int not null,
  table_number int not null,
  player_a_id text not null references players (id),
  player_b_id text references players (id),
  score_a int not null default 0,
  score_b int not null default 0,
  result text not null default 'pending',
  clock_a_sec int,
  clock_b_sec int,
  clock_running text not null default 'none',
  clock_updated_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, round_number, table_number)
);

create index if not exists matches_event_idx on matches (event_id, round_number);

create table if not exists proxy_models (
  id text primary key,
  user_id text not null,
  player_id text not null references players (id),
  event_id text references events (id),
  name text not null,
  kind text not null default '3d-print',
  description text not null default '',
  status text not null default 'pending',
  judge_note text not null default '',
  image_key text not null default '',
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create index if not exists proxy_models_player_idx on proxy_models (player_id, status);

create table if not exists judge_calls (
  id text primary key,
  user_id text not null,
  event_id text not null references events (id),
  table_number int not null,
  caller_name text not null default '',
  reason text not null default 'Rules question',
  detail text not null default '',
  status text not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists judge_calls_event_idx on judge_calls (event_id, status);

create table if not exists infractions (
  id text primary key,
  user_id text not null,
  event_id text references events (id),
  player_id text not null references players (id),
  card text not null,
  category text not null,
  note text not null default '',
  round_number int,
  issued_at timestamptz not null default now()
);

create index if not exists infractions_player_idx on infractions (player_id, issued_at desc);

create table if not exists notices (
  id text primary key,
  user_id text not null,
  event_id text not null references events (id),
  player_id text references players (id),
  channel text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists notices_event_idx on notices (event_id, created_at desc);

create or replace view player_stats as
with game_rows as (
  select user_id, player_a_id as player_id,
    case when result = 'a' then 1 else 0 end as win,
    case when result = 'b' then 1 else 0 end as loss,
    case when result = 'draw' then 1 else 0 end as draw
  from matches
  where result in ('a', 'b', 'draw')
  union all
  select user_id, player_b_id,
    case when result = 'b' then 1 else 0 end,
    case when result = 'a' then 1 else 0 end,
    case when result = 'draw' then 1 else 0 end
  from matches
  where player_b_id is not null and result in ('a', 'b', 'draw')
),
agg as (
  select user_id, player_id,
    coalesce(sum(win), 0)::int as wins,
    coalesce(sum(loss), 0)::int as losses,
    coalesce(sum(draw), 0)::int as draws
  from game_rows
  group by user_id, player_id
),
regs as (
  select user_id, player_id,
    coalesce(sum(case when status <> 'waitlist' then 1 else 0 end), 0)::int as events_played,
    coalesce(sum(case when status = 'dropped' then 1 else 0 end), 0)::int as drops
  from registrations
  group by user_id, player_id
),
cards as (
  select user_id, player_id,
    coalesce(sum(case when card = 'yellow' then 1 else 0 end), 0)::int as yellows,
    coalesce(sum(case when card = 'red' then 1 else 0 end), 0)::int as reds
  from infractions
  group by user_id, player_id
)
select
  p.user_id,
  p.id as player_id,
  coalesce(a.wins, 0) as wins,
  coalesce(a.losses, 0) as losses,
  coalesce(a.draws, 0) as draws,
  coalesce(r.events_played, 0) as events_played,
  coalesce(r.drops, 0) as drops,
  coalesce(c.yellows, 0) as yellows,
  coalesce(c.reds, 0) as reds
from players p
left join agg a on a.player_id = p.id and a.user_id = p.user_id
left join regs r on r.player_id = p.id and r.user_id = p.user_id
left join cards c on c.player_id = p.id and c.user_id = p.user_id;
