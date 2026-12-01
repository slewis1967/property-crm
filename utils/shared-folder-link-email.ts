/**
 * The email that carries a Shared Folder share link to an external recipient.
 * NextKey-branded, same shell as the property-shortlist invite.
 */
import { NEXTKEY_BRANDING } from "./partner";
import { escapeHtml } from "./property-shortlist-email";

const NAVY = NEXTKEY_BRANDING.primaryColor;
const AMBER = NEXTKEY_BRANDING.accentColor;

export function shareLinkSubject(opts: { itemName: string; kind: "file" | "folder"; senderName: string | null }): string {
  const who = opts.senderName ?? "NextKey";
  return opts.kind === "folder"
    ? `${who} shared a folder with you: ${opts.itemName}`
    : `${who} shared a file with you: ${opts.itemName}`;
}

export function shareLinkHtml(opts: {
  recipientName: string | null;
  itemName: string;
  kind: "file" | "folder";
  link: string;
  message: string | null;
  senderName: string | null;
  expiresAt: string;
}): string {
  const first = opts.recipientName?.trim().split(/\s+/)[0];
  const greeting = first ? `Hi ${escapeHtml(first)},` : "Hello,";
  const what = opts.kind === "folder" ? "a folder" : "a file";
  const sender = opts.senderName ? escapeHtml(opts.senderName) : "The NextKey team";
  const note = opts.message
    ? `<div style="margin:0 0 18px;padding:12px 14px;background:#f7f7fb;border-left:3px solid ${AMBER};white-space:pre-wrap">${escapeHtml(opts.message)}</div>`
    : "";
  const expires = new Date(opts.expiresAt).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Australia/Brisbane",
  });
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:560px;margin:0 auto">
    <div style="background:${NAVY};padding:16px 22px;border-radius:8px 8px 0 0;border-bottom:4px solid ${AMBER}">
      <div style="font-size:18px;font-weight:bold;color:#fff">Next<span style="color:${AMBER}">Key</span> <span style="font-weight:normal;font-size:13px;color:#cfd2e6">Property Strategists</span></div>
    </div>
    <div style="border:1px solid #e5e7eb;border-top:none;padding:22px;border-radius:0 0 8px 8px">
      <p style="margin:0 0 16px">${greeting}</p>
      <p style="margin:0 0 16px">${sender} has shared ${what} with you: <strong>${escapeHtml(opts.itemName)}</strong></p>
      ${note}
      <p style="margin:0 0 24px">
        <a href="${escapeHtml(opts.link)}" style="display:inline-block;background:${AMBER};color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold">
          ${opts.kind === "folder" ? "Open the folder" : "Open the file"}
        </a>
      </p>
      <p style="margin:0 0 8px;font-size:13px;color:#555">Or paste this link into your browser:</p>
      <p style="margin:0 0 16px;font-size:13px;color:#555;word-break:break-all">${escapeHtml(opts.link)}</p>
      <p style="margin:0 0 16px;font-size:13px;color:#555">The link works until ${escapeHtml(expires)}. Please don't forward it — anyone with the link can open it.</p>
      <p style="margin:0;font-size:13px;color:#555">${sender}<br/>NextKey Property Strategists</p>
    </div>
  </div>`;
}
