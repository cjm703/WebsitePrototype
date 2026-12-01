import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Coins, Minus, Plus, ShoppingCart, Store } from "lucide-react";
import { rarityTone } from "./appearance";
import { balance, cartLineTotal, putRecord, shopTradingStatus, type CartLine, type Item, type Shop } from "./campaign-model";
import { useWP4Cloud } from "./cloud-context";
import { normalizeCart, SETTING } from "./cloud-model";
import { playWP4Sound } from "./customization-sounds";
import { accountOptions, receiptPath, type CommerceProps } from "./economy-pages";
import { id } from "./model";
import { TREASURY } from "./navigation";
import { Action, CharacterSelect, EditorDialog, EmptyState, ModalFrame, Notice, gold, type FormField } from "./ui";
import { FilterInput, FilterSelect, matchesSearch, optionList } from "./workspace";

const marketPath = "/interface/commerce";
const generalShop: Shop = { id: "", name: "General stock", keeper: "", location: "", description: "" };
const shopPath = (shopId: string) => `${marketPath}?shop=${encodeURIComponent(shopId)}`;
const shopFields: FormField[] = [
  { key: "name", label: "Shop name", required: true },
  { key: "category", label: "Shop category", maxLength: 120 },
  { key: "keeper", label: "Shopkeeper", maxLength: 120 },
  { key: "location", label: "Location" },
  { key: "status", label: "Default trading status", type: "select", options: optionList("Open", "Closed"), default: "Open" },
  { key: "description", label: "Description", type: "textarea" },
];

