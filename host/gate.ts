declare global {
  interface Window {
    __pendingCases?: unknown;
    __applyCases?: () => void;
    __caseLoadError?: string;
  }
}
export {};

const form = document.querySelector<HTMLFormElement>("#unlock")!;
const password = form.querySelector<HTMLInputElement>("#password")!;
const remember = form.querySelector<HTMLInputElement>("#remember")!;
const button = form.querySelector("button")!;
const message = form.querySelector<HTMLElement>("#error")!;
const { salt, iterations, report, cases } = form.dataset;
const storageKey = "np_site_key";
const algorithm = { name: "AES-GCM", length: 256 };

async function readReport(file: string, key: CryptoKey): Promise<string> {
  const response = await fetch(file, { cache: "no-cache" });
  if (!response.ok) throw new Error("Report download failed");
  const bytes = new Uint8Array(await response.arrayBuffer());
  const compressed = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.subarray(0, 12) }, key, bytes.subarray(12)
  );
  const text = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(text).text();
}

async function openReport(key: CryptoKey, save: boolean) {
  const html = await readReport(report!, key);
  if (save) {
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key));
    try { localStorage.setItem(storageKey, btoa(String.fromCharCode(...raw))); } catch { /* storage is optional */ }
  }
  document.open();
  // Older encrypted reports contain an absolute home link to the original Pages host.
  document.write(html.replaceAll('href="https://kyannai.github.io/np-public/"', 'href="./index.html"'));
  document.close();
  if (cases) {
    try {
      window.__pendingCases = JSON.parse(await readReport(cases, key));
      window.__applyCases?.();
    } catch {
      window.__caseLoadError = "Case details could not be loaded. Reload to retry.";
    }
  }
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (button.disabled) return;
  button.disabled = true;
  message.textContent = "";
  try {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.value), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({
      name: "PBKDF2", hash: "SHA-256", iterations: Number(iterations),
      salt: Uint8Array.from(salt!.match(/../g)!, byte => parseInt(byte, 16)),
    }, base, algorithm, true, ["decrypt"]);
    await openReport(key, remember.checked);
  } catch (error) {
    message.textContent = error instanceof DOMException && error.name === "OperationError"
      ? "Incorrect password." : "Could not load this report. Please try again.";
  } finally { button.disabled = false; }
});

async function restore() {
  if (!window.crypto?.subtle || !window.DecompressionStream) {
    message.textContent = "Use a current browser over HTTPS to unlock these reports.";
    button.disabled = true;
    return;
  }
  let stored: string | null;
  try { stored = localStorage.getItem(storageKey); } catch { return; }
  if (!stored) return;
  button.disabled = true;
  try {
    const raw = Uint8Array.from(atob(stored), char => char.charCodeAt(0));
    await openReport(await crypto.subtle.importKey("raw", raw, algorithm, false, ["decrypt"]), false);
  } catch {
    try { localStorage.removeItem(storageKey); } catch { /* storage is optional */ }
  } finally { button.disabled = false; }
}
void restore();
