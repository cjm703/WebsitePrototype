export const MIN_PROFILE_PASSWORD = 15;
export const MAX_PROFILE_PASSWORD = 128;

export type SignInProfile = { id: string; name: string };

export function profilePassword(value: unknown): string | null {
  if (typeof value !== "string" || value.length > MAX_PROFILE_PASSWORD * 2) return null;
  const password = value.normalize("NFC");
  const length = Array.from(password).length;
  return length >= MIN_PROFILE_PASSWORD && length <= MAX_PROFILE_PASSWORD && password.trim() ? password : null;
}
