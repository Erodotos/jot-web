import { describe, expect, it } from "vitest";
import { renderMarkdown, sanitizeHtml } from "../src/markdown/render";

/** Parse rendered HTML into a detached container so tests can query real DOM. */
function toDom(markdown: string): HTMLElement {
  return htmlToDom(renderMarkdown(markdown));
}

function htmlToDom(html: string): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = html;
  return container;
}

const DANGEROUS_TAGS = [
  "script",
  "iframe",
  "svg",
  "object",
  "embed",
  "style",
  "form",
  "math",
];
const URL_ATTRS = ["href", "src", "xlink:href", "action", "formaction"];

/**
 * Assert, at the DOM level, that HTML holds no element or attribute that could run code:
 * no dangerous tag, no `on*` handler, and no javascript:/vbscript:/data:/file: URL.
 */
function expectNoLiveContent(html: string): void {
  const dom = htmlToDom(html);

  for (const tag of DANGEROUS_TAGS) {
    expect(dom.querySelector(tag), `<${tag}> survived`).toBeNull();
  }

  for (const el of Array.from(dom.querySelectorAll("*"))) {
    for (const attr of Array.from(el.attributes)) {
      expect(attr.name.startsWith("on"), `handler ${attr.name} survived`).toBe(
        false,
      );
      if (URL_ATTRS.includes(attr.name)) {
        // Browsers ignore whitespace and control characters inside a scheme.
        const value = Array.from(attr.value)
          .filter((c) => c.charCodeAt(0) > 0x20)
          .join("")
          .toLowerCase();
        expect(value, `${attr.name}=${attr.value}`).not.toMatch(
          /^(javascript|vbscript|data|file):/,
        );
      }
    }
  }

  // No live tag in the serialised HTML either (escaped text like &lt;script is fine).
  expect(html).not.toMatch(/<script/i);
  expect(html).not.toMatch(/<iframe/i);
}

describe("renderMarkdown: CommonMark and GitHub-style features (FR-016a)", () => {
  it("renders CommonMark headings, emphasis, lists and code", () => {
    const dom = toDom(
      "# Title\n\n*em* **strong** `code`\n\n- one\n- two\n\n```\nblock\n```",
    );
    expect(dom.querySelector("h1")?.textContent).toBe("Title");
    expect(dom.querySelector("em")?.textContent).toBe("em");
    expect(dom.querySelector("strong")?.textContent).toBe("strong");
    expect(dom.querySelector("p code")?.textContent).toBe("code");
    expect(dom.querySelectorAll("ul > li")).toHaveLength(2);
    expect(dom.querySelector("pre code")?.textContent).toBe("block\n");
  });

  it("renders GitHub-style tables", () => {
    const dom = toDom("| a | b |\n| - | - |\n| 1 | 2 |");
    expect(dom.querySelectorAll("table thead th")).toHaveLength(2);
    expect(dom.querySelector("table tbody td")?.textContent).toBe("1");
  });

  it("renders strikethrough", () => {
    const dom = toDom("~~gone~~");
    expect(dom.querySelector("s")?.textContent).toBe("gone");
  });

  it("autolinks bare URLs", () => {
    const dom = toDom("see https://example.com/page now");
    const link = dom.querySelector("a");
    expect(link?.getAttribute("href")).toBe("https://example.com/page");
    expect(link?.textContent).toBe("https://example.com/page");
  });

  it("renders task lists as disabled checkboxes (display only)", () => {
    const dom = toDom("- [ ] todo\n- [x] done");
    const boxes = dom.querySelectorAll<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    expect(boxes).toHaveLength(2);
    expect(boxes[0]?.checked).toBe(false);
    expect(boxes[1]?.checked).toBe(true);
    boxes.forEach((box) => expect(box.disabled).toBe(true));
    expect(dom.querySelector("li")?.textContent?.trim()).toBe("todo");
  });

  it("keeps normal links and images", () => {
    const dom = toDom(
      "[site](https://example.com) ![alt](https://example.com/a.png)",
    );
    expect(dom.querySelector("a")?.getAttribute("href")).toBe(
      "https://example.com",
    );
    expect(dom.querySelector("img")?.getAttribute("src")).toBe(
      "https://example.com/a.png",
    );
  });

  it("shows raw HTML as text instead of rendering it", () => {
    const dom = toDom("<b>bold?</b>");
    expect(dom.querySelector("b")).toBeNull();
    expect(dom.textContent).toContain("<b>bold?</b>");
  });
});

