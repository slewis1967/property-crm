"use client";

/**
 * GeoconReportPanel — War Room button that prepares the weekly report to
 * Geocon (Springboard Partnership Agreement cl 4.2(4)) and shows it ready to
 * copy into an email. Nothing is sent from here: staff paste it into their
 * mail client, check it and send it themselves.
 *
 * The preview is editable, and "Copy email" copies what is on screen
 * (formatted HTML plus a plain-text fallback), so last-minute edits travel.
 */

import { useRef, useState } from "react";

type Report = {
  ok: true;
  from: string;
  to: string;
  asAt: string;
  to_address: string;
  cc_address: string;
  subject: string;
  html: string;
  text: string;
  warnings: string[];
};

export default function GeoconReportPanel() {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [activity, setActivity] = useState("");
  const [requests, setRequests] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const prepare = async () => {
    setOpen(true);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/war-room/geocon-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: from || undefined, to: to || undefined, activity, requests }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || `Request failed (${res.status})`);
      setReport(data as Report);
      setFrom(data.from);
      setTo(data.to);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't prepare the report.");
    } finally {
      setBusy(false);
    }
  };

  const flash = (what: string) => {
    setCopied(what);
    setTimeout(() => setCopied((c) => (c === what ? null : c)), 2000);
  };

  const copyText = async (value: string, what: string) => {
    try {
      await navigator.clipboard.writeText(value);
      flash(what);
    } catch {
      setError("The browser blocked the clipboard. Select the text and copy it by hand.");
    }
  };

  const copyEmail = async () => {
    const el = bodyRef.current;
    if (!el) return;
    const html = el.innerHTML;
    const text = el.innerText;
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([html], { type: "text/html" }),
            "text/plain": new Blob([text], { type: "text/plain" }),
          }),
        ]);
      } else {
        // Older browsers: select the preview and use the legacy copy command.
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        document.execCommand("copy");
        sel?.removeAllRanges();
      }
      flash("email");
    } catch {
      setError("The browser blocked the clipboard. Click into the report, press Ctrl+A then Ctrl+C.");
    }
  };

  const btn = "px-3 py-1.5 rounded-md text-sm font-medium transition";
  const primary = `${btn} bg-[#0F4C5C] text-white hover:bg-[#0B3D4A] disabled:opacity-60`;
  const secondary = `${btn} border border-gray-300 text-gray-700 hover:bg-gray-50`;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Geocon report</h2>
          <p className="text-xs text-gray-500">
            Weekly report to Geocon (cl 4.2(4)) from the Geocon ACT pipeline and the Sales module. Prepared here, sent by you.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {open && (
            <button type="button" onClick={() => setOpen(false)} className={secondary}>
              Hide
            </button>
          )}
          <button type="button" onClick={prepare} disabled={busy} className={primary}>
            {busy ? "Preparing…" : report ? "Prepare again" : "Prepare Geocon report"}
          </button>
        </div>
      </div>

      {open && (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex gap-3">
              <label className="text-xs text-gray-600 flex-1">
                From
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-full border border-gray-300 rounded-md px-2 py-1 text-sm" />
              </label>
              <label className="text-xs text-gray-600 flex-1">
                To
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-full border border-gray-300 rounded-md px-2 py-1 text-sm" />
              </label>
            </div>
            <p className="text-xs text-gray-400 self-end">
              Blank dates = last full Saturday–Friday week. Change the dates or the notes, then press Prepare again.
            </p>
            <label className="text-xs text-gray-600">
              Activity in the period (optional, one per line)
              <textarea value={activity} onChange={(e) => setActivity(e.target.value)} rows={3} className="mt-1 w-full border border-gray-300 rounded-md px-2 py-1 text-sm" placeholder="e.g. 9 Dec: 2 in-person inspections at 218 Northbourne Avenue" />
            </label>
            <label className="text-xs text-gray-600">
              From Geocon, please (optional, one per line)
              <textarea value={requests} onChange={(e) => setRequests(e.target.value)} rows={3} className="mt-1 w-full border border-gray-300 rounded-md px-2 py-1 text-sm" placeholder="e.g. a current price list and availability for The Grande" />
            </label>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          {report && (
            <>
              {report.warnings.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <p className="font-semibold mb-1">Check before sending (not part of the email)</p>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {report.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="rounded-md border border-gray-200 divide-y divide-gray-100 text-sm">
                {[
                  ["To", report.to_address, "to"],
                  ["Cc", report.cc_address, "cc"],
                  ["Subject", report.subject, "subject"],
                ].map(([label, value, key]) => (
                  <div key={key} className="flex items-center gap-3 px-3 py-2">
                    <span className="w-16 text-xs text-gray-500">{label}</span>
                    <span className="flex-1 font-medium break-all">{value}</span>
                    <button type="button" onClick={() => copyText(value, key)} className="text-xs text-blue-600 hover:underline">
                      {copied === key ? "Copied" : "Copy"}
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={copyEmail} className={primary}>
                  {copied === "email" ? "Copied ✓" : "Copy email"}
                </button>
                <button type="button" onClick={() => copyText(bodyRef.current?.innerText ?? report.text, "plain")} className={secondary}>
                  {copied === "plain" ? "Copied ✓" : "Copy as plain text"}
                </button>
                <span className="text-xs text-gray-400">You can edit the report below before copying. Paste into a new email and send it yourself.</span>
              </div>

              <div
                key={report.subject + report.asAt + report.html.length}
                ref={bodyRef}
                contentEditable
                suppressContentEditableWarning
                className="rounded-md border border-gray-300 p-5 max-h-[640px] overflow-auto focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/30"
                dangerouslySetInnerHTML={{ __html: report.html }}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
