import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ApiError, GENERIC_ERROR_MESSAGE, api } from "../api/client";
import type { NoteSummary } from "../api/client";

type State =
  | { status: "loading" }
  | { status: "ready"; notes: NoteSummary[] }
  | { status: "error"; message: string };

/** The signed-in user's notes in the order the API returns them (newest edit first). */
export function NoteList() {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { items } = await api.get("/notes");
        if (!cancelled) setState({ status: "ready", notes: items });
      } catch (e) {
        if (cancelled) return;
        const message =
          e instanceof ApiError ? e.message : GENERIC_ERROR_MESSAGE;
        setState({ status: "error", message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === "loading") return <p>Loading…</p>;
  if (state.status === "error") return <p role="alert">{state.message}</p>;

  return (
    <main>
      <h1>Your notes</h1>
      <Link to="/notes/new">New note</Link>
      {state.notes.length === 0 ? (
        <p>No notes yet. Create your first note to get started.</p>
      ) : (
        <ul>
          {state.notes.map((n) => (
            <li key={n.id}>
              <Link to={`/notes/${encodeURIComponent(n.id)}`}>
                {n.title === "" ? "Untitled" : n.title}
              </Link>{" "}
              <time dateTime={n.updated_at}>
                {new Date(n.updated_at).toLocaleString()}
              </time>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
