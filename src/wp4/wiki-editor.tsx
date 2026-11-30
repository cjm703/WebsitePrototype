import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { ChevronDown, ChevronUp, GripVertical, Plus, Trash2 } from "lucide-react";
import { LORE_CATEGORIES, id, type Campaign, type Lore, type WikiVersion } from "./model";
import { WIKI, WIKI_STUDIO, wikiArticlePath, wikiEditPath } from "./navigation";
import { Action, EditorDialog, EmptyState, ModalFrame, Notice, localDate, type PageProps } from "./ui";
import { ArticleHeading, WikiArticleLayout, WikiBlockContent } from "./wiki-article";
import { WIKI_BLOCKS, articleBlocks, newWikiBlock, wikiBlockLimit, wikiBlockName, wikiPlainBody, type WikiBlock, type WikiBlockType, type WikiFact } from "./wiki-blocks";
import { emptyArticle, publishWikiArticle, recoverWikiDraft, wikiDraftKey, wikiHistoryLimit } from "./wiki-persistence";
import { FilterSelect, IndexButton, SubTabs, choicesFrom, optionList } from "./workspace";
import { useWP4Cloud } from "./cloud-context";

const blockDragType = "application/x-wp4-wiki-block";
const blockMoveType = "application/x-wp4-wiki-move";
const editorModes = ["Edit", "Clean Canvas", "Player Preview"];
type ArticleDraft = Lore & { blocks: WikiBlock[] };
const toDraft = (article: Lore): ArticleDraft => ({ ...article, blocks: articleBlocks(article) });

export function WikiEditor({ editMainPage = false, ...props }: PageProps & { editMainPage?: boolean }) {
  const { entryId } = useParams();
  const location = useLocation();
  const articleId = editMainPage ? props.campaign.wikiMainPageId : entryId;
  const entry = props.campaign.lore.find(row => row.id === articleId);
  if (!editMainPage && !entry && entryId !== "new") return <EmptyState title="Article not found"><Link className="wp-inline-link" to={WIKI_STUDIO}>Open Wiki Studio</Link></EmptyState>;
  return <DraftLoader key={editMainPage ? "main-page" : `article:${entryId}`} {...props} entry={entry}
    createMainPage={editMainPage && !entry} justPublished={Boolean(location.state?.published)}/>;
}

type DraftProps = PageProps & { entry?: Lore; createMainPage: boolean; justPublished: boolean };

