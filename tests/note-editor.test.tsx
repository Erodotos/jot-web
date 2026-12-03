import { act, fireEvent, render, screen, within } from "@testing-library/react";
import {
  createMemoryRouter,
  RouterProvider,
  type RouteObject,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "../src/App";
import { AuthProvider } from "../src/auth/AuthContext";
import { NoteEditor } from "../src/notes/NoteEditor";

vi.mock("../src/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn() } };
});

import {
  ApiError,
  GENERIC_ERROR_MESSAGE,
  api,
  type Note,
} from "../src/api/client";

const get = vi.mocked(api.get) as unknown as ReturnType<typeof vi.fn>;
const post = vi.mocked(api.post) as unknown as ReturnType<typeof vi.fn>;
const put = vi.mocked(api.put) as unknown as ReturnType<typeof vi.fn>;

const saved = (over: Partial<Note> = {}): Note => ({
  id: "n1",
  title: "Groceries",
  body: "- milk",
  version: 1,
  created_at: "2026-12-03T10:00:00Z",
  updated_at: "2026-12-03T10:00:00Z",
  ...over,
});

// The editor alone at /notes/new, with stand-ins for the list and the note page.
function renderEditor(element: React.ReactNode = <NoteEditor />) {
  const testRoutes: RouteObject[] = [
    { path: "/", element: <h1>List page</h1> },
    { path: "/notes/new", element },
    { path: "/notes/:id", element: <h1>Note page</h1> },
  ];
  const router = createMemoryRouter(testRoutes, {
    initialEntries: ["/", "/notes/new"],
    initialIndex: 1,
  });
  get.mockResolvedValue(ana);
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
  return router;
}

const ana = {
  id: "u1",
  email: "ana@example.com",
  created_at: "2026-12-01T00:00:00Z",
};

// The whole app, signed in, so the header's Log out goes through the real AuthProvider.
async function renderAppAtEditor() {
  get.mockImplementation(async (path: string) =>
    path === "/me" ? ana : { items: [] },
  );
  const router = createMemoryRouter(routes, { initialEntries: ["/notes/new"] });
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
  await screen.findByLabelText("Title");
  return router;
}

function type(label: "Title" | "Body", value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const preview = () => screen.getByRole("region", { name: "Preview" });
const saveButton = () => screen.getByRole("button", { name: "Save" });

function beforeUnload(): Event {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event;
}

let confirmSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  put.mockReset();
  confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
});

afterEach(() => {
  confirmSpy.mockRestore();
});

describe("creating a note (US2 scenario 1)", () => {
  it("saves the title and body with POST /notes and opens the new note", async () => {
    post.mockResolvedValue(saved());
    const router = renderEditor();
    type("Title", "Groceries");
    type("Body", "- milk");
    fireEvent.click(saveButton());
    expect(
      await screen.findByRole("heading", { name: "Note page" }),
    ).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/notes", {
      title: "Groceries",
      body: "- milk",
    });
    expect(router.state.location.pathname).toBe("/notes/n1");
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("saves with Ctrl+S and with Cmd+S, and stops the browser's own save", async () => {
    post.mockResolvedValue(saved());
    renderEditor();
    type("Title", "Groceries");
    const ctrl = fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(ctrl).toBe(false); // default prevented
    await screen.findByRole("heading", { name: "Note page" });
    expect(post).toHaveBeenCalledTimes(1);

    post.mockClear();
    renderEditor();
    type("Body", "text");
    fireEvent.keyDown(window, { key: "S", metaKey: true });
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  });

  it("never saves on its own while the user types (no autosave)", async () => {
    vi.useFakeTimers();
    try {
      renderEditor();
      type("Title", "Draft");
      type("Body", "words");
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      expect(post).not.toHaveBeenCalled();
      expect(put).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts one save at a time, however often Ctrl+S is pressed", async () => {
    let finish: (note: Note) => void = () => {};
    post.mockReturnValue(new Promise<Note>((resolve) => (finish = resolve)));
    renderEditor();
    type("Title", "Groceries");
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    fireEvent.keyDown(window, { key: "s", ctrlKey: true, repeat: true });
    fireEvent.click(saveButton());
    expect(post).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Title")).toHaveAttribute("readonly");
    await act(async () => finish(saved()));
    await screen.findByRole("heading", { name: "Note page" });
  });

  it("updates the created note on later saves instead of creating another", async () => {
    const onSaved = vi.fn();
    post.mockResolvedValue(saved({ id: "n9", version: 1 }));
    put.mockResolvedValue(saved({ id: "n9", version: 2 }));
    renderEditor(<NoteEditor onSaved={onSaved} />);
    type("Title", "First");
    fireEvent.click(saveButton());
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    type("Title", "Second");
    fireEvent.click(saveButton());
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledTimes(2));
    expect(post).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith("/notes/n9", {
      title: "Second",
      body: "",
      version: 1,
    });
  });

  it("allows a note with only a title or only a body", () => {
    renderEditor();
    type("Body", "just a body");
    expect(saveButton()).toBeEnabled();
    type("Body", "");
    type("Title", "just a title");
    expect(saveButton()).toBeEnabled();
  });

  it("shows the server's field messages when it refuses the note", async () => {
    post.mockRejectedValue(
      new ApiError(422, "validation_failed", "Check the fields", {
        title: "Title is too long",
      }),
    );
    renderEditor();
    type("Title", "x");
    fireEvent.click(saveButton());
    expect(await screen.findByText("Title is too long")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Check the fields");
    expect(screen.getByLabelText("Title")).toHaveValue("x");
  });

  it("shows the generic message on a server or network failure and keeps the edits", async () => {
    post.mockRejectedValue(new ApiError(0, null, GENERIC_ERROR_MESSAGE));
    renderEditor();
    type("Body", "keep me");
    fireEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      GENERIC_ERROR_MESSAGE,
    );
    expect(screen.getByLabelText("Body")).toHaveValue("keep me");
  });
});

