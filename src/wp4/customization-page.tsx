import { useRef, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import { resizeImage } from "../lib/profile-image";
import { ownedProducts, type ArcadeProduct } from "./arcade-model";
import { firstThemeColor, type Appearance } from "./appearance";
import { AppearanceSettings, ProfileSubtitleSettings } from "./appearance-page";
import { useWP4Cloud } from "./cloud-context";
import { SETTING } from "./cloud-model";
import { MAX_SAVED_COLORS, normalizeSoundSettings, profileDecoration, savedColors, type ProfileDecoration } from "./customization-model";
import { SoundPreferences } from "./customization-sound-page";
import { arcadeMarks, heraldicMarks, type HeraldicMarkId } from "./heraldry";
import { HeraldicMark, ProfileAvatar } from "./ledger-ornaments";
import { Action, Panel, type PageProps } from "./ui";
import { SubTabs } from "./workspace";

const tabs = ["Theme colors", "My collection", "Profile", "Sound effects"];

export function CustomizationPage({ campaign, update, profileId, profileName, appearance, change }: PageProps & {
  profileId: string; profileName: string; appearance: Appearance; change: (value: Appearance) => void;
}) {
  const [tab, setTab] = useState(tabs[0]);
  const { connection, settings } = useWP4Cloud();
  const purchases = profileId === "dm" ? ownedProducts(campaign.arcade) : [];
  const collection = savedColors(settings[SETTING.swatches]);
  const decoration = profileDecoration(settings[SETTING.profile]);
  const assignedMark = campaign.characters.find(row => row.id === profileId)?.heraldicMark;
  const mark = decoration.mark === undefined ? assignedMark : decoration.mark ?? undefined;

  function updateDecoration(edit: (current: ProfileDecoration) => ProfileDecoration) {
    const current = connection?.read().cloud;
    if (current?.profileId !== profileId) return;
    connection?.setSetting(SETTING.profile, edit(profileDecoration(current.settings[SETTING.profile])));
  }

  function saveColor(color: string) {
    const current = savedColors(connection?.read().cloud?.settings[SETTING.swatches]);
    if (!current.includes(color) && current.length < MAX_SAVED_COLORS) connection?.setSetting(SETTING.swatches, [...current, color]);
  }

  return <>
    <SubTabs label="Customization tools" options={tabs} value={tab} onChange={setTab}/>
    {tab === "Theme colors" && <AppearanceSettings appearance={appearance} change={change} profileName={profileName}
      collection={collection} saveColor={saveColor}
      arcadeColors={purchases.flatMap(item => item.type === "Colors" ? [[item.name, item.color] as [string, string]] : [])}
      arcadePalettes={purchases.filter(item => item.type === "Palettes")}/>}
    {tab === "My collection" && <Collection colors={collection} activeColor={firstThemeColor(appearance[appearance.mode].accent)} add={saveColor}
      remove={color => connection?.setSetting(SETTING.swatches, collection.filter(value => value !== color))}
      decoration={decoration} purchases={purchases} changeMark={mark => updateDecoration(current => ({ ...current, mark }))}/>}
    {tab === "Profile" && <>
      <ProfileSubtitleSettings campaign={campaign} update={update} profileId={profileId}/>
      <PictureSettings picture={decoration.picture} mark={mark} isDM={profileId === "dm"}
        change={picture => updateDecoration(current => ({ ...current, picture }))}/>
    </>}
    {tab === "Sound effects" && <SoundPreferences value={normalizeSoundSettings(settings[SETTING.sound])}
      arcadeSounds={purchases.filter(item => item.type === "Sounds")}
      change={value => connection?.setSetting(SETTING.sound, value)}/>}
  </>;
}

function Collection({ colors, activeColor, add, remove, decoration, purchases, changeMark }: {
  colors: string[]; activeColor: string; add: (color: string) => void; remove: (color: string) => void;
  decoration: ProfileDecoration; purchases: ArcadeProduct[]; changeMark: (mark?: HeraldicMarkId | null) => void;
}) {
  const [chosen, setChosen] = useState(activeColor);
  return <>
    <Panel title="Saved colors">
      <div className="wp-compact-actions">
        <label className="wp-collection-picker">New color <input type="color" value={chosen} onChange={event => setChosen(event.target.value)}/></label>
        <Action secondary disabled={colors.includes(chosen) || colors.length >= MAX_SAVED_COLORS} onClick={() => add(chosen)}>Save color</Action>
      </div>
      {colors.length ? <ul className="wp-collection-colors">{colors.map(color =>
        <li key={color}><span className="wp-collection-chip" style={{ background: color }} aria-hidden="true"/><code>{color.toUpperCase()}</code>
          <button className="wp-icon-button" type="button" aria-label={`Remove ${color.toUpperCase()}`} onClick={() => remove(color)}>
            <Trash2 size={16} aria-hidden="true"/>
          </button>
        </li>)}</ul> : <p className="wp-help">Save colors here to use them in either theme.</p>}
    </Panel>
    <Panel title="Heraldic mark">
      <div className="wp-mark-choices" role="group" aria-label="Heraldic mark">
        <Action secondary aria-pressed={decoration.mark === undefined} onClick={() => changeMark(undefined)}>Profile default</Action>
        <Action secondary aria-pressed={decoration.mark === null} onClick={() => changeMark(null)}>None</Action>
        {[...heraldicMarks, ...arcadeMarks.filter(([mark]) => purchases.some(item => item.type === "Marks" && item.mark === mark))]
          .map(([mark, label]) => <Action secondary key={mark} aria-pressed={decoration.mark === mark} onClick={() => changeMark(mark)}>
          <HeraldicMark mark={mark}/>{label}
        </Action>)}
      </div>
    </Panel>
    {purchases.length > 0 && <Panel title="Arcade collection">
      <ul className="wp-collection-colors">{purchases.map(item => <li key={item.id}>{item.name}</li>)}</ul>
    </Panel>}
  </>;
}

const photoTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];

