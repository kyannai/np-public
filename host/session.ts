// Older releases stored a remembered report key under this name.
const rememberedKey = "np_site_key";
const wrappedKey = "np_wrapped_report_key";
const sessionCookie = "__Host-np_report_session";
const algorithm = { name: "AES-GCM", length: 256 };

function encode(bytes: ArrayBuffer | Uint8Array): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}

function readCookie(): string | undefined {
  return document.cookie.split("; ").find(pair => pair.startsWith(sessionCookie + "="))?.slice(sessionCookie.length + 1);
}

function writeCookie(value: string, expire = false) {
  document.cookie = sessionCookie + "=" + value + "; Path=/; Secure; SameSite=Lax" + (expire ? "; Max-Age=0" : "");
}

function importReportKey(encoded: string) {
  return crypto.subtle.importKey("raw", decode(encoded), algorithm, false, ["decrypt"]);
}

export function clearSession() {
  try { localStorage.removeItem(rememberedKey); localStorage.removeItem(wrappedKey); } catch { /* storage may be disabled */ }
  try { sessionStorage.removeItem(rememberedKey); } catch { /* storage may be disabled */ }
  try { writeCookie("", true); } catch { /* cookies may be disabled */ }
}

// Report HTML replaces the shell document, so attach these after rendering.
export function watchSession() {
  window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
  });
  window.addEventListener("storage", async event => {
    if ((event.key === rememberedKey || event.key === wrappedKey) && event.newValue === null) {
      try { sessionStorage.removeItem(rememberedKey); } catch { /* optional legacy storage */ }
      if (!(await loadSession())) location.reload();
    }
  });
}

export async function saveSession(key: CryptoKey, remember: boolean) {
  const raw = await crypto.subtle.exportKey("raw", key);
  try {
    if (remember) {
      localStorage.setItem(rememberedKey, encode(raw));
      localStorage.removeItem(wrappedKey);
      writeCookie("", true);
    } else {
      localStorage.removeItem(rememberedKey);
      // All tabs share the session cookie. Only a random wrapping secret goes
      // to the server. The encrypted report key stays in this browser's storage.
      const secret = readCookie() || encode(crypto.getRandomValues(new Uint8Array(32)));
      writeCookie(secret);
      if (readCookie() !== secret) throw new Error("Session cookies unavailable");
      const wrappingKey = await crypto.subtle.importKey("raw", decode(secret), algorithm, false, ["encrypt"]);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, wrappingKey, raw);
      localStorage.setItem(wrappedKey, encode(iv) + "." + encode(encrypted));
    }
  } catch {
    // Restricted browsers may allow only per-tab storage.
    try { sessionStorage.setItem(rememberedKey, encode(raw)); } catch { /* this page can still open */ }
    return;
  }
  try { sessionStorage.removeItem(rememberedKey); } catch { /* optional legacy storage */ }
}

export async function loadSession(): Promise<CryptoKey | undefined> {
  try {
    const saved = localStorage.getItem(rememberedKey);
    if (saved) return await importReportKey(saved);
    const wrapped = localStorage.getItem(wrappedKey);
    const secret = readCookie();
    if (wrapped && secret) {
      const [iv, encrypted] = wrapped.split(".");
      const wrappingKey = await crypto.subtle.importKey("raw", decode(secret), algorithm, false, ["decrypt"]);
      const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(iv) }, wrappingKey, decode(encrypted));
      return await crypto.subtle.importKey("raw", raw, algorithm, false, ["decrypt"]);
    }
  } catch { /* a stale entry or disabled storage may still have a per-tab fallback */ }
  try {
    const saved = sessionStorage.getItem(rememberedKey);
    if (saved) {
      const key = await crypto.subtle.importKey("raw", decode(saved), algorithm, true, ["decrypt"]);
      await saveSession(key, false);
      return key;
    }
  } catch { /* no usable session */ }
}
