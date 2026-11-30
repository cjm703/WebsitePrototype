import { readFile } from "node:fs/promises";
import path from "node:path";
import { wp4EditorColors } from "./wp4-editor-colors.mjs";

// Compile the same workspaces for both sites. The WP4 entry gets only the
// allowlisted editor files, with its own data and storage adapters.
const scope = "?wp4-editor";
const entries = {
  items: "app/components/dm-item-manager-section.tsx",
  cards: "app/components/dm-card-manager-section.tsx",
  wiki: "app/components/wiki-editor.tsx",
  nodes: "app/components/node-trees.tsx",
  article: "app/components/inet-page.tsx",
  tags: "app/components/dm-tags-section.tsx",
  "formatted-text": "app/components/render-text.tsx",
};
const shared = [
  ...Object.values(entries),
  "app/components/types.tsx", "app/components/retro-styles.tsx", "app/components/shared-styles.tsx",
  "app/components/dm-styles.tsx", "app/components/rich-text-editor.tsx", "app/components/tag-field-renderer.tsx",
  "app/components/tag-profile-integration.ts", "app/components/image-storage-picker.tsx", "app/components/page-icons.tsx",
  "app/components/wiki-templates.tsx", "app/components/wiki-link-dialog.tsx",
  "lib/weight-rules.ts", "lib/item-combat-rules.ts", "lib/card-placement.ts", "lib/sanitize-rich-html.ts",
  "lib/wiki-panel-layout.ts", "lib/wiki-article-blocks.ts", "lib/wiki-article-relationships.ts", "lib/image-storage.ts", "lib/wiki-visibility.ts",
];
const replacements = {
  "app/components/safe-storage": "storage.ts",
  "lib/player-state-api": "services.ts",
  "lib/app-store": "services.ts",
  "lib/wiki-routes": "wiki-routes.ts",
  "app/data/campaign-ability-pack": "empty-catalog.ts",
  "app/data/lotus-node-tree-pack": "empty-catalog.ts",
  "app/components/initial-data": "empty-catalog.ts",
};

export function wp4EditorModules(root = process.cwd()) {
  const src = path.resolve(root, "src");
  const approved = new Map(shared.map(file => [file.replace(/\.tsx?$/, ""), file]));
  const scopedFile = file => path.join(src, file).replaceAll("\\", "/") + scope;
  return {
    name: "wp4-editor-modules",
    enforce: "pre",
    resolveId(specifier, importer) {
      if (specifier.startsWith("@wp4-editor/")) {
        const file = entries[specifier.slice("@wp4-editor/".length)];
        if (!file) throw new Error(`Unknown WP4 editor: ${specifier}`);
        return scopedFile(file);
      }
      if (!importer?.endsWith(scope)) return null;
      if (/^(?:react(?:\/jsx-(?:dev-)?runtime)?|react-dom(?:\/client)?|react-router|lucide-react|re-resizable|\/@react-refresh)$/.test(specifier)) return null;
      const absolute = specifier.startsWith("@/") ? path.join(src, specifier.slice(2)) :
        specifier.startsWith(".") ? path.resolve(path.dirname(importer.slice(0, -scope.length)), specifier) :
        path.isAbsolute(specifier) ? specifier : "";
      const key = path.relative(src, absolute).replaceAll("\\", "/").replace(/\.tsx?$/, "");
      if (Object.hasOwn(replacements, key)) return path.join(src, "wp4/editor-runtime", replacements[key]).replaceAll("\\", "/");
      if (approved.has(key)) return scopedFile(approved.get(key));
      throw new Error(`Unexpected WP4 editor dependency: ${specifier} in ${path.basename(importer)}`);
    },
    async load(filename) {
      if (filename.endsWith(scope)) return readFile(filename.slice(0, -scope.length), "utf8");
      if (filename.endsWith("/src/wp4/editor-workspace.css")) {
        const files = shared.filter(file => file.startsWith("app/components/")).map(file => path.join(src, file));
        files.forEach(file => this.addWatchFile(file));
        const sources = await Promise.all(files.map(file => readFile(file, "utf8")));
        return `${await readFile(filename, "utf8")}\n${wp4EditorColors(sources)}`;
      }
      return null;
    },
  };
}