export function Market(props: CommerceProps) {
  const { campaign, update, isDM, profileId } = props;
  const { connection, settings } = useWP4Cloud();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Shop | "new" | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [receiptHref, setReceiptHref] = useState("");
  const [account, setAccount] = useState(() => isDM ? "" : profileId || "");
  const [recipient, setRecipient] = useState("");
  const attemptedCheckout = useRef<{ details: string; receiptId: string }>(null);
  const cart = normalizeCart(settings[SETTING.cart]);
  const setCart = (change: (lines: CartLine[]) => CartLine[]) => {
    if (!connection) return;
    const current = normalizeCart(connection.read().cloud?.settings[SETTING.cart]);
    const next = change(current);
    if (next !== current) connection.setSetting(SETTING.cart, next);
  };
  const requestedShop = params.get("shop");
  const shop = requestedShop === "" ? generalShop : campaign.shops.find(row => row.id === requestedShop);
  const featuredItem = params.get("item") ?? "";
  const shopOpen = !shop || isDM || shopTradingStatus(shop, profileId) === "Open";
  const generalStock = campaign.items.some(row => !row.shopId && (!row.editor?.duplicatedFrom || row.stock > 0));
  const listings = generalStock ? [...campaign.shops, generalShop] : campaign.shops;
  const itemCount = cart.reduce((total, row) => total + row.quantity, 0);
  const characterId = isDM ? (campaign.characters.find(row => row.id === recipient) ?? campaign.characters[0])?.id || "" : profileId || "";
  const cartQuantity = (itemId: string) => cart.find(row => row.itemId === itemId)?.quantity ?? 0;
  const addItem = (item: Item) => {
    setCart(current => {
      const line = current.find(row => row.itemId === item.id);
      if (!shopOpen || (line?.quantity ?? 0) >= item.stock || (!line && current.length >= 500)) return current;
      return line ? current.map(row => row.itemId === item.id ? { ...row, shopId: item.shopId, quantity: row.quantity + 1 } : row) :
        [...current, { shopId: item.shopId, itemId: item.id, quantity: 1 }];
    });
    setReceiptHref("");
    setMessage(`${item.name} added to the cart.`);
  };
  const accounts = accountOptions(props);
  const activeAccount = accounts.some(row => row.value === account) ? account : "";
  return <>
    <div className="wp-commerce-bar">
      <div>
        {shop && <Link className="wp-inline-link" to={marketPath}>Back to shops</Link>}
        <h2>{shop ? shop.name : "Shop Directory"}</h2>
      </div>
      <div className="wp-compact-actions">
        <Link className="wp-button secondary" to={TREASURY} aria-label="Open treasury"><Coins size={15}/> {gold(balance(campaign, isDM ? "" : profileId))}</Link>
        <Action secondary onClick={() => setCartOpen(true)}><ShoppingCart size={16}/> Cart <span className="wp-cart-count">{itemCount}</span></Action>
        {isDM && !shop && <Action onClick={() => setEditing("new")}>New shop</Action>}
      </div>
    </div>
    {message && <div className="wp-commerce-feedback" role="status">{message}{receiptHref && <> <Link className="wp-inline-link" to={receiptHref}>View receipt</Link></>}</div>}
    {shop ? shopOpen ? <Storefront key={`${shop.id}:${featuredItem}`} campaign={campaign} shop={shop} isDM={isDM}
      profileId={profileId} featuredItem={featuredItem} edit={() => setEditing(shop)} addItem={addItem} cartQuantity={cartQuantity}/> :
      <EmptyState title="Shop closed">This shop is closed to your character.</EmptyState> : <>
      <div className="wp-commerce-filters"><FilterInput label="Find a shop" value={query} onChange={setQuery}/>
        {isDM && <Link className="wp-inline-link" to="/interface/dm-area/library">Manage stock</Link>}
      </div>
      <ShopDirectory listings={listings} query={query} campaign={campaign} isDM={isDM} profileId={profileId}/>
    </>}
    {editing && <EditorDialog title={editing === "new" ? "New shop" : "Shop settings"} record={editing === "new" ? {} : editing}
      fields={shopFields} close={() => setEditing(null)} save={(value, form) => {
        const data = new FormData(form);
        const activeIds = new Set(campaign.characters.map(row => row.id));
        const playerAccess = editing === "new" ? [] : (editing.playerAccess ?? []).filter(row => !activeIds.has(row.characterId));
        for (const character of campaign.characters) {
          const status = data.get(`access:${character.id}`);
          if (status === "Open" || status === "Closed") playerAccess.push({ characterId: character.id, status });
        }
        const record = { ...value, id: editing === "new" ? id() : editing.id, playerAccess } as Shop;
        update(state => ({ ...state, shops: putRecord(state.shops, record) }));
        setParams({ shop: record.id });
      }} remove={editing === "new" ? undefined : () => {
        update(state => {
          if (state.items.some(row => row.shopId === editing.id)) throw new Error("Move this shop's stock before deleting the shop.");
          return { ...state, shops: state.shops.filter(row => row.id !== editing.id) };
        });
        setParams({});
      }}>
      <fieldset className="wp-form-choices wp-shop-access wide">
        <legend>Player access</legend>
        <p className="wp-help">Use Default to follow the shop status. Choose Open or Closed for an individual character.</p>
        <div>{campaign.characters.map(character => <label className="wp-field" key={character.id}>
          <span>{character.name}</span>
          <select name={`access:${character.id}`} aria-label={`Trading access for ${character.name}`}
            defaultValue={editing === "new" ? "Default" : editing.playerAccess?.find(row => row.characterId === character.id)?.status ?? "Default"}>
            {["Default", "Open", "Closed"].map(status => <option key={status}>{status}</option>)}
          </select>
        </label>)}</div>
      </fieldset>
    </EditorDialog>}
    {cartOpen && <CartDrawer {...props} cart={cart} account={activeAccount} setAccount={setAccount} characterId={characterId}
      setRecipient={setRecipient} close={() => setCartOpen(false)} changeQuantity={(itemId, quantity) => setCart(lines => quantity <= 0 ?
        lines.filter(row => row.itemId !== itemId) : lines.map(row => row.itemId === itemId ? { ...row, quantity } : row))}
      checkout={async () => {
        if (!connection) throw new Error("WP4 is unavailable.");
        const details = JSON.stringify([characterId, cart, activeAccount]);
        if (attemptedCheckout.current?.details !== details) attemptedCheckout.current = { details, receiptId: id() };
        const { receiptId } = attemptedCheckout.current;
        const result = await connection.command({ kind: "checkout", characterId, cart, account: activeAccount, receiptId });
        const receipt = result.campaign.receipts.find(row => row.id === receiptId);
        if (!receipt) throw new Error("WP4 could not confirm this purchase. Try again.");
        attemptedCheckout.current = null;
        setCartOpen(false);
        setMessage(`Purchase complete. Paid ${gold(receipt.total)}.`);
        setReceiptHref(receiptPath(receiptId, Boolean(isDM && activeAccount)));
        playWP4Sound(connection.read().cloud?.settings[SETTING.sound], "successChime");
      }}/>}
  </>;
}

