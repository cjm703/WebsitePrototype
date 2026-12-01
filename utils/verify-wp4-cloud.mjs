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
  const { newAccessCode, SETTING } = await vite.ssrLoadModule("/src/wp4/cloud-model.ts");
  const { buyArcadeProduct, recordArcadeScore } = await vite.ssrLoadModule("/src/wp4/arcade-model.ts");
  const { createWP4Handler } = await vite.ssrLoadModule("/supabase/functions/wp4/service.ts");
  let stored = { campaign: newCampaign(), revision: 0 };
  const setup = newAccessCode();
  const recovery = newAccessCode();
  const hash = value => createHash("sha256").update(value).digest("hex");
  let dmCodeHash = hash(setup);
  let setupPending = true;
  const credentials = new Map();
  const browsers = new Set();
  const sessions = new Map();
  const preferences = new Map();
  const prefs = id => {
    if (!preferences.has(id)) preferences.set(id, new Map());
    return preferences.get(id);
  };
  const handler = createWP4Handler({
    async campaign() { return stored; },
    async profileForSession(token) { return sessions.get(token) ?? null; },
    async passwordCandidate(loginName) {
      const match = [...credentials].find(([, row]) => row.loginName === loginName);
      return match ? { profileId: match[0], passwordHash: match[1].passwordHash } : null;
    },
    async openPlayerSession(profile, passwordHash, token) {
      if (credentials.get(profile)?.passwordHash !== passwordHash || !stored.campaign.characters.some(row => row.id === profile)) return false;
      sessions.set(token, profile);
      return true;
    },
    async playerLogin(profile) { return credentials.get(profile)?.loginName ?? null; },
    async setPlayerLogin(profile, loginName, passwordHash) {
      if (!stored.campaign.characters.some(row => row.id === profile)) return "missing";
      if ([...credentials].some(([key, value]) => key !== profile && value.loginName === loginName)) return "taken";
      credentials.set(profile, { loginName, passwordHash });
      for (const [key, active] of sessions) if (active === profile) sessions.delete(key);
      return "saved";
    },
    async openDmSession(code, token, browser, replacement) {
      if (code !== dmCodeHash || !setupPending && replacement) return null;
      if (setupPending && !replacement) return "";
      if (setupPending) { setupPending = false; dmCodeHash = replacement; }
      sessions.set(token, "dm");
      browsers.add(browser);
      return "dm";
    },
    async openDmBrowserSession(browser, token) {
      if (!browsers.has(browser)) return false;
      sessions.set(token, "dm");
      return true;
    },
    async rememberDmBrowser(session, browser) {
      if (sessions.get(session) !== "dm") return false;
      browsers.add(browser);
      return true;
    },
    async forgetDmBrowser(browser) { browsers.delete(browser); },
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

  function connect(origin = "https://wp4.voltengraad.com") {
    const cookies = new Map();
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
      if (!response.ok) throw new CloudError(response.status, body.error, body.setup);
      return body;
    };
  }
  const guest = connect();
  await assert.rejects(guest("load"), error => error.status === 401);
  await assert.rejects(connect("https://example.test")("load"), error => error.status === 403);
  await assert.rejects(guest("dm-continue"), error => error.status === 401);
  await assert.rejects(guest("dm-setup", { code: setup }), error => error.status === 428 && error.setup);
  await guest("dm-setup", { code: setup, recoveryCode: recovery });
  await assert.rejects(connect()("dm-setup", { code: setup }), error => error.status === 401);
  await guest("sign-out");
  await guest("dm-continue");
  await guest("dm-forget-browser");
  await guest("sign-out");
  await assert.rejects(guest("dm-continue"), error => error.status === 401);
  await guest("dm-setup", { code: recovery });
  const dm = new CloudConnection(guest);
  await dm.refresh();
  assert.equal(dm.read().cloud.profileId, "dm");

  let campaign = newCampaign();
  campaign.characters = [
    { ...newCharacter(), id: "mira", name: "Mira", notes: "Mira's notebook" },
    { ...newCharacter(), id: "rowan", name: "Rowan", notes: "Rowan's private notebook" },
  ];
  campaign.information = [{ id: "private", title: "Private file", folder: "Notes", body: "Private", characterId: "rowan" }];
  campaign.shops = [{ id: "shop", name: "Brass shop", keeper: "", location: "", description: "", status: "Open" }];
  campaign.items = [{ id: "compass", name: "Compass", category: "Gear", rarity: "", description: "", price: 3, weight: 0, stock: 2, damage: "", armor: 0, shopId: "shop" }];
  campaign = rules.recordGold(campaign, 18, "Mira starting gold", "Deposit", "", "mira");
  campaign = rules.recordGold(campaign, 28, "Rowan starting gold", "Deposit", "", "rowan");
  await dm.restore(campaign, [{ profile_id: "mira", setting: SETTING.appearance, value: { mode: "dark" } }]);
  const miraPassword = "lantern on the north road";
  const login = { loginName: "mira.scout", password: miraPassword };
  assert.equal(await dm.playerLogin("mira"), null);
  assert.equal(await dm.setPlayerLogin("mira", "Mira.Scout", miraPassword), login.loginName);
  assert.equal(await dm.playerLogin("mira"), login.loginName);
  await assert.rejects(dm.setPlayerLogin("rowan", login.loginName, miraPassword), error => error.status === 409);
  assert.match(credentials.get("mira").passwordHash, /^pbkdf2-sha256\$600000\$/);
  assert.notEqual(credentials.get("mira").passwordHash, miraPassword);
  const a = connect();
  const b = connect("https://voltengraad.com");
  await assert.rejects(a("sign-in", { code: recovery }), error => error.status === 401);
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
  await assert.rejects(a("set-player-login", { profileId: "rowan", ...login }), error => error.status === 403);
  await assert.rejects(a("dm-remember-browser"), error => error.status === 403);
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
  await dm.setPlayerLogin("mira", login.loginName, newPassword);
  await assert.rejects(a("load"), error => error.status === 401);
  await assert.rejects(a("sign-in", login), error => error.status === 401);
  await a("sign-in", { ...login, password: newPassword });
  assert.equal(stored.campaign.receipts.length, 1);
  console.log("WP4 cloud checks passed for player passwords, trusted DM browsers, profile isolation, shared revisions, preferences, the arcade shop, and atomic checkout.");
} finally { await vite.close(); }
