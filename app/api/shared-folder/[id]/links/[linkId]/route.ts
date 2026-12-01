/**
 * DELETE /api/shared-folder/{id}/links/{linkId} — revoke a share link (AUTHED).
 *
 * Revoke, not delete: the row stays so staff can still see who had access and
 * how often they used it. The link stops working immediately.
 */
import { NextResponse } from "next/server";
import { supabase } from "../../../../../../utils/supabase";
import { requireAuth } from "../../../../../../utils/cf-access";
import { log } from "../../../../../../utils/logger";
import { SHARED_FOLDER_LINKS_TABLE } from "../../../../../../utils/shared-folder-links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string; linkId: string }> }) {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const { id, linkId } = await params;

  const { data, error } = await supabase
    .from(SHARED_FOLDER_LINKS_TABLE)
    .update({ revoked_at: new Date().toISOString(), revoked_by: auth })
    .eq("id", linkId)
    .eq("item_id", id)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();
  if (error) {
    log.error("shared_folder.link_revoke_failed", { message: error.message });
    return NextResponse.json({ ok: false, error: "Could not revoke that link" }, { status: 500 });
  }
  if (!data) return NextResponse.json({ ok: false, error: "Link not found or already revoked." }, { status: 404 });
  log.info("shared_folder.link_revoked", { link_id: linkId });
  return NextResponse.json({ ok: true });
}
