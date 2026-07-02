import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, auth } from "../api.js";
import { useToast } from "../toast.jsx";

const ROLE_HOME = {
  STORE_MANAGER: "/manager",
  CUSTOMER: "/shop",
  DELIVERY_RIDER: "/rider",
};

const ROLES = [
  { value: "CUSTOMER", label: "Customer", glyph: "🛒" },
  { value: "STORE_MANAGER", label: "Manager", glyph: "📦" },
  { value: "DELIVERY_RIDER", label: "Rider", glyph: "🛵" },
];

export default function Login({ onAuthed }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("CUSTOMER");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "register") {
        await api.register(email, password, role);
      }
      const { token, role: loggedRole } = await api.login(email, password);
      auth.set(token, loggedRole, email);
      onAuthed?.();
      toast(mode === "register" ? "Account created — you're clocked in." : "Clocked in.", "ok");
      navigate(ROLE_HOME[loggedRole] || "/login");
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container">
      <div className="clockin">
        <h1 className="gate-title">Clock in.</h1>
        <p className="gate-sub">Groceries move fast here. Sign in to your shift.</p>

        <div className="mode-switch" role="tablist">
          <button
            type="button"
            className={mode === "login" ? "on" : ""}
            onClick={() => setMode("login")}
          >
            Sign in
          </button>
          <button
            type="button"
            className={mode === "register" ? "on" : ""}
            onClick={() => setMode("register")}
          >
            New account
          </button>
        </div>

        <form onSubmit={submit} className="card">
          {mode === "register" && (
            <>
              <label>I'm joining as</label>
              <div className="role-picker">
                {ROLES.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    className={`role-card ${role === r.value ? "picked" : ""}`}
                    onClick={() => setRole(r.value)}
                  >
                    <span className="glyph">{r.glyph}</span>
                    {r.label}
                  </button>
                ))}
              </div>
            </>
          )}

          <label>Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            placeholder="you@example.com"
            autoComplete="email"
          />

          <label>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            placeholder="••••••••"
            autoComplete={mode === "register" ? "new-password" : "current-password"}
          />

          <div style={{ marginTop: 20 }}>
            <button type="submit" className="go" disabled={busy} style={{ width: "100%" }}>
              {busy ? "One moment…" : mode === "register" ? "Create account" : "Sign in"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
