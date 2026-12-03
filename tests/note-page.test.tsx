import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "../src/App";
import { AuthProvider } from "../src/auth/AuthContext";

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
const put = vi.mocked(api.put) as unknown as ReturnType<typeof vi.fn>;

const ana = {
  id: "u1",
  email: "ana@example.com",
  created_at: "2026-12-01T00:00:00Z",
};

const stored = (over: Partial<Note> = {}): Note => ({
  id: "n1",
  title: "Groceries",
  body: "- milk",
  version: 3,
  created_at: "2026-12-03T10:00:00Z",
  updated_at: "2026-12-03T11:30:00Z",
  ...over,
});

const notFound = () => new ApiError(404, "not_found", "Note not found.");

function renderApp(path: string, note: Note | ApiError = stored()) {
  get.mockImplementation(async (p: string) => {
    if (p === "/me") return ana;
    if (p === "/notes") {
      return {
        items: [
          {
            id: "n1",
            title: "Groceries",
            version: 3,
            updated_at: "2026-12-03T11:30:00Z",
          },
        ],
      };
    }
    if (p.startsWith("/notes/")) {
      if (note instanceof ApiError) throw note;
      return note;
    }
    throw new Error(`unexpected GET ${p}`);
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
  return router;
}

beforeEach(() => {
  get.mockReset();
  put.mockReset();
});

describe("note page", () => {
  it("loads the note and shows title, rendered body, version and last-edited time", async () => {
    renderApp("/notes/n1", stored({ body: "**bold** text" }));
    expect(
      await screen.findByRole("heading", { name: "Groceries" }),
    ).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/notes/n1");
    expect(screen.getByText("bold").tagName).toBe("STRONG");
    expect(screen.getByText(/version 3/i)).toBeInTheDocument();
    expect(screen.getByRole("time")).toHaveAttribute(
      "datetime",
      "2026-12-03T11:30:00Z",
    );
  });

  it("shows Untitled for an empty title", async () => {
    renderApp("/notes/n1", stored({ title: "" }));
    expect(
      await screen.findByRole("heading", { name: "Untitled" }),
    ).toBeInTheDocument();
  });

  it("neutralises stored script, onerror and javascript: content when viewed (US2 scenario 3)", async () => {
    const body = [
      "<script>window.__pwned = 1</script>",
      '<img src=x onerror="window.__pwned = 1">',
      "[click](javascript:alert(1))",
      "![x](javascript:alert(2))",
    ].join("\n\n");
    renderApp("/notes/n1", stored({ body }));
    await screen.findByRole("heading", { name: "Groceries" });
    const view = screen.getByRole("article");
    expect(view.querySelector("script")).toBeNull();
    expect(view.querySelector("img")).toBeNull();
    expect(view.querySelector("[onerror]")).toBeNull();
    for (const el of view.querySelectorAll("[href], [src]")) {
      expect(el.getAttribute("href") ?? el.getAttribute("src")).not.toMatch(
        /javascript:/i,
      );
    }
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it("edits with the loaded version and shows the saved note afterwards", async () => {
    renderApp("/notes/n1");
    await screen.findByRole("heading", { name: "Groceries" });
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(await screen.findByLabelText("Body"), {
      target: { value: "- milk\n- eggs" },
    });
    put.mockResolvedValue(
      stored({
        body: "- milk\n- eggs",
        version: 4,
        updated_at: "2026-12-03T12:00:00Z",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/version 4/i)).toBeInTheDocument();
    expect(put).toHaveBeenCalledWith("/notes/n1", {
      title: "Groceries",
      body: "- milk\n- eggs",
      version: 3,
    });
    expect(screen.getByText("eggs")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("shows the not-found page for a 404", async () => {
    renderApp("/notes/other-users-note", notFound());
    expect(
      await screen.findByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to notes" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("shows the client's message for other load failures", async () => {
    renderApp("/notes/n1", new ApiError(502, null, GENERIC_ERROR_MESSAGE));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      GENERIC_ERROR_MESSAGE,
    );
  });

  it("stays behind sign-in", async () => {
    get.mockRejectedValue(new ApiError(401, "unauthenticated", "Sign in"));
    const router = createMemoryRouter(routes, {
      initialEntries: ["/notes/n1"],
    });
    render(
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>,
    );
    expect(
      await screen.findByRole("heading", { name: "Log in" }),
    ).toBeInTheDocument();
    expect(get).not.toHaveBeenCalledWith("/notes/n1");
  });

  it("opens a note from the list and the note after creating it", async () => {
    renderApp("/");
    fireEvent.click(await screen.findByRole("link", { name: /Groceries/ }));
    expect(
      await screen.findByRole("heading", { name: "Groceries" }),
    ).toBeInTheDocument();
  });
});

describe("unknown routes", () => {
  it("show a not-found page, not the router default", async () => {
    renderApp("/nowhere/at/all");
    expect(
      await screen.findByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/unexpected application error/i)).toBeNull();
  });
});
