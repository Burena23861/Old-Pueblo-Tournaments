-- Awards picked by the TO once a tournament closes. Each holds a player id, or '' for not picked yet.
alter table events add column if not exists award_winner text not null default '';
alter table events add column if not exists award_best_army text not null default '';
alter table events add column if not exists award_best_model text not null default '';
alter table events add column if not exists award_sportsmanship text not null default '';
