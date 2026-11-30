import { balance } from "../../../src/wp4/campaign-model.ts";
import { ACCESS_CODE_PATTERN, cloudCampaign, identifier, newAccessCode, parseCommand, parseSetting, record, SETTING,
  type ImportedSetting, type Settings, type Snapshot,
} from "../../../src/wp4/cloud-model.ts";
import type { Campaign } from "../../../src/wp4/model.ts";
import { AccessDenied, campaignView, runCampaignCommand, saveCampaignAs } from "./permissions.ts";

type StoredCampaign = { revision: number; campaign: Campaign };
export type WP4Store = {
  campaign(): Promise<StoredCampaign>;
  profileForSession(hash: string): Promise<string | null>;
  openSession(codeHash: string, tokenHash: string, newCodeHash?: string): Promise<string | null>;
  revokeSession(hash: string): Promise<void>;
  issueCode(profileId: string, hash: string): Promise<boolean>;
  commit(revision: number, campaign: Campaign, imported?: ImportedSetting[]): Promise<number | null>;
  settings(profileId: string): Promise<Settings>;
  getSetting(profileId: string, key: string): Promise<unknown>;
  putSetting(profileId: string, key: string, value: unknown): Promise<void>;
};

const liveOrigins = new Set(["https://wp4.voltengraad.com", "https://voltengraad.com"]);
const loopbackOrigin = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/;
const cookie = "wp4_session";
const maxAge = 14 * 24 * 60 * 60;
const maxRequestBytes = 8_000_000;
const invalidLogin = "That access code could not sign in to WP4.";
const conflict = "The campaign changed on another device. Load the latest version before saving this change.";
class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
const fail = (status: number, message: string): never => { throw new RequestError(status, message); };

const json = (data: unknown, status = 200, session?: string) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...(session ? { "Set-Cookie": session } : {}) },
});
const makeCookie = (value: string, secure: boolean) =>
  `${cookie}=${value}; Path=/wp4; Max-Age=${value ? maxAge : 0}; SameSite=Strict; HttpOnly${secure ? "; Secure" : ""}`;

async function hash(secret: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))), value =>
    value.toString(16).padStart(2, "0")).join("");
}

function sessionCode(request: Request) {
  const value = request.headers.get("cookie")?.split(";").map(part => part.trim()).find(part => part.startsWith(`${cookie}=`))?.slice(cookie.length + 1);
  return value && ACCESS_CODE_PATTERN.test(value) ? value : undefined;
}

async function requestBody(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) fail(415, "WP4 expects a JSON request.");
  if (Number(request.headers.get("content-length")) > maxRequestBytes) fail(413, "This save is too large for WP4.");
  const reader = request.body?.getReader();
  if (!reader) return fail(400, "This request is empty.");
  const decoder = new TextDecoder();
  const text: string[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxRequestBytes) { await reader.cancel(); return fail(413, "This save is too large for WP4."); }
      text.push(decoder.decode(value, { stream: true }));
    }
    text.push(decoder.decode());
  } finally { reader.releaseLock(); }
  try {
    const parsed: unknown = JSON.parse(text.join(""));
    if (record(parsed)) return parsed;
  } catch { /* Report a plain error without the request body. */ }
  return fail(400, "WP4 could not read this request.");
}

const snapshot = ({ campaign, revision }: StoredCampaign, profileId: string): Snapshot => ({
  revision, partyBalance: balance(campaign), campaign: campaignView(campaign, profileId),
});
const activeProfile = (campaign: Campaign, profileId: string) => profileId === "dm" || campaign.characters.some(row => row.id === profileId);

function validate<T>(parse: () => T): T {
  try { return parse(); }
  catch (error) {
    if (error instanceof AccessDenied) throw error;
    return fail(400, error instanceof Error ? error.message : "WP4 could not read this change.");
  }
}

function importedSettings(raw: unknown, campaign: Campaign): ImportedSetting[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 3000) return fail(400, "WP4 could not read the imported settings.");
  const profiles = new Set(["dm", ...campaign.characters.map(row => row.id), ...campaign.archivedCharacters.map(row => row.id)]);
  const seen = new Set<string>();
  return raw.map(row => {
    if (!record(row) || typeof row.profile_id !== "string" || !profiles.has(row.profile_id) || typeof row.setting !== "string" || row.value === null) {
      return fail(400, "WP4 could not read an imported profile setting.");
    }
    const key = JSON.stringify([row.profile_id, row.setting]);
    if (seen.has(key)) return fail(400, "The backup contains a duplicate profile setting.");
    seen.add(key);
    return { profile_id: row.profile_id, setting: row.setting, value: validate(() => parseSetting(row.setting as string, row.value, row.profile_id as string)) };
  });
}

