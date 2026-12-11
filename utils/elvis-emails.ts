/**
 * "Emails from Elvis" on the opportunity page: what the system itself sent this
 * lead (NEXUS triage outreach and property matches, sequences, the Springboard
 * autoresponse, CRM invites, signing requests and reminders), with the words.
 *
 * The Email activity panel beside it reads Brevo's delivery events, so it could
 * say an email was opened but not what it said. On 11 Dec 2026 a lead's two
 * automated emails had to be pulled back out of Brevo by hand to read them,
 * and both had his brief wrong. Every automated send now stores a copy in
 * email_log with sent_by = 'elvis' (utils/brevo.ts, and NEXUS crm_email_log.py).
 *
 * Pure helpers first (tested); the query is the last function in the file.
 */
import type { EmailMessage } from "./email-events";
import { ELVIS_SENT_BY } from "./email-log";

export type ElvisEmail = {
  id: string;
  subject: string;
  toEmail: string;
  fromName: string | null;
  fromEmail: string | null;
  sentAt: string | null;
  /** What sent it, from the second tag, e.g. "property-match". */
  agent: string | null;
};

/** Plain-English name for the sender tag. Unknown tags are shown as they are. */
const AGENT_LABELS: Record<string, string> = {
  "triage-outreach": "First reply to enquiry",
  "property-match": "Property matches",
  "client-matcher": "New property matches",
  "springboard-autoresponse": "Springboard auto-reply",
  sequence: "Follow-up sequence",
  "brevo-transactional": "Automated email",
  backfill: "Sent before this log existed",
  "crm-automated": "CRM automated email",
};

export function agentLabel(agent: string | null): string {
  if (!agent) return "Automated email";
  return AGENT_LABELS[agent] ?? agent.replace(/[-_]/g, " ");
}

export function agentFromTags(tags: unknown): string | null {
  if (!Array.isArray(tags)) return null;
  const rest = tags.filter((t): t is string => typeof t === "string" && t !== ELVIS_SENT_BY);
  return rest[0] ?? null;
}

/**
 * Brevo's delivery record for this email, if there is one: same subject, sent
 * within ten minutes. Brevo's event feed carries no id that email_log also has
 * for every row, so subject + time is the join. Ten minutes absorbs the gap
 * between Brevo accepting the email and the copy being written.
 */
export function deliveryFor(email: ElvisEmail, activity: EmailMessage[]): EmailMessage | null {
  if (!email.sentAt) return null;
  const t = new Date(email.sentAt).getTime();
  if (isNaN(t)) return null;
  let best: EmailMessage | null = null;
  let bestGap = 10 * 60 * 1000;
  for (const m of activity) {
    if (m.subject.trim() !== email.subject.trim() || !m.sentAt) continue;
    const gap = Math.abs(new Date(m.sentAt).getTime() - t);
    if (gap <= bestGap) {
      best = m;
      bestGap = gap;
    }
  }
  return best;
}

/**
 * May this email be shown on this opportunity? It must be linked to it, or
 * addressed to the lead. Stops the body route serving any Elvis email to
 * anyone who has, or guesses, an email id.
 */
export function belongsToOpportunity(
  row: { opportunity_id: string | null; to_email: string | null },
  opportunityId: string,
  leadEmail: string | null,
): boolean {
  if (row.opportunity_id && row.opportunity_id === opportunityId) return true;
  const a = (row.to_email ?? "").trim().toLowerCase();
  const b = (leadEmail ?? "").trim().toLowerCase();
  return !!a && a.includes("@") && a === b;
}

/** A body for the sandboxed preview: links open in a new tab, never in the frame. */
export function previewDocument(sanitizedHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"></head><body>${sanitizedHtml}</body></html>`;
}

// ── I/O ──────────────────────────────────────────────────────────────────────

type Row = {
  id: string;
  subject: string | null;
  to_email: string;
  from_name: string | null;
  from_email: string | null;
  sent_at: string | null;
  created_at: string | null;
  tags: unknown;
};

/**
 * Elvis's emails for this opportunity: rows linked to it, plus rows to the
 * lead's address (NEXUS links by lead id when it has one; CRM sends and the
 * backfill match by address). Bodies are not loaded here; the section fetches
 * one when it is opened. Returns [] on any failure: this decorates the page.
 */
export async function fetchElvisEmails(opportunityId: string, email: string | null): Promise<ElvisEmail[]> {
  try {
    const { supabase } = await import("./supabase");
    const filters = [`opportunity_id.eq.${opportunityId}`];
    const addr = (email ?? "").trim().toLowerCase();
    // PostgREST or() syntax: quote the value so a comma or bracket can't break it.
    if (addr.includes("@")) filters.push(`to_email.eq."${addr.replace(/"/g, "")}"`);
    const { data, error } = await supabase
      .from("email_log")
      .select("id,subject,to_email,from_name,from_email,sent_at,created_at,tags")
      .eq("sent_by", ELVIS_SENT_BY)
      .eq("direction", "outbound")
      .or(filters.join(","))
      .order("sent_at", { ascending: false, nullsFirst: false })
      .limit(100);
    if (error || !data) return [];
    return (data as Row[]).map((r) => ({
      id: r.id,
      subject: r.subject || "(no subject)",
      toEmail: r.to_email,
      fromName: r.from_name,
      fromEmail: r.from_email,
      sentAt: r.sent_at ?? r.created_at,
      agent: agentFromTags(r.tags),
    }));
  } catch {
    return [];
  }
}
