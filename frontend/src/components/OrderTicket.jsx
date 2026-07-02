const STEPS = ["PLACED", "PACKING", "DISPATCHED", "DELIVERED"];

const TAPE = {
  PLACED: { tape: "var(--new)", soft: "var(--new-soft)" },
  PACKING: { tape: "var(--pack)", soft: "var(--pack-soft)" },
  DISPATCHED: { tape: "var(--route)", soft: "var(--route-soft)" },
  DELIVERED: { tape: "var(--go)", soft: "var(--go-soft)" },
};

function fmtTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

/**
 * The packing-slip ticket: one visual language for orders across
 * manager, customer, and rider apps. Tape color = current status.
 */
export default function OrderTicket({ order, action, showCoords, arriving }) {
  const stepIdx = STEPS.indexOf(order.status);
  const colors = TAPE[order.status] || TAPE.PLACED;
  const style = { "--tape": colors.tape, "--tape-soft": colors.soft, "--chip-bg": colors.soft };

  return (
    <article className={`ticket ${arriving ? "arriving" : ""}`} style={style}>
      <div className="ticket-tape" />
      <div className="ticket-body">
        <div className="ticket-head">
          <span className="ticket-id">ORD-{String(order.id).padStart(4, "0")}</span>
          <span className="ticket-time">{fmtTime(order.created_at)}</span>
          <span className="status-chip">{order.status}</span>
        </div>

        <div className="ticket-items">
          {order.items.map((it) => (
            <div key={it.id ?? it.product_id} className="item-row">
              <span>
                <span className="qty">{it.quantity}×</span> {it.product_name}
              </span>
              <span className="price">₹{(it.price * it.quantity).toFixed(2)}</span>
            </div>
          ))}
        </div>

        <div className="ticket-foot">
          <span className="ticket-total">₹{order.total_amount.toFixed(2)}</span>
          {action}
        </div>

        {showCoords && (
          <div className="ticket-coords">
            DROP {Number(order.customer_lat).toFixed(4)}, {Number(order.customer_lng).toFixed(4)}
          </div>
        )}

        <div className="track" aria-hidden="true">
          {STEPS.map((s, i) => (
            <div key={s} className="stop-group">
              <span className={`node ${i < stepIdx ? "hit" : ""} ${i === stepIdx ? "now" : ""}`} />
              {i < STEPS.length - 1 && <span className={`rail ${i < stepIdx ? "hit" : ""}`} />}
            </div>
          ))}
        </div>
        <div className="track-labels">
          {STEPS.map((s, i) => (
            <span key={s} className={i === stepIdx ? "now" : ""}>
              {s}
            </span>
          ))}
        </div>
      </div>
    </article>
  );
}