function DraftLoader(props: DraftProps) {
  const { connection } = useWP4Cloud();
  const [draft, setDraft] = useState<unknown>(connection ? undefined : null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const setting = wikiDraftKey(props.entry?.id ?? "", props.createMainPage);
  useEffect(() => {
    let mounted = true;
    connection?.getSetting(setting).then(value => {
      if (mounted) setDraft(value ?? null);
    }).catch(reason => { if (mounted) setError((reason as Error).message); });
    return () => { mounted = false; };
  }, [connection, setting, retry]);
  if (error) return <Notice>{error} <Action secondary onClick={() => { setError(""); setRetry(value => value + 1); }}>Try again</Action></Notice>;
  if (draft === undefined) return <p className="wp-help" role="status">Loading draft…</p>;
  return <DraftEditor {...props} savedDraft={draft}/>;
}

function DraftEditor({ campaign, update, entry, createMainPage, justPublished, savedDraft }: DraftProps & { savedDraft: unknown }) {
  const navigate = useNavigate();
  const { connection, pending, error } = useWP4Cloud();
  const draftId = entry?.id ?? "";
  const setting = wikiDraftKey(draftId, createMainPage);
  const isMainPage = createMainPage || Boolean(entry && campaign.wikiMainPageId === entry.id);
  const publishedMessage = isMainPage ? "Main page published." : "Article published.";
  const initialArticle = entry ?? { ...emptyArticle(), title: createMainPage ? "Main Page" : "" };
  const [loaded] = useState(() => recoverWikiDraft(savedDraft, draftId, campaign.lore));
  const [draft, setDraft] = useState(() => toDraft(loaded ?? initialArticle));
  const draftRef = useRef(draft);
  const blocks = draft.blocks;
  const [selected, setSelected] = useState(blocks[0]?.id || "");
  const [mode, setMode] = useState("Edit");
  const [inspector, setInspector] = useState(blocks.length ? "Block" : "Article");
  const [notice, setNotice] = useState(justPublished ? publishedMessage : "");
  const [draftStatus, setDraftStatus] = useState(loaded ? "restored" : "");
  const [publishing, setPublishing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const inspectorPane = useRef<HTMLElement>(null);
  const current = blocks.find(row => row.id === selected);
  const changeDraft = (change: (draft: ArticleDraft) => ArticleDraft) => {
    const next = change(draftRef.current);
    draftRef.current = next;
    setDraft(next);
    setNotice("");
    connection?.setSetting(setting, { article: next });
    setDraftStatus("edited");
  };
  const patch = (values: Partial<Lore>) => changeDraft(row => ({ ...row, ...values, blocks: row.blocks }));
  const changeBlocks = (change: (rows: WikiBlock[]) => WikiBlock[]) => changeDraft(row => ({ ...row, blocks: change(row.blocks) }));
  const showInspector = (tab: string) => {
    setInspector(tab);
    if (window.matchMedia("(max-width: 1040px)").matches) requestAnimationFrame(() => inspectorPane.current?.scrollIntoView({ block: "nearest" }));
  };
  const chooseBlock = (blockId: string) => { setSelected(blockId); showInspector("Block"); };
  const add = (kind: WikiBlockType, before?: string) => {
    if (blocks.length >= wikiBlockLimit) return;
    const block = newWikiBlock(kind, id());
    changeBlocks(rows => {
      if (rows.length >= wikiBlockLimit) return rows;
      const index = rows.findIndex(row => row.id === before);
      return index >= 0 ? [...rows.slice(0, index), block, ...rows.slice(index)] : [...rows, block];
    });
    chooseBlock(block.id);
  };
  const move = (blockId: string, index: number) => changeBlocks(rows => {
    const row = rows.find(block => block.id === blockId);
    if (!row || index < 0 || index > rows.length) return rows;
    const remainder = rows.filter(block => block.id !== blockId);
    return [...remainder.slice(0, index), row, ...remainder.slice(index)];
  });
  const removeBlock = (blockId: string) => {
    const remaining = blocks.filter(block => block.id !== blockId);
    changeBlocks(() => remaining);
    if (selected === blockId) setSelected(remaining[0]?.id || "");
    if (!remaining.length) setInspector("Article");
  };
  const allowDrop = (event: DragEvent) => {
    if (event.dataTransfer.types.includes(blockDragType) || event.dataTransfer.types.includes(blockMoveType)) event.preventDefault();
  };
  const drop = (event: DragEvent, before?: string) => {
    event.preventDefault();
    event.stopPropagation();
    const moving = event.dataTransfer.getData(blockMoveType);
    const kind = WIKI_BLOCKS.find(([type]) => type === event.dataTransfer.getData(blockDragType))?.[0];
    if (kind) add(kind, before);
    else if (moving && moving !== before) {
      const others = blocks.filter(row => row.id !== moving);
      move(moving, before ? others.findIndex(row => row.id === before) : others.length);
    }
  };
  const publish = async () => {
    if (!connection || publishing) return;
    const article = draftRef.current;
    const title = article.title.trim();
    if (!title) { setMode("Edit"); showInspector("Article"); setNotice("Enter an article title."); return; }
    const record: Lore = {
      ...article, id: article.id || id(), title, subtitle: article.subtitle?.trim(), summary: article.summary?.trim(),
      body: wikiPlainBody(article.blocks), created: article.created || article.updated || localDate(), updated: localDate(),
    };
    const next = toDraft(record);
    draftRef.current = next;
    setDraft(next);
    setPublishing(true);
    try {
      update(state => {
        const published = publishWikiArticle(state, record);
        return createMainPage ? { ...published, wikiMainPageId: record.id } : published;
      });
      connection.setSetting(setting, { article: { ...record, id: draftId }, publishedId: record.id });
      await connection.saveNow();
      if (draftRef.current === next) {
        setDraftStatus("");
        setNotice(publishedMessage);
        if (!entry && !createMainPage) navigate(wikiEditPath(record.id), { replace: true, state: { published: true } });
      }
    } catch (reason) { setNotice((reason as Error).message); }
    finally { setPublishing(false); }
  };
  return <>
    <div className="wp-wiki-editor-toolbar">
      <div className="wp-compact-actions">
        <Link className="wp-inline-link" to={WIKI_STUDIO}>Wiki Studio</Link>
        {isMainPage ? <Link className="wp-inline-link" to={WIKI}>View main page</Link> :
          entry && <Link className="wp-inline-link" to={wikiArticlePath(entry.id)}>Open article</Link>}
        {entry && <Action secondary onClick={() => setHistoryOpen(true)}>Version history</Action>}
      </div>
      <SubTabs label="Editor views" options={editorModes} value={mode} onChange={setMode}/>
      <Action disabled={publishing} onClick={() => { void publish(); }}>{publishing ? "Publishing…" : "Publish"}</Action>
    </div>
    {notice && <Notice>{notice}</Notice>}
    {draftStatus && <div className="wp-wiki-draft-status">
      <span role="status">{draftStatus === "restored" ? "Draft restored" : error ? "Draft waiting to save" : pending ? "Saving draft…" : "Draft saved to Supabase"}</span>
      <button type="button" className="wp-text-button" onClick={() => setDiscarding(true)}>Discard draft</button>
    </div>}
    {mode === "Player Preview" && <WikiArticleLayout entry={draft} campaign={campaign} preview/>}
    {mode === "Clean Canvas" && <article className="wp-panel wp-wiki-document wp-wiki-clean">
      <ArticleHeading entry={draft} campaign={campaign}/>
      <div className="wp-wiki-content-grid">{blocks.map(block => <section className="wp-wiki-block-view" data-span={block.width ?? "full"} data-tone={block.tone} key={block.id}>
        <WikiBlockContent block={block} campaign={campaign} preview/>
      </section>)}</div>
    </article>}
    {mode === "Edit" && <div className="wp-wiki-editor-grid">
      <aside className="wp-wiki-editor-pane" aria-label="Block library">
        <h3>Blocks</h3>
        <div className="wp-wiki-palette">{WIKI_BLOCKS.map(([kind, label]) =>
          <button type="button" key={kind} disabled={blocks.length >= wikiBlockLimit}
            draggable={blocks.length < wikiBlockLimit} onDragStart={event => { event.dataTransfer.setData(blockDragType, kind); event.dataTransfer.effectAllowed = "copy"; }}
            onClick={() => add(kind)}><Plus size={13} aria-hidden="true"/>{label}</button>)}</div>
        {!!blocks.length && <>
          <h3>Outline</h3>
          <div className="wp-index-list">{blocks.map(block => <IndexButton key={block.id} selected={selected === block.id} onClick={() => chooseBlock(block.id)}>
            {"title" in block && block.title ? block.title : wikiBlockName(block.type)}
          </IndexButton>)}</div>
        </>}
      </aside>
      <section className="wp-wiki-edit-canvas" aria-label="Live article canvas" onDragOver={allowDrop} onDrop={event => drop(event)}>
        <header className="wp-wiki-canvas-bar"><h3>Live article canvas</h3><Action secondary aria-pressed={inspector === "Article"} onClick={() => showInspector("Article")}>Article settings</Action></header>
        <ArticleHeading entry={draft} campaign={campaign}/>
        <div className="wp-wiki-content-grid">{blocks.map((block, i) => <div
          className="wp-wiki-edit-block" data-span={block.width ?? "full"} data-tone={block.tone} data-selected={selected === block.id}
          key={block.id} onDragOver={allowDrop} onDrop={event => drop(event, block.id)}>
          <div className="wp-wiki-block-toolbar">
            <button type="button" draggable aria-pressed={selected === block.id}
              onDragStart={event => { event.dataTransfer.setData(blockMoveType, block.id); event.dataTransfer.effectAllowed = "move"; }}
              onClick={() => chooseBlock(block.id)}><GripVertical size={14} aria-hidden="true"/>{wikiBlockName(block.type)}</button>
            <div>
              <button type="button" aria-label={`Move block ${i + 1} up`} disabled={i === 0} onClick={() => move(block.id, i - 1)}><ChevronUp size={15}/></button>
              <button type="button" aria-label={`Move block ${i + 1} down`} disabled={i === blocks.length - 1} onClick={() => move(block.id, i + 1)}><ChevronDown size={15}/></button>
              <button type="button" aria-label={`Remove block ${i + 1}`} onClick={() => removeBlock(block.id)}><Trash2 size={13}/></button>
            </div>
          </div>
          <div className="wp-wiki-edit-block-body"><WikiBlockContent block={block} campaign={campaign} editing/></div>
        </div>)}</div>
        {!blocks.length && <p className="wp-help">Add a block to start writing.</p>}
      </section>
      <aside ref={inspectorPane} className="wp-wiki-editor-pane wp-wiki-inspector" aria-label="Inspector">
        <h3>Inspector</h3>
        <SubTabs label="Inspector sections" options={["Block", "Layout", "Style", "Article"]} value={inspector} onChange={setInspector}/>
        {inspector === "Article" && <ArticleFields article={draft} campaign={campaign} patch={patch} remove={entry ? () => setRemoving(true) : undefined}/>}
        {inspector !== "Article" && (current ? <BlockInspector key={current.id} block={current} campaign={campaign} articleId={draft.id} tab={inspector}
          change={block => changeBlocks(rows => rows.map(row => row.id === block.id ? block : row))}/> : <p className="wp-help">Select a block.</p>)}
      </aside>
    </div>}
    {removing && entry && <EditorDialog title="Delete article" fields={[]} submitLabel="Delete article" close={() => setRemoving(false)} save={() => {
      update(state => ({
        ...state, wikiMainPageId: state.wikiMainPageId === entry.id ? undefined : state.wikiMainPageId,
        lore: state.lore.filter(row => row.id !== entry.id).map(row => ({
          ...row, relatedIds: row.relatedIds?.filter(key => key !== entry.id),
          blocks: row.blocks?.map(block => block.type === "links" ? { ...block, articleIds: block.articleIds.filter(key => key !== entry.id) } : block),
        })),
        wikiVersions: state.wikiVersions.filter(row => row.articleId !== entry.id),
        places: state.places.map(row => row.loreId === entry.id ? { ...row, loreId: "" } : row),
        investigations: state.investigations.map(row => ({ ...row, clues: row.clues.map(clue => clue.linkedId === entry.id ? { ...clue, linkedId: "" } : clue) })),
      }));
      connection?.setSetting(wikiDraftKey(entry.id), null);
      if (isMainPage) connection?.setSetting(wikiDraftKey("", true), null);
      navigate(WIKI_STUDIO);
    }}><p className="wp-preserve-text wide">{entry.title}</p></EditorDialog>}
    {discarding && <EditorDialog title="Discard draft" fields={[]} submitLabel="Discard draft" close={() => setDiscarding(false)} save={() => {
      connection?.setSetting(setting, null);
      const next = toDraft(initialArticle);
      draftRef.current = next;
      setDraft(next);
      setSelected(next.blocks[0]?.id || "");
      setInspector("Article");
      setDraftStatus("");
      setNotice("Draft discarded.");
    }}><p className="wp-preserve-text wide">Return to the last published article or start with a blank article.</p></EditorDialog>}
    {entry && historyOpen && <WikiHistory versions={campaign.wikiVersions.filter(row => row.articleId === entry.id)} close={() => setHistoryOpen(false)}
      restore={version => {
        const next = toDraft({ ...version.article, id: entry.id });
        changeDraft(() => next);
        setSelected(next.blocks[0]?.id || "");
        setInspector("Article");
        setMode("Player Preview");
        setNotice("Earlier version loaded as a draft. Publish to make it the current article.");
        setHistoryOpen(false);
      }}/>}
  </>;
}

function WikiHistory({ versions, close, restore }: { versions: WikiVersion[]; close: () => void; restore: (row: WikiVersion) => void }) {
  const [selection, setSelection] = useState("");
  const selected = versions.find(row => row.id === selection);
  return <ModalFrame title="Version history" className="wp-wiki-history" close={close}>
    <div className="wp-feature-modal-body">
      {versions.length ? <>
        <p className="wp-help">The most recent {wikiHistoryLimit} earlier versions are kept.</p>
        <div className="wp-index-list">{versions.map(row => <IndexButton key={row.id} selected={selected?.id === row.id}
          note={new Date(row.archivedAt).toLocaleString()} onClick={() => setSelection(row.id)}>{row.article.title}</IndexButton>)}</div>
        {selected && <>
          {selected.article.summary && <p className="wp-preserve-text">{selected.article.summary}</p>}
          <p className="wp-help">Loading this version replaces the current draft.</p>
          <Action onClick={() => restore(selected)}>Restore as draft</Action>
        </>}
      </> : <p className="wp-help">Earlier versions appear after changes are published.</p>}
    </div>
  </ModalFrame>;
}

function WikiField({ label, value, change, maxLength = 160 }: { label: string; value: string; change: (value: string) => void; maxLength?: number }) {
  return <label className="wp-field"><span>{label}</span><input aria-label={label} maxLength={maxLength} value={value} onChange={event => change(event.target.value)}/></label>;
}

function TextComposer({ text, change }: { text: string; change: (value: string) => void }) {
  const input = useRef<HTMLTextAreaElement>(null);
  const format = (kind: "bold" | "italic" | "list") => {
    const element = input.current;
    if (!element) return;
    const start = element.selectionStart;
    const end = element.selectionEnd;
    const selected = text.slice(start, end);
    const mark = kind === "bold" ? "**" : "*";
    const replacement = kind === "list" ? selected.split("\n").map(line => `- ${line}`).join("\n") : mark + selected + mark;
    const next = text.slice(0, start) + replacement + text.slice(end);
    if (next.length > 50000) return;
    change(next);
    requestAnimationFrame(() => {
      element.focus();
      const low = start + (kind === "list" ? 2 : mark.length);
      element.setSelectionRange(low, kind === "list" ? start + replacement.length : low + selected.length);
    });
  };
  return <>
    <div className="wp-wiki-text-tools" role="group" aria-label="Text formatting">
      <Action secondary onClick={() => format("bold")}>Bold</Action>
      <Action secondary onClick={() => format("italic")}>Italic</Action>
      <Action secondary onClick={() => format("list")}>List</Action>
    </div>
    <label className="wp-field"><span>Text</span><textarea ref={input} aria-label="Text" rows={8} maxLength={50000} value={text} onChange={event => change(event.target.value)}/></label>
  </>;
}

function FieldGroup({ label, children }: { label: string; children: ReactNode }) {
  return <fieldset className="wp-wiki-fieldset"><legend>{label}</legend>{children}</fieldset>;
}

function ReferenceChoices({ label, options, selected, change }: {
  label: string; options: { value: string; label: string }[]; selected: string[]; change: (ids: string[]) => void;
}) {
  return <FieldGroup label={label}>
    {options.length ? options.map(row => <label className="wp-workspace-toggle" key={row.value}>
      <input type="checkbox" value={row.value} checked={selected.includes(row.value)}
        onChange={event => change(event.target.checked ? [...new Set([...selected, row.value])] : selected.filter(id => id !== row.value))}/>{row.label}
    </label>) : <p className="wp-help">None available.</p>}
  </FieldGroup>;
}

function FactsEditor({ rows, change, caption }: { rows: WikiFact[]; change: (rows: WikiFact[]) => void; caption: string }) {
  const edit = (id: string, field: "label" | "value", value: string) => change(rows.map(row => row.id === id ? { ...row, [field]: value } : row));
  return <div className="wp-wiki-fact-editor">
    <h4>{caption}</h4>
    {rows.map((row, i) => <div className="wp-wiki-form-row" key={row.id}>
      <WikiField label={`Label ${i + 1}`} value={row.label} change={value => edit(row.id, "label", value)}/>
      <WikiField label={`Value ${i + 1}`} value={row.value} change={value => edit(row.id, "value", value)} maxLength={1000}/>
      <Action secondary aria-label={`Remove row ${i + 1}`} onClick={() => change(rows.filter(old => old.id !== row.id))}><Trash2 size={14}/></Action>
    </div>)}
    <Action secondary disabled={rows.length >= 40} onClick={() => change([...rows, { id: id(), label: "", value: "" }])}>Add row</Action>
  </div>;
}

function ArticleFields({ article, campaign, patch, remove }: { article: Lore; campaign: Campaign; patch: (fields: Partial<Lore>) => void; remove?: () => void }) {
  return <div className="wp-wiki-fields">
    <WikiField label="Title" value={article.title} change={title => patch({ title })}/>
    <WikiField label="Subtitle" value={article.subtitle ?? ""} maxLength={200} change={subtitle => patch({ subtitle })}/>
    <FilterSelect label="Category" value={article.category} options={optionList(...LORE_CATEGORIES)} onChange={category => patch({ category: category as Lore["category"] })}/>
    <label className="wp-field"><span>Summary</span><textarea aria-label="Summary" value={article.summary ?? ""} maxLength={500} rows={3} onChange={event => patch({ summary: event.target.value })}/></label>
    <FilterSelect label="Cover image" value={article.coverImageId ?? ""} options={[{ value: "", label: "No cover" }, ...choicesFrom(campaign.images)]} onChange={coverImageId => patch({ coverImageId })}/>
    <ReferenceChoices label="Tags" options={choicesFrom(campaign.tags)} selected={article.tagIds ?? []} change={tagIds => patch({ tagIds })}/>
    <ReferenceChoices label="Related articles" options={campaign.lore.filter(row => row.id !== article.id).map(row => ({ value: row.id, label: row.title }))}
      selected={article.relatedIds ?? []} change={relatedIds => patch({ relatedIds })}/>
    <FactsEditor rows={article.infobox ?? []} change={infobox => patch({ infobox })} caption="Infobox"/>
    {remove && <button type="button" className="wp-text-button danger" onClick={remove}>Delete article</button>}
  </div>;
}

function BlockInspector({ block, campaign, articleId, change, tab }: {
  block: WikiBlock; campaign: Campaign; articleId: string; change: (block: WikiBlock) => void; tab: string;
}) {
  if (tab === "Layout") return <FilterSelect label="Block width" value={block.width || "full"} options={[
    { value: "full", label: "Full width" }, { value: "half", label: "Half width" },
  ]} onChange={width => change({ ...block, width: width as WikiBlock["width"] })}/>;
  if (tab === "Style") return <FilterSelect label="Block frame" value={block.tone || "plain"} options={[
    { value: "plain", label: "Plain" }, { value: "framed", label: "Framed" },
  ]} onChange={tone => change({ ...block, tone: tone as WikiBlock["tone"] })}/>;
  return <div className="wp-wiki-fields">
    {"title" in block && <WikiField label="Block title" value={block.title} change={title => change({ ...block, title })}/>}
    {block.type === "heading" && <FilterSelect label="Heading level" value={String(block.level)} options={[
      { value: "2", label: "Section" }, { value: "3", label: "Subsection" },
    ]} onChange={value => change({ ...block, level: value === "3" ? 3 : 2 })}/>}
    {"text" in block && <TextComposer text={block.text} change={text => change({ ...block, text })}/>}
    {block.type === "image" && <>
      <FilterSelect label="Stored image" value={block.imageId} options={[{ value: "", label: "Select an image" }, ...choicesFrom(campaign.images)]} onChange={imageId => change({ ...block, imageId })}/>
      <WikiField label="Image description" value={block.alt} maxLength={250} change={alt => change({ ...block, alt })}/>
      <WikiField label="Caption" value={block.caption} maxLength={1000} change={caption => change({ ...block, caption })}/>
      {!campaign.images.length && <p className="wp-help">Add images in DM Area’s Image Storage.</p>}
    </>}
    {block.type === "facts" && <FactsEditor caption="Rows" rows={block.facts} change={facts => change({ ...block, facts })}/>}
    {block.type === "links" && <ReferenceChoices label="Link to articles" options={campaign.lore.filter(row => row.id !== articleId).map(row => ({ value: row.id, label: row.title }))}
      selected={block.articleIds} change={articleIds => change({ ...block, articleIds })}/>}
    {block.type === "table" && <TableEditor block={block} change={change}/>}
  </div>;
}

function TableEditor({ block, change }: { block: Extract<WikiBlock, { type: "table" }>; change: (block: WikiBlock) => void }) {
  const { columns, rows } = block;
  return <>
    {columns.map((value, index) => <WikiField key={index} label={`Column ${index + 1}`} value={value}
      change={name => change({ ...block, columns: columns.map((column, i) => i === index ? name : column) })}/>)}
    <div className="wp-compact-actions">
      <Action secondary disabled={columns.length >= 8} onClick={() => change({ ...block, columns: [...columns, ""], rows: rows.map(row => ({ ...row, cells: [...row.cells, ""] })) })}>Add column</Action>
      <Action secondary disabled={columns.length <= 1} onClick={() => change({ ...block, columns: columns.slice(0, -1), rows: rows.map(row => ({ ...row, cells: row.cells.slice(0, -1) })) })}>Remove last column</Action>
    </div>
    {rows.map((row, index) => <FieldGroup key={row.id} label={`Row ${index + 1}`}>
      {row.cells.map((cell, col) => <WikiField key={col} label={`Row ${index + 1}, column ${col + 1}`} value={cell} maxLength={1000}
        change={value => change({ ...block, rows: rows.map(old => old.id === row.id ? { ...old, cells: old.cells.map((item, i) => i === col ? value : item) } : old) })}/>)}
      <Action secondary aria-label={`Remove table row ${index + 1}`} onClick={() => change({ ...block, rows: rows.filter(old => old.id !== row.id) })}>Remove row</Action>
    </FieldGroup>)}
    <Action secondary disabled={rows.length >= 60} onClick={() => change({ ...block, rows: [...rows, { id: id(), cells: columns.map(() => "") }] })}>Add row</Action>
  </>;
}
