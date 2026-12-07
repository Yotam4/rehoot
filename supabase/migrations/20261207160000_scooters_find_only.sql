-- The scooter category is for one-off market finds only, not inventory needs.
alter table public.needs
  add constraint needs_category_not_scooters
  check (category is null or category <> 'scooters');
