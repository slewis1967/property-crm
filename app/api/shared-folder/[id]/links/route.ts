/**
 * Staff side of Shared Folder share links (AUTHED — behind Cloudflare Access).
 *
 *   GET  /api/shared-folder/{id}/links   — every link ever made for this item
 *   POST /api/shared-folder/{id}/links   — mint a link for an external party
 *     Body: { recipient_name?, recipient_email?, message?, ttl_days?, send_email? }
 *     Returns the one-time raw link. Only its SHA-256 is stored, so the link
 *     cannot be shown again later — staff copy it now or mint another.
 *
 * DELIBERATELY not under /api/files/*, which is CF-Access-bypassed for the
 * recipient. Keeping staff routes here preserves their auth requirement.
 */
import { NextResponse } from "next/server";
import { supabase } from "../../../../../utils/supabase";
import { requireAuth } from "../../../../../utils/cf-access";
import { enforceRateLimit } from "../../../../../utils/rate-limit";
import { log, errInfo } from "../../../../../utils/logger";
import { newToken } from "../../../../../utils/sign-token";
import { sendBrevoEmail } from "../../../../../utils/brevo";
import { resolveIdentity } from "../../../../../utils/mailIdentities";
import { findHost } from "../../../../../utils/scheduling-hosts";
import { isValidEmail, publicOrigin } from "../../../../../utils/document-requests-db";
import {
  SHARED_FOLDER_TABLE,
  TREE_COLUMNS,
  MIGRATION_HINT,
  sharedFolderTableMissing,
  hasTrashedAncestor,
  indexById,
  type TreeNode,
} from "../../../../../utils/shared-folder";
import {
  SHARED_FOLDER_LINKS_TABLE,
  LINK_COLUMNS,
  LINKS_MIGRATION_HINT,
  MESSAGE_MAX,
  parseTtlDays,
  type ShareLinkRow,
} from "../../../../../utils/shared-folder-links";
import { shareLinkHtml, shareLinkSubject } from "../../../../../utils/shared-folder-link-email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

function missingHint(e: unknown): string | null {
  const msg = ((e as { message?: string } | null)?.message ?? "").toLowerCase();
  if (msg.includes("shared_folder_links")) return LINKS_MIGRATION_HINT;
  if (sharedFolderTableMissing(e)) return MIGRATION_HINT;
  return null;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;

  const { data, error } = await supabase
    .from(SHARED_FOLDER_LINKS_TABLE)
    .select(LINK_COLUMNS)
    .eq("item_id", id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    const hint = missingHint(error);
    if (hint) return NextResponse.json({ ok: true, links: [], migration_hint: hint });
    log.error("shared_folder.links_list_failed", { message: error.message });
    return NextResponse.json({ ok: false, error: "Could not load the share links" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, links: (data ?? []) as unknown as ShareLinkRow[] });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const limited = enforceRateLimit(req, { windowMs: 60_000, max: 20 });
  if (limited) return limited;
  const { id } = await params;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const recipientName = text(body.recipient_name, 120);
  const recipientEmail = text(body.recipient_email, 200);
  if (recipientEmail && !isValidEmail(recipientEmail)) {
    return NextResponse.json({ ok: false, error: "That email address doesn't look right." }, { status: 400 });
  }
  const sendEmail = body.send_email === true;
  if (sendEmail && !recipientEmail) {
    return NextResponse.json({ ok: false, error: "Add their email address to send the link." }, { status: 400 });
  }
  const message = text(body.message, MESSAGE_MAX);
  const ttlDays = parseTtlDays(body.ttl_days);

  try {
    const { data: item, error: itemErr } = await supabase
      .from(SHARED_FOLDER_TABLE)
      .select("id,parent_id,kind,name,status,deleted_at")
      .eq("id", id)
      .maybeSingle();
    if (itemErr) throw itemErr;
    if (!item || item.deleted_at || item.status !== "ready") {
      return NextResponse.json({ ok: false, error: "That item no longer exists." }, { status: 404 });
    }

    // An item inside a trashed folder is invisible to staff, so it must not be
    // shareable either — the link would be dead on arrival anyway.
    const { data: folders, error: fErr } = await supabase
      .from(SHARED_FOLDER_TABLE)
      .select(TREE_COLUMNS)
      .eq("kind", "folder")
      .limit(10000);
    if (fErr) throw fErr;
    if (hasTrashedAncestor(item as TreeNode, indexById((folders ?? []) as TreeNode[]))) {
      return NextResponse.json({ ok: false, error: "That item is in the Trash." }, { status: 404 });
    }

    const token = newToken();
    const expiresAt = new Date(Date.now() + ttlDays * 86_400_000).toISOString();
    const { data: created, error: insErr } = await supabase
      .from(SHARED_FOLDER_LINKS_TABLE)
      .insert({
        item_id: id,
        token_hash: token.hash,
        recipient_name: recipientName,
        recipient_email: recipientEmail,
        message,
        expires_at: expiresAt,
        created_by: auth,
      })
      .select(LINK_COLUMNS)
      .single();
    if (insErr || !created) throw insErr ?? new Error("insert returned nothing");

    // The raw token appears ONLY here — never stored, never logged.
    const link = `${publicOrigin(req)}/files/${token.raw}`;

    let emailed = false;
    let emailError: string | null = null;
    if (sendEmail && recipientEmail) {
      const identity = resolveIdentity("nextkey");
      const senderName = findHost(auth)?.displayName ?? null;
      const kind = item.kind as "file" | "folder";
      const res = await sendBrevoEmail({
        to: [{ email: recipientEmail, name: recipientName ?? undefined }],
        subject: shareLinkSubject({ itemName: item.name as string, kind, senderName }),
        html: shareLinkHtml({
          recipientName,
          itemName: item.name as string,
          kind,
          link,
          message,
          senderName,
          expiresAt,
        }),
        fromEmail: identity.fromEmail,
        fromName: identity.fromName,
        // Replies go to the person who shared it.
        replyTo: /@/.test(auth) ? auth : undefined,
        tags: ["nextkey", "shared-folder-link"],
        // Delivering documents someone asked for is transactional, not
        // marketing — an unsubscribe must not block it.
        commercial: false,
      });
      emailed = res.ok;
      if (!res.ok) emailError = res.error;
      if (emailed) {
        await supabase
          .from(SHARED_FOLDER_LINKS_TABLE)
          .update({ emailed_at: new Date().toISOString() })
          .eq("id", (created as unknown as ShareLinkRow).id);
      }
    }

    log.info("shared_folder.link_created", { item_id: id, ttl_days: ttlDays, emailed });
    return NextResponse.json({ ok: true, link, emailed, email_error: emailError, row: created });
  } catch (e) {
    const hint = missingHint(e);
    if (hint) return NextResponse.json({ ok: false, error: hint }, { status: 503 });
    log.error("shared_folder.link_create_failed", { ...errInfo(e) });
    return NextResponse.json({ ok: false, error: "Could not create the share link" }, { status: 500 });
  }
}
