"use client";

/**
 * AppShell — responsive chrome wrapper.
 *
 * Desktop (lg+): the existing left sidebar + main content side-by-side, no
 * change from the pre-mobile layout.
 *
 * Mobile (< lg ~1024px): the sidebar collapses entirely. A dark top bar
 * shows the brand + a hamburger; tapping the hamburger slides the sidebar
 * in as a left drawer with a tappable scrim to dismiss. The drawer closes
 * itself on every route change so tapping a nav link auto-collapses it.
 *
 * The mobile top bar also links to the phone view (/m), a separate set of
 * phone-sized screens; /m itself renders without this chrome.
 *
 * Server-rendered sidebar content (with the live unread + draft counts)
 * is passed in as the `sidebar` prop — AppShell stays presentational so
 * the data fetch can keep happening at the layout level.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isPartnerPortalPath } from "../../utils/partner";
import { isShortlistPortalPath } from "../../utils/shortlist-path";
import { isFilesPortalPath } from "../../utils/shared-folder-links";

export default function AppShell({
  sidebar,
  help,
  standalone = false,
  children,
}: {
  sidebar: React.ReactNode;
  /** The staff "How do I do this?" button; null on public routes. */
  help?: React.ReactNode;
  /**
   * Force the chromeless branch whatever the path — set by the layout on
   * book.springboardhomes.com.au, where the booking page is served at "/".
   */
  standalone?: boolean;
  children: React.ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();

  // Auto-close the drawer on navigation. Tapping a sidebar link routes to a
  // new page → pathname changes → drawer closes so the user doesn't have to
  // dismiss it manually.
  useEffect(() => {
    queueMicrotask(() => setDrawerOpen(false));
  }, [pathname]);

  // Lock body scroll while the drawer is open so the underlying page doesn't
  // scroll behind it on iOS.
  useEffect(() => {
    if (drawerOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => { document.body.style.overflow = prev; };
    }
  }, [drawerOpen]);

  // Public, standalone routes (the external e-signature page, the self-book
  // page, the client document portal, and the introducer portal) render with NO
  // app chrome — no sidebar, no mobile bar. Hooks above run unconditionally so
  // their order stays stable across this branch.
  //
  // For the introducer portal this is a boundary, not a cosmetic choice: an
  // introducer is an external party, and the CRM sidebar would advertise every
  // internal surface we have. Note the trailing slash — "/introducers" must not
  // match, for the same reason it must not match in proxy.ts.
  const isStandalone =
    standalone ||
    pathname === "/sign" || pathname?.startsWith("/sign/") ||
    pathname === "/book" || pathname?.startsWith("/book/") ||
    pathname === "/portal" || pathname?.startsWith("/portal/") ||
    pathname === "/introducer" || pathname?.startsWith("/introducer/") ||
    // Channel-partner portal — the same boundary as the introducer portal; see
    // isPartnerPortalPath for why "/partners" must not match.
    isPartnerPortalPath(pathname) ||
    // Client property shortlist — opened by a client, never a CRM user.
    isShortlistPortalPath(pathname) ||
    // Shared Folder share link — opened by an external recipient.
    isFilesPortalPath(pathname) ||
    // Phone view — staff-only (still behind Cloudflare Access), but it brings
    // its own header and bottom tab bar, so the sidebar chrome would double up.
    pathname === "/m" || pathname?.startsWith("/m/");
  if (isStandalone) {
    return (
      <div data-appshell-root className="h-screen overflow-y-auto bg-gray-50">
        {children}
      </div>
    );
  }

  return (
    <div data-appshell-root className="flex flex-col lg:flex-row h-screen overflow-hidden">
      {/* Mobile-only top bar */}
      <div data-appshell-chrome className="lg:hidden flex items-center justify-between px-3 py-2.5 bg-gray-900 text-white shadow flex-shrink-0">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="w-9 h-9 flex items-center justify-center rounded hover:bg-white/10 text-xl"
          aria-label="Open menu"
        >
          ☰
        </button>
        <div className="text-sm font-bold">NextKey CRM</div>
        {/* Only rendered below lg, so the desktop never sees it. */}
        <Link href="/m" className="px-2 py-1 rounded bg-white/15 text-xs font-medium">
          Phone view
        </Link>
      </div>

      {/* Desktop sidebar — always present on lg+ */}
      <aside data-appshell-chrome className="hidden lg:flex w-64 bg-gray-900 text-white flex-col flex-shrink-0">
        {sidebar}
      </aside>

      {/* Mobile drawer overlay */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <aside className="w-72 max-w-[85vw] bg-gray-900 text-white flex flex-col overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800">
              <span className="font-bold">NextKey CRM</span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded hover:bg-white/10 text-lg"
                aria-label="Close menu"
              >
                ×
              </button>
            </div>
            {sidebar}
          </aside>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="flex-1 bg-black/50"
            aria-label="Close menu"
          />
        </div>
      )}

      <main data-appshell-main className="flex-1 overflow-y-auto p-4 lg:p-8 min-w-0">
        {children}
      </main>

      {/* "How do I do this?" is passed in by the layout, which only builds it
          for signed-in staff routes (the proxy's trusted public-route signal).
          Importing it here instead would ship every staff guide in the bundle
          that public pages load. The standalone branch above never shows it. */}
      {help}
    </div>
  );
}