function PictureSettings({ picture, mark, isDM, change }: {
  picture?: string; mark?: HeraldicMarkId; isDM: boolean; change: (picture?: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [working, setWorking] = useState(false);
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState("");

  async function upload(file: File) {
    setError("");
    setRemove(false);
    if (!photoTypes.includes(file.type) || file.size > 8 * 1024 * 1024) {
      setError("Choose a JPG, PNG, GIF or WebP image under 8 MB.");
      return;
    }
    setWorking(true);
    try { change(await resizeImage(file)); }
    catch { setError("Could not read this image. Choose a different file."); }
    finally { setWorking(false); }
  }

  return <Panel title="Profile picture">
    <div className="wp-picture-controls">
      <div className="wp-picture-preview" aria-label={picture ? "Current profile picture" : "Profile mark"} role="img">
        <ProfileAvatar picture={picture} mark={mark} isDM={isDM}/>
      </div>
      <div>
        <input ref={picker} type="file" accept={photoTypes.join(",")} hidden onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}/>
        <div className="wp-compact-actions">
          <Action secondary disabled={working} onClick={() => picker.current?.click()}><Upload size={15} aria-hidden="true"/>
            {working ? "Preparing picture…" : picture ? "Replace picture" : "Upload picture"}
          </Action>
          {picture && <Action secondary disabled={working} onClick={() => {
            if (!remove) setRemove(true);
            else { change(undefined); setRemove(false); setError(""); }
          }}>{remove ? "Confirm removal" : "Remove picture"}</Action>}
        </div>
        <p className="wp-help">JPG, PNG, GIF or WebP, up to 8 MB.</p>
        {error && <p role="alert" className="wp-form-error">{error}</p>}
      </div>
    </div>
  </Panel>;
}
