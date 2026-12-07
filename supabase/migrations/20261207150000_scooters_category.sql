-- Add a dedicated find category for electric scooters. This intentionally does not
-- add or alter any checklist/needs rows.
alter type public.find_category add value if not exists 'scooters';
