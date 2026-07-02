import { useEffect, useRef, useState } from "react";
import { api, openLiveOrders } from "../api.js";
import { useToast } from "../toast.jsx";
import OrderTicket from "../components/OrderTicket.jsx";

const NEXT = {
  PLACED: { label: "Pack order", next: "PACKING", cls: "pack" },
  PACKING: { label: "Dispatch", next: "DISPATCHED", cls: "route" },
};

export default function StoreManager() {
  const toast = useToast();
  const [stores, setStores] = useState([]);
  const [activeStore, setActiveStore] = useState(null);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [arrivingId, setArrivingId] = useState(null);
  const wsRef = useRef(null);

  const [storeName, setStoreName] = useState("");
  const [lat, setLat] = useState("12.9716");
  const [lng, setLng] = useState("77.5946");

  const [pName, setPName] = useState("");
  const [pPrice, setPPrice] = useState("");
  const [pStock, setPStock] = useState("");

  // Inline editing of a shelf product.
  const [editId, setEditId] = useState(null);
  const [editDraft, setEditDraft] = useState({ name: "", price: "", stock: "" });

  const startEdit = (p) => {
    setEditId(p.id);
    setEditDraft({ name: p.name, price: String(p.price), stock: String(p.stock_quantity) });
  };
  const cancelEdit = () => setEditId(null);
  const saveEdit = async (p) => {
    try {
      await api.updateProduct(p.id, {
        name: editDraft.name,
        price: parseFloat(editDraft.price),
        stock_quantity: parseInt(editDraft.stock, 10),
      });
      toast(`Updated "${editDraft.name}".`, "ok");
      setEditId(null);
      await refreshProducts(activeStore.id);
    } catch (e) {
      toast(e.message, "err");
    }
  };

  const loadStores = async () => {
    const s = await api.myStores();
    setStores(s);
    if (!activeStore && s.length) setActiveStore(s[0]);
    return s;
  };

  useEffect(() => {
    loadStores().catch((e) => toast(e.message, "err"));
  }, []);

  const refreshProducts = async (storeId) => {
    const prods = await api.searchProducts("");
    setProducts(prods.filter((p) => p.store_id === storeId));
  };

  useEffect(() => {
    if (!activeStore) return;
    let cancelled = false;

    (async () => {
      try {
        const ords = await api.storeOrders(activeStore.id);
        if (!cancelled) setOrders(ords);
        await refreshProducts(activeStore.id);
      } catch (e) {
        toast(e.message, "err");
      }
    })();

    if (wsRef.current) wsRef.current.close();
    const ws = openLiveOrders(activeStore.id, (data) => {
      if (data.type === "snapshot") {
        setOrders(data.orders);
      } else if (data.type === "new_order") {
        setOrders((prev) =>
          prev.some((o) => o.id === data.order.id) ? prev : [data.order, ...prev]
        );
        setArrivingId(data.order.id);
        setTimeout(() => setArrivingId(null), 1000);
        toast(`New order ORD-${String(data.order.id).padStart(4, "0")} just landed.`, "ok");
        refreshProducts(activeStore.id).catch(() => {});
      }
    });
    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    wsRef.current = ws;

    return () => {
      cancelled = true;
      ws.close();
    };
  }, [activeStore?.id]);

  const createStore = async (e) => {
    e.preventDefault();
    try {
      const store = await api.createStore(storeName, parseFloat(lat), parseFloat(lng));
      setStoreName("");
      toast(`Store "${store.name}" is open.`, "ok");
      await loadStores();
      setActiveStore(store);
    } catch (e2) {
      toast(e2.message, "err");
    }
  };

  const addProduct = async (e) => {
    e.preventDefault();
    try {
      await api.createProduct(activeStore.id, pName, parseFloat(pPrice), parseInt(pStock, 10));
      toast(`"${pName}" is on the shelf.`, "ok");
      setPName("");
      setPPrice("");
      setPStock("");
      await refreshProducts(activeStore.id);
    } catch (e2) {
      toast(e2.message, "err");
    }
  };

  const advance = async (order) => {
    const step = NEXT[order.status];
    if (!step) return;
    try {
      const updated = await api.setOrderStatus(order.id, step.next);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      toast(
        step.next === "DISPATCHED"
          ? `ORD-${String(order.id).padStart(4, "0")} handed to riders.`
          : `Packing ORD-${String(order.id).padStart(4, "0")}.`,
        "ok"
      );
    } catch (e2) {
      toast(e2.message, "err");
    }
  };

  return (
    <div className="container">
      <div className="page-head row between wrap">
        <div>
          <div className="eyebrow">Store manager</div>
          <h1>{activeStore ? activeStore.name : "Open your first store"}</h1>
        </div>
        <div className="row">
          {stores.length > 1 && (
            <select
              value={activeStore?.id || ""}
              onChange={(e) => setActiveStore(stores.find((s) => s.id === Number(e.target.value)))}
              style={{ width: 220 }}
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          {activeStore && (
            <span className={`live-pill ${wsConnected ? "on" : ""}`}>
              <span className="beacon" />
              {wsConnected ? "LIVE" : "OFFLINE"}
            </span>
          )}
        </div>
      </div>

      <div className="grid cols-2">
        {/* -------- setup column -------- */}
        <div className="list">
          <details className="fold" open={stores.length === 0}>
            <summary>Open a dark store</summary>
            <div className="fold-body">
              <form onSubmit={createStore}>
                <label>Store name</label>
                <input
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  required
                  placeholder="Indiranagar Hub"
                />
                <div className="row" style={{ gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label>Latitude</label>
                    <input className="mono" value={lat} onChange={(e) => setLat(e.target.value)} required />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label>Longitude</label>
                    <input className="mono" value={lng} onChange={(e) => setLng(e.target.value)} required />
                  </div>
                </div>
                <div style={{ marginTop: 16 }}>
                  <button type="submit">Open store</button>
                </div>
              </form>
            </div>
          </details>

          {activeStore && (
            <div className="card">
              <h2>Shelf stock</h2>
              <form onSubmit={addProduct}>
                <label>Product name</label>
                <input
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  required
                  placeholder="Fresh Milk 1L"
                />
                <div className="row" style={{ gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label>Price (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={pPrice}
                      onChange={(e) => setPPrice(e.target.value)}
                      required
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label>Units</label>
                    <input
                      type="number"
                      min="0"
                      value={pStock}
                      onChange={(e) => setPStock(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div style={{ marginTop: 16 }}>
                  <button type="submit">Put on shelf</button>
                </div>
              </form>

              {products.length > 0 && (
                <>
                  <div className="section-label">On the shelf · {products.length}</div>
                  <table>
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Price</th>
                        <th>Stock</th>
                        <th style={{ textAlign: "right" }}>Edit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {products.map((p) =>
                        editId === p.id ? (
                          <tr key={p.id} className="editing">
                            <td>
                              <input
                                value={editDraft.name}
                                onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                                aria-label="Product name"
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={editDraft.price}
                                onChange={(e) => setEditDraft({ ...editDraft, price: e.target.value })}
                                aria-label="Price"
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                min="0"
                                value={editDraft.stock}
                                onChange={(e) => setEditDraft({ ...editDraft, stock: e.target.value })}
                                aria-label="Stock"
                              />
                            </td>
                            <td>
                              <div className="row" style={{ justifyContent: "flex-end", gap: 6 }}>
                                <button className="sm go" onClick={() => saveEdit(p)}>Save</button>
                                <button className="sm quiet" onClick={cancelEdit}>Cancel</button>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          <tr key={p.id}>
                            <td>{p.name}</td>
                            <td className="num">₹{p.price.toFixed(2)}</td>
                            <td className="num" style={p.stock_quantity === 0 ? { color: "var(--stop)" } : undefined}>
                              {p.stock_quantity}
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <button className="sm quiet" onClick={() => startEdit(p)}>Edit</button>
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          )}
        </div>

        {/* -------- live board -------- */}
        <div className="card">
          <div className="row between">
            <h2 style={{ margin: 0 }}>Live board</h2>
            <span className="soft mono">{orders.length} open</span>
          </div>

          <div className="list" style={{ marginTop: 16 }}>
            {orders.length === 0 && (
              <div className="empty">
                Floor is clear — no open orders.
                <br />
                New ones land here the moment they're placed.
              </div>
            )}
            {orders.map((o) => {
              const step = NEXT[o.status];
              return (
                <OrderTicket
                  key={o.id}
                  order={o}
                  arriving={arrivingId === o.id}
                  action={
                    step ? (
                      <button className={`sm ${step.cls}`} onClick={() => advance(o)}>
                        {step.label}
                      </button>
                    ) : (
                      <span className="soft mono">with riders</span>
                    )
                  }
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