export function createWP4Handler(store: WP4Store, logError: (error: unknown) => void = console.error) {
  return async function handle(request: Request): Promise<Response> {
    if (request.method !== "POST") return json({ error: "WP4 expects a POST request." }, 405);
    const origin = request.headers.get("origin") || "";
    const secure = liveOrigins.has(origin);
    if (!secure && !loopbackOrigin.test(origin)) return json({ error: "This origin cannot call WP4." }, 403);
    try {
      const body = await requestBody(request);
      if (body.action === "sign-in") {
        const code = typeof body.code === "string" ? body.code.trim() : "";
        const replacement = body.replacement;
        if (!ACCESS_CODE_PATTERN.test(code) || replacement !== undefined &&
          (typeof replacement !== "string" || !ACCESS_CODE_PATTERN.test(replacement) || replacement === code)) return fail(401, invalidLogin);
        const session = newAccessCode();
        const previousSession = sessionCode(request);
        const profileId = await store.openSession(await hash(code), await hash(session), typeof replacement === "string" ? await hash(replacement) : undefined);
        if (profileId === "") return json({ error: "Save your new DM access code to finish setup.", setup: true }, 428);
        if (!profileId) return fail(401, invalidLogin);
        // Return the cookie immediately after successful setup or sign-in.
        if (previousSession) {
          try { await store.revokeSession(await hash(previousSession)); }
          catch (error) { logError(error); }
        }
        return json({ profileId }, 200, makeCookie(session, secure));
      }

      const token = sessionCode(request);
      const sessionHash = token && await hash(token);
      if (body.action === "sign-out") {
        if (sessionHash) await store.revokeSession(sessionHash);
        return json({}, 200, makeCookie("", secure));
      }
      if (!sessionHash) return fail(401, "Sign in to open the campaign.");
      const profileId = await store.profileForSession(sessionHash);
      if (!profileId) return fail(401, "Sign in to open the campaign.");
      const stored = await store.campaign();
      if (!activeProfile(stored.campaign, profileId)) return fail(401, "This profile is unavailable.");
      if (body.action === "load") return json({ ...snapshot(stored, profileId), profileId, settings: await store.settings(profileId) });

      if (body.action === "issue-code") {
        if (profileId !== "dm") throw new AccessDenied("Use the DM profile to manage player access codes.");
        if (!identifier(body.profileId) || body.profileId === "dm") return fail(400, "Choose an active player profile.");
        const code = newAccessCode();
        if (!await store.issueCode(body.profileId, await hash(code))) return fail(404, "This player profile is unavailable.");
        return json({ code });
      }

      if (body.action === "get-setting" || body.action === "put-setting") {
        const setting = body.setting;
        const target = body.profileId === undefined ? profileId : body.profileId;
        if (typeof setting !== "string" || typeof target !== "string" || !activeProfile(stored.campaign, target) ||
          target !== profileId && (profileId !== "dm" || setting !== SETTING.appearance)) {
          throw new AccessDenied("This profile setting is unavailable.");
        }
        if (body.action === "get-setting") {
          validate(() => parseSetting(setting, null, target));
          return json({ value: await store.getSetting(target, setting) });
        }
        const value = validate(() => parseSetting(setting, body.value, target));
        await store.putSetting(target, setting, value);
        return json({ value });
      }

      if (body.action === "save" || body.action === "command") {
        if (body.importedSettings !== undefined && (body.action !== "save" || profileId !== "dm")) throw new AccessDenied("Use the DM profile to import a backup.");
        const command = body.action === "command" ? validate(() => parseCommand(body.command)) : null;
        // A response can be interrupted after a checkout has already committed.
        if (command && body.revision !== stored.revision) {
          const repeat = validate(() => runCampaignCommand(stored.campaign, profileId, command));
          if (repeat === stored.campaign) return json(snapshot(stored, profileId));
        }
        if (body.revision !== stored.revision) return fail(409, conflict);
        const campaign = command ? validate(() => runCampaignCommand(stored.campaign, profileId, command)) :
          validate(() => saveCampaignAs(stored.campaign, cloudCampaign(body.campaign), profileId));
        if (campaign === stored.campaign) return json(snapshot(stored, profileId));
        const imported = command?.kind === "checkout" ? [{ profile_id: profileId, setting: SETTING.cart, value: [] }] :
          importedSettings(body.importedSettings, campaign);
        const saved = validate(() => cloudCampaign(campaign));
        const revision = await store.commit(stored.revision, saved, imported);
        if (revision === null) return fail(409, conflict);
        return json(snapshot({ campaign: saved, revision }, profileId));
      }
      return fail(400, "This WP4 action is unavailable.");
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      if (error instanceof AccessDenied) return json({ error: error.message }, 403);
      logError(error);
      return json({ error: "WP4 could not reach Supabase. Try again shortly." }, 503);
    }
  };
}
