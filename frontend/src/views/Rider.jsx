import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useToast } from "../toast.jsx";
import OrderTicket from "../components/OrderTicket.jsx";

export default function Rider() {
  const toast = useToast();
  const [available, setAvailable] = useState([]);
  const [mine, setMine] = useState([]);

  const load = async () => {
    try {
      const [avail, deliveries] = await Promise.all([
        api.availableDeliveries(),
        api.myDeliveries(),
      ]);
      setAvailable(avail);
      setMine(deliveries);
    } catch (e) {
      toast(e.message, "err");
    }
  };

  useEffect(() => {
    load();
    // Poll so newly dispatched orders drop into the pool.
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, []);

  const accept = async (order) => {
    try {
      await api.acceptDelivery(order.id);
      toast(`ORD-${String(order.id).padStart(4, "0")} is yours — ride safe.`, "ok");
      await load();
    } catch (e) {
      toast(e.message, "err");
    }
  };

  const deliver = async (order) => {
    try {
      await api.markDelivered(order.id);
      toast(`ORD-${String(order.id).padStart(4, "0")} delivered. Nice one.`, "ok");
      await load();
    } catch (e) {
      toast(e.message, "err");
    }
  };

  const activeMine = mine.filter((o) => o.status !== "DELIVERED");
  const doneMine = mine.filter((o) => o.status === "DELIVERED");

  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">Delivery rider</div>
        <h1>On the road</h1>
      </div>

      <div className="grid cols-2">
        <div className="card">
          <div className="row between">
            <h2 style={{ margin: 0 }}>Pickup pool</h2>
            <span className="soft mono">{available.length} waiting</span>
          </div>
          <div className="list" style={{ marginTop: 16 }}>
            {available.length === 0 && (
              <div className="empty">
                Nothing to pick up yet.
                <br />
                Dispatched orders drop in here automatically.
              </div>
            )}
            {available.map((o) => (
              <OrderTicket
                key={o.id}
                order={o}
                showCoords
                action={
                  <button className="sm route" onClick={() => accept(o)}>
                    Accept delivery
                  </button>
                }
              />
            ))}
          </div>
        </div>

        <div className="card">
          <div className="row between">
            <h2 style={{ margin: 0 }}>My runs</h2>
            {doneMine.length > 0 && (
              <span className="soft mono">{doneMine.length} delivered</span>
            )}
          </div>
          <div className="list" style={{ marginTop: 16 }}>
            {activeMine.length === 0 && doneMine.length === 0 && (
              <div className="empty">Accept an order from the pool to start a run.</div>
            )}
            {activeMine.map((o) => (
              <OrderTicket
                key={o.id}
                order={o}
                showCoords
                action={
                  <button className="sm go" onClick={() => deliver(o)}>
                    Mark as Delivered
                  </button>
                }
              />
            ))}
            {doneMine.slice(0, 4).map((o) => (
              <OrderTicket key={o.id} order={o} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