describe("live preview (US2 scenarios 2 and 3, FR-016)", () => {
  it("renders the Markdown as the body changes, without saving", () => {
    renderEditor();
    type("Body", "# Hello\n\n**bold**");
    expect(
      within(preview()).getByRole("heading", { name: "Hello" }),
    ).toBeInTheDocument();
    expect(preview().querySelector("strong")).toHaveTextContent("bold");
    type("Body", "## Changed");
    expect(
      within(preview()).getByRole("heading", { name: "Changed" }),
    ).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("removes scripts, event handlers and javascript: links from the preview", () => {
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    renderEditor();
    type(
      "Body",
      [
        "<script>alert(1)</script>",
        '<img src="x" onerror="alert(2)">',
        "[click](javascript:alert(3))",
        '<a href="javascript:alert(4)">raw</a>',
      ].join("\n\n"),
    );
    const html = preview().innerHTML;
    expect(preview().querySelector("script")).toBeNull();
    expect(preview().querySelector("[onerror]")).toBeNull();
    expect(preview().querySelector("img")).toBeNull();
    for (const a of preview().querySelectorAll("a")) {
      expect(a.getAttribute("href") ?? "").not.toMatch(/^\s*javascript:/i);
    }
    expect(html).not.toMatch(/<script/i);
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it("updates within half a second for a 10,000-character body (SC-002)", () => {
    renderEditor();
    const line = "Some *Markdown* text with a [link](https://example.com).\n";
    const marker = "\n\nLAST-MARKER";
    const body =
      line
        .repeat(Math.ceil(10_000 / line.length))
        .slice(0, 10_000 - marker.length) + marker;
    expect(body).toHaveLength(10_000);

    const start = performance.now();
    type("Body", body);
    const elapsed = performance.now() - start;
    expect(preview()).toHaveTextContent("LAST-MARKER");
    expect(elapsed).toBeLessThan(500);

    // and a single keystroke on top of that body
    const again = performance.now();
    type("Body", body + "!");
    expect(performance.now() - again).toBeLessThan(500);
    expect(preview().textContent).toContain("!");
  });
});

describe("client-side limits (contract NoteCreate)", () => {
  it("accepts a 200-character title and refuses 201 with a clear message", () => {
    renderEditor();
    type("Title", "t".repeat(200));
    expect(saveButton()).toBeEnabled();
    type("Title", "t".repeat(201));
    expect(saveButton()).toBeDisabled();
    expect(
      screen.getByText("Title must be at most 200 characters."),
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(post).not.toHaveBeenCalled();
  });

  it("counts characters, not UTF-16 units, as the contract does", () => {
    renderEditor();
    type("Title", "😀".repeat(200)); // 400 UTF-16 units, 200 characters
    expect(saveButton()).toBeEnabled();
  });

  it("accepts a 100,000-character body and refuses 100,001", () => {
    renderEditor();
    type("Body", "b".repeat(100_000));
    expect(saveButton()).toBeEnabled();
    type("Body", "b".repeat(100_001));
    expect(saveButton()).toBeDisabled();
    expect(
      screen.getByText("Body must be at most 100,000 characters."),
    ).toBeInTheDocument();
  });

  it("cannot save an entirely empty note, even one of only spaces", () => {
    renderEditor();
    expect(saveButton()).toBeDisabled();
    type("Title", "   ");
    type("Body", "\n\t ");
    expect(saveButton()).toBeDisabled();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(post).not.toHaveBeenCalled();
  });
});

describe("unsaved-changes guard (FR-015a)", () => {
  it("lets the user leave without asking when nothing changed", async () => {
    renderEditor();
    fireEvent.click(screen.getByRole("link", { name: "Back to notes" }));
    expect(
      await screen.findByRole("heading", { name: "List page" }),
    ).toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(beforeUnload().defaultPrevented).toBe(false);
  });

  it("asks before in-app navigation and stays when the user cancels", async () => {
    const router = renderEditor();
    type("Body", "unsaved");
    fireEvent.click(screen.getByRole("link", { name: "Back to notes" }));
    await vi.waitFor(() => expect(confirmSpy).toHaveBeenCalledTimes(1));
    expect(router.state.location.pathname).toBe("/notes/new");
    expect(screen.getByLabelText("Body")).toHaveValue("unsaved");

    // browser Back is an in-app navigation too
    await act(() => router.navigate(-1));
    await vi.waitFor(() => expect(confirmSpy).toHaveBeenCalledTimes(2));
    expect(router.state.location.pathname).toBe("/notes/new");
  });

  it("leaves and discards when the user confirms", async () => {
    confirmSpy.mockReturnValue(true);
    renderEditor();
    type("Title", "unsaved");
    fireEvent.click(screen.getByRole("link", { name: "Back to notes" }));
    expect(
      await screen.findByRole("heading", { name: "List page" }),
    ).toBeInTheDocument();
    expect(confirmSpy).toHaveBeenCalledTimes(1);
  });

  it("asks the browser to confirm closing the tab only while there are unsaved changes", async () => {
    post.mockResolvedValue(saved());
    renderEditor();
    expect(beforeUnload().defaultPrevented).toBe(false);
    type("Title", "Groceries");
    expect(beforeUnload().defaultPrevented).toBe(true);
    type("Title", "");
    expect(beforeUnload().defaultPrevented).toBe(false);
  });

  it("does not ask again once the changes are saved", async () => {
    post.mockResolvedValue(saved());
    renderEditor();
    type("Title", "Groceries");
    fireEvent.click(saveButton());
    await screen.findByRole("heading", { name: "Note page" });
    expect(beforeUnload().defaultPrevented).toBe(false);
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("vetoes Log out when the user keeps the edits", async () => {
    const router = await renderAppAtEditor();
    type("Body", "unsaved");
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    await vi.waitFor(() => expect(confirmSpy).toHaveBeenCalledTimes(1));
    expect(post).not.toHaveBeenCalledWith("/auth/logout");
    expect(router.state.location.pathname).toBe("/notes/new");
    expect(screen.getByLabelText("Body")).toHaveValue("unsaved");
  });

  it("logs out after the user confirms, asking only once", async () => {
    confirmSpy.mockReturnValue(true);
    post.mockResolvedValue(undefined);
    await renderAppAtEditor();
    type("Body", "unsaved");
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(
      await screen.findByRole("heading", { name: "Log in" }),
    ).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/auth/logout");
    expect(confirmSpy).toHaveBeenCalledTimes(1);
  });

  it("logs out without asking when nothing changed", async () => {
    post.mockResolvedValue(undefined);
    await renderAppAtEditor();
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(
      await screen.findByRole("heading", { name: "Log in" }),
    ).toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("keeps guarding the edits when a confirmed Log out fails", async () => {
    confirmSpy.mockReturnValue(true);
    post.mockRejectedValue(new ApiError(0, null, GENERIC_ERROR_MESSAGE));
    await renderAppAtEditor();
    type("Body", "unsaved");
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(await screen.findByText(/could not log out/i)).toBeInTheDocument();
    expect(beforeUnload().defaultPrevented).toBe(true);
    confirmSpy.mockReturnValue(false);
    fireEvent.click(screen.getByRole("link", { name: "Back to notes" }));
    await vi.waitFor(() => expect(confirmSpy).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Body")).toHaveValue("unsaved");
  });
});

describe("editing an existing note (for the note page, T017)", () => {
  it("starts from the note, sends PUT with the loaded version, then the new one", async () => {
    const onSaved = vi.fn();
    put
      .mockResolvedValueOnce(saved({ title: "Edited", version: 4 }))
      .mockResolvedValueOnce(saved({ title: "Edited again", version: 5 }));
    renderEditor(<NoteEditor note={saved({ version: 3 })} onSaved={onSaved} />);
    expect(screen.getByLabelText("Title")).toHaveValue("Groceries");
    expect(screen.getByLabelText("Body")).toHaveValue("- milk");
    expect(beforeUnload().defaultPrevented).toBe(false);

    type("Title", "Edited");
    fireEvent.click(saveButton());
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(put).toHaveBeenCalledWith("/notes/n1", {
      title: "Edited",
      body: "- milk",
      version: 3,
    });
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ version: 4 }),
    );
    expect(post).not.toHaveBeenCalled();
    expect(beforeUnload().defaultPrevented).toBe(false);

    type("Title", "Edited again");
    fireEvent.click(saveButton());
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledTimes(2));
    expect(put).toHaveBeenLastCalledWith("/notes/n1", {
      title: "Edited again",
      body: "- milk",
      version: 4,
    });
  });

  it("can save an unchanged note (every save is a version)", async () => {
    put.mockResolvedValue(saved({ version: 2 }));
    renderEditor(<NoteEditor note={saved()} />);
    expect(saveButton()).toBeEnabled();
    fireEvent.click(saveButton());
    await vi.waitFor(() => expect(put).toHaveBeenCalledTimes(1));
  });
});
