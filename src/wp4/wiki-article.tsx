import { Fragment, lazy, Suspense } from "react";
import { Link, useParams } from "react-router";
import { concealedOnMap } from "./campaign-model";
import { WIKI, wikiArticlePath, wikiEditPath } from "./navigation";
import type { Campaign, Lore } from "./model";
import { EmptyState, PageActions, Panel, SetupLink, dateLabel } from "./ui";
import { articleBlocks, wikiArticleLinks, type WikiBlock, type WikiFact } from "./wiki-blocks";
import type { Role } from "./workspace";

const headingId = (id: string) => `wp-article-section-${encodeURIComponent(id)}`;

function InlineWiki({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g).map((value, index) => {
    if (value.startsWith("**") && value.endsWith("**") && value.length > 4) return <strong key={index}>{value.slice(2, -2)}</strong>;
    if (value.startsWith("*") && value.endsWith("*") && value.length > 2) return <em key={index}>{value.slice(1, -1)}</em>;
    return <Fragment key={index}>{value}</Fragment>;
  })}</>;
}

function RichWiki({ text }: { text: string }) {
  const fragments: { list: boolean; lines: string[] }[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) { if (fragments.at(-1)?.lines.length) fragments.push({ list: false, lines: [] }); continue; }
    const list = /^\s*[-*]\s+/.test(line);
    const previous = fragments.at(-1);
    const value = list ? line.replace(/^\s*[-*]\s+/, "") : line;
    if (previous?.list === list) previous.lines.push(value);
    else fragments.push({ list, lines: [value] });
  }
  return <div className="wp-wiki-rich">{fragments.filter(row => row.lines.length > 0).map(({ list, lines }, index) => list ?
    <ul key={index}>{lines.map((line, i) => <li key={i}><InlineWiki text={line}/></li>)}</ul> :
    <p key={index}><InlineWiki text={lines.join("\n")}/></p>)}</div>;
}

