import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { BookOpen, ClipboardList, MapPin, Search, Store } from "lucide-react";
import { concealedOnMap, shopTradingStatus } from "./campaign-model";
import type { Campaign } from "./model";
import { sessionLogPath, wikiArticlePath } from "./navigation";
import { Action, EmptyState, Panel, dateLabel } from "./ui";
import { SubTabs, type Role } from "./workspace";
import { wikiVisibility } from "./wiki-access";

const categories = ["Wiki articles", "Sessions", "Map locations", "Shop items"] as const;
type Category = typeof categories[number];
type Result = { id: string; title: string; description: string; detail: string; href: string; keywords?: string };
const icons = { "Wiki articles": BookOpen, "Sessions": ClipboardList, "Map locations": MapPin, "Shop items": Store };
const normalize = (text: string) => text.toLocaleLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

function resultGroups(campaign: Campaign, { isDM, profileId }: Role): Record<Category, Result[]> {
  const shops = new Map(campaign.shops.map(shop => [shop.id, shop]));
  return {
    "Wiki articles": campaign.lore.filter(entry => isDM || wikiVisibility(entry, profileId ?? "") === "visible").map(entry => ({
      id: entry.id, title: entry.title, description: entry.summary || entry.subtitle || entry.body, detail: entry.category,
      href: wikiArticlePath(entry.id),
      keywords: `${entry.body} ${campaign.tags.filter(tag => entry.tagIds?.includes(tag.id)).map(tag => tag.name).join(" ")}`,
    })),
    "Sessions": campaign.sessions.map(session => ({
      id: session.id, title: session.title, description: session.body, detail: dateLabel(session.date),
      href: sessionLogPath(session.id), keywords: session.date,
    })),
    "Map locations": campaign.places.filter(place => !place.mapId && !concealedOnMap(campaign, place)).map(place => ({
      id: place.id, title: place.name, description: place.notes, detail: place.kind,
      href: `/interface/intelli-maps?location=${encodeURIComponent(place.id)}`,
    })),
    "Shop items": campaign.items.flatMap(item => {
      const shop = shops.get(item.shopId);
      if (item.editor?.duplicatedFrom && !item.stock) return [];
      if (item.shopId && (!shop || !isDM && shopTradingStatus(shop, profileId) === "Closed")) return [];
      return [{
        id: item.id, title: item.name, description: item.description,
        detail: [shop?.name ?? "General stock", item.category, `${item.stock} in stock`].filter(Boolean).join(" · "),
        href: `/interface/commerce?shop=${encodeURIComponent(item.shopId)}&item=${encodeURIComponent(item.id)}`,
        keywords: item.rarity,
      }];
    }),
  };
}

export function CampaignSearch({ campaign, isDM, profileId }: { campaign: Campaign } & Role) {
  const [params] = useSearchParams();
  const query = (params.get("q") || "").slice(0, 200).trim();
  return <SearchResults key={query} campaign={campaign} isDM={isDM} profileId={profileId} query={query}/>;
}

function SearchResults({ campaign, query, isDM, profileId }: { campaign: Campaign; query: string } & Role) {
  const [, setParams] = useSearchParams();
  const [input, setInput] = useState(query);
  const [filter, setFilter] = useState("All");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setParams(input.trim() ? { q: input.trim() } : {});
  };
  const phrase = normalize(query);
  const terms = phrase.split(/\s+/);
  const groups = query ? resultGroups(campaign, { isDM, profileId }) : null;
  const matches = groups ? categories.map(category => {
    const entries = groups[category].flatMap(row => {
      const title = normalize(row.title);
      const haystack = normalize([row.title, row.detail, row.description, row.keywords].join(" "));
      const score = title === phrase ? 3 : title.startsWith(phrase) ? 2 : title.includes(phrase) ? 1 : 0;
      return terms.every(term => haystack.includes(term)) ? [{ ...row, score }] : [];
    }).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
    return { category, entries };
  }) : [];
  const visible = matches.filter(row => filter === "All" || filter === row.category);
  return <>
    <form className="wp-interface-search wp-campaign-search-form" role="search" onSubmit={submit}>
      <Search size={19} aria-hidden="true"/>
      <input type="search" aria-label="Search the campaign" value={input} maxLength={200} onChange={event => setInput(event.target.value)}/>
      <Action type="submit">Search</Action>
    </form>
    {query && <SubTabs label="Result types" options={["All", ...categories]} value={filter} onChange={setFilter}/>}
    {visible.some(row => row.entries.length > 0) ? visible.filter(row => row.entries.length > 0).map(({ category, entries }) => {
      const Icon = icons[category];
      return <Panel key={category} title={category}>
        <ul className="wp-wiki-results">{entries.map(row => <li key={row.id}>
          <Link to={row.href}><Icon size={18} aria-hidden="true"/><div>
            <strong>{row.title}</strong>
            {row.detail && <p className="wp-help">{row.detail}</p>}
            {row.description && <p className="wp-excerpt">{row.description}</p>}
          </div></Link>
        </li>)}</ul>
      </Panel>;
    }) : <EmptyState title={query ? "No matching results" : "Search the campaign"}>
      {query ? "Try another word or result type." : "Enter a word or name to find wiki articles, sessions, locations, and shop items."}
    </EmptyState>}
  </>;
}
