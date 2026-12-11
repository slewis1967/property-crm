/**
 * Strip private-link tokens out of an email before a copy is stored.
 *
 * Many automated emails carry a bearer link: whoever holds the URL can act as
 * the recipient (/sign/<token>, /portal/<token>, /shortlist/<token>,
 * /join/<token>, /files/<token>, introducer onboarding, Supabase signed
 * storage URLs ?token=…). The copy kept in email_log for "Emails from Elvis" is
 * readable by staff, and /api/emails lists email_log rows, so a stored token
 * would hand that access to anyone who can read the log. The recipient's
 * actual email is untouched; only the stored copy is redacted.
 *
 * Redaction goes by shape, not by a list of paths, so a new token route is
 * covered without anyone remembering to add it here:
 *   - a path segment that looks random (20+ chars, letters AND digits);
 *   - any query value that looks random, or whose name says it is secret.
 * Over-redacting an ordinary id in a stored copy costs nothing; missing a
 * token leaks access.
 */

export const REDACTED = "REDACTED";

const SECRET_PARAM = /^(token|access_token|refresh_token|t|k|key|sig|signature|code|auth|secret|hash|otp|jwt|apikey|api_key)$/i;
const URL_RE = /https?:\/\/[^\s"'<>()]+/gi;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mixed = (s: string) => /[A-Za-z]/.test(s) && /\d/.test(s);

/**
 * Does this look like a token rather than a word or slug? CRM tokens are 43
 * chars of base64url (randomBytes(32)) or `payload.signature`. A slug such as
 * "property-house-vic-cranbourne+east-12345" is short words between
 * separators, so the test is the longest unbroken run, not the total length.
 */
function looksRandom(s: string): boolean {
  let v = s;
  try {
    v = decodeURIComponent(s);
  } catch {
    /* keep raw */
  }
  if (UUID.test(v)) return true;
  const runs = v.split(/[-_.~+]/);
  if (runs.some((r) => r.length >= 12 && mixed(r))) return true;
  // A long base64url token can be cut into short runs by its own - and _.
  const separators = v.length - runs.join("").length;
  return v.length >= 32 && mixed(v) && separators <= v.length * 0.1;
}

export function redactUrl(raw: string): string {
  // Split off query and fragment by hand: URL() would re-encode the rest and
  // turn &amp; in HTML attributes into a different string.
  const hashAt = raw.indexOf("#");
  const beforeHash = hashAt >= 0 ? raw.slice(0, hashAt) : raw;
  const fragment = hashAt >= 0 ? raw.slice(hashAt) : "";
  const qAt = beforeHash.indexOf("?");
  const base = qAt >= 0 ? beforeHash.slice(0, qAt) : beforeHash;
  const query = qAt >= 0 ? beforeHash.slice(qAt + 1) : null;

  const m = base.match(/^(https?:\/\/[^/]+)(\/.*)?$/i);
  if (!m) return raw;
  const path = (m[2] ?? "")
    .split("/")
    .map((seg) => (looksRandom(seg) ? REDACTED : seg))
    .join("/");

  let q = "";
  if (query !== null) {
    q =
      "?" +
      query
        .split(/(&amp;|&)/)
        .map((part) => {
          if (part === "&" || part === "&amp;") return part;
          const eq = part.indexOf("=");
          if (eq < 0) return part;
          const name = part.slice(0, eq);
          const value = part.slice(eq + 1);
          return SECRET_PARAM.test(name) || looksRandom(value) ? `${name}=${REDACTED}` : part;
        })
        .join("");
  }

  const frag = fragment && looksRandom(fragment.slice(1)) ? `#${REDACTED}` : fragment;
  return m[1] + path + q + frag;
}

/** Redact every URL in an HTML or text body. */
export function redactBearerLinks(body: string): string {
  if (!body) return body;
  return body.replace(URL_RE, (u) => redactUrl(u));
}
