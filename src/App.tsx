import { useState } from "react";
import {
  createBrowserRouter,
  RouterProvider,
  useRoutes,
  type RouteObject,
} from "react-router";
import { AuthForm } from "./auth/AuthForm";
import { AuthProvider } from "./auth/AuthContext";
import { NoteEditor } from "./notes/NoteEditor";
import { NoteList } from "./notes/NoteList";
import { RequireAuth } from "./auth/RequireAuth";

/** Every route of the app, in one place for the browser router and for tests. */
export const routes: RouteObject[] = [
  { path: "/login", element: <AuthForm mode="login" /> },
  { path: "/signup", element: <AuthForm mode="signup" /> },
  {
    element: <RequireAuth />,
    children: [
      { path: "/", element: <NoteList /> },
      { path: "/notes/new", element: <NoteEditor /> },
    ],
  },
];

/**
 * The routes for a declarative router (<MemoryRouter> in tests). Pages that guard navigation
 * (the editor) need the data router that <App> uses.
 */
export function AppRoutes() {
  return useRoutes(routes);
}

export function App() {
  // A data router, so the editor can block navigation away from unsaved changes.
  const [router] = useState(() => createBrowserRouter(routes));
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
