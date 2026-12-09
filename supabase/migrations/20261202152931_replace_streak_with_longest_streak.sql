-- Replace the persisted current streak with the user's longest streak record.
-- The current streak is now derived from streak history, while the longest
-- streak is retained independently and may survive a streak history reset.
-- Rename the column while preserving existing values as the initial
-- longest streak records.
alter table public.profiles
rename column streak to longest_streak;

-- Rename the existing check constraint for naming consistency.
-- PostgreSQL automatically updates its reference to the renamed column.
alter table public.profiles
rename constraint profiles_streak_check to profiles_longest_streak_check;

-- Update the column description to reflect its new domain semantics.
comment on column public.profiles.longest_streak is 'The user''s longest recorded fasting streak, which may be retained when streak history is reset.';
