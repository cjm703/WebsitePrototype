import { useState } from "react";
import { craft, putRecord, salvage, type Recipe, type SalvageRule, type WorkOrder } from "./campaign-model";
import { id } from "./model";
import { Action, EditorDialog, EmptyState, EntityManager, Notice, PageActions, Panel, SetupLink, dateLabel, gold, localDate, type PageProps } from "./ui";
import { FilterInput, IndexButton, MissingCharacter, PersonalIdentity, SubTabs, Workspace, choicesFrom, matchesSearch, usePersonalCharacter, type Role } from "./workspace";

export function Workshop(props: PageProps & Role & { management?: boolean }) {
  const { character, chooseCharacter } = usePersonalCharacter(props.campaign, props);
  if (props.management) return <WorkshopDesk key="management" {...props}/>;
  if (!character) return <MissingCharacter isDM={props.isDM}/>;
  return <>
    <PersonalIdentity {...props} character={character} chooseCharacter={chooseCharacter}/>
    <WorkshopDesk key={character.id} {...props} characterId={character.id}/>
  </>;
}

function WorkshopDesk(props: PageProps & Role & { management?: boolean; characterId?: string }) {
  const { management } = props;
  const tabs = management ? ["Blueprints", "Salvage rules", "Work orders"] : ["Builds", "Owned Parts", "Salvage"];
  const [tab, setTab] = useState(tabs[0]);
  return <>
    <SubTabs label="Workshop tools" options={tabs} value={tab} onChange={setTab}/>
    {(tab === "Blueprints" || tab === "Builds") && <Builds {...props}/>}
    {tab === "Work orders" && <WorkOrders {...props}/>}
    {tab === "Owned Parts" && <OwnedParts {...props} characterId={props.characterId!}/>}
    {(tab === "Salvage rules" || tab === "Salvage") && <SalvageDesk {...props}/>}
  </>;
}

function Builds({ campaign, update, management, characterId = "" }: PageProps & { management?: boolean; characterId?: string }) {
  const [tab, setTab] = useState("Blueprints");
  const [editing, setEditing] = useState<Recipe | "new" | null>(null);
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const recipes = campaign.recipes.filter(row => matchesSearch(query, row.name, row.description));
  const recipe = recipes.find(row => row.id === selected) ?? recipes[0];
  const itemName = (itemId: string) => campaign.items.find(row => row.id === itemId)?.name ?? "Unavailable item";
  const order = (status: WorkOrder["status"]) => ({ id: id(), characterId, recipeId: recipe.id, name: recipe.name, status, date: localDate() });
  const make = (complete: boolean) => {
    try {
      update(state => {
        if (!state.characters.some(row => row.id === characterId) || !state.recipes.some(row => row.id === recipe.id)) throw new Error("Select an available character and blueprint.");
        const next = complete ? craft(state, characterId, recipe.id) : state;
        return { ...next, workOrders: [...next.workOrders, order(complete ? "Complete" : "In progress")] };
      });
      setMessage(complete ? `Crafted ${recipe.quantity} × ${itemName(recipe.outputId)}.` : `Started ${recipe.name}.`);
      setTab(complete ? "Completed" : "In Progress");
    } catch (error) {
      setMessage((error as Error).message);
    }
  };
  return <>
    {!management && <SubTabs label="Build stages" options={["Blueprints", "In Progress", "Completed"]} value={tab} onChange={setTab}/>}
    {message && <Notice>{message}</Notice>}
    {tab !== "Blueprints" ? <WorkOrders campaign={campaign} update={update} characterId={characterId} completed={tab === "Completed"}/> :
      <Workspace sidebar={<Panel title="Blueprints">
        <FilterInput label="Search blueprints" value={query} onChange={setQuery}/>
        <div className="wp-index-list">{recipes.map(row => <IndexButton key={row.id} selected={recipe?.id === row.id} onClick={() => setSelected(row.id)}>{row.name}</IndexButton>)}</div>
        {management && <><Action disabled={!campaign.items.length} onClick={() => setEditing("new")}>New blueprint</Action>
          {!campaign.items.length && <SetupLink to="/interface/dm-area/library">Add items to the library</SetupLink>}
        </>}
      </Panel>}>
        {recipe ? <Panel title={recipe.name} actions={management && <Action secondary onClick={() => setEditing(recipe)}>Edit blueprint</Action>}>
          <p className="wp-preserve-text">{recipe.description}</p>
          <dl className="wp-workspace-details">
            <dt>Produces</dt><dd>{recipe.quantity} × {itemName(recipe.outputId)}</dd>
            <dt>Cost</dt><dd>{gold(recipe.gold)}</dd>
          </dl>
          <h3>Materials</h3>
          {recipe.ingredients.length ? <ul className="wp-materials">{recipe.ingredients.map((part, index) => {
            const available = campaign.holdings.filter(row => row.characterId === characterId && row.itemId === part.itemId).reduce((sum, row) => sum + row.quantity, 0);
            return <li key={index}><span>{itemName(part.itemId)}</span><strong>{management ? part.quantity : `${available} / ${part.quantity}`}</strong></li>;
          })}</ul> : <p className="wp-help">No materials required.</p>}
          {!management && <PageActions><Action onClick={() => make(false)}>Start build</Action><Action secondary onClick={() => make(true)}>Craft now</Action></PageActions>}
        </Panel> : <EmptyState title={campaign.recipes.length ? "No matching blueprints" : "No blueprints yet"}>{campaign.recipes.length ? "Try a different search." : "Blueprints list the materials, cost, and output for a build."}</EmptyState>}
      </Workspace>}
    {editing && <RecipeEditor recipe={editing} campaign={campaign} close={() => setEditing(null)} save={row => {
      update(state => {
        if (!state.items.some(item => item.id === row.outputId) || row.ingredients.some(part => !state.items.some(item => item.id === part.itemId))) throw new Error("Choose available items for the output and materials.");
        return { ...state, recipes: putRecord(state.recipes, row) };
      });
      setQuery("");
      setSelected(row.id);
    }} remove={editing === "new" ? undefined : () => update(state => {
      if (state.workOrders.some(row => row.recipeId === editing.id && row.status === "In progress")) throw new Error("Finish or cancel in-progress builds for this blueprint first.");
      return { ...state, recipes: state.recipes.filter(row => row.id !== editing.id) };
    })}/>}
  </>;
}

