import { balance } from "../../../src/wp4/campaign-model.ts";
import { loginName, MIN_PROFILE_PASSWORD, MAX_PROFILE_PASSWORD, profilePassword } from "../../../src/wp4/access-model.ts";
import { arcadeProducts } from "../../../src/wp4/arcade-model.ts";
import { normalizeSoundSettings, profileDecoration } from "../../../src/wp4/customization-model.ts";
import { ACCESS_CODE_PATTERN, cloudCampaign, identifier, newAccessCode, parseCommand, parseSetting, record, SETTING,
  type ImportedSetting, type Settings, type Snapshot,
} from "../../../src/wp4/cloud-model.ts";
import type { Campaign } from "../../../src/wp4/model.ts";
import { AccessDenied, campaignView, runCampaignCommand, saveCampaignAs } from "./permissions.ts";
import { hashPassword, matchesPassword } from "./password.ts";

type StoredCampaign = { revision: number; campaign: Campaign };
export type WP4Store = {
  campaign(): Promise<StoredCampaign>;
  profileForSession(hash: string): Promise<string | null>;
  passwordCandidate(loginName: string): Promise<{ profileId: string; passwordHash: string } | { blocked: true } | null>;
  openPlayerSession(profileId: string, passwordHash: string, tokenHash: string): Promise<boolean>;
  playerLogin(profileId: string): Promise<string | null>;
  setPlayerLogin(profileId: string, loginName: string, passwordHash: string): Promise<string>;
  openDmSession(codeHash: string, tokenHash: string, browserHash: string, recoveryHash?: string): Promise<string | null>;
  openDmBrowserSession(browserHash: string, tokenHash: string): Promise<boolean>;
  rememberDmBrowser(sessionHash: string, browserHash: string): Promise<boolean>;
  forgetDmBrowser(browserHash: string): Promise<void>;
  revokeSession(hash: string): Promise<void>;
  commit(revision: number, campaign: Campaign, imported?: ImportedSetting[]): Promise<number | null>;
  settings(profileId: string): Promise<Settings>;
  getSetting(profileId: string, key: string): Promise<unknown>;
  putSetting(profileId: string, key: string, value: unknown): Promise<void>;
};

const liveOrigins = new Set(["https://wp4.voltengraad.com", "https://voltengraad.com"]);
const loopbackOrigin = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/;
const cookie = "wp4_session";
const dmBrowserCookie = "wp4_dm_browser";
const maxAge = 14 * 24 * 60 * 60;
const dmBrowserAge = 90 * 24 * 60 * 60;
const maxRequestBytes = 8_000_000;
const invalidLogin = "Could not sign in with that name and password.";
const conflict = "The campaign changed on another device. Load the latest version before saving this change.";
class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
const fail = (status: number, message: string): never => { throw new RequestError(status, message); };

function json(data: unknown, status = 200, ...cookies: string[]) {
  const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(JSON.stringify(data), { status, headers });
}
const makeCookie = (name: string, value: string, age: number, secure: boolean) =>
  `${name}=${value}; Path=/wp4; Max-Age=${value ? age : 0}; SameSite=Strict; HttpOnly${secure ? "; Secure" : ""}`;

async function hash(secret: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))), value =>
    value.toString(16).padStart(2, "0")).join("");
}

