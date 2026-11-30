import { APPEARANCE_KEY } from "./appearance";
import { DRAFT_PREFIX, SETTING, cloudCampaign, parseSetting, type ImportedSetting } from "./cloud-model";
import { STORAGE_KEY } from "./model";

type BrowserBackup = Pick<Storage, "getItem" | "key" | "length">;

// The previous browser data is read only when the DM chooses to import it.
export function readBrowserBackup(storage: BrowserBackup) {
  const saved = storage.getItem(STORAGE_KEY);
  if (!saved) throw new Error("There is no earlier WP4 campaign in this browser.");
  const campaign = cloudCampaign(JSON.parse(saved));
  const settings: ImportedSetting[] = [];
  const collect = (profile_id: string, setting: string, key: string) => {
    try {
      const raw = storage.getItem(key);
      if (raw === null) return;
      const value = parseSetting(setting, JSON.parse(raw), profile_id);
      if (value !== null) settings.push({ profile_id, setting, value });
    } catch { /* A damaged preference should not prevent the campaign import. */ }
  };
  for (const profile of ["dm", ...campaign.characters.map(row => row.id), ...campaign.archivedCharacters.map(row => row.id)]) {
    const encoded = encodeURIComponent(profile);
    collect(profile, SETTING.appearance, `${APPEARANCE_KEY}:${encoded}`);
    collect(profile, SETTING.cart, `wonderland-project-4:commerce-cart:v1:${encoded}`);
  }
  collect("dm", SETTING.nodeEditor, "wonderland-project-4:node-editor-view:v1");
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key?.startsWith(DRAFT_PREFIX)) collect("dm", key, key);
  }
  return { campaign, settings };
}
