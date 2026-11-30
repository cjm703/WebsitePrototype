import { sanitizeRichHtml } from "../lib/sanitize-rich-html";
import { wikiArticlePath } from "./navigation";

export function RecordText({ text, html }: { text: string; html?: string }) {
  if (html === undefined || typeof DOMParser === "undefined") return <p className="wp-preserve-text">{text}</p>;
  const document = new DOMParser().parseFromString(sanitizeRichHtml(html), "text/html");
  for (const link of document.body.querySelectorAll("a[data-article-id]")) {
    const articleId = link.getAttribute("data-article-id");
    if (articleId) link.setAttribute("href", `/wp4${wikiArticlePath(articleId)}`);
  }
  return <div className="wp-record-rich-text" dangerouslySetInnerHTML={{ __html: document.body.innerHTML }}/>;
}
