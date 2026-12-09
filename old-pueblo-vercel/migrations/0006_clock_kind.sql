alter table events add column if not exists clock_kind text not null default 'round';
alter table events add column if not exists stashed_sec integer;
alter table events add column if not exists break_minutes integer not null default 60;
