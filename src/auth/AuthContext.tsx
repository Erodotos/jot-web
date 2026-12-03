import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ApiError, api, type User } from "../api/client";

// The session itself is the HttpOnly cookie (ADR 0005); only the user it belongs to is held here.
type AuthState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "error" }
  | { status: "authenticated"; user: User };

/** Return false (or resolve to false) to stop the logout, e.g. unsaved edits the user keeps. */
export type BeforeLogout = () => boolean | Promise<boolean>;

interface AuthContextValue {
  state: AuthState;
  signUp(email: string, password: string): Promise<void>;
  logIn(email: string, password: string): Promise<void>;
  /** Runs the onBeforeLogout hooks, then ends the session. Resolves false if a hook vetoed. */
  logOut(): Promise<boolean>;
  registerBeforeLogout(hook: BeforeLogout): () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });
  const hooks = useRef(new Set<BeforeLogout>());

  useEffect(() => {
    let cancelled = false;
    api.get("/me").then(
      (user) => {
        if (!cancelled) setState({ status: "authenticated", user });
      },
      (error: unknown) => {
        if (cancelled) return;
        const unauthenticated =
          error instanceof ApiError && error.status === 401;
        setState({ status: unauthenticated ? "anonymous" : "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    const user = await api.post("/auth/signup", { email, password });
    setState({ status: "authenticated", user });
  }, []);

  const logIn = useCallback(async (email: string, password: string) => {
    const user = await api.post("/auth/login", { email, password });
    setState({ status: "authenticated", user });
  }, []);

  const logOut = useCallback(async () => {
    for (const hook of [...hooks.current]) {
      if ((await hook()) === false) return false;
    }
    await api.post("/auth/logout");
    setState({ status: "anonymous" });
    return true;
  }, []);

  const registerBeforeLogout = useCallback((hook: BeforeLogout) => {
    hooks.current.add(hook);
    return () => {
      hooks.current.delete(hook);
    };
  }, []);

  const value = useMemo(
    () => ({ state, signUp, logIn, logOut, registerBeforeLogout }),
    [state, signUp, logIn, logOut, registerBeforeLogout],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}

/** The editor registers its unsaved-changes check here; Log out waits for it and honours a veto. */
export function useBeforeLogout(hook: BeforeLogout): void {
  const { registerBeforeLogout } = useAuth();
  const latest = useRef(hook);
  useEffect(() => {
    latest.current = hook;
  });
  useEffect(
    () => registerBeforeLogout(() => latest.current()),
    [registerBeforeLogout],
  );
}
