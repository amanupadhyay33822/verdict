import { useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { auth } from "./api.js";
import { ToastProvider } from "./toast.jsx";
import Login from "./views/Login.jsx";
import StoreManager from "./views/StoreManager.jsx";
import Customer from "./views/Customer.jsx";
import Rider from "./views/Rider.jsx";

const ROLE_HOME = {
  STORE_MANAGER: "/manager",
  CUSTOMER: "/shop",
  DELIVERY_RIDER: "/rider",
};

const ROLE_LABEL = {
  STORE_MANAGER: "Store manager",
  CUSTOMER: "Customer",
  DELIVERY_RIDER: "Rider",
};

function RequireRole({ role, children }) {
  if (!auth.token) return <Navigate to="/login" replace />;
  if (auth.role !== role) return <Navigate to={ROLE_HOME[auth.role] || "/login"} replace />;
  return children;
}

export default function App() {
  const navigate = useNavigate();
  const [, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);

  const logout = () => {
    auth.clear();
    refresh();
    navigate("/login");
  };

  const loggedIn = Boolean(auth.token);

  return (
    <ToastProvider>
      <header className="topbar">
        <div className="brand">
          VERDICT
          <small>dark store ops</small>
        </div>
        <div className="spacer" />
        {loggedIn ? (
          <>
            <span className="role-tag">
              {auth.email} · <b>{ROLE_LABEL[auth.role] || auth.role}</b>
            </span>
            <button className="quiet sm" onClick={logout}>
              Clock out
            </button>
          </>
        ) : (
          <span className="soft mono">off shift</span>
        )}
      </header>

      <Routes>
        <Route path="/login" element={<Login onAuthed={refresh} />} />
        <Route
          path="/manager"
          element={
            <RequireRole role="STORE_MANAGER">
              <StoreManager />
            </RequireRole>
          }
        />
        <Route
          path="/shop"
          element={
            <RequireRole role="CUSTOMER">
              <Customer />
            </RequireRole>
          }
        />
        <Route
          path="/rider"
          element={
            <RequireRole role="DELIVERY_RIDER">
              <Rider />
            </RequireRole>
          }
        />
        <Route
          path="*"
          element={<Navigate to={loggedIn ? ROLE_HOME[auth.role] || "/login" : "/login"} replace />}
        />
      </Routes>
    </ToastProvider>
  );
}
