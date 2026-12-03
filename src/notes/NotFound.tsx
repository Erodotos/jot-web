import { Link } from "react-router";

/** Shown for unknown routes and for notes the API answers 404 for. */
export function NotFound() {
  return (
    <main>
      <h1>Page not found</h1>
      <p>We couldn't find what you were looking for.</p>
      <Link to="/">Back to notes</Link>
    </main>
  );
}
