import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NoteList } from "../src/notes/NoteList";

vi.mock("../src/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn() } };
});

import { ApiError, GENERIC_ERROR_MESSAGE, api } from "../src/api/client";

const get = vi.mocked(api.get) as unknown as ReturnType<typeof vi.fn>;

const note = (id: string, title: string, updated_at: string) => ({
  id,
  title,
  version: 1,
  updated_at,
});

function renderList() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<NoteList />} />
        <Route path="/notes/new" element={<h1>Editor</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  get.mockReset();
});

describe("note list", () => {
  it("shows every note in the order returned, with title and last-edited time", async () => {
    get.mockResolvedValue({
      items: [
        note("n2", "Second", "2026-12-02T10:00:00Z"),
        note("n1", "First", "2026-12-01T09:00:00Z"),
      ],
    });
    renderList();
    const [first, second, ...rest] = await screen.findAllByRole("listitem");
    if (!first || !second) throw new Error("expected two items");
    expect(get).toHaveBeenCalledWith("/notes");
    expect(rest).toHaveLength(0);
    expect(within(first).getByText("Second")).toBeInTheDocument();
    expect(within(second).getByText("First")).toBeInTheDocument();
    const time = within(first).getByRole("time");
    expect(time).toHaveAttribute("datetime", "2026-12-02T10:00:00Z");
    expect(time.textContent).not.toBe("");
  });

  it("shows Untitled for an empty title", async () => {
    get.mockResolvedValue({ items: [note("n1", "", "2026-12-01T09:00:00Z")] });
    renderList();
    expect(await screen.findByText("Untitled")).toBeInTheDocument();
  });

  it("shows an empty state inviting a new note, which opens the editor", async () => {
    get.mockResolvedValue({ items: [] });
    renderList();
    expect(await screen.findByText(/no notes yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "New note" }));
    expect(
      await screen.findByRole("heading", { name: "Editor" }),
    ).toBeInTheDocument();
  });

  it("offers New note when there are notes too", async () => {
    get.mockResolvedValue({ items: [note("n1", "A", "2026-12-01T09:00:00Z")] });
    renderList();
    expect(
      await screen.findByRole("link", { name: "New note" }),
    ).toHaveAttribute("href", "/notes/new");
  });

  it("links each note to its page", async () => {
    get.mockResolvedValue({
      items: [
        note("n2", "Second", "2026-12-02T10:00:00Z"),
        note("n1", "", "2026-12-01T09:00:00Z"),
      ],
    });
    renderList();
    expect(await screen.findByRole("link", { name: /Second/ })).toHaveAttribute(
      "href",
      "/notes/n2",
    );
    expect(screen.getByRole("link", { name: /Untitled/ })).toHaveAttribute(
      "href",
      "/notes/n1",
    );
  });

  it("shows the client's message when loading fails", async () => {
    get.mockRejectedValue(new ApiError(502, null, GENERIC_ERROR_MESSAGE));
    renderList();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      GENERIC_ERROR_MESSAGE,
    );
  });
});
