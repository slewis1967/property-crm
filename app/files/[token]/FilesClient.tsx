"use client";

/**
 * The page an external recipient sees when they open a Shared Folder share
 * link. Read-only: browse (for a folder link), view, download. NextKey-branded,
 * no CRM chrome. Every byte comes through /api/files/<token>, which re-checks
 * the token and the shared subtree on each request.
 */
import { useEffect, useState } from "react";
import { fmtBytes, iconFor } from "../../../utils/shared-folder";
import { NEXTKEY_BRANDING } from "../../../utils/partner";

type PublicItem = {
  id: string;
  kind: "file" | "folder";
  name: string;
  size_bytes: number | null;
  mime_type: string | null;
  updated_at: string;
  viewable: boolean;
};

type ShareResponse = {
  ok: boolean;
  error?: string;
  expires_at?: string;
  message?: string | null;
  recipient_name?: string | null;
  root?: PublicItem;
  folder_id?: string | null;
  breadcrumbs?: Array<{ id: string; name: string }>;
  items?: PublicItem[];
};

const NAVY = NEXTKEY_BRANDING.primaryColor;
const AMBER = NEXTKEY_BRANDING.accentColor;

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

export default function FilesClient({ token }: { token: string }) {
  const [folder, setFolder] = useState<string | null>(null);
  const [data, setData] = useState<ShareResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const qs = folder ? `?folder=${encodeURIComponent(folder)}` : "";
    (async () => {
      try {
        const res = await fetch(`/api/files/${encodeURIComponent(token)}${qs}`, { cache: "no-store" });
        const json = (await res.json()) as ShareResponse;
        if (!cancelled) setData(json);
      } catch {
        if (!cancelled) setData({ ok: false, error: "Could not reach the server. Please try again." });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, folder]);

  const open = (id: string | null) => {
    setLoading(true);
    setFolder(id);
  };

  const fileHref = (item: PublicItem | undefined, inline: boolean) => {
    const params = new URLSearchParams();
    if (item) params.set("item", item.id);
    if (inline) params.set("inline", "1");
    return `/api/files/${encodeURIComponent(token)}/download?${params.toString()}`;
  };

  const root = data?.root;

  return (
    <div className="min-h-screen bg-gray-50">
      <header style={{ backgroundColor: NAVY, borderBottom: `4px solid ${AMBER}` }}>
        <div className="mx-auto max-w-4xl px-4 py-4 text-white">
          <span className="text-lg font-bold">
            Next<span style={{ color: AMBER }}>Key</span>
          </span>{" "}
          <span className="text-sm text-[#cfd2e6]">Property Strategists</span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8">
        {loading && !data ? (
          <div className="p-12 text-center text-gray-400">Loading…</div>
        ) : !data?.ok || !root ? (
          <div className="rounded-xl border border-gray-200 bg-white p-10 text-center shadow-sm">
            <div className="mb-2 text-3xl">🔒</div>
            <p className="text-gray-700">{data?.error ?? "This link isn't active any more."}</p>
          </div>
        ) : (
          <>
            <div className="mb-6">
              <p className="text-sm text-gray-500">Shared with you</p>
              <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
                <span>{iconFor(root)}</span>
                <span className="break-all">{root.name}</span>
              </h1>
              {data.expires_at && (
                <p className="mt-1 text-xs text-gray-500">Link available until {fmtDate(data.expires_at)}.</p>
              )}
            </div>

            {data.message && (
              <div
                className="mb-6 whitespace-pre-wrap rounded-lg bg-white px-4 py-3 text-sm text-gray-800 shadow-sm"
                style={{ borderLeft: `3px solid ${AMBER}` }}
              >
                {data.message}
              </div>
            )}

            {root.kind === "file" ? (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="text-sm text-gray-600">
                  {fmtBytes(root.size_bytes)} · updated {fmtDate(root.updated_at)}
                </div>
                <div className="flex gap-2">
                  {root.viewable && (
                    <a
                      href={fileHref(undefined, true)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold hover:bg-gray-50"
                    >
                      View
                    </a>
                  )}
                  <a
                    href={fileHref(undefined, false)}
                    className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
                    style={{ backgroundColor: AMBER }}
                  >
                    Download
                  </a>
                </div>
              </div>
            ) : (
              <>
                <nav className="mb-3 flex flex-wrap items-center gap-1 text-sm text-gray-600">
                  <button type="button" onClick={() => open(null)} className="hover:underline">
                    {root.name}
                  </button>
                  {(data.breadcrumbs ?? []).map((c, i, all) => (
                    <span key={c.id} className="flex items-center gap-1">
                      <span className="text-gray-400">/</span>
                      {i === all.length - 1 ? (
                        <span className="font-semibold text-gray-900">{c.name}</span>
                      ) : (
                        <button type="button" onClick={() => open(c.id)} className="hover:underline">
                          {c.name}
                        </button>
                      )}
                    </span>
                  ))}
                </nav>

                <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                  {loading ? (
                    <div className="p-12 text-center text-gray-400">Loading…</div>
                  ) : (data.items ?? []).length === 0 ? (
                    <div className="p-12 text-center text-gray-400">This folder is empty.</div>
                  ) : (
                    <ul>
                      {(data.items ?? []).map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 text-sm last:border-0"
                        >
                          {item.kind === "folder" ? (
                            <button
                              type="button"
                              onClick={() => open(item.id)}
                              className="flex items-center gap-2 font-medium hover:underline"
                            >
                              <span>{iconFor(item)}</span>
                              <span className="break-all text-left">{item.name}</span>
                            </button>
                          ) : (
                            <span className="flex items-center gap-2">
                              <span>{iconFor(item)}</span>
                              <span className="break-all">{item.name}</span>
                              <span className="text-gray-400">{fmtBytes(item.size_bytes)}</span>
                            </span>
                          )}
                          {item.kind === "file" && (
                            <span className="flex gap-3">
                              {item.viewable && (
                                <a
                                  href={fileHref(item, true)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold hover:underline"
                                  style={{ color: NAVY }}
                                >
                                  View
                                </a>
                              )}
                              <a href={fileHref(item, false)} className="text-gray-600 hover:underline">
                                Download
                              </a>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}

            <p className="mt-6 text-xs text-gray-400">
              This link is private to you. Please don&apos;t forward it — anyone with the link can open these files.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
