// Lightweight browser fingerprint for terminal sign-in.
// Hashes user agent + screen + timezone with SHA-256.
export async function computeFingerprint(): Promise<string> {
  const parts = [
    navigator.userAgent || "",
    `${screen.width}x${screen.height}x${screen.colorDepth}`,
    Intl.DateTimeFormat().resolvedOptions().timeZone || "",
    navigator.language || "",
    String((navigator as unknown as { hardwareConcurrency?: number }).hardwareConcurrency || ""),
  ].join("|");

  const enc = new TextEncoder().encode(parts);
  const buf = await crypto.subtle.digest("SHA-256", enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
