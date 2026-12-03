import { BrowserRouter, Route, Routes } from "react-router";
import { AuthForm } from "./auth/AuthForm";
import { AuthProvider } from "./auth/AuthContext";
import { NoteList } from "./notes/NoteList";
import { RequireAuth } from "./auth/RequireAuth";

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<AuthForm mode="login" />} />
      <Route path="/signup" element={<AuthForm mode="signup" />} />
      <Route element={<RequireAuth />}>
        <Route path="/" element={<NoteList />} />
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
