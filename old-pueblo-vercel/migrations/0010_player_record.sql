alter table players add column if not exists prefer text not null default '';
alter table registrations add column if not exists prefer text not null default '';
alter table matches add column if not exists first_side text not null default '';
