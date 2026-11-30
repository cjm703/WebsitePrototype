export const WIKI_BLOCKS = [
  ["text", "Rich Text"], ["heading", "Heading"], ["image", "Image"], ["callout", "Callout"],
  ["table", "Reference Table"], ["facts", "Key-Value"], ["spoiler", "Spoiler"], ["links", "Wiki Links"], ["divider", "Divider"],
] as const;

export type WikiBlockType = typeof WIKI_BLOCKS[number][0];
export type WikiFact = { id: string; label: string; value: string };
type BlockFrame = { id: string; width?: "full" | "half"; tone?: "plain" | "framed" };
export type WikiBlock = BlockFrame & (
  | { type: "text"; text: string }
  | { type: "heading"; title: string; level: 2 | 3 }
  | { type: "image"; imageId: string; alt: string; caption: string }
  | { type: "callout"; title: string; text: string }
  | { type: "spoiler"; title: string; text: string }
  | { type: "table"; title: string; columns: string[]; rows: { id: string; cells: string[] }[] }
  | { type: "facts"; title: string; facts: WikiFact[] }
  | { type: "links"; title: string; articleIds: string[] }
  | { type: "divider"; title: string }
);

export const wikiBlockName = (type: WikiBlockType) => WIKI_BLOCKS.find(row => row[0] === type)?.[1] ?? "Block";
export const wikiBlockLimit = 150;
const blockDefaults: { [Kind in WikiBlockType]: Omit<Extract<WikiBlock, { type: Kind }>, keyof BlockFrame | "type"> } = {
  text: { text: "" },
  heading: { title: "", level: 2 },
  image: { imageId: "", caption: "", alt: "" },
  callout: { title: "", text: "" },
  table: { title: "", columns: ["", ""], rows: [] },
  facts: { title: "", facts: [] },
  spoiler: { title: "", text: "" },
  links: { title: "", articleIds: [] },
  divider: { title: "" },
};

export function newWikiBlock(type: WikiBlockType, id: string): WikiBlock {
  return { id, type, ...structuredClone(blockDefaults[type]) } as WikiBlock;
}

export function articleBlocks(article: { body: string; blocks?: WikiBlock[] }): WikiBlock[] {
  if (article.blocks) return article.blocks;
  const blocks: WikiBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    const text = paragraph.join("\n").trim();
    if (text) blocks.push({ id: `legacy-${blocks.length}`, type: "text", text });
    paragraph = [];
  };
  for (const line of article.body.split(/\r?\n/)) {
    const match = /^(#{1,3})\s+(.+)$/.exec(line);
    if (match && match[2].length <= 160 && blocks.length < wikiBlockLimit - 2) {
      flush();
      blocks.push({ id: `legacy-${blocks.length}`, type: "heading", level: match[1].length === 3 ? 3 : 2, title: match[2] });
    } else {
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}

export function wikiPlainBody(blocks: WikiBlock[]) {
  return blocks.map(block => {
    switch (block.type) {
      case "text": return block.text;
      case "heading": return `${block.level === 3 ? "###" : "##"} ${block.title}`;
      case "image": return [block.alt, block.caption].join("\n");
      case "facts": return [block.title, ...block.facts.map(row => [row.label, row.value].join(" "))].join("\n");
      case "table": return [block.title, block.columns.join(" | "), ...block.rows.map(row => row.cells.join(" | "))].join("\n");
      case "callout": return [block.title, block.text].join("\n");
      case "spoiler": return block.title;
      default: return block.title;
    }
  }).filter(Boolean).join("\n\n").slice(0, 50000);
}

export function wikiArticleLinks(article: { relatedIds?: string[]; blocks?: WikiBlock[] }) {
  return [...new Set([...(article.relatedIds ?? []), ...(article.blocks ?? []).flatMap(block => block.type === "links" ? block.articleIds : [])])];
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown, max = 50000): value is string => typeof value === "string" && value.length <= max;
const reference = (value: unknown) => text(value, 100);
const title = (value: unknown) => text(value, 160);
function recordList(value: unknown, max: number, valid: (row: Record<string, unknown>) => boolean) {
  if (!Array.isArray(value) || value.length > max) return false;
  const ids = new Set<string>();
  return value.every(row => {
    if (!object(row) || !text(row.id, 100) || !row.id || ids.has(row.id) || !valid(row)) return false;
    ids.add(row.id);
    return true;
  });
}

export function validWikiFacts(value: unknown) {
  return recordList(value, 40, row => title(row.label) && text(row.value, 1000));
}

export function validWikiBlocks(value: unknown) {
  return recordList(value, wikiBlockLimit, block => {
    if (block.width !== undefined && block.width !== "full" && block.width !== "half") return false;
    if (block.tone !== undefined && block.tone !== "plain" && block.tone !== "framed") return false;
    switch (block.type) {
      case "text": return text(block.text);
      case "heading": return title(block.title) && (block.level === 2 || block.level === 3);
      case "image": return reference(block.imageId) && text(block.alt, 250) && text(block.caption, 1000);
      case "callout": case "spoiler": return title(block.title) && text(block.text);
      case "facts": return title(block.title) && validWikiFacts(block.facts);
      case "links": return title(block.title) && Array.isArray(block.articleIds) && block.articleIds.length <= 2000 && block.articleIds.every(reference);
      case "divider": return title(block.title);
      case "table": {
        const columns = block.columns;
        return title(block.title) && Array.isArray(columns) && columns.length > 0 && columns.length <= 8 && columns.every(title) &&
          recordList(block.rows, 60, row => Array.isArray(row.cells) && row.cells.length === columns.length && row.cells.every(cell => text(cell, 1000)));
      }
      default: return false;
    }
  });
}
