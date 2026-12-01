const editorScope = ".wp-editor-workspace :where(:not([data-wiki-content], [data-wiki-content] *))";

// The reused workspaces also carry the original site's fixed chrome colors.
// Map those to the active WP4 palette while leaving authored previews alone.
export function wp4EditorColors(sources, scope = editorScope) {
  const colors = new Set(sources.flatMap(source => Array.from(source.matchAll(/#[\da-f]{6}(?![\da-f])/gi), match => match[0].toUpperCase())));
  const groups = new Map();
  function add(property, token, selectors) {
    const declaration = `${property}:var(--${token})!important`;
    if (!groups.has(declaration)) groups.set(declaration, []);
    groups.get(declaration).push(...selectors);
  }

  for (const hex of colors) {
    const [red, green, blue] = [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map(channel => parseInt(channel, 16));
    const rgb = `rgb(${red}, ${green}, ${blue})`;
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const blueChrome = blue > red + 12 && blue >= green;
    const background = max < 45 ? "wp-user-panel" : max < 82 ? "wp-surface" : "wp-editor-tint";
    const foreground = red > green + 30 && red > blue + 18 ? "player-hpCritical" :
      blueChrome && max >= 115 && max < 218 ? "wp-user-accent" : max < 132 ? "wp-muted-text" : "wp-user-text";
    const backgroundClasses = [hex, hex.toLowerCase()].map(value => `[class~="bg-[${value}]"]`);
    add("background", background, [`[style*="background: ${rgb}"]`, `[style*="background-color: ${rgb}"]`, ...new Set(backgroundClasses)]);
    add("color", foreground, [`[style^="color: ${rgb}"]`, `[style*="; color: ${rgb}"]`]);
    add("border-color", max > 97 && max < 210 && max - min > 50 ? "wp-user-accent" : "wp-outline", [
      `[style*="border-color: ${rgb}"]`, `[style*="solid ${rgb}"]`, `[style*="dashed ${rgb}"]`, `[style*="dotted ${rgb}"]`,
    ]);
    if (blueChrome && max < 89) {
      add("background", background, [`[style*="gradient("][style*="${rgb}"]`]);
    }
  }

  return Array.from(groups, ([declaration, selectors]) => `${scope}:is(${selectors.join(",")}){${declaration}}`).join("\n");
}
