-- The note that an AI writes about a user from their own messages. They see and delete it in Preferences.
-- about_note_at: the newest message that was read, or the time when the note was deleted.
-- Safe to run again.
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS about_note text CHECK (char_length(about_note) <= 1500),
  ADD COLUMN IF NOT EXISTS about_note_at timestamptz;
