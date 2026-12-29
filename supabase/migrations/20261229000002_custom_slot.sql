-- A booking for any start/end time that is not one of the named slots.
-- Kept in its own migration: a new enum value cannot be used in the transaction that adds it.
alter type public.event_slot add value if not exists 'custom';
