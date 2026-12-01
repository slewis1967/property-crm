-- Shared Folder share links — send a file or folder to someone OUTSIDE the org.
--
-- The Shared Folder itself stays behind Cloudflare Access (see
-- 20260813_shared_folder.sql). A share link is the one deliberate way out: a
-- staff member picks a file or folder, the CRM mints a 256-bit token, and the
-- recipient opens /files/<token> with no CRM account. Same token model as the
-- document portal and property shortlists:
--
--   * only the SHA-256 of the token is stored (token_hash), so a DB leak can't
--     be replayed as a working link;
--   * every link expires (expires_at, required) and can be revoked;
--   * access is read-only: view + download, never upload/rename/delete.
--
-- A FOLDER link exposes that folder's whole subtree as it is at the moment of
-- each visit — files added later are visible, files trashed later are not. The
-- public routes re-walk the tree on every request rather than trusting any id
-- the browser sends, so a link to /Clients/Smith can never reach /Clients/Jones.
--
-- Trashing the shared item (or any folder above it) kills the link without a
-- revoke: the public routes treat a trashed item exactly like a dead token.
-- Permanently deleting the item removes its links through ON DELETE CASCADE.

CREATE TABLE IF NOT EXISTS shared_folder_links (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id          uuid NOT NULL REFERENCES shared_folder_items(id) ON DELETE CASCADE,
  token_hash       text NOT NULL,
  recipient_name   text,
  recipient_email  text,
  message          text,
  expires_at       timestamptz NOT NULL,
  revoked_at       timestamptz,
  revoked_by       text,
  view_count       integer NOT NULL DEFAULT 0,
  download_count   integer NOT NULL DEFAULT 0,
  first_viewed_at  timestamptz,
  last_viewed_at   timestamptz,
  emailed_at       timestamptz,
  created_by       text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- Self-healing against a pre-existing table of the same name (see the
-- fact_finds note in CLAUDE.md).
ALTER TABLE shared_folder_links ADD COLUMN IF NOT EXISTS recipient_name  text;
ALTER TABLE shared_folder_links ADD COLUMN IF NOT EXISTS recipient_email text;
ALTER TABLE shared_folder_links ADD COLUMN IF NOT EXISTS message         text;
ALTER TABLE shared_folder_links ADD COLUMN IF NOT EXISTS revoked_at      timestamptz;
ALTER TABLE shared_folder_links ADD COLUMN IF NOT EXISTS revoked_by      text;
ALTER TABLE shared_folder_links ADD COLUMN IF NOT EXISTS view_count      integer NOT NULL DEFAULT 0;
ALTER TABLE shared_folder_links ADD COLUMN IF NOT EXISTS download_count  integer NOT NULL DEFAULT 0;
ALTER TABLE shared_folder_links ADD COLUMN IF NOT EXISTS first_viewed_at timestamptz;
ALTER TABLE shared_folder_links ADD COLUMN IF NOT EXISTS last_viewed_at  timestamptz;
ALTER TABLE shared_folder_links ADD COLUMN IF NOT EXISTS emailed_at      timestamptz;

-- The public lookup: hash → link. Unique so a collision can never resolve to
-- the wrong share.
CREATE UNIQUE INDEX IF NOT EXISTS shared_folder_links_token_idx
  ON shared_folder_links (token_hash);

-- The staff "who has a link to this?" list.
CREATE INDEX IF NOT EXISTS shared_folder_links_item_idx
  ON shared_folder_links (item_id, created_at DESC);

-- Default-deny, same as shared_folder_items: every read and write goes through
-- the Next.js routes with the service-role key. Without RLS, the anon key that
-- ships to the browser could read token hashes and recipient emails straight
-- through PostgREST.
ALTER TABLE shared_folder_links ENABLE ROW LEVEL SECURITY;

-- Atomic counters for the public routes, so two simultaneous downloads don't
-- lose a count to a read-modify-write race. SECURITY INVOKER (the default):
-- only the service role can reach the table anyway.
CREATE OR REPLACE FUNCTION shared_folder_link_touch(p_id uuid, p_kind text)
RETURNS void
LANGUAGE sql
AS $$
  UPDATE shared_folder_links
     SET view_count      = view_count     + CASE WHEN p_kind = 'view'     THEN 1 ELSE 0 END,
         download_count  = download_count + CASE WHEN p_kind = 'download' THEN 1 ELSE 0 END,
         first_viewed_at = COALESCE(first_viewed_at, now()),
         last_viewed_at  = now()
   WHERE id = p_id;
$$;

REVOKE ALL ON FUNCTION shared_folder_link_touch(uuid, text) FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE shared_folder_links IS
  'External share links for Shared Folder items. token_hash = SHA-256 of the raw token in /files/<token>; the raw token is never stored. Read-only, expiring, revocable.';
