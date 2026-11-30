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
  const { createWP4Handler } = await vite.ssrLoadModule("/supabase/functions/wp4/service.ts");
  let stored = { campaign: newCampaign(), revision: 0 };
  const setup = newAccessCode();
  const dmCode = newAccessCode();
  const hash = value => createHash("sha256").update(value).digest("hex");
  const credentials = new Map([["dm", { hash: hash(setup), setup: true }]]);
  const sessions = new Map();
  const preferences = new Map();
  const prefs = id => {
    if (!preferences.has(id)) preferences.set(id, new Map());
    return preferences.get(id);
  };
  const handler = createWP4Handler({
    async campaign() { return stored; },
    async profileForSession(token) { return sessions.get(token) ?? null; },
    async openSession(code, token, replacement) {
      const match = Array.from(credentials).find(([, row]) => row.hash === code);
      if (!match) return null;
      const [profile, row] = match;
      if (row.setup && !replacement) return "";
      if (row.setup) credentials.set(profile, { hash: replacement });
      sessions.set(token, profile);
      return profile;
    },
    async revokeSession(token) { sessions.delete(token); },
    async issueCode(profile, code) {
      if (!stored.campaign.characters.some(row => row.id === profile)) return false;
      credentials.set(profile, { hash: code });
      for (const [key, active] of sessions) if (active === profile) sessions.delete(key);
      return true;
    },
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
    let cookie;
    return async (action, data = {}) => {
      const headers = { origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) };
      const response = await handler(new Request(origin + "/wp4/api", { method: "POST", headers, body: JSON.stringify({ action, ...data }) }));
      const set = response.headers.get("set-cookie");
      if (set) {
        assert.match(set, /HttpOnly/);
        assert.match(set, /SameSite=Strict/);
        assert.match(set, /Path=\/wp4/);
        if (origin.startsWith("https:")) assert.match(set, /Secure/);
        cookie = set.split(";")[0];
      }
      const body = await response.json();
      if (!response.ok) throw new CloudError(response.status, body.error, body.setup);
      return body;
    };
  }
  const guest = connect();
  await assert.rejects(guest("load"), error => error.status === 401);
  await assert.rejects(connect("https://example.test")("load"), error => error.status === 403);
  await assert.rejects(guest("sign-in", { code: setup }), error => error.status === 428 && error.setup);
  await guest("sign-in", { code: setup, replacement: dmCode });
  await assert.rejects(connect()("sign-in", { code: setup }), error => error.status === 401);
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
  const miraCode = await dm.issueCode("mira");
  const a = connect();
  const b = connect("https://voltengraad.com");
  await a("sign-in", { code: miraCode });
  await b("sign-in", { code: miraCode });
  const mira = new CloudConnection(a);
  await mira.refresh();
  const initial = await b("load");
  assert.equal(initial.settings.appearance.mode, "dark");
  assert.equal(initial.campaign.characters.find(row => row.id === "rowan").notes, "");
  assert(!initial.campaign.ledger.some(row => row.characterId === "rowan"));
  assert.deepEqual(initial.campaign.information, []);
  await assert.rejects(a("issue-code", { profileId: "rowan" }), error => error.status === 403);
  await assert.rejects(a("get-setting", { profileId: "rowan", setting: SETTING.appearance }), error => error.status === 403);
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
  await dm.issueCode("mira");
  await assert.rejects(a("load"), error => error.status === 401);
  assert.equal(stored.campaign.receipts.length, 1);
  console.log("WP4 cloud checks passed for DM setup, profile access, shared revisions, private records, preferences, and atomic checkout.");
} finally { await vite.close(); }
