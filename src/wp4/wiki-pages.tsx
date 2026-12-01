import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { BookOpen, ChevronDown } from "lucide-react";
import { WIKI, WIKI_MAIN_PAGE_EDITOR, WIKI_STUDIO, wikiArticlePath, wikiEditPath } from "./navigation";
import { LORE_CATEGORIES, type Lore } from "./model";
import { EmptyState, Panel, SetupLink, dateLabel, type PageProps } from "./ui";
import { PublishedWikiArticle } from "./wiki-article";
import { wikiVisibility } from "./wiki-access";
import { wikiArticleLinks } from "./wiki-blocks";
import { ConnectionGraph, FilterInput, FilterSelect, IndexButton, SubTabs, Workspace, choicesFrom, matchesSearch, type Role } from "./workspace";

const shelves = ["Main Page", "Browse", "Recent"];
type WikiProps = PageProps & Role;
const byLatest = (a: Lore, b: Lore) => (b.updated || "").localeCompare(a.updated || "");

function WikiNav({ shelf, params }: { shelf: string; params: URLSearchParams }) {
  return <nav className="wp-wiki-navigation" aria-label="Wiki sections">
    {shelves.map(value => {
      const current = value === shelf ? "page" : undefined;
      if (value === "Main Page") return <Link key={value} aria-current={current} to={WIKI}>{value}</Link>;
      const next = new URLSearchParams(params);
      next.delete("category");
      next.set("shelf", value);
      return <Link key={value} aria-current={current} to={`${WIKI}?${next}`}>{value}</Link>;
    })}
  </nav>;
}

function CategoryFilter({ value, visible, onChange }: { value: string; visible: Lore[]; onChange: (category: string) => void }) {
  const [search, setSearch] = useState("");
  const details = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const list = [{ value: "", label: "All categories" }, ...LORE_CATEGORIES.map(name => ({ value: name, label: name }))];
  const options = list.filter(option => matchesSearch(search, option.label));

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const menu = details.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  function close() {
    if (details.current) details.current.open = false;
    trigger.current?.focus();
  }

  return <details className="wp-wiki-category-menu" ref={details} onToggle={event => {
    if (event.currentTarget.open) event.currentTarget.querySelector("input")?.focus();
    else setSearch("");
  }} onKeyDown={event => {
    if (event.key !== "Escape" || !event.currentTarget.open) return;
    event.preventDefault();
    close();
  }}>
    <summary className="wp-button secondary" ref={trigger} aria-label={value ? `Categories, ${value} selected` : "Categories"}>
      Categories{value && <span className="wp-wiki-category-selected">{value}</span>}<ChevronDown size={15} aria-hidden="true"/>
    </summary>
    <div className="wp-wiki-category-popover">
      <FilterInput label="Find a category" value={search} onChange={setSearch}/>
      <div className="wp-wiki-category-list" role="group" aria-label="Article categories">
        {options.map(option => <button type="button" key={option.value} aria-pressed={value === option.value} onClick={() => {
          onChange(option.value);
          close();
        }}>
          {option.label}{option.value && <small>{visible.filter(row => row.category === option.value).length}</small>}
        </button>)}
      </div>
      {!options.length && <p className="wp-help" role="status">No matching categories.</p>}
    </div>
  </details>;
}