function ShopDirectory({ listings, query, campaign, isDM, profileId }: Pick<CommerceProps, "campaign" | "isDM" | "profileId"> & { listings: Shop[]; query: string }) {
  const shops = listings.filter(row => matchesSearch(query, row.name, row.keeper, row.location, row.description, row.category));
  const group = (shop: Shop) => shop.category || "Shops";
  const groups = [...new Set(shops.map(group))].sort();
  if (!shops.length) return <EmptyState title={listings.length ? "No matching shops" : "No shops yet"}>
    {listings.length ? "Try another shop name or location." : "Shops appear here when the DM adds them."}
  </EmptyState>;
  return <div className="wp-shop-groups">{groups.map(name => <section className="wp-shop-group" key={name}>
    {(groups.length > 1 || name !== "Shops") && <h3>{name}</h3>}
    <div className="wp-shop-directory">{shops.filter(shop => group(shop) === name).map(shop => {
      const count = campaign.items.filter(row => row.shopId === shop.id && row.stock > 0).length;
      const status = shopTradingStatus(shop, isDM ? "" : profileId);
      return <Link className="wp-panel wp-shop-card" to={shopPath(shop.id)} key={shop.id}>
        <div><Store size={23} aria-hidden="true"/><span className="wp-shop-status" data-closed={status === "Closed"}>{status}{isDM && shop.playerAccess?.length ? " by default" : ""}</span></div>
        <h3>{shop.name}</h3>
        {[shop.keeper, shop.location].some(Boolean) && <p className="wp-help">{[shop.keeper, shop.location].filter(Boolean).join(" · ")}</p>}
        {shop.description && <p className="wp-excerpt">{shop.description}</p>}
        {(status === "Open" || isDM) && <p className="wp-shop-card-footer">{count} {count === 1 ? "item" : "items"} in stock</p>}
      </Link>;
    })}</div>
  </section>)}</div>;
}

function Storefront({ campaign, shop, isDM, profileId, edit, featuredItem, addItem, cartQuantity }: Pick<CommerceProps, "campaign" | "isDM" | "profileId"> & {
  shop: Shop; featuredItem: string; edit: () => void; addItem: (item: Item) => void; cartQuantity: (id: string) => number;
}) {
  const [category, setCategory] = useState<string | null>(null);
  const stock = campaign.items.filter(row => row.shopId === shop.id && (!row.editor?.duplicatedFrom || row.stock > 0));
  const [query, setQuery] = useState(() => stock.find(row => row.id === featuredItem)?.name ?? "");
  const [rarity, setRarity] = useState("");
  const [sort, setSort] = useState("Name");
  const status = shopTradingStatus(shop, isDM ? "" : profileId);
  const categories = [...new Set(stock.map(row => row.category))].sort();
  const rarities = [...new Set(stock.map(row => row.rarity).filter(Boolean))].sort();
  const items = stock.filter(row => (category === null || row.category === category) && (!rarity || row.rarity === rarity) &&
    matchesSearch(query, row.name, row.category, row.description))
    .sort((a, b) => (sort === "Lowest price" ? a.price - b.price : sort === "Highest price" ? b.price - a.price : 0) || a.name.localeCompare(b.name));
  return <div className="wp-storefront">
    <aside className="wp-panel wp-shop-information" aria-label="Shop information">
      <h3>Shop information</h3>
      <p className="wp-shop-status" data-closed={status === "Closed"}>{status}{isDM && shop.playerAccess?.length ? " by default" : ""}</p>
      <dl className="wp-workspace-details">
        {shop.keeper && <><dt>Shopkeeper</dt><dd>{shop.keeper}</dd></>}
        {shop.location && <><dt>Location</dt><dd>{shop.location}</dd></>}
        {shop.category && <><dt>Category</dt><dd>{shop.category}</dd></>}
      </dl>
      {shop.description && <p className="wp-preserve-text">{shop.description}</p>}
      {isDM && <div className="wp-compact-actions">
        {shop.id && <Action secondary onClick={edit}>Shop settings</Action>}
        <Link className="wp-inline-link" to={`/interface/dm-area/library?shop=${encodeURIComponent(shop.id)}`}>Manage stock</Link>
      </div>}
    </aside>
    <div className="wp-shop-stock">
      <div className="wp-shop-categories" role="group" aria-label="Item categories">
        {[null, ...categories].map(value => <button type="button" aria-pressed={category === value} key={value ?? "all-items"} onClick={() => setCategory(value)}>
          {value === null ? "All items" : value || "Uncategorized"} <span>{value === null ? stock.length : stock.filter(item => item.category === value).length}</span>
        </button>)}
      </div>
      <div className="wp-commerce-filters">
        <FilterInput label="Search shop inventory" value={query} onChange={setQuery}/>
        <FilterSelect label="Rarity" value={rarity} onChange={setRarity} options={[{ value: "", label: "All rarities" }, ...optionList(...rarities)]}/>
        <FilterSelect label="Sort" value={sort} onChange={setSort} options={optionList("Name", "Lowest price", "Highest price")}/>
      </div>
      {items.length ? <div className="wp-shop-directory wp-storefront-stock">{items.map(item => {
        const image = campaign.images.find(row => row.id === item.imageId);
        const selected = cartQuantity(item.id);
        return <article className="wp-panel wp-stock-card" key={item.id}>
          {image && <figure><img className="wp-workspace-thumbnail" src={image.source} alt={image.name}/>{image.credit && <figcaption>{image.credit}</figcaption>}</figure>}
          <h3>{item.name}</h3>
          <p className="wp-help">{item.category}{item.category && item.rarity && " · "}{item.rarity &&
            <span data-wp-rarity={rarityTone(item.rarity)}>{item.rarity}</span>}</p>
          {item.description && <p className="wp-preserve-text">{item.description}</p>}
          <div className="wp-market-price"><strong>{gold(item.price)}</strong><span>{item.stock ? `${item.stock} in stock` : "Out of stock"}</span></div>
          <Action secondary disabled={item.stock <= selected} onClick={() => addItem(item)}>Add to cart{selected > 0 && ` · ${selected} in cart`}</Action>
        </article>;
      })}</div> : <EmptyState title={stock.length ? "No matching items" : "No items listed"}>{stock.length ? "Try another filter." : "Stock for this shop will appear here."}</EmptyState>}
    </div>
  </div>;
}

