const encoder = new TextEncoder();
const decoder = new TextDecoder();
const ticketLifetimeMs = 10 * 60 * 1000;
const signingContext = "lean-archive:scan-resume:v1\0";

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decode(encoded: string) {
  return Uint8Array.from(atob(encoded.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
}

function signingKey(secret: string) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function issueScanTicket(secret: string, owner: string, session: string) {
  const payload = encode(encoder.encode(JSON.stringify({
    owner,
    session,
    expiresAt: Date.now() + ticketLifetimeMs,
  })));
  const signature = await crypto.subtle.sign("HMAC", await signingKey(secret), encoder.encode(signingContext + payload));
  return payload + "." + encode(new Uint8Array(signature));
}

export async function readScanTicket(secret: string, owner: string, ticket: unknown) {
  if (typeof ticket !== "string" || !/^[A-Za-z0-9_-]{1,2048}\.[A-Za-z0-9_-]{43}$/.test(ticket)) return null;
  const [payload, encodedSignature] = ticket.split(".");
  const signature = decode(encodedSignature);
  if (encode(signature) !== encodedSignature) return null;
  const valid = await crypto.subtle.verify("HMAC", await signingKey(secret), signature, encoder.encode(signingContext + payload));
  if (!valid) return null;
  const { owner: subject, session, expiresAt } = JSON.parse(decoder.decode(decode(payload)));
  if (
    owner !== subject || typeof session !== "string" || !session ||
    !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()
  ) return null;
  return session;
}
