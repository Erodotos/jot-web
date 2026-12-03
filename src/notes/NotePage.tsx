import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError, GENERIC_ERROR_MESSAGE, api, type Note } from "../api/client";
import { renderMarkdown } from "../markdown/render";
import { NoteEditor } from "./NoteEditor";
import { NotFound } from "./NotFound";

type State =
  | { status: "loading" }
  | { status: "ready"; note: Note }
  | { status: "not-found" }
  | { status: "error"; message: string };

/** One note: read it, or press Edit to change it in the editor. */
export function NotePage() {
  const { id = "" } = useParams();
  // A fresh page state for every note id.
  return <LoadedNote key={id} id={id} />;
}

function LoadedNote({ id }: { id: string }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const note = await api.get(`/notes/${encodeURIComponent(id)}`);
        if (!cancelled) setState({ status: "ready", note });
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 404) {
          setState({ status: "not-found" });
        } else {
          const message =
            e instanceof ApiError ? e.message : GENERIC_ERROR_MESSAGE;
          setState({ status: "error", message });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (state.status === "loading") return <p>Loading…</p>;
  if (state.status === "not-found") return <NotFound />;
  if (state.status === "error") return <p role="alert">{state.message}</p>;

  const { note } = state;
  if (editing) {
    return (
      <NoteEditor
        key={note.id}
        note={note}
        onSaved={(saved) => {
          setState({ status: "ready", note: saved });
          setEditing(false);
        }}
      />
    );
  }
  return <NoteView note={note} onEdit={() => setEditing(true)} />;
}

function NoteView({ note, onEdit }: { note: Note; onEdit: () => void }) {
  // renderMarkdown is the only HTML source (FR-017, ADR 0006).
  const html = useMemo(() => renderMarkdown(note.body), [note.body]);
  return (
    <main>
      <Link to="/">Back to notes</Link>
      <h1>{note.title === "" ? "Untitled" : note.title}</h1>
      <p>
        Version {note.version} · Last edited{" "}
        <time dateTime={note.updated_at}>
          {new Date(note.updated_at).toLocaleString()}
        </time>
      </p>
      <button type="button" onClick={onEdit}>
        Edit
      </button>
      <article dangerouslySetInnerHTML={{ __html: html }} />
    </main>
  );
}