function readCookie(request: Request, name: string) {
  const value = request.headers.get("cookie")?.split(";").map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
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

function mayEquip(campaign: Campaign, profileId: string, key: string, value: unknown) {
  if (key !== SETTING.profile && key !== SETTING.sound) return true;
  const selected = key === SETTING.sound ? normalizeSoundSettings(value).selected : undefined;
  const mark = key === SETTING.profile ? profileDecoration(value).mark : undefined;
  return arcadeProducts.every(product => {
    const uses = product.type === "Sounds" ? selected?.[product.slot] === product.sound : product.type === "Marks" && mark === product.mark;
    return !uses || profileId === "dm" && campaign.arcade.owned.includes(product.id);
  });
}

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
      const token = readCookie(request, cookie);
      const browserToken = readCookie(request, dmBrowserCookie);
      const sessionCookie = (value: string) => makeCookie(cookie, value, maxAge, secure);
      const browserCookie = (value: string) => makeCookie(dmBrowserCookie, value, dmBrowserAge, secure);
      const completeSignIn = async (profileId: string, session: string, trustedBrowser?: string) => {
        if (token) {
          try { await store.revokeSession(await hash(token)); }
          catch (error) { logError(error); }
        }
        return json({ profileId }, 200, sessionCookie(session), ...(trustedBrowser ? [browserCookie(trustedBrowser)] : []));
      };
      if (body.action === "sign-in") {
        const name = loginName(body.loginName);
        const password = profilePassword(body.password);
        if (!name || !password) return fail(401, invalidLogin);
        const candidate = await store.passwordCandidate(name);
        if (candidate && "blocked" in candidate) return fail(429, "Too many sign-in attempts. Try again in a few minutes.");
        const matches = await matchesPassword(password, candidate?.passwordHash);
        if (!matches || !candidate) return fail(401, invalidLogin);
        const session = newAccessCode();
        if (!await store.openPlayerSession(candidate.profileId, candidate.passwordHash, await hash(session))) return fail(401, invalidLogin);
        return completeSignIn(candidate.profileId, session);
      }

      if (body.action === "dm-setup") {
        const code = typeof body.code === "string" ? body.code.trim() : "";
        const replacement = body.recoveryCode;
        const invalidSetup = "That setup or recovery code could not authorize this browser.";
        if (!ACCESS_CODE_PATTERN.test(code) || replacement !== undefined &&
          (typeof replacement !== "string" || !ACCESS_CODE_PATTERN.test(replacement) || replacement === code)) return fail(401, invalidSetup);
        const session = newAccessCode();
        const browser = newAccessCode();
        const profileId = await store.openDmSession(await hash(code), await hash(session), await hash(browser),
          typeof replacement === "string" ? await hash(replacement) : undefined);
        if (profileId === "") return json({ error: "Save your DM recovery code to finish setup.", setup: true }, 428);
        if (profileId !== "dm") return fail(401, invalidSetup);
        if (browserToken) {
          try { await store.forgetDmBrowser(await hash(browserToken)); }
          catch (error) { logError(error); }
        }
        return completeSignIn("dm", session, browser);
      }

      if (body.action === "dm-continue") {
        const session = newAccessCode();
        if (!browserToken || !await store.openDmBrowserSession(await hash(browserToken), await hash(session))) {
          return fail(401, "Set up DM access on this browser.");
        }
        return completeSignIn("dm", session);
      }

      if (body.action === "dm-forget-browser") {
        if (browserToken) await store.forgetDmBrowser(await hash(browserToken));
        return json({}, 200, browserCookie(""));
      }

      const sessionHash = token && await hash(token);
      if (body.action === "sign-out") {
        if (sessionHash) await store.revokeSession(sessionHash);
        return json({}, 200, sessionCookie(""));
      }
      if (!sessionHash) return fail(401, "Sign in to open the campaign.");
      const profileId = await store.profileForSession(sessionHash);
      if (!profileId) return fail(401, "Sign in to open the campaign.");
      const stored = await store.campaign();
      if (!activeProfile(stored.campaign, profileId)) return fail(401, "This profile is unavailable.");
      if (body.action === "load") return json({ ...snapshot(stored, profileId), profileId, settings: await store.settings(profileId) });

      if (body.action === "dm-remember-browser") {
        if (profileId !== "dm") throw new AccessDenied("Use the DM profile to trust a browser.");
        const browser = newAccessCode();
        if (!await store.rememberDmBrowser(sessionHash, await hash(browser))) return fail(401, "Sign in as DM to trust this browser.");
        if (browserToken) {
          try { await store.forgetDmBrowser(await hash(browserToken)); }
          catch (error) { logError(error); }
        }
        return json({}, 200, browserCookie(browser));
      }

      if (body.action === "get-player-login" || body.action === "set-player-login") {
        if (profileId !== "dm") throw new AccessDenied("Use the DM profile to manage player sign-in.");
        if (!identifier(body.profileId) || body.profileId === "dm") return fail(400, "Choose an active player profile.");
        if (!activeProfile(stored.campaign, body.profileId)) return fail(404, "This player profile is unavailable.");
        if (body.action === "get-player-login") return json({ loginName: await store.playerLogin(body.profileId) });
        const name = loginName(body.loginName);
        const password = profilePassword(body.password);
        if (!name) return fail(400, "Use 3–48 letters, numbers, dots, dashes or underscores for the sign-in name.");
        if (!password) return fail(400, `Use a password of ${MIN_PROFILE_PASSWORD}–${MAX_PROFILE_PASSWORD} characters.`);
        const result = await store.setPlayerLogin(body.profileId, name, await hashPassword(password));
        if (result === "taken") return fail(409, "That sign-in name is already in use.");
        if (result !== "saved") return fail(404, "This player profile is unavailable.");
        return json({ loginName: name });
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
        if (!mayEquip(stored.campaign, target, setting, value)) throw new AccessDenied("This arcade item is not in your collection.");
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
