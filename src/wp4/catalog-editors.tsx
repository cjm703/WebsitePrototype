import { useMemo, useState } from "react";
import { DMItemManagerSection } from "@wp4-editor/items";
import { DMCardManagerSection } from "@wp4-editor/cards";
import type { TagDefinition } from "../app/components/types";
import { editorPlayers, managedCards, managedItems, replaceManagedCards, replaceManagedItems } from "./editor-runtime/catalog";
import { saveEditorChanges } from "./editor-runtime/connection";
import { editorTrees, replaceEditorTrees } from "./editor-runtime/trees";
import { EditorWorkspace } from "./editor-workspace";
import type { Campaign } from "./model";
import { Notice } from "./ui";
import { choicesFrom } from "./workspace";

const saveTags = (key: "itemTags" | "cardTags", next: TagDefinition[]) =>
  saveEditorChanges(state => ({ ...state, editorLibrary: { ...state.editorLibrary, [key]: next } }));

type Field = { label: string; name: string; max?: number; step?: string; limit?: number; options?: { value: string; label: string }[]; initial?: string };

function CampaignFields({ title, values, fields, update }: { title: string; values: Record<string, string>; fields: Field[]; update: (key: string, value: string) => void }) {
  return <fieldset className="wp-editor-fields"><legend>{title}</legend><div className="wp-form-grid">
    {fields.map(({ label, name, max, step, limit, options, initial }) => {
      const value = values[name] ?? initial ?? "";
      return <label className="wp-field" key={name}><span>{label}</span>
        {options ? <select value={value} onChange={event => update(name, event.target.value)}>
          {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select> : <input type={max === undefined ? "text" : "number"} value={value} min={0} max={max} step={step ?? "1"} maxLength={limit}
          onChange={event => update(name, event.target.value)}/>}
      </label>;
    })}
  </div></fieldset>;
}

export function ItemWorkspace({ campaign, shopId }: { campaign: Campaign; shopId?: string }) {
  const players = useMemo(() => editorPlayers(campaign.characters), [campaign.characters]);
  const rows = useMemo(() => managedItems(campaign), [campaign]);
  const visible = shopId === undefined ? rows : rows.filter(row => (row.campaignFields?.shop === "-" ? "" : row.campaignFields?.shop) === shopId);
  const fields: Field[] = [
    { label: "Price in gold", name: "price", max: 1000000000, step: ".01" },
    { label: "Market stock", name: "stock", max: 1000000 },
    { label: "Shop", name: "shop", initial: shopId || "-", options: [{ value: "-", label: "General stock" }, ...choicesFrom(campaign.shops)] },
    { label: "Defense bonus", name: "armor", max: 999 },
    { label: "Damage or effect", name: "damage", limit: 120 },
    { label: "Equipped effect", name: "effect", initial: "-", options: [{ value: "-", label: "No effect" }, ...choicesFrom(campaign.effects)] },
    { label: "Image", name: "image", initial: "-", options: [{ value: "-", label: "No image" }, ...choicesFrom(campaign.images)] },
  ];
  return <EditorWorkspace type="items">
    <DMItemManagerSection players={players} managedItems={visible} itemTags={campaign.editorLibrary?.itemTags ?? []}
      onPersistItems={next => saveEditorChanges(state => {
        const outside = shopId === undefined ? [] : rows.filter(row => !visible.includes(row));
        return replaceManagedItems(state, [...outside, ...next], rows, shopId);
      })}
      onPersistTags={tags => saveTags("itemTags", tags)}
      renderCampaignFields={(item, update) => <CampaignFields title="Campaign and shop" values={item.campaignFields ?? {}} fields={fields} update={update}/>}/>
  </EditorWorkspace>;
}

export function CardWorkspace({ campaign }: { campaign: Campaign }) {
  const [error, setError] = useState<string | null>(null);
  const players = useMemo(() => editorPlayers(campaign.characters), [campaign.characters]);
  const rows = useMemo(() => managedCards(campaign), [campaign]);
  const trees = useMemo(() => editorTrees(campaign), [campaign]);
  const fields: Field[] = [
    { label: "Range", name: "range", limit: 120 }, { label: "Roll expression", name: "roll", limit: 40 },
    { label: "Image", name: "image", initial: "-", options: [{ value: "-", label: "No image" }, ...choicesFrom(campaign.images)] },
  ];
  return <EditorWorkspace type="cards">
    {error && <Notice>{error}</Notice>}
    <DMCardManagerSection players={players} managedCards={rows} cardTags={campaign.editorLibrary?.cardTags ?? []} nodeTrees={trees} setDmError={setError}
      onPersistCards={next => saveEditorChanges(state => replaceManagedCards(state, next, rows))}
      onPersistNodeTrees={next => saveEditorChanges(state => replaceEditorTrees(state, next))} persistNodePlacementWithCard
      onPersistTags={tags => saveTags("cardTags", tags)}
      renderCampaignFields={(card, update) => <CampaignFields title="Campaign details" values={card.campaignFields ?? {}} fields={fields} update={update}/>}/>
  </EditorWorkspace>;
}
