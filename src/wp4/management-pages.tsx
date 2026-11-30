import { useState } from "react";
import { useSearchParams } from "react-router";
import { putRecord, talentCardIds, type Ability, type Effect, type Item } from "./campaign-model";
import { EntityManager, PageActions, SetupLink, gold, type FormField, type PageProps } from "./ui";
import { SubTabs, choicesFrom } from "./workspace";

export function Library({ campaign, update, cardsOnly = false }: PageProps & { cardsOnly?: boolean }) {
  const [params, setParams] = useSearchParams();
  const tab = cardsOnly || params.get("tab") === "abilities" ? "Cards" : params.get("tab") === "effects" ? "Status effects" : "Items";
  const requestedShop = params.get("shop");
  const shopId = requestedShop === "" || campaign.shops.some(row => row.id === requestedShop) ? requestedShop : null;
  const imageOptions = [{ value: "", label: "No image" }, ...choicesFrom(campaign.images)];
  const itemFields: FormField[] = [
    { key: "name", label: "Name", required: true },
    { key: "category", label: "Category", maxLength: 120 },
    { key: "rarity", label: "Rarity", maxLength: 120 },
    { key: "price", label: "Price in gold", type: "number", step: "0.01" },
    { key: "weight", label: "Weight", type: "number", step: "0.01" },
    { key: "stock", label: "Market stock", type: "number", max: 1000000 },
    { key: "damage", label: "Damage or effect", maxLength: 120 },
    { key: "armor", label: "Defense bonus", type: "number", max: 999 },
    { key: "shopId", label: "Shop", type: "select", default: shopId ?? "", options: [{ value: "", label: "General stock" }, ...choicesFrom(campaign.shops)] },
    { key: "effectId", label: "Equipped effect", type: "select", options: [{ value: "", label: "No effect" }, ...choicesFrom(campaign.effects)] },
    { key: "imageId", label: "Image", type: "select", options: imageOptions },
    { key: "description", label: "Description and rules", type: "textarea" },
  ];
  const cardFields: FormField[] = [
    { key: "name", label: "Name", required: true },
    { key: "kind", label: "Card list or type", maxLength: 120 },
    { key: "cost", label: "Action or resource cost", maxLength: 120 },
    { key: "range", label: "Range", maxLength: 120 },
    { key: "roll", label: "Roll expression", maxLength: 40, help: "Optional dice expression, such as 2d6+1." },
    { key: "imageId", label: "Image", type: "select", options: imageOptions },
    { key: "description", label: "Description and rules", type: "textarea" },
  ];
  const effectFields: FormField[] = [
    { key: "name", label: "Name", required: true },
    { key: "duration", label: "Duration note", maxLength: 120 },
    { key: "description", label: "Description and rules", type: "textarea" },
  ];
  return <>
    {!cardsOnly && <SubTabs label="Content library" options={["Items", "Cards", "Status effects"]} value={tab} onChange={value =>
      setParams({ tab: value === "Items" ? "items" : value === "Cards" ? "abilities" : "effects" })}/>}
    {tab === "Items" && shopId !== null && <PageActions><SetupLink to={`/interface/commerce?shop=${encodeURIComponent(shopId)}`}>Back to shop</SetupLink></PageActions>}
    {tab === "Items" && <EntityManager<Item> key={`items-${shopId ?? "all"}`} title="Items" singular="item" rows={shopId === null ? campaign.items : campaign.items.filter(row => row.shopId === shopId)} fields={itemFields}
      save={row => update(state => ({ ...state, items: putRecord(state.items, row) }))}
      remove={row => update(state => {
        if (state.holdings.some(holding => holding.itemId === row.id) ||
          state.recipes.some(recipe => recipe.outputId === row.id || recipe.ingredients.some(part => part.itemId === row.id)) ||
          state.salvageRules.some(rule => rule.itemId === row.id || rule.outputId === row.id)) {
          throw new Error("Remove this item's inventory, recipe, and salvage references first.");
        }
        return { ...state, items: state.items.filter(item => item.id !== row.id) };
      })}
      describe={row => <p>{[row.category, row.rarity, gold(row.price), `${row.stock} in stock`].filter(Boolean).join(" · ")}<br/>{row.description}</p>}/>}
    {tab === "Cards" && <EntityManager<Ability> key="cards" title="Cards" singular="card" rows={campaign.abilities} fields={cardFields}
      save={row => update(state => ({ ...state, abilities: putRecord(state.abilities, row) }))}
      remove={row => update(state => {
        if (state.assignments.some(assignment => assignment.kind === "ability" && assignment.recordId === row.id) ||
          state.talents.some(talent => talentCardIds(talent).includes(row.id))) throw new Error("Remove this card's assignments and node references first.");
        return { ...state, abilities: state.abilities.filter(card => card.id !== row.id) };
      })}
      describe={row => <p>{[row.kind, row.cost, row.range, row.roll].filter(Boolean).join(" · ")}<br/>{row.description}</p>}/>}
    {tab === "Status effects" && <EntityManager<Effect> key="effects" title="Status effects" singular="status effect" rows={campaign.effects} fields={effectFields}
      save={row => update(state => ({ ...state, effects: putRecord(state.effects, row) }))}
      remove={row => update(state => {
        if (state.assignments.some(assignment => assignment.kind === "effect" && assignment.recordId === row.id) ||
          state.items.some(item => item.effectId === row.id)) throw new Error("Remove this effect from character sheets and items first.");
        return { ...state, effects: state.effects.filter(effect => effect.id !== row.id) };
      })}
      describe={row => <p>{row.duration}<br/>{row.description}</p>}/>}
  </>;
}
