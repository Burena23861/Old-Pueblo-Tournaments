alter table events add column if not exists bcp_event_id text not null default '';
alter table matches add column if not exists score_source text not null default '';
