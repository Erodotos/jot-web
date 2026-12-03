import { Navigate, Outlet } from "react-router";
import { useAuth } from "./AuthContext";
import { Header } from "./Header";

/** Route guard: renders its child routes only for a signed-in user, else goes to login. */
export function RequireAuth() {
  const { state } = useAuth();
  if (state.status === "loading") return <p>Loading…</p>;
  if (state.status === "anonymous") return <Navigate to="/login" replace />;
  if (state.status === "error") {
    return (
      <p role="alert">Could not check your session. Reload to try again.</p>
    );
  }
  return (
    <>
      <Header email={state.user.email} />
      <Outlet />
    </>
  );
}
