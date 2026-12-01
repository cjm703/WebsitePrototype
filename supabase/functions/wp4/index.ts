import { createClient } from "npm:@supabase/supabase-js@2.99.2";
import { cloudCampaign, SETTING } from "../../../src/wp4/cloud-model.ts";
import { createWP4Handler, type WP4Store } from "./service.ts";

const url = Deno.env.get("SUPABASE_URL");
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !key) throw new Error("The WP4 function needs Supabase service credentials.");
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });

function dataFrom<T>(result: { data: T; error: { code?: string } | null }): T {
  if (result.error) throw new Error(`WP4 database request failed (${result.error.code || "database"}).`);
  return result.data;
}

const store: WP4Store = {
  async campaign() {
    const row = dataFrom(await db.from("wp4_campaign_state").select("revision,payload").eq("singleton", true).single());
    const revision = Number(row.revision);
    if (!Number.isSafeInteger(revision)) throw new Error("The WP4 campaign revision is invalid.");
    return { revision, campaign: cloudCampaign(row.payload) };
  },
  async profileForSession(hash) {
    const row = dataFrom(await db.from("wp4_sessions").select("profile_id").eq("token_hash", hash).gt("expires_at", new Date().toISOString()).maybeSingle());
    return row?.profile_id ?? null;
  },
  async passwordCandidate(loginName) {
    return dataFrom(await db.rpc("wp4_password_candidate", { requested_name: loginName }));
  },
  async openPlayerSession(profileId, passwordHash, tokenHash) {
    return dataFrom(await db.rpc("wp4_open_player_session", { target_profile: profileId, expected_digest: passwordHash, session_hash: tokenHash }));
  },
  async playerLogin(profileId) {
    const row = dataFrom(await db.from("wp4_profile_access").select("login_name").eq("profile_id", profileId).maybeSingle());
    return row?.login_name ?? null;
  },
  async setPlayerLogin(profileId, loginName, passwordHash) {
    return dataFrom(await db.rpc("wp4_set_player_login", { target_profile: profileId, requested_name: loginName, digest: passwordHash }));
  },
  async openDmSession(codeHash, tokenHash, browserHash, recoveryHash) {
    return dataFrom(await db.rpc("wp4_open_dm_session", {
      supplied_hash: codeHash, session_hash: tokenHash, browser_hash: browserHash, recovery_hash: recoveryHash ?? null,
    }));
  },
  async openDmBrowserSession(browserHash, tokenHash) {
    return dataFrom(await db.rpc("wp4_open_dm_browser_session", { browser_hash: browserHash, session_hash: tokenHash }));
  },
  async rememberDmBrowser(sessionHash, browserHash) {
    return dataFrom(await db.rpc("wp4_remember_dm_browser", { session_hash: sessionHash, browser_hash: browserHash }));
  },
  async forgetDmBrowser(browserHash) {
    dataFrom(await db.from("wp4_dm_browsers").delete().eq("token_hash", browserHash));
  },
  async revokeSession(hash) {
    dataFrom(await db.from("wp4_sessions").delete().eq("token_hash", hash));
  },
  async commit(revision, campaign, imported = []) {
    const saved = dataFrom(await db.rpc("wp4_commit_campaign", { expected_revision: revision, next_payload: campaign, imported_settings: imported }));
    return saved === null ? null : Number(saved);
  },
  async settings(profileId) {
    const rows = dataFrom(await db.from("wp4_profile_settings").select("setting,value").eq("profile_id", profileId).in("setting", Object.values(SETTING)));
    return Object.fromEntries(rows.map(row => [row.setting, row.value]));
  },
  async getSetting(profileId, setting) {
    const row = dataFrom(await db.from("wp4_profile_settings").select("value").eq("profile_id", profileId).eq("setting", setting).maybeSingle());
    return row?.value ?? null;
  },
  async putSetting(profileId, setting, value) {
    if (value === null) dataFrom(await db.from("wp4_profile_settings").delete().eq("profile_id", profileId).eq("setting", setting));
    else dataFrom(await db.from("wp4_profile_settings").upsert({ profile_id: profileId, setting, value }));
  },
};

Deno.serve(createWP4Handler(store));