function RecipeEditor({ recipe, campaign, save, remove, close }: {
  recipe: Recipe | "new"; campaign: PageProps["campaign"]; save: (recipe: Recipe) => void; remove?: () => void; close: () => void;
}) {
  const [ingredients, setIngredients] = useState(recipe === "new" ? [] : recipe.ingredients);
  const options = [{ value: "", label: "Choose an item" }, ...choicesFrom(campaign.items)];
  const change = (index: number, value: Partial<Recipe["ingredients"][number]>) => setIngredients(rows => rows.map((row, i) => i === index ? { ...row, ...value } : row));
  return <EditorDialog title={recipe === "new" ? "New blueprint" : "Edit blueprint"} record={recipe === "new" ? {} : recipe} close={close} remove={remove}
    fields={[
      { key: "name", label: "Name", required: true },
      { key: "outputId", label: "Crafted item", type: "select", required: true, options },
      { key: "quantity", label: "Output quantity", type: "number", min: 1, max: 1000000, default: 1, required: true },
      { key: "gold", label: "Gold cost", type: "number", step: "0.01" },
      { key: "description", label: "Build instructions", type: "textarea" },
    ]} save={value => {
      const quantities = new Map<string, number>();
      for (const { itemId, quantity } of ingredients) quantities.set(itemId, (quantities.get(itemId) ?? 0) + quantity);
      if (!value.outputId || quantities.has("") || [...quantities.values()].some(quantity => quantity > 1000000)) {
        throw new Error("Choose an item for every material. Each material can require up to 1,000,000 units.");
      }
      save({ ...value, id: recipe === "new" ? id() : recipe.id, ingredients: [...quantities].map(([itemId, quantity]) => ({ itemId, quantity })) } as Recipe);
    }}>
    <div className="wide">
      <h3>Materials</h3>
      {ingredients.map((row, index) => <div className="wp-recipe-ingredient" key={index}>
        <label className="wp-field"><span>Material {index + 1}</span><select aria-label={`Material ${index + 1}`} value={row.itemId} required onChange={event => change(index, { itemId: event.target.value })}>
          {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select></label>
        <label className="wp-field"><span>Quantity</span><input type="number" min={1} max={1000000} required value={row.quantity || ""} onChange={event => change(index, { quantity: Number(event.target.value) })}/></label>
        <button type="button" className="wp-text-button" onClick={() => setIngredients(rows => rows.filter((_, i) => i !== index))}>Remove</button>
      </div>)}
      <Action secondary onClick={() => setIngredients(rows => [...rows, { itemId: "", quantity: 1 }])}>Add material</Action>
    </div>
  </EditorDialog>;
}

function WorkOrders({ campaign, update, characterId, completed }: PageProps & { characterId?: string; completed?: boolean }) {
  const [message, setMessage] = useState("");
  const [cancel, setCancel] = useState<WorkOrder | null>(null);
  const rows = campaign.workOrders.filter(row => (!characterId || row.characterId === characterId) &&
    (completed === undefined || (row.status === "Complete") === completed)).slice().reverse();
  const finish = (order: WorkOrder) => {
    try {
      update(state => {
        const current = state.workOrders.find(row => row.id === order.id && row.status === "In progress");
        if (!current) throw new Error("This build is no longer in progress.");
        const next = craft(state, current.characterId, current.recipeId);
        return { ...next, workOrders: putRecord(next.workOrders, { ...current, status: "Complete", date: localDate() }) };
      });
      setMessage(`Completed ${order.name}.`);
    } catch (error) {
      setMessage((error as Error).message);
    }
  };
  return <Panel title={completed === true ? "Completed builds" : completed === false ? "Builds in progress" : "Work orders"}>
    {message && <Notice>{message}</Notice>}
    {rows.length ? <ul className="wp-workspace-card-list">{rows.map(row => <li key={row.id}>
      <h3>{row.name}</h3><p className="wp-help">{[campaign.characters.find(record => record.id === row.characterId)?.name, row.status, dateLabel(row.date)].filter(Boolean).join(" · ")}</p>
      {row.status === "In progress" && <div className="wp-compact-actions">
        <Action onClick={() => finish(row)}>Finish build</Action><Action secondary onClick={() => setCancel(row)}>Cancel build</Action>
      </div>}
    </li>)}</ul> : <p className="wp-help">No builds in this list.</p>}
    {completed === false && rows.length > 0 && <p className="wp-help">Finishing a build uses its materials and any gold cost.</p>}
    {cancel && <EditorDialog title="Cancel build" fields={[]} submitLabel="Remove work order" close={() => setCancel(null)} save={() => update(state => ({
      ...state, workOrders: state.workOrders.filter(row => row.id !== cancel.id || row.status === "Complete"),
    }))}><p className="wp-preserve-text wide">{cancel.name}</p></EditorDialog>}
  </Panel>;
}

function OwnedParts({ campaign, characterId }: PageProps & { characterId: string }) {
  const [query, setQuery] = useState("");
  const rows = campaign.holdings.filter(row => row.characterId === characterId).flatMap(holding => {
    const item = campaign.items.find(row => row.id === holding.itemId);
    return item && matchesSearch(query, item.name, item.category) ? [{ holding, item }] : [];
  });
  return <Panel title="Owned Parts">
    <FilterInput label="Search owned parts" value={query} onChange={setQuery}/>
    {rows.length ? <ul className="wp-materials">{rows.map(({ holding, item }) => <li key={holding.id}><span>{item.name}</span><strong>{holding.quantity}</strong></li>)}</ul> : <p className="wp-help">No parts match this list.</p>}
    <SetupLink to={`/interface/personal-files/inventory?character=${encodeURIComponent(characterId)}`}>Open inventory</SetupLink>
  </Panel>;
}

function SalvageDesk({ campaign, update, management, characterId = "" }: PageProps & { management?: boolean; characterId?: string }) {
  const [message, setMessage] = useState("");
  const itemName = (itemId: string) => campaign.items.find(row => row.id === itemId)?.name ?? "Unavailable item";
  const options = [{ value: "", label: "Choose an item" }, ...choicesFrom(campaign.items)];
  const owned = campaign.salvageRules.filter(rule => campaign.holdings.some(row => row.characterId === characterId && row.itemId === rule.itemId));
  if (management) return <>{campaign.items.length < 2 && <SetupLink to="/interface/dm-area/library">Add items to the library</SetupLink>}
    <EntityManager<SalvageRule & { name?: string }> title="Salvage rules" singular="salvage rule" rows={campaign.salvageRules.map(row => ({ ...row, name: itemName(row.itemId) }))} fields={[
      { key: "itemId", label: "Item to consume", type: "select", required: true, options },
      { key: "outputId", label: "Recovered material", type: "select", required: true, options },
      { key: "quantity", label: "Quantity recovered", type: "number", min: 1, max: 1000000, default: 1, required: true },
    ]} save={({ id, itemId, outputId, quantity }) => update(state => {
      if (itemId === outputId || ![itemId, outputId].every(key => state.items.some(row => row.id === key))) throw new Error("Choose two different available items.");
      return { ...state, salvageRules: putRecord(state.salvageRules, { id, itemId, outputId, quantity }) };
    })} remove={row => update(state => ({ ...state, salvageRules: state.salvageRules.filter(rule => rule.id !== row.id) }))}
      describe={row => <p>Recovers {row.quantity} × {itemName(row.outputId)}</p>}/>
  </>;
  return <Panel title="Salvage">
    {message && <Notice>{message}</Notice>}
    {owned.length ? <ul className="wp-workspace-card-list">{owned.map(row => <li key={row.id}>
      <h3>{itemName(row.itemId)}</h3><p className="wp-help">Trades one for {row.quantity} × {itemName(row.outputId)}</p>
      <Action secondary onClick={() => {
        try { update(state => salvage(state, characterId, row.id)); setMessage(`Recovered ${row.quantity} × ${itemName(row.outputId)}.`); }
        catch (error) { setMessage((error as Error).message); }
      }}>Salvage one</Action>
    </li>)}</ul> : <p className="wp-help">You have no parts with a salvage rule.</p>}
  </Panel>;
}
