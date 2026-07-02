import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useToast } from "../toast.jsx";
import OrderTicket from "../components/OrderTicket.jsx";

function StockMeter({ stock }) {
  const pct = Math.min(stock, 40) / 40 * 100;
  const cls = stock === 0 ? "out" : stock <= 8 ? "low" : "";
  return (
    <div className={`stock-meter ${cls}`}>
      <i style={{ width: `${Math.max(pct, stock > 0 ? 6 : 0)}%` }} />
    </div>
  );
}

export default function Customer() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState({}); // productId -> { product, qty }
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [lat, setLat] = useState("12.9720");
  const [lng, setLng] = useState("77.5950");
  const [myOrders, setMyOrders] = useState([]);
  const [placing, setPlacing] = useState(false);

  const search = async (term) => {
    try {
      setProducts(await api.searchProducts(term));
    } catch (e) {
      toast(e.message, "err");
    }
  };

  useEffect(() => {
    search("");
    api.myOrders().then(setMyOrders).catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => search(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  const changeQty = (product, delta) => {
    setCart((c) => {
      const cur = c[product.id]?.qty || 0;
      const next = cur + delta;
      const copy = { ...c };
      if (next <= 0) delete copy[product.id];
      else if (next > product.stock_quantity) {
        toast(`Only ${product.stock_quantity} left of ${product.name}.`, "err");
        return c;
      } else copy[product.id] = { product, qty: next };
      return copy;
    });
  };

  const cartItems = Object.values(cart);
  const cartCount = cartItems.reduce((s, { qty }) => s + qty, 0);
  const cartTotal = cartItems.reduce((s, { product, qty }) => s + product.price * qty, 0);
  const storeIds = new Set(cartItems.map(({ product }) => product.store_id));

  const confirmOrder = async () => {
    if (storeIds.size > 1) {
      toast("One store per order — remove items from the other store first.", "err");
      return;
    }
    setPlacing(true);
    try {
      const items = cartItems.map(({ product, qty }) => ({ product_id: product.id, quantity: qty }));
      const order = await api.placeOrder(parseFloat(lat), parseFloat(lng), items);
      toast(`Order ORD-${String(order.id).padStart(4, "0")} placed — the store is on it.`, "ok");
      setCart({});
      setDrawerOpen(false);
      api.myOrders().then(setMyOrders).catch(() => {});
      search(q);
    } catch (e) {
      toast(e.message, "err");
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">Customer</div>
        <h1>What do you need?</h1>
      </div>

      <div style={{ marginBottom: 20 }}>
        <input
          placeholder="Search the shelves — milk, bread, eggs…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ maxWidth: 460, padding: "13px 16px", fontSize: 15 }}
          aria-label="Search products"
        />
      </div>

      <div className="shelf">
        {products.length === 0 && (
          <div className="empty" style={{ gridColumn: "1 / -1" }}>
            {q ? `Nothing on the shelf for “${q}”.` : "The shelves are empty right now."}
          </div>
        )}
        {products.map((p) => {
          const inCart = cart[p.id]?.qty || 0;
          const soldOut = p.stock_quantity <= 0;
          return (
            <div key={p.id} className="sku">
              <div>
                <div className="sku-name">{p.name}</div>
                <div className="sku-meta">STORE {String(p.store_id).padStart(2, "0")}</div>
              </div>
              <StockMeter stock={p.stock_quantity} />
              <div className="row between">
                <span className="price" style={{ fontSize: 16 }}>₹{p.price.toFixed(2)}</span>
                {soldOut ? (
                  <span className="sold-out">SOLD OUT</span>
                ) : inCart === 0 ? (
                  <button className="sm" onClick={() => changeQty(p, +1)}>
                    Add to Cart
                  </button>
                ) : (
                  <div className="stepper">
                    <button type="button" onClick={() => changeQty(p, -1)} aria-label="Remove one">−</button>
                    <span className="count">{inCart}</span>
                    <button type="button" onClick={() => changeQty(p, +1)} aria-label="Add one">+</button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {myOrders.length > 0 && (
        <>
          <div className="section-label" style={{ marginTop: 32 }}>
            Your orders
          </div>
          <div className="grid cols-2">
            {myOrders.slice(0, 6).map((o) => (
              <OrderTicket key={o.id} order={o} />
            ))}
          </div>
        </>
      )}

      {/* persistent cart bar */}
      {cartCount > 0 && !drawerOpen && (
        <div className="cart-bar">
          <span className="cart-sum">
            {cartCount} item{cartCount > 1 ? "s" : ""} · <b>₹{cartTotal.toFixed(2)}</b>
          </span>
          <button onClick={() => setDrawerOpen(true)}>Review order</button>
        </div>
      )}

      {/* checkout drawer */}
      {drawerOpen && (
        <>
          <div className="drawer-scrim" onClick={() => setDrawerOpen(false)} />
          <aside className="drawer" role="dialog" aria-label="Checkout">
            <h2>Your basket</h2>
            <div className="drawer-sub">
              {storeIds.size === 1 ? `Fulfilled by store ${[...storeIds][0]}` : "Mixed stores"}
            </div>

            {cartItems.map(({ product, qty }) => (
              <div key={product.id} className="line-item">
                <span>{product.name}</span>
                <div className="row">
                  <div className="stepper">
                    <button type="button" onClick={() => changeQty(product, -1)} aria-label="Remove one">−</button>
                    <span className="count">{qty}</span>
                    <button type="button" onClick={() => changeQty(product, +1)} aria-label="Add one">+</button>
                  </div>
                  <span className="price" style={{ minWidth: 72, textAlign: "right" }}>
                    ₹{(product.price * qty).toFixed(2)}
                  </span>
                </div>
              </div>
            ))}

            <div className="total-row">
              <span>Total</span>
              <span>₹{cartTotal.toFixed(2)}</span>
            </div>

            <div className="section-label">Deliver to</div>
            <div className="row" style={{ gap: 12 }}>
              <div style={{ flex: 1 }}>
                <label>Latitude</label>
                <input className="mono" value={lat} onChange={(e) => setLat(e.target.value)} />
              </div>
              <div style={{ flex: 1 }}>
                <label>Longitude</label>
                <input className="mono" value={lng} onChange={(e) => setLng(e.target.value)} />
              </div>
            </div>

            <div style={{ marginTop: 22, display: "flex", gap: 10 }}>
              <button className="quiet" onClick={() => setDrawerOpen(false)}>
                Keep shopping
              </button>
              <button
                className="go"
                style={{ flex: 1 }}
                onClick={confirmOrder}
                disabled={placing || cartItems.length === 0}
              >
                {placing ? "Placing…" : `Confirm Order · ₹${cartTotal.toFixed(2)}`}
              </button>
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
