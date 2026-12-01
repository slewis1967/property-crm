/**
 * GET /api/files/<token>[?folder=<id>] — PUBLIC (CF Access bypass + proxy.ts
 * isPublicFilesRoute). What an external recipient of a Shared Folder share
 * link sees.
 *
 * File link   → the file's name, size and type.
 * Folder link → the contents of the shared folder, or of `folder` when it is
 *               inside the share (re-checked with isWithinShare — the id from
 *               the browser is never trusted on its own).
 *
 * The response is a whitelist: name, kind, size, type, modified. No storage
 * paths, no staff emails, nothing about folders above the shared one.
 */
import { NextResponse } from "next/server";
import { enforceRateLimit } from "../../../../utils/rate-limit";
import { clientIp } from "../../portal/_shared";
import { isViewable, type SharedFolderItem } from "../../../../utils/shared-folder";
import { isWithinShare, shareBreadcrumbs, LINK_INVALID } from "../../../../utils/shared-folder-links";
import { loadShareChildren, resolveShareToken, touchShareLink } from "../../../../utils/shared-folder-links-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "private, no-store" };

function publicItem(i: SharedFolderItem) {
  return {
    id: i.id,
    kind: i.kind,
    name: i.name,
    size_bytes: i.kind === "file" ? i.size_bytes : null,
    mime_type: i.kind === "file" ? i.mime_type : null,
    updated_at: i.updated_at,
    viewable: isViewable(i),
  };
}

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const limited = enforceRateLimit(req, { windowMs: 60_000, max: 60, keyFn: () => clientIp(req) });
  if (limited) return limited;

  const { token } = await params;
  const share = await resolveShareToken(token);
  if (!share.ok) {
    return NextResponse.json({ ok: false, error: share.error }, { status: share.status, headers: NO_STORE });
  }

  try {
    const base = {
      ok: true,
      expires_at: share.expiresAt,
      message: share.message,
      recipient_name: share.recipientName,
      root: publicItem(share.root),
    };

    if (share.root.kind === "file") {
      await touchShareLink(share.linkId, "view");
      return NextResponse.json({ ...base, items: [], breadcrumbs: [], folder_id: null }, { headers: NO_STORE });
    }

    const requested = new URL(req.url).searchParams.get("folder");
    let folderId = share.root.id;
    if (requested && requested !== share.root.id) {
      const target = share.foldersById.get(requested);
      if (!target || !isWithinShare(share.root.id, target, share.foldersById)) {
        return NextResponse.json({ ok: false, error: LINK_INVALID }, { status: 404, headers: NO_STORE });
      }
      folderId = requested;
    }

    const children = await loadShareChildren(folderId);
    // Only count opening the link, not every click into a subfolder.
    if (folderId === share.root.id) await touchShareLink(share.linkId, "view");

    return NextResponse.json(
      {
        ...base,
        folder_id: folderId,
        breadcrumbs: shareBreadcrumbs(share.root.id, folderId, share.foldersById),
        items: children.map(publicItem),
      },
      { headers: NO_STORE },
    );
  } catch (e) {
    console.error("[files] load failed —", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { ok: false, error: "Something went wrong. Please try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}
