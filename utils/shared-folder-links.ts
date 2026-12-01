/**
 * Shared Folder share links — pure helpers.
 *
 * A share link lets someone OUTSIDE the organisation open one Shared Folder
 * file, or browse one folder's subtree, read-only, at /files/<token>. See
 * migrations/20261201_shared_folder_links.sql for the model.
 *
 * No Supabase import, so the client component, the routes and the proxy tests
 * can all pull from here.
 */
import type { TreeNode } from "./shared-folder";

export const SHARED_FOLDER_LINKS_TABLE = "shared_folder_links";

export const LINKS_MIGRATION_HINT =
  "Share links are not set up yet — run migrations/20261201_shared_folder_links.sql in the Supabase SQL editor.";

/** Expiry choices offered in the UI. Every link expires; there is no "forever". */
export const TTL_CHOICES = [1, 7, 30, 90] as const;
export const DEFAULT_TTL_DAYS = 30;
export const MAX_TTL_DAYS = 365;

export const MESSAGE_MAX = 1000;

/** Same words for unknown, revoked, expired and trashed — a stranger can't tell which links existed. */
export const LINK_INVALID =
  "This link isn't active any more. Please ask the person who sent it for a new one.";

export const LINK_COLUMNS =
  "id,item_id,recipient_name,recipient_email,message,expires_at,revoked_at,revoked_by,view_count,download_count,first_viewed_at,last_viewed_at,emailed_at,created_by,created_at";

export type ShareLinkRow = {
  id: string;
  item_id: string;
  recipient_name: string | null;
  recipient_email: string | null;
  message: string | null;
  expires_at: string;
  revoked_at: string | null;
  revoked_by: string | null;
  view_count: number;
  download_count: number;
  first_viewed_at: string | null;
  last_viewed_at: string | null;
  emailed_at: string | null;
  created_by: string;
  created_at: string;
};

/** Clamp a requested lifetime to 1..MAX_TTL_DAYS whole days; junk gets the default. */
export function parseTtlDays(raw: unknown): number {
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (typeof n !== "number" || !Number.isFinite(n)) return DEFAULT_TTL_DAYS;
  return Math.min(MAX_TTL_DAYS, Math.max(1, Math.round(n)));
}

/** Live = not revoked and not past its expiry. */
export function linkUsable(
  row: { revoked_at: string | null; expires_at: string },
  now: number = Date.now(),
): boolean {
  if (row.revoked_at) return false;
  const exp = Date.parse(row.expires_at);
  return Number.isFinite(exp) && exp > now;
}

/** "active" | "expired" | "revoked" — for the staff list. */
export function linkStatus(
  row: { revoked_at: string | null; expires_at: string },
  now: number = Date.now(),
): "active" | "expired" | "revoked" {
  if (row.revoked_at) return "revoked";
  return linkUsable(row, now) ? "active" : "expired";
}

/**
 * Is `target` the shared root, or inside it, with nothing trashed on the way?
 *
 * This is THE access check for the public routes. The browser sends an item
 * id (a subfolder to open, a file to download); we never trust it — we walk
 * from the target up through its parents until we hit the root. Hitting the
 * top of the tree first means the target is outside the share. Any trashed
 * node on the path (including the target and the root) means "not visible",
 * the same rule the staff listing applies. Cycle-guarded.
 *
 * `foldersById` must hold every folder row (live and trashed); `target` may
 * be a file or folder row.
 */
export function isWithinShare(
  rootId: string,
  target: TreeNode,
  foldersById: Map<string, TreeNode>,
): boolean {
  if (target.deleted_at) return false;
  if (target.id === rootId) return true;
  const seen = new Set<string>([target.id]);
  let pid = target.parent_id;
  while (pid && !seen.has(pid)) {
    seen.add(pid);
    const parent = foldersById.get(pid);
    if (!parent || parent.deleted_at) return false;
    if (parent.id === rootId) return true;
    pid = parent.parent_id;
  }
  return false;
}

/**
 * Breadcrumbs from the shared root down to `folderId`, never above the root —
 * the recipient must not learn the names of the folders the share sits in.
 * Returns [] when `folderId` is the root itself.
 */
export function shareBreadcrumbs(
  rootId: string,
  folderId: string,
  foldersById: Map<string, TreeNode>,
): Array<{ id: string; name: string }> {
  const trail: Array<{ id: string; name: string }> = [];
  const seen = new Set<string>();
  let cur = foldersById.get(folderId);
  while (cur && cur.id !== rootId && !seen.has(cur.id)) {
    seen.add(cur.id);
    trail.unshift({ id: cur.id, name: cur.name ?? "(unnamed)" });
    cur = cur.parent_id ? foldersById.get(cur.parent_id) : undefined;
  }
  return trail;
}

/**
 * Is this the PUBLIC share page or its token API? Mirrors the Cloudflare Access
 * bypass app for crm.nextkey.com.au/files/* + /api/files/* EXACTLY.
 *
 * Trailing slash load-bearing, as with every carve-out in proxy.ts: a bare
 * prefix test would also exempt any future "/filesomething" staff route. The
 * staff side lives at /shared-folder and /api/shared-folder/*, a different
 * subtree. The bare "/api/files" is deliberately NOT public: there is nothing
 * there without a token.
 */
export function isPublicFilesRoute(pathname: string): boolean {
  if (pathname === "/files" || pathname.startsWith("/files/")) return true;
  if (pathname.startsWith("/api/files/")) return true;
  return false;
}

/** The page-only half, for AppShell / PublicRouteGate (no staff chrome). */
export function isFilesPortalPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === "/files" || pathname.startsWith("/files/");
}
