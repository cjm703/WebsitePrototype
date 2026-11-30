declare module "@wp4-editor/items" {
  export const DMItemManagerSection: typeof import("../app/components/dm-item-manager-section").DMItemManagerSection;
}
declare module "@wp4-editor/cards" {
  export const DMCardManagerSection: typeof import("../app/components/dm-card-manager-section").DMCardManagerSection;
}
declare module "@wp4-editor/wiki" {
  export const WikiEditor: typeof import("../app/components/wiki-editor").WikiEditor;
}
declare module "@wp4-editor/nodes" {
  export const DMNodeTreeBuilder: typeof import("../app/components/node-trees").DMNodeTreeBuilder;
}
declare module "@wp4-editor/article" {
  export const InetPage: typeof import("../app/components/inet-page").InetPage;
}
declare module "@wp4-editor/tags" {
  export const DMTagsSection: typeof import("../app/components/dm-tags-section").DMTagsSection;
}
declare module "@wp4-editor/formatted-text" {
  export const RenderFormattedText: typeof import("../app/components/render-text").RenderFormattedText;
  export const refreshWikiArticleLookup: typeof import("../app/components/render-text").refreshWikiArticleLookup;
}
