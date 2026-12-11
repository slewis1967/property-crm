"use client";

/**
 * Emails from Elvis — every email the system sent this lead on its own, and
 * what each one said. Click a row to read it.
 *
 * Sits under Email activity (which says whether mail arrived and was opened,
 * from Brevo) and borrows its delivery status where the two line up. See
 * utils/elvis-emails.ts for where the copies come from.
 */
import { useState } from "react";
import type { EmailMessage } from "../../../utils/email-events";
import { statusLabel } from "../../../utils/email-events";
import type { ElvisEmail } from "../../../utils/elvis-emails";
import { agentLabel, deliveryFor, previewDocument } from "../../../utils/elvis-emails";

type Body = { html: string; fromName: string | null; fromEmail: string | null; to: string };

function when(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-AU", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
    timeZone: "Australia/Brisbane",
  });
}

export default function OpportunityElvisEmails({
  opportunityId,
  emails,
  activity,
}: {
  opportunityId: string;
  emails: ElvisEmail[];
  activity: EmailMessage[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [bodies, setBodies] = useState<Record<string, Body | { error: string }>>({});

  async function toggle(id: string) {
    if (open === id) return setOpen(null);
    setOpen(id);
    if (bodies[id]) return;
    try {
      const res = await fetch(
        `/api/opportunities/${encodeURIComponent(opportunityId)}/elvis-emails/${encodeURIComponent(id)}`,
      );
      const json = await res.json();
      setBodies((b) => ({ ...b, [id]: json.ok ? json.email : { error: json.error || "Couldn't load this email" } }));
    } catch {
      setBodies((b) => ({ ...b, [id]: { error: "Couldn't load this email" } }));
    }
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold text-gray-700">Emails from Elvis</h2>
        <span className="text-xs text-gray-400">{emails.length} sent</span>
      </div>

      {emails.length === 0 ? (
        <p className="text-sm text-gray-400">Elvis hasn&apos;t emailed this lead.</p>
      ) : (
        <div className="space-y-2">
          {emails.map((e) => {
            const delivery = deliveryFor(e, activity);
            const body = bodies[e.id];
            const isOpen = open === e.id;
            return (
              <div key={e.id} className="rounded-xl border border-gray-200 bg-gray-50">
                <button
                  type="button"
                  onClick={() => toggle(e.id)}
                  aria-expanded={isOpen}
                  className="flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-gray-800">{e.subject}</p>
                    <p className="text-xs text-gray-500">
                      {[when(e.sentAt), agentLabel(e.agent), e.fromEmail && `from ${e.fromEmail}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <span className="flex flex-shrink-0 items-center gap-2">
                    {delivery && (
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">
                        {statusLabel(delivery)}
                      </span>
                    )}
                    <span className="text-xs text-gray-400">{isOpen ? "Hide" : "Read"}</span>
                  </span>
                </button>

                {isOpen && (
                  <div className="border-t border-gray-200 px-4 py-3">
                    {!body ? (
                      <p className="text-xs text-gray-400">Loading…</p>
                    ) : "error" in body ? (
                      <p className="text-xs text-red-700">{body.error}</p>
                    ) : (
                      <>
                        <p className="mb-2 text-xs text-gray-500">
                          To {body.to}
                          {body.fromName ? ` · from ${body.fromName}` : ""}
                        </p>
                        {/* Sandboxed: no scripts, no same-origin access; links open in a new tab. */}
                        <iframe
                          title={`Email: ${e.subject}`}
                          sandbox="allow-popups allow-popups-to-escape-sandbox"
                          srcDoc={previewDocument(body.html)}
                          className="h-[480px] w-full rounded-lg border border-gray-200 bg-white"
                        />
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
