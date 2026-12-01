import { readFile } from "node:fs/promises";
import path from "node:path";
import { wp4EditorColors } from "./wp4-editor-colors.mjs";

// Compile the same workspaces for both sites. The WP4 entry gets only the
// allowlisted editor files, with its own data and storage adapters.
const scope = "?wp4-editor";
const arcadeScope = "?wp4-arcade";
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
const gameEntries = {
  snake: "app/components/snake-game.tsx",
  runner: "app/components/runner-game.tsx",
  partycolor: "app/components/party-color.tsx",
  osu: "app/components/osu-game.tsx",
  bossfight: "app/components/boss-fight-launcher.tsx",
  doodlejump: "app/components/doodle-jump-game.tsx",
};
const gameFiles = [
  ...Object.values(gameEntries),
  "app/components/boss-fight.tsx", "app/components/boss-fight-phase2.tsx", "app/components/boss-fight-buu.tsx",
  "app/components/boss-fight-intro.tsx", "app/components/retro-styles.tsx", "app/components/shared-styles.tsx",
  "app/components/use-visibility.tsx",
];
const gameAssets = new Set(["Gnarpy_Boss1.png", "Gnarpy_Miku_Boss2.png", "AlienShip.png", "AlienSaucer.png",
  "Paw.png", "Green_Sword.png", "Fancy_Man_Stand.png", "Fancy_Man_Jump.png"].map(file => `assets/figma/${file}`));
const gameAdapters = new Set(["app/components/safe-storage", "app/components/game-leaderboard", "lib/app-store"]);

export function wp4EditorModules(root = process.cwd()) {
  const src = path.resolve(root, "src");
  const approved = new Map(shared.map(file => [file.replace(/\.tsx?$/, ""), file]));
  const approvedGames = new Map(gameFiles.map(file => [file.replace(/\.tsx?$/, ""), file]));
  const scopedFile = (file, mode = scope) => path.join(src, file).replaceAll("\\", "/") + mode;
  return {
    name: "wp4-editor-modules",
    enforce: "pre",
    resolveId(specifier, importer) {
      if (specifier.startsWith("@wp4-editor/")) {
        const file = entries[specifier.slice("@wp4-editor/".length)];
        if (!file) throw new Error(`Unknown WP4 editor: ${specifier}`);
        return scopedFile(file);
      }
      if (specifier.startsWith("@wp4-arcade/")) {
        const file = gameEntries[specifier.slice("@wp4-arcade/".length)];
        if (!file) throw new Error(`Unknown WP4 game: ${specifier}`);
        return scopedFile(file, arcadeScope);
      }
      const isArcade = importer?.endsWith(arcadeScope);
      const mode = isArcade ? arcadeScope : scope;
      if (!importer?.endsWith(mode)) return null;
      if (/^(?:react(?:\/jsx-(?:dev-)?runtime)?|react-dom(?:\/client)?|react-router|lucide-react|re-resizable|\/@react-refresh)$/.test(specifier)) return null;
      const absolute = specifier.startsWith("@/") ? path.join(src, specifier.slice(2)) :
        specifier.startsWith(".") ? path.resolve(path.dirname(importer.slice(0, -mode.length)), specifier) :
        path.isAbsolute(specifier) ? specifier : "";
      const key = path.relative(src, absolute).replaceAll("\\", "/").replace(/\.tsx?$/, "");
      if (isArcade) {
        if (gameAdapters.has(key)) return path.join(src, "wp4/arcade-runtime.ts").replaceAll("\\", "/");
        if (approvedGames.has(key)) return scopedFile(approvedGames.get(key), arcadeScope);
        if (gameAssets.has(key)) return path.join(src, key).replaceAll("\\", "/");
        throw new Error(`Unexpected WP4 game dependency: ${specifier} in ${path.basename(importer)}`);
      }
      if (Object.hasOwn(replacements, key)) return path.join(src, "wp4/editor-runtime", replacements[key]).replaceAll("\\", "/");
      if (approved.has(key)) return scopedFile(approved.get(key));
      throw new Error(`Unexpected WP4 editor dependency: ${specifier} in ${path.basename(importer)}`);
    },
    async load(filename) {
      if (filename.endsWith(scope)) return readFile(filename.slice(0, -scope.length), "utf8");
      if (filename.endsWith(arcadeScope)) return readFile(filename.slice(0, -arcadeScope.length), "utf8");
      if (filename.endsWith("/src/wp4/editor-workspace.css")) {
        const files = shared.filter(file => file.startsWith("app/components/")).map(file => path.join(src, file));
        files.forEach(file => this.addWatchFile(file));
        const sources = await Promise.all(files.map(file => readFile(file, "utf8")));
        return `${await readFile(filename, "utf8")}\n${wp4EditorColors(sources)}`;
      }
      if (filename.endsWith("/src/wp4/arcade-games.css")) {
        const files = gameFiles.map(file => path.join(src, file));
        files.forEach(file => this.addWatchFile(file));
        const sources = await Promise.all(files.map(file => readFile(file, "utf8")));
        return `${await readFile(filename, "utf8")}\n${wp4EditorColors(sources, ".wp-arcade-game")}`;
      }
      return null;
    },
  };
}
