// Slows down password guessing on the sign-in form: after 5 failed attempts
// for one email, or 20 from one network address, within 15 minutes, further
// attempts are refused until the window passes. Kept in memory, which suits
// the single app container this is deployed as; a restart clears it.

const WINDOW_MS = 15 * 60 * 1000;
const LIMIT = { email: 5, ip: 20 };

type Bucket = { failures: number; resetAt: number };
const buckets = new Map<string, Bucket>();

function bucket(key: string, now: number): Bucket {
  let b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    b = { failures: 0, resetAt: now + WINDOW_MS };
    buckets.set(key, b);
  }
  return b;
}

function prune(now: number) {
  if (buckets.size < 5000) return;
  for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
}

/** The caller's address as the reverse proxy reports it (the first hop), or "unknown". */
export function clientAddress(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/** Minutes until sign-in is allowed again for this email or address, or 0 when it is allowed now. */
export function signInWait(email: string, address: string): number {
  const now = Date.now();
  const checks: [string, number][] = [
    [`email:${email}`, LIMIT.email],
    [`ip:${address}`, LIMIT.ip],
  ];
  let wait = 0;
  for (const [key, limit] of checks) {
    const b = buckets.get(key);
    if (b && b.resetAt > now && b.failures >= limit) wait = Math.max(wait, Math.ceil((b.resetAt - now) / 60_000));
  }
  return wait;
}

export function noteFailedSignIn(email: string, address: string) {
  const now = Date.now();
  prune(now);
  bucket(`email:${email}`, now).failures++;
  bucket(`ip:${address}`, now).failures++;
}

/** A successful sign-in clears that email's failures (not the address's). */
export function noteSignIn(email: string) {
  buckets.delete(`email:${email}`);
}
