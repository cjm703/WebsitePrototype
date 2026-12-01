const iterations = 600_000;
const prefix = "pbkdf2-sha256";
const placeholder = `${prefix}$${iterations}$${"0".repeat(32)}$${"0".repeat(64)}`;
const encode = (value: Uint8Array) => Array.from(value, byte => byte.toString(16).padStart(2, "0")).join("");
const decode = (value: string) => Uint8Array.from(value.match(/.{2}/g) ?? [], byte => parseInt(byte, 16));

async function derive(password: string, salt: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}

export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${prefix}$${iterations}$${encode(salt)}$${encode(await derive(password, salt))}`;
}

export async function matchesPassword(password: string, digest: string | undefined) {
  const valid = typeof digest === "string" && /^pbkdf2-sha256\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$/.test(digest);
  const [, , salt, expected] = (valid ? digest! : placeholder).split("$");
  const value = await derive(password, decode(salt));
  const bytes = decode(expected);
  let difference = 0;
  for (let index = 0; index < bytes.length; index++) difference |= value[index] ^ bytes[index];
  return valid && difference === 0;
}
