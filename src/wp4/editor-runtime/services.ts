import type { NodeTree } from "../../app/components/node-trees";
import type { LevelCategory, PlayerMagicList, StoredImageAsset, TagDefinition } from "../../app/components/types";
import type { SitePage } from "../../app/components/wiki-editor";
import { treeIsAssigned } from "../campaign-model";
import type { CloudConnection } from "../cloud-connection";
import type { CardPlacements, EditorDocument, EditorLibrary } from "../editor-model";
import { editorCampaign, editorConnection, editorProfile, saveEditorChanges } from "./connection";
import { editorTreeId, editorTrees, replaceEditorTrees } from "./trees";
import { asSitePage, publishWikiPage, readWikiDrafts, saveWikiImageLibrary, saveWikiVersions, wikiBootstrap, wikiImages, wikiPalette, writeWikiDraft } from "./wiki";

function requireDM() {
  if (editorProfile() !== "dm") throw new Error("Use the DM profile to open this workspace.");
  return editorCampaign();
}

const treeBaseline = new WeakMap<CloudConnection, string>();

export async function loadDMNodeTrees() {
  const trees = editorTrees(requireDM());
  treeBaseline.set(editorConnection(), JSON.stringify(trees));
  return trees;
}

export async function saveDMNodeTrees(trees: NodeTree[] | EditorDocument[]) {
  requireDM();
  const connection = editorConnection();
  await saveEditorChanges(campaign => {
    const baseline = treeBaseline.get(connection);
    if (baseline !== undefined && baseline !== JSON.stringify(editorTrees(campaign))) {
      throw new Error("These trees changed on another device. Reopen the node editor to load the latest version.");
    }
    const next = replaceEditorTrees(campaign, trees as NodeTree[]);
    treeBaseline.set(connection, JSON.stringify(editorTrees(next)));
    return next;
  });
}

export async function loadPlayerState() {
  const campaign = editorCampaign();
  const nodeUnlocks: Record<string, string[]> = {};
  for (const unlock of campaign.unlocks.filter(row => row.characterId === editorProfile())) {
    const node = campaign.talents.find(row => row.id === unlock.talentId);
    if (node) (nodeUnlocks[editorTreeId(campaign, node.tree)] ??= []).push(node.id);
  }
  return { nodeUnlocks };
}

export async function savePlayerState({ nodeUnlocks }: { nodeUnlocks: Record<string, string[]> }) {
  const connection = editorConnection();
  const characterId = editorProfile();
  const previous = new Set(Object.values((await loadPlayerState()).nodeUnlocks).flat());
  for (const talentId of new Set(Object.values(nodeUnlocks).flat())) {
    if (!previous.has(talentId)) await connection.command({ kind: "unlock-node", characterId, talentId });
  }
}

function placementsFor(playerId: string) {
  const campaign = requireDM();
  if (!campaign.characters.some(player => player.id === playerId)) throw new Error("That player profile is unavailable.");
  return campaign.editorLibrary?.placements?.[playerId] ?? { magic: [], levels: [] };
}

export async function loadDMPlayerMagicLists(playerId: string) { return placementsFor(playerId).magic; }
export async function loadDMPlayerLevelCategories(playerId: string) { return placementsFor(playerId).levels; }

function savePlacements<K extends keyof CardPlacements>(playerId: string, key: K, entries: CardPlacements[K]) {
  placementsFor(playerId);
  return saveEditorChanges(campaign => {
    const placements = campaign.editorLibrary?.placements;
    const previous = placements?.[playerId] ?? { magic: [], levels: [] };
    return { ...campaign, editorLibrary: { ...campaign.editorLibrary,
      placements: { ...placements, [playerId]: { ...previous, [key]: entries } },
    } };
  });
}

export const saveDMPlayerMagicLists = (playerId: string, lists: PlayerMagicList[] | EditorDocument[]) => savePlacements(playerId, "magic", lists as PlayerMagicList[]);
export const saveDMPlayerLevelCategories = (playerId: string, levels: LevelCategory[] | EditorDocument[]) => savePlacements(playerId, "levels", levels as LevelCategory[]);

type TagKind = "item" | "card" | "wiki" | "info" | "status";
const tagLibraryKeys = { item: "itemTags", card: "cardTags" } as const;

export async function loadDMTags<T>(kind: TagKind): Promise<T[]> {
  const campaign = requireDM();
  if (kind === "wiki") return campaign.tags.map(tag => ({ ...tag, fields: tag.fields ?? [] })) as T[];
  if (kind === "item" || kind === "card") return (campaign.editorLibrary?.[tagLibraryKeys[kind]] ?? []) as T[];
  return [];
}

