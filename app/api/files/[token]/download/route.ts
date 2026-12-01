/**
 * GET /api/files/<token>/download?item=<id>[&inline=1] — PUBLIC (CF Access
 * bypass + proxy.ts isPublicFilesRoute).
 *
 * Redirects (302) to a short-lived Supabase signed URL for one file inside the
 * share. A redirect rather than JSON so a plain <a href> works for the
 * recipient — no popup-blocker dance.
 *
 * `item` defaults to the shared root (a file link). For a folder link it must
 * be a file inside the shared subtree — re-checked here with isWithinShare.
 * `inline=1` is honoured only for isViewable() types, re-checked server-side:
 * an inline .html/.svg would be a live script page on our storage origin.
 */
import { NextResponse } from "next/server";
import { supabase } from "../../../../../utils/supabase";
import { enforceRateLimit } from "../../../../../utils/rate-limit";
import { clientIp } from "../../../portal/_shared";
import { SHARED_FOLDER_BUCKET, isViewable } from "../../../../../utils/shared-folder";
import { isWithinShare, LINK_INVALID } from "../../../../../utils/shared-folder-links";
import { loadShareItem, resolveShareToken, touchShareLink } from "../../../../../utils/shared-folder-links-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Long enough for a slow mobile download to start; short enough that a copied URL dies quickly. */
const SIGNED_TTL = 60 * 5;

const NO_STORE = { "cache-control": "private, no-store" };

function notFound(error = LINK_INVALID) {
  return new NextResponse(error, { status: 404, headers: { ...NO_STORE, "content-type": "text/plain; charset=utf-8" } });
}

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const limited = enforceRateLimit(req, { windowMs: 60_000, max: 60, keyFn: () => clientIp(req) });
  if (limited) return limited;

  const { token } = await params;
  const share = await resolveShareToken(token);
  if (!share.ok) return notFound(share.error);

  const url = new URL(req.url);
  const itemId = url.searchParams.get("item") || share.root.id;
  const inline = url.searchParams.get("inline") === "1";

  try {
    const item = itemId === share.root.id ? share.root : await loadShareItem(itemId);
    if (
      !item ||
      item.kind !== "file" ||
      !item.storage_path ||
      item.status !== "ready" ||
      !isWithinShare(share.root.id, item, share.foldersById)
    ) {
      return notFound();
    }
    if (inline && !isViewable(item)) {
      return notFound("That file type can't be previewed — download it instead.");
    }

    const { data, error } = await supabase.storage
      .from(SHARED_FOLDER_BUCKET)
      .createSignedUrl(item.storage_path, SIGNED_TTL, inline ? undefined : { download: item.name });
    if (error || !data?.signedUrl) {
      console.error("[files] sign failed —", error?.message ?? "unknown");
      return new NextResponse("Could not prepare the file. Please try again.", { status: 500, headers: NO_STORE });
    }

    await touchShareLink(share.linkId, "download");
    return NextResponse.redirect(data.signedUrl, { status: 302, headers: NO_STORE });
  } catch (e) {
    console.error("[files] download failed —", e instanceof Error ? e.message : e);
    return new NextResponse("Something went wrong. Please try again.", { status: 500, headers: NO_STORE });
  }
}
