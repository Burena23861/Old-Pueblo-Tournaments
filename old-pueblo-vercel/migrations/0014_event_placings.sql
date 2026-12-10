-- 2nd and 3rd place, picked by the TO alongside the other awards ('' = not picked yet).
alter table events add column if not exists award_second text not null default '';
alter table events add column if not exists award_third text not null default '';
