import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router";
import { putRecord, type Effect } from "./campaign-model";
import { EntityManager, PageActions, SetupLink, type FormField, type PageProps } from "./ui";
import { SubTabs } from "./workspace";

const ItemWorkspace = lazy(() => import("./catalog-editors").then(module => ({ default: module.ItemWorkspace })));
const CardWorkspace = lazy(() => import("./catalog-editors").then(module => ({ default: module.CardWorkspace })));

export function Library({ campaign, update, cardsOnly = false }: PageProps & { cardsOnly?: boolean }) {
  const [params, setParams] = useSearchParams();
  const tab = cardsOnly || params.get("tab") === "abilities" ? "Cards" : params.get("tab") === "effects" ? "Status effects" : "Items";
  const requestedShop = params.get("shop");
  const shopId = requestedShop === "" || campaign.shops.some(row => row.id === requestedShop) ? requestedShop : null;
  const effectFields: FormField[] = [
    { key: "name", label: "Name", required: true },
    { key: "duration", label: "Duration note", maxLength: 120 },
    { key: "description", label: "Description and rules", type: "textarea" },
  ];
  return <>
    {!cardsOnly && <SubTabs label="Content library" options={["Items", "Cards", "Status effects"]} value={tab} onChange={value =>
      setParams({ tab: value === "Items" ? "items" : value === "Cards" ? "abilities" : "effects" })}/>}
    {tab === "Items" && shopId !== null && <PageActions><SetupLink to={`/interface/commerce?shop=${encodeURIComponent(shopId)}`}>Back to shop</SetupLink></PageActions>}
    <Suspense fallback={<p className="wp-help">Loading editor…</p>}>
      {tab === "Items" && <ItemWorkspace key={shopId ?? "all"} campaign={campaign} shopId={shopId ?? undefined}/>}
      {tab === "Cards" && <CardWorkspace campaign={campaign}/>}
    </Suspense>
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
