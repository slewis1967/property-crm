/**
 * Server-side resolution for PUBLIC Shared Folder share links (/files/<token>).
 *
 * Every public handler goes through resolveShareToken: the raw token is hashed
 * and looked up, the link must be live, and the shared item — plus every folder
 * above it — must still be out of the Trash. Nothing the browser sends is
 * trusted beyond the token; item ids are re-checked with isWithinShare.
 */
import { supabase } from "./supabase";
import { hashToken } from "./sign-token";
import {
  SHARED_FOLDER_TABLE,
  TREE_COLUMNS,
  hasTrashedAncestor,
  indexById,
  type SharedFolderItem,
  type TreeNode,
} from "./shared-folder";
import {
  SHARED_FOLDER_LINKS_TABLE,
  LINK_INVALID,
  linkUsable,
} from "./shared-folder-links";

export type ResolvedShare = {
  linkId: string;
  root: SharedFolderItem;
  folders: TreeNode[];
  foldersById: Map<string, TreeNode>;
  expiresAt: string;
  message: string | null;
  recipientName: string | null;
};

type Fail = { ok: false; status: number; error: string };

const ITEM_PUBLIC_COLUMNS =
  "id,parent_id,kind,name,storage_path,mime_type,size_bytes,status,deleted_at,created_by,updated_by,created_at,updated_at";

export async function resolveShareToken(token: string): Promise<({ ok: true } & ResolvedShare) | Fail> {
  if (typeof token !== "string" || token.length < 20 || token.length > 128) {
    return { ok: false, status: 404, error: LINK_INVALID };
  }
  const { data: link, error } = await supabase
    .from(SHARED_FOLDER_LINKS_TABLE)
    .select("id,item_id,expires_at,revoked_at,message,recipient_name")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (error) {
    console.error("[files] link lookup failed —", error.message);
    return { ok: false, status: 500, error: "Something went wrong. Please try again." };
  }
  if (!link || !linkUsable(link)) return { ok: false, status: 404, error: LINK_INVALID };

  const [{ data: root, error: rootErr }, { data: folders, error: fErr }] = await Promise.all([
    supabase.from(SHARED_FOLDER_TABLE).select(ITEM_PUBLIC_COLUMNS).eq("id", link.item_id).maybeSingle(),
    supabase.from(SHARED_FOLDER_TABLE).select(TREE_COLUMNS).eq("kind", "folder").limit(10000),
  ]);
  if (rootErr || fErr) {
    console.error("[files] item lookup failed —", (rootErr ?? fErr)?.message);
    return { ok: false, status: 500, error: "Something went wrong. Please try again." };
  }
  const rootItem = root as SharedFolderItem | null;
  const folderList = (folders ?? []) as TreeNode[];
  const foldersById = indexById(folderList);
  // Trashed (directly or via a parent) = dead link, same words as a bad token.
  if (!rootItem || rootItem.deleted_at || rootItem.status !== "ready" || hasTrashedAncestor(rootItem, foldersById)) {
    return { ok: false, status: 404, error: LINK_INVALID };
  }

  return {
    ok: true,
    linkId: link.id as string,
    root: rootItem,
    folders: folderList,
    foldersById,
    expiresAt: link.expires_at as string,
    message: (link.message as string | null) ?? null,
    recipientName: (link.recipient_name as string | null) ?? null,
  };
}

/** Load one item by id with every column the public routes need. */
export async function loadShareItem(id: string): Promise<SharedFolderItem | null> {
  const { data, error } = await supabase
    .from(SHARED_FOLDER_TABLE)
    .select(ITEM_PUBLIC_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (data as SharedFolderItem | null) ?? null;
}

/** Ready, untrashed children of one folder, folders first then by name. */
export async function loadShareChildren(folderId: string): Promise<SharedFolderItem[]> {
  const { data, error } = await supabase
    .from(SHARED_FOLDER_TABLE)
    .select(ITEM_PUBLIC_COLUMNS)
    .eq("parent_id", folderId)
    .is("deleted_at", null)
    .eq("status", "ready")
    .order("kind", { ascending: false }) // 'folder' > 'file'
    .order("name")
    .limit(500);
  if (error) throw error;
  return (data ?? []) as SharedFolderItem[];
}

/** Best-effort usage counter. Never fails the request. */
export async function touchShareLink(linkId: string, kind: "view" | "download"): Promise<void> {
  const { error } = await supabase.rpc("shared_folder_link_touch", { p_id: linkId, p_kind: kind });
  if (error) console.warn("[files] usage counter failed —", error.message);
}
