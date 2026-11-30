import assert from "node:assert/strict";
import path from "node:path";
import { createServer } from "vite";

const vite = await createServer({ configFile: false, envFile: false, appType: "custom", server: { middlewareMode: true, hmr: false },
  resolve: { alias: { "@": path.resolve("src") } }, optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { newCampaign, newCharacter, parseCampaign } = await vite.ssrLoadModule("/src/wp4/model.ts");
  const { managedCards, managedItems, replaceManagedCards, replaceManagedItems } = await vite.ssrLoadModule("/src/wp4/editor-runtime/catalog.ts");
  const { editorTrees, replaceEditorTrees } = await vite.ssrLoadModule("/src/wp4/editor-runtime/trees.ts");
  const { asSitePage, wikiPalette } = await vite.ssrLoadModule("/src/wp4/editor-runtime/wiki.ts");
  const { campaignView, saveCampaignAs } = await vite.ssrLoadModule("/supabase/functions/wp4/permissions.ts");
  let campaign = newCampaign();
  const player = { ...newCharacter(), id: "reader", name: "Reader" };
  const other = { ...newCharacter(), id: "other", name: "Other player" };
  campaign.characters.push(player);
  const customFields = { "item-info-test": "A tracked use" };
  const item = { id: "lens", name: "Briar lens", type: "Tool", rarity: "Common", description: "<p>A polished lens</p>", tags: ["Field gear"],
    weightTier: "S", assignedTo: ["all"], customFields, campaignFields: { price: "18.50", stock: "7" } };
  campaign = replaceManagedItems(campaign, [item], []);
  assert.equal(campaign.holdings[0].characterId, player.id);
  assert.equal(campaign.items[0].weight, .5);
  assert.equal(campaign.items[0].price, 18.5);
  assert.equal(campaign.items[0].stock, 7);
  assert.equal(managedItems(campaign)[0].customFields["item-info-test"], "A tracked use");

  const fallback = { description: "", rank: 0, y: 50, x: 50, cardIds: [], prerequisites: [] };
  const trees = [
    { id: "t1", name: "Briar", assignedTo: ["all"], connections: [], nodes: [{ ...fallback, id: "n1", label: "Seed", pointCost: 3 }] },
    { id: "t2", name: "Oak", assignedTo: [player.id], connections: [], nodes: [{ ...fallback, id: "n2", label: "Branch", crossTreePrerequisites: [{ treeId: "t1", nodeId: "n1" }] }] },
  ];
  campaign = replaceEditorTrees(campaign, trees);
  assert.equal(editorTrees(campaign)[0].nodes[0].pointCost, 3);
  assert.deepEqual(editorTrees(campaign)[1].nodes[0].crossTreePrerequisites, [{ treeId: "t1", nodeId: "n1" }]);
  const cyclic = structuredClone(trees);
  cyclic[0].nodes[0].crossTreePrerequisites = [{ treeId: "t2", nodeId: "n2" }];
  assert.throws(() => replaceEditorTrees(campaign, cyclic), /depend on itself/);

  const card = { id: "step", name: "Briar step", type: "Ability", actionCost: "1 Action", tags: [], effect: "<p>Step through thorns</p>",
    nodeTreeId: "t1", nodeId: "n1", assignedTo: [], customFields: { "card-rule-id": "teleport" }, campaignFields: { range: "Near" } };
  campaign = replaceManagedCards(campaign, [card], []);
  assert.deepEqual(campaign.talents[0].cardIds, [card.id]);
  assert.equal(managedCards(campaign)[0].customFields["card-rule-id"], "teleport");
  campaign.editorLibrary = { placements: { [player.id]: { magic: [], levels: [{ id: "level-one", name: "Level 1", order: 0,
    cardEntries: [{ cardId: card.id, showInCards: true }] }] } } };
  const lateJoin = saveCampaignAs(campaign, { ...campaign, characters: [player, other] }, "dm");
  assert(lateJoin.holdings.some(holding => holding.characterId === other.id));
  assert.equal(campaignView(lateJoin, other.id).editorLibrary?.placements, undefined);

  const article = { id: "start", title: "Briar notes", summary: "The beginning", category: "Lore", body: "An earlier page" };
  const page = asSitePage(article, campaign, wikiPalette(undefined));
  const block = { ...page.blocks[0], id: "secret", html: "DM secret", visibility: { mode: "hidden", assignedTo: [other.id] } };
  const hidden = { id: "locked", title: "DM-only title", summary: "Private summary", category: "Lore", body: "Private page" };
  campaign.lore = [
    { ...article, relatedIds: [hidden.id], body: "DM secret also in exported summary", editorPage: { ...page, relatedArticleIds: [hidden.id], blocks: [...page.blocks, block] } },
    { ...hidden, editorPage: { ...asSitePage(hidden, campaign, wikiPalette(undefined)), playerVisibility: { [player.id]: "hidden" } } },
  ];
  campaign.wikiMainPageId = article.id;
  campaign = parseCampaign(JSON.parse(JSON.stringify(campaign)));
  const view = campaignView(campaign, player.id);
  assert.equal(view.lore.length, 1);
  assert.deepEqual(view.lore[0].relatedIds, []);
  assert.doesNotMatch(JSON.stringify(view), /DM secret|DM-only title/);
  assert.equal(view.editorLibrary.placements[player.id].levels[0].cardEntries[0].cardId, card.id);
  assert.throws(() => saveCampaignAs(campaign, { ...view, editorLibrary: {} }, player.id), /cannot make this change/);
  assert.equal(campaignView(campaign, "dm").lore.length, 2);
  console.log("WP4 editor records, inventory, card links, tree prerequisites, Wiki visibility and role protection passed.");
} finally { await vite.close(); }
