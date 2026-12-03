import { BrowserRouter, Route, Routes } from "react-router";
import { AuthForm } from "./auth/AuthForm";
import { AuthProvider } from "./auth/AuthContext";
import { RequireAuth } from "./auth/RequireAuth";

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<AuthForm mode="login" />} />
      <Route path="/signup" element={<AuthForm mode="signup" />} />
      <Route element={<RequireAuth />}>
        {/* Placeholder until the note list lands (T014). */}
        <Route path="/" element={<main />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
