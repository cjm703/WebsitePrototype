import { useState } from "react";
import { Coins, Play } from "lucide-react";
import { buyArcadeProduct, arcadeProducts, type ArcadeProduct } from "./arcade-model";
import { normalizeAppearance } from "./appearance";
import { useWP4Cloud } from "./cloud-context";
import { SETTING } from "./cloud-model";
import { normalizeSoundSettings, profileDecoration, SOUND_EVENTS } from "./customization-model";
import { previewSoundChoice } from "./customization-sounds";
import { HeraldicMark } from "./ledger-ornaments";
import { Action, Panel, type PageProps } from "./ui";
import { SubTabs } from "./workspace";

const categories: ArcadeProduct["type"][] = ["Colors", "Palettes", "Marks", "Sounds"];
const useLabel: Record<ArcadeProduct["type"], string> = {
  Colors: "Use as accent", Palettes: "Apply palette", Marks: "Equip mark", Sounds: "Equip sound",
};

export function ArcadeShop({ campaign, update }: PageProps) {
  const { connection, settings } = useWP4Cloud();
  const [category, setCategory] = useState<string>(categories[0]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const arcade = campaign.arcade;
  const mode = normalizeAppearance(settings[SETTING.appearance]).mode;
  const perform = (action: () => void, success: string) => {
    setMessage(""); setError("");
    try { action(); setMessage(success); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "The shop could not save this change."); }
  };
  const equip = (item: ArcadeProduct) => {
    const current = connection?.read().cloud;
    if (!connection || current?.profileId !== "dm" || !current.campaign.arcade.owned.includes(item.id)) {
      throw new Error("Buy this item before equipping it.");
    }
    if (item.type === "Marks") {
      connection.setSetting(SETTING.profile, { ...profileDecoration(current.settings[SETTING.profile]), mark: item.mark });
    } else if (item.type === "Sounds") {
      const sounds = normalizeSoundSettings(current.settings[SETTING.sound]);
      connection.setSetting(SETTING.sound, { ...sounds, selected: { ...sounds.selected, [item.slot]: item.sound } });
    } else {
      const appearance = normalizeAppearance(current.settings[SETTING.appearance]);
      const mode = appearance.mode;
      const colors = item.type === "Colors" ? { ...appearance[mode], accent: item.color } : { ...item.colors[mode] };
      connection.setSetting(SETTING.appearance, { ...appearance, [mode]: colors });
    }
  };
  return <Panel title="Customization shop" actions={<strong className="wp-arcade-credit-count"><Coins size={17} aria-hidden="true"/>
    {arcade.credits.toLocaleString()} arcade credits
  </strong>}>
    <p className="wp-help">Earn arcade credits by playing games. Items you buy appear in Customization.</p>
    <SubTabs label="Shop categories" options={categories} value={category} onChange={name => {
      setCategory(name); setMessage(""); setError("");
    }}/>
    {message && <p className="wp-help" role="status">{message}</p>}
    {error && <p className="wp-form-error" role="alert">{error}</p>}
    <div className="wp-arcade-products">{arcadeProducts.filter(item => item.type === category).map(item => {
      const owned = arcade.owned.includes(item.id);
      const shades = item.type === "Colors" ? [item.color] : item.type === "Palettes" ?
        [item.colors[mode].background, item.colors[mode].panel, item.colors[mode].accent] : [];
      return <article key={item.id}>
        {shades.length > 0 && <span className="wp-arcade-store-swatch" aria-hidden="true">{shades.map((color, index) =>
          <span key={index} style={{ background: color }}/>,
        )}</span>}
        {item.type === "Marks" && <div className="wp-arcade-product-mark"><HeraldicMark mark={item.mark}/></div>}
        <h3>{item.name}</h3>
        <p className="wp-help">{owned ? "Owned" : item.price === null ? "Earn in Boss Fight" : `${item.price} arcade credits`}
          {item.type === "Sounds" && ` · ${SOUND_EVENTS[item.slot].label}`}
        </p>
        <div className="wp-compact-actions">
          {item.type === "Sounds" && <Action secondary aria-label={`Preview ${item.name}`} onClick={() => {
            const sounds = normalizeSoundSettings(settings[SETTING.sound]);
            const played = previewSoundChoice({ ...sounds, selected: { ...sounds.selected, [item.slot]: item.sound } }, item.slot);
            if (!played) setError("Could not play this sound.");
          }}><Play size={14} aria-hidden="true"/>Preview</Action>}
          {owned ? <Action secondary aria-label={`${useLabel[item.type]} ${item.name}`} onClick={() => perform(() => equip(item), `Applied ${item.name}.`)}>
            {useLabel[item.type]}
          </Action> : item.price !== null && <Action aria-label={`Buy ${item.name}`} disabled={arcade.credits < item.price}
            onClick={() => perform(() => update(current => ({ ...current, arcade: buyArcadeProduct(current.arcade, item.id) })), `Purchased ${item.name}.`)}>
            Buy
          </Action>}
        </div>
      </article>;
    })}</div>
  </Panel>;
}
