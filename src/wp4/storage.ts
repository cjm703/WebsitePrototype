import { newCampaign, parseCampaign, STORAGE_KEY, type Campaign } from "./model";

export function loadCampaign(storage: Pick<Storage, "getItem">): { campaign: Campaign; error: string | null } {
  try {
    const saved = storage.getItem(STORAGE_KEY);
    return { campaign: saved === null ? newCampaign() : parseCampaign(JSON.parse(saved)), error: null };
  } catch {
    return { campaign: newCampaign(), error: "Your saved WP4 campaign could not be read. It has been preserved. Download the saved data before restoring a backup." };
  }
}

export function saveCampaign(storage: Pick<Storage, "setItem">, campaign: Campaign): string | null {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(campaign));
    return null;
  } catch {
    return "Changes are in memory, but this browser could not save them. Export a backup before leaving.";
  }
}
