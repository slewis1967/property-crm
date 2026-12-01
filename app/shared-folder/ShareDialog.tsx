"use client";

/**
 * "Share" dialog for one Shared Folder item: mint a read-only link for someone
 * outside the organisation, optionally email it to them, and see / revoke the
 * links already made for this item.
 *
 * The raw link is only ever returned by the create call (the server keeps just
 * its hash), so it is shown once here with a Copy button.
 */
import { useCallback, useEffect, useState } from "react";
import { fmtDateTime } from "../../utils/archive-helpers";
import {
  DEFAULT_TTL_DAYS,
  MESSAGE_MAX,
  TTL_CHOICES,
  linkStatus,
  type ShareLinkRow,
} from "../../utils/shared-folder-links";
import type { SharedFolderItem } from "../../utils/shared-folder";

const BRAND = "#0F4C5C";

export default function ShareDialog({ item, onClose }: { item: SharedFolderItem; onClose: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [ttl, setTtl] = useState<number>(DEFAULT_TTL_DAYS);
  const [sendEmail, setSendEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ link: string; emailed: boolean; emailError: string | null } | null>(null);
  const [copied, setCopied] = useState(false);

  const [links, setLinks] = useState<ShareLinkRow[]>([]);
  const [hint, setHint] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/shared-folder/${item.id}/links`, { cache: "no-store" });
        const json = (await res.json()) as { ok: boolean; links?: ShareLinkRow[]; migration_hint?: string; error?: string };
        if (cancelled) return;
        if (json.ok) {
          setLinks(json.links ?? []);
          setHint(json.migration_hint ?? null);
        } else setError(json.error ?? "Could not load existing links");
      } catch {
        if (!cancelled) setError("Could not reach the server");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [item.id, reloadKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const create = useCallback(async () => {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const res = await fetch(`/api/shared-folder/${item.id}/links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipient_name: name,
          recipient_email: email,
          message,
          ttl_days: ttl,
          send_email: sendEmail && email.trim() !== "",
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        link?: string;
        emailed?: boolean;
        email_error?: string | null;
        error?: string;
      };
      if (!json.ok || !json.link) {
        setError(json.error ?? "Could not create the link");
        return;
      }
      setCreated({ link: json.link, emailed: !!json.emailed, emailError: json.email_error ?? null });
      setReloadKey((k) => k + 1);
    } catch {
      setError("Could not reach the server");
    } finally {
      setBusy(false);
    }
  }, [item.id, name, email, message, ttl, sendEmail]);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setError("Couldn't copy automatically — select the link and copy it by hand.");
    }
  };

  const revoke = async (linkId: string) => {
    const res = await fetch(`/api/shared-folder/${item.id}/links/${linkId}`, { method: "DELETE" });
    const json = (await res.json().catch(() => ({ ok: false }))) as { ok: boolean; error?: string };
    if (!json.ok) setError(json.error ?? "Could not revoke that link");
    setReloadKey((k) => k + 1);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-16"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl bg-white shadow-xl" role="dialog" aria-modal="true" aria-label={`Share ${item.name}`}>
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold">Share with someone outside NextKey</h2>
            <p className="mt-0.5 break-all text-sm text-gray-500">
              {item.kind === "folder" ? "📁" : "📎"} {item.name}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700" aria-label="Close">
            ✕
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          {hint && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">{hint}</div>
          )}
          {error && (
            <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>
          )}

          {created ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
                {created.emailed
                  ? `Link created and emailed to ${email.trim()}.`
                  : created.emailError
                    ? `Link created, but the email didn't send (${created.emailError}). Copy the link and send it yourself.`
                    : "Link created. Copy it and send it however you like."}
              </div>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={created.link}
                  onFocus={(e) => e.currentTarget.select()}
                  className="flex-1 rounded border border-gray-300 bg-gray-50 px-2 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void copy(created.link)}
                  className="rounded px-3 py-1.5 text-sm font-semibold text-white"
                  style={{ backgroundColor: BRAND }}
                >
                  {copied ? "Copied ✓" : "Copy"}
                </button>
              </div>
              <p className="text-xs text-gray-500">
                This is the only time the full link is shown. If it gets lost, revoke it below and make a new one.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCreated(null);
                  setCopied(false);
                  setName("");
                  setEmail("");
                  setMessage("");
                }}
                className="text-sm underline"
                style={{ color: BRAND }}
              >
                Share with someone else
              </button>
            </div>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="mb-1 block text-gray-600">Their name</span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={120}
                    className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-gray-600">Their email</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    maxLength={200}
                    className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
                  />
                </label>
              </div>
              <label className="block text-sm">
                <span className="mb-1 block text-gray-600">Message (optional, shown in the email and on the page)</span>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={MESSAGE_MAX}
                  rows={3}
                  className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
                />
              </label>
              <div className="flex flex-wrap items-center gap-4">
                <label className="text-sm">
                  <span className="mr-2 text-gray-600">Link expires after</span>
                  <select
                    value={ttl}
                    onChange={(e) => setTtl(Number(e.target.value))}
                    className="rounded border border-gray-300 px-2 py-1 text-sm"
                  >
                    {TTL_CHOICES.map((d) => (
                      <option key={d} value={d}>
                        {d === 1 ? "1 day" : `${d} days`}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={sendEmail}
                    onChange={(e) => setSendEmail(e.target.checked)}
                    disabled={email.trim() === ""}
                  />
                  <span className={email.trim() === "" ? "text-gray-400" : ""}>Email the link to them</span>
                </label>
              </div>
              <p className="text-xs text-gray-500">
                {item.kind === "folder"
                  ? "They can open and download everything in this folder and its subfolders, including files added later. They can't upload, change or delete anything."
                  : "They can view and download this file. They can't change or delete it."}{" "}
                Anyone holding the link can use it until it expires or you revoke it.
              </p>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={onClose} className="rounded px-3 py-1.5 text-sm text-gray-600">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                  style={{ backgroundColor: BRAND }}
                >
                  {busy ? "Creating…" : sendEmail && email.trim() ? "Create & email link" : "Create link"}
                </button>
              </div>
            </form>
          )}
        </div>

        {links.length > 0 && (
          <div className="border-t border-gray-200 px-5 py-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-700">Links for this item</h3>
            <ul className="space-y-2">
              {links.map((l) => {
                const status = linkStatus(l);
                return (
                  <li key={l.id} className="flex items-start justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <div className="truncate">
                        {l.recipient_name || l.recipient_email || "Unnamed link"}
                        {l.recipient_name && l.recipient_email && (
                          <span className="text-gray-400"> · {l.recipient_email}</span>
                        )}
                      </div>
                      <div className="text-xs text-gray-500">
                        {status === "active"
                          ? `Expires ${fmtDateTime(l.expires_at)}`
                          : status === "revoked"
                            ? `Revoked ${l.revoked_at ? fmtDateTime(l.revoked_at) : ""}`
                            : `Expired ${fmtDateTime(l.expires_at)}`}
                        {" · "}
                        {l.view_count} {l.view_count === 1 ? "open" : "opens"}, {l.download_count}{" "}
                        {l.download_count === 1 ? "download" : "downloads"}
                        {" · by "}
                        {l.created_by}
                      </div>
                    </div>
                    {status === "active" ? (
                      <button
                        type="button"
                        onClick={() => void revoke(l.id)}
                        className="shrink-0 text-sm text-red-600 hover:underline"
                      >
                        Revoke
                      </button>
                    ) : (
                      <span className="shrink-0 text-xs uppercase text-gray-400">{status}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
