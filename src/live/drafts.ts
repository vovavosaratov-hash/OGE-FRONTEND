// The key and encrypted drafts share the lifetime of this browser tab.
export type Pending = { raw: string; revision: number; key: string };
export type Notebook = {
  pending: Record<string, Pending>;
  notes: Record<string, string>;
  flags: Record<string, boolean>;
  index: number;
};
export const emptyBook = (): Notebook => ({
  pending: {},
  notes: {},
  flags: {},
  index: 0,
});
let cryptoKey: Promise<CryptoKey> | null = null;
function getKey() {
  if (!cryptoKey) {
    const saved = sessionStorage.getItem("oge.live.tabKey");
    const bytes = saved
      ? Uint8Array.from(atob(saved), (c) => c.charCodeAt(0))
      : crypto.getRandomValues(new Uint8Array(32));
    if (!saved)
      sessionStorage.setItem(
        "oge.live.tabKey",
        btoa(String.fromCharCode(...bytes)),
      );
    cryptoKey = crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
  }
  return cryptoKey;
}
const encode = (v: Uint8Array) =>
  Array.from(v, (n) => String.fromCharCode(n)).join("");
export async function storeBook(id: string, book: Notebook) {
  const bytes = new TextEncoder().encode(JSON.stringify(book));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await getKey(),
    bytes,
  );
  sessionStorage.setItem(
    "oge.live.book." + id,
    btoa(encode(iv)) + "." + btoa(encode(new Uint8Array(ciphertext))),
  );
}
export async function readBook(id: string): Promise<Notebook> {
  const saved = sessionStorage.getItem("oge.live.book." + id);
  if (!saved) return emptyBook();
  const [iv, data] = saved
    .split(".")
    .map((v) => Uint8Array.from(atob(v), (c) => c.charCodeAt(0)));
  return JSON.parse(
    new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        await getKey(),
        data,
      ),
    ),
  );
}
