const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";
const WS_BASE = import.meta.env.VITE_WS_BASE || "ws://localhost:8000";

const TOKEN_KEY = "verdict_token";
const ROLE_KEY = "verdict_role";
const EMAIL_KEY = "verdict_email";

export const auth = {
  get token() {
    return localStorage.getItem(TOKEN_KEY);
  },
  get role() {
    return localStorage.getItem(ROLE_KEY);
  },
  get email() {
    return localStorage.getItem(EMAIL_KEY);
  },
  set(token, role, email) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(ROLE_KEY, role);
    if (email) localStorage.setItem(EMAIL_KEY, email);
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(ROLE_KEY);
    localStorage.removeItem(EMAIL_KEY);
  },
};

async function request(path, { method = "GET", body, authed = true } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (authed && auth.token) headers.Authorization = `Bearer ${auth.token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const data = await res.json();
      if (data.detail) detail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  // Auth
  register: (email, password, role) =>
    request("/api/auth/register", { method: "POST", body: { email, password, role }, authed: false }),
  login: (email, password) =>
    request("/api/auth/login", { method: "POST", body: { email, password }, authed: false }),

  // Store manager
  createStore: (name, latitude, longitude) =>
    request("/api/stores", { method: "POST", body: { name, latitude, longitude } }),
  myStores: () => request("/api/stores"),
  storeOrders: (storeId) => request(`/api/stores/${storeId}/orders`),
  createProduct: (store_id, name, price, stock_quantity) =>
    request("/api/products", { method: "POST", body: { store_id, name, price, stock_quantity } }),
  updateProduct: (productId, patch) =>
    request(`/api/products/${productId}`, { method: "PATCH", body: patch }),
  setOrderStatus: (orderId, status) =>
    request(`/api/orders/${orderId}/status`, { method: "PATCH", body: { status } }),

  // Customer
  searchProducts: (q) => request(`/api/products/search?q=${encodeURIComponent(q)}`, { authed: false }),
  placeOrder: (customer_latitude, customer_longitude, items) =>
    request("/api/orders", {
      method: "POST",
      body: { customer_latitude, customer_longitude, items },
    }),
  myOrders: () => request("/api/orders/mine"),

  // Rider
  availableDeliveries: () => request("/api/delivery/orders/available"),
  myDeliveries: () => request("/api/delivery/orders/mine"),
  acceptDelivery: (orderId) =>
    request(`/api/delivery/orders/${orderId}/accept`, { method: "PATCH" }),
  markDelivered: (orderId) =>
    request(`/api/orders/${orderId}/deliver`, { method: "PATCH", body: { status: "DELIVERED" } }),
};

export function openLiveOrders(storeId, onMessage) {
  const ws = new WebSocket(`${WS_BASE}/ws/stores/${storeId}/live-orders?token=${auth.token}`);
  ws.onmessage = (evt) => {
    try {
      onMessage(JSON.parse(evt.data));
    } catch {
      /* ignore malformed */
    }
  };
  return ws;
}
