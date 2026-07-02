from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import require_role
from ..models import Order, OrderItem, OrderStatus, Product, Role, User
from ..redis_client import order_lock_key, publish_new_order, redis_client
from ..schemas import OrderCreate, OrderOut, StatusUpdate
from .products import stock_key

router = APIRouter(prefix="/api/orders", tags=["orders"])


def serialize_order(order: Order, db: Session) -> dict:
    """Build the API/WS payload for an order, including per-item product details."""
    items = []
    for it in order.items:
        product = db.get(Product, it.product_id)
        items.append(
            {
                "id": it.id,
                "product_id": it.product_id,
                "quantity": it.quantity,
                "product_name": product.name if product else "(deleted)",
                "price": product.price if product else 0.0,
            }
        )
    return {
        "id": order.id,
        "customer_id": order.customer_id,
        "store_id": order.store_id,
        "delivery_rider_id": order.delivery_rider_id,
        "total_amount": order.total_amount,
        "status": order.status.value,
        "customer_lat": order.customer_lat,
        "customer_lng": order.customer_lng,
        "created_at": order.created_at,
        "items": items,
    }


def _ensure_stock_cached(product: Product) -> int:
    """Return current Redis stock for a product, seeding it from the DB if absent."""
    key = stock_key(product.id)
    val = redis_client.get(key)
    if val is None:
        redis_client.set(key, product.stock_quantity)
        return product.stock_quantity
    return int(val)


@router.post("", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: OrderCreate,
    db: Session = Depends(get_db),
    customer: User = Depends(require_role(Role.CUSTOMER)),
):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Order must contain items")

    # Collapse duplicate product_ids and validate quantities.
    wanted: dict[int, int] = {}
    for item in payload.items:
        if item.quantity <= 0:
            raise HTTPException(status_code=400, detail="Quantity must be positive")
        wanted[item.product_id] = wanted.get(item.product_id, 0) + item.quantity

    products = {p.id: p for p in db.query(Product).filter(Product.id.in_(wanted)).all()}
    missing = set(wanted) - set(products)
    if missing:
        raise HTTPException(status_code=404, detail=f"Unknown products: {sorted(missing)}")

    store_ids = {p.store_id for p in products.values()}
    if len(store_ids) != 1:
        raise HTTPException(
            status_code=400, detail="All items in an order must be from a single store"
        )
    store_id = store_ids.pop()

    # Serialize order placement per store with a Redis lock, then use atomic Redis
    # decrements as the guard against overselling under concurrency.
    lock = redis_client.lock(order_lock_key(store_id), timeout=10, blocking_timeout=5)
    if not lock.acquire():
        raise HTTPException(status_code=503, detail="Store is busy, please retry")

    decremented: list[tuple[int, int]] = []  # (product_id, qty) for rollback
    try:
        for pid, qty in wanted.items():
            available = _ensure_stock_cached(products[pid])
            if available < qty:
                _rollback(decremented)
                raise HTTPException(
                    status_code=409,
                    detail=f"Insufficient stock for '{products[pid].name}' "
                    f"(have {available}, need {qty})",
                )
            redis_client.decrby(stock_key(pid), qty)
            decremented.append((pid, qty))

        total = sum(products[pid].price * qty for pid, qty in wanted.items())
        order = Order(
            customer_id=customer.id,
            store_id=store_id,
            total_amount=round(total, 2),
            status=OrderStatus.PLACED,
            customer_lat=payload.customer_latitude,
            customer_lng=payload.customer_longitude,
        )
        for pid, qty in wanted.items():
            products[pid].stock_quantity -= qty  # keep DB in sync with Redis
            order.items.append(OrderItem(product_id=pid, quantity=qty))

        db.add(order)
        db.commit()
        db.refresh(order)
    except HTTPException:
        raise
    except Exception:
        _rollback(decremented)
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to place order")
    finally:
        try:
            lock.release()
        except Exception:
            pass

    payload_out = serialize_order(order, db)
    # Fan out to the store manager's live dashboard via Redis Pub/Sub.
    publish_new_order(store_id, payload_out)
    return payload_out


def _rollback(decremented: list[tuple[int, int]]) -> None:
    for pid, qty in decremented:
        redis_client.incrby(stock_key(pid), qty)


@router.get("/mine", response_model=list[OrderOut])
def my_orders(
    db: Session = Depends(get_db),
    customer: User = Depends(require_role(Role.CUSTOMER)),
):
    orders = (
        db.query(Order)
        .filter(Order.customer_id == customer.id)
        .order_by(Order.created_at.desc())
        .all()
    )
    return [serialize_order(o, db) for o in orders]


# Store-manager status transitions: PLACED -> PACKING -> DISPATCHED
_MANAGER_TRANSITIONS = {
    OrderStatus.PLACED: {OrderStatus.PACKING},
    OrderStatus.PACKING: {OrderStatus.DISPATCHED},
}


@router.patch("/{order_id}/status", response_model=OrderOut)
def update_status(
    order_id: int,
    payload: StatusUpdate,
    db: Session = Depends(get_db),
    manager: User = Depends(require_role(Role.STORE_MANAGER)),
):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.store.manager_id != manager.id:
        raise HTTPException(status_code=403, detail="Not your store's order")

    allowed = _MANAGER_TRANSITIONS.get(order.status, set())
    if payload.status not in allowed:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot move order from {order.status.value} to {payload.status.value}",
        )

    order.status = payload.status
    db.commit()
    db.refresh(order)
    return serialize_order(order, db)


@router.patch("/{order_id}/deliver", response_model=OrderOut)
def deliver_order(
    order_id: int,
    payload: StatusUpdate,
    db: Session = Depends(get_db),
    rider: User = Depends(require_role(Role.DELIVERY_RIDER)),
):
    if payload.status != OrderStatus.DELIVERED:
        raise HTTPException(status_code=400, detail="This endpoint only sets DELIVERED")

    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    # A rider may deliver an order they've accepted, or auto-claim a dispatched one.
    if order.delivery_rider_id not in (None, rider.id):
        raise HTTPException(status_code=403, detail="Assigned to another rider")
    if order.status != OrderStatus.DISPATCHED:
        raise HTTPException(
            status_code=400, detail="Order must be DISPATCHED before delivery"
        )

    order.delivery_rider_id = rider.id
    order.status = OrderStatus.DELIVERED
    db.commit()
    db.refresh(order)
    return serialize_order(order, db)
