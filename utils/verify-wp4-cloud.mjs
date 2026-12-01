import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "vite";

const vite = await createServer({ configFile: false, envFile: false, appType: "custom",
  server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { newCampaign, newCharacter } = await vite.ssrLoadModule("/src/wp4/model.ts");
  const rules = await vite.ssrLoadModule("/src/wp4/campaign-model.ts");
  const { CloudConnection } = await vite.ssrLoadModule("/src/wp4/cloud-connection.ts");
  const { CloudError } = await vite.ssrLoadModule("/src/wp4/cloud-api.ts");
  const { newSessionToken, SETTING } = await vite.ssrLoadModule("/src/wp4/cloud-model.ts");
  const { buyArcadeProduct, recordArcadeScore } = await vite.ssrLoadModule("/src/wp4/arcade-model.ts");
  const { createWP4Handler } = await vite.ssrLoadModule("/supabase/functions/wp4/service.ts");
  let stored = { campaign: newCampaign(), revision: 0 };
  const existingBrowser = newSessionToken();
  const otherBrowser = newSessionToken();
  const hash = value => createHash("sha256").update(value).digest("hex");
  const credentials = new Map();
  const browsers = new Set([hash(existingBrowser), hash(otherBrowser)]);
  const sessions = new Map();
  const preferences = new Map();
  const prefs = id => {
    if (!preferences.has(id)) preferences.set(id, new Map());
    return preferences.get(id);
  };
  const handler = createWP4Handler({
    async campaign() { return stored; },
    async loginProfiles() { return stored.campaign.characters.map(({ id, name }) => ({ id, name })); },
    async profileForSession(token) { return sessions.get(token) ?? null; },
    async passwordCandidate(profile) {
      return credentials.has(profile) ? { passwordHash: credentials.get(profile) } : null;
    },
    async openPasswordSession(profile, passwordHash, token) {
      if (credentials.get(profile) !== passwordHash || profile !== "dm" && !stored.campaign.characters.some(row => row.id === profile)) return false;
      sessions.set(token, profile);
      return true;
    },
    async setProfilePassword(profile, actorSession, passwordHash) {
      if (sessions.get(actorSession) !== "dm") return "expired";
      if (profile !== "dm" && !stored.campaign.characters.some(row => row.id === profile)) return "missing";
      credentials.set(profile, passwordHash);
      for (const [key, active] of sessions) if (active === profile && key !== actorSession) sessions.delete(key);
      if (profile === "dm") browsers.clear();
      return "saved";
    },
    async openDmBrowserSession(browser, token) {
      if (credentials.has("dm") || !browsers.has(browser)) return false;
      sessions.set(token, "dm");
      return true;
    },
    async revokeSession(token) { sessions.delete(token); },
    async commit(revision, campaign, imported) {
      if (revision !== stored.revision) return null;
      stored = { campaign, revision: revision + 1 };
      for (const row of imported) prefs(row.profile_id).set(row.setting, row.value);
      return stored.revision;
    },
    async settings(profile) { return Object.fromEntries(prefs(profile)); },
    async getSetting(profile, key) { return prefs(profile).get(key) ?? null; },
    async putSetting(profile, key, value) { if (value === null) prefs(profile).delete(key); else prefs(profile).set(key, value); },
  }, error => { throw error; });

  function connect(origin = "https://wp4.voltengraad.com", browserToken) {
    const cookies = new Map();
    if (browserToken) cookies.set("wp4_dm_browser", browserToken);
    return async (action, data = {}) => {
      const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
      const headers = { origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) };
      const response = await handler(new Request(origin + "/wp4/api", { method: "POST", headers, body: JSON.stringify({ action, ...data }) }));
      for (const set of response.headers.getSetCookie()) {
        assert.match(set, /HttpOnly/);
        assert.match(set, /SameSite=Strict/);
        assert.match(set, /Path=\/wp4/);
        if (origin.startsWith("https:")) assert.match(set, /Secure/);
        const [name,value] = set.split(";")[0].split("=");
        if (value) cookies.set(name, value);
        else cookies.delete(name);
      }
      const body = await response.json();
      if (!response.ok) throw new CloudError(response.status, body.error);
      return body;
    };
  }
  const guest = connect(undefined, existingBrowser);
  const unauthenticated = connect();
  const otherDm = connect(undefined, otherBrowser);
  const blankDm = { profileId: "dm", password: "" };
  assert.deepEqual(await unauthenticated("login-profiles"), { profiles: [{ id: "dm", name: "DM" }] });
  await assert.rejects(guest("load"), error => error.status === 401);
  await assert.rejects(connect("https://example.test")("load"), error => error.status === 403);
  await assert.rejects(unauthenticated("sign-in", blankDm), error => error.status === 401);
  await assert.rejects(unauthenticated("dm-setup", { code: newSessionToken() }), error => error.status === 401);
  await guest("sign-in", blankDm);
  await otherDm("sign-in", blankDm);
  const dm = new CloudConnection(guest);
  await dm.refresh();
  assert.equal(dm.read().cloud.profileId, "dm");
  const dmPassword = "the campaign keeper's password";
  await assert.rejects(dm.setProfilePassword("dm", ""), error => error.status === 400);
  await dm.setProfilePassword("dm", dmPassword);
  await assert.rejects(otherDm("load"), error => error.status === 401);
  await assert.rejects(otherDm("sign-in", blankDm), error => error.status === 401);
  assert.equal((await unauthenticated("sign-in", { profileId: "dm", password: dmPassword })).profileId, "dm");

  let campaign = newCampaign();
  campaign.characters = [
    { ...newCharacter(), id: "mira", name: "Mira", notes: "Mira's notebook" },
    { ...newCharacter(), id: "rowan", name: "Rowan", notes: "Rowan's private notebook" },
  ];
  campaign.archivedCharacters = [{ ...newCharacter(), id: "former", name: "Former profile" }];
  campaign.information = [{ id: "private", title: "Private file", folder: "Notes", body: "Private", characterId: "rowan" }];
  campaign.shops = [{ id: "shop", name: "Brass shop", keeper: "", location: "", description: "", status: "Open" }];
  campaign.items = [{ id: "compass", name: "Compass", category: "Gear", rarity: "", description: "", price: 3, weight: 0, stock: 2, damage: "", armor: 0, shopId: "shop" }];
  campaign = rules.recordGold(campaign, 18, "Mira starting gold", "Deposit", "", "mira");
  campaign = rules.recordGold(campaign, 28, "Rowan starting gold", "Deposit", "", "rowan");
  await dm.restore(campaign, [{ profile_id: "mira", setting: SETTING.appearance, value: { mode: "dark" } }]);
  const miraPassword = "lantern on the north road";
  const login = { profileId: "mira", password: miraPassword };
  assert.deepEqual(await connect()("login-profiles"), { profiles: [
    { id: "dm", name: "DM" }, { id: "mira", name: "Mira" }, { id: "rowan", name: "Rowan" },
  ] });
  await dm.setProfilePassword("mira", miraPassword);
  await assert.rejects(dm.setProfilePassword("former", miraPassword), error => error.status === 404);
  assert.match(credentials.get("mira"), /^pbkdf2-sha256\$600000\$/);
  assert.notEqual(credentials.get("mira"), miraPassword);
  const a = connect();
  const b = connect("https://voltengraad.com");
  await assert.rejects(a("sign-in", { profileId: "mira", password: "" }), error => error.status === 401);
  await assert.rejects(a("sign-in", { ...login, password: "a different long password" }), error => error.status === 401);
  await a("sign-in", login);
  await b("sign-in", login);
  const mira = new CloudConnection(a);
  await mira.refresh();
  const initial = await b("load");
  assert.equal(initial.settings.appearance.mode, "dark");
  assert.equal(initial.campaign.characters.find(row => row.id === "rowan").notes, "");
  assert(!initial.campaign.ledger.some(row => row.characterId === "rowan"));
  assert.deepEqual(initial.campaign.information, []);
  await assert.rejects(a("set-profile-password", { profileId: "dm", password: miraPassword }), error => error.status === 403);
  await assert.rejects(a("put-setting", { setting: SETTING.profile, value: { mark: "moth" } }), error => error.status === 403);
  await assert.rejects(a("put-setting", { setting: SETTING.sound, value: { selected: { navClick: "nav-star-ping" } } }), error => error.status === 403);
  await assert.rejects(a("get-setting", { profileId: "rowan", setting: SETTING.appearance }), error => error.status === 403);
  const gradient = "linear-gradient(180deg, #152237, #405b69)";
  const customSoundId = "wp4-sound-7b9608ad-04da-4591-8d0a-5cc436ce3320";
  mira.setSetting(SETTING.appearance, { mode: "dark", light: { accent: "#844938" }, dark: {
    background: gradient, toolbar: "#28384e", accent: "url(https://example.test/color)",
  } });
  mira.setSetting(SETTING.swatches, ["#28384E", "#28384e", "invalid"]);
  mira.setSetting(SETTING.profile, { mark: "lantern", picture: "https://example.test/avatar" });
  mira.setSetting(SETTING.sound, { enabled: true, volume: .35, selected: { diceRoll: customSoundId }, custom: [
    { id: customSoundId, slot: "diceRoll", name: "Wooden chime", startFreq: 480, waveform: "sine" },
  ] });
  await mira.saveNow();
  const customized = (await b("load")).settings;
  assert.equal(customized[SETTING.appearance].dark.background, gradient);
  assert.equal(customized[SETTING.appearance].dark.toolbar, "#28384e");
  assert.equal(customized[SETTING.appearance].dark.accent, "#d6b08a");
  assert.equal(customized[SETTING.appearance].light.accent, "#844938");
  assert.deepEqual(customized[SETTING.swatches], ["#28384e"]);
  assert.deepEqual(customized[SETTING.profile], { mark: "lantern" });
  assert.equal(customized[SETTING.sound].selected.diceRoll, customSoundId);
  assert.equal(customized[SETTING.sound].custom[0].startFreq, 480);
  await assert.rejects(guest("get-setting", { profileId: "mira", setting: SETTING.profile }), error => error.status === 403);
  const changed = structuredClone(initial.campaign);
  changed.characters.find(row => row.id === "rowan").notes = "A different note";
  await assert.rejects(a("save", { revision: initial.revision, campaign: changed }), error => error.status === 403);

  mira.update(current => ({ ...current, characters: current.characters.map(row => row.id === "mira" ? { ...row, profileSubtitle: "Scout" } : row) }));
  await mira.saveNow();
  assert.equal((await b("load")).campaign.characters[0].profileSubtitle, "Scout");
  await assert.rejects(b("save", { revision: initial.revision, campaign: initial.campaign }), error => error.status === 409);
  assert.equal(stored.campaign.characters[1].notes, "Rowan's private notebook");

  const cart = [{ shopId: "shop", itemId: "compass", quantity: 1 }];
  mira.setSetting(SETTING.cart, cart);
  const checkout = { kind: "checkout", characterId: "mira", account: "mira", cart, receiptId: "test-receipt" };
  const purchased = await mira.command(checkout);
  assert.equal(purchased.campaign.receipts.length, 1);
  assert.deepEqual(prefs("mira").get(SETTING.cart), []);
  assert.equal(rules.balance(stored.campaign, "mira"), 15);
  assert.equal((await a("command", { revision: purchased.revision - 1, command: checkout })).revision, purchased.revision);
  await assert.rejects(a("command", { revision: purchased.revision, command: { ...checkout, receiptId: "wrong-account", account: "rowan" } }), error => error.status === 403);
  await assert.rejects(a("command", { revision: purchased.revision, command: checkout, importedSettings: [] }), error => error.status === 403);
  await dm.refresh();
  dm.update(current => recordArcadeScore(current, "snake", 48, "", "2026-11-30"));
  dm.update(current => ({ ...current, arcade: buyArcadeProduct(current.arcade, "moth-mark") }));
  await dm.saveNow();
  assert.equal(stored.campaign.arcade.credits, 4);
  assert.deepEqual(stored.campaign.arcade.owned, ["moth-mark"]);
  assert.equal(stored.campaign.scores.find(row => row.game === "Snake").score, 48);
  await guest("put-setting", { setting: SETTING.profile, value: { mark: "moth" } });
  const privateArcade = await a("load");
  assert.deepEqual(privateArcade.campaign.scores, []);
  assert.deepEqual(privateArcade.campaign.arcade.owned, []);
  privateArcade.campaign.arcade.credits = 50;
  await assert.rejects(a("save", { revision: privateArcade.revision, campaign: privateArcade.campaign }), error => error.status === 403);
  const newPassword = "a new password for the scout";
  await dm.setProfilePassword("mira", newPassword);
  await assert.rejects(a("load"), error => error.status === 401);
  await assert.rejects(a("sign-in", login), error => error.status === 401);
  await a("sign-in", { ...login, password: newPassword });
  assert.equal(stored.campaign.receipts.length, 1);
  console.log("WP4 cloud checks passed for profile selection, player and DM passwords, session rotation, profile isolation, shared revisions, preferences, the arcade shop, and atomic checkout.");
} finally { await vite.close(); }
