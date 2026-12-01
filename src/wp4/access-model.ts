export const MIN_PROFILE_PASSWORD = 15;
export const MAX_PROFILE_PASSWORD = 128;

export function loginName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_.-]{2,47}$/.test(name) && name !== "dm" ? name : null;
}

export function profilePassword(value: unknown): string | null {
  if (typeof value !== "string" || value.length > MAX_PROFILE_PASSWORD * 2) return null;
  const password = value.normalize("NFC");
  const length = Array.from(password).length;
  return length >= MIN_PROFILE_PASSWORD && length <= MAX_PROFILE_PASSWORD && password.trim() ? password : null;
}
