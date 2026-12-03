import { useState } from "react";
import { useAuth } from "./AuthContext";

export function Header({ email }: { email: string }) {
  const { logOut } = useAuth();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onLogOut() {
    setFailed(false);
    setBusy(true);
    try {
      await logOut();
    } catch {
      setFailed(true);
      setBusy(false);
    }
    // On success the guard unmounts this header; on a veto the user stays put.
    setBusy(false);
  }

  return (
    <header>
      <strong>jot</strong>
      <span>{email}</span>
      <button type="button" onClick={onLogOut} disabled={busy}>
        Log out
      </button>
      {failed && <p role="alert">Could not log out. Try again.</p>}
    </header>
  );
}
