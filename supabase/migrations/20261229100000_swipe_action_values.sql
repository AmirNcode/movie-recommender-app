-- Two new swipes: want to watch, and not for me. On their own in this file
-- because Postgres cannot use a new enum value in the transaction that adds it.

alter type public.swipe_action add value if not exists 'want_to_watch';
alter type public.swipe_action add value if not exists 'not_interested';
