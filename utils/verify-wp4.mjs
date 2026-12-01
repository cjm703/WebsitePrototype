import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { parse } from "@babel/parser";
import { createServer } from "vite";
import { wp4EditorModules } from "./wp4-editor-modules.mjs";

const root = process.cwd();
// Keep the shipped images tied to their verified reuse terms and ship
// the fonts' original notices with the files, including in offline previews.
const artRecord=JSON.parse(fs.readFileSync("public/wp4-assets/artwork.json","utf8"));
assert(artRecord.artwork.some(({file}) => file === "blackthorn-header.webp"));
for(const artwork of artRecord.artwork) {
  assert.equal(artwork.license, "No Known Copyright Restrictions");
  assert.equal(artwork.licenseURL, "https://www.tepapa.govt.nz/about-collections-online");
  assert.equal(artwork.objectURL, "https://collections.tepapa.govt.nz/object/159001");
  assert.equal(createHash("sha256").update(fs.readFileSync(path.join("public/wp4-assets",artwork.file))).digest("hex"),artwork.sha256);
}
for(const file of ["IM-Fell-English-OFL.txt","UnifrakturMaguntia-OFL.txt"]) assert.match(fs.readFileSync(`public/wp4-assets/licenses/${file}`,"utf8"),/SIL OPEN FONT LICENSE Version 1\.1/i);
for(const file of ["IMFeENrm28P.ttf","IMFeENit28P.ttf","UnifrakturMaguntia-Book.ttf"]) assert(fs.statSync(`public/wp4-assets/fonts/${file}`).size>1000);
assert(fs.existsSync("public/wp4-assets/licenses/CC0-1.0.txt"));
assert(fs.existsSync("public/wp4-assets/licenses/Lucide-ISC.txt"));
assert.match(fs.readFileSync("public/wp4-assets/licenses/ASSET-CREDITS.txt","utf8"),/Gift of Walter Cook, 1992/);
const vite = await createServer({ configFile: false, envFile: false, root, appType: "custom", server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const model = await vite.ssrLoadModule("/src/wp4/model.ts");
  const { readBrowserBackup } = await vite.ssrLoadModule("/src/wp4/legacy-backup.ts");
  const fresh = model.newCampaign();
  for (const key of ["characters", "quests", "lore", "places", "sessions"]) assert.deepEqual(fresh[key], [], `${key} must start empty`);
  assert.deepEqual(fresh.encounter.combatants, []);
  const another = model.newCampaign(); another.quests.push({});
  assert.equal(fresh.quests.length, 0, "Campaigns must not share mutable defaults");

  const legacy = JSON.stringify([{ id: "existing-player", name: "Original campaign player" }]);
  const values = new Map([["inet-players", legacy], ["inet-session-token", "original-session"]]);
  const accessed = [];
  const storage = { getItem(key) { accessed.push(key); return values.get(key) ?? null; }, get length() { return values.size; }, key(index) { return Array.from(values.keys())[index]; } };
  assert.throws(() => readBrowserBackup(storage), /no earlier WP4 campaign/);
  assert.equal(values.get("inet-players"), legacy);
  assert.equal(values.get("inet-session-token"), "original-session");

  const populated = model.newCampaign();
  const character = model.newCharacter(); character.name = "Test knight";
  character.heraldicMark = "blossom";
  populated.characters.push(character);
  populated.quests.push({ id: "q1", title: "Test quest", body: "Find the gate", reward: "10 gold", status: "Active" });
  populated.lore.push({ id: "l1", title: "Test lore", body: "A new world", category: "Lore" });
  populated.places.push({ id: "p1", name: "Test keep", kind: "Fortress", notes: "", x: 50, y: 60 });
  populated.sessions.push({ id: "s1", title: "Test session", date: "2026-11-28", body: "We set out" });
  assert.deepEqual(model.parseCampaign(JSON.parse(JSON.stringify(populated))), populated);
  assert.throws(() => model.parseCampaign({ ...populated, characters: [{ ...character, heraldicMark: "unknown" }] }), /valid WP4/);
  values.set(model.STORAGE_KEY, JSON.stringify(populated));
  values.set(`wonderland-project-4:appearance:v1:${character.id}`, JSON.stringify({ mode: "dark" }));
  values.set(`wonderland-project-4:commerce-cart:v1:${character.id}`, JSON.stringify([{ shopId: "", itemId: "item", quantity: 1 }]));
  const backup = readBrowserBackup(storage);
  assert.deepEqual(backup.campaign, populated);
  assert.deepEqual(backup.settings.map(row => row.setting), ["appearance", "commerce-cart"]);
  assert(accessed.every(key => key.startsWith("wonderland-project-4:")), "Only WP4 data may be imported");
  for (const bad of [null, [], {}, JSON.parse(legacy), { ...fresh, version: 2 }, { ...fresh, characters: [{ ...character, hp: -1 }] }, { ...fresh, characters: [{ ...character, maxHp: Infinity }] }, { ...fresh, places: [{ ...populated.places[0], x: 101 }] }, { ...fresh, quests: [{ ...populated.quests[0], status: "Unknown" }] }, { ...fresh, sessions: [{ ...populated.sessions[0], date: "yesterday" }] }, { ...fresh, lore: [populated.lore[0], populated.lore[0]] }, { ...fresh, encounter: { ...fresh.encounter, activeId: "missing" } }]) assert.throws(() => model.parseCampaign(bad), /valid WP4/);
  values.set(model.STORAGE_KEY, "not json");
  assert.throws(() => readBrowserBackup(storage), SyntaxError);
  assert.equal(values.get(model.STORAGE_KEY), "not json", "Corrupt saved content must be preserved");

  const actors = [{ id: "slow", name: "Slow", initiative: 3, hp: 10, maxHp: 10 }, { id: "fast", name: "Fast", initiative: 18, hp: 10, maxHp: 10 }];
  let encounter = { round: 1, activeId: null, combatants: actors };
  encounter = model.nextTurn(encounter); assert.equal(encounter.activeId, "fast"); assert.equal(encounter.round, 1);
  encounter = model.nextTurn(encounter); assert.equal(encounter.activeId, "slow");
  encounter = model.nextTurn(encounter); assert.equal(encounter.activeId, "fast"); assert.equal(encounter.round, 2);
  assert.equal(actors[0].id, "slow", "Sorting initiative must not mutate source records");
  assert.equal(model.nextTurn({ round: 1, activeId: null, combatants: [] }).activeId, null);

  // Walk the real entry's local imports to guard against accidentally coupling
  // WP4 to original seeds, auth, remote APIs, or global campaign styling.
  const visited = new Set();
  const allowedPackages = /^(react|react-dom(?:\/client)?|react-router|lucide-react)$/;
  const scopedModules = /^@wp4-(?:editor\/(items|cards|wiki|nodes|article|tags|formatted-text)|arcade\/(snake|runner|partycolor|osu|bossfight|doodlejump))$/;
  const allowedLibrary = /[\\/]src[\\/]lib[\\/](?:card-placement|profile-image|sanitize-rich-html|sound-definition|sound-synth|weight-rules|wiki-article-blocks)\.ts$/;
  const compiler = wp4EditorModules(root);
  const wikiModule = compiler.resolveId("@wp4-editor/wiki");
  assert.match(compiler.resolveId("@/lib/player-state-api", wikiModule), /\/wp4\/editor-runtime\/services\.ts$/);
  assert.match(compiler.resolveId("./safe-storage", wikiModule), /\/wp4\/editor-runtime\/storage\.ts$/);
  assert.match(compiler.resolveId("../data/campaign-ability-pack", compiler.resolveId("@wp4-editor/cards")), /\/wp4\/editor-runtime\/empty-catalog\.ts$/);
  assert.throws(() => compiler.resolveId("@/utils/supabase/client", wikiModule), /Unexpected WP4 editor dependency/);
  const runnerModule = compiler.resolveId("@wp4-arcade/runner");
  assert.match(runnerModule, /runner-game\.tsx\?wp4-arcade$/);
  assert.match(compiler.resolveId("./safe-storage", runnerModule), /\/wp4\/arcade-runtime\.ts$/);
  assert.throws(() => compiler.resolveId("@/utils/supabase/client", runnerModule), /Unexpected WP4 game dependency/);
  function visit(filename) {
    if (visited.has(filename)) return;
    visited.add(filename);
    assert(filename.startsWith(path.join(root, "src", "wp4") + path.sep));
    if (!/\.tsx?$/.test(filename)) return;
    const source = fs.readFileSync(filename, "utf8");
    assert.doesNotMatch(source, /\bXMLHttpRequest\b|\bWebSocket\b|inet-session|initial-data|app-store|(?:localStorage|sessionStorage)\.(?:setItem|removeItem)/);
    if (path.basename(filename) === "cloud-api.ts") assert.match(source, /\bfetch\s*\(CLOUD_PATH/);
    else assert.doesNotMatch(source, /\bfetch\s*\(/);
    const ast = parse(source, { sourceType: "module", plugins: ["typescript", "jsx"] });
    const imports = ast.program.body.filter(node => node.type === "ImportDeclaration" && node.importKind !== "type").map(node => node.source.value);
    for (const match of source.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) imports.push(match[1]);
    for (const specifier of imports) {
      if (!specifier.startsWith(".")) {
        if (!scopedModules.test(specifier)) assert.match(specifier, allowedPackages);
        continue;
      }
      const base = path.resolve(path.dirname(filename), specifier);
      const resolved = [base, `${base}.ts`, `${base}.tsx`].find(file => fs.existsSync(file) && fs.statSync(file).isFile());
      assert(resolved, `Missing import ${specifier}`);
      if (!allowedLibrary.test(resolved)) visit(resolved);
    }
  }
  visit(path.join(root, "src/wp4/main.tsx"));
  const html = fs.readFileSync("wp4/index.html", "utf8");
  assert.match(html, /\/src\/wp4\/main.tsx/); assert.doesNotMatch(html, /src\/main.tsx/);
  const favicon = "/wp4-assets/blackthorn-favicon.png";
  assert(html.includes(`rel="icon" href="${favicon}" type="image/png" sizes="64x64"`));
  const icon = fs.readFileSync(path.join("public", favicon.slice(1)));
  assert.equal(icon.toString("ascii", 1, 4), "PNG");
  assert.deepEqual([icon.readUInt32BE(16), icon.readUInt32BE(20)], [64, 64]);
  const vercel = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
  const wp4Route = vercel.rewrites.findIndex(r => r.source === "/wp4/:path*");
  const fallback = vercel.rewrites.findIndex(r => r.source === "/(.*)" && !r.has && r.destination === "/index.html");
  assert(wp4Route >= 0 && wp4Route < fallback);
  const cloudRoute = vercel.rewrites.findIndex(r => r.source === "/wp4/api" && r.destination.endsWith("/functions/v1/wp4"));
  assert(cloudRoute >= 0 && cloudRoute < wp4Route);
  assert.equal(vercel.rewrites[wp4Route].destination, "/wp4/index.html");
  const wp4Host = rule => rule.has?.some(condition => condition.type === "host" && condition.value === "wp4.voltengraad.com");
  const subdomainFallback = vercel.rewrites.findIndex(rule => wp4Host(rule) && rule.source === "/(.*)" && rule.destination === "/wp4/index.html");
  const mainApi = vercel.rewrites.findIndex(rule => rule.source === "/api/inet-server/:path*");
  assert(subdomainFallback >= 0 && subdomainFallback < mainApi && mainApi < fallback);
  assert(cloudRoute < subdomainFallback);
  const subdomainRedirect = vercel.redirects.find(rule => wp4Host(rule));
  assert.equal(subdomainRedirect?.destination, "/wp4/");
  const matchesRedirect = new RegExp(`^${subdomainRedirect.source}$`);
  for (const route of ["/", "/index.html", "/interface/office", "/api/inet-server/health"]) {
    assert(matchesRedirect.test(route), `Expected a WP4 redirect for ${route}`);
  }
  for (const route of ["/wp4", "/wp4/", "/wp4/interface", "/wp4-mark.svg", "/wp4-assets/blackthorn-header.webp", favicon, "/assets/wp4-build.js"]) {
    assert(!matchesRedirect.test(route), `Expected WP4 to serve ${route}`);
  }
  console.log(`WP4 checks passed: empty defaults, independent storage, backups, failure recovery, initiative, subdomain routing, and ${visited.size} isolated source modules.`);
} finally { await vite.close(); }
