alter table items add column effort text check (effort in ('small', 'medium', 'large'));
-- A due week is the Sunday that starts the week. A day OR a week, never both.
alter table items add column due_week_start date;

alter table items add constraint items_effort_on_actions check (kind = 'action' or effort is null);
alter table items add constraint items_week_on_actions check (kind = 'action' or due_week_start is null);
alter table items add constraint items_day_or_week check (due_date is null or due_week_start is null);
alter table items add constraint items_week_starts_sunday check (due_week_start is null or extract(dow from due_week_start) = 0);
