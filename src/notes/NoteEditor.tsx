import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useBlocker, useNavigate } from "react-router";
import { ApiError, GENERIC_ERROR_MESSAGE, api, type Note } from "../api/client";
import { useBeforeLogout } from "../auth/AuthContext";
import { renderMarkdown } from "../markdown/render";

// Limits from the contract's NoteCreate schema (maxLength counts characters, not UTF-16 units).
export const TITLE_MAX = 200;
export const BODY_MAX = 100_000;

const DISCARD_PROMPT = "You have unsaved changes. Leave and discard them?";

interface Draft {
  title: string;
  body: string;
}

interface NoteEditorProps {
  /**
   * The note to edit, saved with PUT and the loaded version. Without it the first save
   * creates a note with POST /notes, and later saves update that note. Read once on mount:
   * give the editor `key={note.id}` to start over with another note.
   */
  note?: Note;
  /**
   * Called with the stored note after every successful save. Without it, a newly created
   * note opens at /notes/{id}; an edited note stays in the editor.
   */
  onSaved?: (note: Note) => void;
}

const differs = (a: Draft, b: Draft) =>
  a.title !== b.title || a.body !== b.body;

/** True when `s` has more than `max` characters (code points), as the contract counts them. */
function tooLong(s: string, max: number): boolean {
  // A code point is one or two UTF-16 units, so only a string longer than max can be too long.
  if (s.length <= max) return false;
  const surrogatePairs =
    s.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0;
  return s.length - surrogatePairs > max;
}

function isSaveKey(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s";
}

/**
 * Title and Markdown body with a live preview. Saving is explicit (Save button or Ctrl/Cmd+S);
 * leaving with unsaved changes asks first, whether by in-app navigation, closing the tab or
 * Log out. Needs a data router (createBrowserRouter) for the navigation guard.
 */
export function NoteEditor({ note, onSaved }: NoteEditorProps) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>(() => ({
    title: note?.title ?? "",
    body: note?.body ?? "",
  }));
  // What the server holds; edits differing from it are unsaved.
  const [baseline, setBaseline] = useState<Draft>(draft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  // Refs mirror state for the save and the guards, which run outside render and must see the
  // values at the moment a save, navigation, unload or logout happens.
  const current = useRef(draft);
  const savedDraft = useRef(draft);
  // The stored note this editor saves to: the one given, or the one its first save created.
  const target = useRef(note ? { id: note.id, version: note.version } : null);
  const inFlight = useRef(false);

  const isDirty = useCallback(
    () => differs(current.current, savedDraft.current),
    [],
  );
  const dirty = differs(draft, baseline);

  function edit(change: Partial<Draft>) {
    const next = { ...current.current, ...change };
    current.current = next;
    setDraft(next);
  }

  const titleTooLong = tooLong(draft.title, TITLE_MAX);
  const bodyTooLong = tooLong(draft.body, BODY_MAX);
  const empty = draft.title.trim() === "" && draft.body.trim() === "";
  const canSave = !saving && !titleTooLong && !bodyTooLong && !empty;

  // FR-016: the preview follows every keystroke. renderMarkdown is the only HTML source.
  const previewHtml = useMemo(() => renderMarkdown(draft.body), [draft.body]);

  const save = useCallback(async () => {
    if (inFlight.current) return; // one save at a time, however fast Ctrl+S repeats
    inFlight.current = true;
    const sent = { ...current.current };
    const existing = target.current;
    setSaving(true);
    setError(null);
    try {
      const stored = existing
        ? await api.put(`/notes/${existing.id}`, {
            ...sent,
            version: existing.version,
          })
        : await api.post("/notes", sent);
      target.current = { id: stored.id, version: stored.version };
      savedDraft.current = sent;
      setBaseline(sent);
      if (onSaved) onSaved(stored);
      else if (!existing) navigate(`/notes/${stored.id}`, { replace: true });
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e
          : new ApiError(0, null, GENERIC_ERROR_MESSAGE),
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }, [navigate, onSaved]);

  // Ctrl/Cmd+S anywhere on the page, instead of the browser's "Save page as".
  const latestSave = useRef({ canSave, save });
  useEffect(() => {
    latestSave.current = { canSave, save };
  });
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!isSaveKey(e)) return;
      e.preventDefault();
      if (latestSave.current.canSave) void latestSave.current.save();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Closing or reloading the tab: the browser shows its own confirmation.
  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (!isDirty()) return;
      e.preventDefault();
      e.returnValue = ""; // older browsers need this as well
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty, isDirty]);

  // No "already agreed" flag is needed after a yes: proceed() skips the blocker, and a
  // completed logout unmounts the editor (removing its blocker) before redirecting to login.
  // A logout that fails leaves the guard fully in place.
  const confirmDiscard = useCallback(
    () => !isDirty() || window.confirm(DISCARD_PROMPT),
    [isDirty],
  );

  // In-app navigation, including the browser's Back and Forward buttons.
  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }) =>
        isDirty() && currentLocation.pathname !== nextLocation.pathname,
      [isDirty],
    ),
  );
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (confirmDiscard()) blocker.proceed();
    else blocker.reset();
  }, [blocker, confirmDiscard]);

  // Log out (T012): returning false vetoes it.
  useBeforeLogout(confirmDiscard);

  const fieldErrors = error?.fields ?? {};

  return (
    <main>
      <h1>{note ? "Edit note" : "New note"}</h1>
      <Link to="/">Back to notes</Link>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) void save();
        }}
        noValidate
      >
        <label>
          Title
          <input
            name="title"
            value={draft.title}
            onChange={(e) => edit({ title: e.target.value })}
            readOnly={saving}
            aria-invalid={titleTooLong || "title" in fieldErrors}
          />
        </label>
        {titleTooLong && (
          <p>
            Title must be at most {TITLE_MAX.toLocaleString("en")} characters.
          </p>
        )}
        {fieldErrors.title && <p>{fieldErrors.title}</p>}

        <label>
          Body
          <textarea
            name="body"
            value={draft.body}
            onChange={(e) => edit({ body: e.target.value })}
            readOnly={saving}
            aria-invalid={bodyTooLong || "body" in fieldErrors}
            rows={20}
          />
        </label>
        {bodyTooLong && (
          <p>
            Body must be at most {BODY_MAX.toLocaleString("en")} characters.
          </p>
        )}
        {fieldErrors.body && <p>{fieldErrors.body}</p>}

        {empty && <p>Add a title or some text to save this note.</p>}
        {error && <p role="alert">{error.message}</p>}

        <button type="submit" disabled={!canSave}>
          Save
        </button>
        {saving && <span>Saving…</span>}
        {dirty && !saving && <span>Unsaved changes</span>}
      </form>

      <section aria-label="Preview">
        <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
      </section>
    </main>
  );
}