describe("renderMarkdown: injection payloads never survive (FR-017, SC-006)", () => {
  const payloads: Record<string, string> = {
    "script tag": "<script>alert(1)</script>",
    "script tag inline": "hi <script>alert(1)</script> there",
    "img onerror": '<img src=x onerror="alert(1)">',
    "svg onload": '<svg onload="alert(1)"><circle r="1"/></svg>',
    "svg with nested script": "<svg><script>alert(1)</script></svg>",
    iframe: '<iframe src="https://evil.example"></iframe>',
    "iframe srcdoc": '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    "javascript: link": "[click](javascript:alert(1))",
    "javascript: link, mixed case and entities":
      "[click](JaVaScRiPt&#58;alert(1))",
    "javascript: link, whitespace": "[click]( javascript:alert(1))",
    "javascript: autolink": "<javascript:alert(1)>",
    "vbscript: link": "[click](vbscript:msgbox(1))",
    "javascript: image": "![x](javascript:alert(1))",
    "data: link":
      "[click](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)",
    "data: image with png": "![x](data:image/png;base64,iVBORw0KGgo=)",
    "data: image with svg":
      "![x](data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+)",
    "data: autolink": "<data:text/html,<script>alert(1)</script>>",
    "event handler via reference link":
      '[x]: javascript:alert(1) "t"\n\n[click][x]',
    "attribute breakout in link title":
      '[a](https://example.com "x\\" onmouseover=\\"alert(1)")',
    "style tag": "<style>body{display:none}</style>",
    "object/embed": '<object data="x.swf"></object><embed src="x.swf">',
    "form with action":
      '<form action="javascript:alert(1)"><button>go</button></form>',
    "math/mathml": '<math><a xlink:href="javascript:alert(1)">x</a></math>',
    "file: link": "[x](file:///etc/passwd)",
  };

  it.each(Object.entries(payloads))("neutralises %s", (_name, payload) => {
    expectNoLiveContent(renderMarkdown(payload));
  });

  it("never executes a payload when inserted into the document", () => {
    const calls: string[] = [];
    (window as unknown as { pwned: (s: string) => void }).pwned = (s) =>
      calls.push(s);
    const host = document.createElement("div");
    document.body.appendChild(host);
    host.innerHTML = renderMarkdown(
      [
        "<script>pwned('script')</script>",
        "<img src=x onerror=\"pwned('img')\">",
        "<svg onload=\"pwned('svg')\"></svg>",
        "[a](javascript:pwned('link'))",
      ].join("\n\n"),
    );
    host.querySelectorAll("a").forEach((a) => a.click());
    expect(calls).toEqual([]);
    host.remove();
  });
});

// markdown-it escapes raw HTML before DOMPurify sees it, so the payloads above never reach
// the sanitiser. These feed live HTML straight into it, so they fail if DOMPurify is removed.
describe("sanitizeHtml: the DOMPurify step holds on its own (FR-017, SC-006)", () => {
  const liveHtml: Record<string, string> = {
    "script tag": "<p>hi</p><script>alert(1)</script>",
    "img onerror": '<img src="x" onerror="alert(1)">',
    "svg onload": '<svg onload="alert(1)"><circle r="1"></circle></svg>',
    iframe: '<iframe src="https://evil.example"></iframe>',
    "javascript: href": '<a href="javascript:alert(1)">x</a>',
    "javascript: href with control chars":
      '<a href="java&#9;script:alert(1)">x</a>',
    "data: href": '<a href="data:text/html,<script>alert(1)</script>">x</a>',
    "data: img src": '<img src="data:image/png;base64,iVBORw0KGgo=">',
    "file: href": '<a href="file:///etc/passwd">x</a>',
    "style tag": "<style>body{display:none}</style>",
    "form with action":
      '<form action="javascript:alert(1)"><button>go</button></form>',
    "mathml link": '<math><a xlink:href="javascript:alert(1)">x</a></math>',
  };

  it.each(Object.entries(liveHtml))("neutralises %s", (_name, html) => {
    expectNoLiveContent(sanitizeHtml(html));
  });

  it("keeps safe markup, links and disabled task-list checkboxes", () => {
    const dom = htmlToDom(
      sanitizeHtml(
        '<p><a href="https://example.com">a</a> <a href="/notes/1">b</a> ' +
          '<a href="mailto:a@example.com">c</a></p>' +
          '<input type="checkbox" disabled="" checked="">',
      ),
    );
    const hrefs = Array.from(dom.querySelectorAll("a")).map((a) =>
      a.getAttribute("href"),
    );
    expect(hrefs).toEqual([
      "https://example.com",
      "/notes/1",
      "mailto:a@example.com",
    ]);
    const box = dom.querySelector<HTMLInputElement>("input");
    expect(box?.disabled).toBe(true);
    expect(box?.checked).toBe(true);
  });
});
