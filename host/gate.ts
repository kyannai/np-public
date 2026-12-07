import { clearSession, loadSession, saveSession, watchSession } from "./session.js";

declare global {
  interface Window {
    __pendingCases?: unknown;
    __applyCases?: () => void;
    __caseLoadError?: string;
  }
}

const form = document.querySelector<HTMLFormElement>("#unlock")!;
const password = form.querySelector<HTMLInputElement>("#password")!;
const remember = form.querySelector<HTMLInputElement>("#remember")!;
const button = form.querySelector("button")!;
const message = form.querySelector<HTMLElement>("#error")!;
const { salt, iterations, report, cases } = form.dataset;
const opening = document.querySelector<HTMLElement>("#opening")!;
const status = document.querySelector<HTMLElement>("#opening-status")!;
const retry = document.querySelector<HTMLButtonElement>("#retry")!;
retry.addEventListener("click", () => location.reload());
const algorithm = { name: "AES-GCM", length: 256 };
const signOut = document.querySelector<HTMLButtonElement>("#lock")!;
signOut.addEventListener("click", () => {
  clearSession();
  location.replace("./");
});

function showDirectory(html: string): boolean {
  const source = new DOMParser().parseFromString(html, "text/html");
  const rows = document.createDocumentFragment();
  for (const link of source.querySelectorAll<HTMLAnchorElement>("a.card[href]")) {
    const href = link.getAttribute("href")!;
    if (!/^[a-z][a-z0-9_]*\.html$/.test(href)) continue;
    const row = document.createElement("a");
    row.className = "report";
    row.href = href;
    const title = document.createElement("strong");
    title.textContent = link.querySelector(".card-title")?.textContent || link.textContent;
    const description = document.createElement("small");
    description.textContent = link.querySelector(".card-desc")?.textContent || "";
    row.append(title, description);
    rows.append(row);
  }
  if (!rows.childElementCount) return false;
  document.querySelector("#reports")!.replaceChildren(rows);
  document.querySelector<HTMLElement>("#directory")!.hidden = false;
  password.value = "";
  form.hidden = true;
  opening.hidden = true;
  signOut.hidden = false;
  document.body.classList.add("signed-in");
  window.dispatchEvent(new Event("resize"));
  return true;
}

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

async function openReport(key: CryptoKey, rememberChoice?: boolean) {
  const html = await readReport(report!, key);
  if (rememberChoice !== undefined) await saveSession(key, rememberChoice);
  if (report === "index.enc" && showDirectory(html)) {
    watchSession();
    return;
  }
  document.open();
  // Older encrypted reports contain an absolute home link to the original Pages host.
  document.write(html.replaceAll('href="https://kyannai.github.io/np-public/"', 'href="./index.html"'));
  document.close();
  watchSession();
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

function promptForPassword() {
  opening.hidden = true;
  form.hidden = false;
}

async function sessionExpired(key: CryptoKey, error: unknown): Promise<boolean> {
  if (!(error instanceof DOMException && error.name === "OperationError")) return false;
  if (report === "index.enc") return true;
  // Verify against the directory before dropping credentials site-wide. A single
  // corrupt or unavailable publication should only affect that report.
  try { await readReport("index.enc", key); }
  catch (cause) { return cause instanceof DOMException && cause.name === "OperationError"; }
  return false;
}

async function restore() {
  if (!window.crypto?.subtle || !window.DecompressionStream) {
    status.textContent = "Use a current browser over HTTPS to unlock these reports.";
    return;
  }
  const key = await loadSession();
  if (!key) {
    promptForPassword();
    return;
  }
  try {
    await openReport(key);
  } catch (error) {
    if (await sessionExpired(key, error)) {
      clearSession();
      promptForPassword();
      return;
    }
    status.textContent = "Could not open this report. Please try again.";
    retry.hidden = false;
  }
}
void restore();
