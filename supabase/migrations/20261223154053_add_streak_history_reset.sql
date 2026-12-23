-- Stores the timestamp of the user's most recent streak history reset.
-- Entries at or before this timestamp are considered obsolete.
alter table public.profiles
add column streak_history_reset_at timestamptz;

-- Dashboard comments.
comment on column public.profiles.streak_history_reset_at is 'Timestamp of the most recent streak history reset. Entries at or before this timestamp are obsolete.';

-- Reconciles the locally known streak history reset with the reset
-- recorded in the cloud.
--
-- The most recent reset timestamp becomes the authoritative boundary.
-- All streak history entries at or before this boundary are obsolete.
--
-- Updating the reset timestamp and deleting obsolete history happen
-- within the same database transaction, preventing partial resets.
--
-- This function is idempotent: repeating the same reset does not
-- affect history accumulated after the reset.
create function public.reconcile_streak_history_reset (requested_reset_at timestamptz default null) returns timestamptz language plpgsql security invoker
set
  search_path = '' as $$
declare
  authenticated_profile_id uuid := auth.uid();
  latest_reset_at timestamptz;
begin
  -- Retrieve the reset timestamp currently recorded in the cloud.
  --
  -- Lock the profile row until the transaction completes so that
  -- concurrent reset operations cannot overwrite one another.
  select profile.streak_history_reset_at
    into latest_reset_at
    from public.profiles as profile
    where profile.id = authenticated_profile_id
    for update;

  if not found then
    raise exception 'Profile not found';
  end if;

  -- Adopt the requested reset only if it is more recent than the
  -- reset already recorded in the cloud.
  --
  -- A reset boundary must never move backward.
  if requested_reset_at is not null
    and (
      latest_reset_at is null
      or requested_reset_at > latest_reset_at
    )
  then
    latest_reset_at := requested_reset_at;

    update public.profiles
      set streak_history_reset_at = latest_reset_at
      where id = authenticated_profile_id;
  end if;

  -- Remove obsolete history while preserving entries dated after
  -- the latest reset.
  --
  -- This deletion is intentionally performed even when the reset
  -- timestamp has not changed, allowing cleanup to be retried safely.
  if latest_reset_at is not null then
    delete from public.streak_history
      where profile_id = authenticated_profile_id
      and date <= latest_reset_at;
  end if;

  -- Return the authoritative reset timestamp so the originating
  -- device can reconcile its local streak history.
  return latest_reset_at;
end;
$$;

-- Dashboard comments.
comment on function public.reconcile_streak_history_reset (timestamptz) is 'Reconciles the authenticated user''s latest streak history reset and removes obsolete history within a single transaction.';

-- Restrict remote execution to authenticated users.
revoke
execute on function public.reconcile_streak_history_reset (timestamptz)
from
  public,
  anon;

grant
execute on function public.reconcile_streak_history_reset (timestamptz) to authenticated;

-- Prevents obsolete streak history entries from being restored
-- by devices that have not yet received the latest reset.
--
-- Before inserting an entry, its date is compared with the
-- owning profile's most recent reset timestamp.
--
-- Entries invalidated by a reset are silently discarded.
-- Valid entries are inserted normally.
create function public.ignore_obsolete_streak_history () returns trigger language plpgsql security invoker
set
  search_path = '' as $$
declare
  latest_reset_at timestamptz;
begin
  -- Retrieve the owning profile's most recent reset timestamp.
  --
  -- Lock the same profile row used by the reset reconciliation
  -- function to prevent insertions and resets from interfering
  -- with one another.
  select profile.streak_history_reset_at
    into latest_reset_at
    from public.profiles as profile
    where profile.id = new.profile_id
    for update;

  if not found then
    raise exception 'Profile not found';
  end if;

  -- Discard the incoming entry if it has been invalidated
  -- by the most recent reset.
  if latest_reset_at is not null
    and new.date <= latest_reset_at
  then
    return null;
  end if;

  -- Allow valid entries to be inserted without modification.
  return new;
end;
$$;

-- Dashboard comments.
comment on function public.ignore_obsolete_streak_history () is 'Prevents the insertion of streak history entries invalidated by the owning profile''s latest reset.';

-- Execute the validation before inserting each streak history entry.
create trigger ignore_obsolete_streak_history before insert on public.streak_history for each row
execute function public.ignore_obsolete_streak_history ();