export function saveDMTags(kind: TagKind, entries: EditorDocument[]) {
  requireDM();
  const tags = entries as unknown as TagDefinition[];
  if (kind === "wiki") return saveEditorChanges(campaign => {
    const ids = new Set(tags.map(tag => tag.id));
    const lore = campaign.lore.map(article => {
      const tagIds = article.tagIds?.filter(tagId => ids.has(tagId));
      const editorPage = article.editorPage && { ...article.editorPage, wikiTags: tagIds };
      return { ...article, tagIds, editorPage };
    });
    return { ...campaign, tags, lore };
  });
  if (kind === "item" || kind === "card") return saveEditorChanges(campaign => ({ ...campaign,
    editorLibrary: { ...campaign.editorLibrary, [tagLibraryKeys[kind]]: tags },
  }));
  return Promise.reject(new Error("This tag type is unavailable in WP4."));
}

// Deleting the card and pruning its placements use one campaign revision.
export function removeCardReferencesFromLocalDMPlacements() {}

export async function loadWikiBootstrap() { return wikiBootstrap(requireDM()); }
export async function loadPlayerWikiBootstrap() { return wikiBootstrap(editorCampaign(), false); }
export const loadPublicWikiBootstrap = loadPlayerWikiBootstrap;
export const loadWikiDrafts = <T>() => readWikiDrafts<T>();

export async function saveWikiDrafts<T>(drafts: Record<string, T>) {
  const previous = await readWikiDrafts<SitePage>();
  for (const key of new Set([...Object.keys(previous), ...Object.keys(drafts)])) {
    const next = drafts[key] as SitePage | undefined;
    if (JSON.stringify(previous[key]) !== JSON.stringify(next)) await writeWikiDraft(key, next ?? null);
  }
}

export class ApiRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function saveWikiSite(page: EditorDocument, expected?: string) { return publishWikiPage(page as unknown as SitePage, expected); }
export async function saveWikiSites(pages: EditorDocument[]) {
  const campaign = requireDM();
  const palette = wikiPalette(editorConnection().read().cloud?.settings.appearance);
  for (const page of pages as unknown as SitePage[]) {
    const original = campaign.lore.find(article => article.id === page.id);
    await publishWikiPage(page, original && asSitePage(original, campaign, palette).serverUpdatedAt);
  }
}

export const saveWikiArticleRevisions = saveWikiVersions;

function saveWikiLibrary(key: keyof Pick<EditorLibrary, "wikiTemplates" | "wikiBlockPresets" | "wikiBlockStylePresets" | "wikiCustomPanelStyles">, values: EditorDocument[]) {
  requireDM();
  return saveEditorChanges(campaign => ({ ...campaign, editorLibrary: { ...campaign.editorLibrary, [key]: values } }));
}

export const saveWikiBlockPresets = (presets: EditorDocument[]) => saveWikiLibrary("wikiBlockPresets", presets);
export const saveWikiBlockStylePresets = (presets: EditorDocument[]) => saveWikiLibrary("wikiBlockStylePresets", presets);
export const saveWikiCustomPanelStyles = (styles: EditorDocument[]) => saveWikiLibrary("wikiCustomPanelStyles", styles);
export const saveWikiTemplates = (templates: EditorDocument[]) => saveWikiLibrary("wikiTemplates", templates);
export const getWikiBlockPresetsFallbackState = () => false;
export const getDMImageStorageFallbackState = () => false;
export const clearDMImageStorageFallbackState = () => {};
export async function loadDMImageStorage<T = StoredImageAsset>(_options?: { forceRemote?: boolean }) { return wikiImages(requireDM()) as T[]; }
export async function saveDMImageStorage(images: EditorDocument[], _options?: { forceRemote?: boolean }) { await saveWikiImageLibrary(images as unknown as StoredImageAsset[]); }

export const appStore = {
  async listNodeTrees<T>() {
    const campaign = editorCampaign();
    return editorTrees(campaign).filter(tree => treeIsAssigned(campaign, tree.name, editorProfile())).map(tree => ({ ...tree, assignedTo: [editorProfile()] })) as T[];
  },
  async loadPlayerWikiEditorDrafts<T>(_profileId: string, _fallback: T) { return await readWikiDrafts<SitePage>() as T; },
  async savePlayerWikiEditorDrafts<T>(_profileId: string, drafts: T) { await saveWikiDrafts(drafts as Record<string, SitePage>); },
};
