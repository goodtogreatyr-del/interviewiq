-- Placement Hunt: "Companies to approach" tab.
-- hunt_startups now also holds companies found through other signals (new India office / GCC, bulk hiring, campus drives),
-- not only funding news. Existing rows stay as 'funding'.
alter table public.hunt_startups add column if not exists signal text not null default 'funding';
alter table public.hunt_startups add column if not exists signal_note text;
alter table public.hunt_startups drop constraint if exists hunt_startups_signal_check;
alter table public.hunt_startups add constraint hunt_startups_signal_check check (signal in ('funding', 'india_office', 'bulk_hiring', 'campus_drive'));
