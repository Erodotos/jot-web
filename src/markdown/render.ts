// The one place note Markdown becomes HTML (ADR 0006). Preview and view both call
// renderMarkdown, so what the editor previews is exactly what the reader sees.
import DOMPurify from "dompurify";
import MarkdownIt from "markdown-it";
import taskLists from "markdown-it-task-lists";

// Only these URL schemes may appear in a link or image. Relative URLs and #fragments are
// allowed too. Everything else, including every data: URL, is dropped (FR-017, SC-006).
const SAFE_URL = /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i;
const DATA_URL = /^\s*data:/i;

const md = new MarkdownIt({
  html: false, // raw HTML in a note is shown as text, never rendered (FR-016a)
  linkify: true, // bare URLs become links
}).use(taskLists, { enabled: false }); // checkboxes are display only

// markdown-it already rejects javascript:, vbscript: and file:, but it lets some data:image
// URLs through. Notes may not embed data URLs at all.
const defaultValidateLink = md.validateLink.bind(md);
md.validateLink = (url) => !DATA_URL.test(url) && defaultValidateLink(url);

// A dedicated DOMPurify instance, so the hook below cannot affect any other caller.
const purify = DOMPurify(window);
purify.addHook("uponSanitizeAttribute", (_node, data) => {
  // DOMPurify allows data: URIs on <img> by default; this second line of defence removes them.
  if (DATA_URL.test(data.attrValue)) data.keepAttr = false;
});

/**
 * The DOMPurify step on its own. Exported so tests can prove the sanitiser holds even if
 * markdown-it ever let raw HTML through; app code should call renderMarkdown.
 */
export function sanitizeHtml(html: string): string {
  return purify.sanitize(html, {
    USE_PROFILES: { html: true }, // markdown-it never emits SVG or MathML, so allow neither
    ALLOWED_URI_REGEXP: SAFE_URL,
    FORBID_TAGS: ["style", "form"],
  });
}

/** Render note Markdown to sanitised HTML that is safe to insert with innerHTML. */
export function renderMarkdown(markdown: string): string {
  return sanitizeHtml(md.render(markdown));
}