export function WikiHome({ campaign, isDM, profileId }: WikiProps) {
  const [params, setParams] = useSearchParams();
  const hasFilters = ["category", "tag", "q"].some(key => params.has(key));
  const shelf = shelves.find(value => value === params.get("shelf")) ?? (hasFilters || params.has("shelf") ? "Browse" : "Main Page");
  const isMainPage = shelf === "Main Page";
  const mainPage = isMainPage ? campaign.lore.find(row => row.id === campaign.wikiMainPageId) : undefined;
  const category = params.get("category") === "All" ? "" : params.get("category") || "";
  const tag = params.get("tag") || "";
  const query = params.get("q") || "";
  const setFilter = (key: string, value: string) => setParams(current => {
    const next = new URLSearchParams(current);
    if (value) {
      next.set(key, value);
      if (isMainPage) next.set("shelf", "Browse");
    }
    else next.delete(key);
    return next;
  }, { replace: true });
  const tagsFor = (entry: Lore) => campaign.tags.filter(row => entry.tagIds?.includes(row.id)).map(row => row.name);
  const visible = campaign.lore.filter(article => isDM || wikiVisibility(article, profileId ?? "") === "visible");
  const recent = visible.slice().reverse().sort(byLatest);
  const base = shelf === "Recent" ? recent : visible.slice().sort((a, b) => a.title.localeCompare(b.title));
  const selectedCategory = LORE_CATEGORIES.find(name => name === category) || "";
  const entries = base.filter(row => (!selectedCategory || row.category === selectedCategory) &&
    (!tag || row.tagIds?.includes(tag)) && matchesSearch(query, row.title, row.subtitle, row.summary, row.body, ...tagsFor(row)));
  return <>
    <div className="wp-wiki-search-bar">
      <FilterInput label="Search the Wiki" value={query} onChange={value => setFilter("q", value)}/>
      <CategoryFilter value={selectedCategory} visible={visible} onChange={value => setFilter("category", value)}/>
      {isDM && <div className="wp-compact-actions">
        {isMainPage && <Link className="wp-button secondary" to={WIKI_MAIN_PAGE_EDITOR}>Edit main page</Link>}
        <Link className="wp-button secondary" to={WIKI_STUDIO}>Wiki Studio</Link>
      </div>}
    </div>
    <WikiNav shelf={shelf} params={params}/>
    {mainPage ? <PublishedWikiArticle entry={mainPage} campaign={campaign}/> : <div className="wp-wiki-catalog">
      <div>
        <Panel title="Article index" actions={campaign.tags.length > 0 && <FilterSelect label="Tag" value={tag} onChange={value => setFilter("tag", value)} options={[{ value: "", label: "All tags" }, ...choicesFrom(campaign.tags)]}/>}>
          {entries.length ? <ul className="wp-wiki-results">{entries.map(row => <li key={row.id}>
            <Link to={wikiArticlePath(row.id)}><BookOpen size={18} aria-hidden="true"/>
              <div><strong>{row.title}</strong>
                <p className="wp-help">{[row.category, ...tagsFor(row)].join(" · ")}</p>
                {(row.subtitle || row.summary || row.body) && <p className="wp-excerpt">{row.summary || row.subtitle || row.body}</p>}
              </div>
            </Link>
          </li>)}</ul> : <p className="wp-help">{visible.length ? "No articles match these filters." : "No wiki articles yet."}</p>}
        </Panel>
      </div>
      <aside aria-label="Recent articles">
        <Panel title="Recent">
          {recent.length ? <ul className="wp-wiki-link-list">{recent.slice(0, 6).map(row => <li key={row.id}>
            <Link to={wikiArticlePath(row.id)}>{row.title}</Link>{row.updated && <small>{dateLabel(row.updated)}</small>}
          </li>)}</ul> : <p className="wp-help">No recent articles.</p>}
        </Panel>
      </aside>
    </div>}
  </>;
}

export function WikiStudio({ campaign }: PageProps) {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const tab = params.get("tab") === "graph" ? "Link graph" : "Articles";
  const selected = params.get("article") || "";
  const articles = campaign.lore.filter(row => matchesSearch(query, row.title, row.category)).slice().sort((a, b) => a.title.localeCompare(b.title));
  const entry = articles.find(row => row.id === selected) ?? articles[0];
  const select = (entryId: string) => setParams(current => {
    const next = new URLSearchParams(current);
    next.set("article", entryId);
    return next;
  }, { replace: true });
  if (selected === "new" && !campaign.lore.some(row => row.id === "new")) return <Navigate replace to={wikiEditPath()}/>;
  return <>
    <div className="wp-wiki-search-bar">
      <SubTabs label="Wiki Studio tools" options={["Articles", "Link graph"]} value={tab} onChange={name => setParams(current => {
        const next = new URLSearchParams(current);
        if (name === "Link graph") next.set("tab", "graph");
        else next.delete("tab");
        return next;
      }, { replace: true })}/>
      <div className="wp-compact-actions">
        <Link className="wp-button secondary" to={WIKI_MAIN_PAGE_EDITOR}>Edit main page</Link>
        <Link className="wp-button" to={wikiEditPath()}>New article</Link>
      </div>
    </div>
    <Workspace sidebar={<Panel title="Articles">
      <FilterInput label="Find an article" value={query} onChange={setQuery}/>
      <div className="wp-index-list">{articles.map(row => <IndexButton key={row.id} selected={entry?.id === row.id} onClick={() => select(row.id)} note={row.category}>{row.title}</IndexButton>)}</div>
    </Panel>}>
      {entry ? tab === "Link graph" ? <WikiGraph campaign={campaign} entry={entry} select={id => { setQuery(""); select(id); }}/> :
        <Panel title={entry.title} actions={<Link className="wp-button secondary" to={wikiEditPath(entry.id)}>Edit article</Link>}>
          <p className="wp-help">{entry.category}{entry.updated && ` · Updated ${dateLabel(entry.updated)}`}</p>
          <p className="wp-preserve-text">{entry.summary || entry.subtitle}</p><SetupLink to={wikiArticlePath(entry.id)}>Open article</SetupLink>
        </Panel> : <EmptyState title={query ? "No matching articles" : "No articles yet"}>{query ? "Try another search." : "Write an article to start the Wiki."}</EmptyState>}
    </Workspace>
  </>;
}

function WikiGraph({ campaign, entry, select }: { campaign: PageProps["campaign"]; entry: Lore; select: (id: string) => void }) {
  const links = wikiArticleLinks(entry);
  const neighbors = campaign.lore.filter(row => row.id !== entry.id && (links.includes(row.id) || wikiArticleLinks(row).includes(entry.id))).map(row => ({
    id: row.id, title: row.title, label: links.includes(row.id) ? "Related article" : "Links here",
  }));
  return <Panel title="Article links" actions={<SetupLink to={wikiArticlePath(entry.id)}>Open article</SetupLink>}>
    <ConnectionGraph title={entry.title} nodes={neighbors} select={select}/>
  </Panel>;
}