function CartDrawer(props: CommerceProps & {
  cart: CartLine[]; account: string; setAccount: (account: string) => void; characterId: string;
  setRecipient: (id: string) => void; close: () => void; changeQuantity: (id: string, quantity: number) => void;
  checkout: () => Promise<void>;
}) {
  const { campaign, cart, account, setAccount, characterId, setRecipient, close, changeQuantity, checkout, isDM } = props;
  const { partyBalance } = useWP4Cloud();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lines = cart.map(line => ({
    ...line,
    item: campaign.items.find(row => row.id === line.itemId && row.shopId === line.shopId),
    shop: line.shopId ? campaign.shops.find(row => row.id === line.shopId) : generalShop,
  })).map(row => ({ ...row, closed: !row.shop || shopTradingStatus(row.shop, characterId) === "Closed" }));
  const unavailable = lines.some(row => row.closed || !row.item || row.item.stock < row.quantity);
  const total = lines.reduce((sum, row) => sum + Math.round(cartLineTotal(row.item?.price ?? 0, row.quantity) * 100), 0) / 100;
  const available = account ? balance(campaign, account) : partyBalance ?? balance(campaign);
  return <ModalFrame title="Shopping cart" close={close} className="wp-cart-drawer">
    <div className="wp-cart-contents">
      {lines.length ? <ul className="wp-cart-lines">{lines.map(row => <li key={row.itemId}>
        <div><strong>{row.item?.name ?? "Unavailable item"}</strong><p className="wp-help">{row.shop?.name || "Unavailable shop"}</p></div>
        <strong>{row.item ? gold(cartLineTotal(row.item.price, row.quantity)) : "—"}</strong>
        <div className="wp-compact-actions">
          <Action secondary disabled={busy} aria-label={`Decrease ${row.item?.name ?? "item"} quantity`} onClick={() => changeQuantity(row.itemId, row.quantity - 1)}><Minus size={14}/></Action>
          <span aria-label="Quantity">{row.quantity}</span>
          <Action secondary aria-label={`Increase ${row.item?.name ?? "item"} quantity`} disabled={busy || !row.item || row.item.stock <= row.quantity || row.closed} onClick={() => changeQuantity(row.itemId, row.quantity + 1)}><Plus size={14}/></Action>
          <button type="button" className="wp-text-button" disabled={busy} onClick={() => changeQuantity(row.itemId, 0)}>Remove</button>
        </div>
        {row.shop && row.closed && <p className="wp-help">Shop closed to this character.</p>}
        {row.item && row.item.stock < row.quantity && <p className="wp-help">Only {row.item.stock} left in stock.</p>}
      </li>)}</ul> : <p className="wp-help">Your cart is empty.</p>}
      {error && <Notice>{error}</Notice>}
    </div>
    <div className="wp-cart-checkout">
      <FilterSelect label="Pay from" value={account} onChange={setAccount} options={accountOptions(props)}/>
      {isDM && <CharacterSelect campaign={campaign} label="Recipient" value={characterId} onChange={setRecipient}/>}
      <dl className="wp-workspace-details"><dt>Available</dt><dd>{gold(available)}</dd><dt>Total</dt><dd><strong>{gold(total)}</strong></dd></dl>
      {total > available && <p className="wp-help">You need {gold(total - available)} more.</p>}
      <Action disabled={busy || !cart.length || unavailable || !characterId} onClick={async () => {
        setBusy(true);
        setError("");
        try { await checkout(); }
        catch (error) { setError((error as Error).message); }
        finally { setBusy(false); }
      }}>{busy ? "Checking out…" : "Checkout"}</Action>
    </div>
  </ModalFrame>;
}