export function WikiFacts({ rows }: { rows: WikiFact[] }) {
  return <dl className="wp-wiki-facts">{rows.filter(row => row.label.trim() || row.value.trim()).map(row =>
    <div key={row.id}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>;
}

function WikiPicture({ campaign, imageId, alt, caption }: { campaign: Campaign; imageId: string; alt?: string; caption?: string }) {
  const image = campaign.images.find(row => row.id === imageId);
  if (!image) return null;
  return <figure className="wp-wiki-image">
    <img src={image.source} alt={alt || image.name} loading="lazy"/>
    {(caption || image.credit) && <figcaption>{caption && <span>{caption}</span>}{image.credit && <small>{image.credit}</small>}</figcaption>}
  </figure>;
}

export function WikiBlockContent({ block, campaign, editing = false, preview = false }: { block: WikiBlock; campaign: Campaign; editing?: boolean; preview?: boolean }) {
  switch (block.type) {
    case "heading": {
      const Heading = block.level === 3 ? "h4" : "h3";
      return block.title || editing ? <Heading className="wp-wiki-section-heading" id={editing ? undefined : headingId(block.id)}>{block.title || "Heading"}</Heading> : null;
    }
    case "text": return block.text ? <RichWiki text={block.text}/> : editing ? <p className="wp-help">Enter text in the inspector.</p> : null;
    case "callout": return <aside className="wp-wiki-callout">{block.title && <h4>{block.title}</h4>}<RichWiki text={block.text}/></aside>;
    case "spoiler": return <details className="wp-wiki-spoiler"><summary>{block.title || "Spoiler"}</summary><RichWiki text={block.text}/></details>;
    case "image": return campaign.images.some(row => row.id === block.imageId) ? <WikiPicture campaign={campaign} imageId={block.imageId} alt={block.alt} caption={block.caption}/> :
      editing ? <p className="wp-help">Choose an image in the inspector.</p> : null;
    case "facts": return <>{block.title && <h4>{block.title}</h4>}<WikiFacts rows={block.facts}/></>;
    case "links": {
      const entries = campaign.lore.filter(row => block.articleIds.includes(row.id));
      return <>{block.title && <h4>{block.title}</h4>}
        <ul className="wp-wiki-link-list">{entries.map(row => <li key={row.id}>{editing || preview ? row.title : <Link to={wikiArticlePath(row.id)}>{row.title}</Link>}</li>)}</ul>
      </>;
    }
    case "table": return <div className="wp-wiki-table" tabIndex={block.columns.length > 3 ? 0 : undefined}>
      <table><caption>{block.title || "Reference table"}</caption>
        <thead><tr>{block.columns.map((column, i) => <th key={i} scope="col">{column || `Column ${i + 1}`}</th>)}</tr></thead>
        <tbody>{block.rows.map(row => <tr key={row.id}>{row.cells.map((cell, i) => <td key={i}><InlineWiki text={cell}/></td>)}</tr>)}</tbody>
      </table>
    </div>;
    case "divider": return <div className="wp-wiki-divider" role={block.title ? undefined : "separator"}>
      {block.title && <span>{block.title}</span>}
    </div>;
  }
}

function ArticleHeading({ entry, campaign, titleInitial }: { entry: Lore; campaign: Campaign; titleInitial: boolean }) {
  const title = entry.title || "Untitled article";
  const initial = title.match(/[\p{L}\p{N}]/u)?.[0].toLocaleUpperCase();
  return <header className="wp-wiki-article-heading">
    <div className="wp-wiki-title-line">
      {titleInitial && initial && <span className="wp-illuminated-initial" aria-hidden="true"><span>{initial}</span></span>}
      <div><h2>{title}</h2>
        {entry.subtitle && <p className="wp-wiki-subtitle">{entry.subtitle}</p>}</div>
    </div>
    {entry.summary && <p className="wp-wiki-summary">{entry.summary}</p>}
    {entry.coverImageId && <WikiPicture campaign={campaign} imageId={entry.coverImageId}/>}
  </header>;
}

export function WikiArticleLayout({ entry, campaign, preview = false }: { entry: Lore; campaign: Campaign; preview?: boolean }) {
  const blocks = articleBlocks(entry);
  const opening = blocks.find(block => block.type === "text" && block.text.split(/\r?\n/).some(line => line.trim() && !/^\s*[-*]\s+/.test(line)));
  const headings = blocks.filter(block => block.type === "heading" && block.title.trim());
  const tags = campaign.tags.filter(row => entry.tagIds?.includes(row.id));
  const links = wikiArticleLinks(entry);
  const related = campaign.lore.filter(row => row.id !== entry.id && (links.includes(row.id) || wikiArticleLinks(row).includes(entry.id)));
  const places = campaign.places.filter(row => !row.mapId && row.loreId === entry.id && !concealedOnMap(campaign, row));
  return <div className="wp-wiki-read-grid">
    <article className="wp-panel wp-wiki-document">
      <ArticleHeading entry={entry} campaign={campaign} titleInitial={!opening}/>
      {blocks.length ? <div className="wp-wiki-content-grid">{blocks.map(block => <section className="wp-wiki-block-view" data-span={block.width || "full"} data-tone={block.tone}
        data-wp4-initial={block === opening ? "" : undefined} key={block.id}>
        <WikiBlockContent block={block} campaign={campaign} preview={preview}/>
      </section>)}</div> : <p className="wp-help">This article is empty.</p>}
    </article>
    <aside className="wp-wiki-reader-rail" aria-label="Article sidebar">
      <Panel title="Article info">
        <dl className="wp-wiki-meta">
          <div><dt>Category</dt><dd>{preview ? entry.category : <Link to={`${WIKI}?category=${entry.category}`}>{entry.category}</Link>}</dd></div>
          {entry.created && <div><dt>Created</dt><dd>{dateLabel(entry.created)}</dd></div>}
          {entry.updated && <div><dt>Updated</dt><dd>{dateLabel(entry.updated)}</dd></div>}
          {tags.length > 0 && <div><dt>Tags</dt><dd className="wp-wiki-tags">{tags.map(row => preview ? <span key={row.id}>{row.name}</span> :
            <Link key={row.id} to={`${WIKI}?tag=${encodeURIComponent(row.id)}`}>{row.name}</Link>)}</dd></div>}
        </dl>
      </Panel>
      {entry.infobox?.some(row => row.label.trim() || row.value.trim()) && <Panel title="Infobox"><WikiFacts rows={entry.infobox}/></Panel>}
      {headings.length > 0 && <Panel title="Contents"><nav aria-label="Article contents"><ul className="wp-wiki-link-list">
        {headings.map(block => <li key={block.id} data-subheading={block.level === 3}><a href={`#${headingId(block.id)}`}>{block.title}</a></li>)}
      </ul></nav></Panel>}
      {related.length > 0 && <Panel title="Related articles"><ul className="wp-wiki-link-list">
        {related.map(row => <li key={row.id}>{preview ? row.title : <Link to={wikiArticlePath(row.id)}>{row.title}</Link>}</li>)}
      </ul></Panel>}
      {places.length > 0 && <Panel title="Map locations"><ul className="wp-wiki-link-list">
        {places.map(row => <li key={row.id}>{preview ? row.name : <Link to={`/interface/intelli-maps?location=${encodeURIComponent(row.id)}`}>{row.name}</Link>}</li>)}
      </ul></Panel>}
    </aside>
  </div>;
}

const WikiReader = lazy(() => import("./wiki-reader-workspace").then(module => ({ default: module.WikiReaderWorkspace })));

export function PublishedWikiArticle({ entry, campaign }: { entry: Lore; campaign: Campaign }) {
  if (!entry.editorPage) return <WikiArticleLayout entry={entry} campaign={campaign}/>;
  return <Suspense fallback={<p className="wp-help" role="status">Loading article…</p>}><WikiReader articleId={entry.id} embedded/></Suspense>;
}

export function WikiArticle({ campaign, isDM }: { campaign: Campaign } & Role) {
  const { entryId } = useParams();
  const entry = campaign.lore.find(row => row.id === entryId);
  if (!entry) return <EmptyState title="Article not found"><SetupLink to={WIKI}>View the Wiki</SetupLink></EmptyState>;
  return <>
    <PageActions>
      <nav className="wp-workspace-crumbs" aria-label="Article breadcrumb">
        <Link to={WIKI}>Wiki</Link><span aria-hidden="true">/</span><Link to={`${WIKI}?category=${entry.category}`}>{entry.category}</Link><span aria-hidden="true">/</span><span>{entry.title}</span>
      </nav>
      {isDM && <Link className="wp-button secondary" to={wikiEditPath(entry.id)}>Edit article</Link>}
    </PageActions>
    <PublishedWikiArticle entry={entry} campaign={campaign}/>
  </>;
}
