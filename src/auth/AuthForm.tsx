import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { ApiError, GENERIC_ERROR_MESSAGE } from "../api/client";
import { useAuth } from "./AuthContext";

interface Props {
  mode: "login" | "signup";
}

const COPY = {
  login: {
    title: "Log in",
    other: "No account yet?",
    otherLink: "/signup",
    otherLabel: "Sign up",
  },
  signup: {
    title: "Sign up",
    other: "Already have an account?",
    otherLink: "/login",
    otherLabel: "Log in",
  },
};

export function AuthForm({ mode }: Props) {
  const { state, signUp, logIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const copy = COPY[mode];

  if (state.status === "authenticated") return <Navigate to="/" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFields({});
    setFormError(null);
    setBusy(true);
    try {
      await (mode === "login" ? logIn : signUp)(email, password);
      void navigate("/", { replace: true });
    } catch (error) {
      const serverFailure =
        !(error instanceof ApiError) ||
        error.status >= 500 ||
        error.code === "internal_error";
      if (serverFailure) {
        setFormError(GENERIC_ERROR_MESSAGE);
      } else if (error.code === "validation_failed") {
        setFields(error.fields);
        if (Object.keys(error.fields).length === 0) setFormError(error.message);
      } else if (error.code !== null) {
        // email_taken, invalid_credentials: the contract's own message.
        setFormError(error.message);
      } else {
        setFormError(GENERIC_ERROR_MESSAGE);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>{copy.title}</h1>
      <form onSubmit={onSubmit} noValidate>
        <div>
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={fields.email ? true : undefined}
            aria-describedby={fields.email ? "email-error" : undefined}
          />
          {fields.email && <p id="email-error">{fields.email}</p>}
        </div>
        <div>
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={fields.password ? true : undefined}
            aria-describedby={fields.password ? "password-error" : undefined}
          />
          {fields.password && <p id="password-error">{fields.password}</p>}
        </div>
        {formError && <p role="alert">{formError}</p>}
        <button type="submit" disabled={busy}>
          {copy.title}
        </button>
      </form>
      <p>
        {copy.other} <Link to={copy.otherLink}>{copy.otherLabel}</Link>
      </p>
    </main>
  );
}
