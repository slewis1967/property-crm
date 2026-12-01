import type { Metadata } from "next";

/**
 * Metadata for the public Shared Folder share-link subtree (/files/<token>).
 *
 * The root layout's OpenGraph tags say "NextKey CRM"; a recipient pasting the
 * link into a chat would preview it as our internal CRM. Neutral NextKey tags
 * here, and noindex because the Cloudflare Access bypass makes these paths
 * publicly fetchable.
 */
export const metadata: Metadata = {
  title: "Shared with you — NextKey",
  applicationName: "NextKey",
  appleWebApp: { title: "NextKey" },
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  openGraph: {
    title: "Shared with you — NextKey",
    description: "Files shared with you by NextKey Property Strategists.",
    type: "website",
    locale: "en_AU",
    images: [],
  },
  twitter: {
    card: "summary",
    title: "Shared with you — NextKey",
    description: "Files shared with you by NextKey Property Strategists.",
    images: [],
  },
};

export default function FilesLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
