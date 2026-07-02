from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..database import get_db
from ..deps import require_role
from ..models import Order, OrderStatus, Role, User
from ..schemas import OrderOut, StatusUpdate
from .orders import serialize_order

router = APIRouter(prefix="/api/delivery", tags=["delivery"])


@router.get("/orders/available", response_model=list[OrderOut])
def available_orders(
    db: Session = Depends(get_db),
    rider: User = Depends(require_role(Role.DELIVERY_RIDER)),
):
    """Orders in DISPATCHED state that no rider has accepted yet."""
    orders = db.scalars(
        select(Order)
        .where(
            Order.status == OrderStatus.DISPATCHED,
            Order.delivery_rider_id.is_(None),
        )
        .options(selectinload(Order.items))
        .order_by(Order.created_at.asc())
    ).all()
    return [serialize_order(o, db) for o in orders]


@router.get("/orders/mine", response_model=list[OrderOut])
def my_deliveries(
    db: Session = Depends(get_db),
    rider: User = Depends(require_role(Role.DELIVERY_RIDER)),
):
    orders = db.scalars(
        select(Order)
        .where(Order.delivery_rider_id == rider.id)
        .options(selectinload(Order.items))
        .order_by(Order.created_at.desc())
    ).all()
    return [serialize_order(o, db) for o in orders]


@router.patch("/orders/{order_id}/accept", response_model=OrderOut)
def accept_order(
    order_id: int,
    db: Session = Depends(get_db),
    rider: User = Depends(require_role(Role.DELIVERY_RIDER)),
):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status != OrderStatus.DISPATCHED:
        raise HTTPException(status_code=400, detail="Order is not available to accept")
    if order.delivery_rider_id is not None:
        raise HTTPException(status_code=409, detail="Order already accepted")

    order.delivery_rider_id = rider.id
    db.commit()
    db.refresh(order)
    return serialize_order(order, db)
