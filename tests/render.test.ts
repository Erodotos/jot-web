import { describe, expect, it } from "vitest";
import { renderMarkdown } from "../src/markdown/render";

/** Parse rendered HTML into a detached container so tests can query real DOM. */
function toDom(markdown: string): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = renderMarkdown(markdown);
  return container;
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
  };

  const dangerousTags = [
    "script",
    "iframe",
    "svg",
    "object",
    "embed",
    "style",
    "form",
    "math",
  ];

  it.each(Object.entries(payloads))("neutralises %s", (_name, payload) => {
    const html = renderMarkdown(payload);
    const dom = toDom(payload);

    for (const tag of dangerousTags) {
      expect(dom.querySelector(tag), `<${tag}> survived`).toBeNull();
    }

    for (const el of Array.from(dom.querySelectorAll("*"))) {
      for (const attr of Array.from(el.attributes)) {
        expect(
          attr.name.startsWith("on"),
          `handler ${attr.name} survived`,
        ).toBe(false);
        if (
          ["href", "src", "xlink:href", "action", "formaction"].includes(
            attr.name,
          )
        ) {
          // Browsers ignore whitespace and control characters inside a scheme.
          const value = Array.from(attr.value)
            .filter((c) => c.charCodeAt(0) > 0x20)
            .join("")
            .toLowerCase();
          expect(value, `${attr.name}=${attr.value}`).not.toMatch(
            /^(javascript|vbscript|data):/,
          );
        }
      }
    }

    // Belt and braces: no live tag in the serialised HTML (escaped text like &lt;script is fine).
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<iframe/i);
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
